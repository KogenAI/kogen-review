const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const slug = 'quint-spec-replay-review';
const driverSource = path.join(__dirname, `${slug}__driver`, 'replay_test.go.txt');
const fixtureTest = 'TestQuintSpecReplayFixture';
const maintainedDir = path.join('contract', 'testdata', 'quint');
const sha = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const node = process.env.KOGEN_NODE || process.execPath;
const quint = process.env.KOGEN_QUINT;

function quintRun(args, cwd) {
  assert.ok(quint, 'KOGEN_QUINT is not set: the Quint tool is unavailable');
  const r = spawnSync(node, [quint, ...args], { cwd, encoding: 'utf8', timeout: 60000 });
  assert.equal(r.status, 0, `quint ${args.join(' ')} failed with exit ${r.status}: ${r.error || ''}${r.stdout}${r.stderr}`);
  return r.stdout;
}

function toolVersion() {
  return quintRun(['--version']).trim();
}

function goEnv(extra) {
  const env = { ...process.env, GOFLAGS: '-trimpath', ...extra };
  for (const k of Object.keys(env)) if (k.startsWith('GIT_')) delete env[k];
  return Object.assign(env, { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' });
}

// goTest runs the selected tests with go test -json and returns the exit status and, per test, its actions.
function goTest(args, env, tmp) {
  const command = `go test -json -count=1 -mod=readonly -buildvcs=false ${args.join(' ')}`;
  const r = spawnSync('go', ['test', '-json', '-count=1', '-mod=readonly', '-buildvcs=false', ...args], { env: goEnv(env), encoding: 'utf8', timeout: 100000, maxBuffer: 4 * 1024 * 1024 });
  assert.ifError(r.error && new Error(`${command}: could not complete: ${r.error}`));
  let events;
  try {
    events = r.stdout.trim().split('\n').filter(Boolean).map((line) => JSON.parse(line));
  } catch (e) {
    throw new Error(`${command}: invalid JSON, exit ${r.status}: ${e.message}\n${r.stdout}\n${r.stderr}`);
  }
  const actions = (name) => events.filter((e) => e.Test === name && ['run', 'pass', 'skip', 'fail'].includes(e.Action)).map((e) => e.Action).join(',');
  const output = events.map((e) => e.Output || '').join('');
  return { command, status: r.status, actions, output: `${r.stderr}${output}` };
}

// seed builds one fixture-owned scratch root: the driver, a uniquely named Quint model written
// here, the trace Quint generates from it and the path inventory.
function seed(kind) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'qsr-fixture-'));
  const id = `qsr_${kind.replace(/-/g, '_')}_${crypto.randomBytes(4).toString('hex')}`;
  const changedRepairs = kind === 'wrong-result' ? 0 : 1;
  fs.writeFileSync(path.join(root, `${id}.qnt`), `module ${id} {
  var stage: int
  var repairs: int
  var verdict: str
  action init = all { stage' = 0, repairs' = 0, verdict' = "none" }
  action greenApproval = all { stage == 0, stage' = 1, repairs' = 0, verdict' = "approve" }
  action changedApproval = all { stage == 1, stage' = 2, repairs' = ${changedRepairs}, verdict' = "approve" }
  action step = any { greenApproval, changedApproval }
}
`);
  quintRun(['run', `${id}.qnt`, '--init=init', '--step=step', '--mbt', '--max-steps=2', '--max-samples=1', '--seed=1', '--backend=typescript', '--out-itf=trace.itf.json'], root);
  const required = ['greenApproval', 'changedApproval'].concat(kind === 'omitted-path' ? ['refusedApproval'] : []);
  fs.writeFileSync(path.join(root, 'paths.json'), JSON.stringify({ required }));
  fs.copyFileSync(driverSource, path.join(root, 'replay_test.go.txt'));
  return { kind, root, id, required };
}

// replay runs the seeded driver against the real Review code of the checkout under test.
function replay(fx) {
  assert.equal(sha(fs.readFileSync(path.join(fx.root, 'replay_test.go.txt'))), sha(fs.readFileSync(driverSource)), `${fx.kind} root does not hold the same driver`);
  const overlay = path.join(fx.root, 'overlay.json');
  fs.writeFileSync(overlay, JSON.stringify({ Replace: { [path.resolve('contract/zz_quint_spec_replay_fixture_test.go')]: path.join(fx.root, 'replay_test.go.txt') } }));
  const r = goTest(['-overlay', overlay, '-run', `^${fixtureTest}$`, './contract'], { QSR_FIXTURE_DIR: fx.root });
  assert.ok(r.status === 0 && r.actions(fixtureTest) === 'run,pass', `${r.command}: ${fixtureTest} in the ${fx.kind} root: exit ${r.status}, events ${r.actions(fixtureTest) || 'none'}\n${r.output}`);
  return { status: r.status, report: JSON.parse(fs.readFileSync(path.join(fx.root, 'report.json'), 'utf8')) };
}

// accepted is the acceptance assertion over a replay report; it ignores the Go exit status.
function accepted(report) {
  assert.deepEqual(report.missing, [], `missing required path(s): ${report.missing.join(', ')}`);
  const bad = report.steps.filter((s) => !s.matches);
  assert.deepEqual(bad, [], `replay mismatch: ${bad.map((s) => `${s.action} repairs ${s.got_repairs}, model ${s.want_repairs}`).join('; ')}`);
  assert.deepEqual([...report.executed].sort(), [...report.required].sort(), 'executed paths differ from the required paths');
}

function candidateDigest() {
  const r = spawnSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  assert.equal(r.status, 0, `git ls-files: ${r.stderr}`);
  const h = crypto.createHash('sha256');
  for (const f of r.stdout.split('\0').filter(Boolean).sort()) {
    if (fs.existsSync(f) && fs.statSync(f).isFile()) h.update(`${f}\0${sha(fs.readFileSync(f))}\n`);
  }
  return h.digest('hex');
}

// recordEvidence retains the exact candidate, tool and trace identities of an accepted replay.
function recordEvidence(fx, report) {
  const trace = fs.readFileSync(path.join(fx.root, 'trace.itf.json'));
  const evidence = { candidate: candidateDigest(), tool: { name: 'quint', version: toolVersion() }, trace: { sha256: sha(trace) }, required: report.required, executed: report.executed };
  fs.writeFileSync(path.join(fx.root, 'evidence.json'), JSON.stringify(evidence));
  return evidence;
}

function observePositive(fx) {
  const { status, report } = replay(fx);
  assert.equal(status, 0);
  accepted(report);
  const evidence = recordEvidence(fx, report);
  assert.match(evidence.candidate, /^[0-9a-f]{64}$/, 'candidate identity');
  assert.equal(evidence.candidate, candidateDigest(), 'candidate identity must recompute');
  assert.equal(evidence.tool.version, toolVersion(), 'tool identity');
  assert.equal(evidence.trace.sha256, sha(fs.readFileSync(path.join(fx.root, 'trace.itf.json'))), 'trace identity');
  const actions = JSON.parse(fs.readFileSync(path.join(fx.root, 'trace.itf.json'), 'utf8')).states.map((s) => s['mbt::actionTaken']);
  for (const p of evidence.executed) assert.ok(actions.includes(p), `executed path ${p} is not in the Quint trace`);
  return evidence;
}

function observeOmitted(fx) {
  const { status, report } = replay(fx);
  assert.equal(status, 0, 'the Go test must exit zero');
  assert.throws(() => accepted(report), { name: 'AssertionError', message: /missing required path\(s\): \S+/ });
  assert.deepEqual(report.steps.filter((s) => !s.matches), [], 'an omitted path must not also be a result mismatch');
  return report.missing;
}

function observeWrong(fx) {
  const { status, report } = replay(fx);
  assert.equal(status, 0, 'the Go test must exit zero');
  assert.throws(() => accepted(report), { name: 'AssertionError', message: /replay mismatch: changedApproval repairs 1, model 0/ });
  assert.deepEqual(report.missing, [], 'a wrong result must not also be a missing path');
}

// Maintained artifacts, found by type under the maintained Review test suite.
function maintained() {
  const list = (dir, ok) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter(ok).map((f) => path.join(dir, f)) : []);
  const models = list(maintainedDir, (f) => f.endsWith('.qnt'));
  const inventories = list(maintainedDir, (f) => f.endsWith('.json') && !f.endsWith('.itf.json'));
  const drivers = list('contract', (f) => f.endsWith('_test.go')).filter((f) => fs.readFileSync(f, 'utf8').includes('testdata/quint'));
  const missing = [];
  if (models.length === 0) missing.push('model');
  if (inventories.length === 0) missing.push('path inventory');
  if (drivers.length === 0) missing.push('native driver');
  return { models, inventories, drivers, missing };
}

function assertMaintained() {
  const m = maintained();
  assert.deepEqual(m.missing, [], `missing maintained artifact type(s): ${m.missing.join(', ')} (model: .qnt, path inventory: .json and native driver: contract/*_test.go naming testdata/quint, under ${maintainedDir})`);
  return m;
}

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
}

function observeMaintained() {
  const m = assertMaintained();
  const names = [...new Set(m.drivers.flatMap((f) => [...fs.readFileSync(f, 'utf8').matchAll(/^func (Test\w+)\(/gm)].map((x) => x[1])))];
  assert.ok(names.length > 0, `no Test function in ${m.drivers.join(', ')}`);
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'qsr-maintained-'));
  try {
    // Go's own artifact mechanism: files a test retains with testing.T.ArtifactDir land under -outputdir.
    const r = goTest(['-artifacts', '-outputdir', out, '-run', `^(${names.join('|')})$`, './contract'], {});
    for (const n of names) assert.equal(r.actions(n), 'run,pass', `${r.command}: maintained test ${n} must run and pass once; exit ${r.status}, events ${r.actions(n) || 'none'}\n${r.output}`);
    assert.equal(r.status, 0, `${r.command}: exit ${r.status}\n${r.output}`);
    const files = walk(out).map((f) => ({ f, bytes: fs.readFileSync(f) }));
    const traces = [];
    const records = [];
    for (const x of files) {
      let j;
      try { j = JSON.parse(x.bytes.toString('utf8')); } catch (e) { j = null; }
      if (j && j['#meta'] && j['#meta'].format === 'ITF') traces.push({ ...x, actions: j.states.slice(1).map((s) => s['mbt::actionTaken']) });
      else records.push(x.bytes.toString('utf8'));
    }
    assert.ok(traces.length > 0, `no retained Quint (ITF) trace under the test artifacts: ${files.map((x) => x.f).join(', ') || 'none'}`);
    const inventory = m.inventories.map((f) => fs.readFileSync(f, 'utf8')).join('\n');
    const model = fs.readFileSync(m.models[0]);
    const version = toolVersion();
    for (const t of traces) {
      assert.ok(t.actions.length > 0, 'the retained trace executes no path');
      for (const a of t.actions) assert.ok(inventory.includes(a), `executed path ${a} is not declared in the inventory`);
      for (const a of t.actions) assert.ok(records.some((x) => x.includes(a)), `the evidence record does not name executed path ${a}`);
      assert.ok(records.some((x) => x.includes(sha(t.bytes))), 'no evidence record carries the retained trace identity');
    }
    assert.ok(records.some((x) => x.includes(sha(model))), 'no evidence record carries the maintained model identity');
    assert.ok(records.some((x) => x.includes(version)), `no evidence record carries the Quint tool identity ${version}`);
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
}

if (require.main === module) {
  const cleanup = [];
  const mk = (kind) => { const fx = seed(kind); cleanup.push(fx.root); return fx; };
  try {
    if (process.argv[2] === '--good') {
      observePositive(mk('positive'));
      console.log('accepted the matching replay with recomputed identities');
    } else if (process.argv[2] === '--bad') {
      observeOmitted(mk('omitted-path'));
      observeWrong(mk('wrong-result'));
      console.log('rejected an omitted required path and a wrong replay result');
      process.exitCode = 1;
    } else {
      throw new Error('expected --good or --bad for the observer control');
    }
  } finally {
    for (const d of cleanup) fs.rmSync(d, { recursive: true, force: true });
  }
} else {
  const { Given, Then, After } = require('@cucumber/cucumber');
  const roots = [];
  After(function () { for (const d of roots.splice(0)) fs.rmSync(d, { recursive: true, force: true }); });
  Given(slug + ': the checkout under test', function () {
    assert.ok(fs.existsSync('contract') && fs.existsSync('review'), 'the Review checkout has no contract and review packages');
  });
  Given(slug + ': a {string} fixture root seeded with the native replay driver, a uniquely named Quint model and its generated trace', { timeout: 90000 }, function (kind) {
    this.fx = seed(kind);
    roots.push(this.fx.root);
  });
  Then(slug + ': the maintained model, path inventory and native replay driver all exist, with every missing type reported together', function () {
    assertMaintained();
  });
  Then(slug + ': the maintained replay passes on the candidate, executes every declared required path and retains source, tool and trace identities that match', { timeout: 115000 }, function () {
    observeMaintained();
  });
  Then(slug + ': the replay executes every required path, every observed result matches the model and the candidate, tool and trace identities are recorded', { timeout: 115000 }, function () {
    observePositive(this.fx);
  });
  Then(slug + ': the acceptance assertion rejects the replay for a missing required path although the Go test exited zero and no result mismatched', { timeout: 115000 }, function () {
    observeOmitted(this.fx);
  });
  Then(slug + ': the acceptance assertion rejects the replay for a result mismatch although the Go test exited zero and no required path is missing', { timeout: 115000 }, function () {
    observeWrong(this.fx);
  });
}
