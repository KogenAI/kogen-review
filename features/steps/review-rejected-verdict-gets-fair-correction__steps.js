'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {Given, When, Then, After} = require('@cucumber/cucumber');
const prefix = 'review-rejected-verdict-gets-fair-correction: ';

function exec(cmd, args, opts = {}) {
  const env = {...process.env};
  for (const k of Object.keys(env)) if (k.startsWith('GIT_')) delete env[k];
  Object.assign(env, {GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1'});
  const r = spawnSync(cmd, args, {encoding: 'utf8', timeout: 90000, env, ...opts});
  assert.equal(r.status, 0, `${cmd} ${args.join(' ')}: ${r.error || ''}\n${r.stdout}${r.stderr}`);
  return r.stdout;
}

Given(prefix + 'a model-free native verdict validator and a tracked app file', {timeout: 120000}, function () {
  this.tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fair-correction-'));
  this.root = path.join(this.tmp, 'repo');
  fs.mkdirSync(this.root);
  const git = (...a) => exec('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', ...a], {cwd: this.root}).trim();
  git('init', '-q');
  fs.writeFileSync(path.join(this.root, 'app.txt'), 'incorrect output\n');
  git('add', '.');
  git('commit', '-qm', 'fixture');
  this.start = git('rev-parse', 'HEAD');
  this.bin = path.join(this.tmp, 'driver');
  exec('go', ['build', '-o', this.bin, './features/steps/review-rejected-verdict-gets-fair-correction__driver']);
});

When(prefix + 'the reviewer submits:', function (text) {
  this.args = JSON.parse(text);
  this.observed = JSON.parse(exec(this.bin, [this.root, this.start], {input: JSON.stringify(this.args)}));
});

Then(prefix + 'the verdict is accepted with exactly one stored requirement that is not met', function () {
  const o = this.observed;
  assert.deepEqual(o.problems || [], [], JSON.stringify(o));
  assert.ok(o.verdict, JSON.stringify(o));
  assert.equal(o.verdict.verdict, 'changes', JSON.stringify(o));
  assert.equal(o.verdict.requirements.length, 1, JSON.stringify(o));
  assert.equal(o.verdict.requirements[0].met, false, JSON.stringify(o));
});

Then(prefix + 'the verdict is refused with a problem saying {string}', function (text) {
  const o = this.observed;
  assert.equal(o.verdict, null, 'a refused submission must not return a verdict: ' + JSON.stringify(o));
  assert.ok((o.problems || []).some((p) => p.includes(text)), `no problem says ${text}: ${JSON.stringify(o)}`);
});

Then(prefix + 'no problem says a requirement is listed twice', function () {
  const o = this.observed;
  assert.ok(!(o.problems || []).some((p) => p.includes('is listed twice')), JSON.stringify(o));
});

Then(prefix + 'the refusal shows an example containing {}', function (fragment) {
  const o = this.observed;
  assert.equal(o.verdict, null, JSON.stringify(o));
  const text = (o.problems || []).join('\n');
  assert.ok(text.includes(fragment), `refusal lacks example fragment ${fragment}: ${text}`);
});

After(function () {
  if (this.tmp) fs.rmSync(this.tmp, {recursive: true, force: true});
});
