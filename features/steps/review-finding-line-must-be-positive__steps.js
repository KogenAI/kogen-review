'use strict';
// Steps of Intent review-finding-line-must-be-positive. A Go driver
// (review-finding-line-must-be-positive__driver/main.go) runs one scripted external review
// (review.NewExternal over a fake executor) of a saved Git candidate and prints one JSON
// observation; the Then steps judge it with the `judge` functions below. Run directly, this file
// is the observer control: "$KOGEN_NODE" <this file> --control good|bad.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const prefix = 'review-finding-line-must-be-positive: ';
const OPENING = 'Not a valid verdict: ';
const EXAMPLE_AT = '. A valid example: ';

// The problem text the feedback of a round tells: the text between the opening and the example.
function told(o, round) {
  const f = (o.feedbacks || [])[round - 1];
  assert.equal(typeof f, 'string', `the executor received no round ${round}; feedbacks: ${JSON.stringify(o.feedbacks)}`);
  assert.ok(f.startsWith(OPENING), `the feedback of round ${round} does not start with ${JSON.stringify(OPENING)}: ${JSON.stringify(f.slice(0, 200))}`);
  const at = f.lastIndexOf(EXAMPLE_AT);
  assert.ok(at >= OPENING.length, `the feedback of round ${round} has no valid example after its problems: ${JSON.stringify(f.slice(-200))}`);
  return f.slice(OPENING.length, at);
}

const judge = {
  rounds(o, n) {
    assert.equal(o.executor_rounds, n, `the executor received ${o.executor_rounds} rounds of input, want ${n}; feedbacks: ${JSON.stringify(o.feedbacks)}`);
  },
  lineProblem(o, round, file) {
    const text = told(o, round);
    assert.ok(text.includes(file), `the problem told in round ${round} does not name ${JSON.stringify(file)}: ${JSON.stringify(text)}`);
    assert.ok(/line must be 1 or more/i.test(text), `the problem told in round ${round} does not say the line must be 1 or more: ${JSON.stringify(text)}`);
  },
  rejected(o, n) {
    const rejected = (o.allowances || []).filter((a) => a.why === 'rejected_verdict');
    assert.equal(rejected.length, n, `${rejected.length} verdicts were rejected, want ${n}: ${JSON.stringify(o.allowances)}`);
    assert.notEqual(o.stop, 'candidate/review_invalid', `the review stopped as ${o.stop} for an invalid verdict`);
    assert.equal(o.invalid, null, `the review has an Invalid record: ${JSON.stringify(o.invalid)}`);
  },
  recorded(o, verdict, findings) {
    assert.equal(o.recorded_verdict, verdict, `the recorded verdict is ${JSON.stringify(o.recorded_verdict)}, want ${verdict}`);
    assert.equal(o.findings, findings, `the verdict has ${o.findings} findings, want ${findings}`);
  },
};

// ---- Observer control: observations of the driver, and mutations of them that must be rejected.

const fb = (problem) => `${OPENING}${problem}${EXAMPLE_AT}{"verdict":"approve","findings":[]}. Submit a corrected structured verdict.`;
const base = { executor_rounds: 2, feedbacks: ['', fb('app.txt line must be 1 or more')], allowances: [{ why: 'rejected_verdict', rejected_verdicts: 1 }], stop: 'candidate/review_blocked', invalid: null, recorded_verdict: 'changes', findings: 1 };

const cases = [
  { name: 'line problem', o: base, checks: [['rounds', 2], ['lineProblem', 2, 'app.txt']], mutations: [
    (o) => ({ ...o, executor_rounds: 1, feedbacks: [''] }),
    (o) => ({ ...o, feedbacks: ['', fb('line must be 1 or more')] }),
    (o) => ({ ...o, feedbacks: ['', fb('app.txt line must be positive')] }),
    (o) => ({ ...o, feedbacks: ['', fb('app.txt is not a file of the repository')] }),
    (o) => ({ ...o, feedbacks: ['', 'app.txt line must be 1 or more'] }) ] },
  { name: 'one rejected verdict and no invalid end', o: base, checks: [['rejected', 1]], mutations: [
    (o) => ({ ...o, allowances: [] }),
    (o) => ({ ...o, allowances: [...o.allowances, ...o.allowances] }),
    (o) => ({ ...o, stop: 'candidate/review_invalid', invalid: { reason: 'rejected_verdict_exhausted' } }),
    (o) => ({ ...o, invalid: { reason: 'rejected_verdict_exhausted' } }) ] },
  { name: 'recorded verdict', o: base, checks: [['recorded', 'changes', 1]], mutations: [
    (o) => ({ ...o, recorded_verdict: 'approve' }),
    (o) => ({ ...o, recorded_verdict: null }),
    (o) => ({ ...o, findings: 0 }) ] },
];

function control(mode) {
  if (mode === 'bad') {
    // What the driver prints on the unchanged tree for the line 0 submission: the verdict is accepted at once.
    const today = { ...base, executor_rounds: 1, feedbacks: [''], allowances: [] };
    try {
      judge.rounds(today, 2);
      judge.lineProblem(today, 2, 'app.txt');
    } catch (e) {
      console.log('rejected the accepted line 0');
      process.exitCode = 1;
      return;
    }
    throw new Error('the accepted line 0 was accepted');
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
      const bin = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'line-positive-bin-')), 'driver');
      temps.push(path.dirname(bin));
      const r = spawnSync('go', ['build', '-buildvcs=false', '-o', bin, './features/steps/review-finding-line-must-be-positive__driver'], { cwd: checkout, encoding: 'utf8', timeout: 110000, env: isolated({}) });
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
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'line-positive-home-'));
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
  Then(prefix + 'the problem told in round {int} names {string} and says the line must be 1 or more', function (round, file) { judge.lineProblem(observed(this), round, file); });
  Then(prefix + 'the review recorded {int} rejected verdict and did not end as invalid', function (n) { judge.rejected(observed(this), n); });
  Then(prefix + 'the recorded verdict is {string} with {int} findings', function (verdict, n) { judge.recorded(observed(this), verdict, n); });

  After(function () {
    for (const t of temps.splice(0)) if (t !== (driver && path.dirname(driver.bin))) fs.rmSync(t, { recursive: true, force: true });
  });
}
