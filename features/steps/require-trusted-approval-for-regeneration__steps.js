const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const slug = 'require-trusted-approval-for-regeneration';
const prefix = `${slug}: `;
const scenarioTest = 'TestAcceptanceRegenerationApproval';
const fixture = path.join(__dirname, `${slug}__driver`, 'probe_test.go.txt');
const generated = 'review/generated.go';

const isolatedEnv = () => {
  const env = { ...process.env, GOFLAGS: '-trimpath' };
  for (const k of Object.keys(env)) {
    if (k.startsWith('GIT_')) delete env[k];
  }
  return Object.assign(env, { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' });
};

// Runs the probe test once, as an overlay file of the review package, and requires that it ran and
// passed. `patches` (Feasibility controls only) rewrite review/generated.go in a scratch copy.
function observe(approval, patches = []) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'regeneration-approval-test-'));
  const command = `go test -json -count=1 -mod=readonly -buildvcs=false -overlay <temporary overlay> -run ^${scenarioTest}$ ./review -args -regeneration-approval=${approval}`;
  try {
    const env = isolatedEnv();
    const replace = { [path.resolve('review/zz_acceptance_regeneration_approval_test.go')]: fixture };
    if (patches.length !== 0) {
      const local = path.join(tmp, generated);
      fs.mkdirSync(path.dirname(local));
      fs.copyFileSync(generated, local);
      for (const patch of patches) {
        const r = spawnSync('git', ['apply', '--no-index', '-'], { cwd: tmp, env, input: patch, encoding: 'utf8', timeout: 5000 });
        assert.equal(r.status, 0, `${command}: control failed to apply: ${r.error || r.stderr}`);
      }
      replace[path.resolve(generated)] = local;
    }
    const overlay = path.join(tmp, 'overlay.json');
    fs.writeFileSync(overlay, JSON.stringify({ Replace: replace }));
    const args = ['test', '-json', '-count=1', '-mod=readonly', '-buildvcs=false', '-overlay', overlay, '-run', `^${scenarioTest}$`, './review', '-args', `-regeneration-approval=${approval}`];
    const r = spawnSync('go', args, { env, encoding: 'utf8', timeout: 100000, maxBuffer: 4 * 1024 * 1024 });
    assert.ifError(r.error && new Error(`${command}: could not complete: ${r.error}`));
    let events;
    try {
      events = r.stdout.trim().split('\n').filter(Boolean).map((line) => JSON.parse(line));
    } catch (e) {
      throw new Error(`${command}: invalid JSON, exit ${r.status}: ${e.message}\n${r.stdout}\n${r.stderr}`);
    }
    const actions = events.filter((e) => e.Test === scenarioTest && ['run', 'pass', 'skip', 'fail'].includes(e.Action)).map((e) => e.Action);
    const output = events.map((e) => e.Output || '').join('');
    assert.ok(r.status === 0 && actions.join(',') === 'run,pass',
      `${command}: required ${scenarioTest} to run and pass once; exit ${r.status}, events ${actions.join(',') || 'none'}\n${r.stderr}${output}`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

if (require.main === module) {
  // Qualify this observer against the correct implementation and each wrong one.
  const controls = JSON.parse(fs.readFileSync(path.join('.kogen', 'intents', slug, 'controls.json'), 'utf8'));
  const correct = controls.correct.files[generated].patch;
  if (process.argv[2] === '--good') {
    observe('unapproved', [correct]);
    observe('approved', [correct]);
    console.log('unapproved and approved regeneration cases passed');
  } else if (process.argv[2] === '--bad') {
    const diagnostics = [
      { approval: 'unapproved', text: 'regeneration command launched: true, want false' },
      { approval: 'approved', text: 'regeneration command launched: false, want true' },
      { approval: 'unapproved', text: 'fixture review did not approve in parts without findings' },
      { approval: 'unapproved', text: 'misses the full text of the generated file whose command is not approved' },
      { approval: 'unapproved', text: 'regeneration command launched: true, want false' },
    ];
    assert.equal(controls.wrong.length, diagnostics.length, 'control cases do not cover the expected failures');
    for (const [i, wrong] of controls.wrong.entries()) {
      const d = diagnostics[i];
      assert.throws(() => observe(d.approval, [correct, wrong.files[generated].patch]),
        { name: 'AssertionError', message: new RegExp(`exit 1, events run,fail[\\s\\S]*${d.text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) },
        `${scenarioTest} must run and reject ${wrong.name} for ${d.text}`);
    }
    console.log('rejected a launched unapproved command, a refused approved command, a finding in place of kept text, a summarised unapproved file and an approval read from the candidate tree');
    process.exitCode = 1;
  } else {
    throw new Error('expected --good or --bad for the observer control');
  }
} else {
  const { Given, Then } = require('@cucumber/cucumber');
  const checkout = process.cwd();

  Then(prefix + 'a generated file whose regeneration command only its own header and the candidate tree name is never launched and its full text stays in the review', { timeout: 110000 }, function () {
    observe('unapproved');
  });

  Then(prefix + 'the same command listed among the configured commands of the project is launched and its file is summarised', { timeout: 110000 }, function () {
    observe('approved');
  });

  // ---- The configured checks of .kogen/project.yaml.
  const COMMANDS = ['test -z "$(gofmt -l .)"', 'go build ./...', 'go vet ./...', 'GOFLAGS=-trimpath go test ./...'];

  Given(prefix + 'the checks of .kogen\\/project.yaml are format, compile, vet and go-test', function () {
    const text = fs.readFileSync(path.join(checkout, '.kogen/project.yaml'), 'utf8');
    for (const c of COMMANDS) assert.ok(text.includes(c), `.kogen/project.yaml does not carry the check command ${JSON.stringify(c)}`);
  });

  const sh = (command, timeout) => {
    const r = spawnSync('sh', ['-c', command], { cwd: checkout, encoding: 'utf8', timeout, env: isolatedEnv() });
    return { status: r.status, output: `${r.stdout || ''}${r.stderr || ''}${r.error || ''}` };
  };

  Then(prefix + 'the format, compile and vet checks pass', { timeout: 120000 }, function () {
    for (const c of COMMANDS.slice(0, 3)) {
      const r = sh(c, 110000);
      assert.equal(r.status, 0, `check ${JSON.stringify(c)} exited ${r.status}:\n${r.output}`);
    }
  });

  // The go-test check, narrowed to the review package, the only package whose code and tests
  // change (the whole `go test ./...` would not fit the step's time limit).
  Then(prefix + 'the go-test check passes for the review package', { timeout: 120000 }, function () {
    const r = sh('GOFLAGS=-trimpath go test ./review/', 115000);
    assert.equal(r.status, 0, `go test ./review/ exited ${r.status}:\n${r.output.slice(-3000)}`);
  });
}
