'use strict';
// Steps of Intent external-review-correction-caps-told-problems. A Go driver
// (external-review-correction-caps-told-problems__driver/main.go) runs one scripted external
// review (review.NewExternal over a fake executor) of a saved Git candidate and prints one JSON
// observation; the Then steps judge it with the `judge` functions below. Run directly, this file
// is the observer control: "$KOGEN_NODE" <this file> --control good|bad.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const prefix = 'external-review-correction-caps-told-problems: ';
const OPENING = 'Not a valid verdict: ';
const EXAMPLE_AT = '. A valid example: ';
const runes = (s) => Array.from(s).length;

// The problems the feedback of a round tells: the text between the opening and the example.
function told(o, round) {
  const f = (o.feedbacks || [])[round - 1];
  assert.equal(typeof f, 'string', `the executor received no round ${round}; feedbacks: ${JSON.stringify(o.feedbacks)}`);
  assert.ok(f.startsWith(OPENING), `the feedback of round ${round} does not start with ${JSON.stringify(OPENING)}: ${JSON.stringify(f.slice(0, 200))}`);
  const at = f.lastIndexOf(EXAMPLE_AT);
  assert.ok(at >= OPENING.length, `the feedback of round ${round} has no valid example after its problems: ${JSON.stringify(f.slice(-200))}`);
  return f.slice(OPENING.length, at).split('; ');
}

const judge = {
  rounds(o, n) {
    assert.equal(o.executor_rounds, n, `the executor received ${o.executor_rounds} rounds of input, want ${n}`);
  },
  tells(o, round, n, size) {
    const list = told(o, round);
    assert.equal(list.length, n, `the feedback of round ${round} tells ${list.length} problems, want ${n}`);
    list.forEach((p, i) => assert.equal(runes(p), size, `problem ${i + 1} told in round ${round} has ${runes(p)} runes, want ${size}: ${JSON.stringify(p.slice(0, 80))}...`));
  },
  first(o, round, head, count, filler) {
    const want = head + filler.repeat(count);
    const got = told(o, round)[0];
    assert.equal(got, want, `the first problem told in round ${round} is ${runes(got)} runes, want exactly ${runes(want)}: ${JSON.stringify(got.slice(0, 60))}...${JSON.stringify(got.slice(-40))}`);
  },
  names(o, round, heads) {
    const list = told(o, round);
    assert.equal(list.length, heads.length, `the feedback of round ${round} tells ${list.length} problems, want ${heads.length}`);
    heads.forEach((h, i) => assert.ok(list[i].startsWith(h), `problem ${i + 1} told in round ${round} does not start with ${JSON.stringify(h)}: ${JSON.stringify(list[i].slice(0, 40))}`));
  },
  lacks(o, round, text) {
    const f = (o.feedbacks || [])[round - 1];
    assert.equal(typeof f, 'string', `the executor received no round ${round}`);
    assert.ok(!f.includes(text), `the feedback of round ${round} mentions ${JSON.stringify(text)}`);
  },
  closing(o, round, text) {
    const f = (o.feedbacks || [])[round - 1];
    assert.equal(typeof f, 'string', `the executor received no round ${round}`);
    assert.ok(f.endsWith(text), `the feedback of round ${round} does not end with ${JSON.stringify(text)}: ${JSON.stringify(f.slice(-200))}`);
  },
  recorded(o, round, n) {
    const events = (o.allowances || []).filter((a) => a.why === 'rejected_verdict');
    assert.equal(events.length, 1, `${events.length} review_allowance events with why rejected_verdict, want 1: ${JSON.stringify(o.allowances)}`);
    const rec = events[0].problems;
    assert.ok(Array.isArray(rec), `the event records no problems list: ${JSON.stringify(events[0])}`);
    assert.equal(rec.length, n, `the event records ${rec.length} problems, want ${n}`);
    assert.deepEqual(told(o, round), rec, `the problems told in round ${round} differ from the recorded ones`);
  },
};

// ---- Observer control: observations of the driver, and mutations that must be rejected.

const CLOSING = '. A valid example: {"verdict":"approve","findings":[]}. Submit a corrected structured verdict.';
const REASON = '" is not met: repair it, or submit changes with a blocking finding that quotes it';
const prob = (i, size) => `requirement "R${i}${'é'.repeat(size - String(i).length - 1)}${REASON}`;
const cut = (s, n) => Array.from(s).slice(0, n).join('');
const fb = (list) => OPENING + list.join('; ') + CLOSING;
const probs = (n, size) => Array.from({ length: n }, (_, i) => prob(i + 1, size));
const obs = (list, rec) => ({ executor_rounds: 2, feedbacks: ['', fb(list)], allowances: [{ why: 'rejected_verdict', rejected_verdicts: 1, problems: rec }] });
const heads = (n) => Array.from({ length: n }, (_, i) => `requirement "R${i + 1}é`);

const one = probs(1, 500).map((p) => cut(p, 300));
const twelveShort = probs(12, 100);
const twelveLong = probs(12, 400);
const cappedLong = twelveLong.slice(0, 10).map((p) => cut(p, 300));

const cases = [
  { name: 'one long problem', o: obs(one, one),
    checks: [['rounds', 2], ['tells', 2, 1, 300], ['first', 2, 'requirement "R1', 285, 'é'], ['closing', 2, CLOSING]],
    mutations: [
      () => obs(probs(1, 500), one),
      () => obs([cut(probs(1, 500)[0], 299)], one),
      () => obs([cut(probs(1, 500)[0], 301)], one),
      () => obs([cut(probs(1, 500)[0], 296) + ' ...'], one),
      () => ({ ...obs(one, one), feedbacks: ['', OPENING + one[0] + '. Submit a corrected structured verdict.'] }),
      () => ({ ...obs(one, one), feedbacks: [''] }) ] },
  { name: 'twelve problems', o: obs(twelveShort.slice(0, 10), twelveShort.slice(0, 10)),
    checks: [['rounds', 2], ['names', 2, heads(10)], ['lacks', 2, 'requirement "R11é'], ['lacks', 2, 'requirement "R12é'], ['closing', 2, CLOSING]],
    mutations: [
      () => obs(twelveShort, twelveShort.slice(0, 10)),
      () => obs(twelveShort.slice(0, 11), twelveShort.slice(0, 10)),
      () => obs(twelveShort.slice(1, 11), twelveShort.slice(0, 10)),
      () => obs(twelveShort.slice(0, 10).reverse(), twelveShort.slice(0, 10)),
      () => obs(twelveShort.slice(0, 9), twelveShort.slice(0, 10)) ] },
  { name: 'told matches recorded', o: obs(cappedLong, cappedLong),
    checks: [['rounds', 2], ['recorded', 2, 10]],
    mutations: [
      () => obs(cappedLong.slice(0, 9), cappedLong),
      () => obs(twelveLong.slice(0, 10).map((p) => cut(p, 160)), cappedLong),
      () => obs(twelveLong, cappedLong),
      () => obs(cappedLong, twelveLong.slice(0, 10)),
      () => obs(cappedLong, twelveLong.map((p) => cut(p, 300))),
      () => ({ ...obs(cappedLong, cappedLong), allowances: [] }),
      () => ({ ...obs(cappedLong, cappedLong), allowances: [{ why: 'rejected_verdict' }] }) ] },
];

function control(mode) {
  if (mode === 'bad') {
    // What the driver printed on the unchanged tree for the one long problem: all 500 runes.
    const today = obs(probs(1, 500), one);
    try {
      judge.tells(today, 2, 1, 300);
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
      const bin = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'caps-told-bin-')), 'driver');
      temps.push(path.dirname(bin));
      const r = spawnSync('go', ['build', '-buildvcs=false', '-o', bin, './features/steps/external-review-correction-caps-told-problems__driver'], { cwd: checkout, encoding: 'utf8', timeout: 110000, env: isolated({}) });
      driver = { bin, status: r.status, output: `${r.stdout || ''}${r.stderr || ''}${r.error || ''}` };
    }
    assert.equal(driver.status, 0, `go build of the review driver exited ${driver.status}:\n${driver.output}`);
    this.bin = driver.bin;
  });

  // The first executor round returns an approve verdict with n requirements that are not met,
  // each named R<i> followed by é up to size runes, so the refusal has n problems each longer
  // than size runes; the second round returns a valid approve verdict.
  Given(prefix + 'the fake executor first returns an approve verdict with {int} unmet requirements named R1, R2 and so on, each {int} runes long, and then a valid approve verdict', function (n, size) {
    const reqs = Array.from({ length: n }, (_, i) => ({ requirement: `R${i + 1}` + 'é'.repeat(size - String(i + 1).length - 1), evidence: 'none', ref: '', met: false }));
    this.rounds = [{ verdict: 'approve', findings: [], requirements: reqs }, { verdict: 'approve', findings: [] }];
  });

  When(prefix + 'an external review with a round cap of {int} runs', { timeout: 100000 }, function (cap) {
    assert.ok(this.bin && this.rounds, 'build the driver and script the executor first');
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'caps-told-home-'));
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
  Then(prefix + 'the feedback of round {int} tells {int} problems of {int} runes each', function (round, n, size) { judge.tells(observed(this), round, n, size); });
  Then(prefix + 'the first problem told in round {int} is {string} followed by {int} times {string}', function (round, head, count, filler) { judge.first(observed(this), round, head, count, filler); });
  Then(prefix + 'the feedback of round {int} ends with:', function (round, doc) { judge.closing(observed(this), round, doc.trim()); });
  Then(prefix + 'the problems told in round {int} are those of the requirements {string} in order', function (round, list) {
    judge.names(observed(this), round, list.split(',').map((r) => `requirement "${r}é`));
  });
  Then(prefix + 'the feedback of round {int} does not mention {string}', function (round, text) { judge.lacks(observed(this), round, text); });
  Then(prefix + 'the review_allowance event with why {string} records {int} problems that equal, line for line, the problems told in round {int}', function (why, n, round) {
    assert.equal(why, 'rejected_verdict', 'only the rejected_verdict event records problems');
    judge.recorded(observed(this), round, n);
  });

  After(function () {
    for (const t of temps.splice(0)) if (t !== (driver && path.dirname(driver.bin))) fs.rmSync(t, { recursive: true, force: true });
  });
}
