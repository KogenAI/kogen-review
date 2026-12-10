'use strict';
// Steps of Intent kogen-review-show-all-problems. A Go driver
// (kogen-review-show-all-problems__driver/main.go) runs one scripted external review
// (review.NewExternal over a fake executor) of a saved Git candidate and prints one JSON
// observation, the progress lines in order; the Then steps judge it with the `judge` functions
// below. Run directly, this file is the observer control:
// "$KOGEN_NODE" <this file> --control good|bad.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const prefix = 'kogen-review-show-all-problems: ';
const REFUSED = 'kogen: review 1: verdict not accepted';
const PROBLEM = 'requirement "';
const runes = (s) => Array.from(s).length;
const show = (o) => JSON.stringify(o.progress);

const judge = {
  // The rejected verdict has exactly one header or single line, and it is `line`.
  line(o, line) {
    const lines = (o.progress || []).filter((l) => l.startsWith(REFUSED));
    assert.equal(lines.length, 1, `${lines.length} progress lines start with ${JSON.stringify(REFUSED)}, want 1; progress: ${show(o)}`);
    assert.equal(lines[0], line, `the rejection line is ${JSON.stringify(lines[0])}, want ${JSON.stringify(line)}; progress: ${show(o)}`);
  },
  // The n lines right after the rejection line each carry the problem of requirements R1..Rn in
  // order, and no other progress line carries a requirement problem.
  problems(o, n) {
    const p = o.progress || [];
    const at = p.findIndex((l) => l.startsWith(REFUSED));
    assert.ok(at >= 0, `no rejection line in the progress: ${show(o)}`);
    const shown = p.slice(at + 1, at + 1 + n);
    assert.equal(shown.length, n, `${shown.length} lines follow the rejection line, want ${n}; progress: ${show(o)}`);
    shown.forEach((l, i) => assert.match(l, new RegExp(`${PROBLEM}R${i + 1}(\\D|$)`), `line ${i + 1} after the rejection line does not carry the problem of requirement R${i + 1}: ${JSON.stringify(l.slice(0, 80))}; progress: ${show(o)}`));
    const all = p.filter((l) => l.includes(PROBLEM));
    assert.equal(all.length, n, `${all.length} progress lines carry a requirement problem, want ${n}; progress: ${show(o)}`);
  },
  // The problem text of each of the n lines after the rejection line is cut to at most `max`
  // runes and keeps its reason.
  cut(o, n, max) {
    const p = o.progress || [];
    const at = p.findIndex((l) => l.startsWith(REFUSED));
    assert.ok(at >= 0, `no rejection line in the progress: ${show(o)}`);
    p.slice(at + 1, at + 1 + n).forEach((l, i) => {
      const k = l.indexOf(PROBLEM);
      assert.ok(k >= 0, `problem line ${i + 1} carries no requirement problem: ${JSON.stringify(l.slice(0, 80))}`);
      const text = l.slice(k);
      assert.ok(runes(text) <= max, `the problem of line ${i + 1} has ${runes(text)} runes, want at most ${max}: ${JSON.stringify(text.slice(0, 80))}`);
      assert.ok(text.includes(' ..." is not met: repair it'), `the problem of line ${i + 1} is not the cut statement with its whole reason: ${JSON.stringify(text.slice(-100))}`);
    });
  },
  // A single problem is carried by exactly one progress line (the rejection line itself).
  noProblemLines(o) {
    const all = (o.progress || []).filter((l) => l.includes(PROBLEM));
    assert.equal(all.length, 1, `${all.length} progress lines carry the problem, want exactly the one rejection line; progress: ${show(o)}`);
  },
};

// ---- Observer control: observations of the driver, and mutations that must be rejected.

const REASON = '" is not met: repair it, or submit changes with a blocking finding that quotes it';
const HEADER3 = `${REFUSED} (3 problems)`;
const SINGLE = `${REFUSED}: requirement "R1${REASON}`;
const cutLine = (i) => `requirement "R${i}${'é'.repeat(60)} ...${REASON}`;
const fullLine = (i) => `requirement "R${i}${'é'.repeat(397)}${REASON}`;
const obs = (progress) => ({ executor_rounds: 2, progress });
const three = [HEADER3, cutLine(1), cutLine(2), cutLine(3)];

const cases = [
  { name: 'three long problems', o: obs(three),
    checks: [['line', HEADER3], ['problems', 3], ['cut', 3, 160]],
    mutations: [
      () => obs([HEADER3, cutLine(1)]),
      () => obs([HEADER3, cutLine(1), cutLine(2)]),
      () => obs([`${REFUSED} (first of 3 problems): ${cutLine(1)}`]),
      () => obs([`${REFUSED} (first of 3 problems)`, cutLine(1), cutLine(2), cutLine(3)]),
      () => obs([HEADER3, fullLine(1), fullLine(2), fullLine(3)]),
      () => obs([cutLine(1), cutLine(2), cutLine(3), HEADER3]),
      () => obs([...three, cutLine(1), cutLine(2), cutLine(3)]),
      () => obs([HEADER3, cutLine(1), cutLine(3), cutLine(2)]),
      () => obs([`${REFUSED} (2 problems)`, cutLine(1), cutLine(2), cutLine(3)]),
      () => obs([cutLine(1), cutLine(2), cutLine(3)]),
      () => obs([]) ] },
  { name: 'three long problems with a prefix on each problem line', o: obs([HEADER3, ...[1, 2, 3].map((i) => `  ${cutLine(i)}`)].map((l, i) => (i === 0 ? l : l.slice(0, 2) + l.slice(2)))),
    checks: [['line', HEADER3], ['problems', 3], ['cut', 3, 160]],
    mutations: [] },
  { name: 'one problem', o: obs([SINGLE]),
    checks: [['line', SINGLE], ['noProblemLines']],
    mutations: [
      () => obs([`${REFUSED} (1 problems)`, `requirement "R1${REASON}`]),
      () => obs([`${REFUSED} (first of 1 problems): requirement "R1${REASON}`]),
      () => obs([SINGLE, `requirement "R1${REASON}`]),
      () => obs([SINGLE, SINGLE]),
      () => obs([]) ] },
];

function control(mode) {
  if (mode === 'bad') {
    // What the driver printed on the unchanged tree for three problems: the first one only.
    const today = obs([`${REFUSED} (first of 3 problems): ${cutLine(1)}`]);
    try {
      judge.line(today, HEADER3);
    } catch (e) {
      console.log('rejected the first-of-three line');
      process.exitCode = 1;
      return;
    }
    throw new Error('the first-of-three line was accepted');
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

// ---- The scripted review and the project's checks.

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
      const bin = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'show-all-problems-bin-')), 'driver');
      temps.push(path.dirname(bin));
      const r = spawnSync('go', ['build', '-buildvcs=false', '-o', bin, './features/steps/kogen-review-show-all-problems__driver'], { cwd: checkout, encoding: 'utf8', timeout: 110000, env: isolated({}) });
      driver = { bin, status: r.status, output: `${r.stdout || ''}${r.stderr || ''}${r.error || ''}` };
    }
    assert.equal(driver.status, 0, `go build of the review driver exited ${driver.status}:\n${driver.output}`);
    this.bin = driver.bin;
  });

  // The first executor round returns an approve verdict with n requirements that are not met,
  // each named R<i> followed by é up to size runes, so the refusal has n problems each longer
  // than size runes when size is large; the second round returns a valid approve verdict.
  Given(prefix + 'the fake executor first returns an approve verdict with {int} unmet requirements named R1, R2 and so on, each {int} runes long, and then a valid approve verdict', function (n, size) {
    const reqs = Array.from({ length: n }, (_, i) => ({ requirement: `R${i + 1}` + 'é'.repeat(Math.max(0, size - String(i + 1).length - 1)), evidence: 'none', ref: '', met: false }));
    this.rounds = [{ verdict: 'approve', findings: [], requirements: reqs }, { verdict: 'approve', findings: [] }];
  });

  When(prefix + 'an external review with a round cap of {int} runs', { timeout: 100000 }, function (cap) {
    assert.ok(this.bin && this.rounds, 'build the driver and script the executor first');
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'show-all-problems-home-'));
    temps.push(home);
    const r = spawnSync(this.bin, [], { cwd: home, input: JSON.stringify({ rounds: this.rounds, max_rounds: cap }), encoding: 'utf8', timeout: 90000, env: isolated({ HOME: home }) });
    assert.equal(r.status, 0, `the review driver exited ${r.status}${r.signal ? ` (signal ${r.signal})` : ''}:\n${r.stdout}${r.stderr}${r.error || ''}`);
    this.observed = JSON.parse(r.stdout);
  });

  const observed = (world) => {
    assert.ok(world.observed, 'no review ran: use "an external review with a round cap of N runs" first');
    return world.observed;
  };

  Then(prefix + 'the rejection line of the progress is {string}', function (line) { judge.line(observed(this), line); });
  Then(prefix + 'the {int} lines after the rejection line are the problems of requirements R1 to R{int} in order and no other progress line is a problem', function (n, last) {
    assert.equal(n, last, 'the number of lines and the last requirement must agree');
    judge.problems(observed(this), n);
  });
  Then(prefix + 'the {int} problem lines are each cut to at most {int} runes and keep their reason', function (n, max) { judge.cut(observed(this), n, max); });
  Then(prefix + 'the progress has no separate problem line', function () { judge.noProblemLines(observed(this)); });

  // ---- The configured checks of .kogen/project.yaml.
  const COMMANDS = ['test -z "$(gofmt -l .)"', 'go build ./...', 'go vet ./...', 'GOFLAGS=-trimpath go test ./...'];

  Given(prefix + 'the checks of .kogen\\/project.yaml are format, compile, vet and go-test', function () {
    const text = fs.readFileSync(path.join(checkout, '.kogen/project.yaml'), 'utf8');
    for (const c of COMMANDS) assert.ok(text.includes(c), `.kogen/project.yaml does not carry the check command ${JSON.stringify(c)}`);
  });

  const sh = (command, timeout) => {
    const r = spawnSync('sh', ['-c', command], { cwd: checkout, encoding: 'utf8', timeout, env: isolated({}) });
    return { status: r.status, output: `${r.stdout || ''}${r.stderr || ''}${r.error || ''}` };
  };

  Then(prefix + 'the format, compile and vet checks pass', { timeout: 120000 }, function () {
    for (const c of COMMANDS.slice(0, 3)) {
      const r = sh(c, 110000);
      assert.equal(r.status, 0, `check ${JSON.stringify(c)} exited ${r.status}:\n${r.output}`);
    }
  });

  // The go-test check, narrowed to the two packages that print or assert the progress lines of a
  // rejected verdict (the whole `go test ./...` would not fit the step's time limit).
  Then(prefix + 'the go-test check passes for the review and contract packages', { timeout: 120000 }, function () {
    const r = sh('GOFLAGS=-trimpath go test ./review/ ./contract/', 115000);
    assert.equal(r.status, 0, `go test ./review/ ./contract/ exited ${r.status}:\n${r.output.slice(-3000)}`);
  });

  Then(prefix + 'no test asserts the retired wording {string}', function (text) {
    const hits = [];
    for (const dir of ['review', 'contract']) {
      for (const f of fs.readdirSync(path.join(checkout, dir))) {
        if (!f.endsWith('.go')) continue;
        fs.readFileSync(path.join(checkout, dir, f), 'utf8').split('\n').forEach((l, i) => { if (l.includes(text)) hits.push(`${dir}/${f}:${i + 1}`); });
      }
    }
    assert.deepEqual(hits, [], `the retired wording ${JSON.stringify(text)} is still in: ${hits.join(', ')}`);
  });

  After(function () {
    for (const t of temps.splice(0)) if (t !== (driver && path.dirname(driver.bin))) fs.rmSync(t, { recursive: true, force: true });
  });
}
