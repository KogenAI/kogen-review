// Steps of Intent review-reopen-exhausted-evidence-check: an explicitly reopened native review
// whose saved verdict stopped only because a requirement had no evidence, after its working
// budget was spent, gets one focused check before it must give its verdict. The steps make a
// saved grant candidate in a temporary Git checkout: grant.sh refuses a grant that omits its name
// or its key. A scripted reviewer reviews it until its saved verdict, then the review is resumed
// from its last checkpoint through the review driver
// (review-reopen-exhausted-evidence-check__driver.js), a Go program built in a copy of this
// checkout that calls review.Independent (Review, then Resume) and writes one observation, which
// the judgments below compare with the feature's expected values.
//
// "$KOGEN_NODE" <this file> --control good|bad checks the judgments against known-good and
// known-bad observations; Cucumber loads this file as step definitions.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const prefix = 'review-reopen-exhausted-evidence-check: ';

// ---- Judgments: each compares one part of an observation with its expected value. ----

// An observation: phases, the first "saved" (the review that made the saved verdict) and then one
// "resume <n>" per resume. A phase has requests (per model request of the phase: restricted, true
// when the request had to answer with a verdict, and last, the last item it sent), verdict
// (approve, changes, invalid or error), stop ("class/reason" or ""), problems, lines (the stop's
// lines), requirements and unverified (what review-1.json kept for the phase; [] without
// unverified) and session (what the phase's last checkpoint kept: requests, rejected, no_tool,
// probes, usage_input, usage_output).
function shown(o) {
  return JSON.stringify(o, (k, v) => (typeof v === 'string' && v.length > 200 ? `${v.slice(0, 200)}…` : v), 1);
}

function phaseOf(o, n) {
  const p = o.phases[n];
  assert.ok(p, `the driver observed ${o.phases.length - 1} resumes, not ${n}: ${shown(o)}`);
  return p;
}

const judge = {
  // list is the wanted state of each request of the phase, in order: "open" or "restricted".
  requests(o, n, list) {
    const p = phaseOf(o, n);
    const got = p.requests.map((r) => (r.restricted ? 'restricted' : 'open'));
    assert.deepStrictEqual(got, list, `the requests of ${p.name} were ${got.join(', ') || 'none'}, want ${list.join(', ') || 'none'}: ${shown(o)}`);
  },
  ending(o, n, verdict, stop) {
    const p = phaseOf(o, n);
    assert.deepStrictEqual({ verdict: p.verdict, stop: p.stop }, { verdict, stop }, `the ending of ${p.name} differs: ${shown(o)}`);
  },
  requirements(o, n, list) {
    assert.deepStrictEqual(phaseOf(o, n).requirements, list, `the review record of ${phaseOf(o, n).name} keeps other requirements: ${shown(o)}`);
  },
  reported(o, n, requirement, check) {
    const p = phaseOf(o, n);
    assert.deepStrictEqual(p.unverified, [{ requirement, check }], `the unverified list of ${p.name} differs: ${shown(o)}`);
    const line = `review: unverified requirement "${requirement}": focused check ${check}`;
    assert.ok(p.lines.includes(line), `the stop's lines of ${p.name} lack ${line}: ${shown(o)}`);
  },
  notReported(o, n) {
    const p = phaseOf(o, n);
    assert.deepStrictEqual(p.unverified, [], `${p.name} reports an unverified requirement: ${shown(o)}`);
    assert.ok(!p.lines.some((l) => l.includes('unverified')), `the stop's lines of ${p.name} report an unverified requirement: ${shown(o)}`);
  },
  session(o, n, want) {
    const p = phaseOf(o, n);
    const s = p.session;
    const got = { requests: s.requests, rejected: s.rejected, probes: s.probes, usage_input: s.usage_input, usage_output: s.usage_output };
    assert.deepStrictEqual(got, want, `the saved review state after ${p.name} differs: ${shown(o)}`);
  },
};

// ---- Controls: the judgments accept a known-good observation and reject known-bad ones. ----

const R = 'A grant needs both a name and a key: omitting either is refused and writes nothing';
const probe = { requirement: R, evidence: 'probe', ref: 'sh grant.sh add n1 k1', met: true };
const unmet = { requirement: R, evidence: 'none', ref: '', met: false };
const reqs = (...flags) => flags.map((restricted) => ({ restricted, last: { role: 'user' } }));

function control(mode) {
  const saved = { name: 'saved', requests: reqs(...Array(12).fill(false), true, true), verdict: 'changes', stop: 'candidate/review_blocked', problems: [], lines: [], requirements: [unmet], unverified: [{ requirement: R, check: 'unavailable' }], session: { requests: 14, rejected: 0, probes: 12, usage_input: 140, usage_output: 28 } };
  const good = {
    phases: [saved, { name: 'resume 1', requests: reqs(false, true), verdict: 'approve', stop: '', problems: [], lines: [], requirements: [probe], unverified: [], session: { requests: 16, rejected: 0, probes: 13, usage_input: 160, usage_output: 32 } }],
  };
  const checks = [
    ['requests', 1, ['open', 'restricted']],
    ['ending', 1, 'approve', ''],
    ['requirements', 1, [probe]],
    ['notReported', 1],
    ['session', 1, { requests: 16, rejected: 0, probes: 13, usage_input: 160, usage_output: 32 }],
  ];
  const stopped = { name: 'resume 1', requests: reqs(false, true), verdict: 'changes', stop: 'candidate/review_blocked', problems: [], lines: ['review: grant.sh:3: x', `review: unverified requirement "${R}": focused check unavailable`], requirements: [unmet], unverified: [{ requirement: R, check: 'unavailable' }], session: { requests: 15, rejected: 0, probes: 12, usage_input: 150, usage_output: 30 } };
  const stoppedGood = { phases: [saved, stopped] };
  const stoppedChecks = [
    ['requests', 1, ['open', 'restricted']],
    ['ending', 1, 'changes', 'candidate/review_blocked'],
    ['reported', 1, R, 'unavailable'],
  ];
  const cases = [
    {
      good, checks,
      bad: [
        (o) => { o.phases[1].requests = reqs(true, true); },
        (o) => { o.phases[1].requests = reqs(false, false); },
        (o) => { o.phases[1].requests = reqs(false); },
        (o) => { o.phases[1].requests = reqs(false, true, true); },
        (o) => { o.phases[1].verdict = 'changes'; o.phases[1].stop = 'candidate/review_blocked'; },
        (o) => { o.phases[1].requirements = [unmet]; },
        (o) => { o.phases[1].unverified = [{ requirement: R, check: 'unavailable' }]; },
        (o) => { o.phases[1].session.requests = 3; },
        (o) => { o.phases[1].session.usage_input = 20; },
        (o) => { o.phases[1].session.rejected = 1; },
        (o) => { o.phases[1].session.probes = 1; },
        (o) => { o.phases.pop(); },
      ],
    },
    {
      good: stoppedGood, checks: stoppedChecks,
      bad: [
        (o) => { o.phases[1].unverified = []; },
        (o) => { o.phases[1].unverified[0].check = 'refused'; },
        (o) => { o.phases[1].lines = o.phases[1].lines.slice(0, 1); },
        (o) => { o.phases[1].requests = reqs(true, true); },
        (o) => { o.phases[1].verdict = 'error'; o.phases[1].stop = 'verification/refused'; },
      ],
    },
  ];
  for (const c of cases) {
    for (const [name, ...args] of c.checks) judge[name](structuredClone(c.good), ...args);
    for (const mutate of c.bad) {
      const o = structuredClone(c.good);
      mutate(o);
      assert.throws(() => { for (const [name, ...args] of c.checks) judge[name](o, ...args); }, assert.AssertionError, `a control accepted a mutation: ${mutate}`);
    }
  }
  if (mode === 'bad') {
    // Today's reopened review of the exhausted evidence-only stop: the resume restricts every request.
    const today = structuredClone(good);
    today.phases[1].requests = reqs(true, true);
    try {
      for (const [name, ...args] of cases[0].checks) judge[name](today, ...args);
    } catch (e) {
      console.log('rejected the reopened review that was given no focused check');
      process.exitCode = 1;
      return;
    }
    throw new Error('the reopened review without a focused check was accepted');
  }
  console.log('observer controls passed');
}
if (require.main === module) {
  assert.ok(process.argv[2] === '--control' && ['good', 'bad'].includes(process.argv[3]), 'usage: <this file> --control good|bad');
  control(process.argv[3]);
} else {
  steps();
}

// ---- The fixture and the driver run. ----
function steps() {
  const { Given, When, Then } = require('@cucumber/cucumber');
  const checkout = process.cwd();
  // The caller's environment without GIT_* and the outer acceptance run's KOGEN_ACCEPTANCE_*
  // variables, with no global or system Git configuration, plus extra.
  function isolated(extra) {
    const env = {};
    for (const [k, v] of Object.entries(process.env)) {
      if (!k.startsWith('GIT_') && !k.startsWith('KOGEN_ACCEPTANCE_')) env[k] = v;
    }
    return { ...env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', ...extra };
  }
  function git(dir, extra, ...args) {
    const r = spawnSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', ...args], {
      cwd: dir, encoding: 'utf8', env: isolated(extra),
    });
    assert.equal(r.status, 0, `git ${args.join(' ')} in ${dir} exited ${r.status}:\n${r.stdout}${r.stderr}${r.error || ''}`);
    return r.stdout.trim();
  }
  // The tree of the checkout's current files, as the review computes the candidate's tree.
  function treeNow(root, start) {
    const extra = { GIT_INDEX_FILE: path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'reopen-index-')), 'index') };
    git(root, extra, 'read-tree', start);
    git(root, extra, 'add', '-A', '--', '.');
    return git(root, extra, 'write-tree');
  }
  const acceptanceRun = `NODE_PATH="$KOGEN_CUCUMBER" "$KOGEN_NODE" "$KOGEN_CUCUMBER/@cucumber/cucumber/bin/cucumber.js" --strict --require 'features/steps/*.js' --format "message:$KOGEN_ACCEPTANCE_REPORT" "$KOGEN_ACCEPTANCE_FEATURES"`;
  const startFiles = {
    '.kogen/project.yaml': `version: 1\ncommands:\n  setup: []\n  fix: []\n  checks: []\n  acceptance:\n    run: '${acceptanceRun.split("'").join("''")}'\n    steps_dir: 'features/steps'\n`,
    '.kogen/intents/grant/intent.md': `# Refuse grants without a name or a key\n\nSlug: grant\nModel: not applicable — a grant is one ledger line\nAcceptance:\n- .kogen/intents/grant/acceptance.feature\n- features/steps/grant.js\n\n${R}.\n`,
    '.kogen/intents/grant/acceptance.feature': 'Feature: Grants\n\n  Scenario: Omit the key\n    When a grant is added with the name "n1" and no key\n    Then the grant is refused\n',
    'features/steps/grant.js': String.raw`const { When, Then } = require('@cucumber/cucumber');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
When('a grant is added with the name {string} and no key', function (name) {
  this.status = spawnSync('sh', ['grant.sh', 'add', name, ''], { env: { ...process.env, GRANTS: '/nonexistent' } }).status;
});
Then('the grant is refused', function () {
  assert.equal(this.status, 2);
});
`,
  };
  const candidateGrant = String.raw`# grant.sh: add NAME KEY appends one ledger line to $GRANTS/ledger; a missing name or key is refused with status 2 and writes nothing.
case "$1" in
add) if [ -z "$2" ] || [ -z "$3" ]; then echo 'add needs a name and a key' >&2; exit 2; fi; printf '%s %s\n' "$2" "$3" >> "$GRANTS/ledger" ;;
esac
`;
  // The start commit holds the approved Intent "grant" and its acceptance; the saved candidate
  // commit, the checkout's HEAD, adds grant.sh.
  Given(prefix + 'a saved grant candidate', function () {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'reopen-grant-'));
    git(root, {}, 'init', '-q', '-b', 'main');
    for (const [file, text] of Object.entries(startFiles)) {
      fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
      fs.writeFileSync(path.join(root, file), text);
    }
    git(root, {}, 'add', '-A');
    git(root, {}, 'commit', '-q', '-m', 'start');
    const start = git(root, {}, 'rev-parse', 'HEAD');
    fs.writeFileSync(path.join(root, 'grant.sh'), candidateGrant);
    git(root, {}, 'add', '-A');
    git(root, {}, 'commit', '-q', '-m', 'saved candidate');
    this.fixture = { root, start, tree: git(root, {}, 'rev-parse', 'HEAD^{tree}') };
    this.script = { saved: null, resumes: [] };
    this.options = {};
  });

  const failing = "d=$(mktemp -d) && GRANTS=$d sh grant.sh add '' k1; test -e $d/ledger";
  const inspect = () => [{ name: 'shell', args: { command: 'pwd' } }];
  const submit = (requirement) => [{ name: 'submit_review', args: { verdict: 'changes', findings: [{ path: 'grant.sh', line: 3, severity: 'blocking', message: `${R}: ${requirement.note}` }], requirements: [{ requirement: R, evidence: requirement.evidence, ref: requirement.ref, met: false }] } }];
  const evidenceOnly = () => submit({ note: 'no evidence shows that omitting the name, or omitting the key, is refused', evidence: 'none', ref: '' });
  // The saved review of the real case: n model requests, the last two of them (the evidence-only
  // changes verdict twice: the first is sent back once for a focused check by the review's
  // existing rule, the second is accepted) after n-2 inspections that name no file.
  Given(prefix + 'the saved review stopped on the unverified requirement after {int} requests', function (n) {
    assert.ok(this.fixture, 'make the saved grant candidate first');
    const answers = [];
    for (let i = 0; i < n - 2; i++) answers.push(inspect());
    answers.push(evidenceOnly(), evidenceOnly());
    this.script.saved = answers;
  });
  // The saved review of a blocking finding: n-2 inspections, a focused check that fails, and a
  // changes verdict citing it.
  Given(prefix + 'the saved review stopped on a failing focused check after {int} requests', function (n) {
    assert.ok(this.fixture, 'make the saved grant candidate first');
    const answers = [];
    for (let i = 0; i < n - 2; i++) answers.push(inspect());
    answers.push([{ name: 'shell', args: { command: failing } }]);
    answers.push(submit({ note: 'the check shows no ledger after an omitted name', evidence: 'probe', ref: failing }));
    this.script.saved = answers;
  });
  // The doc string is a JSON list with one list of tool calls {name, args} per model request.
  Given(prefix + 'the scripted reviewer answers resume {int}:', function (n, doc) {
    const answers = JSON.parse(doc);
    assert.ok(Array.isArray(answers) && answers.every((a) => Array.isArray(a) && a.length > 0), 'the answers are not a list of tool-call lists');
    assert.equal(n, this.script.resumes.length + 1, `answer the resumes in order: next is ${this.script.resumes.length + 1}`);
    this.script.resumes.push(answers);
  });
  Given(prefix + 'the checkout will gain the file {string} before the first resume', function (name) {
    this.options.touch = name;
  });
  Given(prefix + 'verification is refused when the review resumes', function () {
    this.options.verify = 'refuse';
  });

  let driver = null; // the one build of this process: {bin, status, output}
  // The driver is built in a copy of this checkout's files.
  function buildDriver() {
    if (!driver) {
      const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'reopen-driver-src-'));
      const walk = (rel) => {
        for (const entry of fs.readdirSync(path.join(checkout, rel), { withFileTypes: true })) {
          const file = path.join(rel, entry.name);
          if (['.git', 'node_modules', path.join('.kogen', 'local')].includes(file)) continue;
          if (entry.isDirectory()) walk(file);
          else if (entry.isFile()) {
            fs.mkdirSync(path.join(copy, rel), { recursive: true });
            fs.copyFileSync(path.join(checkout, file), path.join(copy, file));
          }
        }
      };
      walk('');
      fs.mkdirSync(path.join(copy, 'internal', 'reopendriver'), { recursive: true });
      fs.writeFileSync(path.join(copy, 'internal', 'reopendriver', 'main.go'), require('./review-reopen-exhausted-evidence-check__driver.js'));
      const bin = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'reopen-driver-bin-')), 'reopendriver');
      const r = spawnSync('go', ['build', '-mod=readonly', '-buildvcs=false', '-o', bin, './internal/reopendriver'], { cwd: copy, encoding: 'utf8', env: isolated({}) });
      driver = { bin, status: r.status, output: `${r.stdout || ''}${r.stderr || ''}${r.error || ''}` };
      fs.rmSync(copy, { recursive: true, force: true });
    }
    assert.equal(driver.status, 0, `go build ./internal/reopendriver (the review driver in a copy of this checkout) exited ${driver.status}:\n${driver.output}`);
    return driver.bin;
  }
  When(prefix + 'the review driver reviews until its saved verdict and resumes it {int} time(s)', { timeout: 300000 }, function (times) {
    const world = this;
    assert.ok(world.fixture && world.script && world.script.saved, 'make the saved grant candidate and its saved review first');
    assert.equal(world.script.resumes.length, times, `${world.script.resumes.length} resumes are scripted, not ${times}`);
    const bin = buildDriver();
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'reopen-driver-'));
    const answers = path.join(work, 'answers.json');
    const out = path.join(work, 'observation.json');
    fs.writeFileSync(answers, JSON.stringify(world.script));
    const extra = { HOME: work, REOPEN_ROOT: world.fixture.root, REOPEN_START: world.fixture.start, REOPEN_SLUG: 'grant', REOPEN_ANSWERS: answers, REOPEN_OUT: out };
    if (world.options.touch) extra.REOPEN_TOUCH = world.options.touch;
    if (world.options.verify) extra.REOPEN_VERIFY = world.options.verify;
    const r = spawnSync(bin, [], { cwd: work, encoding: 'utf8', timeout: 240000, env: isolated(extra) });
    assert.equal(r.status, 0, `the review driver exited ${r.status}${r.signal ? ` (signal ${r.signal})` : ''}:\n${r.stdout}${r.stderr}${r.error || ''}`);
    world.observed = JSON.parse(fs.readFileSync(out, 'utf8'));
    world.currentTree = treeNow(world.fixture.root, world.fixture.start);
  });
  function observed(world) {
    assert.ok(world.observed, 'no review ran: use "the review driver reviews until its saved verdict" first');
    return world.observed;
  }
  // "open" or "restricted" for each request of the phase, comma separated; "none" for no request.
  Then(prefix + 'the requests of the saved review are restricted as {string}', function (list) {
    judge.requests(observed(this), 0, list === 'none' ? [] : list.split(', '));
  });
  Then(prefix + 'the requests of resume {int} are restricted as {string}', function (n, list) {
    judge.requests(observed(this), n, list === 'none' ? [] : list.split(', '));
  });
  // stop is "class/reason", or "none" for a review that did not stop.
  Then(prefix + 'the saved review ends with the verdict {string} and the stop {string}', function (verdict, stop) {
    judge.ending(observed(this), 0, verdict, stop === 'none' ? '' : stop);
  });
  Then(prefix + 'resume {int} ends with the verdict {string} and the stop {string}', function (n, verdict, stop) {
    judge.ending(observed(this), n, verdict, stop === 'none' ? '' : stop);
  });
  // The doc string is the JSON list review-1.json keeps under "requirements" for the resume.
  Then(prefix + 'the review record of resume {int} keeps the requirements:', function (n, doc) {
    judge.requirements(observed(this), n, JSON.parse(doc));
  });
  Then(prefix + 'resume {int} reports the requirement {string} unverified with the focused check {string}', function (n, requirement, check) {
    judge.reported(observed(this), n, requirement, check);
  });
  Then(prefix + 'resume {int} reports no unverified requirement', function (n) {
    judge.notReported(observed(this), n);
  });
  // What the last checkpoint of the phase kept: the allowance counters, the shell calls the
  // review ran and the usage of its requests.
  Then(prefix + 'the saved review state after the saved review keeps {int} requests, {int} rejected verdicts, {int} shell calls and the usage {int} input and {int} output tokens', function (requests, rejected, probes, input, output) {
    judge.session(observed(this), 0, { requests, rejected, probes, usage_input: input, usage_output: output });
  });
  Then(prefix + 'the saved review state after resume {int} keeps {int} requests, {int} rejected verdicts, {int} shell calls and the usage {int} input and {int} output tokens', function (n, requests, rejected, probes, input, output) {
    judge.session(observed(this), n, { requests, rejected, probes, usage_input: input, usage_output: output });
  });
  Then(prefix + 'the checkout\'s files are still the saved candidate\'s', function () {
    observed(this);
    assert.equal(this.currentTree, this.fixture.tree, 'the review changed the checkout\'s files');
  });
}
