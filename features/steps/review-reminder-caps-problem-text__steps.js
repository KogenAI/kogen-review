'use strict';
// Steps of Intent review-reminder-caps-problem-text. reminderText of review/reminder.go is not
// exported, so a probe test (review-reminder-caps-problem-text__probe/reminder_probe_test.go.txt)
// is added to package review through `go test -overlay`, without writing into the checkout; it
// builds the reminder for the scenario's problems and writes it, base64, to a file. The Then
// steps judge that text with the `judge` functions below. Run directly, this file is the observer
// control: "$KOGEN_NODE" <this file> --control good|bad.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const prefix = 'review-reminder-caps-problem-text: ';
const OPEN = 'Not a valid verdict: ';
const CLOSE = '. Call submit_review.';
const brief = (s) => (Array.from(s).length > 120 ? `${Array.from(s).slice(0, 120).join('')}... (${Array.from(s).length} runes)` : s);

const judge = {
  names(o, list, absent) {
    const want = list.split(',');
    const head = OPEN + want.join('; ');
    assert.ok(o.text.startsWith(head), `the reminder does not begin with the problems ${list} in order: ${brief(o.text)}`);
    for (const a of absent.split(',')) assert.ok(!o.text.includes(a), `the reminder names ${a}: ${brief(o.text)}`);
  },
  total(o, n, last) {
    const at = o.text.indexOf(last);
    assert.ok(at >= 0, `the reminder does not name ${last}: ${brief(o.text)}`);
    const tail = o.text.slice(at + last.length);
    assert.ok(tail.endsWith(CLOSE), `the reminder does not end with the call to submit_review: ${brief(o.text)}`);
    assert.deepEqual(tail.match(/\d+/g), [String(n)], `after ${last} the reminder does not state exactly the total ${n}: ${JSON.stringify(tail)}`);
  },
  exact(o, n, k, ch) {
    const want = OPEN + Array.from({ length: n }, () => ch.repeat(k)).join('; ') + CLOSE;
    assert.equal(o.text, want, `the reminder is not exactly ${n} problem(s) of ${k} times ${JSON.stringify(ch)}: ${brief(o.text)}`);
  },
  utf8(o) {
    assert.equal(o.valid, true, 'the reminder is not valid UTF-8');
  },
};

// ---- Observer control: reminders as the probe would print them, and mutations that must be rejected.

const P = (n) => Array.from({ length: n }, (_, i) => `P${String(i + 1).padStart(2, '0')}`);
const frame = (list, note) => OPEN + list.join('; ') + (note ? `; ${note}` : '') + CLOSE;
const obs = (text, valid = true) => ({ text, valid });
const total = (n) => `${n} problems in total`;
const z = (k) => 'Z'.repeat(k);
const e = (k) => 'é'.repeat(k);
const ten = (ch) => Array.from({ length: 10 }, () => ch);

const cases = [
  { name: 'twelve short problems', o: obs(frame(P(10), total(12))),
    checks: [['names', P(10).join(','), 'P11,P12'], ['total', 12, 'P10']],
    mutations: [
      () => obs(frame(P(12))),
      () => obs(frame(P(11), total(12))),
      () => obs(frame(P(10))),
      () => obs(frame(P(10), total(10))),
      () => obs(frame(P(10), total(11))),
      () => obs(frame(P(9), total(12))),
      () => obs(frame(P(12).slice(1, 11), total(12))),
      () => obs(frame(P(10).reverse(), total(12))),
      () => obs(frame(P(10)).replace(CLOSE, '') ) ] },
  { name: 'one problem of 1000 runes', o: obs(frame([z(300)])),
    checks: [['exact', 1, 300, 'Z']],
    mutations: [
      () => obs(frame([z(300) + 'Y'.repeat(700)])),
      () => obs(frame([z(160)])),
      () => obs(frame([z(297) + '...'])),
      () => obs(frame([z(299)])),
      () => obs(frame([z(301)])),
      () => obs(frame([z(300)], total(1))) ] },
  { name: 'multi-byte problem', o: obs(frame([e(300)])),
    checks: [['exact', 1, 300, 'é'], ['utf8']],
    mutations: [
      () => obs(frame([e(150)])),
      () => obs(frame([e(300) + 'ü'.repeat(100)])),
      () => obs(frame([e(301)])),
      () => obs(frame([e(299)])),
      () => obs(frame([e(300)]), false) ] },
  { name: 'ten problems of 300 runes', o: obs(frame(ten(z(300)))),
    checks: [['exact', 10, 300, 'Z']],
    mutations: [
      () => obs(frame(ten(z(300)), total(10))),
      () => obs(frame(ten(z(300)).slice(0, 9))),
      () => obs(frame(ten(z(300)).slice(0, 9), total(10))),
      () => obs(frame(ten(z(299)))),
      () => obs(frame(ten(z(300)).concat([z(300)]), total(11))) ] },
];

function control(mode) {
  if (mode === 'bad') {
    // What the probe prints on the unchanged tree for twelve short problems: all twelve, no total.
    const today = obs(frame(P(12)));
    try {
      judge.names(today, P(10).join(','), 'P11,P12');
    } catch (err) {
      console.log('rejected the uncapped reminder');
      process.exitCode = 1;
      return;
    }
    throw new Error('the uncapped reminder was accepted');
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

// ---- The reminder of the scenario's problems.

function steps() {
  const { Given, When, Then, After } = require('@cucumber/cucumber');
  const checkout = process.cwd();
  const temps = [];

  const isolated = (extra) => {
    const env = {};
    for (const [k, v] of Object.entries(process.env)) {
      if (!k.startsWith('GIT_') && !k.startsWith('KOGEN_ACCEPTANCE_')) env[k] = v;
    }
    return { ...env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', ...extra };
  };

  Given(prefix + 'the problems are {int} problems named P01, P02 and so on', function (n) {
    this.problems = P(n);
  });

  Given(prefix + 'the problems are {int} problems of {int} runes each, the first {int} runes being {string} and the rest {string}', function (n, size, head, first, rest) {
    this.problems = Array.from({ length: n }, () => first.repeat(head) + rest.repeat(size - head));
  });

  When(prefix + 'the reminder text is built for those problems', { timeout: 110000 }, function () {
    assert.ok(this.problems, 'give the problems first');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reminder-caps-'));
    temps.push(dir);
    const problemsFile = path.join(dir, 'problems.json');
    const outFile = path.join(dir, 'out.b64');
    const overlay = path.join(dir, 'overlay.json');
    fs.writeFileSync(problemsFile, JSON.stringify(this.problems));
    fs.writeFileSync(overlay, JSON.stringify({ Replace: {
      [path.join(checkout, 'review', 'zz_reminder_cap_probe_test.go')]: path.join(checkout, 'features', 'steps', 'review-reminder-caps-problem-text__probe', 'reminder_probe_test.go.txt'),
    } }));
    const cmd = ['test', '-count=1', '-overlay', overlay, '-run', '^TestReminderCapProbe$', './review'];
    const r = spawnSync('go', cmd, { cwd: checkout, encoding: 'utf8', timeout: 100000, env: isolated({ REMINDER_PROBLEMS: problemsFile, REMINDER_OUT: outFile }) });
    const output = `${r.stdout || ''}${r.stderr || ''}${r.error || ''}`;
    assert.equal(r.status, 0, `go ${cmd.join(' ')} exited ${r.status}:\n${output}`);
    assert.ok(fs.existsSync(outFile), `the probe test TestReminderCapProbe did not run, go test printed:\n${output}`);
    const bytes = Buffer.from(fs.readFileSync(outFile, 'utf8'), 'base64');
    let valid = true;
    try {
      new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch (err) {
      valid = false;
    }
    this.observed = { text: bytes.toString('utf8'), valid };
  });

  const observed = (world) => {
    assert.ok(world.observed, 'no reminder was built: use "the reminder text is built for those problems" first');
    return world.observed;
  };

  Then(prefix + 'the reminder names the problems {string} in order and not {string}', function (list, absent) { judge.names(observed(this), list, absent); });
  Then(prefix + 'the reminder states a total of {int} problems after problem {string}', function (n, last) { judge.total(observed(this), n, last); });
  Then(prefix + 'the reminder is exactly {int} problem(s) of {int} times {string} joined by semicolons', function (n, k, ch) { judge.exact(observed(this), n, k, ch); });
  Then(prefix + 'the reminder is valid UTF-8', function () { judge.utf8(observed(this)); });

  After(function () {
    for (const t of temps.splice(0)) fs.rmSync(t, { recursive: true, force: true });
  });
}
