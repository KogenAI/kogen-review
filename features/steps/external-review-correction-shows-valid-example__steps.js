'use strict';
// Steps of Intent external-review-correction-shows-valid-example. A Go driver
// (external-review-correction-shows-valid-example__driver/main.go) runs one scripted external
// review (review.NewExternal over a fake executor) of a saved Git candidate and prints one JSON
// observation; the Then steps judge it with the `judge` functions below. Run directly, this file
// is the observer control: "$KOGEN_NODE" <this file> --control good|bad.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const prefix = 'external-review-correction-shows-valid-example: ';
const stopRoute = (o) => (o.stop === null ? 'none' : o.stop);

const judge = {
  rounds(o, n) {
    assert.equal(o.executor_rounds, n, `the executor received ${o.executor_rounds} rounds of input, want ${n}`);
  },
  starts(o, round, text) {
    const f = (o.feedbacks || [])[round - 1];
    assert.equal(typeof f, 'string', `the executor received no round ${round}; feedbacks: ${JSON.stringify(o.feedbacks)}`);
    assert.ok(f.startsWith(text), `the feedback of round ${round} does not start with ${JSON.stringify(text)}: ${JSON.stringify(f)}`);
  },
  // The text after the first occurrence of the problem must show the example (and not the other
  // verdict's example) and end with the closing sentence, the example coming before it.
  example(o, round, problem, example, closing) {
    const f = (o.feedbacks || [])[round - 1];
    assert.equal(typeof f, 'string', `the executor received no round ${round}; feedbacks: ${JSON.stringify(o.feedbacks)}`);
    const at = f.indexOf(problem);
    assert.ok(at >= 0, `the feedback of round ${round} does not name the problem ${JSON.stringify(problem)}: ${JSON.stringify(f)}`);
    const tail = f.slice(at + problem.length);
    assert.ok(tail.includes(example), `after the problem the feedback of round ${round} does not show the example ${example}: ${JSON.stringify(tail)}`);
    const other = example.startsWith('{"verdict":"changes"') ? '{"verdict":"approve"' : '{"verdict":"changes"';
    assert.ok(!tail.includes(other), `after the problem the feedback of round ${round} also shows the other example: ${JSON.stringify(tail)}`);
    assert.ok(tail.endsWith(closing), `the feedback of round ${round} does not end with ${JSON.stringify(closing)}: ${JSON.stringify(tail)}`);
    assert.ok(tail.indexOf(example) < tail.length - closing.length, `the example of round ${round} does not come before the closing sentence: ${JSON.stringify(tail)}`);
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
};

// ---- Observer control: observations of the driver, and mutations of them that must be rejected.

const APPROVE = '{"verdict":"approve","findings":[]}';
const CHANGES = '{"verdict":"changes","cannot_repair":"why scoped repair cannot proceed","findings":[{"path":"app.txt","line":1,"severity":"blocking","message":"the concrete defect"}]}';
const CLOSING = 'Submit a corrected structured verdict.';
const OUTSIDE = '../outside.txt is not a file of the repository';
const MISSING = `submit_review needs verdict (approve or changes) and a findings list; verdict must be approve or changes but was missing. A valid example: ${APPROVE}`;
const BLOCKING = 'an approve verdict cannot have blocking findings';
const fb = (problem, example) => `Not a valid verdict: ${problem}. A valid example: ${example}. ${CLOSING}`;
// A refusal of a shape: the problem already carries the approve example, as the native one does.
const shapeFb = (extra) => `Not a valid verdict: ${MISSING}${extra}`;
const base = { executor_rounds: 2, feedbacks: ['', ''], invalid: null, stop: null, unread_rounds: 0 };

const cases = [
  { name: 'changes', o: { ...base, feedbacks: ['', fb(OUTSIDE, CHANGES)] }, checks: [['starts', 2, 'Not a valid verdict: '], ['example', 2, OUTSIDE, CHANGES, CLOSING]], mutations: [
    (o) => ({ ...o, feedbacks: ['', fb(OUTSIDE, APPROVE)] }),
    (o) => ({ ...o, feedbacks: ['', `Not a valid verdict: ${OUTSIDE}. ${CLOSING}`] }),
    (o) => ({ ...o, feedbacks: ['', `Not a valid verdict: ${CHANGES} ${OUTSIDE}. ${CLOSING}`] }),
    (o) => ({ ...o, feedbacks: ['', fb(OUTSIDE, CHANGES + ' ' + APPROVE)] }),
    (o) => ({ ...o, feedbacks: ['', `Not a valid verdict: ${OUTSIDE}. A valid example: ${CHANGES}.`] }),
    (o) => ({ ...o, feedbacks: [''] }) ] },
  { name: 'approve', o: { ...base, feedbacks: ['', fb(BLOCKING, APPROVE)] }, checks: [['starts', 2, 'Not a valid verdict: '], ['example', 2, BLOCKING, APPROVE, CLOSING]], mutations: [
    (o) => ({ ...o, feedbacks: ['', fb(BLOCKING, CHANGES)] }),
    (o) => ({ ...o, feedbacks: ['', `Not a valid verdict: ${BLOCKING}. ${CLOSING}`] }),
    (o) => ({ ...o, feedbacks: ['', fb(BLOCKING, APPROVE + ' ' + CHANGES)] }) ] },
  { name: 'missing', o: { ...base, feedbacks: ['', shapeFb(`. A valid example: ${APPROVE}. ${CLOSING}`)] }, checks: [['starts', 2, 'Not a valid verdict: '], ['example', 2, MISSING, APPROVE, CLOSING]], mutations: [
    // The example the problem itself carries is not the added one.
    (o) => ({ ...o, feedbacks: ['', shapeFb(`. ${CLOSING}`)] }),
    (o) => ({ ...o, feedbacks: ['', shapeFb(`. A valid example: ${CHANGES}. ${CLOSING}`)] }) ] },
  { name: 'exhausted', o: { executor_rounds: 4, feedbacks: ['', 'x', 'x', 'x'], unread_rounds: 1, stop: 'candidate/review_invalid', invalid: { reason: 'rejected_verdict_exhausted', rejected_verdict: 4 } },
    checks: [['stopped', 'candidate/review_invalid', 'rejected_verdict_exhausted'], ['count', 4], ['rounds', 4], ['unread', 1]], mutations: [
      (o) => ({ ...o, executor_rounds: 5, unread_rounds: 0, invalid: { ...o.invalid, rejected_verdict: 5 } }),
      (o) => ({ ...o, executor_rounds: 5, unread_rounds: 0 }),
      (o) => ({ ...o, unread_rounds: 0 }),
      (o) => ({ ...o, invalid: null, stop: null }),
      (o) => ({ ...o, executor_rounds: 2, invalid: { ...o.invalid, rejected_verdict: 2 } }) ] },
];

function control(mode) {
  if (mode === 'bad') {
    // What the driver printed on the unchanged tree for the changes scenario: the bare closing sentence.
    const today = { ...base, feedbacks: ['', `Not a valid verdict: ${OUTSIDE}. ${CLOSING}`] };
    try {
      judge.example(today, 2, OUTSIDE, CHANGES, CLOSING);
    } catch (e) {
      console.log('rejected the feedback without an example');
      process.exitCode = 1;
      return;
    }
    throw new Error('the feedback without an example was accepted');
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
      const bin = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'external-example-bin-')), 'driver');
      temps.push(path.dirname(bin));
      const r = spawnSync('go', ['build', '-buildvcs=false', '-o', bin, './features/steps/external-review-correction-shows-valid-example__driver'], { cwd: checkout, encoding: 'utf8', timeout: 110000, env: isolated({}) });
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
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'external-example-home-'));
    temps.push(home);
    const r = spawnSync(this.bin, [], { cwd: home, input: JSON.stringify({ rounds: this.rounds, max_rounds: cap }), encoding: 'utf8', timeout: 90000, env: isolated({ HOME: home }) });
    assert.equal(r.status, 0, `the review driver exited ${r.status}${r.signal ? ` (signal ${r.signal})` : ''}:\n${r.stdout}${r.stderr}${r.error || ''}`);
    this.observed = JSON.parse(r.stdout);
  });

  const observed = (world) => {
    assert.ok(world.observed, 'no review ran: use "an external review with a round cap of N runs" first');
    return world.observed;
  };

  Then(prefix + 'the executor received {int} rounds of input', function (n) { judge.rounds(observed(this), n); });
  Then(prefix + 'the feedback of round {int} starts with {string}', function (round, text) { judge.starts(observed(this), round, text); });
  Then(prefix + 'after the problem {string} the feedback of round {int} shows this example and then ends with {string}:', function (problem, round, closing, doc) {
    judge.example(observed(this), round, problem, doc.trim(), closing);
  });
  Then(prefix + 'the review stopped as {string} with reason {string}', function (stop, reason) { judge.stopped(observed(this), stop, reason); });
  Then(prefix + 'the rejected-verdict count is {int}', function (n) { judge.count(observed(this), n); });
  Then(prefix + 'the queued approve was never read', function () { judge.unread(observed(this), 1); });

  After(function () {
    for (const t of temps.splice(0)) if (t !== (driver && path.dirname(driver.bin))) fs.rmSync(t, { recursive: true, force: true });
  });
}
