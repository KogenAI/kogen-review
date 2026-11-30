// Steps of Intent review-catch-stale-redundant-intent-changes: the reviewer's public policy and
// the review of a small saved candidate carry the stale-and-redundant guidance, and the existing
// Review tools and verdict path keep their behaviour around it. The steps make a saved price
// candidate in a temporary Git checkout and review it with a scripted reviewer through the review
// driver (review-catch-stale-redundant-intent-changes__driver.js), a Go program built in a copy
// of this checkout; the judgments below compare its observation with the feature's expected
// values. No model is called: the result is wiring and Review behaviour under the fixture, not
// live-model detection accuracy.
//
// "$KOGEN_NODE" <this file> --control good|bad checks the judgments against known-good and
// known-bad observations; Cucumber loads this file as step definitions.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const prefix = 'review-catch-stale-redundant-intent-changes: ';

// ---- Judgments: each compares one part of an observation with its expected value. ----

const fold = (text) => String(text).replace(/\s+/g, ' ').toLowerCase();

function shown(o) {
  return JSON.stringify(o, (k, v) => (typeof v === 'string' && v.length > 300 ? `${v.slice(0, 300)}…` : v), 1);
}

const judge = {
  // text carries every phrase, whitespace and letter case folded.
  guidance(where, text, phrases) {
    const folded = fold(text);
    const missing = phrases.filter((p) => !folded.includes(fold(p)));
    assert.deepStrictEqual(missing, [], `${where} lacks the guidance phrases ${JSON.stringify(missing)}`);
  },
  requests(o, n) {
    assert.equal(o.requests, n, `the review made ${o.requests} model requests, want ${n}: ${shown(o)}`);
  },
  startsWith(o, n, text) {
    assert.ok(n >= 1 && n <= o.last_inputs.length, `request ${n}: the review made ${o.requests} model requests: ${shown(o)}`);
    const got = o.last_inputs[n - 1].tool_result;
    assert.ok(typeof got === 'string' && got.startsWith(text), `the last input of request ${n} does not start with ${JSON.stringify(text)}: ${shown(o)}`);
  },
  ending(o, verdict, stop) {
    assert.deepStrictEqual({ verdict: o.verdict, stop: o.stop }, { verdict, stop }, `the review's ending differs: ${shown(o)}`);
  },
  findings(o, list) {
    assert.deepStrictEqual(o.findings, list, `review-1.json keeps other findings: ${shown(o)}`);
  },
  // An approved review binds the repaired tree: the record's tree, the last tree Kogen's
  // verification was asked about and the checkout's files after the review are one tree, and it
  // is not the saved candidate's.
  repairedTree(o, current) {
    assert.ok(o.verified.length > 0, `no verification of the repaired tree was asked for: ${shown(o)}`);
    assert.equal(o.record_tree, current, `the record's tree is not the checkout's tree after the review: ${shown(o)}`);
    assert.equal(o.verified[o.verified.length - 1], current, `the last verified tree is not the checkout's tree after the review: ${shown(o)}`);
    assert.notEqual(current, o.start_tree, `the checkout's tree is still the saved candidate's: ${shown(o)}`);
  },
  unchanged(o, current, candidate) {
    assert.equal(current, candidate, `the review changed the checkout's files: ${shown(o)}`);
  },
};

// ---- Controls: the judgments accept a known-good observation and reject known-bad ones. ----

function control(mode) {
  const phrases = ['condition, input, observable assertion', 'distinct failure'];
  const guided = 'compare condition,\n input, observable assertion and the failure each; a Distinct Failure is coverage';
  const good = {
    requests: 2, last_inputs: [{ role: 'user', content: 'x' }, { tool_result: 'invalid verdict:\nproblem' }], verdict: 'changes', stop: 'candidate/review_blocked',
    findings: [{ path: 'a.sh', line: 1, severity: 'blocking', message: 'm' }], record_tree: 'T2', verified: ['T2'], start_tree: 'T1',
  };
  const checks = [
    [(o) => judge.requests(o, 2), (o) => { o.requests = 1; }],
    [(o) => judge.startsWith(o, 2, 'invalid verdict:'), (o) => { o.last_inputs[1] = { tool_result: 'accepted' }; }],
    [(o) => judge.ending(o, 'changes', 'candidate/review_blocked'), (o) => { o.verdict = 'approve'; o.stop = ''; }],
    [(o) => judge.findings(o, [{ path: 'a.sh', line: 1, severity: 'blocking', message: 'm' }]), (o) => { o.findings = []; }],
    [(o) => judge.repairedTree(o, 'T2'), (o) => { o.verified = ['T3']; }],
    [(o) => judge.repairedTree(o, 'T2'), (o) => { o.record_tree = 'T1'; }],
    [(o) => judge.repairedTree(o, 'T2'), (o) => { o.start_tree = 'T2'; }],
    [(o) => judge.repairedTree(o, 'T2'), (o) => { o.verified = []; }],
  ];
  judge.guidance('control', guided, phrases);
  assert.throws(() => judge.guidance('control', 'condition, input, assertion', phrases), assert.AssertionError, 'a control accepted missing guidance');
  judge.unchanged(good, 'T1', 'T1');
  assert.throws(() => judge.unchanged(good, 'T2', 'T1'), assert.AssertionError, 'a control accepted a changed checkout');
  for (const [check, mutate] of checks) {
    check(structuredClone(good));
    const o = structuredClone(good);
    mutate(o);
    assert.throws(() => check(o), assert.AssertionError, `a control accepted a mutation: ${mutate}`);
  }
  if (mode === 'bad') {
    // Today's first request of a review: its instructions carry no stale-and-redundant guidance.
    try {
      judge.guidance('the first request', 'Limit raises: a change that raises a timeout', phrases);
    } catch (e) {
      console.log('rejected instructions without the stale and redundant guidance');
      process.exitCode = 1;
      return;
    }
    throw new Error('instructions without the guidance were accepted');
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
    const extra = { GIT_INDEX_FILE: path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'stale-index-')), 'index') };
    git(root, extra, 'read-tree', start);
    git(root, extra, 'add', '-A', '--', '.');
    return git(root, extra, 'write-tree');
  }
  const R = 'price.sh charges ten percent tax once on a price, and a negative price is refused with status 2';
  const acceptanceRun = `NODE_PATH="$KOGEN_CUCUMBER" "$KOGEN_NODE" "$KOGEN_CUCUMBER/@cucumber/cucumber/bin/cucumber.js" --strict --require 'features/steps/*.js' --format "message:$KOGEN_ACCEPTANCE_REPORT" "$KOGEN_ACCEPTANCE_FEATURES"`;
  // The start commit holds the approved Intent "price", its acceptance (a protected file) and an
  // unrelated legacy script whose lines repeat; price.sh charged eight percent tax there.
  const startFiles = {
    '.kogen/project.yaml': `version: 1\ncommands:\n  setup: []\n  fix: []\n  checks: []\n  acceptance:\n    run: '${acceptanceRun.split("'").join("''")}'\n    steps_dir: 'features/steps'\n`,
    '.kogen/intents/price/intent.md': `# Charge ten percent tax once\n\nSlug: price\nModel: not applicable — one price calculation\nAcceptance:\n- .kogen/intents/price/acceptance.feature\n- features/steps/price.js\n\n${R}.\n`,
    '.kogen/intents/price/acceptance.feature': 'Feature: Price\n\n  Scenario: Tax on 100\n    When the price of 100 is asked\n    Then the total is 110\n',
    'features/steps/price.js': String.raw`const { When, Then } = require('@cucumber/cucumber');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
When('the price of {int} is asked', function (n) {
  this.total = spawnSync('sh', ['price.sh', String(n)], { encoding: 'utf8' }).stdout.trim();
});
Then('the total is {int}', function (n) {
  assert.equal(this.total, String(n));
});
`,
    'legacy.sh': '# legacy.sh: unrelated code that predates this change\necho legacy\necho legacy\n',
    'price.sh': '# price.sh PRICE: prints PRICE plus eight percent tax.\necho $(( $1 * 108 / 100 ))\n',
    'checkout.sh': 'sh price.sh $1\n',
    'tests.sh': 'fail() { echo FAIL: $1 >&2; exit 1; }\n[ $(sh price.sh 100) = 108 ] || fail adds-eight-percent\n',
  };
  const fail = 'fail() { echo FAIL: $1 >&2; exit 1; }\n';
  // The saved candidates. stale: price.sh charges ten percent but still checks a negative price
  // twice and keeps a legacy branch that checkout.sh still selects; tests.sh repeats a test
  // verbatim and keeps two cases tied to the eight percent rate. compat: price.sh is clean and
  // tests.sh has a test that looks like the first but runs as an older client.
  const candidates = {
    stale: {
      'price.sh': '# price.sh PRICE: prints PRICE plus ten percent tax; a negative price is refused with status 2.\ncase $1 in -*) echo negative price >&2; exit 2;; esac\ncase $1 in -*) echo negative price >&2; exit 2;; esac\ntotal=$(( $1 + $1 / 10 ))\nif [ x$TAX_MODE = xlegacy ]; then total=$(( $1 * 108 / 100 )); fi\necho $total\n',
      'checkout.sh': 'TAX_MODE=legacy sh price.sh $1\n',
      'tests.sh': `${fail}[ $(sh price.sh 100) = 110 ] || fail adds-ten-percent\n[ $(sh price.sh 100) = 110 ] || fail adds-ten-percent-again\nsh price.sh -5 2>/dev/null; [ $? -eq 2 ] || fail refuses-negative\n[ $(sh checkout.sh 100) = 108 ] || fail checkout-total\n[ $(TAX_MODE=legacy sh price.sh 50) = 54 ] || fail legacy-rate\n`,
    },
    compat: {
      'price.sh': '# price.sh PRICE: prints PRICE plus ten percent tax; a negative price is refused with status 2.\ncase $1 in -*) echo negative price >&2; exit 2;; esac\necho $(( $1 + $1 / 10 ))\n',
      'checkout.sh': 'sh price.sh $1\n',
      'tests.sh': `${fail}[ $(sh price.sh 100) = 110 ] || fail adds-ten-percent\n[ $(LEGACY_CLIENT=1 sh price.sh 100) = 110 ] || fail older-client-same-total\nsh price.sh -5 2>/dev/null; [ $? -eq 2 ] || fail refuses-negative\n[ $(sh checkout.sh 100) = 110 ] || fail checkout-total\n`,
    },
  };
  function candidate(world, kind) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'stale-price-'));
    git(root, {}, 'init', '-q', '-b', 'main');
    const write = (files) => {
      for (const [file, text] of Object.entries(files)) {
        fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
        fs.writeFileSync(path.join(root, file), text);
      }
    };
    write(startFiles);
    git(root, {}, 'add', '-A');
    git(root, {}, 'commit', '-q', '-m', 'start');
    const start = git(root, {}, 'rev-parse', 'HEAD');
    write(candidates[kind]);
    git(root, {}, 'add', '-A');
    git(root, {}, 'commit', '-q', '-m', 'saved candidate');
    world.fixture = { root, start, tree: git(root, {}, 'rev-parse', 'HEAD^{tree}') };
  }
  Given(prefix + 'the guidance phrases:', function (table) {
    this.phrases = table.raw().map((row) => row[0]);
    assert.ok(this.phrases.length > 0, 'the guidance phrase table is empty');
  });
  Given(prefix + 'a saved price candidate with stale and redundant changes', function () {
    candidate(this, 'stale');
  });
  Given(prefix + 'a saved price candidate with a compatibility test beside legacy code', function () {
    candidate(this, 'compat');
  });
  Given(prefix + 'the path {string} is protected', function (file) {
    this.protected = file;
  });
  // The doc string is a JSON list with one list of tool calls {name, args} per model request.
  Given(prefix + 'the scripted reviewer answers in order:', function (doc) {
    this.answers = JSON.parse(doc);
    assert.ok(Array.isArray(this.answers) && this.answers.every((a) => Array.isArray(a) && a.length > 0), 'the answers are not a list of tool-call lists');
  });
  let driver = null; // the one build of this process: {bin, status, output}
  // The driver is built in a copy of this checkout's files.
  function buildDriver() {
    if (!driver) {
      const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'stale-driver-src-'));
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
      fs.mkdirSync(path.join(copy, 'internal', 'staledriver'), { recursive: true });
      fs.writeFileSync(path.join(copy, 'internal', 'staledriver', 'main.go'), require('./review-catch-stale-redundant-intent-changes__driver.js'));
      const bin = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'stale-driver-bin-')), 'staledriver');
      const r = spawnSync('go', ['build', '-mod=readonly', '-buildvcs=false', '-o', bin, './internal/staledriver'], { cwd: copy, encoding: 'utf8', env: isolated({}) });
      driver = { bin, status: r.status, output: `${r.stdout || ''}${r.stderr || ''}${r.error || ''}` };
      fs.rmSync(copy, { recursive: true, force: true });
    }
    assert.equal(driver.status, 0, `go build ./internal/staledriver (the review driver in a copy of this checkout) exited ${driver.status}:\n${driver.output}`);
    return driver.bin;
  }
  function run(world, extra) {
    const bin = buildDriver();
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'stale-driver-'));
    const out = path.join(work, 'observation.json');
    const env = { HOME: work, STALE_OUT: out, ...extra };
    if (world.fixture) {
      assert.ok(world.answers || extra.STALE_EXTERNAL, 'give the scripted reviewer answers first');
      const answers = path.join(work, 'answers.json');
      fs.writeFileSync(answers, JSON.stringify(world.answers || []));
      Object.assign(env, { STALE_ROOT: world.fixture.root, STALE_START: world.fixture.start, STALE_SLUG: 'price', STALE_ANSWERS: answers });
      if (world.protected) env.STALE_PROTECTED = world.protected;
    }
    const r = spawnSync(bin, [], { cwd: work, encoding: 'utf8', timeout: 240000, env: isolated(env) });
    assert.equal(r.status, 0, `the review driver exited ${r.status}${r.signal ? ` (signal ${r.signal})` : ''}:\n${r.stdout}${r.stderr}${r.error || ''}`);
    world.observed = JSON.parse(fs.readFileSync(out, 'utf8'));
    if (world.fixture) world.current = treeNow(world.fixture.root, world.fixture.start);
  }
  When(prefix + 'the review driver reads the public reviewer policy', { timeout: 300000 }, function () {
    run(this, { STALE_MODE: 'policy' });
  });
  When(prefix + 'the review driver reviews the candidate', { timeout: 300000 }, function () {
    assert.ok(this.fixture, 'make the saved price candidate first');
    run(this, {});
  });
  When(prefix + 'the review driver reviews the candidate with the external reviewer as a whole', { timeout: 300000 }, function () {
    assert.ok(this.fixture, 'make the saved price candidate first');
    run(this, { STALE_EXTERNAL: 'whole' });
  });
  When(prefix + 'the review driver reviews the candidate with the external reviewer in parts', { timeout: 300000 }, function () {
    assert.ok(this.fixture, 'make the saved price candidate first');
    run(this, { STALE_EXTERNAL: 'parts' });
  });
  function observed(world) {
    assert.ok(world.observed, 'no review ran: use "the review driver reviews the candidate" first');
    return world.observed;
  }
  function phrases(world) {
    assert.ok(world.phrases, 'give the guidance phrases first');
    return world.phrases;
  }
  Then(prefix + 'the public reviewer instructions carry the guidance', function () {
    judge.guidance('the public reviewer instructions', observed(this).instructions, phrases(this));
  });
  Then(prefix + 'the on-demand reviewer prompt carries the guidance', function () {
    judge.guidance('the on-demand reviewer prompt', observed(this).on_demand, phrases(this));
  });
  Then(prefix + 'the first request of the review carries the guidance in its instructions', function () {
    judge.guidance('the first request of the review', observed(this).instructions, phrases(this));
  });
  Then(prefix + 'the external review task sent as a whole carries the guidance', function () {
    const o = observed(this);
    assert.equal(o.parts, false, 'the external review was sent in parts');
    judge.guidance('the external review task sent as a whole', o.task, phrases(this));
  });
  Then(prefix + 'the external review task sent in parts carries the guidance', function () {
    const o = observed(this);
    assert.equal(o.parts, true, 'the external review was sent as a whole');
    judge.guidance('the external review task sent in parts', o.task, phrases(this));
  });
  Then(prefix + 'the review made {int} model requests', function (n) {
    judge.requests(observed(this), n);
  });
  Then(prefix + 'the last input of request {int} starts with {string}', function (n, text) {
    judge.startsWith(observed(this), n, text);
  });
  // stop is "class/reason", or "none" for a review that did not stop.
  Then(prefix + 'the review ends with the verdict {string} and the stop {string}', function (verdict, stop) {
    judge.ending(observed(this), verdict, stop === 'none' ? '' : stop);
  });
  // The doc string is the JSON list review-1.json keeps under "findings".
  Then(prefix + 'the review record keeps the findings:', function (doc) {
    judge.findings(observed(this), JSON.parse(doc));
  });
  Then(prefix + 'the checkout file {string} is:', function (file, doc) {
    observed(this);
    assert.equal(fs.readFileSync(path.join(this.fixture.root, file), 'utf8'), doc.endsWith('\n') ? doc : `${doc}\n`, `${file} of the checkout differs`);
  });
  Then(prefix + 'the approved tree is the repaired tree that Kogen was asked to verify', function () {
    judge.repairedTree(observed(this), this.current);
  });
  Then(prefix + 'the checkout\'s files are still the saved candidate\'s', function () {
    judge.unchanged(observed(this), this.current, this.fixture.tree);
  });
}
