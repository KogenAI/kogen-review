'use strict';
// Steps of Intent review-requirements-shape-names-bad-row. A Go driver
// (review-requirements-shape-names-bad-row__driver/main.go) runs one scripted external review
// (review.NewExternal over a fake executor) of a saved Git candidate whose first round submits an
// approve verdict with malformed requirements, and prints one JSON observation: the feedback the
// executor received in each round. The Then steps judge the problem text of round 2 with the
// `judge` functions below. Run directly, this file is the observer control:
// "$KOGEN_NODE" <this file> --control good|bad.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const prefix = 'review-requirements-shape-names-bad-row: ';
const OPENING = 'Not a valid verdict: ';
const EXAMPLE_AT = '. A valid example: ';

// The problem text the feedback of a round tells: the text between the opening and the example.
function told(o, round) {
  const f = (o.feedbacks || [])[round - 1];
  assert.equal(typeof f, 'string', `the executor received no round ${round}; feedbacks: ${JSON.stringify(o.feedbacks)}`);
  assert.ok(f.startsWith(OPENING), `the feedback of round ${round} does not start with ${JSON.stringify(OPENING)}: ${JSON.stringify(f.slice(0, 200))}`);
  const at = f.lastIndexOf(EXAMPLE_AT);
  assert.ok(at >= OPENING.length, `the feedback of round ${round} has no valid example after its problems: ${JSON.stringify(f.slice(-200))}`);
  return f.slice(OPENING.length, at);
}

const rowsNamed = (text) => [...text.matchAll(/\brow (\d+)\b/g)].map((m) => m[1]);

const judge = {
  rounds(o, n) {
    assert.equal(o.executor_rounds, n, `the executor received ${o.executor_rounds} rounds of input, want ${n}; feedbacks: ${JSON.stringify(o.feedbacks)}`);
  },
  onlyRow(o, round, n) {
    const text = told(o, round);
    const rows = rowsNamed(text);
    assert.ok(rows.length > 0, `the problem told in round ${round} names no row: ${JSON.stringify(text)}`);
    assert.ok(rows.every((r) => r === String(n)), `the problem told in round ${round} names rows ${JSON.stringify(rows)}, want only row ${n}: ${JSON.stringify(text)}`);
  },
  noRow(o, round) {
    const text = told(o, round);
    assert.ok(!text.includes('row'), `the problem told in round ${round} names a row: ${JSON.stringify(text)}`);
  },
  mentions(o, round, word) {
    const text = told(o, round);
    assert.ok(text.includes(word), `the problem told in round ${round} does not mention ${JSON.stringify(word)}: ${JSON.stringify(text)}`);
  },
  lacks(o, round, word) {
    const text = told(o, round);
    assert.ok(!text.includes(word), `the problem told in round ${round} mentions ${JSON.stringify(word)}: ${JSON.stringify(text)}`);
  },
  refRequired(o, round) {
    const text = told(o, round);
    assert.ok(/ref[^;]*required[^;]*unless evidence is none/i.test(text), `the problem told in round ${round} does not say a ref is required unless evidence is none: ${JSON.stringify(text)}`);
  },
  metBoolean(o, round) {
    const text = told(o, round);
    assert.ok(/met must be a boolean/i.test(text), `the problem told in round ${round} does not say met must be a boolean: ${JSON.stringify(text)}`);
  },
  exactly(o, round, want) {
    const text = told(o, round);
    assert.equal(text, want, `the problem told in round ${round} is not exactly the generic shape problem`);
  },
};

// ---- Observer control: observations of the driver, and mutations that must be rejected.

const SHAPE = 'requirements must be a JSON array of objects with requirement (a non-empty string), evidence (test, acceptance, probe or none), ref (a string, non-empty unless evidence is none) and met (a boolean)';
const CLOSING = '. A valid example: {"verdict":"approve","findings":[]}. Submit a corrected structured verdict.';
const obs = (problem) => ({ executor_rounds: 2, feedbacks: ['', OPENING + problem + CLOSING] });
const named = (n, why) => `requirements row ${n}: ${why}; ${SHAPE}`;
const EVIDENCE = 'evidence must be test, acceptance, probe or none';
const REF = 'ref must be a string, and a ref is required unless evidence is none';
const MET = 'met must be a boolean';
const REQUIREMENT = 'requirement must be a non-empty string';

const cases = [
  { name: 'evidence of row 3', o: obs(named(3, EVIDENCE)),
    checks: [['rounds', 2], ['onlyRow', 2, 3], ['mentions', 2, 'evidence']],
    mutations: [
      () => obs(SHAPE),
      () => obs(named(1, EVIDENCE)),
      () => obs(named(2, EVIDENCE)),
      () => obs(named(3, EVIDENCE).replace('; ', '; row 1: ' + EVIDENCE + '; ')),
      () => obs(named(3, EVIDENCE) + '; ' + named(4, EVIDENCE)),
      () => obs(`requirements row 3: ${REQUIREMENT}`),
      () => ({ executor_rounds: 1, feedbacks: [''] }) ] },
  { name: 'ref of row 2', o: obs(named(2, REF)),
    checks: [['rounds', 2], ['onlyRow', 2, 2], ['mentions', 2, 'ref'], ['refRequired', 2]],
    mutations: [
      () => obs(SHAPE),
      () => obs(named(1, REF)),
      () => obs(named(2, 'ref must be a string')),
      () => obs(named(2, EVIDENCE)),
      () => obs(named(2, REF) + '; ' + named(3, REF)) ] },
  { name: 'met of row 1 before requirement of row 2', o: obs(named(1, MET)),
    checks: [['rounds', 2], ['onlyRow', 2, 1], ['mentions', 2, 'met'], ['metBoolean', 2], ['lacks', 2, 'row 2']],
    mutations: [
      () => obs(SHAPE),
      () => obs(named(2, REQUIREMENT)),
      () => obs(named(1, MET) + '; ' + named(2, REQUIREMENT)),
      () => obs(named(1, 'met must be true or false')),
      () => obs(named(1, MET).replace('row 1', 'row 2')) ] },
  { name: 'generic shape for a non-array', o: obs(SHAPE),
    checks: [['rounds', 2], ['exactly', 2, SHAPE], ['noRow', 2]],
    mutations: [
      () => obs(named(1, REQUIREMENT)),
      () => obs(named(1, 'a row must be a JSON object')),
      () => obs(SHAPE + '; ' + SHAPE),
      () => obs(SHAPE.replace('requirements must', 'requirement must')),
      () => obs(''),
      () => ({ executor_rounds: 1, feedbacks: [''] }) ] },
];

function control(mode) {
  if (mode === 'bad') {
    // What the driver prints on the unchanged tree for the evidence-of-row-3 submission: the generic problem only.
    const today = obs(SHAPE);
    try {
      judge.onlyRow(today, 2, 3);
    } catch (e) {
      console.log('rejected the generic problem');
      process.exitCode = 1;
      return;
    }
    throw new Error('the generic problem was accepted');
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
      const bin = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'shape-row-bin-')), 'driver');
      temps.push(path.dirname(bin));
      const r = spawnSync('go', ['build', '-buildvcs=false', '-o', bin, './features/steps/review-requirements-shape-names-bad-row__driver'], { cwd: checkout, encoding: 'utf8', timeout: 110000, env: isolated({}) });
      driver = { bin, status: r.status, output: `${r.stdout || ''}${r.stderr || ''}${r.error || ''}` };
    }
    assert.equal(driver.status, 0, `go build of the review driver exited ${driver.status}:\n${driver.output}`);
    this.bin = driver.bin;
  });

  // The first executor round returns an approve verdict with no findings whose requirements value
  // is the JSON of the docstring, as written; the second round returns a valid approve verdict.
  Given(prefix + 'the fake executor first returns an approve verdict whose requirements are the JSON below, and then a valid approve verdict:', function (doc) {
    this.rounds = [{ verdict: 'approve', findings: [], requirements: JSON.parse(doc) }, { verdict: 'approve', findings: [] }];
  });

  When(prefix + 'an external review with a round cap of {int} runs', { timeout: 100000 }, function (cap) {
    assert.ok(this.bin && this.rounds, 'build the driver and script the executor first');
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'shape-row-home-'));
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
  Then(prefix + 'the problem told in round {int} names row {int} and no other row', function (round, n) { judge.onlyRow(observed(this), round, n); });
  Then(prefix + 'the problem told in round {int} names no row', function (round) { judge.noRow(observed(this), round); });
  Then(prefix + 'the problem told in round {int} mentions {string}', function (round, word) { judge.mentions(observed(this), round, word); });
  Then(prefix + 'the problem told in round {int} does not mention {string}', function (round, word) { judge.lacks(observed(this), round, word); });
  Then(prefix + 'the problem told in round {int} says a ref is required unless evidence is none', function (round) { judge.refRequired(observed(this), round); });
  Then(prefix + 'the problem told in round {int} says met must be a boolean', function (round) { judge.metBoolean(observed(this), round); });
  Then(prefix + 'the problem told in round {int} is exactly:', function (round, doc) { judge.exactly(observed(this), round, doc.trim()); });

  After(function () {
    for (const t of temps.splice(0)) if (t !== (driver && path.dirname(driver.bin))) fs.rmSync(t, { recursive: true, force: true });
  });
}
