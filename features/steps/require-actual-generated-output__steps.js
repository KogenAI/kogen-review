const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const slug = 'require-actual-generated-output';
const prefix = `${slug}: `;
const testName = 'TestAcceptanceActualGeneratedOutput';
const fixture = path.join(__dirname, `${slug}__driver`, 'probe_test.go.txt');
const hash = (s) => crypto.createHash('sha256').update(s).digest('hex');

function environment() {
  const env = { ...process.env, GOFLAGS: '-trimpath' };
  for (const key of Object.keys(env)) if (key.startsWith('GIT_')) delete env[key];
  return { ...env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' };
}

function observe(mode, patches = []) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `${slug}-`));
  const command = `go test -json -count=1 -mod=readonly -buildvcs=false -overlay <temporary overlay> -run ^${testName}$ ./review -args -actual-output-case=${mode}`;
  try {
    const env = environment();
    const replace = { [path.resolve('review/zz_acceptance_actual_generated_output_test.go')]: fixture };
    for (const [file, entries] of Object.entries(patches.reduce((all, files) => {
      for (const [name, value] of Object.entries(files)) (all[name] ||= []).push(value);
      return all;
    }, {}))) {
      const target = path.join(tmp, file);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(file, target);
      for (const entry of entries) {
        assert.equal(typeof entry.patch, 'string', 'observer controls require unified patches');
        const applied = spawnSync('git', ['apply', '--no-index', '-'], { cwd: tmp, env, input: entry.patch, encoding: 'utf8', timeout: 5000 });
        assert.equal(applied.status, 0, `control patch ${file} did not apply: ${applied.error || applied.stderr}`);
      }
      replace[path.resolve(file)] = target;
    }
    const overlay = path.join(tmp, 'overlay.json');
    fs.writeFileSync(overlay, JSON.stringify({ Replace: replace }));
    const result = spawnSync('go', ['test', '-json', '-count=1', '-mod=readonly', '-buildvcs=false', '-overlay', overlay, '-run', `^${testName}$`, './review', '-args', `-actual-output-case=${mode}`], { env, encoding: 'utf8', timeout: 100000, maxBuffer: 8 * 1024 * 1024 });
    const diagnostic = `${command}: required ${testName}; exit ${result.status}; ${result.error || ''}\n${result.stderr || ''}\n${result.stdout || ''}`;
    assert.ifError(result.error && new Error(diagnostic));
    let events;
    try { events = result.stdout.trim().split('\n').filter(Boolean).map((line) => JSON.parse(line)); }
    catch (error) { throw new Error(`${diagnostic}\ninvalid go test JSON: ${error.message}`); }
    const actions = events.filter((e) => e.Test === testName && ['run', 'pass', 'fail', 'skip'].includes(e.Action)).map((e) => e.Action);
    assert.ok(result.status === 0 && actions.join(',') === 'run,pass', `${diagnostic}\n${testName} was absent, skipped, failed or did not run exactly once: ${actions.join(',') || 'no events'}`);
    const output = events.filter((e) => e.Test === testName).map((e) => e.Output || '').join('');
    const records = output.split('\n').filter((s) => s.startsWith('ACTUAL_GENERATED_OUTPUT='));
    assert.equal(records.length, 1, `${command}: ${testName} must emit exactly one observation, got ${records.length}`);
    return JSON.parse(records[0].slice('ACTUAL_GENERATED_OUTPUT='.length));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function check(observation, mode) {
  const o = observation;
  assert.equal(o.candidate_digest, hash(o.content), 'fixture candidate digest');
  assert.equal(o.evidence.length, 1, 'one generated file must be recorded');
  const record = o.evidence[0];
  assert.equal(record.path, 'data/table.csv');
  assert.equal(record.sha256, hash(o.content));
  if (mode === 'same') {
    assert.equal(record.outcome, 'summarised', 'matching output must be summarised');
    for (const [name, text] of Object.entries({ material: o.source, retained: o.external.source, delivered: o.external.delivered })) {
      assert.ok(!text.includes(o.content), `${name} must omit full generated contents`);
      assert.ok(text.includes(`SHA-256 ${hash(o.content)}`) && text.includes('with identical output'), `${name} must carry the regenerated digest`);
    }
    assert.equal(o.external.verdict, 'approve');
    assert.ok(o.external.sessions > 0, 'external review must deliver a session');
    assert.deepEqual(o.external.evidence, o.evidence, 'persisted external generated evidence');
    assert.deepEqual(o.findings || [], [], 'matching output must have no mismatch');
  } else {
    assert.equal(record.outcome, 'kept', 'unproduced or different output must keep full contents');
    assert.ok(o.source.includes(o.content), 'review material must retain full candidate contents');
    assert.ok(!o.source.includes('with identical output'), 'kept file must not claim identical regeneration');
    if (mode === 'different') {
      const digest = hash(o.regenerated_content);
      assert.notEqual(digest, hash(o.content), 'fixture must generate different bytes');
      assert.equal(o.regenerated_digest, digest, 'mismatch must record actual regenerated digest');
      assert.equal(o.findings.length, 1, 'different output must flag one mismatch');
      assert.equal(o.findings[0].path, record.path);
      assert.equal(o.findings[0].severity, 'blocking');
      assert.ok(o.findings[0].message.includes(`reviewed SHA-256 ${hash(o.content)}, regenerated SHA-256 ${digest}`), 'mismatch finding must compare both actual digests');
    }
  }
}

if (require.main === module) {
  const controls = JSON.parse(fs.readFileSync(path.join('.kogen', 'intents', slug, 'controls.json'), 'utf8'));
  if (process.argv[2] === '--good') {
    for (const mode of ['none', 'same', 'different']) check(observe(mode, [controls.correct.files]), mode);
    console.log('accepted no-output, matching-output and different-output fixtures');
  } else if (process.argv[2] === '--bad') {
    const modes = ['none', 'same', 'different'];
    const messages = ['unproduced or different output must keep full contents', 'matching output must be summarised', 'mismatch must record actual regenerated digest'];
    assert.equal(controls.wrong.length, modes.length);
    for (const [i, wrong] of controls.wrong.entries()) {
      // Obtain a successful, real fixture observation before testing the behavioral observer.
      const observation = observe(modes[i], [controls.correct.files, wrong.files]);
      assert.throws(() => check(observation, modes[i]), (error) => error.code === 'ERR_ASSERTION' && error.message.includes(messages[i]), `must reject ${wrong.name} at its behavioral assertion`);
    }
    console.log('rejected inherited bytes, omitted matching digest and missing mismatch digest');
    process.exitCode = 1;
  } else {
    throw new Error('expected --good or --bad');
  }
} else {
  const { Given, When, Then } = require('@cucumber/cucumber');
  Given(prefix + 'a large generated candidate whose approved command {string}', function (behavior) {
    const modes = { 'exits successfully without writing any output': 'none', "writes exactly the candidate's bytes to the file's path": 'same', 'writes the file with different bytes': 'different' };
    assert.ok(Object.hasOwn(modes, behavior), `unknown fixture ${behavior}`);
    assert.ok(fs.existsSync(fixture), 'protected fixture must exist');
    this.actualOutputMode = modes[behavior];
  });
  When(prefix + 'the review regenerates the candidate in a scratch copy', { timeout: 110000 }, function () {
    this.actualOutputObservation = observe(this.actualOutputMode);
  });
  Then(prefix + 'the review keeps the full candidate contents rather than a digest', function () { check(this.actualOutputObservation, 'none'); });
  Then(prefix + 'the review replaces the candidate contents with the digest', function () { check(this.actualOutputObservation, 'same'); });
  Then(prefix + 'the review keeps the full candidate contents and flags the mismatch against the regenerated digest', function () { check(this.actualOutputObservation, 'different'); });
}
