const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const slug = 'review-recorded-probe-references';
const fixture = 'TestRecordedReferenceJourney';
let temp, binary;
function run(kind) {
  if (!binary) {
    temp = fs.mkdtempSync(path.join(os.tmpdir(), 'native-review-'));
    process.once('exit', () => fs.rmSync(temp, {recursive:true, force:true}));
    const overlay = path.join(temp, 'overlay.json');
    fs.writeFileSync(overlay, JSON.stringify({Replace:{[path.resolve('contract/zz_ref_test.go')]:path.join(__dirname, slug+'__driver/fixture_test.go.txt')}}));
    binary = path.join(temp,'review.test');
    const c = spawnSync('go',['test','-c','-overlay',overlay,'-o',binary,'./contract'],{encoding:'utf8',timeout:100000});
    assert.ok(!c.error && c.status===0, `go test -c ./contract for ${fixture}: ${c.error || c.stderr}`);
  }
  const report = path.join(temp, kind+'.json'); fs.rmSync(report,{force:true});
  const r = spawnSync(binary,['-test.run','^'+fixture+'$','-test.v'],{env:{...process.env,REF_CASE:kind,REF_REPORT:report},encoding:'utf8',timeout:15000});
  assert.ok(!r.error && r.status===0 && r.stdout.includes('--- PASS: '+fixture+' (') && fs.existsSync(report), `./contract ${fixture} (${kind}) did not run and pass with report: ${r.error || r.stdout+r.stderr}`);
  return JSON.parse(fs.readFileSync(report));
}
function batch(r, exact=false) {
  assert.match(r.shell,/strict-ok\nzero-ok/); assert.match(r.shell,/exit status: 0/);
  assert.match(r.summary,/invalid verdict:/); for(const q of r.requirements) assert.ok(r.summary.includes(q),r.summary);
  if (!exact) assert.ok(r.id && !/\s/.test(r.id) && r.id!==r.batch, `no short reference emitted: ${r.shell}`);
  assert.equal(r.stop,'',r.rejection); assert.equal(r.verdict,'approve'); assert.equal(r.windows,1);
  assert.deepEqual(r.runs.map(p=>[p.command,p.tree,p.status]),[[r.batch,r.probe,0]]);
  const expected=r.requirements.map(requirement=>({requirement,evidence:'probe',ref:exact?r.batch:r.id,met:true}));
  assert.deepEqual(r.record.requirements,expected);
}
function delivery(r) {
  assert.equal(r.moved,true); assert.equal(r.green,true); assert.notEqual(r.probe,r.initial); assert.match(r.probe,/^[a-f0-9]+$/);
  for(const key of ['verified','pass','approved','final','commit']) assert.equal(r[key],r.probe,`${key} differs from the probed repair`);
  assert.equal(r.record.tree,r.probe); assert.equal(r.record.verdict,'approve');
}
function rejected(r,reason) {
  assert.ok(r.id,`no short reference emitted: ${r.shell}`); assert.equal(r.moved,false); assert.equal(r.commit,''); assert.equal(r.stop,'end of scripted reviewer'); assert.match(r.rejection,/^invalid verdict:/);
  assert.equal(r.runs.length,1);assert.equal(r.runs[0].tree,r.probe);
  assert.equal(r.runs[0].status,reason==='exit status 7'?7:0);
  if(reason==='unknown') assert.match(r.rejection,/unknown|not (?:found|recorded)|did not run|no (?:such|recorded)/i);
  else {
    assert.doesNotMatch(r.rejection,/unknown reference|did not run in this review/i);
    if(reason==='different tree') {assert.notEqual(r.final,r.probe);for(const tree of [r.final,r.probe])assert.ok(r.rejection.includes(tree),r.rejection);}
    else if(reason==='no candidate path') assert.match(r.rejection,/no file or directory|does not exercise|no candidate path/i);
    else assert.match(r.rejection,/(?:exit|status)[^\n]*\b7\b/i);
  }
}
if(require.main===module) {
  const r=run('exact');batch(r,true);
  // Contrast this observed commit with a delivery of the fixture's pre-repair tree.
  if(process.argv[2]==='bad') r.commit=r.initial;
  try {delivery(r); console.log('verified delivery');} catch(err) {if(err.message.startsWith('commit differs from the probed repair')){console.log('rejected mismatched commit');process.exitCode=1;}else throw err;}
} else {
  const {Given,When,Then}=require('@cucumber/cucumber'); const p=slug+': ';const time={timeout:119000};
  Given(p+'a scripted native reviewer of a disposable cutoff filter',()=>assert.ok(fs.existsSync('contract/helper_test.go')));
  When(p+'Review repairs the filter, probes strict and zero cutoffs together, cites the two subcommands and resets context',time,function(){this.r=run('accepted');});
  Then(p+'the summaries are refused and the emitted reference approves both requirements without a rerun for delivery of the verified tree',function(){batch(this.r);delivery(this.r);});
  Then(p+'delivery commits exactly the repaired tree that Review approved and Verify passed',function(){delivery(this.r);});
  Then(p+'the same journey also works with the exact multi-line command',time,function(){const r=run('exact');batch(r,true);delivery(r);});
  When(p+'the reviewer cites a(n) {string} reference',time,function(kind){this.r=run(kind);});
  Then(p+'the submission is refused as {string} without delivery',function(reason){rejected(this.r,reason);});
}
