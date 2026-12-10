'use strict';
// Acceptance of kogen-review-reads-principles. The Review scenarios write a Go test of package
// contract (zz_knowledge_driver_test.go, written by this step, not by the Build) into a disposable
// copy of the checkout and run it with `go test`. The test reuses the contract suite's scripted Env
// and temporary Git candidate, writes the files the scenario names under the candidate's
// .kogen/local/knowledge folder, runs one scripted native review with a fake provider and writes
// what the provider received as JSON. It imports nothing the Build adds, so it compiles and runs on
// the unchanged tree. The last scenario runs the real make check in the checkout and then the Go
// knowledge tests, which it finds at run time.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {Given, When, Then} = require('@cucumber/cucumber');

const prefix = 'kogen-review-reads-principles: ';
const TEST = 'TestZZKnowledgeDriver';

const DRIVER = String.raw`package contract

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"github.com/KogenAI/kogen-review/review"
)

// TestZZKnowledgeDriver runs one scripted native review and writes what the provider received.
func TestZZKnowledgeDriver(t *testing.T) {
	var spec struct {
		Intent string
		Files  map[string]string
	}
	raw, err := os.ReadFile(os.Getenv("ZZ_KNOWLEDGE_SPEC"))
	if err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(raw, &spec); err != nil {
		t.Fatal(err)
	}
	in, h := newReview(t)
	in.Intent.Text = spec.Intent
	for name, text := range spec.Files {
		writeFile(t, filepath.Join(in.Candidate.Root, ".kogen", "local", "knowledge", name), text)
	}
	h.answers = append(h.answers, submitReview("{\"verdict\":\"approve\",\"findings\":[]}"))
	res, err := review.Independent{}.Review(context.Background(), in, h)
	obs := map[string]any{"verdict": res.Record.Verdict, "error": "", "inputs": [][]any{}}
	if err != nil {
		obs["error"] = err.Error()
	}
	inputs := [][]any{}
	for _, r := range h.requests {
		inputs = append(inputs, r.Input)
	}
	obs["inputs"] = inputs
	out, err := json.Marshal(obs)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(os.Getenv("ZZ_KNOWLEDGE_OUT"), out, 0o644); err != nil {
		t.Fatal(err)
	}
}
`;

function copyCheckout(dir) {
  const root = process.cwd();
  const files = spawnSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], {cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024});
  assert.equal(files.status, 0, files.stderr);
  for (const file of new Set(files.stdout.split('\0').filter(Boolean))) {
    const src = path.join(root, file);
    if (!fs.existsSync(src) || !fs.statSync(src).isFile()) continue;
    const dest = path.join(dir, file);
    fs.mkdirSync(path.dirname(dest), {recursive: true});
    fs.copyFileSync(src, dest);
  }
}

function strings(value, out) {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => strings(v, out));
  else if (value && typeof value === 'object') Object.values(value).forEach((v) => strings(v, out));
  return out;
}

// Runs the scripted review of one case and keeps what the provider received in this.review.
function runReview(world, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'review-knowledge-'));
  try {
    copyCheckout(dir);
    fs.writeFileSync(path.join(dir, 'contract', 'zz_knowledge_driver_test.go'), DRIVER);
    const spec = path.join(dir, 'spec.json');
    const output = path.join(dir, 'observed.json');
    fs.writeFileSync(spec, JSON.stringify({Intent: world.intent, Files: files}));
    const run = spawnSync('go', ['test', '-v', './contract', '-run', `^${TEST}$`, '-count=1'], {
      cwd: dir, encoding: 'utf8', timeout: 110000,
      env: {...process.env, GOFLAGS: '-trimpath', ZZ_KNOWLEDGE_SPEC: spec, ZZ_KNOWLEDGE_OUT: output},
    });
    const ran = `go test -v ./contract -run ^${TEST}$ -count=1: status ${run.status} ${run.error || ''}\n${run.stdout}\n${run.stderr}`;
    assert.equal(run.status, 0, `the review driver failed\n${ran}`);
    assert.match(run.stdout, new RegExp(`--- PASS: ${TEST} `), `the review driver did not report a pass\n${ran}`);
    const observed = JSON.parse(fs.readFileSync(output, 'utf8'));
    world.review = {
      files, ran,
      verdict: observed.verdict, error: observed.error,
      text: strings(observed.inputs, []).join('\n'),
      requests: observed.inputs.length,
    };
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
}

function shown(world) {
  return `provider received ${world.review.requests} request(s); review error: ${JSON.stringify(world.review.error)}; input:\n${world.review.text}`;
}

Given(prefix + 'the approved Intent reads:', function (doc) {
  this.intent = doc;
});

When(prefix + 'Review runs with a fake provider on a repository whose knowledge folder holds these files:', {timeout: 120000}, function (table) {
  const files = {};
  for (const row of table.hashes()) files[row.file] = row.text.replace(/\\n/g, '\n');
  runReview(this, files);
});

When(prefix + 'Review runs with a fake provider on a repository without a knowledge folder', {timeout: 120000}, function () {
  runReview(this, {});
});

Then(prefix + 'the review completes with the verdict {string}', function (verdict) {
  assert.equal(this.review.error, '', `the review stopped with an error\n${shown(this)}`);
  assert.equal(this.review.verdict, verdict, `the review verdict\n${shown(this)}`);
  assert.equal(this.review.requests, 1, `the provider requests\n${shown(this)}`);
});

Then(prefix + 'the provider input puts a heading naming the knowledge for the Review phase before the full text of {string}', function (name) {
  const text = this.review.files[name];
  assert.ok(text, `the scenario wrote no ${name}`);
  const first = text.split('\n')[0];
  const at = this.review.text.indexOf(first);
  assert.ok(at >= 0, `the provider input lacks the text of ${name}\n${shown(this)}`);
  const lines = this.review.text.slice(0, at).split('\n').map((l) => l.trim()).filter((l) => l !== '');
  const heading = lines.length ? lines[lines.length - 1] : '';
  assert.ok(/knowledge/i.test(heading) && /review/i.test(heading), `the line before the text of ${name} is ${JSON.stringify(heading)}, not a heading that names the knowledge for the Review phase\n${shown(this)}`);
});

Then(prefix + 'the provider input contains the full text of {string}', function (name) {
  const text = this.review.files[name];
  assert.ok(text, `the scenario wrote no ${name}`);
  assert.ok(this.review.text.includes(text), `the provider input lacks the full text of ${name}: ${JSON.stringify(text)}\n${shown(this)}`);
});

Then(prefix + 'the provider input contains the Intent', function () {
  assert.ok(this.review.text.includes(this.intent), `the provider input lacks the Intent\n${shown(this)}`);
});

Then(prefix + 'the provider input contains no knowledge heading', function () {
  assert.ok(!/knowledge/i.test(this.review.text), `the provider input mentions knowledge although no review.md exists\n${shown(this)}`);
});

Then(prefix + 'the provider input does not contain the text of {string}', function (name) {
  const text = this.review.files[name];
  assert.ok(text, `the scenario wrote no ${name}`);
  const marker = text.split(':')[0];
  assert.ok(!this.review.text.includes(marker), `the provider input carries ${marker} from ${name}\n${shown(this)}`);
  assert.ok(!this.review.text.includes(text), `the provider input carries the text of ${name}\n${shown(this)}`);
});

When(prefix + 'make check is run in the repository', {timeout: 120000}, function () {
  const env = {...process.env};
  delete env.MAKEFLAGS;
  delete env.MAKELEVEL;
  delete env.MFLAGS;
  const run = spawnSync('make', ['check'], {cwd: process.cwd(), env, encoding: 'utf8', timeout: 110000, maxBuffer: 64 * 1024 * 1024});
  this.make = {status: run.status, error: run.error ? String(run.error) : '', out: `${run.stdout || ''}${run.stderr || ''}`};
});

Then(prefix + 'make check exits zero', function () {
  assert.equal(this.make.status, 0, `make check exited ${this.make.status} ${this.make.error}\n${this.make.out}`);
});

Then(prefix + 'make check prints no failing check', function () {
  const lines = this.make.out.split('\n');
  const failing = lines.filter((l) => l.startsWith('FAIL ') || l.startsWith('== FAIL '));
  assert.deepEqual(failing, [], `make check printed failing checks\n${this.make.out}`);
  const from = lines.indexOf('check summary:');
  assert.ok(from >= 0, `make check printed no "check summary:" line\n${this.make.out}`);
  const passes = lines.slice(from + 1).filter((l) => l.startsWith('PASS '));
  const expected = fs.readFileSync(path.join(process.cwd(), 'scripts', 'check.commands'), 'utf8').split('\n').filter((l) => l.trim() !== '').length;
  assert.equal(passes.length, expected, `make check passed ${passes.length} of ${expected} checks\n${this.make.out}`);
});

function walkTests(dir, out) {
  for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
    if (entry.isDirectory()) {
      if (['.git', '.kogen', 'node_modules'].includes(entry.name)) continue;
      walkTests(path.join(dir, entry.name), out);
    } else if (entry.name.endsWith('_test.go')) {
      out.push(path.join(dir, entry.name));
    }
  }
  return out;
}

// The Go test functions of the test files that mention review.md, shape.md and build.md and whose
// name or body mentions knowledge: found at run time, so acceptance names no test of the Build.
Then(prefix + 'the Go tests for the knowledge files all pass and name review.md, shape.md and build.md', {timeout: 120000}, function () {
  const root = process.cwd();
  const byDir = new Map();
  for (const file of walkTests(root, [])) {
    const text = fs.readFileSync(file, 'utf8');
    if (!['review.md', 'shape.md', 'build.md'].every((name) => text.includes(name))) continue;
    const starts = [...text.matchAll(/^func (\w+)\(/gm)];
    starts.forEach((m, k) => {
      if (!m[1].startsWith('Test')) return;
      const body = text.slice(m.index, k + 1 < starts.length ? starts[k + 1].index : text.length);
      if (!/knowledge/i.test(m[1]) && !/knowledge/i.test(body)) return;
      const dir = path.relative(root, path.dirname(file)) || '.';
      byDir.set(dir, [...(byDir.get(dir) || []), m[1]]);
    });
  }
  assert.ok(byDir.size > 0, 'no Go test function about the knowledge files exists in a *_test.go file that mentions review.md, shape.md and build.md');
  for (const [dir, names] of byDir) {
    const filter = `^(${names.join('|')})$`;
    const run = spawnSync('go', ['test', '-v', '-count=1', `./${dir}`, '-run', filter], {cwd: root, encoding: 'utf8', timeout: 110000, maxBuffer: 64 * 1024 * 1024});
    const ran = `go test -v -count=1 ./${dir} -run ${filter}: status ${run.status} ${run.error || ''}\n${run.stdout}\n${run.stderr}`;
    assert.equal(run.status, 0, `the knowledge tests failed\n${ran}`);
    for (const n of names) assert.match(run.stdout, new RegExp(`--- PASS: ${n} `), `the test ${n} did not report a pass\n${ran}`);
  }
});
