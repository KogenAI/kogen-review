'use strict';
// Steps of Intent review-requirement-ref-must-not-be-blank. A Go driver
// (review-requirement-ref-must-not-be-blank__driver/main.go) runs one scripted external review
// (review.NewExternal over a fake executor) of a saved Git candidate and prints one JSON
// observation; the Then steps judge it with the `judge` functions below. Run directly, this file
// is the observer control: "$KOGEN_NODE" <this file> --control good|bad.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const prefix = 'review-requirement-ref-must-not-be-blank: ';
const OPENING = 'Not a valid verdict: ';
const EXAMPLE_AT = '. A valid example: ';
const REFUSED = 'kogen: review 1: verdict not accepted';
const MUST = 'a ref is required unless evidence is none';
const NOT_STRING = 'ref must be a string';

// The problem text the feedback of a round tells: the text between the opening and the example.
function told(o, round) {
  const f = (o.feedbacks || [])[round - 1];
  assert.equal(typeof f, 'string', `the executor received no round ${round}; feedbacks: ${JSON.stringify(o.feedbacks)}`);
  assert.ok(f.startsWith(OPENING), `the feedback of round ${round} does not start with ${JSON.stringify(OPENING)}: ${JSON.stringify(f.slice(0, 200))}`);
  const at = f.lastIndexOf(EXAMPLE_AT);
  assert.ok(at >= OPENING.length, `the feedback of round ${round} has no valid example after its problems: ${JSON.stringify(f.slice(-200))}`);
  return f.slice(OPENING.length, at);
}

// A problem names the requirements row by its 1-based position, and only that row, and says a ref
// is required unless evidence is none (not the not-a-string wording).
function rowProblem(text, row, where) {
  const named = [...text.matchAll(/requirements row (\d+)/g)].map((m) => Number(m[1]));
  assert.ok(named.includes(row), `${where} does not name requirements row ${row}: ${JSON.stringify(text)}`);
  assert.deepEqual([...new Set(named)], [row], `${where} names rows ${JSON.stringify(named)}, want only ${row}: ${JSON.stringify(text)}`);
  assert.ok(text.includes(MUST), `${where} does not say ${JSON.stringify(MUST)}: ${JSON.stringify(text)}`);
  assert.ok(!text.includes(NOT_STRING), `${where} gives the not-a-string problem: ${JSON.stringify(text)}`);
}

const judge = {
  rounds(o, n) {
    assert.equal(o.executor_rounds, n, `the executor received ${o.executor_rounds} rounds of input, want ${n}; feedbacks: ${JSON.stringify(o.feedbacks)}`);
  },
  refusedLine(o, start, row) {
    const lines = (o.progress || []).filter((l) => l.startsWith(REFUSED));
    assert.equal(lines.length, 1, `${lines.length} not-accepted progress lines, want 1; progress: ${JSON.stringify(o.progress)}`);
    assert.ok(lines[0].startsWith(start), `the not-accepted line does not start with ${JSON.stringify(start)}: ${JSON.stringify(lines[0])}`);
    rowProblem(lines[0].slice(start.length), row, 'the not-accepted progress line');
  },
  toldRow(o, round, row) {
    rowProblem(told(o, round), row, `the problem told in round ${round}`);
  },
  // Only the first bad row is told: neither the progress line nor the feedback names another row or
  // the met problem of a later row, and the valid text of another row is not repeated.
  onlyFirst(o, text) {
    const shown = (o.progress || []).filter((l) => l.startsWith(REFUSED)).concat((o.feedbacks || []).slice(1));
    assert.ok(shown.length > 0, `no refusal was shown or told: ${JSON.stringify({ progress: o.progress, feedbacks: o.feedbacks })}`);
    for (const s of shown) {
      assert.ok(!/requirements row (?!1\b)\d+/.test(s), `the refusal names a row other than row 1: ${JSON.stringify(s)}`);
      assert.ok(!s.includes('met must be a boolean'), `the refusal tells the met problem of a later row: ${JSON.stringify(s)}`);
      if (text) assert.ok(!s.includes(text), `the refusal repeats the valid text ${JSON.stringify(text)}: ${JSON.stringify(s)}`);
    }
  },
  // A refusal never names the first row when the bad row is a later one.
  notRow(o, row, text) {
    const shown = (o.progress || []).filter((l) => l.startsWith(REFUSED)).concat((o.feedbacks || []).slice(1));
    assert.ok(shown.length > 0, `no refusal was shown or told: ${JSON.stringify({ progress: o.progress, feedbacks: o.feedbacks })}`);
    for (const s of shown) {
      assert.ok(!s.includes(`requirements row ${row}`), `the refusal names requirements row ${row}: ${JSON.stringify(s)}`);
      assert.ok(!s.includes(text), `the refusal repeats the valid text ${JSON.stringify(text)}: ${JSON.stringify(s)}`);
    }
  },
  rejected(o, n) {
    const rejected = (o.allowances || []).filter((a) => a.why === 'rejected_verdict');
    assert.equal(rejected.length, n, `${rejected.length} verdicts were rejected, want ${n}: ${JSON.stringify(o.allowances)}`);
    assert.notEqual(o.stop, 'candidate/review_invalid', `the review stopped as ${o.stop} for an invalid verdict`);
    assert.equal(o.invalid, null, `the review has an Invalid record: ${JSON.stringify(o.invalid)}`);
  },
  recorded(o, verdict) {
    assert.equal(o.recorded_verdict, verdict, `the recorded verdict is ${JSON.stringify(o.recorded_verdict)}, want ${verdict}`);
  },
  rows(o, want) {
    assert.deepEqual(o.rows, want, `the recorded requirements rows are ${JSON.stringify(o.rows)}, want ${JSON.stringify(want)}`);
  },
};

// ---- Observer control: observations of the driver, and mutations of them that must be rejected.

const fb = (problem) => `${OPENING}${problem}${EXAMPLE_AT}{"verdict":"approve","findings":[]}. Submit a corrected structured verdict.`;
const one = (problem) => `${REFUSED}: ${problem}`;
const SHAPE = 'requirements must be a JSON array of objects with requirement (a non-empty string), evidence (test, acceptance, probe or none), ref (a string, non-empty unless evidence is none) and met (a boolean)';
const prob = (n) => `requirements row ${n}: ${MUST}; ${SHAPE}`;
const R = (requirement, evidence, ref) => ({ requirement, evidence, ref, met: true });
const base = (n, rows) => ({ executor_rounds: 2, feedbacks: ['', fb(prob(n))], progress: ['kogen: reviewing (review 1)', one(prob(n))], allowances: [{ why: 'rejected_verdict', rejected_verdicts: 1 }], stop: 'candidate/review_blocked', invalid: null, recorded_verdict: 'approve', rows });
const first = base(1, [R('Totals are rounded', 'test', '  t  ')]);
const second = base(2, [R('Totals are rounded', 'test', 't'), R('Tax is shown', 'test', 't')]);

const cases = [
  { name: 'refused line of row 1', o: first, checks: [['rounds', 2], ['refusedLine', one(''), 1], ['toldRow', 2, 1]], mutations: [
    (o) => ({ ...o, executor_rounds: 1, feedbacks: [''], progress: [] }),
    (o) => ({ ...o, progress: [] }),
    (o) => ({ ...o, progress: [one(prob(2))] }),
    (o) => ({ ...o, progress: [one(SHAPE)] }),
    (o) => ({ ...o, progress: [one(`requirements row 1: ref must be a string, and a ref is required unless evidence is none; ${SHAPE}`)] }),
    (o) => ({ ...o, progress: [one(`requirements row 1: requirement must be a non-empty string; ${SHAPE}`)] }),
    (o) => ({ ...o, progress: [one(prob(1)), one(prob(1))] }),
    (o) => ({ ...o, feedbacks: ['', fb(SHAPE)] }),
    (o) => ({ ...o, feedbacks: ['', fb(prob(3))] }),
    (o) => ({ ...o, feedbacks: [''] }) ] },
  { name: 'refused line of row 2', o: second, checks: [['refusedLine', one(''), 2], ['toldRow', 2, 2], ['notRow', 1, 'Totals are rounded']], mutations: [
    (o) => ({ ...o, progress: [one(prob(1))] }),
    (o) => ({ ...o, feedbacks: ['', fb(prob(1))] }),
    (o) => ({ ...o, progress: [one(`${prob(2)}; ${prob(1)}`)] }),
    (o) => ({ ...o, progress: [one(SHAPE)] }),
    (o) => ({ ...o, feedbacks: ['', fb(SHAPE)] }),
    (o) => ({ ...o, progress: [one(`${prob(2)} (Totals are rounded)`)] }),
    (o) => ({ ...o, feedbacks: ['', fb(`${prob(2)} Totals are rounded`)] }),
    (o) => ({ ...o, progress: [] }) ] },
  { name: 'only the first bad row is told', o: base(1, [R('Totals are rounded', 'test', 't'), R('Tax is shown', 'test', 't')]), checks: [['refusedLine', one(''), 1], ['toldRow', 2, 1], ['onlyFirst', 'Tax is shown']], mutations: [
    (o) => ({ ...o, progress: [one(`${prob(1)}; ${prob(2)}`)] }),
    (o) => ({ ...o, feedbacks: ['', fb(`${prob(1)}; requirements row 2: met must be a boolean`)] }),
    (o) => ({ ...o, progress: [one(`${prob(1)}; met must be a boolean`)] }),
    (o) => ({ ...o, progress: [one(prob(2))] }),
    (o) => ({ ...o, progress: [one(`${prob(1)} (Tax is shown)`)] }),
    (o) => ({ ...o, progress: [] }) ] },
  { name: 'one rejected verdict and no invalid end', o: first, checks: [['rejected', 1]], mutations: [
    (o) => ({ ...o, allowances: [] }),
    (o) => ({ ...o, allowances: [...o.allowances, ...o.allowances] }),
    (o) => ({ ...o, stop: 'candidate/review_invalid', invalid: { reason: 'rejected_verdict_exhausted' } }),
    (o) => ({ ...o, invalid: { reason: 'rejected_verdict_exhausted' } }) ] },
  { name: 'recorded verdict and exact rows', o: first, checks: [['recorded', 'approve'], ['rows', [R('Totals are rounded', 'test', '  t  ')]]], mutations: [
    (o) => ({ ...o, recorded_verdict: 'changes' }),
    (o) => ({ ...o, recorded_verdict: null }),
    (o) => ({ ...o, rows: [R('Totals are rounded', 'test', 't')] }),
    (o) => ({ ...o, rows: [R('Totals are rounded', 'test', '   ')] }),
    (o) => ({ ...o, rows: [R('Totals are rounded', 'probe', '  t  ')] }),
    (o) => ({ ...o, rows: [{ ...R('Totals are rounded', 'test', '  t  '), met: false }] }),
    (o) => ({ ...o, rows: [] }),
    (o) => ({ ...o, rows: [R('Totals are rounded', 'test', '  t  '), R('Totals are rounded', 'test', '  t  ')] }) ] },
];

function control(mode) {
  if (mode === 'bad') {
    // What the driver prints on the unchanged tree for an approve verdict whose only row has a ref of three spaces: it is accepted at once.
    const today = { ...first, executor_rounds: 1, feedbacks: [''], progress: ['kogen: reviewing (review 1)'], allowances: [], rows: [R('Totals are rounded', 'test', '   ')] };
    try {
      judge.refusedLine(today, one(''), 1);
    } catch (e) {
      console.log('rejected the accepted blank ref');
      process.exitCode = 1;
      return;
    }
    throw new Error('the accepted blank ref was accepted');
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
      const bin = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'blank-ref-bin-')), 'driver');
      temps.push(path.dirname(bin));
      const r = spawnSync('go', ['build', '-buildvcs=false', '-o', bin, './features/steps/review-requirement-ref-must-not-be-blank__driver'], { cwd: checkout, encoding: 'utf8', timeout: 110000, env: isolated({}) });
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
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'blank-ref-home-'));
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
  Then(prefix + 'the progress shows one not-accepted line starting with {string} that names requirements row {int} and says a ref is required', function (start, row) { judge.refusedLine(observed(this), start, row); });
  Then(prefix + 'the problem told in round {int} names requirements row {int} and says a ref is required', function (round, row) { judge.toldRow(observed(this), round, row); });
  Then(prefix + 'neither the progress line nor the feedback names requirements row {int} or repeats the text {string}', function (row, text) { judge.notRow(observed(this), row, text); });
  Then(prefix + 'neither the progress line nor the feedback names another row, the met problem or the text {string}', function (text) { judge.onlyFirst(observed(this), text); });
  Then(prefix + 'the review recorded {int} rejected verdict and did not end as invalid', function (n) { judge.rejected(observed(this), n); });
  Then(prefix + 'the recorded verdict is {string}', function (verdict) { judge.recorded(observed(this), verdict); });
  Then(prefix + 'the recorded requirements rows are exactly:', function (doc) { judge.rows(observed(this), JSON.parse(doc)); });

  After(function () {
    for (const t of temps.splice(0)) if (t !== (driver && path.dirname(driver.bin))) fs.rmSync(t, { recursive: true, force: true });
  });
}
