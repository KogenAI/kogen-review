'use strict';
// Steps of Intent external-review-three-verdict-corrections. A Go driver
// (external-review-three-verdict-corrections__driver/main.go) runs one scripted external review
// (review.NewExternal over a fake executor) of a saved Git candidate and prints one JSON
// observation; the Then steps judge it with the `judge` functions below. Run directly, this file
// is the observer control: "$KOGEN_NODE" <this file> --control good|bad.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const prefix = 'external-review-three-verdict-corrections: ';
const stopRoute = (o) => (o.stop === null ? 'none' : o.stop);
const refusals = (o) => (o.allowances || []).filter((a) => a.why === 'rejected_verdict').map((a) => a.rejected_verdicts).join(', ');

const judge = {
  approved(o) {
    assert.equal(o.stop, null, `the review stopped: ${stopRoute(o)}; ${JSON.stringify(o)}`);
    assert.equal(o.verdict, 'approve', `the review returned verdict ${JSON.stringify(o.verdict)}, not approve`);
    assert.equal(o.recorded_verdict, 'approve', 'the approval was not recorded');
  },
  rounds(o, n) {
    assert.equal(o.executor_rounds, n, `the executor received ${o.executor_rounds} rounds of input, want ${n}`);
  },
  corrections(o, list) {
    assert.ok((o.allowances || []).every((a) => a.why === 'rejected_verdict'), `unexpected review_allowance why: ${JSON.stringify(o.allowances)}`);
    assert.equal(refusals(o), list, `review_allowance events with why rejected_verdict are numbered [${refusals(o)}], want [${list}]`);
  },
  stopped(o, stop, reason) {
    assert.equal(o.stop, stop, `the review stopped as ${stopRoute(o)}, want ${stop}`);
    assert.ok(o.invalid, `the review has no Invalid record: ${JSON.stringify(o)}`);
    assert.equal(o.invalid.reason, reason, `the invalid reason is ${o.invalid.reason}, want ${reason}`);
  },
  count(o, n) {
    assert.ok(o.invalid, `the review has no Invalid record: ${JSON.stringify(o)}`);
    assert.equal(o.invalid.rejected_verdict, n, `the rejected-verdict count is ${o.invalid.rejected_verdict}, want ${n}`);
  },
  unread(o, n) {
    assert.equal(o.unread_rounds, n, `${o.unread_rounds} queued rounds were never read, want ${n}`);
  },
  changes(o, n) {
    assert.notEqual(o.stop, 'candidate/review_invalid', `the review stopped as review_invalid: ${JSON.stringify(o)}`);
    assert.equal(o.verdict, 'changes', `the review returned verdict ${JSON.stringify(o.verdict)}, not changes`);
    assert.equal(o.findings, n, `the verdict has ${o.findings} findings, want ${n}`);
    assert.equal(o.recorded_verdict, 'changes', 'the changes verdict was not recorded as submitted');
  },
  roundLimit(o) {
    assert.equal(o.stop, 'candidate/executor_round_limit', `the review stopped as ${stopRoute(o)}, want candidate/executor_round_limit`);
    assert.equal(o.invalid, null, `the review has an Invalid record: ${JSON.stringify(o.invalid)}`);
  },
  requests(o, n) {
    assert.equal(o.requests, n, `the account records ${o.requests} review requests, want ${n}`);
  },
};

// ---- Observer control: observations of the driver, and mutations of them that must be rejected.

const allow = (n) => Array.from({ length: n }, (_, i) => ({ why: 'rejected_verdict', rejected_verdicts: i + 1 }));
const base = { allowances: [], executor_rounds: 0, findings: 0, invalid: null, recorded_verdict: null, requests: 0, stop: null, unread_rounds: 0, verdict: '' };
const exhausted = (n, rounds, unread) => ({ ...base, allowances: allow(n), executor_rounds: rounds, requests: rounds, unread_rounds: unread, stop: 'candidate/review_invalid', invalid: { reason: 'rejected_verdict_exhausted', rejected_verdict: rounds } });
// What the driver printed for each scenario of the feature with the cap of 3 corrections.
const goodThird = { ...base, allowances: allow(3), executor_rounds: 4, requests: 4, recorded_verdict: 'approve', verdict: 'approve' };
const goodFourth = exhausted(3, 4, 1);
const goodReset = { ...base, allowances: allow(2), executor_rounds: 3, requests: 3, findings: 1, recorded_verdict: 'changes', verdict: 'changes', stop: 'candidate/review_blocked' };
const goodLimit = { ...base, allowances: allow(2), executor_rounds: 2, requests: 2, unread_rounds: 2, stop: 'candidate/executor_round_limit' };
// What the driver printed on the unchanged tree for the first scenario: the second refusal ended it.
const today = { ...exhausted(1, 2, 2) };

const cases = [
  { name: 'third', o: goodThird, checks: [['approved'], ['rounds', 4], ['corrections', '1, 2, 3']], mutations: [
    (o) => ({ ...today }), (o) => ({ ...o, executor_rounds: 3 }), (o) => ({ ...o, allowances: allow(2) }), (o) => ({ ...o, recorded_verdict: null }), (o) => ({ ...o, stop: 'candidate/review_invalid' }) ] },
  { name: 'fourth', o: goodFourth, checks: [['stopped', 'candidate/review_invalid', 'rejected_verdict_exhausted'], ['count', 4], ['rounds', 4], ['unread', 1], ['corrections', '1, 2, 3']], mutations: [
    (o) => ({ ...o, invalid: { ...o.invalid, rejected_verdict: 3 } }), (o) => ({ ...o, executor_rounds: 5, unread_rounds: 0 }), (o) => ({ ...o, unread_rounds: 0 }), (o) => ({ ...o, stop: 'candidate/executor_round_limit' }), (o) => ({ ...o, invalid: null }), (o) => ({ ...o, allowances: allow(2) }) ] },
  { name: 'reset', o: goodReset, checks: [['changes', 1], ['corrections', '1, 2']], mutations: [
    (o) => ({ ...today }), (o) => ({ ...o, allowances: allow(3) }), (o) => ({ ...o, recorded_verdict: null }), (o) => ({ ...o, findings: 0 }), (o) => ({ ...o, verdict: 'approve' }) ] },
  { name: 'limit', o: goodLimit, checks: [['roundLimit'], ['rounds', 2], ['requests', 2]], mutations: [
    (o) => ({ ...o, stop: 'candidate/review_invalid', invalid: { reason: 'rejected_verdict_exhausted', rejected_verdict: 4 } }), (o) => ({ ...o, executor_rounds: 4, requests: 4 }), (o) => ({ ...o, requests: 1 }), (o) => ({ ...o, stop: null }) ] },
];

function control(mode) {
  if (mode === 'bad') {
    try {
      judge.approved(today);
    } catch (e) {
      console.log('rejected the review that stopped at the second refused verdict');
      process.exitCode = 1;
      return;
    }
    throw new Error('the review that stopped at the second refused verdict was accepted');
  }
  for (const c of cases) {
    for (const [name, ...args] of c.checks) judge[name](c.o, ...args);
    c.mutations.forEach((mutate, i) => {
      const o = mutate(c.o);
      assert.throws(() => { for (const [name, ...args] of c.checks) judge[name](o, ...args); }, assert.AssertionError, `case ${c.name}: mutation ${i + 1} was accepted`);
    });
  }
  console.log('observer controls passed');
}

if (require.main === module) {
  assert.ok(process.argv[2] === '--control' && ['good', 'bad'].includes(process.argv[3]), 'usage: <this file> --control good|bad');
  control(process.argv[3]);
} else {
  steps();
}

// ---- The scripted review.

function steps() {
  const { Given, When, Then, After } = require('@cucumber/cucumber');
  const checkout = process.cwd();
  let driver = null; // the one build of this process: {bin, status, output}
  const temps = [];

  const isolated = (extra) => {
    const env = {};
    for (const [k, v] of Object.entries(process.env)) {
      if (!k.startsWith('GIT_') && !k.startsWith('KOGEN_ACCEPTANCE_')) env[k] = v;
    }
    return { ...env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', ...extra };
  };

  Given(prefix + 'the external review driver is built', { timeout: 120000 }, function () {
    if (!driver) {
      const bin = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'external-corrections-bin-')), 'driver');
      temps.push(path.dirname(bin));
      const r = spawnSync('go', ['build', '-buildvcs=false', '-o', bin, './features/steps/external-review-three-verdict-corrections__driver'], { cwd: checkout, encoding: 'utf8', timeout: 110000, env: isolated({}) });
      driver = { bin, status: r.status, output: `${r.stdout || ''}${r.stderr || ''}${r.error || ''}` };
    }
    assert.equal(driver.status, 0, `go build of the review driver exited ${driver.status}:\n${driver.output}`);
    this.bin = driver.bin;
  });

  Given(prefix + 'the fake executor returns these structured verdicts in order:', function (doc) {
    this.rounds = JSON.parse(doc);
    assert.ok(Array.isArray(this.rounds) && this.rounds.every((r) => r && typeof r === 'object'), 'the scripted verdicts are not a list of objects');
  });

  When(prefix + 'an external review with a round cap of {int} runs', { timeout: 100000 }, function (cap) {
    assert.ok(this.bin && this.rounds, 'build the driver and script the executor first');
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'external-corrections-home-'));
    temps.push(home);
    const r = spawnSync(this.bin, [], { cwd: home, input: JSON.stringify({ rounds: this.rounds, max_rounds: cap }), encoding: 'utf8', timeout: 90000, env: isolated({ HOME: home }) });
    assert.equal(r.status, 0, `the review driver exited ${r.status}${r.signal ? ` (signal ${r.signal})` : ''}:\n${r.stdout}${r.stderr}${r.error || ''}`);
    this.observed = JSON.parse(r.stdout);
  });

  const observed = (world) => {
    assert.ok(world.observed, 'no review ran: use "an external review with a round cap of N runs" first');
    return world.observed;
  };

  Then(prefix + 'the review returned the approval with no stop', function () { judge.approved(observed(this)); });
  Then(prefix + 'the executor received {int} rounds of input', function (n) { judge.rounds(observed(this), n); });
  Then(prefix + 'the run log holds review_allowance events with why rejected_verdict for refusals {string}', function (list) { judge.corrections(observed(this), list); });
  Then(prefix + 'the review stopped as {string} with reason {string}', function (stop, reason) { judge.stopped(observed(this), stop, reason); });
  Then(prefix + 'the rejected-verdict count is {int}', function (n) { judge.count(observed(this), n); });
  Then(prefix + 'the queued approve was never read', function () { judge.unread(observed(this), 1); });
  Then(prefix + 'the changes verdict with {int} blocking finding(s) was returned and recorded as submitted', function (n) { judge.changes(observed(this), n); });
  Then(prefix + 'the review stopped at the executor round limit with no Invalid record', function () { judge.roundLimit(observed(this)); });
  Then(prefix + 'the account records {int} review requests', function (n) { judge.requests(observed(this), n); });

  After(function () {
    for (const t of temps.splice(0)) if (t !== (driver && path.dirname(driver.bin))) fs.rmSync(t, { recursive: true, force: true });
  });
}
