'use strict';
// Steps of Intent review-finding-shape-names-bad-finding. A Go driver
// (review-finding-shape-names-bad-finding__driver/main.go) runs one scripted external review
// (review.NewExternal over a fake executor) of a saved Git candidate whose first round submits an
// approve verdict with a malformed finding, and prints one JSON observation: the feedback the
// executor received in each round. The Then steps judge the problem text of round 2 with the
// `judge` functions below. Run directly, this file is the observer control:
// "$KOGEN_NODE" <this file> --control good|bad.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const prefix = 'review-finding-shape-names-bad-finding: ';
const OPENING = 'Not a valid verdict: ';
const EXAMPLE_AT = '. A valid example: ';
const GENERIC = 'each finding needs path (string), line (integer), severity (blocking or note) and message';

// The problem text the feedback of a round tells: the text between the opening and the example.
function told(o, round) {
  const f = (o.feedbacks || [])[round - 1];
  assert.equal(typeof f, 'string', `the executor received no round ${round}; feedbacks: ${JSON.stringify(o.feedbacks)}`);
  assert.ok(f.startsWith(OPENING), `the feedback of round ${round} does not start with ${JSON.stringify(OPENING)}: ${JSON.stringify(f.slice(0, 200))}`);
  const at = f.lastIndexOf(EXAMPLE_AT);
  assert.ok(at >= OPENING.length, `the feedback of round ${round} has no valid example after its problems: ${JSON.stringify(f.slice(-200))}`);
  return f.slice(OPENING.length, at);
}

// The part of the problem that is not the generic sentence: the generic sentence itself names
// every field, so a field is "mentioned" only by this part.
function specific(text) {
  return text.endsWith(GENERIC) ? text.slice(0, text.length - GENERIC.length) : text;
}

const findingsNamed = (text) => [...text.matchAll(/\bfinding (\d+)\b/g)].map((m) => m[1]);

const judge = {
  rounds(o, n) {
    assert.equal(o.executor_rounds, n, `the executor received ${o.executor_rounds} rounds of input, want ${n}; feedbacks: ${JSON.stringify(o.feedbacks)}`);
  },
  onlyFinding(o, round, n) {
    const text = told(o, round);
    const named = findingsNamed(text);
    assert.ok(named.length > 0, `the problem told in round ${round} names no finding: ${JSON.stringify(text)}`);
    assert.ok(named.every((r) => r === String(n)), `the problem told in round ${round} names findings ${JSON.stringify(named)}, want only finding ${n}: ${JSON.stringify(text)}`);
  },
  mentions(o, round, word) {
    const text = told(o, round);
    assert.ok(specific(text).includes(word), `the problem told in round ${round} does not mention ${JSON.stringify(word)} outside the generic sentence: ${JSON.stringify(text)}`);
  },
  lacks(o, round, word) {
    const text = told(o, round);
    assert.ok(!text.includes(word), `the problem told in round ${round} mentions ${JSON.stringify(word)}: ${JSON.stringify(text)}`);
  },
  severityRule(o, round) {
    const text = told(o, round);
    assert.ok(/severity must be blocking or note/i.test(text), `the problem told in round ${round} does not say severity must be blocking or note: ${JSON.stringify(text)}`);
  },
  lineRule(o, round) {
    const text = told(o, round);
    assert.ok(/line must be an integer/i.test(text), `the problem told in round ${round} does not say line must be an integer: ${JSON.stringify(text)}`);
  },
  endsWith(o, round, want) {
    const text = told(o, round);
    assert.ok(text.endsWith(want), `the problem told in round ${round} does not end with ${JSON.stringify(want)}: ${JSON.stringify(text)}`);
  },
};

// ---- Observer control: observations of the driver, and mutations that must be rejected.

const CLOSING = '. A valid example: {"verdict":"approve","findings":[]}. Submit a corrected structured verdict.';
const obs = (problem) => ({ executor_rounds: 2, feedbacks: ['', OPENING + problem + CLOSING] });
const named = (n, why) => `finding ${n}: ${why}; ${GENERIC}`;
const SEVERITY = 'severity must be blocking or note';
const LINE = 'line must be an integer';
const MESSAGE = 'message must be a string';
const PATH = 'path must be a string';

const cases = [
  { name: 'severity of finding 3', o: obs(named(3, SEVERITY)),
    checks: [['rounds', 2], ['mentions', 2, 'finding 3'], ['mentions', 2, 'severity'], ['severityRule', 2], ['onlyFinding', 2, 3]],
    mutations: [
      () => obs(GENERIC),
      () => obs(named(1, SEVERITY)),
      () => obs(named(2, SEVERITY)),
      () => obs(`finding 3: ${GENERIC}`),
      () => obs(named(3, 'a field is wrong')),
      () => obs(named(3, SEVERITY) + '; ' + named(4, SEVERITY)),
      () => obs(`finding 1: ${LINE}; ` + named(3, SEVERITY)),
      () => ({ executor_rounds: 1, feedbacks: [''] }) ] },
  { name: 'line of finding 1 before message of finding 2', o: obs(named(1, LINE)),
    checks: [['rounds', 2], ['mentions', 2, 'finding 1'], ['mentions', 2, 'line'], ['lineRule', 2], ['lacks', 2, 'finding 2'], ['onlyFinding', 2, 1]],
    mutations: [
      () => obs(GENERIC),
      () => obs(named(2, MESSAGE)),
      () => obs(named(1, LINE) + '; ' + named(2, MESSAGE)),
      () => obs(named(1, 'line must be a number')),
      () => obs(named(2, LINE)),
      () => obs(named(1, MESSAGE)) ] },
  { name: 'bare string at position 2', o: obs(`finding 2 must be a JSON object; ${GENERIC}`),
    checks: [['rounds', 2], ['mentions', 2, 'finding 2'], ['onlyFinding', 2, 2], ['endsWith', 2, GENERIC]],
    mutations: [
      () => obs(GENERIC),
      () => obs(`finding 1 must be a JSON object; ${GENERIC}`),
      () => obs('finding 2 must be a JSON object'),
      () => obs(`finding 2 must be a JSON object; each finding needs path`),
      () => obs(''),
      () => ({ executor_rounds: 1, feedbacks: [''] }) ] },
  { name: 'path of finding 1 without a submitted value', o: obs(named(1, PATH)),
    checks: [['rounds', 2], ['mentions', 2, 'finding 1'], ['mentions', 2, 'path'], ['lacks', 2, 'PRIVATE_FINDING_MARKER'], ['lacks', 2, '12345']],
    mutations: [
      () => obs(GENERIC),
      () => obs(named(1, PATH + ' but was PRIVATE_FINDING_MARKER')),
      () => obs(named(1, PATH + ' but was 12345')),
      () => obs(named(2, PATH)),
      () => obs(named(1, LINE)) ] },
];

function control(mode) {
  if (mode === 'bad') {
    // What the driver prints on the unchanged tree for the severity-of-finding-3 submission: the generic problem only.
    const today = obs(GENERIC);
    try {
      judge.onlyFinding(today, 2, 3);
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
      const bin = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'shape-finding-bin-')), 'driver');
      temps.push(path.dirname(bin));
      const r = spawnSync('go', ['build', '-buildvcs=false', '-o', bin, './features/steps/review-finding-shape-names-bad-finding__driver'], { cwd: checkout, encoding: 'utf8', timeout: 110000, env: isolated({}) });
      driver = { bin, status: r.status, output: `${r.stdout || ''}${r.stderr || ''}${r.error || ''}` };
    }
    assert.equal(driver.status, 0, `go build of the review driver exited ${driver.status}:\n${driver.output}`);
    this.bin = driver.bin;
  });

  // The first executor round returns an approve verdict whose findings value is the JSON of the
  // docstring, as written; the second round returns a valid approve verdict.
  Given(prefix + 'the fake executor first returns an approve verdict whose findings are the JSON below, and then a valid approve verdict:', function (doc) {
    this.rounds = [{ verdict: 'approve', findings: JSON.parse(doc) }, { verdict: 'approve', findings: [] }];
  });

  When(prefix + 'an external review with a round cap of {int} runs', { timeout: 100000 }, function (cap) {
    assert.ok(this.bin && this.rounds, 'build the driver and script the executor first');
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'shape-finding-home-'));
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
  Then(prefix + 'the problem told in round {int} names finding {int} and no other finding', function (round, n) { judge.onlyFinding(observed(this), round, n); });
  Then(prefix + 'the problem told in round {int} mentions {string}', function (round, word) { judge.mentions(observed(this), round, word); });
  Then(prefix + 'the problem told in round {int} does not mention {string}', function (round, word) { judge.lacks(observed(this), round, word); });
  Then(prefix + 'the problem told in round {int} says severity must be blocking or note', function (round) { judge.severityRule(observed(this), round); });
  Then(prefix + 'the problem told in round {int} says line must be an integer', function (round) { judge.lineRule(observed(this), round); });
  Then(prefix + 'the problem told in round {int} ends with:', function (round, doc) { judge.endsWith(observed(this), round, doc.trim()); });

  After(function () {
    for (const t of temps.splice(0)) if (t !== (driver && path.dirname(driver.bin))) fs.rmSync(t, { recursive: true, force: true });
  });
}
