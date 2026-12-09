'use strict';
// Steps of Intent review-approve-blocking-names-findings. A Go driver
// (review-approve-blocking-names-findings__driver/main.go) runs one scripted external review
// (review.NewExternal over a fake executor) of a saved Git candidate whose first round submits an
// approve verdict with blocking findings, and prints one JSON observation: the feedback of each
// executor round, the progress lines, the allowances spent and the recorded verdict. The Then
// steps judge it with the `judge` functions below. Run directly, this file is the observer
// control: "$KOGEN_NODE" <this file> --control good|bad.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const prefix = 'review-approve-blocking-names-findings: ';
const OPENING = 'Not a valid verdict: ';
const EXAMPLE_AT = '. A valid example: ';
const NOT_ACCEPTED = 'kogen: review 1: verdict not accepted';

// The problem text the feedback of a round tells: the text between the opening and the example.
function told(o, round) {
  const f = (o.feedbacks || [])[round - 1];
  assert.equal(typeof f, 'string', `the executor received no round ${round}; feedbacks: ${JSON.stringify(o.feedbacks)}`);
  assert.ok(f.startsWith(OPENING), `the feedback of round ${round} does not start with ${JSON.stringify(OPENING)}: ${JSON.stringify(f.slice(0, 200))}`);
  const at = f.lastIndexOf(EXAMPLE_AT);
  assert.ok(at >= OPENING.length, `the feedback of round ${round} has no valid example after its problems: ${JSON.stringify(f.slice(-200))}`);
  return f.slice(OPENING.length, at);
}

const notAccepted = (o) => (o.progress || []).filter((l) => l.startsWith(NOT_ACCEPTED));

const judge = {
  rounds(o, n) {
    assert.equal(o.executor_rounds, n, `the executor received ${o.executor_rounds} rounds of input, want ${n}; stop: ${o.stop}; feedbacks: ${JSON.stringify(o.feedbacks)}`);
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
  contains(o, round, want) {
    const text = told(o, round);
    assert.ok(text.includes(want), `the problem told in round ${round} does not contain ${JSON.stringify(want)}: ${JSON.stringify(text)}`);
  },
  lacks(o, round, want) {
    const text = told(o, round);
    assert.ok(!text.includes(want), `the problem told in round ${round} contains ${JSON.stringify(want)}: ${JSON.stringify(text)}`);
  },
  order(o, round, first, second) {
    const text = told(o, round);
    const a = text.indexOf(first);
    const b = text.indexOf(second);
    assert.ok(a >= 0 && b >= 0 && a < b, `the problem told in round ${round} does not name ${JSON.stringify(first)} before ${JSON.stringify(second)}: ${JSON.stringify(text)}`);
  },
  word(o, round, word) {
    const text = told(o, round);
    assert.ok(new RegExp(`(^|[^A-Za-z0-9_])${word}([^A-Za-z0-9_]|$)`).test(text), `the problem told in round ${round} does not contain the word ${JSON.stringify(word)}: ${JSON.stringify(text)}`);
  },
  recorded(o, want) {
    assert.equal(o.verdict, 'approve', `the recorded verdict is ${JSON.stringify(o.verdict)}, want approve; stop: ${o.stop}`);
    assert.deepEqual(o.findings, want, `the recorded findings are ${JSON.stringify(o.findings)}, want ${JSON.stringify(want)}`);
  },
};

// ---- Observer control: observations of the driver, and mutations that must be rejected.

const REMEDY = '. Set the blocking findings to severity note, or submit a changes verdict with at least one blocking finding';
const problem = (where) => `an approve verdict cannot have blocking findings: ${where}${REMEDY}`;
const CLOSING = '. A valid example: {"verdict":"approve","findings":[]}. Submit a corrected structured verdict.';
const shown = (text) => (text.length > 160 ? text.slice(0, 120) + ' ...' : text);
const obs = (text, extra) => ({
  executor_rounds: 2,
  feedbacks: ['', OPENING + text + CLOSING],
  progress: ['kogen: reviewing (review 1)', `${NOT_ACCEPTED}: ${shown(text)}`, 'kogen: review 1: approve, 0 blocking'],
  allowances: ['rejected_verdict'], stop: null, verdict: 'approve', findings: [], ...extra });
const note3 = [{ path: 'app.txt', line: 3, severity: 'note', message: 'wrong' }];

const cases = [
  { name: 'one blocking finding', o: obs(problem('app.txt:3')),
    checks: [['rounds', 2], ['progressContains', 'app.txt:3'], ['allowances', 1]],
    mutations: [
      () => obs('an approve verdict cannot have blocking findings'),
      () => obs(problem('app.txt:4')),
      () => obs(problem('util.txt:5')),
      () => obs(problem('app.txt:3'), { allowances: [] }),
      () => obs(problem('app.txt:3'), { allowances: ['rejected_verdict', 'rejected_verdict'] }),
      () => obs(problem('app.txt:3'), { progress: [] }),
      () => obs(problem('app.txt:3'), { executor_rounds: 1 }) ] },
  { name: 'two blocking findings around a note', o: obs(problem('app.txt:3, util.txt:5')),
    checks: [['rounds', 2], ['contains', 2, 'app.txt:3'], ['contains', 2, 'util.txt:5'], ['order', 2, 'app.txt:3', 'util.txt:5'], ['lacks', 2, 'app.txt:9']],
    mutations: [
      () => obs(problem('app.txt:3')),
      () => obs(problem('util.txt:5')),
      () => obs(problem('util.txt:5, app.txt:3')),
      () => obs(problem('app.txt:3, app.txt:9, util.txt:5')),
      () => obs('an approve verdict cannot have blocking findings'),
      () => ({ executor_rounds: 1, feedbacks: [''], progress: [] }) ] },
  { name: 'the two ways out', o: obs(problem('app.txt:3')),
    checks: [['rounds', 2], ['word', 2, 'note'], ['word', 2, 'changes']],
    mutations: [
      () => obs('an approve verdict cannot have blocking findings: app.txt:3'),
      () => obs('an approve verdict cannot have blocking findings: app.txt:3. Set the blocking findings to severity note'),
      () => obs('an approve verdict cannot have blocking findings: app.txt:3. Submit a changes verdict with at least one blocking finding'),
      () => obs('an approve verdict cannot have blocking findings: notes.txt:3. Submit changesets') ] },
  { name: 'the note resubmission is accepted after one rejection', o: obs(problem('app.txt:3'), { findings: note3 }),
    checks: [['rounds', 2], ['recorded', note3], ['progressLines', 1]],
    mutations: [
      () => obs(problem('app.txt:3'), { verdict: 'changes', findings: note3 }),
      () => obs(problem('app.txt:3'), { findings: [] }),
      () => obs(problem('app.txt:3'), { findings: [{ ...note3[0], severity: 'blocking' }] }),
      () => obs(problem('app.txt:3'), { verdict: null, findings: null, stop: 'candidate/review_invalid' }),
      () => obs(problem('app.txt:3'), { findings: note3, progress: [`${NOT_ACCEPTED}: a`, `${NOT_ACCEPTED}: b`] }),
      () => obs(problem('app.txt:3'), { findings: note3, progress: [] }) ] },
];

function control(mode) {
  if (mode === 'bad') {
    // What the driver prints on the unchanged tree for the first scenario: the fixed text, no location.
    const today = obs('an approve verdict cannot have blocking findings');
    try {
      judge.progressContains(today, 'app.txt:3');
    } catch (e) {
      console.log('rejected the fixed text');
      process.exitCode = 1;
      return;
    }
    throw new Error('the fixed text was accepted');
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
      const bin = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'shape-approve-bin-')), 'driver');
      temps.push(path.dirname(bin));
      const r = spawnSync('go', ['build', '-buildvcs=false', '-o', bin, './features/steps/review-approve-blocking-names-findings__driver'], { cwd: checkout, encoding: 'utf8', timeout: 110000, env: isolated({}) });
      driver = { bin, status: r.status, output: `${r.stdout || ''}${r.stderr || ''}${r.error || ''}` };
    }
    assert.equal(driver.status, 0, `go build of the review driver exited ${driver.status}:\n${driver.output}`);
    this.bin = driver.bin;
    this.rounds = [];
  });

  // Each of the two steps scripts one executor round: an approve verdict whose findings value is
  // the JSON of the docstring, as written.
  const script = function (doc) {
    this.rounds.push({ verdict: 'approve', findings: JSON.parse(doc) });
  };
  Given(prefix + 'the fake executor first returns an approve verdict with the findings below:', script);
  Given(prefix + 'the fake executor then returns an approve verdict with the findings below:', script);

  When(prefix + 'an external review with a round cap of {int} runs', { timeout: 100000 }, function (cap) {
    assert.ok(this.bin && this.rounds && this.rounds.length > 0, 'build the driver and script the executor first');
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'shape-approve-home-'));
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
  Then(prefix + 'the first not-accepted progress line contains {string}', function (want) { judge.progressContains(observed(this), want); });
  Then(prefix + 'the review showed exactly {int} not-accepted progress line(s)', function (n) { judge.progressLines(observed(this), n); });
  Then(prefix + 'the review spent exactly {int} rejected-verdict allowance(s)', function (n) { judge.allowances(observed(this), n); });
  Then(prefix + 'the problem told in round {int} contains {string}', function (round, want) { judge.contains(observed(this), round, want); });
  Then(prefix + 'the problem told in round {int} does not contain {string}', function (round, want) { judge.lacks(observed(this), round, want); });
  Then(prefix + 'the problem told in round {int} names {string} before {string}', function (round, a, b) { judge.order(observed(this), round, a, b); });
  Then(prefix + 'the problem told in round {int} has the word {string}', function (round, word) { judge.word(observed(this), round, word); });
  Then(prefix + 'the review recorded an approve verdict with exactly the findings below:', function (doc) { judge.recorded(observed(this), JSON.parse(doc)); });

  After(function () {
    for (const t of temps.splice(0)) if (t !== (driver && path.dirname(driver.bin))) fs.rmSync(t, { recursive: true, force: true });
  });
}
