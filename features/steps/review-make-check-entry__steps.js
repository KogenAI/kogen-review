'use strict';

const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { Given, When, Then } = require('@cucumber/cucumber');

const P = 'review-make-check-entry: ';

function root() {
  return fs.realpathSync(process.cwd());
}

function cleanEnv(extra) {
  const env = { ...process.env, ...extra };
  delete env.MAKEFLAGS;
  delete env.MAKELEVEL;
  delete env.MFLAGS;
  return env;
}

function lines(text) {
  return text.split('\n').map((l) => l.replace(/\s+$/, '')).filter((l) => l !== '');
}

function detail(r) {
  return `${r.command} (cwd ${r.cwd}, exit ${r.status}${r.error ? ', ' + r.error : ''})\nstdout:\n${r.stdout}\nstderr:\n${r.stderr}\ntool log:\n${r.log}`;
}

// Runs make in a scratch directory holding only a copy of the repository's Makefile (when it has one)
// and shim go and gofmt programs that log each call instead of doing anything.
// opts: { args, gofmtLists, goFails, extraFile }
function runInScratch(world, opts) {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'review-make-check-entry-'));
  const work = path.join(scratch, 'work');
  const shims = path.join(scratch, 'shims');
  const logFile = path.join(scratch, 'tools.log');
  fs.mkdirSync(work);
  fs.mkdirSync(shims);
  fs.writeFileSync(logFile, '');
  const makefile = path.join(root(), 'Makefile');
  if (fs.existsSync(makefile)) fs.copyFileSync(makefile, path.join(work, 'Makefile'));
  if (opts.extraFile) fs.writeFileSync(path.join(work, opts.extraFile), '');
  fs.writeFileSync(path.join(shims, 'gofmt'), '#!/bin/sh\necho "gofmt $*" >> "$SHIM_LOG"\nif [ -n "$SHIM_GOFMT_LISTS" ]; then echo needs-format.go; fi\nexit 0\n', { mode: 0o755 });
  fs.writeFileSync(path.join(shims, 'go'), '#!/bin/sh\nline="go $*"\nif [ -n "$GOFLAGS" ]; then line="$line GOFLAGS=$GOFLAGS"; fi\necho "$line" >> "$SHIM_LOG"\nif [ "$1 $2" = "$SHIM_GO_FAILS" ]; then exit 3; fi\nexit 0\n', { mode: 0o755 });
  const env = cleanEnv({
    PATH: `${shims}${path.delimiter}${process.env.PATH}`,
    GOFLAGS: '',
    SHIM_LOG: logFile,
    SHIM_GOFMT_LISTS: opts.gofmtLists ? '1' : '',
    SHIM_GO_FAILS: opts.goFails || '',
  });
  const run = spawnSync('make', opts.args, { cwd: work, env, encoding: 'utf8', timeout: 60000 });
  world.run = {
    command: `make ${opts.args.join(' ')}`,
    cwd: work,
    status: run.status,
    error: run.error ? String(run.error) : '',
    stdout: run.stdout || '',
    stderr: run.stderr || '',
    log: fs.readFileSync(logFile, 'utf8'),
  };
  fs.rmSync(scratch, { recursive: true, force: true });
}

Given(P + 'the repository root', function () {
  assert.ok(fs.existsSync(path.join(root(), 'go.mod')), `${P}go.mod is not in ${root()}`);
});

When(P + 'make -n check is run in the repository root', function () {
  const run = spawnSync('make', ['-n', 'check'], { cwd: root(), env: cleanEnv({}), encoding: 'utf8', timeout: 60000 });
  this.run = { command: 'make -n check', cwd: root(), status: run.status, error: run.error ? String(run.error) : '', stdout: run.stdout || '', stderr: run.stderr || '', log: '' };
});

When(P + 'make -n check is run in a scratch copy that already has a file named check', function () {
  runInScratch(this, { args: ['-n', 'check'], extraFile: 'check' });
});

Then(P + 'it prints exactly these commands in order:', function (doc) {
  const r = this.run;
  assert.strictEqual(r.status, 0, `${P}make exited ${r.status}\n${detail(r)}`);
  assert.deepStrictEqual(lines(r.stdout), lines(doc), `${P}make -n check did not print exactly the expected commands in order\n${detail(r)}`);
});

When(P + 'make check is run in a scratch copy with passing tools', function () {
  runInScratch(this, { args: ['check'] });
});

Then(P + 'it exits 0 after running exactly these tool commands in order:', function (doc) {
  const r = this.run;
  assert.strictEqual(r.status, 0, `${P}make check exited ${r.status}\n${detail(r)}`);
  assert.deepStrictEqual(lines(r.log), lines(doc), `${P}make check ran other tool commands than expected\n${detail(r)}`);
});

When(P + 'make check is run in a scratch copy where the gofmt check fails', function () {
  runInScratch(this, { args: ['check'], gofmtLists: true });
});

When(P + 'make check is run in a scratch copy where go vet fails', function () {
  runInScratch(this, { args: ['check'], goFails: 'vet ./...' });
});

Then(P + 'make exits non-zero after running only these tool commands:', function (doc) {
  const r = this.run;
  assert.notStrictEqual(r.status, null, `${P}make did not finish\n${detail(r)}`);
  assert.notStrictEqual(r.status, 0, `${P}make check exited 0 although a check failed\n${detail(r)}`);
  assert.deepStrictEqual(lines(r.log), lines(doc), `${P}make check did not stop at the first failing command\n${detail(r)}`);
});

When(P + 'README.md is read', function () {
  this.readme = fs.readFileSync(path.join(root(), 'README.md'), 'utf8');
});

Then(P + 'it tells the reader to run `make check` before finishing a change', function () {
  const paragraphs = this.readme.split(/\n\s*\n/);
  const hit = paragraphs.some((p) => p.includes('`make check`') && /\bbefore\b/i.test(p) && /\bchange\b/i.test(p));
  assert.ok(hit, `${P}no paragraph of README.md tells the reader to run \`make check\` before a change is finished`);
});

When(P + '.kogen\\/project.yaml is read', function () {
  this.projectYaml = fs.readFileSync(path.join(root(), '.kogen', 'project.yaml'));
});

Then(P + 'its SHA-256 is {string}', function (expected) {
  const actual = crypto.createHash('sha256').update(this.projectYaml).digest('hex');
  assert.strictEqual(actual, expected, `${P}.kogen/project.yaml differs from the base commit's bytes`);
});
