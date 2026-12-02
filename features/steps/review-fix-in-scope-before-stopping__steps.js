'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const slug = 'review-fix-in-scope-before-stopping';
const test = 'TestBrandRepairJourney';
const feature = `.kogen/intents/${slug}/acceptance.feature`;
function run(proof) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'brand-review-'));
  try {
    const root = process.cwd();
    const replace = {[path.join(root,'contract/zz_brand_test.go')]:path.join(__dirname,slug+'__driver/brand_test.go.txt')};
    function exec(cmd,args,opts={}) {
      const r = spawnSync(cmd,args,{encoding:'utf8',...opts});
      assert.equal(r.status,0,`${test} in ./contract: ${cmd} ${args.join(' ')}: ${r.error || ''}\n${r.stdout}${r.stderr}`);
      return r.stdout;
    }
    if (proof) {
      const controls = JSON.parse(fs.readFileSync(`.kogen/intents/${slug}/controls.json`));
      const maps = [controls.correct.files];
      if (proof==='bad') maps.push(controls.wrong[0].files);
      for (const files of maps) for (const [file,item] of Object.entries(files)) {
        if (!replace[path.join(root,file)]) {
          const dest=path.join(dir,file);fs.mkdirSync(path.dirname(dest),{recursive:true});
          fs.writeFileSync(dest,exec('git',['show','HEAD:'+file]));replace[path.join(root,file)]=dest;
        }
        exec('patch',['--batch','-p1'],{cwd:dir,input:item.patch});
      }
    }
    const overlay=path.join(dir,'overlay.json'), output=path.join(dir,'journey.json');
    fs.writeFileSync(overlay,JSON.stringify({Replace:replace}));
    exec('go',['test','-count=1','-overlay',overlay,'-run',`^${test}$`,'./contract'],{env:{...process.env,BRAND_RESULT:output}});
    assert.ok(fs.existsSync(output),`${test} in ./contract absent, skipped or ran zero times: no journey report`);
    return JSON.parse(fs.readFileSync(output));
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
}
function repaired(r) {
  assert.equal(r.error,'',`repair did not complete: ${r.error}`);assert.ok(r.proposed && r.checked,'findings submitted before scoped edit and successful focused check');
  assert.equal(r.verdict,'approve');assert.ok(r.green);assert.ok(r.verified && r.initial !== r.verified,'fresh verification of changed contents');
  for(const tree of [r.judged,r.retained,r.pass,r.expected]) assert.equal(tree,r.verified,'reviewed green repaired tree');
}
function committed(r) {
  assert.equal(r.before,r.start,'Review did not commit');assert.ok(r.landed && r.after!==r.start,'caller landed a commit');assert.equal(r.parent,r.start);assert.equal(r.landed,r.verified,'commit of the verified repair');
}
function stopped(r,message) {
  assert.equal(r.reason,'review_blocked',r.error);assert.equal(r.verdict,'changes');assert.deepEqual(r.lines,['review: identity.html:1: '+message]);assert.equal(r.savedReason,message);
  for(const tree of [r.retained,r.checkpoint,r.judged]) assert.equal(tree,r.initial,'candidate preserved');assert.equal(r.before,r.start);assert.equal(r.after,r.start);assert.ok(r.resumed,'exact checkpoint reopened under same constraint');
}
function interrupted(r, kind) {
  if(kind==='provider') assert.equal(r.error,'provider unavailable during Brand Identity diagnosis');
  else {assert.equal(r.reason,'review_invalid',r.error);assert.match((r.problems||[]).join(' '),/repeat|stalled|progress/i);}
  assert.equal(r.retained,r.initial);assert.equal(r.after,r.start);assert.ok(r.resumed,'repair resumed on the original candidate');
}
if(require.main===module) {
  const mode=process.argv[2], all=run(mode);
  const reasons=[...fs.readFileSync(feature,'utf8').matchAll(/with blocker "([^"]+)"/g)].map(m=>m[1]);
  stopped(all.scope,reasons[0]);stopped(all.protected,reasons[1]);
  interrupted(all.stall,'stall');interrupted(all.provider,'provider');
  if(mode==='bad') {
    assert.equal(all.repair.reason,'review_blocked','wrong implementation reached findings-only stop');
    assert.throws(()=>repaired(all.repair));console.log('rejected findings-only stop');process.exitCode=1;
  } else {
    repaired(all.repair);committed(all.repair);
    assert.throws(()=>committed({...all.repair,landed:all.repair.initial}));
    assert.throws(()=>repaired({...all.repair,pass:all.repair.initial}));
    assert.throws(()=>stopped({...all.scope,checkpoint:''},reasons[0]));console.log('verified native repair, commit and resumable stops');
  }
} else {
  const {When,Then}=require('@cucumber/cucumber');let observed;
  When(slug+': the native reviewer examines the {string} candidate past twelve working requests',{timeout:120000},function(mode){observed ||= run();this.brand=observed[mode];});
  Then(slug+': a findings-only changes submission is followed by a checked repair and an approval of the newly verified tree',function(){repaired(this.brand);});
  Then(slug+': the native commit lands exactly that tree on the original start',function(){committed(this.brand);});
  Then(slug+': the {string} stop preserves its reason and checkout and the saved review can finish a repair',function(kind){interrupted(this.brand,kind);});
  Then(slug+': Review stops resumably on the unchanged candidate with blocker {string}',function(message){stopped(this.brand,message);});
}
