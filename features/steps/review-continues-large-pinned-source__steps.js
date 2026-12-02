const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const check = require('./review-continues-large-pinned-source__fixture/observe.cjs');
const slug = 'review-continues-large-pinned-source';
function runRows(proof) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pinned-replay-'));
  try {
    const overlay = path.join(dir, 'overlay.json');
    const report = path.join(dir, 'replay.jsonl');
    const replace = {[path.resolve('contract/moving_acceptance_test.go')]: path.join(__dirname, slug+'__fixture/replay.go.txt')};
    if (proof) {
      const controls = JSON.parse(fs.readFileSync(path.join('.kogen','intents',slug,'controls.json')));
      for (const [file, {patch}] of Object.entries(controls.correct.files)) {
        const src = path.resolve(file), dst = path.join(dir,file);
        fs.mkdirSync(path.dirname(dst), {recursive:true}); fs.copyFileSync(src,dst);
        const r = spawnSync('git',['apply','-'],{cwd:dir,input:patch,encoding:'utf8'});
        if (r.status !== 0) throw Error(`proof overlay: ${r.stderr}`);
        replace[src] = dst;
      }
    }
    fs.writeFileSync(overlay, JSON.stringify({Replace:replace}));
    const command = ['test','-overlay='+overlay,'-count=1','-run','^TestMovingPinnedFixture$','./contract'];
    const r = spawnSync('go',command,{encoding:'utf8',timeout:110000,env:{...process.env,MOVING_REPORT:report}});
    if (r.status !== 0 || !fs.existsSync(report)) throw Error(`go ${command.join(' ')}: TestMovingPinnedFixture did not complete or was absent/skipped: ${r.error || ''} ${r.stdout} ${r.stderr}`);
    return fs.readFileSync(report,'utf8').trim().split('\n').map(line => JSON.parse(line));
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
}
function verify(rows, wants) {
  for (const want of wants) {
    const match = rows.filter(r => r.n === want.n && r.stall === want.stall);
    if (match.length !== 1) throw Error(`TestMovingPinnedFixture ./contract: absent or repeated result for ${JSON.stringify(want)}`);
    check(match[0],want);
  }
}
if (require.main !== module) {
  const {When,Then} = require('@cucumber/cucumber');
  When('review-continues-large-pinned-source: the native reviewer runs the pinned-source replay',{timeout:115000},function () { this.rows = runRows(false); });
  Then('review-continues-large-pinned-source: the observed replay rows include:',function (doc) { verify(this.rows,JSON.parse(doc)); });
} else {
  // Qualify the same final observer against actual fixture results. Change each
  // behavioral observation in isolation; a missing-feature failure cannot mask it.
  try {
    const rows = runRows(true);
    const feature = fs.readFileSync(path.join('.kogen','intents',slug,'acceptance.feature'),'utf8');
    const wants = [...feature.matchAll(/"""\s*(\[[^\n]+\])\s*"""/g)].flatMap(m => JSON.parse(m[1]));
    if (wants.length !== 4) throw Error('proof expectations unavailable');
    verify(rows,wants);
    if (process.argv[2] === 'good') console.log('accepted actual pinned replay');
    else if (process.argv[2] === 'bad') {
      for (const want of wants) for (const key of Object.keys(want).filter(k => !['n','stall'].includes(k))) {
        const bad = structuredClone(rows); const row = bad.find(r => r.n===want.n && r.stall===want.stall);
        const k = key==='maxPost'?'post':key;
        row[k] = key==='maxPost'?want[key]+1:typeof row[k]==='number'?row[k]-1:typeof row[k]==='boolean'?!row[k]:'wrong';
        try { verify(bad,wants); } catch (e) { if (e.message.startsWith(k+':') || (k==='post' && e.message.startsWith('post-target requests:'))) continue; throw e; }
        throw Error(`accepted corrupt ${k}`);
      }
      console.log('rejected independent replay corruptions'); process.exitCode=1;
    } else throw Error('unknown proof case');
  } catch (e) { console.error(e.message); process.exitCode=2; }
}
