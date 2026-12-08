'use strict';
// Steps of Intent external-review-no-verdict-reminder. A Go driver
// (external-review-no-verdict-reminder__driver/main.go) runs one scripted external review
// (review.NewExternal over a fake executor) of a saved Git candidate and prints one JSON
// observation; the Then steps judge it with the `judge` functions below. Run directly, this file
// is the observer control: "$KOGEN_NODE" <this file> --control good|bad.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const prefix = 'external-review-no-verdict-reminder: ';
const stopRoute = (o) => (o.stop === null ? 'none' : o.stop);

const judge = {
  verdict(o, v) {
    assert.equal(o.verdict, v, `the review returned the verdict ${JSON.stringify(o.verdict)}, want ${JSON.stringify(v)}; stop ${stopRoute(o)}, invalid ${JSON.stringify(o.invalid)}`);
  },
  rounds(o, n) {
    assert.equal(o.executor_rounds, n, `the executor received ${o.executor_rounds} rounds of input, want ${n}`);
  },
  notInvalid(o) {
    assert.equal(o.stop, null, `the review stopped as ${stopRoute(o)}`);
    assert.equal(o.invalid, null, `the review has an invalid record: ${JSON.stringify(o.invalid)}`);
  },
  allowances(o, why, n) {
    const got = (o.allowances || []).filter((a) => a.why === why).length;
    assert.equal(got, n, `${got} review_allowance events with why ${why}, want ${n}; events: ${JSON.stringify(o.allowances)}`);
  },
  stopped(o, stop, reason) {
    assert.equal(o.stop, stop, `the review stopped as ${stopRoute(o)}, want ${stop}`);
    assert.ok(o.invalid, `the review has no Invalid record: ${JSON.stringify(o)}`);
    assert.equal(o.invalid.reason, reason, `the invalid reason is ${o.invalid.reason}, want ${reason}`);
  },
  count(o, n) {
    assert.ok(o.invalid, `the review has no Invalid record: ${JSON.stringify(o)}`);
    assert.equal(o.invalid.no_tool_reminder, n, `the no-tool reminder count is ${o.invalid.no_tool_reminder}, want ${n}`);
  },
  unread(o, n) {
    assert.equal(o.unread_rounds, n, `${o.unread_rounds} queued rounds were never read, want ${n}`);
  },
  contains(o, round, text) {
    const f = (o.feedbacks || [])[round - 1];
    assert.equal(typeof f, 'string', `the executor received no round ${round}; feedbacks: ${JSON.stringify(o.feedbacks)}`);
    assert.ok(f.includes(text), `the input of round ${round} does not contain ${JSON.stringify(text)}: ${JSON.stringify(f)}`);
  },
};

// ---- Observer control: observations of the driver, and mutations of them that must be rejected.

const REMIND = 'Not a valid verdict: the reviewer ended its round without a verdict. Call submit_review.';
const alw = (why, rejected, noTool) => ({ why, rejected_verdicts: rejected, no_tool_reminders: noTool });
const approved = { executor_rounds: 2, unread_rounds: 0, verdict: 'approve', stop: null, invalid: null, feedbacks: ['', REMIND], allowances: [alw('no_tool_turn', 0, 1)] };
const stoppedAtTwo = { executor_rounds: 2, unread_rounds: 1, verdict: '', stop: 'candidate/review_invalid', invalid: { reason: 'executor_no_call', rejected_verdict: 0, no_tool_reminder: 1 }, feedbacks: ['', REMIND], allowances: [alw('no_tool_turn', 0, 1)] };
const afterRefusal = { executor_rounds: 3, unread_rounds: 0, verdict: 'approve', stop: null, invalid: null,
  feedbacks: ['', 'Not a valid verdict: x. A valid example: y. Submit a corrected structured verdict.', REMIND], allowances: [alw('rejected_verdict', 1, 0), alw('no_tool_turn', 1, 1)] };

const cases = [
  { name: 'approved after one empty round', o: approved, checks: [['verdict', 'approve'], ['rounds', 2], ['notInvalid'], ['allowances', 'no_tool_turn', 1]], mutations: [
    (o) => ({ ...o, executor_rounds: 1, verdict: '', stop: 'candidate/review_invalid', invalid: { reason: 'executor_no_call', rejected_verdict: 0, no_tool_reminder: 0 }, unread_rounds: 1, allowances: [], feedbacks: [''] }),
    (o) => ({ ...o, allowances: [] }),
    (o) => ({ ...o, allowances: [alw('rejected_verdict', 1, 0)] }),
    (o) => ({ ...o, executor_rounds: 3 }),
    (o) => ({ ...o, stop: 'candidate/review_invalid', invalid: { reason: 'executor_no_call', rejected_verdict: 0, no_tool_reminder: 1 } }) ] },
  { name: 'two empty rounds', o: stoppedAtTwo, checks: [['rounds', 2], ['stopped', 'candidate/review_invalid', 'executor_no_call'], ['count', 1], ['unread', 1]], mutations: [
    (o) => ({ ...o, executor_rounds: 3, unread_rounds: 0, verdict: 'approve', stop: null, invalid: null }),
    (o) => ({ ...o, executor_rounds: 3, unread_rounds: 0, invalid: { ...o.invalid, no_tool_reminder: 2 } }),
    (o) => ({ ...o, executor_rounds: 1, invalid: { ...o.invalid, no_tool_reminder: 0 } }),
    (o) => ({ ...o, invalid: { ...o.invalid, no_tool_reminder: 0 } }),
    (o) => ({ ...o, invalid: { ...o.invalid, reason: 'rejected_verdict_exhausted' } }),
    (o) => ({ ...o, unread_rounds: 0 }),
    (o) => ({ ...o, invalid: null, stop: null }) ] },
  { name: 'reminder is the feedback', o: approved, checks: [['contains', 2, 'Call submit_review.']], mutations: [
    (o) => ({ ...o, feedbacks: ['', ''] }),
    (o) => ({ ...o, feedbacks: ['', 'Submit a corrected structured verdict.'] }),
    (o) => ({ ...o, feedbacks: ['Call submit_review.', ''] }),
    (o) => ({ ...o, feedbacks: [''] }) ] },
  { name: 'refused then empty then approve', o: afterRefusal, checks: [['verdict', 'approve'], ['rounds', 3], ['notInvalid'], ['allowances', 'rejected_verdict', 1], ['allowances', 'no_tool_turn', 1], ['contains', 3, 'Call submit_review.']], mutations: [
    (o) => ({ ...o, executor_rounds: 2, verdict: '', stop: 'candidate/review_invalid', invalid: { reason: 'executor_no_call', rejected_verdict: 1, no_tool_reminder: 0 }, allowances: [alw('rejected_verdict', 1, 0)], feedbacks: ['', o.feedbacks[1]] }),
    (o) => ({ ...o, allowances: [alw('no_tool_turn', 1, 1)] }),
    (o) => ({ ...o, allowances: [alw('rejected_verdict', 1, 0)] }),
    (o) => ({ ...o, feedbacks: [o.feedbacks[0], o.feedbacks[1], ''] }) ] },
];

function control(mode) {
  if (mode === 'bad') {
    // What the driver printed on the unchanged tree for the first scenario: the review ends at
    // the first empty round.
    const today = { executor_rounds: 1, unread_rounds: 1, verdict: '', stop: 'candidate/review_invalid', invalid: { reason: 'executor_no_call', rejected_verdict: 0, no_tool_reminder: 0 }, feedbacks: [''], allowances: [] };
    try {
      judge.verdict(today, 'approve');
    } catch (e) {
      console.log('rejected the stop at the first empty round');
      process.exitCode = 1;
      return;
    }
    throw new Error('the stop at the first empty round was accepted');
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
      const bin = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'external-noverdict-bin-')), 'driver');
      temps.push(path.dirname(bin));
      const r = spawnSync('go', ['build', '-buildvcs=false', '-o', bin, './features/steps/external-review-no-verdict-reminder__driver'], { cwd: checkout, encoding: 'utf8', timeout: 110000, env: isolated({}) });
      driver = { bin, status: r.status, output: `${r.stdout || ''}${r.stderr || ''}${r.error || ''}` };
    }
    assert.equal(driver.status, 0, `go build of the review driver exited ${driver.status}:\n${driver.output}`);
    this.bin = driver.bin;
  });

  Given(prefix + 'the fake executor runs these rounds in order, "no_call" being a round that ends without a verdict:', function (doc) {
    this.rounds = JSON.parse(doc);
    assert.ok(Array.isArray(this.rounds) && this.rounds.every((r) => r === 'no_call' || (r && typeof r === 'object')), 'the scripted rounds are not a list of "no_call" and verdict objects');
  });

  When(prefix + 'an external review with a round cap of {int} runs', { timeout: 100000 }, function (cap) {
    assert.ok(this.bin && this.rounds, 'build the driver and script the executor first');
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'external-noverdict-home-'));
    temps.push(home);
    const r = spawnSync(this.bin, [], { cwd: home, input: JSON.stringify({ rounds: this.rounds, max_rounds: cap }), encoding: 'utf8', timeout: 90000, env: isolated({ HOME: home }) });
    assert.equal(r.status, 0, `the review driver exited ${r.status}${r.signal ? ` (signal ${r.signal})` : ''}:\n${r.stdout}${r.stderr}${r.error || ''}`);
    this.observed = JSON.parse(r.stdout);
  });

  const observed = (world) => {
    assert.ok(world.observed, 'no review ran: use "an external review with a round cap of N runs" first');
    return world.observed;
  };

  Then(prefix + 'the review returned the verdict {string}', function (v) { judge.verdict(observed(this), v); });
  Then(prefix + 'the executor received {int} rounds of input', function (n) { judge.rounds(observed(this), n); });
  Then(prefix + 'the review did not stop as invalid', function () { judge.notInvalid(observed(this)); });
  Then(prefix + 'the run log has {int} review_allowance event(s) with why {string}', function (n, why) { judge.allowances(observed(this), why, n); });
  Then(prefix + 'the review stopped as {string} with reason {string}', function (stop, reason) { judge.stopped(observed(this), stop, reason); });
  Then(prefix + 'the invalid record shows a no-tool reminder count of {int}', function (n) { judge.count(observed(this), n); });
  Then(prefix + 'the queued approve was never read', function () { judge.unread(observed(this), 1); });
  Then(prefix + 'the input of round {int} contains {string}', function (round, text) { judge.contains(observed(this), round, text); });

  After(function () {
    for (const t of temps.splice(0)) if (t !== (driver && path.dirname(driver.bin))) fs.rmSync(t, { recursive: true, force: true });
  });
}
