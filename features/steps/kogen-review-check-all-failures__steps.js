const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const {When, Then} = require('@cucumber/cucumber');

const root = path.resolve(__dirname, '../..');
const marker = 'check summary:';

// Runs a shell script with standard error merged into standard output, so the order of the lines is the order a person sees.
function run(script, args, cwd) {
  const r = spawnSync('sh', ['-c', script, ...args], {cwd, encoding: 'utf8', timeout: 100000, maxBuffer: 64 * 1024 * 1024});
  return {status: r.status, out: (r.stdout || '') + (r.error ? '\n' + String(r.error) : '')};
}

// The runner is the first path under scripts/ that the Makefile's check recipe names.
function runnerPath() {
  const lines = fs.readFileSync(path.join(root, 'Makefile'), 'utf8').split('\n');
  const at = lines.findIndex((l) => /^check\s*:/.test(l));
  assert.ok(at >= 0, 'the Makefile has no check target');
  for (let i = at + 1; i < lines.length && (lines[i].startsWith('\t') || lines[i].trim() === ''); i++) {
    const m = lines[i].match(/scripts\/[^\s'"]+/);
    if (m) {
      const p = path.join(root, m[0]);
      assert.ok(fs.statSync(p).isFile(), `the Makefile check recipe names ${m[0]} but it is not a file`);
      return p;
    }
  }
  assert.fail('the Makefile check recipe names no path under scripts/');
}

function outputLines(out) {
  const lines = out.split('\n').map((l) => l.replace(/\r$/, ''));
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

When('kogen-review-check-all-failures: I run make check in the repository', {timeout: 120000}, function () {
  this.run = {...run('make check 2>&1', [], root), what: 'make check in the repository'};
});

When('kogen-review-check-all-failures: I run the runner on this temporary command list:', {timeout: 120000}, function (list) {
  const runner = runnerPath();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-all-failures-'));
  try {
    fs.writeFileSync(path.join(dir, 'commands'), list.replace(/\n*$/, '\n'));
    this.run = {...run('sh "$0" "$1" 2>&1', [runner, path.join(dir, 'commands')], dir), what: `sh ${path.relative(root, runner)} <command list>`};
    this.files = fs.readdirSync(dir);
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

Then('kogen-review-check-all-failures: the run exits zero', function () {
  assert.equal(this.run.status, 0, `${this.run.what}: exit ${this.run.status}, expected 0\n${this.run.out}`);
});

Then('kogen-review-check-all-failures: the run exits non-zero', function () {
  assert.ok(this.run.status !== 0 && this.run.status !== null, `${this.run.what}: exit ${this.run.status}, expected non-zero\n${this.run.out}`);
});

Then('kogen-review-check-all-failures: the output ends with this summary block:', function (block) {
  const expected = block.split('\n').map((l) => l.trimEnd());
  assert.equal(expected[0], marker, 'the expected block must start with the summary line');
  const lines = outputLines(this.run.out);
  const starts = lines.reduce((n, l) => n + (l === marker ? 1 : 0), 0);
  assert.equal(starts, 1, `${this.run.what}: expected exactly one line "${marker}", found ${starts}\n${this.run.out}`);
  assert.deepEqual(lines.slice(lines.indexOf(marker)), expected, `${this.run.what}: the output must end with the summary block\n${this.run.out}`);
});

Then("kogen-review-check-all-failures: each failed command's output is printed under its == FAIL line above the summary:", function (table) {
  const lines = outputLines(this.run.out);
  const summary = lines.indexOf(marker);
  assert.ok(summary >= 0, `${this.run.what}: no "${marker}" line\n${this.run.out}`);
  const above = lines.slice(0, summary);
  const rows = table.hashes();
  assert.deepEqual(above.filter((l) => l.startsWith('== FAIL ')), rows.map((r) => '== FAIL ' + r.command), `${this.run.what}: the == FAIL lines above the summary\n${this.run.out}`);
  for (const r of rows) {
    const at = above.indexOf('== FAIL ' + r.command);
    const next = above.findIndex((l, i) => i > at && l.startsWith('== FAIL '));
    const body = above.slice(at + 1, next < 0 ? above.length : next);
    assert.ok(body.includes(r.output), `${this.run.what}: the line "${r.output}" must appear under "== FAIL ${r.command}" above the summary\n${this.run.out}`);
  }
});

Then('kogen-review-check-all-failures: the temporary directory contains the file {string}', function (name) {
  assert.ok(this.files.includes(name), `${this.run.what}: expected the command list to have created "${name}"; the directory held: ${this.files.join(', ')}\n${this.run.out}`);
});
