const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const slug = 'reuse-the-reviewed-tree-archive';
const prefix = `${slug}: `;
const helper = path.join(__dirname, `${slug}__driver`, 'probe_test.go.txt');
const testName = 'TestReuseReviewedTreeArchive';
const checkNames = ['format', 'compile', 'vet', 'go-test'];

function configuredChecks() {
  const yaml = fs.readFileSync('.kogen/project.yaml', 'utf8');
  const block = yaml.split('  checks:\n')[1].split('  acceptance:\n')[0];
  const entries = [...block.matchAll(/- name: ([^\n]+)\n\s+run: '([^\n]+)'/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(entries.map(([name]) => name), checkNames, 'exercise all checks in .kogen/project.yaml');
  return Object.fromEntries(entries);
}

function environment() {
  const env = { ...process.env, GOFLAGS: '-trimpath' };
  for (const key of Object.keys(env)) if (key.startsWith('GIT_')) delete env[key];
  return { ...env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' };
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { env: environment(), encoding: 'utf8', timeout: 100000, maxBuffer: 8 * 1024 * 1024, ...options });
  const diagnostic = `${command} ${args.join(' ')}: exit ${result.status}; ${result.error || ''}\n${result.stdout || ''}${result.stderr || ''}`;
  assert.ok(!result.error && result.status === 0, diagnostic);
  return result;
}

// Compile the protected fixture as a same-package test via Go's overlay, without
// changing any source in the candidate checkout. Run the built binary, not a wrapper.
function observe(counts, patches = []) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `${slug}-`));
  try {
    const replace = { [path.resolve('review/zz_reuse_reviewed_tree_archive_test.go')]: helper };
    for (const files of patches) {
      for (const [file, value] of Object.entries(files)) {
        assert.equal(typeof value.patch, 'string', 'fixture controls need a unified patch');
        const target = path.join(tmp, file);
        if (!fs.existsSync(target)) {
          fs.mkdirSync(path.dirname(target), { recursive: true });
          fs.copyFileSync(file, target);
        }
        run('git', ['apply', '--no-index', '-'], { cwd: tmp, input: value.patch });
        replace[path.resolve(file)] = target;
      }
    }
    const overlay = path.join(tmp, 'overlay.json');
    const binary = path.join(tmp, 'regenerate.test');
    fs.writeFileSync(overlay, JSON.stringify({ Replace: replace }));
    run('go', ['test', '-c', '-mod=readonly', '-buildvcs=false', '-overlay', overlay, '-o', binary, './review']);
    return counts.map((count) => {
      const output = path.join(tmp, `result-${count}.json`);
      run(binary, ['-test.run', `^${testName}$`, '-test.count=1', '-test.timeout=30s'], {
        env: { ...environment(), REUSE_ARCHIVE_COUNT: String(count), REUSE_ARCHIVE_RESULT: output },
      });
      assert.ok(fs.existsSync(output), `${binary} -test.run ^${testName}$: required ${testName} was absent, skipped or ran zero times; no observation`);
      const observation = JSON.parse(fs.readFileSync(output, 'utf8'));
      assert.equal(observation.count, count, `${binary}: required ${testName} returned wrong count`);
      return observation;
    });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function shared(observations, bound) {
  const seed = 'reviewed seed\n'.repeat(600);
  for (const o of observations) {
    assert.equal(o.archives.length, bound, `${o.count} distinct commands must export the reviewed tree exactly once`);
    assert.ok(o.archives.every((line) => line.split(/\s+/).includes(o.tree)), 'the export must name the reviewed tree');
    assert.equal(o.seeds.length, o.count, 'every generator must read its checkout input');
    assert.ok(o.seeds.every((s) => s === seed), 'every command must receive unchanged reviewed-tree bytes from the shared archive');
    assert.equal(o.evidence.length, o.count, 'every generated output must be recorded');
    assert.ok(o.evidence.every((f) => f.outcome === 'summarised'), 'all commands must regenerate their expected output');
    assert.deepEqual(o.findings || [], [], 'matching regeneration must have no findings');
    assert.equal(o.candidate_seed, seed, 'regeneration must not change the candidate input');
  }
}

function privateWorkspaces(observations, absent) {
  for (const o of observations) {
    assert.equal(o.markers.length, o.count, 'every generator must report the scratch-only file');
    assert.ok(o.markers.every((s) => s === absent), 'another command must not find the scratch-only file');
    assert.equal(new Set(o.dirs).size, o.count, 'each distinct command must have its own scratch workspace');
    assert.equal(o.candidate_marker_absent, true, 'the scratch-only file must not reach the candidate checkout');
  }
}

if (require.main === module) {
  const controls = JSON.parse(fs.readFileSync(`.kogen/intents/${slug}/controls.json`, 'utf8'));
  if (process.argv[2] === '--good') {
    const observations = observe([2, 10], [controls.correct.files]);
    shared(observations, 1);
    privateWorkspaces(observations, 'absent');
    console.log('accepted single export, unchanged checkout bytes and private workspaces');
  } else if (process.argv[2] === '--bad') {
    const assertions = [
      [(o) => shared(o, 1), 'must export the reviewed tree exactly once'],
      [(o) => privateWorkspaces(o, 'absent'), 'another command must not find the scratch-only file'],
      [(o) => shared(o, 1), 'every command must receive unchanged reviewed-tree bytes'],
    ];
    assert.equal(controls.wrong.length, assertions.length);
    for (const [i, wrong] of controls.wrong.entries()) {
      const observations = observe([2], [controls.correct.files, wrong.files]);
      const [check, message] = assertions[i];
      assert.throws(() => check(observations), (e) => e.code === 'ERR_ASSERTION' && e.message.includes(message), `observer must reject ${wrong.name} at its intended assertion`);
    }
    console.log('rejected repeated exports, shared workspace and changed archive bytes');
    process.exitCode = 1;
  } else {
    throw new Error('expected --good or --bad');
  }
} else {
  const { Given, When, Then } = require('@cucumber/cucumber');
  Given(prefix + 'reviewed-tree fixtures with {int} and {int} distinct approved generators', function (a, b) {
    assert.ok(fs.existsSync(helper), 'protected Go fixture exists');
    this.reuseCounts = [a, b];
  });
  Given(prefix + 'a reviewed-tree fixture with {int} distinct approved generators', function (n) {
    assert.ok(fs.existsSync(helper), 'protected Go fixture exists');
    this.reuseCounts = [n];
  });
  When(prefix + 'regeneration runs for each reviewed tree', { timeout: 115000 }, function () {
    this.reuseObservations = observe(this.reuseCounts);
  });
  Then(prefix + 'each tree is exported exactly {int} time and every generator receives unchanged checkout files', function (bound) {
    shared(this.reuseObservations, bound);
  });
  Then(prefix + 'every workspace reports the scratch-only file as {string}', function (absent) {
    privateWorkspaces(this.reuseObservations, absent);
  });
  Given(prefix + 'the project configured checks', function () {
    this.reuseCommands = configuredChecks();
    this.reuseChecks = [];
  });
  When(prefix + 'configured check {string} runs', { timeout: 115000 }, function (name) {
    assert.ok(Object.hasOwn(this.reuseCommands, name), `unknown configured check ${name}`);
    const command = this.reuseCommands[name];
    if (name === 'go-test') {
      // Preserve the configured flags and exact package selection, but partition
      // recursive tests by package so no subprocess runs an unbounded whole suite.
      assert.deepEqual(command.split(/\s+/), ['GOFLAGS=-trimpath', 'go', 'test', './...']);
      const packages = run('go', ['list', './...']).stdout.trim().split('\n');
      assert.ok(packages.length > 0 && packages.every(Boolean), 'discover the configured Go package selection');
      const began = Date.now();
      const results = packages.map((pkg) => {
        const result = spawnSync('go', ['test', pkg], { env: environment(), encoding: 'utf8', timeout: Math.max(1, 100000 - (Date.now() - began)), maxBuffer: 8 * 1024 * 1024 });
        return { package: pkg, status: result.status, error: result.error && result.error.message, output: `${result.stdout || ''}${result.stderr || ''}` };
      });
      this.reuseChecks.push({ name, command, packages: results, status: results.every((r) => !r.error && r.status === 0) ? 0 : 1, output: JSON.stringify(results) });
    } else {
      const result = spawnSync('/bin/sh', ['-c', command], { env: environment(), encoding: 'utf8', timeout: 100000, maxBuffer: 8 * 1024 * 1024 });
      this.reuseChecks.push({ name, command, status: result.status, error: result.error && result.error.message, output: `${result.stdout || ''}${result.stderr || ''}` });
    }
  });
  Then(prefix + 'all configured checks pass', function () {
    assert.deepEqual(this.reuseChecks.map((c) => c.name), checkNames, 'run every configured check exactly once');
    for (const c of this.reuseChecks) assert.ok(!c.error && c.status === 0, `${c.name}: ${c.command}: exit ${c.status}; ${c.error || ''}\n${c.output}`);
  });
}
