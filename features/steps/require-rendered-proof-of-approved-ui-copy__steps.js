'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const prefix = 'require-rendered-proof-of-approved-ui-copy: ';
const driver = './features/steps/require-rendered-proof-of-approved-ui-copy__driver';
const root = path.resolve(__dirname, '../..');
const buildTimeoutMs = 85000;
const fixtureTimeoutMs = 15000;

function runFixture(fixture) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'locked-copy-driver-'));
  try {
    const binary = path.join(dir, 'fixture');
    const env = {...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1'};
    for (const key of Object.keys(env)) {
      if (key.startsWith('GIT_') && key !== 'GIT_CONFIG_GLOBAL' && key !== 'GIT_CONFIG_NOSYSTEM') delete env[key];
    }
    const build = spawnSync('go', ['build', '-mod=readonly', '-o', binary, driver], {
      cwd: root, env, encoding: 'utf8', timeout: buildTimeoutMs,
    });
    assert.strictEqual(build.status, 0, `building Review fixture (${driver}): ${build.error || ''}\n${build.stdout}\n${build.stderr}`);
    const run = spawnSync(binary, [], {env, input: JSON.stringify(fixture), encoding: 'utf8', timeout: fixtureTimeoutMs});
    assert.strictEqual(run.status, 0, `running Review fixture (${driver}): ${run.error || ''}\n${run.stdout}\n${run.stderr}`);
    return JSON.parse(run.stdout);
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
}

function observe(result, submissions, {requirement, guidance} = {}) {
  assert.ok(result.tree, 'fixture must identify the saved Git tree');
  assert.deepStrictEqual(result.observations.map(o => o.label), submissions.map(s => s.label), 'one result per submitted attempt in order');
  for (const [i, o] of result.observations.entries()) {
    const at = o.label;
    if (!requirement) {
      assert.strictEqual(o.stop, '', `${at}: Review should complete without a stop: ${JSON.stringify(o.problems)}`);
      assert.strictEqual(o.verdict, 'approve', `${at}: Review should approve`);
      assert.strictEqual(o.approved_tree, result.tree, `${at}: approval must bind the saved tree`);
      assert.deepStrictEqual(o.problems, [], `${at}: no refusal problems`);
      assert.deepStrictEqual(o.requirements, submissions[i].requirements, `${at}: the review record must retain the cited evidence and rendered facts`);
    } else {
      assert.ok(o.verdict !== 'approve', `${at}: Review must not approve without matching rendered facts for ${requirement}`);
      assert.strictEqual(o.approved_tree, '', `${at}: no tree should be approved`);
      assert.strictEqual(o.stop, 'candidate/review_invalid', `${at}: repeated insufficient submissions must end as an invalid verdict`);
      const problems = o.problems.filter(p => p.includes(requirement));
      assert.ok(problems.length, `${at}: expected a problem naming ${requirement}; got ${JSON.stringify(o.problems)}`);
      const subject = guidance === 'missing' ? /\b(row|requirement|evidence)\b/i : /\b(rendered|visible|accessible|observation)\b/i;
      const action = /\b(add|include|submit|record|keep|observe|provide|supply|cite|must|needs?|requires?)\b/i;
      assert.ok(problems.some(p => action.test(p) && subject.test(p)), `${at}: the problem naming ${requirement} must tell the reviewer what to provide: ${JSON.stringify(problems)}`);
    }
  }
}

function control(mode) {
  const tree = 'fixture-tree';
  const requirement = 'fixture-lock';
  const complete = {requirement, evidence: 'acceptance', ref: 'Fixture passes', met: true,
    rendered: {surface: 'Fixture dialog', copy: 'Confirm', role: 'button', name: 'Confirm'}
  };
  const positive = [{label: 'complete', requirements: [complete]}];
  const accepted = {label: 'complete', verdict: 'approve', approved_tree: tree, stop: '', problems: [], requirements: [complete]};
  const negative = [{label: 'incomplete', requirements: [{requirement, evidence: 'acceptance', ref: 'Fixture passes', met: true}]}];
  const rejected = {label: 'incomplete', verdict: '', approved_tree: '', stop: 'candidate/review_invalid',
    problems: [`Locked copy ${requirement}: record rendered facts in its evidence row`], requirements: null};
  const check = (o, rows, expected) => observe({tree, observations: [o]}, rows, expected);
  const rendered = {requirement, guidance: 'rendered'};
  if (mode === 'good') {
    check(accepted, positive);
    check(rejected, negative, rendered);
    check({...rejected, problems: [`Locked copy ${requirement}: include a requirements row`]}, negative, {requirement, guidance: 'missing'});
    assert.throws(() => check({...accepted, requirements: negative[0].requirements}, positive), /must retain/);
    assert.throws(() => check({...rejected, approved_tree: tree}, negative, rendered), /no tree/);
    assert.throws(() => check({...rejected, problems: ['Record rendered facts']}, negative, rendered), /expected a problem naming/);
    assert.throws(() => check({...rejected, problems: [requirement]}, negative, rendered), /must tell/);
    console.log('locked-copy observer accepted correct approval and actionable refusal');
  } else {
    assert.strictEqual(mode, 'bad');
    try {
      check({...accepted, label: 'incomplete', requirements: negative[0].requirements}, negative, rendered);
    } catch (e) {
      assert.strictEqual(e.code, 'ERR_ASSERTION');
      assert.match(e.message, /Review must not approve/);
      console.log('locked-copy observer refused generic green approval');
      process.exitCode = 1;
      return;
    }
    assert.ok(false, 'observer incorrectly accepted generic green approval');
  }
}

function attempt(label, ...requirements) {
  return {label, requirements};
}

function execute(world, submissions) {
  world.submissions = submissions;
  world.result = runFixture({intent: world.intent, scenario: world.scenario, submissions});
}

function changeFirstCharacter(text) {
  return text[0].toLowerCase() + text.slice(1);
}

if (require.main === module) {
  assert.strictEqual(process.argv[2], '--control');
  control(process.argv[3]);
} else {
  const {Given, When, Then} = require('@cucumber/cucumber');
  const timing = {timeout: buildTimeoutMs + fixtureTimeoutMs + 10000};
  Given(prefix + 'a saved candidate with a passing acceptance scenario and an approved locked copy obligation', function () {
    const slug = 'preferences';
    const requirement = `copy-${slug}-save`;
    const ordinary = `store-${slug}`;
    const copy = 'Save changes';
    this.scenario = `Render ${slug}`;
    this.declaration = {requirement, surface: `${slug} form: save action`, copy, role: 'button', name: copy};
    this.prose = `# Preferences fixture\n\n${requirement}: Show the approved label.\n${ordinary}: Persist the settings.\n`;
    this.intent = this.prose + '\n```kogen-locked-copy\n' + JSON.stringify([this.declaration]) + '\n```\n';
    this.green = {requirement, evidence: 'acceptance', ref: this.scenario, met: true};
    this.ordinary = {...this.green, requirement: ordinary};
  });
  Given(prefix + 'the approved Intent has no locked copy declaration', function () {
    this.intent = this.prose;
  });
  When(prefix + 'the reviewer submits exact rendered facts and an ordinary evidence row', timing, function () {
    const {requirement, ...rendered} = this.declaration;
    execute(this, [attempt('complete rendered row', {...this.green, rendered}, this.ordinary)]);
  });
  When(prefix + 'the reviewer submits only passing acceptance or incomplete or misplaced rendered facts', timing, function () {
    const {surface, copy, role, name} = this.declaration;
    const withFacts = (label, rendered) => attempt(label, {...this.green, rendered});
    execute(this, [
      attempt('green acceptance only', this.green),
      withFacts('copy but no accessible role', {surface, copy, name}),
      withFacts('copy but no accessible name', {surface, copy, role}),
      withFacts('wrong accessible role', {surface, copy, role: 'link', name}),
      withFacts('wrong accessible name', {surface, copy, role, name: changeFirstCharacter(name)}),
      withFacts('right facts at a different surface', {surface: `another ${surface}`, copy, role, name}),
    ]);
  });
  When(prefix + 'the reviewer submits approval without a row for the locked obligation', timing, function () {
    execute(this, [
      attempt('only the ordinary row', this.ordinary),
      {label: 'no requirements member'},
      {label: 'null requirements', requirements: null},
      attempt('empty requirements'),
    ]);
  });
  When(prefix + 'the reviewer submits rendered facts with a one-character visible copy difference', timing, function () {
    const {requirement, ...rendered} = this.declaration;
    rendered.copy = changeFirstCharacter(rendered.copy);
    execute(this, [attempt('one changed character in visible copy only', {...this.green, rendered})]);
  });
  When(prefix + 'the reviewer submits the same passing acceptance row without rendered facts', timing, function () {
    execute(this, [attempt('green acceptance only', this.green)]);
  });
  Then(prefix + 'Review approves on the saved tree and retains the submitted evidence rows', function () {
    observe(this.result, this.submissions);
  });
  Then(prefix + 'Review refuses every attempt with guidance for rendered evidence naming the obligation', function () {
    observe(this.result, this.submissions, {requirement: this.declaration.requirement, guidance: 'rendered'});
  });
  Then(prefix + 'Review refuses every attempt with guidance for a missing row naming the obligation', function () {
    observe(this.result, this.submissions, {requirement: this.declaration.requirement, guidance: 'missing'});
  });
}
