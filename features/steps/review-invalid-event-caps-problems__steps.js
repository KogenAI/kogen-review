'use strict';
// Steps of Intent review-invalid-event-caps-problems. A Go driver
// (review-invalid-event-caps-problems__driver/main.go) runs one scripted external review
// (review.NewExternal over a fake executor) of a saved Git candidate until it ends as
// candidate/review_invalid and prints one JSON observation; the Then steps judge it with the
// `judge` functions below. Run directly, this file is the observer control:
// "$KOGEN_NODE" <this file> --control good|bad.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const prefix = 'review-invalid-event-caps-problems: ';
const runes = (s) => Array.from(s).length;
const REASON = '" is not met: repair it, or submit changes with a blocking finding that quotes it';
const OPEN = 'requirement "';

// The one final invalid review event of the observation.
function final(o) {
  assert.equal(o.finals, 1, `${o.finals} final review events with verdict invalid, want 1; stop ${JSON.stringify(o.stop)}, rounds ${o.executor_rounds}`);
  assert.ok(o.final && Array.isArray(o.final.problems), `the final event records no problems list: ${JSON.stringify(o.final)}`);
  return o.final.problems;
}

const judge = {
  ended(o, rounds) {
    assert.equal(o.stop, 'candidate/review_invalid', `the review stopped with ${JSON.stringify(o.stop)}, want candidate/review_invalid`);
    assert.equal(o.executor_rounds, rounds, `the executor received ${o.executor_rounds} rounds of input, want ${rounds}`);
    assert.ok(o.invalid && o.invalid.reason === 'rejected_verdict_exhausted', `the review's Invalid is ${JSON.stringify(o.invalid && o.invalid.reason)}, want rejected_verdict_exhausted`);
  },
  tells(o, n, size) {
    const list = final(o);
    assert.equal(list.length, n, `the final event records ${list.length} problems, want ${n}`);
    list.forEach((p, i) => assert.equal(runes(p), size, `problem ${i + 1} of the final event has ${runes(p)} runes, want ${size}: ${JSON.stringify(p.slice(0, 80))}...`));
  },
  first(o, head, count, filler) {
    const want = head + filler.repeat(count);
    const got = final(o)[0];
    assert.equal(typeof got, 'string', 'the final event records no first problem');
    assert.equal(got, want, `the first problem of the final event is ${runes(got)} runes, want exactly ${runes(want)}: ${JSON.stringify(got.slice(0, 60))}...${JSON.stringify(got.slice(-40))}`);
  },
  names(o, heads) {
    const list = final(o);
    assert.equal(list.length, heads.length, `the final event records ${list.length} problems, want ${heads.length}`);
    heads.forEach((h, i) => assert.ok(list[i].startsWith(h), `problem ${i + 1} of the final event does not start with ${JSON.stringify(h)}: ${JSON.stringify(list[i].slice(0, 40))}`));
  },
  lacks(o, text) {
    const list = final(o);
    list.forEach((p) => assert.ok(!p.includes(text), `the final event records a problem mentioning ${JSON.stringify(text)}`));
  },
  sameAsAllowance(o, n) {
    const list = final(o);
    const events = (o.allowances || []).filter((a) => a.why === 'rejected_verdict');
    assert.ok(events.length >= 1, `no review_allowance event with why rejected_verdict: ${JSON.stringify(o.allowances)}`);
    const last = events[events.length - 1];
    assert.ok(Array.isArray(last.problems), `the last allowance event records no problems list: ${JSON.stringify(last)}`);
    assert.equal(last.problems.length, n, `the last allowance event records ${last.problems.length} problems, want ${n}`);
    assert.deepEqual(list, last.problems, 'the problems of the final event differ from those of the last review_allowance event');
  },
  handoff(o, n, size) {
    assert.ok(o.invalid && Array.isArray(o.invalid.problems), `the review's Invalid carries no problems: ${JSON.stringify(o.invalid)}`);
    const list = o.invalid.problems;
    assert.equal(list.length, n, `the hand-off carries ${list.length} problems, want ${n}`);
    list.forEach((p, i) => assert.equal(runes(p), size, `hand-off problem ${i + 1} has ${runes(p)} runes, want ${size}`));
  },
};

// ---- Observer control: observations of the driver, and mutations that must be rejected.

const prob = (i, size) => `${OPEN}R${i}${'é'.repeat(size - runes(OPEN) - String(i).length - 1 - runes(REASON))}${REASON}`;
const probs = (n, size) => Array.from({ length: n }, (_, i) => prob(i + 1, size));
const cut = (s, n) => Array.from(s).slice(0, n).join('');
const heads = (n) => Array.from({ length: n }, (_, i) => `${OPEN}R${i + 1}é`);
const allow = (rec) => [1, 2, 3].map((k) => ({ why: 'rejected_verdict', rejected_verdicts: k, problems: rec }));
const obs = (fin, full, rec) => ({
  executor_rounds: 4, stop: 'candidate/review_invalid', finals: 1,
  final: { reason: 'rejected_verdict_exhausted', rejected_verdicts: 4, problems: fin },
  invalid: { reason: 'rejected_verdict_exhausted', rejected_verdict: 4, problems: full },
  allowances: allow(rec),
});

const one500 = probs(1, 500);
const one = one500.map((p) => cut(p, 300));
const twelveShort = probs(12, 100);
const twelveLong = probs(12, 500);
const cappedLong = twelveLong.slice(0, 10).map((p) => cut(p, 300));

const cases = [
  { name: 'one long problem', o: obs(one, one500, one),
    checks: [['ended', 4], ['tells', 1, 300], ['first', `${OPEN}R1`, 285, 'é'], ['handoff', 1, 500]],
    mutations: [
      () => obs(one500, one500, one),
      () => obs([cut(one500[0], 299)], one500, one),
      () => obs([cut(one500[0], 301)], one500, one),
      () => obs([cut(one500[0], 296) + ' ...'], one500, one),
      () => obs([], one500, one),
      () => ({ ...obs(one, one500, one), finals: 0, final: null }),
      () => ({ ...obs(one, one500, one), finals: 2 }),
      () => obs(one, one, one),
      () => ({ ...obs(one, one500, one), stop: null }) ] },
  { name: 'twelve problems', o: obs(twelveShort.slice(0, 10), twelveShort, twelveShort.slice(0, 10)),
    checks: [['ended', 4], ['names', heads(10)], ['lacks', `${OPEN}R11é`], ['lacks', `${OPEN}R12é`]],
    mutations: [
      () => obs(twelveShort, twelveShort, twelveShort.slice(0, 10)),
      () => obs(twelveShort.slice(0, 11), twelveShort, twelveShort.slice(0, 10)),
      () => obs(twelveShort.slice(2, 12), twelveShort, twelveShort.slice(0, 10)),
      () => obs(twelveShort.slice(0, 10).reverse(), twelveShort, twelveShort.slice(0, 10)),
      () => obs(twelveShort.slice(0, 9), twelveShort, twelveShort.slice(0, 10)) ] },
  { name: 'final equals last allowance', o: obs(cappedLong, twelveLong, cappedLong),
    checks: [['ended', 4], ['sameAsAllowance', 10]],
    mutations: [
      () => obs(cappedLong.slice(0, 9), twelveLong, cappedLong),
      () => obs(twelveLong.slice(0, 10).map((p) => cut(p, 160)), twelveLong, cappedLong),
      () => obs(twelveLong, twelveLong, cappedLong),
      () => obs(twelveLong.slice(0, 10), twelveLong, cappedLong),
      () => obs(cappedLong, twelveLong, twelveLong.slice(0, 10)),
      () => ({ ...obs(cappedLong, twelveLong, cappedLong), allowances: [] }),
      () => ({ ...obs(cappedLong, twelveLong, cappedLong), allowances: [{ why: 'rejected_verdict' }] }) ] },
];

function control(mode) {
  if (mode === 'bad') {
    // What the driver printed on the unchanged tree for the one long problem: all 500 runes.
    const today = obs(one500, one500, one);
    try {
      judge.tells(today, 1, 300);
    } catch (e) {
      console.log('rejected the uncut problem');
      process.exitCode = 1;
      return;
    }
    throw new Error('the uncut problem was accepted');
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
      const bin = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'invalid-caps-bin-')), 'driver');
      temps.push(path.dirname(bin));
      const r = spawnSync('go', ['build', '-buildvcs=false', '-o', bin, './features/steps/review-invalid-event-caps-problems__driver'], { cwd: checkout, encoding: 'utf8', timeout: 110000, env: isolated({}) });
      driver = { bin, status: r.status, output: `${r.stdout || ''}${r.stderr || ''}${r.error || ''}` };
    }
    assert.equal(driver.status, 0, `go build of the review driver exited ${driver.status}:\n${driver.output}`);
    this.bin = driver.bin;
  });

  // The executor returns four approve verdicts in a row, each refused because its n requirements
  // are not met; the problem of requirement R<i> is exactly size runes long (the requirement
  // statement is padded with é). A valid approve verdict follows them and must stay unread.
  Given(prefix + 'the fake executor returns four refused approve verdicts in a row, each with {int} unmet requirements named R1, R2 and so on, whose problems are each {int} runes long, and then a valid approve verdict', function (n, size) {
    const pad = size - runes(OPEN) - runes(REASON);
    const reqs = Array.from({ length: n }, (_, i) => ({ requirement: `R${i + 1}` + 'é'.repeat(pad - String(i + 1).length - 1), evidence: 'none', ref: '', met: false }));
    const refused = { verdict: 'approve', findings: [], requirements: reqs };
    this.rounds = [refused, refused, refused, refused, { verdict: 'approve', findings: [] }];
  });

  When(prefix + 'an external review with a round cap of {int} runs', { timeout: 100000 }, function (cap) {
    assert.ok(this.bin && this.rounds, 'build the driver and script the executor first');
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'invalid-caps-home-'));
    temps.push(home);
    const r = spawnSync(this.bin, [], { cwd: home, input: JSON.stringify({ rounds: this.rounds, max_rounds: cap }), encoding: 'utf8', timeout: 90000, env: isolated({ HOME: home }) });
    assert.equal(r.status, 0, `the review driver exited ${r.status}${r.signal ? ` (signal ${r.signal})` : ''}:\n${r.stdout}${r.stderr}${r.error || ''}`);
    this.observed = JSON.parse(r.stdout);
  });

  const observed = (world) => {
    assert.ok(world.observed, 'no review ran: use "an external review with a round cap of N runs" first');
    return world.observed;
  };

  Then(prefix + 'the review ended as candidate\\/review_invalid after {int} rounds of input', function (n) { judge.ended(observed(this), n); });
  Then(prefix + 'the final invalid review event records {int} problems of {int} runes each', function (n, size) { judge.tells(observed(this), n, size); });
  Then(prefix + 'the first problem of the final invalid review event is {string} followed by {int} times {string}', function (head, count, filler) { judge.first(observed(this), head, count, filler); });
  Then(prefix + 'the problems of the final invalid review event are those of the requirements {string} in order', function (list) {
    judge.names(observed(this), list.split(',').map((r) => `${OPEN}${r}é`));
  });
  Then(prefix + 'the final invalid review event does not mention {string}', function (text) { judge.lacks(observed(this), text); });
  Then(prefix + 'the problems of the final invalid review event equal, entry for entry, the {int} problems of the last review_allowance event with why {string}', function (n, why) {
    assert.equal(why, 'rejected_verdict', 'only the rejected_verdict event records problems');
    judge.sameAsAllowance(observed(this), n);
  });
  Then(prefix + 'the hand-off of the stopped review keeps {int} problems of {int} runes each', function (n, size) { judge.handoff(observed(this), n, size); });

  After(function () {
    for (const t of temps.splice(0)) if (t !== (driver && path.dirname(driver.bin))) fs.rmSync(t, { recursive: true, force: true });
  });
}
