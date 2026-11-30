// Steps of Intent review-refresh-verify-after-repair: a native review whose reviewer repaired its
// candidate asks once, with the typed submit_review argument refresh_verification, for Kogen to verify
// exactly its current tree. The steps make a saved room-history candidate in a temporary Git
// checkout and review it through the review driver (review-refresh-verify-after-repair__driver.js),
// a Go program built in a copy of this checkout that calls review.Independent (and Resume after an
// interruption) over a fixture Env whose Verify measures the checkout's current tree and counts
// every call. The judgments below compare its one observation with the feature's expected values.
//
// "$KOGEN_NODE" <this file> --control good|bad checks the judgments against known-good and
// known-bad observations; Cucumber loads this file as step definitions.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const prefix = 'review-refresh-verify-after-repair: ';

// An observation: requests (model requests made), last_inputs (per request, the last item sent:
// {tool_result} or {role, content}), verdict (approve, changes, invalid or error), stop
// ("class/reason" or ""), lines, verified (the trees Env.Verify was asked to measure, in order) and
// approved_tree (the tree of an approved result, else "").
function shown(o) {
  return JSON.stringify(o, (k, v) => (typeof v === 'string' && v.length > 400 ? `${v.slice(0, 400)}…` : v), 1);
}
function result(o, n) {
  assert.ok(n >= 1 && n <= o.last_inputs.length, `request ${n}: the review made ${o.requests} model requests: ${shown(o)}`);
  const r = o.last_inputs[n - 1].tool_result;
  assert.equal(typeof r, 'string', `the last input of request ${n} is not a tool result: ${shown(o)}`);
  return r;
}

const judge = {
  requests(o, n) {
    assert.equal(o.requests, n, `the review made ${o.requests} model requests, want ${n}: ${shown(o)}`);
  },
  contains(o, n, text) {
    assert.ok(result(o, n).includes(text), `the tool result of request ${n} lacks ${JSON.stringify(text)}: ${shown(o)}`);
  },
  excludes(o, n, text) {
    assert.ok(!result(o, n).includes(text), `the tool result of request ${n} has ${JSON.stringify(text)}: ${shown(o)}`);
  },
  ending(o, verdict, stop) {
    assert.deepStrictEqual({ verdict: o.verdict, stop: o.stop }, { verdict, stop }, `the review's ending differs: ${shown(o)}`);
  },
  verifiedCount(o, n) {
    assert.equal(o.verified.length, n, `Env.Verify was asked ${o.verified.length} times, want ${n}: ${shown(o)}`);
  },
  verifiedTrees(o, list) {
    assert.deepStrictEqual(o.verified, list, `Env.Verify measured other trees: ${shown(o)}`);
  },
  neverVerified(o, tree) {
    assert.ok(!o.verified.includes(tree), `Env.Verify measured the tree ${tree}: ${shown(o)}`);
  },
  approved(o, tree) {
    assert.equal(o.approved_tree, tree, `the approved tree differs, want ${JSON.stringify(tree)}: ${shown(o)}`);
  },
};

const B = 'tree-b';
const fresh = `refresh_verification: verified tree ${B}: green\nacceptance: passed (1 scenarios)\nmodel: not applicable`;

function control(mode) {
  const good = {
    // The 7a3d7e0a replay: edit to B, an unattesting probe, one fresh verification, approval of B.
    requests: 3, last_inputs: [{ role: 'user', content: 'source' }, { tool_result: 'accepted' }, { tool_result: fresh }],
    verdict: 'approve', stop: '', lines: [], verified: [B], approved_tree: B,
  };
  const checks = [['requests', 3], ['contains', 3, `refresh_verification: verified tree ${B}: green`], ['contains', 3, 'acceptance: passed (1 scenarios)'], ['excludes', 3, 'tree-a'], ['ending', 'approve', ''], ['verifiedTrees', [B]], ['approved', B]];
  const mutations = [
    (o) => { o.requests = 2; },
    (o) => { o.last_inputs[2] = { tool_result: 'invalid verdict:\nsubmit_review needs verdict (approve or changes) and a findings list' }; },
    (o) => { o.last_inputs[2] = { tool_result: `${fresh}\ntree-a` }; },
    (o) => { o.verdict = 'changes'; o.stop = 'candidate/review_blocked'; },
    (o) => { o.verified = []; },
    (o) => { o.verified = [B, B]; },
    (o) => { o.approved_tree = 'tree-a'; },
    (o) => { o.approved_tree = ''; },
  ];
  const run = (o) => { for (const [name, ...args] of checks) judge[name](o, ...args); };
  run(structuredClone(good));
  for (const mutate of mutations) {
    const o = structuredClone(good);
    mutate(o);
    assert.throws(() => run(o), assert.AssertionError, `a control accepted a mutation: ${mutate}`);
  }
  assert.throws(() => judge.neverVerified(structuredClone(good), B), assert.AssertionError, 'neverVerified accepted a verified tree');
  judge.neverVerified(structuredClone(good), 'tree-c');
  assert.throws(() => judge.verifiedCount(structuredClone(good), 0), assert.AssertionError, 'verifiedCount accepted a wrong count');
  if (mode === 'bad') {
    // Today's review of the same script: the refresh call is refused as a malformed verdict, the
    // approval citing acceptance is refused for the old tree, and nothing is verified fresh.
    const today = {
      requests: 3, last_inputs: [{ role: 'user', content: 'source' }, { tool_result: 'accepted' }, { tool_result: 'invalid verdict:\nsubmit_review needs verdict (approve or changes) and a findings list; verdict must be approve or changes but was missing' }],
      verdict: 'changes', stop: 'candidate/review_blocked', lines: [], verified: [], approved_tree: '',
    };
    try {
      run(today);
    } catch (e) {
      console.log('rejected the review that did not verify the repaired tree fresh');
      process.exitCode = 1;
      return;
    }
    throw new Error('a review without a fresh verification was accepted');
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
    const extra = { GIT_INDEX_FILE: path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'refresh-index-')), 'index') };
    git(root, extra, 'read-tree', start);
    git(root, extra, 'add', '-A', '--', '.');
    return git(root, extra, 'write-tree');
  }
  const R = 'Direct room history lists the entry';
  const acceptanceRun = `NODE_PATH="$KOGEN_CUCUMBER" "$KOGEN_NODE" "$KOGEN_CUCUMBER/@cucumber/cucumber/bin/cucumber.js" --strict --require 'features/steps/*.js' --format "message:$KOGEN_ACCEPTANCE_REPORT" "$KOGEN_ACCEPTANCE_FEATURES"`;
  const startFiles = {
    '.kogen/project.yaml': `version: 1\ncommands:\n  setup: []\n  fix: []\n  checks: []\n  acceptance:\n    run: '${acceptanceRun.split("'").join("''")}'\n    steps_dir: 'features/steps'\n`,
    '.kogen/intents/rooms/intent.md': `# Show room history\n\nSlug: rooms\nModel: not applicable — one script\nAcceptance:\n- .kogen/intents/rooms/acceptance.feature\n- features/steps/rooms.js\n\n${R}.\n`,
    '.kogen/intents/rooms/acceptance.feature': `Feature: Rooms\n\n  Scenario: ${R}\n    When the history is listed\n    Then the entry is shown\n`,
    'features/steps/rooms.js': "const { When, Then } = require('@cucumber/cucumber');\nWhen('the history is listed', function () {});\nThen('the entry is shown', function () {});\n",
    'protected.txt': 'protected\n',
  };
  // The start commit holds the approved Intent "rooms"; the saved candidate commit (green A), the
  // checkout's HEAD, adds history.sh.
  Given(prefix + 'a saved room-history candidate', function () {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'refresh-rooms-'));
    git(root, {}, 'init', '-q', '-b', 'main');
    for (const [file, text] of Object.entries(startFiles)) {
      fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
      fs.writeFileSync(path.join(root, file), text);
    }
    git(root, {}, 'add', '-A');
    git(root, {}, 'commit', '-q', '-m', 'start');
    const start = git(root, {}, 'rev-parse', 'HEAD');
    fs.writeFileSync(path.join(root, 'history.sh'), 'echo history\n');
    git(root, {}, 'add', '-A');
    git(root, {}, 'commit', '-q', '-m', 'saved candidate');
    this.fixture = { root, start, tree: git(root, {}, 'rev-parse', 'HEAD^{tree}') };
    this.options = {};
  });
  // The doc string is a JSON list with one list of tool calls {name, args} per model request.
  Given(prefix + 'the scripted reviewer answers in order:', function (doc) {
    this.answers = JSON.parse(doc);
    assert.ok(Array.isArray(this.answers) && this.answers.every((a) => Array.isArray(a) && a.length > 0), 'the answers are not a list of tool-call lists');
  });
  Given(prefix + 'the fresh verification is {string}', function (mode) {
    assert.ok(['red', 'unavailable'].includes(mode), 'the fresh verification is red or unavailable');
    this.options.verify = mode;
  });
  Given(prefix + 'the file {string} appears with the text {string} before request {int}', function (file, text, n) {
    this.options.driftBefore = `${n}|${file}|${text}`;
  });
  Given(prefix + 'the file {string} appears with the text {string} while the first verification runs', function (file, text) {
    this.options.driftVerify = `${file}|${text}`;
  });
  let driver = null;
  function buildDriver() {
    if (!driver) {
      const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'refresh-driver-src-'));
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
      fs.mkdirSync(path.join(copy, 'internal', 'refreshdriver'), { recursive: true });
      fs.writeFileSync(path.join(copy, 'internal', 'refreshdriver', 'main.go'), require('./review-refresh-verify-after-repair__driver.js'));
      const bin = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'refresh-driver-bin-')), 'refreshdriver');
      const r = spawnSync('go', ['build', '-mod=readonly', '-buildvcs=false', '-o', bin, './internal/refreshdriver'], { cwd: copy, encoding: 'utf8', env: isolated({}) });
      driver = { bin, status: r.status, output: `${r.stdout || ''}${r.stderr || ''}${r.error || ''}` };
      fs.rmSync(copy, { recursive: true, force: true });
    }
    assert.equal(driver.status, 0, `go build ./internal/refreshdriver (the review driver in a copy of this checkout) exited ${driver.status}:\n${driver.output}`);
    return driver.bin;
  }
  function review(world, interrupt) {
    assert.ok(world.fixture && world.answers, 'make the saved room-history candidate and the scripted answers first');
    const bin = buildDriver();
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'refresh-driver-'));
    const answers = path.join(work, 'answers.json');
    const out = path.join(work, 'observation.json');
    fs.writeFileSync(answers, JSON.stringify(world.answers));
    const extra = { HOME: work, RV_ROOT: world.fixture.root, RV_START: world.fixture.start, RV_SLUG: 'rooms', RV_ANSWERS: answers, RV_OUT: out, RV_SCENARIO: R };
    if (world.options.verify) extra.RV_VERIFY = world.options.verify;
    if (world.options.driftBefore) extra.RV_DRIFT_BEFORE = world.options.driftBefore;
    if (world.options.driftVerify) extra.RV_DRIFT_VERIFY = world.options.driftVerify;
    if (interrupt) extra.RV_INTERRUPT = String(interrupt);
    const r = spawnSync(bin, [], { cwd: work, encoding: 'utf8', timeout: 240000, env: isolated(extra) });
    assert.equal(r.status, 0, `the review driver exited ${r.status}${r.signal ? ` (signal ${r.signal})` : ''}:\n${r.stdout}${r.stderr}${r.error || ''}`);
    world.observed = JSON.parse(fs.readFileSync(out, 'utf8'));
    world.trees = { $CANDIDATE_TREE: world.fixture.tree, $CURRENT_TREE: treeNow(world.fixture.root, world.fixture.start) };
  }
  When(prefix + 'the review driver reviews the candidate', { timeout: 300000 }, function () {
    review(this, 0);
  });
  When(prefix + 'the review driver reviews the candidate, is interrupted before request {int} and resumes from its checkpoint', { timeout: 300000 }, function (n) {
    review(this, n);
  });
  function observed(world) {
    assert.ok(world.observed, 'no review ran: use "the review driver reviews the candidate" first');
    return world.observed;
  }
  // $CANDIDATE_TREE is the saved candidate's tree (green A), $CURRENT_TREE the tree of the
  // checkout's files after the review.
  function trees(world, text) {
    let out = text;
    for (const [name, tree] of Object.entries(world.trees)) out = out.split(name).join(tree);
    return out;
  }
  Then(prefix + 'the review made {int} model requests', function (n) {
    judge.requests(observed(this), n);
  });
  Then(prefix + 'the tool result of request {int} contains {string}', function (n, text) {
    judge.contains(observed(this), n, trees(this, text));
  });
  Then(prefix + 'the tool result of request {int} does not contain {string}', function (n, text) {
    judge.excludes(observed(this), n, trees(this, text));
  });
  // stop is "class/reason", or "none" for a review that did not stop.
  Then(prefix + 'the review ends with the verdict {string} and the stop {string}', function (verdict, stop) {
    judge.ending(observed(this), verdict, stop === 'none' ? '' : stop);
  });
  Then(prefix + 'Env.Verify was asked {int} times', function (n) {
    judge.verifiedCount(observed(this), n);
  });
  Then(prefix + 'Env.Verify measured exactly the checkout\'s final tree', function () {
    const o = observed(this);
    judge.verifiedTrees(o, [this.trees.$CURRENT_TREE]);
    assert.notEqual(this.trees.$CURRENT_TREE, this.fixture.tree, 'the final tree is the saved candidate\'s');
  });
  Then(prefix + 'Env.Verify never measured the checkout\'s final tree', function () {
    judge.neverVerified(observed(this), this.trees.$CURRENT_TREE);
  });
  Then(prefix + 'the approved tree is the checkout\'s final tree', function () {
    judge.approved(observed(this), this.trees.$CURRENT_TREE);
  });
  Then(prefix + 'the approved tree is the saved candidate\'s tree', function () {
    judge.approved(observed(this), this.fixture.tree);
  });
  Then(prefix + 'no tree is approved', function () {
    judge.approved(observed(this), '');
  });
}
