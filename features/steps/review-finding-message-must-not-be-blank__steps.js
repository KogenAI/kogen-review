'use strict';
// Steps of Intent review-finding-message-must-not-be-blank. A Go driver
// (review-finding-message-must-not-be-blank__driver/main.go) runs one scripted external review
// (review.NewExternal over a fake executor) of a saved Git candidate and prints one JSON
// observation; the Then steps judge it with the `judge` functions below. Run directly, this file
// is the observer control: "$KOGEN_NODE" <this file> --control good|bad.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const prefix = 'review-finding-message-must-not-be-blank: ';
const OPENING = 'Not a valid verdict: ';
const EXAMPLE_AT = '. A valid example: ';
const REFUSED = 'kogen: review 1: verdict not accepted';
const SHAPE = (n) => `finding ${n}: message must be a string`;

// The problem text the feedback of a round tells: the text between the opening and the example.
function told(o, round) {
  const f = (o.feedbacks || [])[round - 1];
  assert.equal(typeof f, 'string', `the executor received no round ${round}; feedbacks: ${JSON.stringify(o.feedbacks)}`);
  assert.ok(f.startsWith(OPENING), `the feedback of round ${round} does not start with ${JSON.stringify(OPENING)}: ${JSON.stringify(f.slice(0, 200))}`);
  const at = f.lastIndexOf(EXAMPLE_AT);
  assert.ok(at >= OPENING.length, `the feedback of round ${round} has no valid example after its problems: ${JSON.stringify(f.slice(-200))}`);
  return f.slice(OPENING.length, at);
}

// A problem names the file and the line and says the message is empty.
function emptyProblem(text, file, line, where) {
  assert.ok(text.includes(file), `${where} does not name ${JSON.stringify(file)}: ${JSON.stringify(text)}`);
  assert.ok(new RegExp(`(^|[^0-9])${line}([^0-9]|$)`).test(text), `${where} does not name the line ${line}: ${JSON.stringify(text)}`);
  assert.ok(/message\b.*\bempty/i.test(text), `${where} does not say the message is empty: ${JSON.stringify(text)}`);
}

const judge = {
  rounds(o, n) {
    assert.equal(o.executor_rounds, n, `the executor received ${o.executor_rounds} rounds of input, want ${n}; feedbacks: ${JSON.stringify(o.feedbacks)}`);
  },
  refusedLine(o, start, file, line) {
    const lines = (o.progress || []).filter((l) => l.startsWith(REFUSED));
    assert.equal(lines.length, 1, `${lines.length} not-accepted progress lines, want 1; progress: ${JSON.stringify(o.progress)}`);
    assert.ok(lines[0].startsWith(start), `the not-accepted line does not start with ${JSON.stringify(start)}: ${JSON.stringify(lines[0])}`);
    emptyProblem(lines[0].slice(start.length), file, line, 'the not-accepted progress line');
  },
  noRefusal(o) {
    const lines = (o.progress || []).filter((l) => l.startsWith(REFUSED));
    assert.deepEqual(lines, [], `a not-accepted progress line appeared: ${JSON.stringify(lines)}`);
  },
  // The blank-message problem of the first finding comes first, once, and the shape problem of
  // finding n follows it in the same feedback.
  toldBoth(o, round, file, line, n) {
    const text = told(o, round);
    const at = text.indexOf(SHAPE(n));
    assert.ok(at > 0, `the problems told in round ${round} do not give the problem of finding ${n} after another problem: ${JSON.stringify(text)}`);
    emptyProblem(text.slice(0, at), file, line, `the problems told in round ${round} before the problem of finding ${n}`);
    assert.equal(text.indexOf(SHAPE(n), at + 1), -1, `the problem of finding ${n} is told twice: ${JSON.stringify(text)}`);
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
  messages(o, want) {
    assert.deepEqual(o.messages, want, `the recorded finding messages are ${JSON.stringify(o.messages)}, want ${JSON.stringify(want)}`);
  },
};

// ---- Observer control: observations of the driver, and mutations of them that must be rejected.

const fb = (problem) => `${OPENING}${problem}${EXAMPLE_AT}{"verdict":"approve","findings":[]}. Submit a corrected structured verdict.`;
const one = (problem) => `${REFUSED}: ${problem}`;
const two = (problem) => `${REFUSED} (first of 2 problems): ${problem}`;
const shape = `${SHAPE(2)}; each finding needs path (string), line (integer), severity (blocking or note) and message`;
const base = { executor_rounds: 2, feedbacks: ['', fb('app.txt:3: message is empty')], progress: ['kogen: reviewing (review 1)', one('app.txt:3: message is empty')], allowances: [{ why: 'rejected_verdict', rejected_verdicts: 1 }], stop: 'candidate/review_blocked', invalid: null, recorded_verdict: 'changes', findings: 1, messages: ['the defect'] };
const both = { ...base, feedbacks: ['', fb(`app.txt:7: message is empty; ${shape}`)], progress: [two('app.txt:7: message is empty')] };
const kept = { ...base, executor_rounds: 1, feedbacks: [''], progress: ['kogen: reviewing (review 1)'], allowances: [], messages: ['  needs a test  '] };

const cases = [
  { name: 'refused line', o: base, checks: [['rounds', 2], ['refusedLine', one(''), 'app.txt', 3]], mutations: [
    (o) => ({ ...o, executor_rounds: 1, feedbacks: [''], progress: [] }),
    (o) => ({ ...o, progress: [] }),
    (o) => ({ ...o, progress: [one('message is empty')] }),
    (o) => ({ ...o, progress: [one('app.txt: message is empty')] }),
    (o) => ({ ...o, progress: [one('app.txt:3: message is invalid')] }),
    (o) => ({ ...o, progress: [one('app.txt:3: line must be 1 or more')] }),
    (o) => ({ ...o, progress: [one('app.txt:13: message is empty')] }),
    (o) => ({ ...o, progress: [one('app.txt:3: message is empty'), one('app.txt:3: message is empty')] }),
    (o) => ({ ...o, progress: [`${REFUSED} (first of 2 problems): app.txt:3: message is empty`] }) ] },
  { name: 'both problems', o: both, checks: [['toldBoth', 2, 'app.txt', 7, 2], ['refusedLine', `${REFUSED} (first of 2 problems): `, 'app.txt', 7]], mutations: [
    (o) => ({ ...o, feedbacks: ['', fb(shape)] }),
    (o) => ({ ...o, feedbacks: ['', fb('app.txt:7: message is empty')] }),
    (o) => ({ ...o, feedbacks: ['', fb(`${shape}; app.txt:7: message is empty`)] }),
    (o) => ({ ...o, feedbacks: ['', fb(`app.txt: message is empty; ${shape}`)] }),
    (o) => ({ ...o, feedbacks: ['', fb(`app.txt:7: message is empty; ${shape}; ${shape}`)] }),
    (o) => ({ ...o, progress: [one('app.txt:7: message is empty')] }),
    (o) => ({ ...o, progress: [two(shape)] }),
    (o) => ({ ...o, progress: [] }) ] },
  { name: 'no refusal', o: kept, checks: [['noRefusal'], ['rounds', 1], ['rejected', 0], ['messages', ['  needs a test  ']]], mutations: [
    (o) => ({ ...o, progress: [one('app.txt:2: message is empty')] }),
    (o) => ({ ...o, messages: ['needs a test'] }),
    (o) => ({ ...o, messages: [] }),
    (o) => ({ ...o, executor_rounds: 2 }),
    (o) => ({ ...o, allowances: [{ why: 'rejected_verdict', rejected_verdicts: 1 }] }) ] },
  { name: 'one rejected verdict and no invalid end', o: base, checks: [['rejected', 1]], mutations: [
    (o) => ({ ...o, allowances: [] }),
    (o) => ({ ...o, allowances: [...o.allowances, ...o.allowances] }),
    (o) => ({ ...o, stop: 'candidate/review_invalid', invalid: { reason: 'rejected_verdict_exhausted' } }),
    (o) => ({ ...o, invalid: { reason: 'rejected_verdict_exhausted' } }) ] },
  { name: 'recorded verdict', o: base, checks: [['recorded', 'changes', 1], ['messages', ['the defect']]], mutations: [
    (o) => ({ ...o, recorded_verdict: 'approve' }),
    (o) => ({ ...o, recorded_verdict: null }),
    (o) => ({ ...o, findings: 0 }),
    (o) => ({ ...o, messages: [''] }) ] },
];

function control(mode) {
  if (mode === 'bad') {
    // What the driver prints on the unchanged tree for a blank-message blocking finding: the verdict is accepted at once.
    const today = { ...base, executor_rounds: 1, feedbacks: [''], progress: ['kogen: reviewing (review 1)'], allowances: [], messages: ['  '] };
    try {
      judge.refusedLine(today, one(''), 'app.txt', 3);
    } catch (e) {
      console.log('rejected the accepted blank message');
      process.exitCode = 1;
      return;
    }
    throw new Error('the accepted blank message was accepted');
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
      const bin = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'blank-message-bin-')), 'driver');
      temps.push(path.dirname(bin));
      const r = spawnSync('go', ['build', '-buildvcs=false', '-o', bin, './features/steps/review-finding-message-must-not-be-blank__driver'], { cwd: checkout, encoding: 'utf8', timeout: 110000, env: isolated({}) });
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
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'blank-message-home-'));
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
  Then(prefix + 'the progress shows one not-accepted line starting with {string} that names {string} at line {int} and says its message is empty', function (start, file, line) { judge.refusedLine(observed(this), start, file, line); });
  Then(prefix + 'the progress shows no not-accepted line', function () { judge.noRefusal(observed(this)); });
  Then(prefix + 'the problems told in round {int} name {string} at line {int} with an empty message and then give the problem of finding {int}', function (round, file, line, n) { judge.toldBoth(observed(this), round, file, line, n); });
  Then(prefix + 'the review recorded {int} rejected verdict and did not end as invalid', function (n) { judge.rejected(observed(this), n); });
  Then(prefix + 'the review recorded no rejected verdict', function () { judge.rejected(observed(this), 0); });
  Then(prefix + 'the recorded verdict is {string} with {int} findings', function (verdict, n) { judge.recorded(observed(this), verdict, n); });
  Then(prefix + 'the recorded finding messages are exactly {string}', function (text) { judge.messages(observed(this), [text]); });

  After(function () {
    for (const t of temps.splice(0)) if (t !== (driver && path.dirname(driver.bin))) fs.rmSync(t, { recursive: true, force: true });
  });
}
