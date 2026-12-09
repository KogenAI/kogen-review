'use strict';
// Steps of Intent review-finding-path-must-not-be-blank. A Go driver
// (review-finding-path-must-not-be-blank__driver/main.go) runs one scripted external review
// (review.NewExternal over a fake executor) of a saved Git candidate and prints one JSON
// observation; the Then steps judge it with the `judge` functions below. Run directly, this file
// is the observer control: "$KOGEN_NODE" <this file> --control good|bad.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const prefix = 'review-finding-path-must-not-be-blank: ';
const OPENING = 'Not a valid verdict: ';
const EXAMPLE_AT = '. A valid example: ';
const REFUSED = 'kogen: review 1: verdict not accepted';

// The problem text the feedback of a round tells: the text between the opening and the example.
function told(o, round) {
  const f = (o.feedbacks || [])[round - 1];
  assert.equal(typeof f, 'string', `the executor received no round ${round}; feedbacks: ${JSON.stringify(o.feedbacks)}`);
  assert.ok(f.startsWith(OPENING), `the feedback of round ${round} does not start with ${JSON.stringify(OPENING)}: ${JSON.stringify(f.slice(0, 200))}`);
  const at = f.lastIndexOf(EXAMPLE_AT);
  assert.ok(at >= OPENING.length, `the feedback of round ${round} has no valid example after its problems: ${JSON.stringify(f.slice(-200))}`);
  return f.slice(OPENING.length, at);
}

const refusedLines = (o) => (o.progress || []).filter((l) => l.startsWith(REFUSED));
const firstAllowance = (o) => (o.allowances || []).find((a) => a.why === 'rejected_verdict');

const judge = {
  rounds(o, n) {
    assert.equal(o.executor_rounds, n, `the executor received ${o.executor_rounds} rounds of input, want ${n}; feedbacks: ${JSON.stringify(o.feedbacks)}`);
  },
  toldExactly(o, round, text) {
    assert.equal(told(o, round), text, `the problems told in round ${round} differ`);
  },
  toldStarts(o, round, start) {
    const text = told(o, round);
    assert.ok(text.startsWith(start), `the problems told in round ${round} do not start with ${JSON.stringify(start)}: ${JSON.stringify(text)}`);
  },
  progressExactly(o, line) {
    const lines = refusedLines(o);
    assert.deepEqual(lines, [line], `the not-accepted progress lines differ; progress: ${JSON.stringify(o.progress)}`);
  },
  recordedProblems(o, want) {
    const a = firstAllowance(o);
    assert.ok(a, `no review_allowance for a rejected verdict was recorded: ${JSON.stringify(o.allowances)}`);
    assert.deepEqual(a.problems, want, `the recorded review_allowance problems differ`);
  },
  recordedFirst(o, n, first) {
    const a = firstAllowance(o);
    assert.ok(a, `no review_allowance for a rejected verdict was recorded: ${JSON.stringify(o.allowances)}`);
    assert.equal((a.problems || []).length, n, `the recorded review_allowance has ${(a.problems || []).length} problems, want ${n}: ${JSON.stringify(a.problems)}`);
    assert.ok(a.problems[0].startsWith(first), `the first recorded problem does not start with ${JSON.stringify(first)}: ${JSON.stringify(a.problems[0])}`);
  },
  unnamed(o, text) {
    const where = { told: o.executor_rounds >= 2 ? told(o, 2) : '', progress: refusedLines(o).join('\n'), recorded: (firstAllowance(o) || {}).problems || [] };
    for (const [name, value] of Object.entries(where)) {
      assert.ok(!JSON.stringify(value).includes(text), `the ${name} problems name ${JSON.stringify(text)}: ${JSON.stringify(value)}`);
    }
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

const P1 = 'finding 1: path is empty';
const P2 = 'finding 2: path is empty';
const shape = 'finding 2: line must be an integer; each finding needs path (string), line (integer), severity (blocking or note) and message';
const fb = (problem) => `${OPENING}${problem}${EXAMPLE_AT}{"verdict":"approve","findings":[]}. Submit a corrected structured verdict.`;
const one = (problem) => `${REFUSED}: ${problem}`;
const two = (problem) => `${REFUSED} (first of 2 problems): ${problem}`;
const obs = (problems, line) => ({ executor_rounds: 2, feedbacks: ['', fb(problems.join('; '))], progress: ['kogen: reviewing (review 1)', line], allowances: [{ why: 'rejected_verdict', rejected_verdicts: 1, problems }], stop: 'candidate/review_blocked', invalid: null, recorded_verdict: 'changes', findings: 1 });
const first = obs([P1], one(P1));
const second = obs([P2], one(P2));
const both = obs([P1, shape], two(P1));
const withProblems = (o, problems) => ({ ...o, allowances: [{ ...o.allowances[0], problems }] });
const withFeedback = (o, problems) => ({ ...o, feedbacks: ['', fb(problems)] });
const withProgress = (o, lines) => ({ ...o, progress: lines });

const cases = [
  { name: 'first finding blank', o: first, checks: [['rounds', 2], ['toldExactly', 2, P1], ['progressExactly', one(P1)], ['recordedProblems', [P1]]], mutations: [
    (o) => ({ ...o, executor_rounds: 1, feedbacks: [''] }),
    (o) => withFeedback(o, ' is not a file of the repository'),
    (o) => withFeedback(o, `${P1}; ${P1}`),
    (o) => withFeedback(o, 'finding 1: path is blank'),
    (o) => withProgress(o, ['kogen: reviewing (review 1)']),
    (o) => withProgress(o, [one(' is not a file of the repository')]),
    (o) => withProgress(o, [one(P1), one(P1)]),
    (o) => withProblems(o, [' is not a file of the repository']),
    (o) => withProblems(o, []),
    (o) => withProblems(o, [P1, P1]) ] },
  { name: 'second finding blank', o: second, checks: [['toldExactly', 2, P2], ['progressExactly', one(P2)], ['recordedProblems', [P2]], ['unnamed', 'finding 1']], mutations: [
    (o) => withFeedback(o, P1),
    (o) => withFeedback(o, `${P1}; ${P2}`),
    (o) => withProgress(o, [one(P1)]),
    (o) => withProblems(o, [P1]),
    (o) => withProblems(o, [P1, P2]),
    (o) => withFeedback(o, '  is not a file of the repository') ] },
  { name: 'both problems', o: both, checks: [['toldStarts', 2, `${P1}; ${shape}`], ['progressExactly', two(P1)], ['recordedFirst', 2, P1]], mutations: [
    (o) => withFeedback(o, P1),
    (o) => withFeedback(o, `${shape}; ${P1}`),
    (o) => withProgress(o, [one(P1)]),
    (o) => withProgress(o, [two(shape)]),
    (o) => withProblems(o, [P1]),
    (o) => withProblems(o, [shape, P1]) ] },
  { name: 'one rejected verdict and no invalid end', o: first, checks: [['rejected', 1]], mutations: [
    (o) => ({ ...o, allowances: [] }),
    (o) => ({ ...o, allowances: [...o.allowances, ...o.allowances] }),
    (o) => ({ ...o, stop: 'candidate/review_invalid', invalid: { reason: 'rejected_verdict_exhausted' } }),
    (o) => ({ ...o, invalid: { reason: 'rejected_verdict_exhausted' } }) ] },
  { name: 'recorded verdict', o: first, checks: [['recorded', 'changes', 1]], mutations: [
    (o) => ({ ...o, recorded_verdict: 'approve' }),
    (o) => ({ ...o, recorded_verdict: null }),
    (o) => ({ ...o, findings: 0 }) ] },
];

function control(mode) {
  if (mode === 'bad') {
    // What the driver prints on the unchanged tree for a blank first path: the generic repository-path problem.
    const generic = ' is not a file of the repository';
    const today = withProgress(withProblems(withFeedback(first, generic), [generic]), ['kogen: reviewing (review 1)', one(generic)]);
    try {
      judge.toldExactly(today, 2, P1);
    } catch (e) {
      console.log('rejected the generic repository-path problem');
      process.exitCode = 1;
      return;
    }
    throw new Error('the generic repository-path problem was accepted');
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
      const bin = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'blank-path-bin-')), 'driver');
      temps.push(path.dirname(bin));
      const r = spawnSync('go', ['build', '-buildvcs=false', '-o', bin, './features/steps/review-finding-path-must-not-be-blank__driver'], { cwd: checkout, encoding: 'utf8', timeout: 110000, env: isolated({}) });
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
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'blank-path-home-'));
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
  Then(prefix + 'the problems told in round {int} are exactly {string}', function (round, text) { judge.toldExactly(observed(this), round, text); });
  Then(prefix + 'the problems told in round {int} start with {string}', function (round, text) { judge.toldStarts(observed(this), round, text); });
  Then(prefix + 'the progress shows exactly one not-accepted line {string}', function (line) { judge.progressExactly(observed(this), line); });
  Then(prefix + 'the recorded review_allowance problems are exactly {string}', function (text) { judge.recordedProblems(observed(this), [text]); });
  Then(prefix + 'the recorded review_allowance problems are {int} and the first starts with {string}', function (n, text) { judge.recordedFirst(observed(this), n, text); });
  Then(prefix + 'no told, shown or recorded problem contains {string}', function (text) { judge.unnamed(observed(this), text); });
  Then(prefix + 'the review recorded {int} rejected verdict and did not end as invalid', function (n) { judge.rejected(observed(this), n); });
  Then(prefix + 'the recorded verdict is {string} with {int} findings', function (verdict, n) { judge.recorded(observed(this), verdict, n); });

  After(function () {
    for (const t of temps.splice(0)) if (t !== (driver && path.dirname(driver.bin))) fs.rmSync(t, { recursive: true, force: true });
  });
}
