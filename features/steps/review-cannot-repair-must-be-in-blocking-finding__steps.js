'use strict';
// Steps of Intent review-cannot-repair-must-be-in-blocking-finding. A Go driver
// (review-cannot-repair-must-be-in-blocking-finding__driver/main.go) runs one scripted native
// review (review.Independent over a scripted provider) of a saved Git candidate and prints one JSON
// observation; the Then steps judge it with the `judge` functions below. Run directly, this file
// is the observer control: "$KOGEN_NODE" <this file> --control good|bad.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const prefix = 'review-cannot-repair-must-be-in-blocking-finding: ';
const REFUSED = 'kogen: review 1: verdict not accepted';

const judge = {
  requests(o, n) {
    assert.equal(o.requests, n, `the provider received ${o.requests} requests, want ${n}; stop: ${o.stop}; progress: ${JSON.stringify(o.progress)}`);
  },
  refusedLines(o, n) {
    const lines = (o.progress || []).filter((l) => l.startsWith(REFUSED));
    assert.equal(lines.length, n, `${lines.length} verdict-not-accepted progress lines, want ${n}; progress: ${JSON.stringify(o.progress)}`);
  },
  // The refusal feedback the provider received in request n mentions cannot_repair and a blocking finding.
  feedback(o, n) {
    const list = (o.feedbacks || [])[n - 1];
    assert.ok(Array.isArray(list) && list.length > 0, `request ${n} carries no refusal feedback; feedbacks: ${JSON.stringify(o.feedbacks)}`);
    const text = list[list.length - 1];
    assert.ok(text.includes('cannot_repair'), `the refusal feedback of request ${n} does not mention cannot_repair: ${JSON.stringify(text)}`);
    assert.ok(/blocking/i.test(text) && /finding/i.test(text), `the refusal feedback of request ${n} does not mention a blocking finding: ${JSON.stringify(text)}`);
  },
  recordedCount(o, n) {
    assert.equal((o.recorded || []).length, n, `${(o.recorded || []).length} verdicts were recorded, want ${n}: ${JSON.stringify(o.recorded)}`);
  },
  // The one recorded verdict is a changes verdict whose finding messages are exactly the listed ones.
  recorded(o, messages) {
    judge.recordedCount(o, 1);
    assert.equal(o.recorded[0].verdict, 'changes', `the recorded verdict is ${JSON.stringify(o.recorded[0].verdict)}, want changes`);
    assert.deepEqual(o.recorded[0].messages, messages, `the recorded finding messages are ${JSON.stringify(o.recorded[0].messages)}, want ${JSON.stringify(messages)}`);
  },
};

// ---- Observer control: observations of the driver, and mutations of them that must be rejected.

const problem = 'The cannot_repair reason must be included in a blocking finding: repeat the text of cannot_repair in the message of a blocking path/line finding.';
const fb = `invalid verdict:\n${problem}`;
const line = `${REFUSED}: ${problem}`;
const refused = { requests: 2, feedbacks: [[], [fb]], progress: ['kogen: reviewing (review 1)', line], recorded: [], stop: 'unclassified: no answer', invalid: null };
const kept = { requests: 1, feedbacks: [[]], progress: ['kogen: reviewing (review 1)'], recorded: [{ verdict: 'changes', messages: ['The protected fixture forbids the fix, so the output stays wrong'] }], stop: 'candidate/review_blocked', invalid: null };
const fixed = { ...kept, requests: 2, feedbacks: [[], [fb]], progress: ['kogen: reviewing (review 1)', line] };

const cases = [
  { name: 'refused', o: refused, checks: [['requests', 2], ['refusedLines', 1], ['feedback', 2], ['recordedCount', 0]], mutations: [
    (o) => ({ ...o, requests: 1, feedbacks: [[]], progress: ['kogen: reviewing (review 1)'], stop: 'candidate/review_blocked', recorded: [{ verdict: 'changes', messages: ['the output is wrong'] }] }),
    (o) => ({ ...o, progress: ['kogen: reviewing (review 1)'] }),
    (o) => ({ ...o, progress: [line, line] }),
    (o) => ({ ...o, feedbacks: [[], []] }),
    (o) => ({ ...o, feedbacks: [[], ['invalid verdict:\nthe verdict was refused']] }),
    (o) => ({ ...o, feedbacks: [[], ['invalid verdict:\nthe reason must be in a blocking finding']] }),
    (o) => ({ ...o, feedbacks: [[fb], []] }),
    (o) => ({ ...o, recorded: [{ verdict: 'changes', messages: ['the output is wrong'] }] }) ] },
  { name: 'kept', o: kept, checks: [['requests', 1], ['refusedLines', 0], ['recorded', ['The protected fixture forbids the fix, so the output stays wrong']]], mutations: [
    (o) => ({ ...o, requests: 2 }),
    (o) => ({ ...o, progress: [...o.progress, line] }),
    (o) => ({ ...o, recorded: [] }),
    (o) => ({ ...o, recorded: [{ verdict: 'approve', messages: o.recorded[0].messages }] }),
    (o) => ({ ...o, recorded: [{ verdict: 'changes', messages: [] }] }),
    (o) => ({ ...o, recorded: [...o.recorded, ...o.recorded] }) ] },
  { name: 'corrected', o: fixed, checks: [['requests', 2], ['refusedLines', 1], ['feedback', 2], ['recorded', ['The protected fixture forbids the fix, so the output stays wrong']]], mutations: [
    (o) => ({ ...o, progress: ['kogen: reviewing (review 1)'] }),
    (o) => ({ ...o, progress: [line, line] }),
    (o) => ({ ...o, recorded: [] }),
    (o) => ({ ...o, recorded: [{ verdict: 'changes', messages: ['the output is wrong'] }] }),
    (o) => ({ ...o, recorded: [...o.recorded, ...o.recorded] }) ] },
];

function control(mode) {
  if (mode === 'bad') {
    // What the driver prints on the unchanged tree for a reason in no finding: the verdict is recorded at once.
    const today = { requests: 1, feedbacks: [[]], progress: ['kogen: reviewing (review 1)'], recorded: [{ verdict: 'changes', messages: ['the output is wrong'] }], stop: 'candidate/review_blocked', invalid: null };
    try {
      judge.refusedLines(today, 1);
    } catch (e) {
      console.log('rejected the verdict accepted at once');
      process.exitCode = 1;
      return;
    }
    throw new Error('the verdict accepted at once was accepted');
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

  Given(prefix + 'the native review driver is built', { timeout: 120000 }, function () {
    if (!driver) {
      const bin = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cannot-repair-bin-')), 'driver');
      temps.push(path.dirname(bin));
      const r = spawnSync('go', ['build', '-buildvcs=false', '-o', bin, './features/steps/review-cannot-repair-must-be-in-blocking-finding__driver'], { cwd: checkout, encoding: 'utf8', timeout: 110000, env: isolated({}) });
      driver = { bin, status: r.status, output: `${r.stdout || ''}${r.stderr || ''}${r.error || ''}` };
    }
    assert.equal(driver.status, 0, `go build of the review driver exited ${driver.status}:\n${driver.output}`);
    this.bin = driver.bin;
  });

  Given(prefix + 'the reviewer submits these verdicts in order:', function (doc) {
    this.answers = JSON.parse(doc);
    assert.ok(Array.isArray(this.answers) && this.answers.every((a) => a && typeof a === 'object'), 'the scripted verdicts are not a list of objects');
  });

  When(prefix + 'the native review of the saved candidate runs', { timeout: 100000 }, function () {
    assert.ok(this.bin && this.answers, 'build the driver and script the reviewer first');
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'cannot-repair-home-'));
    temps.push(home);
    const r = spawnSync(this.bin, [], { cwd: home, input: JSON.stringify({ answers: this.answers }), encoding: 'utf8', timeout: 90000, env: isolated({ HOME: home }) });
    assert.equal(r.status, 0, `the review driver exited ${r.status}${r.signal ? ` (signal ${r.signal})` : ''}:\n${r.stdout}${r.stderr}${r.error || ''}`);
    this.observed = JSON.parse(r.stdout);
  });

  const observed = (world) => {
    assert.ok(world.observed, 'no review ran: use "the native review of the saved candidate runs" first');
    return world.observed;
  };

  Then(prefix + 'the provider received {int} request(s)', function (n) { judge.requests(observed(this), n); });
  Then(prefix + 'the run printed {int} verdict-not-accepted progress line(s)', function (n) { judge.refusedLines(observed(this), n); });
  Then(prefix + 'request {int} carried refusal feedback that mentions cannot_repair and a blocking finding', function (n) { judge.feedback(observed(this), n); });
  Then(prefix + 'the number of recorded verdicts is {int}', function (n) { judge.recordedCount(observed(this), n); });
  Then(prefix + 'the one recorded verdict is changes with the finding message {string}', function (text) { judge.recorded(observed(this), [text]); });

  After(function () {
    for (const t of temps.splice(0)) if (t !== (driver && path.dirname(driver.bin))) fs.rmSync(t, { recursive: true, force: true });
  });
}
