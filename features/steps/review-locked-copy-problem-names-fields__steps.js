'use strict';
// Steps of Intent review-locked-copy-problem-names-fields. A Go driver
// (review-locked-copy-problem-names-fields__driver/main.go) runs one scripted external review
// (review.NewExternal over a fake executor) of a saved Git candidate whose Intent locks one copy
// obligation and whose first round submits an approve verdict citing a passed acceptance scenario
// with a given rendered observation. It prints one JSON observation: the feedback the executor
// received in each round. The Then steps judge the problem told in round 2 with the `judge`
// functions below. Run directly, this file is the observer control:
// "$KOGEN_NODE" <this file> --control good|bad.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const prefix = 'review-locked-copy-problem-names-fields: ';
const OPENING = 'Not a valid verdict: ';
const EXAMPLE_AT = '. A valid example: ';
const OBSERVE = 'observe the candidate at that surface and record what the cited evidence shows, not the approved expectations';
const MISSING = /\b(missing|absent)\b/i;
const NOT_STRING = /\bnot (a|of) (a )?string\b|\bnot string\b/i;
const STATES = { 'missing': MISSING, 'not a string': NOT_STRING };

// The problem text the feedback of a round tells: the text between the opening and the example.
function told(o, round) {
  const f = (o.feedbacks || [])[round - 1];
  assert.equal(typeof f, 'string', `the executor received no round ${round}; feedbacks: ${JSON.stringify(o.feedbacks)}`);
  assert.ok(f.startsWith(OPENING), `the feedback of round ${round} does not start with ${JSON.stringify(OPENING)}: ${JSON.stringify(f.slice(0, 200))}`);
  const at = f.lastIndexOf(EXAMPLE_AT);
  assert.ok(at >= OPENING.length, `the feedback of round ${round} has no valid example after its problems: ${JSON.stringify(f.slice(-200))}`);
  return f.slice(OPENING.length, at);
}

// The part of the problem that reports the mismatched facts: the problem before the retained
// sentence about observing the candidate (all of it when that sentence was cut off), without the
// existing wording that names the obligation.
function facts(o, round) {
  const text = told(o, round);
  const at = text.indexOf('observe the candidate');
  return (at < 0 ? text : text.slice(0, at)).replace(/locked copy obligation/g, '');
}

const named = (region) => [...region.matchAll(/\b(surface|copy|role|name)\b/gi)].map((m) => m[1].toLowerCase());
const clauseOf = (region, field) => region.split(/[,;]/).find((c) => new RegExp(`\\b${field}\\b`, 'i').test(c)) || '';

const judge = {
  rounds(o, n) {
    assert.equal(o.executor_rounds, n, `the executor received ${o.executor_rounds} rounds of input, want ${n}; feedbacks: ${JSON.stringify(o.feedbacks)}`);
  },
  single(o, round) {
    const text = told(o, round);
    const n = text.split('requirement "R1"').length - 1;
    assert.equal(n, 1, `the feedback of round ${round} tells ${n} problems for requirement R1, want exactly 1: ${JSON.stringify(text)}`);
  },
  names(o, round, list) {
    const region = facts(o, round);
    assert.deepEqual(named(region), list, `the problem told in round ${round} names the facts ${JSON.stringify(named(region))}, want ${JSON.stringify(list)} in that order: ${JSON.stringify(told(o, round))}`);
  },
  says(o, round, field, state) {
    const region = facts(o, round);
    const re = STATES[state];
    assert.ok(re, `unknown state ${state}`);
    assert.ok(re.test(clauseOf(region, field)), `the problem told in round ${round} does not say ${field} ${state}: ${JSON.stringify(told(o, round))}`);
  },
  saysNone(o, round, state) {
    const region = facts(o, round);
    const re = STATES[state];
    assert.ok(re, `unknown state ${state}`);
    assert.ok(!re.test(region), `the problem told in round ${round} says a fact is ${state}: ${JSON.stringify(told(o, round))}`);
  },
  lacksValues(o, round, values) {
    const text = told(o, round);
    for (const v of values) assert.ok(!text.includes(v), `the problem told in round ${round} prints the approved value ${JSON.stringify(v)}: ${JSON.stringify(text)}`);
  },
  // The external correction cuts a problem at 300 runes, so the sentence may be cut short: what
  // is told from the sentence's start must be the sentence or the start of it; when the whole
  // told problem fills the 300 runes, the sentence may have been cut away entirely.
  observes(o, round) {
    const text = told(o, round);
    const at = text.lastIndexOf('observe the candidate');
    if (at < 0) {
      assert.equal(Array.from(text).length, 300, `the problem told in round ${round} does not keep the sentence about observing the candidate: ${JSON.stringify(text)}`);
      return;
    }
    const tail = text.slice(at);
    assert.ok(OBSERVE.startsWith(tail), `the problem told in round ${round} changes the sentence about observing the candidate: ${JSON.stringify(tail)}`);
  },
};

// ---- Observer control: observations of the driver, and mutations that must be rejected.

const CLOSING = '. A valid example: {"verdict":"approve","findings":[]}. Submit a corrected structured verdict.';
const LEADER = 'requirement "R1" is a locked copy obligation of the approved Intent: ';
const INTRO = 'its requirements row records rendered facts that do not match the declaration: ';
const cut = (s, n) => Array.from(s).slice(0, n).join('');
const problem = (clauses, tail = '; ' + OBSERVE) => LEADER + INTRO + clauses.join(', ') + tail;
const obs = (p) => ({ executor_rounds: 2, feedbacks: ['', OPENING + cut(p, 300) + CLOSING] });
const D = ['checkout dialog', 'Pay now', 'button', 'Pay'];
const FOUR = ['surface differs from the declaration', 'copy differs from the declaration', 'role differs from the declaration', 'name differs from the declaration'];

const cases = [
  { name: 'name differs', o: obs(problem(['name differs from the declaration'])),
    checks: [['rounds', 2], ['single', 2], ['names', 2, ['name']], ['saysNone', 2, 'missing'], ['saysNone', 2, 'not a string'], ['lacksValues', 2, D], ['observes', 2]],
    mutations: [
      () => obs(problem(FOUR)),
      () => obs(problem(['surface differs from the declaration'])),
      () => obs(problem(['name is missing'])),
      () => obs(problem(['name is not a string'])),
      () => obs(problem(['name differs from the declaration', 'role differs from the declaration'])),
      () => obs(problem(['name differs from "Pay"'])),
      () => obs(problem(['name differs from the declaration'], '')),
      () => obs(problem(['name differs from the declaration'], '; observe the candidate and record what it shows')),
      () => obs(problem(['name differs from the declaration']) + '; ' + problem(['name differs from the declaration'])),
      () => obs(LEADER + 'its requirements row must record in rendered the surface, visible copy, accessible role and accessible name observed at "checkout dialog" together, exactly as strings; ' + OBSERVE) ] },
  { name: 'another wording', o: obs('requirement "R1": the rendered facts below do not match: name is different; ' + OBSERVE),
    checks: [['rounds', 2], ['single', 2], ['names', 2, ['name']], ['saysNone', 2, 'missing'], ['lacksValues', 2, D], ['observes', 2]],
    mutations: [] },
  { name: 'role missing', o: obs(problem(['role is missing'])),
    checks: [['rounds', 2], ['single', 2], ['names', 2, ['role']], ['says', 2, 'role', 'missing'], ['saysNone', 2, 'not a string'], ['lacksValues', 2, D], ['observes', 2]],
    mutations: [
      () => obs(problem(['surface is missing', 'copy is missing', 'role is missing', 'name is missing'])),
      () => obs(problem(['role differs from the declaration'])),
      () => obs(problem(['role is not a string'])),
      () => obs(problem(['name is missing'])),
      () => obs(problem(['role is missing', 'name is missing'])),
      () => obs(problem(['role is missing from "button"'])) ] },
  { name: 'surface and copy differ', o: obs(problem(['surface differs from the declaration', 'copy differs from the declaration'])),
    checks: [['rounds', 2], ['single', 2], ['names', 2, ['surface', 'copy']], ['saysNone', 2, 'missing'], ['saysNone', 2, 'not a string'], ['lacksValues', 2, D], ['observes', 2]],
    mutations: [
      () => obs(problem(['surface differs from the declaration'])),
      () => obs(problem(['copy differs from the declaration', 'surface differs from the declaration'])),
      () => obs(problem(FOUR)),
      () => obs(problem(['surface differs from "checkout dialog"', 'copy differs from "Pay now"'])),
      () => obs(problem(['copy differs from the declaration'])),
      () => obs(problem(['surface differs from the declaration', 'copy differs from the declaration', 'surface differs from the declaration'])) ] },
  { name: 'copy is a number', o: obs(problem(['copy is not a string'])),
    checks: [['rounds', 2], ['single', 2], ['names', 2, ['copy']], ['says', 2, 'copy', 'not a string'], ['saysNone', 2, 'missing'], ['lacksValues', 2, D], ['observes', 2]],
    mutations: [
      () => obs(problem(['copy differs from the declaration'])),
      () => obs(problem(['copy is missing'])),
      () => obs(problem(['copy is not a string', 'role is not a string'])),
      () => obs(problem(['name is not a string'])),
      () => ({ executor_rounds: 1, feedbacks: [''] }) ] },
];

function control(mode) {
  if (mode === 'bad') {
    // What the driver prints on the unchanged tree for the different-name submission: the generic
    // problem, which names no fact individually.
    const today = obs(LEADER + 'its requirements row must record in rendered the surface, visible copy, accessible role and accessible name observed at "checkout dialog" together, exactly as strings; ' + OBSERVE);
    try {
      judge.names(today, 2, ['name']);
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
      const bin = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'locked-copy-bin-')), 'driver');
      temps.push(path.dirname(bin));
      const r = spawnSync('go', ['build', '-buildvcs=false', '-o', bin, './features/steps/review-locked-copy-problem-names-fields__driver'], { cwd: checkout, encoding: 'utf8', timeout: 110000, env: isolated({}) });
      driver = { bin, status: r.status, output: `${r.stdout || ''}${r.stderr || ''}${r.error || ''}` };
    }
    assert.equal(driver.status, 0, `go build of the review driver exited ${driver.status}:\n${driver.output}`);
    this.bin = driver.bin;
  });

  Given(prefix + 'the approved Intent locks requirement {string} at surface {string} with copy {string}, role {string} and name {string}', function (req, surface, copy, role, name) {
    this.lock = { requirement: req, surface, copy, role, name };
    this.intent = '# Fixture intent\n\n```kogen-locked-copy\n' + JSON.stringify([this.lock]) + '\n```\n';
  });

  Given(prefix + 'acceptance scenario {string} passed on the candidate', function (scenario) {
    this.scenarios = [scenario];
  });

  // The first executor round returns an approve verdict citing the passed acceptance scenario for
  // the locked requirement, whose rendered observation is the JSON of the docstring, as written;
  // the second round returns a valid approve verdict recording the declared facts exactly.
  Given(prefix + 'the fake executor first returns an approve verdict whose row for the locked requirement has the rendered observation below, and then a valid approve verdict:', function (doc) {
    assert.ok(this.lock && this.scenarios, 'lock the requirement and pass a scenario first');
    const row = (rendered) => ({ verdict: 'approve', findings: [], requirements: [{ requirement: this.lock.requirement, evidence: 'acceptance', ref: this.scenarios[0], met: true, rendered }] });
    const { surface, copy, role, name } = this.lock;
    this.rounds = [row(JSON.parse(doc)), row({ surface, copy, role, name })];
  });

  When(prefix + 'an external review with a round cap of {int} runs', { timeout: 100000 }, function (cap) {
    assert.ok(this.bin && this.rounds, 'build the driver and script the executor first');
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'locked-copy-home-'));
    temps.push(home);
    const plan = { intent: this.intent, scenarios: this.scenarios, rounds: this.rounds, max_rounds: cap };
    const r = spawnSync(this.bin, [], { cwd: home, input: JSON.stringify(plan), encoding: 'utf8', timeout: 90000, env: isolated({ HOME: home }) });
    assert.equal(r.status, 0, `the review driver exited ${r.status}${r.signal ? ` (signal ${r.signal})` : ''}:\n${r.stdout}${r.stderr}${r.error || ''}`);
    this.observed = JSON.parse(r.stdout);
  });

  const observed = (world) => {
    assert.ok(world.observed, 'no review ran: use "an external review with a round cap of N runs" first');
    return world.observed;
  };
  const list = (s) => s.split(',').map((x) => x.trim()).filter(Boolean);

  Then(prefix + 'the executor received {int} rounds of input', function (n) { judge.rounds(observed(this), n); });
  Then(prefix + 'the problem told in round {int} is the only problem', function (round) { judge.single(observed(this), round); });
  Then(prefix + 'the facts named by the problem told in round {int} are {string}', function (round, facts) { judge.names(observed(this), round, list(facts)); });
  Then(prefix + 'the problem told in round {int} says {word} is missing', function (round, field) { judge.says(observed(this), round, field, 'missing'); });
  Then(prefix + 'the problem told in round {int} says {word} is not a string', function (round, field) { judge.says(observed(this), round, field, 'not a string'); });
  Then(prefix + 'the problem told in round {int} says no fact is missing', function (round) { judge.saysNone(observed(this), round, 'missing'); });
  Then(prefix + 'the problem told in round {int} says no fact is not a string', function (round) { judge.saysNone(observed(this), round, 'not a string'); });
  Then(prefix + 'the problem told in round {int} prints none of the approved values {string}, {string}, {string} and {string}', function (round, a, b, c, d) { judge.lacksValues(observed(this), round, [a, b, c, d]); });
  Then(prefix + 'the problem told in round {int} keeps the sentence about observing the candidate', function (round) { judge.observes(observed(this), round); });

  After(function () {
    for (const t of temps.splice(0)) if (t !== (driver && path.dirname(driver.bin))) fs.rmSync(t, { recursive: true, force: true });
  });
}
