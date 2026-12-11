'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { Then } = require('@cucumber/cucumber');

const prefix = 'release-held-kogen-review: ';
const root = () => process.cwd();

function sh(command, cwd, extraEnv) {
  return spawnSync('sh', ['-c', command], { cwd, encoding: 'utf8', timeout: 100000, env: { ...process.env, ...extraEnv } });
}

function run(command, label) {
  const r = sh(command, root(), { GOFLAGS: '-trimpath' });
  assert.equal(r.status, 0, `${label}: \`${command}\` exited ${r.status} (signal ${r.signal})\n${r.stdout}${r.stderr}`);
}

// A scratch copy of the working tree (tracked and unignored untracked files), so a step can add a
// probe test without touching the checkout.
function scratchCopy() {
  const dest = fs.mkdtempSync(path.join(os.tmpdir(), 'release-held-kogen-review-'));
  const r = spawnSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root(), encoding: 'utf8', maxBuffer: 1 << 26 });
  assert.equal(r.status, 0, `git ls-files: ${r.stderr}`);
  for (const rel of r.stdout.split('\0').filter(Boolean)) {
    const from = path.join(root(), rel);
    if (!fs.existsSync(from) || !fs.statSync(from).isFile()) continue;
    fs.mkdirSync(path.dirname(path.join(dest, rel)), { recursive: true });
    fs.copyFileSync(from, path.join(dest, rel));
  }
  return dest;
}

function goFiles(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) {
      if (['.git', '.kogen', 'features', 'node_modules'].includes(e.name)) continue;
      goFiles(path.join(dir, e.name), out);
    } else if (e.name.endsWith('.go') && !e.name.endsWith('_test.go')) {
      out.push(path.join(dir, e.name));
    }
  }
  return out;
}

Then(prefix + 'the external review ceiling is {int} bytes', function (bytes) {
  const dir = scratchCopy();
  try {
    fs.writeFileSync(path.join(dir, 'review', 'zz_release_probe_test.go'),
      'package review\n\nimport "testing"\n\nfunc TestZZReleaseProbeCeiling(t *testing.T) { t.Logf("REVIEW_CEILING=%d", reviewCeiling) }\n');
    const r = sh('go test ./review -run ^TestZZReleaseProbeCeiling$ -v -count=1', dir);
    const out = `${r.stdout}${r.stderr}`;
    assert.equal(r.status, 0, `go test ./review (probe of reviewCeiling) exited ${r.status} (signal ${r.signal})\n${out}`);
    assert.ok(out.includes('--- PASS: TestZZReleaseProbeCeiling'), `probe test did not run and pass:\n${out}`);
    const m = /REVIEW_CEILING=(\d+)/.exec(out);
    assert.ok(m, `probe printed no REVIEW_CEILING:\n${out}`);
    assert.equal(Number(m[1]), bytes, `reviewCeiling is ${m[1]} bytes, want ${bytes}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

Then(prefix + 'no non-test Go source references provider.DefaultInputBudgetBytes', function () {
  const hits = goFiles(root(), []).filter((f) => fs.readFileSync(f, 'utf8').includes('provider.DefaultInputBudgetBytes')).map((f) => path.relative(root(), f));
  assert.deepEqual(hits, [], `non-test Go files referencing provider.DefaultInputBudgetBytes: ${hits.join(', ')}`);
});

Then(prefix + 'the compile check passes', function () {
  run('go build ./...', 'compile');
});

Then(prefix + 'the vet check passes', function () {
  run('go vet ./...', 'vet');
});

Then(prefix + 'the format check passes', function () {
  run('test -z "$(gofmt -l .)"', 'format');
});

Then(prefix + 'the consumes kogen-loop tests pass', function () {
  run('go test ./consumes/kogen-loop/', 'consumes kogen-loop tests');
});
