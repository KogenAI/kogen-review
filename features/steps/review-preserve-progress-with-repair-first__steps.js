const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const slug = 'review-preserve-progress-with-repair-first';
const prefix = slug + ': ';

// Compile one model-free fixture test over the real contract package and return its JSON rows.
function runRows(testName, fixture) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'progress-fixture-'));
  try {
    const overlay = path.join(dir, 'overlay.json');
    const report = path.join(dir, 'rows.jsonl');
    const target = path.resolve('contract', fixture.replace(/\.go\.txt$/, '_acceptance_test.go'));
    const source = path.join(__dirname, slug + '__fixture', fixture);
    fs.writeFileSync(overlay, JSON.stringify({ Replace: { [target]: source } }));
    const command = ['test', '-overlay=' + overlay, '-count=1', '-run', '^' + testName + '$', './contract'];
    const r = spawnSync('go', command, { encoding: 'utf8', timeout: 110000, env: { ...process.env, PPR_REPORT: report } });
    if (r.status !== 0 || !fs.existsSync(report)) {
      throw Error(`go ${command.join(' ')}: ${testName} did not complete or was absent/skipped: ${r.error || ''} ${r.stdout} ${r.stderr}`);
    }
    return fs.readFileSync(report, 'utf8').trim().split('\n').map((line) => JSON.parse(line));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function rowFor(rows, want) {
  const match = rows.filter((r) => ('case' in want ? r.case === want.case : r.n === want.n && r.stall === want.stall));
  assert.equal(match.length, 1, `absent or repeated row for ${JSON.stringify(want)} in ${JSON.stringify(rows)}`);
  return match[0];
}

function verify(rows, wants) {
  for (const want of wants) {
    const row = rowFor(rows, want);
    for (const [key, value] of Object.entries(want)) {
      assert.deepStrictEqual(row[key], value, `${key}: got ${JSON.stringify(row[key])}, expected ${JSON.stringify(value)}; row ${JSON.stringify(row)}`);
    }
  }
}

// A reopened case: the open/restricted mode of each request, the verdict and the stop.
function judgeCase(rows, name, requests, verdict, stop) {
  verify(rows, [{ case: name, requests: requests.split(', '), verdict, ending: stop === 'none' ? '' : stop }]);
}

if (require.main !== module) {
  const { When, Then } = require('@cucumber/cucumber');
  When(prefix + 'the native reviewer runs the pinned-source replay', { timeout: 115000 }, function () {
    this.rows = runRows('TestPinnedProgressReplay', 'replay.go.txt');
  });
  When(prefix + 'the native reviewer reopens saved evidence-only stops', { timeout: 115000 }, function () {
    this.rows = runRows('TestPreserveProgressReopen', 'reopen.go.txt');
  });
  Then(prefix + 'the observed rows include:', function (doc) {
    verify(this.rows, JSON.parse(doc));
  });
  Then(prefix + 'the reopened case {string} has the requests {string}, the verdict {string} and the stop {string}', function (name, requests, verdict, stop) {
    judgeCase(this.rows, name, requests, verdict, stop);
  });
  Then(prefix + 'the reopened case {string} records the boundary reason {string}', function (name, reason) {
    verify(this.rows, [{ case: name, reason }]);
  });
} else {
  // Controls: the judgments accept known-good rows and reject each wrong variant.
  const feature = fs.readFileSync(path.join('.kogen', 'intents', slug, 'acceptance.feature'), 'utf8');
  const wants = [...feature.matchAll(/"""\s*(\[[^\n]+\])\s*"""/g)].flatMap((m) => JSON.parse(m[1]));
  const cases = [
    { case: 'reopen-once', requests: ['open', 'restricted'], verdict: 'approve', ending: '' },
    { case: 'first-resume', requests: ['open'], verdict: 'changes', ending: 'candidate/review_blocked' },
    { case: 'repeat-resume', requests: ['restricted'], verdict: 'changes', ending: 'candidate/review_blocked' },
    { case: 'boundary', requests: ['open', 'open'], verdict: 'changes', ending: 'candidate/review_blocked', reason: 'app.txt is protected by the approved baseline' },
  ];
  const judgeAll = (pinned, reopened) => {
    verify(pinned, wants);
    judgeCase(reopened, 'reopen-once', 'open, restricted', 'approve', 'none');
    judgeCase(reopened, 'first-resume', 'open', 'changes', 'candidate/review_blocked');
    judgeCase(reopened, 'repeat-resume', 'restricted', 'changes', 'candidate/review_blocked');
    judgeCase(reopened, 'boundary', 'open, open', 'changes', 'candidate/review_blocked');
    verify(reopened, [{ case: 'boundary', reason: 'app.txt is protected by the approved baseline' }]);
  };
  try {
    assert.ok(wants.length >= 4, 'expectations unavailable');
    if (process.argv[2] === '--control' && process.argv[3] === 'good') {
      judgeAll(structuredClone(wants), structuredClone(cases));
      console.log('accepted expected rows');
    } else if (process.argv[2] === '--control' && process.argv[3] === 'bad') {
      const mutate = (v) => (Array.isArray(v) ? [...v, 'open'] : typeof v === 'number' ? v - 1 : typeof v === 'boolean' ? !v : v + 'x');
      for (const [i, want] of wants.entries()) {
        for (const key of Object.keys(want).filter((k) => !['n', 'stall'].includes(k))) {
          const bad = structuredClone(wants);
          bad[i][key] = mutate(bad[i][key]);
          let rejected = false;
          try { judgeAll(bad, structuredClone(cases)); } catch (e) { rejected = true; }
          if (!rejected) throw Error(`accepted corrupt pinned ${key}`);
        }
      }
      for (const [i, c] of cases.entries()) {
        for (const key of Object.keys(c).filter((k) => k !== 'case')) {
          const bad = structuredClone(cases);
          bad[i][key] = mutate(bad[i][key]);
          let rejected = false;
          try { judgeAll(structuredClone(wants), bad); } catch (e) { rejected = true; }
          if (!rejected) throw Error(`accepted corrupt ${c.case} ${key}`);
        }
        // too much (an extra open request) and too little (no open request) are both rejected
        for (const requests of [[...c.requests, 'open'], c.requests.slice(1)]) {
          const bad = structuredClone(cases);
          bad[i].requests = requests;
          let rejected = false;
          try { judgeAll(structuredClone(wants), bad); } catch (e) { rejected = true; }
          if (!rejected) throw Error(`accepted ${c.case} requests ${requests}`);
        }
      }
      console.log('rejected corrupted rows');
      process.exitCode = 1;
    } else {
      throw Error('usage: <this file> --control good|bad');
    }
  } catch (e) {
    console.error(e.message);
    process.exitCode = 2;
  }
}
