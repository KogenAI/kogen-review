'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { Then } = require('@cucumber/cucumber');

const prefix = 'review-kogen-loop-budget-upgrade-v2: ';
const slug = 'review-kogen-loop-budget-upgrade-v2';
const root = () => process.cwd();
const read = (rel) => fs.readFileSync(path.join(root(), rel), 'utf8');

function run(command, label) {
  const r = spawnSync('sh', ['-c', command], { cwd: root(), encoding: 'utf8', timeout: 110000, env: { ...process.env, GOFLAGS: '-trimpath' } });
  assert.equal(r.status, 0, `${label}: \`${command}\` exited ${r.status} (signal ${r.signal})\n${r.stdout}${r.stderr}`);
}

function goFiles(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) {
      if (['.git', '.kogen', 'features', 'node_modules'].includes(e.name)) continue;
      goFiles(path.join(dir, e.name), out);
    } else if (e.name.endsWith('.go')) {
      out.push(path.join(dir, e.name));
    }
  }
  return out;
}

Then(prefix + 'go.mod and go.sum pin kogen-loop to {string}', function (version) {
  const mod = read('go.mod');
  const sum = read('go.sum');
  const modLines = mod.split('\n').filter((l) => l.includes('github.com/KogenAI/kogen-loop '));
  assert.equal(modLines.length, 1, `go.mod must name kogen-loop once, got: ${JSON.stringify(modLines)}`);
  assert.match(modLines[0], new RegExp(`^\\s*(require\\s+)?github\\.com/KogenAI/kogen-loop ${version.replace(/\./g, '\\.')}$`), `go.mod kogen-loop line: ${modLines[0]}`);
  const sumLines = sum.split('\n').filter((l) => l.startsWith('github.com/KogenAI/kogen-loop '));
  assert.equal(sumLines.length, 2, `go.sum must hold exactly the module and go.mod hashes of the pinned kogen-loop version, got: ${JSON.stringify(sumLines)}`);
  assert.ok(sumLines.some((l) => new RegExp(`^github\\.com/KogenAI/kogen-loop ${version.replace(/\./g, '\\.')} h1:\\S+$`).test(l)), `go.sum has no module hash for ${version}`);
  assert.ok(sumLines.some((l) => new RegExp(`^github\\.com/KogenAI/kogen-loop ${version.replace(/\./g, '\\.')}/go\\.mod h1:\\S+$`).test(l)), `go.sum has no go.mod hash for ${version}`);
});

Then(prefix + 'review\\/parts.go imports kogen-loop provider and sets reviewCeiling to provider.DefaultInputBudgetBytes', function () {
  const r = spawnSync('go', ['doc', '-u', './review', 'reviewCeiling'], { cwd: root(), encoding: 'utf8', timeout: 110000 });
  assert.equal(r.status, 0, `go doc -u ./review reviewCeiling exited ${r.status}\n${r.stdout}${r.stderr}`);
  const declaration = r.stdout.split('\n').find((l) => l.startsWith('const reviewCeiling'));
  assert.strictEqual(declaration, 'const reviewCeiling = provider.DefaultInputBudgetBytes');
  const src = read('review/parts.go');
  const imports = src.split('\n').filter((l) => /^\s*([A-Za-z_.]+\s+)?"github\.com\/KogenAI\/kogen-loop\//.test(l)).map((l) => l.trim());
  assert.deepStrictEqual(imports, ['"github.com/KogenAI/kogen-loop/provider"']);
});

Then(prefix + 'no Go file outside .kogen and features references tools.InputBudgetBytes', function () {
  const hits = goFiles(root(), []).filter((f) => fs.readFileSync(f, 'utf8').includes('tools.InputBudgetBytes')).map((f) => path.relative(root(), f));
  assert.deepEqual(hits, [], `Go files referencing tools.InputBudgetBytes: ${hits.join(', ')}`);
});

Then(prefix + 'the consumes kogen-loop files reference provider.DefaultInputBudgetBytes instead of tools.InputBudgetBytes', function () {
  for (const rel of ['api_test.go', 'tools_test.go', 'provider_test.go', 'README.md']) {
    const text = read(`consumes/kogen-loop/${rel}`);
    assert.ok(text.includes('provider.DefaultInputBudgetBytes'), `consumes/kogen-loop/${rel} does not reference provider.DefaultInputBudgetBytes`);
    assert.ok(!text.includes('tools.InputBudgetBytes'), `consumes/kogen-loop/${rel} still references tools.InputBudgetBytes`);
  }
});

Then(prefix + 'existing intents and step files are untouched', function () {
  const git = (args) => {
    const r = spawnSync('git', args, { cwd: root(), encoding: 'utf8' });
    assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
    return r.stdout.split('\n').filter((l) => l && !l.includes(slug));
  };
  const changed = [
    ...git(['diff', '--name-only', 'HEAD', '--', '.kogen/intents', 'features/steps']),
    ...git(['ls-files', '--others', '--exclude-standard', '--', '.kogen/intents', 'features/steps']),
  ];
  assert.deepEqual(changed, [], `paths under .kogen/intents or features/steps changed: ${changed.join(', ')}`);
});

Then(prefix + 'the compile check passes', function () {
  run('go build ./...', 'compile');
});

Then(prefix + 'the vet check passes', function () {
  run('go vet ./...', 'vet');
});

Then(prefix + 'the format check passes', function () {
  run('test -z "$(gofmt -l .)"', 'format');
});

Then(prefix + 'the consumes kogen-loop tests pass', function () {
  run('go test ./consumes/kogen-loop/', 'consumes kogen-loop tests');
});
