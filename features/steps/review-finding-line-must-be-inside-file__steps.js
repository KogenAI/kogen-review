'use strict';
// Steps of Intent review-finding-line-must-be-inside-file. A Go driver
// (review-finding-line-must-be-inside-file__driver/main.go) runs one scripted external review
// (review.NewExternal over a fake executor) of a saved Git candidate whose app.txt has a given
// number of lines and prints one JSON observation; the Then steps judge it with the `judge`
// functions below. Run directly, this file is the observer control:
// "$KOGEN_NODE" <this file> --control good|bad.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const prefix = 'review-finding-line-must-be-inside-file: ';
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

const hasNumber = (text, n) => new RegExp(`(^|[^0-9])${n}([^0-9]|$)`).test(text);

// A problem names the file, the cited line and the file's line count.
function namesPastEnd(text, file, line, count, where) {
  assert.ok(text.includes(file), `${where} does not name ${JSON.stringify(file)}: ${JSON.stringify(text)}`);
  assert.ok(hasNumber(text, line), `${where} does not name the cited line ${line}: ${JSON.stringify(text)}`);
  assert.ok(hasNumber(text, count), `${where} does not name the file's ${count} lines: ${JSON.stringify(text)}`);
}

const judge = {
  rounds(o, n) {
    assert.equal(o.executor_rounds, n, `the executor received ${o.executor_rounds} rounds of input, want ${n}; feedbacks: ${JSON.stringify(o.feedbacks)}; recorded finding lines: ${JSON.stringify(o.finding_lines)}`);
  },
  // One not-accepted progress line and the round 2 feedback both name the path, the line and the count.
  refused(o, file, line, count) {
    const lines = (o.progress || []).filter((l) => l.startsWith(REFUSED));
    assert.equal(lines.length, 1, `${lines.length} not-accepted progress lines, want 1; progress: ${JSON.stringify(o.progress)}`);
    namesPastEnd(lines[0], file, line, count, 'the not-accepted progress line');
    namesPastEnd(told(o, 2), file, line, count, 'the problems told in round 2');
  },
  namesNoLine(o, line) {
    const lines = (o.progress || []).filter((l) => l.startsWith(REFUSED));
    assert.equal(lines.length, 1, `${lines.length} not-accepted progress lines, want 1; progress: ${JSON.stringify(o.progress)}`);
    for (const [where, text] of [['the not-accepted progress line', lines[0]], ['the problems told in round 2', told(o, 2)]]) {
      assert.ok(!hasNumber(text, line), `${where} names line ${line}, which is inside the file: ${JSON.stringify(text)}`);
    }
  },
  noRefusal(o) {
    const lines = (o.progress || []).filter((l) => l.startsWith(REFUSED));
    assert.deepEqual(lines, [], `a not-accepted progress line appeared: ${JSON.stringify(lines)}`);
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
  lines(o, want) {
    assert.deepEqual((o.finding_lines || []).map(Number), want, `the recorded finding lines are ${JSON.stringify(o.finding_lines)}, want ${JSON.stringify(want)}`);
  },
};

// ---- Observer control: observations of the driver, and mutations of them that must be rejected.

const fb = (problem) => `${OPENING}${problem}${EXAMPLE_AT}{"verdict":"approve","findings":[]}. Submit a corrected structured verdict.`;
const one = (problem) => `${REFUSED}: ${problem}`;
const past = (line, count) => `app.txt:${line}: line is past the end of the file, which has ${count} lines`;
const refusedObs = (line, count, recorded) => ({ executor_rounds: 2, feedbacks: ['', fb(past(line, count))], progress: ['kogen: reviewing (review 1)', one(past(line, count))], allowances: [{ why: 'rejected_verdict', rejected_verdicts: 1 }], stop: 'candidate/review_blocked', invalid: null, recorded_verdict: 'changes', findings: recorded.length, finding_lines: recorded });
const base = refusedObs(21, 20, [20]);
const mixed = refusedObs(40, 20, [5]);
const kept = { executor_rounds: 1, feedbacks: [''], progress: ['kogen: reviewing (review 1)'], allowances: [], stop: 'candidate/review_blocked', invalid: null, recorded_verdict: 'changes', findings: 1, finding_lines: [20] };

const cases = [
  { name: 'refused past the end', o: base, checks: [['rounds', 2], ['refused', 'app.txt', 21, 20], ['rejected', 1], ['lines', [20]]], mutations: [
    (o) => ({ ...o, executor_rounds: 1, feedbacks: [''], progress: ['kogen: reviewing (review 1)'], allowances: [] }),
    (o) => ({ ...o, finding_lines: [21] }),
    (o) => ({ ...o, finding_lines: [] }),
    (o) => ({ ...o, progress: [one(past(21, 20)), one(past(21, 20))] }),
    (o) => ({ ...o, progress: [one('app.txt: line must be 1 or more')] }),
    (o) => ({ ...o, progress: [one('line is past the end of the file, which has 20 lines')] }),
    (o) => ({ ...o, progress: [one('app.txt:21: line is past the end of the file')] }),
    (o) => ({ ...o, progress: [one('app.txt:22: line is past the end of the file, which has 20 lines')] }),
    (o) => ({ ...o, progress: [one('app.txt:21: line is past the end of the file, which has 21 lines')] }),
    (o) => ({ ...o, feedbacks: ['', fb('app.txt:21: line is past the end of the file')] }),
    (o) => ({ ...o, feedbacks: ['', fb('app.txt:21: line is past the end of the file, which has 21 lines')] }),
    (o) => ({ ...o, feedbacks: ['', fb('app.txt: message is empty')] }),
    (o) => ({ ...o, allowances: [] }),
    (o) => ({ ...o, stop: 'candidate/review_invalid', invalid: { reason: 'rejected_verdict_exhausted' } }) ] },
  { name: 'accepted on the last line', o: kept, checks: [['noRefusal'], ['rounds', 1], ['rejected', 0], ['recorded', 'changes', 1], ['lines', [20]]], mutations: [
    (o) => ({ ...o, executor_rounds: 2 }),
    (o) => ({ ...o, progress: [one(past(20, 19))] }),
    (o) => ({ ...o, allowances: [{ why: 'rejected_verdict', rejected_verdicts: 1 }] }),
    (o) => ({ ...o, finding_lines: [] }),
    (o) => ({ ...o, finding_lines: [19] }),
    (o) => ({ ...o, findings: 0 }) ] },
  { name: 'note finding refused', o: refusedObs(500, 20, []), checks: [['rounds', 2], ['refused', 'app.txt', 500, 20], ['rejected', 1]], mutations: [
    (o) => ({ ...o, executor_rounds: 1, feedbacks: [''], progress: [], allowances: [] }),
    (o) => ({ ...o, progress: [one(past(50, 20))] }),
    (o) => ({ ...o, progress: [one(past(500, 2))] }),
    (o) => ({ ...o, feedbacks: ['', fb(past(5, 20))] }) ] },
  { name: 'mixed verdict refused whole', o: mixed, checks: [['rounds', 2], ['refused', 'app.txt', 40, 20], ['namesNoLine', 3], ['lines', [5]]], mutations: [
    (o) => ({ ...o, executor_rounds: 1, feedbacks: [''], progress: [], finding_lines: [3] }),
    (o) => ({ ...o, finding_lines: [3] }),
    (o) => ({ ...o, finding_lines: [3, 5] }),
    (o) => ({ ...o, progress: [one(`${past(40, 20)}; ${past(3, 20)}`)] }),
    (o) => ({ ...o, feedbacks: ['', fb(`${past(3, 20)}; ${past(40, 20)}`)] }),
    (o) => ({ ...o, feedbacks: ['', fb(past(3, 20))] }),
    (o) => ({ ...o, progress: [one(past(41, 20))] }) ] },
];

function control(mode) {
  if (mode === 'bad') {
    // What the driver prints on the unchanged tree for a finding at line 21 of a 20-line file:
    // the verdict is accepted at once and the finding recorded.
    const today = { ...kept, finding_lines: [21] };
    try {
      judge.refused(today, 'app.txt', 21, 20);
    } catch (e) {
      console.log('rejected the accepted past-the-end finding');
      process.exitCode = 1;
      return;
    }
    throw new Error('the accepted past-the-end finding was accepted');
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
      const bin = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'line-inside-file-bin-')), 'driver');
      temps.push(path.dirname(bin));
      const r = spawnSync('go', ['build', '-buildvcs=false', '-o', bin, './features/steps/review-finding-line-must-be-inside-file__driver'], { cwd: checkout, encoding: 'utf8', timeout: 110000, env: isolated({}) });
      driver = { bin, status: r.status, output: `${r.stdout || ''}${r.stderr || ''}${r.error || ''}` };
    }
    assert.equal(driver.status, 0, `go build of the review driver exited ${driver.status}:\n${driver.output}`);
    this.bin = driver.bin;
  });

  Given(prefix + 'the candidate file app.txt holds {int} lines ending in a newline', function (n) { this.file = { lines: n, finalNewline: true }; });
  Given(prefix + 'the candidate file app.txt holds {int} lines with no newline after the last', function (n) { this.file = { lines: n, finalNewline: false }; });

  Given(prefix + 'the fake executor returns these structured verdicts in order:', function (doc) {
    this.rounds = JSON.parse(doc);
    assert.ok(Array.isArray(this.rounds) && this.rounds.every((r) => r && typeof r === 'object'), 'the scripted verdicts are not a list of objects');
  });

  When(prefix + 'an external review with a round cap of {int} runs', { timeout: 100000 }, function (cap) {
    assert.ok(this.bin && this.rounds && this.file, 'build the driver, give the candidate file and script the executor first');
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'line-inside-file-home-'));
    temps.push(home);
    const plan = { rounds: this.rounds, max_rounds: cap, file_lines: this.file.lines, final_newline: this.file.finalNewline };
    const r = spawnSync(this.bin, [], { cwd: home, input: JSON.stringify(plan), encoding: 'utf8', timeout: 90000, env: isolated({ HOME: home }) });
    assert.equal(r.status, 0, `the review driver exited ${r.status}${r.signal ? ` (signal ${r.signal})` : ''}:\n${r.stdout}${r.stderr}${r.error || ''}`);
    this.observed = JSON.parse(r.stdout);
  });

  const observed = (world) => {
    assert.ok(world.observed, 'no review ran: use "an external review with a round cap of N runs" first');
    return world.observed;
  };

  Then(prefix + 'the executor received {int} rounds of input', function (n) { judge.rounds(observed(this), n); });
  Then(prefix + 'the progress and the problems told in round 2 name {string} at line {int} and the file\'s {int} lines', function (file, line, count) { judge.refused(observed(this), file, line, count); });
  Then(prefix + 'the problem names no line {int}', function (line) { judge.namesNoLine(observed(this), line); });
  Then(prefix + 'the progress shows no not-accepted line', function () { judge.noRefusal(observed(this)); });
  Then(prefix + 'the review recorded {int} rejected verdict and did not end as invalid', function (n) { judge.rejected(observed(this), n); });
  Then(prefix + 'the review recorded no rejected verdict', function () { judge.rejected(observed(this), 0); });
  Then(prefix + 'the recorded verdict is {string} with {int} findings', function (verdict, n) { judge.recorded(observed(this), verdict, n); });
  Then(prefix + 'the recorded finding lines are exactly {string}', function (text) { judge.lines(observed(this), JSON.parse(text)); });

  After(function () {
    for (const t of temps.splice(0)) if (t !== (driver && path.dirname(driver.bin))) fs.rmSync(t, { recursive: true, force: true });
  });
}
