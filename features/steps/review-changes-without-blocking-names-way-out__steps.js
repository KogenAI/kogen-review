'use strict';
// Steps of Intent review-changes-without-blocking-names-way-out. A Go driver
// (review-changes-without-blocking-names-way-out__driver/main.go) runs one scripted external
// review (review.NewExternal over a fake executor) of a saved Git candidate whose first round
// submits a changes verdict with no blocking finding, and prints one JSON observation: the
// feedback of each executor round, the progress lines, the allowances spent with their problems and
// the recorded verdict. The Then steps judge it with the `judge` functions below. Run directly,
// this file is the observer control: "$KOGEN_NODE" <this file> --control good|bad.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const prefix = 'review-changes-without-blocking-names-way-out: ';
const OPENING = 'Not a valid verdict: ';
const EXAMPLE_AT = '. A valid example: ';
const NOT_ACCEPTED = 'kogen: review 1: verdict not accepted';

// The problems the feedback of a round tells: the text between the opening and the example,
// split at the "; " that joins problems.
function toldList(o, round) {
  const f = (o.feedbacks || [])[round - 1];
  assert.equal(typeof f, 'string', `the executor received no round ${round}; stop: ${o.stop}; feedbacks: ${JSON.stringify(o.feedbacks)}`);
  assert.ok(f.startsWith(OPENING), `the feedback of round ${round} does not start with ${JSON.stringify(OPENING)}: ${JSON.stringify(f.slice(0, 200))}`);
  const at = f.lastIndexOf(EXAMPLE_AT);
  assert.ok(at >= OPENING.length, `the feedback of round ${round} has no valid example after its problems: ${JSON.stringify(f.slice(-200))}`);
  return f.slice(OPENING.length, at).split('; ');
}

// The one told problem that begins with the fixed sentence of the refusal.
function problem(o, round, fixed) {
  const list = toldList(o, round);
  const mine = list.filter((p) => p.startsWith(fixed));
  assert.equal(mine.length, 1, `${mine.length} problems told in round ${round} begin with ${JSON.stringify(fixed)}, want 1: ${JSON.stringify(list)}`);
  return mine[0];
}

const notAccepted = (o) => (o.progress || []).filter((l) => l.startsWith(NOT_ACCEPTED));
const hasWord = (text, word) => new RegExp(`(^|[^A-Za-z0-9_])${word}([^A-Za-z0-9_]|$)`).test(text);

const judge = {
  rounds(o, n) {
    assert.equal(o.executor_rounds, n, `the executor received ${o.executor_rounds} rounds of input, want ${n}; stop: ${o.stop}; feedbacks: ${JSON.stringify(o.feedbacks)}`);
  },
  begins(o, round, fixed) {
    problem(o, round, fixed);
  },
  contains(o, round, fixed, want) {
    const text = problem(o, round, fixed);
    assert.ok(text.includes(want), `the problem told in round ${round} does not contain ${JSON.stringify(want)}: ${JSON.stringify(text)}`);
  },
  order(o, round, fixed, first, second) {
    const text = problem(o, round, fixed);
    const a = text.indexOf(first);
    const b = text.indexOf(second);
    assert.ok(a >= 0 && b >= 0 && a < b, `the problem told in round ${round} does not name ${JSON.stringify(first)} before ${JSON.stringify(second)}: ${JSON.stringify(text)}`);
  },
  wordAfter(o, round, fixed, word) {
    const text = problem(o, round, fixed);
    const rest = text.slice(fixed.length);
    assert.ok(hasWord(rest, word), `the problem told in round ${round} does not have the word ${JSON.stringify(word)} after ${JSON.stringify(fixed)}: ${JSON.stringify(text)}`);
  },
  noLocation(o, round, fixed) {
    const text = problem(o, round, fixed);
    const rest = text.slice(fixed.length);
    assert.ok(!/[A-Za-z0-9_./-]+:\d+/.test(rest) && !/finding \d/.test(rest), `the problem told in round ${round} names a location after ${JSON.stringify(fixed)}: ${JSON.stringify(text)}`);
  },
  feedbackLacks(o, round, want) {
    const f = (o.feedbacks || [])[round - 1];
    assert.equal(typeof f, 'string', `the executor received no round ${round}`);
    assert.ok(!f.includes(want), `the feedback of round ${round} contains ${JSON.stringify(want)}: ${JSON.stringify(f)}`);
  },
  progressContains(o, want) {
    const lines = notAccepted(o);
    assert.ok(lines.length > 0, `no progress line starts with ${JSON.stringify(NOT_ACCEPTED)}; progress: ${JSON.stringify(o.progress)}`);
    assert.ok(lines[0].includes(want), `the first not-accepted progress line does not contain ${JSON.stringify(want)}: ${JSON.stringify(lines[0])}`);
  },
  progressLines(o, n) {
    assert.equal(notAccepted(o).length, n, `want ${n} not-accepted progress lines; progress: ${JSON.stringify(o.progress)}`);
  },
  allowances(o, n) {
    const spent = (o.allowances || []).filter((w) => w === 'rejected_verdict');
    assert.equal(spent.length, n, `want ${n} rejected_verdict allowances; allowances: ${JSON.stringify(o.allowances)}`);
  },
  allowanceProblems(o, n) {
    const lists = o.allowance_problems || [];
    assert.equal(lists.length, 1, `want one review_allowance event, got ${lists.length}: ${JSON.stringify(o.allowances)}`);
    assert.ok(Array.isArray(lists[0]), `the event records no problems list: ${JSON.stringify(lists[0])}`);
    assert.equal(lists[0].length, n, `the event records ${lists[0].length} problems, want ${n}: ${JSON.stringify(lists[0])}`);
  },
  recorded(o, want) {
    assert.equal(o.verdict, 'changes', `the recorded verdict is ${JSON.stringify(o.verdict)}, want changes; stop: ${o.stop}`);
    assert.deepEqual(o.findings, want, `the recorded findings are ${JSON.stringify(o.findings)}, want ${JSON.stringify(want)}`);
  },
};

// ---- Observer control: observations of the driver, and mutations that must be rejected.

const FIXED = 'a changes verdict needs at least one blocking finding';
const OUT = 'Raise one of them to severity blocking, or submit an approve verdict';
const EMPTY = `${FIXED}. Add a finding with severity blocking, or submit an approve verdict`;
const named = (where) => `${FIXED}. Note findings: ${where}. ${OUT}`;
const CLOSING = '. A valid example: {"verdict":"changes","cannot_repair":"why scoped repair cannot proceed","findings":[{"path":"app.txt","line":1,"severity":"blocking","message":"the concrete defect"}]}. Submit a corrected structured verdict.';
const shown = (text) => (text.length > 160 ? text.slice(0, 120) + ' ...' : text);
const obs = (text, extra) => ({
  executor_rounds: 2,
  feedbacks: ['', OPENING + text + CLOSING],
  progress: ['kogen: reviewing (review 1)', `${NOT_ACCEPTED}: ${shown(text)}`],
  allowances: ['rejected_verdict'], allowance_problems: [[text]], stop: null, verdict: 'approve', findings: [], ...extra });
const shape = 'finding 1: path must be a string; each finding needs path (string), line (integer), severity (blocking or note) and message';
const changed = [{ path: 'app.txt', line: 3, severity: 'blocking', message: 'first' }, { path: 'util.txt', line: 5, severity: 'note', message: 'second' }];

const cases = [
  { name: 'empty findings', o: obs(EMPTY),
    checks: [['rounds', 2], ['begins', 2, FIXED], ['wordAfter', 2, FIXED, 'blocking'], ['wordAfter', 2, FIXED, 'approve'], ['noLocation', 2, FIXED]],
    mutations: [
      () => obs(FIXED),
      () => obs(`${FIXED}. Submit an approve verdict`),
      () => obs(`${FIXED}. Add a finding with severity blocking`),
      () => obs(`${FIXED}. Note findings: app.txt:3. ${OUT}`),
      () => obs(`${FIXED}. Note findings: finding 1. ${OUT}`),
      () => obs(`${FIXED} and the review is over`),
      () => obs(`a verdict needs a blocking finding. Submit an approve verdict`),
      () => ({ executor_rounds: 1, feedbacks: [''], progress: [] }) ] },
  { name: 'two notes', o: obs(named('app.txt:3, util.txt:5')),
    checks: [['rounds', 2], ['begins', 2, FIXED], ['contains', 2, FIXED, 'app.txt:3'], ['contains', 2, FIXED, 'util.txt:5'], ['order', 2, FIXED, 'app.txt:3', 'util.txt:5'], ['wordAfter', 2, FIXED, 'blocking'], ['wordAfter', 2, FIXED, 'approve'], ['progressContains', FIXED]],
    mutations: [
      () => obs(FIXED),
      () => obs(EMPTY),
      () => obs(named('app.txt:3')),
      () => obs(named('util.txt:5')),
      () => obs(named('util.txt:5, app.txt:3')),
      () => obs(named('app.txt, util.txt')),
      () => obs(named('app.txt:3, util.txt:5').replace(', or submit an approve verdict', '')),
      () => obs(named('app.txt:3, util.txt:5'), { progress: [`${NOT_ACCEPTED}: something else`] }),
      () => obs(named('app.txt:3, util.txt:5'), { progress: [] }),
      () => obs(named('app.txt:3, util.txt:5'), { feedbacks: ['', OPENING + `${shape}; ` + named('app.txt:3, util.txt:5').replace('app.txt:3', 'x.txt:3') + CLOSING] }) ] },
  { name: 'note without a string path', o: obs(`${shape}; ${named('finding 1')}`),
    checks: [['rounds', 2], ['begins', 2, FIXED], ['contains', 2, FIXED, 'finding 1'], ['feedbackLacks', 2, '987654'], ['feedbackLacks', 2, 'PRIVATE_NOTE_MARKER']],
    mutations: [
      () => obs(`${shape}; ${named('987654')}`),
      () => obs(`${shape}; ${EMPTY}`),
      () => obs(`${shape}; ${named('finding 2')}`),
      () => obs(`${shape}; ${named('finding 1')}`, { feedbacks: ['', OPENING + `${shape}; ${named('finding 1')}; PRIVATE_NOTE_MARKER` + CLOSING] }),
      () => obs(`${shape}; ${named('finding 1')}`, { feedbacks: ['', OPENING + `${shape}; ${named('finding 1')}; path 987654` + CLOSING] }),
      () => obs(shape) ] },
  { name: 'corrected verdict accepted after one rejection', o: obs(named('app.txt:3, util.txt:5'), { verdict: 'changes', findings: changed }),
    checks: [['rounds', 2], ['allowances', 1], ['allowanceProblems', 1], ['progressLines', 1], ['recorded', changed]],
    mutations: [
      () => obs(named('app.txt:3, util.txt:5'), { verdict: 'changes', findings: changed, allowances: ['rejected_verdict', 'rejected_verdict'] }),
      () => obs(named('app.txt:3, util.txt:5'), { verdict: 'changes', findings: changed, allowances: [] }),
      () => obs(named('app.txt:3, util.txt:5'), { verdict: 'changes', findings: changed, allowance_problems: [[named('app.txt:3, util.txt:5'), 'another problem']] }),
      () => obs(named('app.txt:3, util.txt:5'), { verdict: 'changes', findings: changed, allowance_problems: [] }),
      () => obs(named('app.txt:3, util.txt:5'), { verdict: 'changes', findings: changed, progress: [`${NOT_ACCEPTED}: a`, `${NOT_ACCEPTED}: b`] }),
      () => obs(named('app.txt:3, util.txt:5'), { verdict: 'changes', findings: changed, progress: [] }),
      () => obs(named('app.txt:3, util.txt:5'), { verdict: 'approve', findings: changed }),
      () => obs(named('app.txt:3, util.txt:5'), { verdict: 'changes', findings: [] }),
      () => obs(named('app.txt:3, util.txt:5'), { verdict: 'changes', findings: changed.map((f) => ({ ...f, severity: 'note' })) }),
      () => obs(named('app.txt:3, util.txt:5'), { verdict: null, findings: null, stop: 'candidate/review_invalid' }),
      () => obs(named('app.txt:3, util.txt:5'), { verdict: 'changes', findings: changed, executor_rounds: 1 }) ] },
];

function control(mode) {
  if (mode === 'bad') {
    // What the driver prints on the unchanged tree for the first scenario: the fixed sentence alone.
    const today = obs(FIXED);
    try {
      judge.wordAfter(today, 2, FIXED, 'approve');
    } catch (e) {
      console.log('rejected the fixed sentence alone');
      process.exitCode = 1;
      return;
    }
    throw new Error('the fixed sentence alone was accepted');
  }
  for (const c of cases) {
    for (const [name, ...args] of c.checks) judge[name](c.o, ...args);
    c.mutations.forEach((mutate, i) => {
      const o = mutate();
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
      const bin = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'shape-changes-way-out-bin-')), 'driver');
      temps.push(path.dirname(bin));
      const r = spawnSync('go', ['build', '-buildvcs=false', '-o', bin, './features/steps/review-changes-without-blocking-names-way-out__driver'], { cwd: checkout, encoding: 'utf8', timeout: 110000, env: isolated({}) });
      driver = { bin, status: r.status, output: `${r.stdout || ''}${r.stderr || ''}${r.error || ''}` };
    }
    assert.equal(driver.status, 0, `go build of the review driver exited ${driver.status}:\n${driver.output}`);
    this.bin = driver.bin;
    this.rounds = [];
  });

  // Each of the two steps scripts one executor round: the structured verdict whose JSON is the
  // docstring, as written.
  const script = function (doc) {
    this.rounds.push(JSON.parse(doc));
  };
  Given(prefix + 'the fake executor first returns the verdict below:', script);
  Given(prefix + 'the fake executor then returns the verdict below:', script);

  When(prefix + 'an external review with a round cap of {int} runs', { timeout: 100000 }, function (cap) {
    assert.ok(this.bin && this.rounds && this.rounds.length > 0, 'build the driver and script the executor first');
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'shape-changes-way-out-home-'));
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
  Then(prefix + 'the problem told in round {int} begins with {string}', function (round, fixed) { judge.begins(observed(this), round, fixed); });
  Then(prefix + 'the problem told in round {int} has the word {string} after {string}', function (round, word, fixed) { judge.wordAfter(observed(this), round, fixed, word); });
  Then(prefix + 'the problem told in round {int} names no location after {string}', function (round, fixed) { judge.noLocation(observed(this), round, fixed); });
  Then(prefix + 'the problem told in round {int} contains {string}', function (round, want) { judge.contains(observed(this), round, FIXED, want); });
  Then(prefix + 'the problem told in round {int} names {string} before {string}', function (round, a, b) { judge.order(observed(this), round, FIXED, a, b); });
  Then(prefix + 'the feedback of round {int} does not contain {string}', function (round, want) { judge.feedbackLacks(observed(this), round, want); });
  Then(prefix + 'the first not-accepted progress line contains {string}', function (want) { judge.progressContains(observed(this), want); });
  Then(prefix + 'the review showed exactly {int} not-accepted progress line(s)', function (n) { judge.progressLines(observed(this), n); });
  Then(prefix + 'the review spent exactly {int} rejected-verdict allowance(s)', function (n) { judge.allowances(observed(this), n); });
  Then(prefix + 'the allowance of the refusal records exactly {int} problem(s)', function (n) { judge.allowanceProblems(observed(this), n); });
  Then(prefix + 'the review recorded a changes verdict with exactly the findings below:', function (doc) { judge.recorded(observed(this), JSON.parse(doc)); });

  After(function () {
    for (const t of temps.splice(0)) if (t !== (driver && path.dirname(driver.bin))) fs.rmSync(t, { recursive: true, force: true });
  });
}
