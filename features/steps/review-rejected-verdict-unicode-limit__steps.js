'use strict';

const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const prefix = 'review-rejected-verdict-unicode-limit: ';
const guard = 'if round > x.maxRounds {';
const target = 'review/external.go';
const pkg = 'github.com/KogenAI/kogen-review/contract';
const command = 'go test -json -count=1 -timeout=40s ./contract';

// Change only the compiled copy. Each fault is independent, and only affects
// the guard after the first structured rejection at the requested cap.
function withGuard(before, run) {
  const original = fs.readFileSync(target, 'utf8');
  assert.equal(original.split(guard).length, 2, `could not locate the round-limit guard in ${target}`);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kogen-review-round-limit-'));
  try {
    const source = path.join(dir, 'external.go');
    const overlay = path.join(dir, 'overlay.json');
    fs.writeFileSync(source, original.replace(guard, () => `${before}\n\t\t${guard}`));
    fs.writeFileSync(overlay, JSON.stringify({Replace: {[path.resolve(target)]: source}}));
    return run(overlay);
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
}

function runTests({overlay, test} = {}) {
  const options = [ ...(overlay ? ['-overlay', overlay] : []), ...(test ? ['-run', `^${test}$`] : []) ];
  const label = `${command}${options.length ? ' ' + options.join(' ') : ''}`;
  const proc = spawnSync('go', ['test', '-json', '-count=1', '-timeout=40s', './contract', ...options], {
    encoding: 'utf8', env: {...process.env, GOFLAGS: '-trimpath'}, timeout: 95000, maxBuffer: 8 * 1024 * 1024,
  });
  const diagnostics = () => `${label} (status ${proc.status})\n${proc.error || ''}\n${proc.stderr}\n${(proc.stdout || '').slice(-6000)}`;
  assert.ok(!proc.error && !proc.signal && [0, 1].includes(proc.status), diagnostics());
  const events = proc.stdout.trim().split('\n').map(line => JSON.parse(line));
  const results = new Map();
  const started = new Set();
  const summary = [];
  for (const event of events) {
    assert.ok(!event.FailedBuild && event.Action !== 'build-fail', diagnostics());
    if (event.Package !== pkg) continue;
    if (!event.Test && ['fail', 'pass'].includes(event.Action)) summary.push(event.Action);
    if (event.Test) {
      if (event.Action === 'run') started.add(event.Test);
      if (['pass', 'fail', 'skip'].includes(event.Action)) results.set(event.Test, event.Action);
    }
  }
  assert.deepEqual(summary, [proc.status === 0 ? 'pass' : 'fail'], diagnostics());
  assert.ok(started.size > 0, `no tests ran: ${diagnostics()}`);
  assert.deepEqual(new Set(results.keys()), started, `incomplete test run: ${diagnostics()}`);
  if (test) assert.ok(started.has(test), `required ${test} did not run: ${diagnostics()}`);
  return {status: proc.status, results, diagnostics, label};
}

function detect(baseline, changed, fault, same) {
  const label = `${fault}: ${changed.label}`;
  assert.deepEqual([...changed.results.keys()].sort(), [...baseline.results.keys()].sort(),
    `${label}: the same tests must run in both conditions`);
  const differences = [...changed.results].filter(([test, result]) => baseline.results.get(test) !== result);
  assert.ok(differences.length, `${label}: the mutation survived; no Go contract test detected it`);
  assert.ok(differences.length === 1 && differences[0][1] === 'fail' && baseline.results.get(differences[0][0]) === 'pass' && changed.status === 1,
    `${label}: expected exactly one passing test to report a failure, got ${JSON.stringify(differences)}\n${changed.diagnostics()}`);
  const test = differences[0][0];
  if (same) assert.equal(test, same, `${label}: ${same} must detect this fault too`);
  return test;
}

if (require.main === module) {
  // Use real runner events for an existing test, not invented JSON. An early
  // stop breaks that test; without it the same test passes and no fault is caught.
  const mode = process.argv[2];
  assert.ok(mode === 'good' || mode === 'bad');
  const test = 'TestExternalReviewApprovesInItsOwnSession';
  const baseline = runTests({test});
  assert.equal(baseline.results.get(test), 'pass', `${test}: expected a pass from ${baseline.label}`);
  const changed = mode === 'good'
    ? withGuard('if x.maxRounds == 4 { return Result{}, executor.RoundLimit(x.maxRounds) }', overlay => runTests({overlay, test}))
    : runTests({test});
  try {
    detect(baseline, changed, 'observer control', test);
    console.log('observer detected failure in the test that ran and passed unmodified');
  } catch (error) {
    if (mode !== 'bad' || !error.message.includes('the mutation survived')) throw error;
    console.log('observer rejected a surviving mutation');
    process.exitCode = 1;
  }
} else {
  const {Given, When, Then} = require('@cucumber/cucumber');
  Given(prefix + 'the unmodified Go contract suite passes', {timeout: 110000}, function () {
    this.baseline = runTests();
    assert.equal(this.baseline.status, 0, this.baseline.diagnostics());
  });
  // When records authentic runner outcomes, including a pass with no detected
  // fault. The Then assertions check whether the regression detected each fault.
  function record(world, fault) {
    const before = `if round > x.maxRounds && x.maxRounds == ${world.cap} && invalid == 1 && v.rounds == 1 { ${fault} }`;
    world.changed = withGuard(before, overlay => runTests({overlay}));
  }
  When(prefix + 'substituting another stop at maxRounds {int} after the first round ends without a valid verdict', {timeout: 110000}, function (cap) {
    this.cap = cap;
    record(this, 'return Result{}, executor.Fail(executor.ReasonProtocol, "round-limit mutation")');
  });
  Then(prefix + 'one regression detects a stop other than the executor round-limit error', function () {
    this.regression = detect(this.baseline, this.changed, 'wrong stop');
  });
  When(prefix + 'sending a second input before returning the same round-limit error', {timeout: 110000}, function () {
    record(this, '_, _ = in.Tools.Round(ctx, sess, executor.Input{Feedback: feedback})');
  });
  Then(prefix + 'the same regression detects a second input to the fake executor', function () {
    detect(this.baseline, this.changed, 'second executor input', this.regression);
  });
  When(prefix + 'reporting {int} review requests instead of {int} without sending a second input', {timeout: 110000}, function (wrong, want) {
    record(this, `v.rounds += ${wrong - want}`);
  });
  Then(prefix + 'the same regression detects the incorrect account', function () {
    detect(this.baseline, this.changed, 'phantom review request', this.regression);
  });
}
