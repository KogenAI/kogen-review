const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const slug = 'review-probes-keep-candidate-tree';
const driverSource = path.join(__dirname, `${slug}__driver`, 'probe_test.go.txt');
const fixtureTest = 'TestReviewProbesKeepCandidateTreeFixture';

function goEnv(extra) {
  const env = { ...process.env, GOFLAGS: '-trimpath', ...extra };
  for (const k of Object.keys(env)) if (k.startsWith('GIT_')) delete env[k];
  return Object.assign(env, { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' });
}

// run executes one model-free journey of the fixture driver, overlaid into ./contract, against
// the Review code of the checkout under test, and returns the report the driver wrote.
function run(kind, scratch) {
  const overlay = path.join(scratch, 'overlay.json');
  fs.writeFileSync(overlay, JSON.stringify({ Replace: { [path.resolve('contract/zz_review_probes_keep_candidate_tree_fixture_test.go')]: driverSource } }));
  const args = ['test', '-json', '-count=1', '-mod=readonly', '-buildvcs=false', '-overlay', overlay, '-run', `^${fixtureTest}$`, './contract'];
  const r = spawnSync('go', args, { env: goEnv({ RPK_FIXTURE_DIR: scratch, RPK_KIND: kind }), encoding: 'utf8', timeout: 100000, maxBuffer: 4 * 1024 * 1024 });
  const command = `go ${args.join(' ')} (RPK_KIND=${kind})`;
  assert.ifError(r.error && new Error(`${command}: could not complete: ${r.error}`));
  const events = r.stdout.split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch (e) { return {}; } });
  const actions = events.filter((e) => e.Test === fixtureTest && ['run', 'pass', 'skip', 'fail'].includes(e.Action)).map((e) => e.Action).join(',');
  const output = events.map((e) => e.Output || '').join('');
  assert.ok(r.status === 0 && actions === 'run,pass', `${command}: ${fixtureTest} must run and pass; exit ${r.status}, events ${actions || 'none'}\n${r.stderr}${output}`);
  return JSON.parse(fs.readFileSync(path.join(scratch, `report-${kind}.json`), 'utf8'));
}

// The rule the reviewer is given: temporary probe inputs stay outside the candidate tree and a
// needed tracked change is a repair that Kogen reverifies.
function assertRule(text, who) {
  assert.match(text, /outside the (versioned )?candidate tree/i, `${who} does not tell the reviewer to keep temporary probe inputs outside the candidate tree`);
  assert.match(text, /reverif/i, `${who} does not say that a needed tracked test change is a repair Kogen reverifies`);
}

function observeScratch(r) {
  assert.equal(r.error, '', 'the review must not stop with an error');
  assert.equal(r.verdict, 'approve', 'a probe that used scratch inputs only must be approved');
  assert.deepEqual(r.refusals, [], 'a scratch probe on the reviewed tree must not be refused');
  assert.equal(r.final_tree, r.green_tree, 'the candidate tree changed during the review');
  assert.equal(r.app_text, 'candidate\n', 'the tracked file changed during the review');
  assert.deepEqual(r.probe_trees, [r.green_tree], 'the probe must be recorded against the exact reviewed tree');
  assert.equal(r.repairs, 0);
}

function observeRestore(r) {
  assert.equal(r.error, '', 'the review must not stop with an error');
  assert.equal(r.refusals.length, 1, `exactly one approval must be refused: ${JSON.stringify(r.refusals)}`);
  const m = /^invalid verdict:\nrequirement "R1" cites probe "[^"\n]*", whose latest run in this review was on tree ([0-9a-f]{40}), not on the current tree ([0-9a-f]{40}): /.exec(r.refusals[0]);
  assert.ok(m, `the stale proof was not refused naming both trees: ${r.refusals[0]}`);
  assert.notEqual(m[1], r.green_tree, 'the refused evidence must be of the temporarily changed tree');
  assert.equal(m[2], r.green_tree, 'the refusal must name the reviewed tree as current');
  assert.equal(r.verdict, 'approve', 'approval must follow a re-run of the probe on scratch inputs');
  assert.equal(r.final_tree, r.green_tree, 'the restored candidate tree must be the reviewed tree');
  assert.equal(r.app_text, 'candidate\n');
  assert.equal(r.probe_trees[r.probe_trees.length - 1], r.green_tree, 'the accepted probe must be recorded against the reviewed tree');
}

function observeRepair(r) {
  assert.equal(r.error, '', 'the review must not stop with an error');
  assert.equal(r.verdict, 'approve');
  assert.deepEqual(r.refusals, [], 'a probe of the changed tree that is submitted must not be refused');
  assert.equal(r.verifies_left, 0, 'the tracked change was not reverified');
  assert.equal(r.pass_tree, r.other_tree, 'the approved pass must be of the changed tree');
  assert.equal(r.final_tree, r.other_tree);
  assert.deepEqual(r.probe_trees, [r.other_tree], 'the probe must be recorded against the changed tree it supports');
}

function observeReadOnly(r) {
  assert.equal(r.error, '', 'the review must not stop with an error');
  assert.equal(r.verdict, 'approve');
  assert.deepEqual(r.refusals, []);
  assert.deepEqual(r.probe_trees, [r.green_tree]);
  assert.equal(r.final_tree, r.green_tree);
  assert.equal(r.verifies_left, 0);
}

function observeBlocking(r) {
  assert.match(r.error, /review_blocked/, 'a blocking verdict must end the review with review_blocked');
  assert.equal(r.verdict, 'changes');
  assert.equal(r.blocking, 1, 'the blocking finding must be kept');
  assert.equal(r.final_tree, r.green_tree);
}

if (require.main === module) {
  // Observer control: runs every journey of the fixture against the checkout (or only the one named by the first argument) and accepts it.
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'rpk-control-'));
  try {
    for (const [kind, f] of [['scratch', observeScratch], ['restore', observeRestore], ['repair', observeRepair], ['readonly', observeReadOnly], ['blocking', observeBlocking]]) { if (!process.argv[2] || process.argv[2] === kind) f(run(kind, scratch)); }
    console.log('accepted every journey');
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
} else {
  const { Given, When, Then, After } = require('@cucumber/cucumber');
  const roots = [];
  After(function () { for (const d of roots.splice(0)) fs.rmSync(d, { recursive: true, force: true }); });
  Given(slug + ': the checkout under test', function () {
    assert.ok(fs.existsSync('contract') && fs.existsSync('review'), 'the Review checkout has no contract and review packages');
  });
  When(slug + ': a model-free review of the {string} journey runs', { timeout: 115000 }, function (kind) {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'rpk-'));
    roots.push(scratch);
    this.report = run(kind, scratch);
  });
  Then(slug + ': the instructions that review was given keep temporary probe inputs outside the candidate tree and treat a needed tracked test change as a repair Kogen reverifies', function () {
    assertRule(this.report.instructions, 'the native reviewer instructions');
  });
  Then(slug + ': the task of the external review keeps temporary probe inputs outside the candidate tree and treats a needed tracked test change as a repair Kogen reverifies', function () {
    assert.equal(this.report.error, '', 'the external review must not stop with an error');
    assert.equal(this.report.verdict, 'approve');
    assertRule(this.report.instructions, 'the external review task');
  });
  Then(slug + ': the candidate tree and its tracked files are unchanged, the probe is recorded against the reviewed tree and the approval is accepted', function () { observeScratch(this.report); });
  Then(slug + ': the approval that cites evidence captured while a tracked file was temporarily changed is refused naming both trees and the review approves only after evidence from the reviewed tree', function () { observeRestore(this.report); });
  Then(slug + ': the tracked repair is approved only after the changed tree was reverified and the probe is recorded against that tree', function () { observeRepair(this.report); });
  Then(slug + ': the read-only probe is recorded against the unchanged tree and the approval is accepted without a repair', function () { observeReadOnly(this.report); });
  Then(slug + ': the blocking finding ends the review with the verdict changes and the finding kept', function () { observeBlocking(this.report); });
}
