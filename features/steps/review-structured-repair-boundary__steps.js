'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const prefix = 'review-structured-repair-boundary: ';
function judge(o, expected, args) {
  if (expected === 'accepted') {
    assert.deepEqual(o.problems || [], [], JSON.stringify(o));
    assert.ok(o.verdict, JSON.stringify(o));
    assert.equal(o.verdict.verdict, 'changes');
    assert.equal(o.verdict.cannot_repair, args.cannot_repair.trim());
    assert.deepEqual(o.verdict.findings, args.findings);
  } else {
    assert.equal(o.verdict, null, JSON.stringify(o));
    assert.ok(o.problems && o.problems.length > 0, JSON.stringify(o));
  }
}
function controls(mode) {
  const args = {cannot_repair:'app.txt is protected', findings:[{path:'app.txt',line:1,severity:'blocking',message:'Editing this file is outside the approved boundary.'}]};
  const good = {verdict:{verdict:'changes',cannot_repair:args.cannot_repair,findings:args.findings},problems:[]};
  const bad = {verdict:null,problems:['refused']};
  judge(good,'accepted',args); judge(bad,'rejected',args);
  assert.throws(()=>judge(good,'rejected',args));
  if (mode === 'bad') { try { judge(bad,'accepted',args); } catch (_) { console.log('rejected wrong verdict'); process.exitCode=1; return; } throw Error('false pass'); }
  console.log('observer controls passed');
}
if (require.main === module) { controls(process.argv[2]); } else {
  const {Given,When,Then,After} = require('@cucumber/cucumber');
  function exec(cmd,args,opts={}) {
    const env = {...process.env};
    for (const k of Object.keys(env)) if (k.startsWith('GIT_')) delete env[k];
    Object.assign(env,{GIT_CONFIG_GLOBAL:'/dev/null',GIT_CONFIG_NOSYSTEM:'1'});
    const r=spawnSync(cmd,args,{encoding:'utf8',timeout:90000,env,...opts});
    assert.equal(r.status,0,`${cmd} ${args.join(' ')}: ${r.error||''}\n${r.stdout}${r.stderr}`);
    return r.stdout;
  }
  Given(prefix+'a model-free native verdict validator and a tracked app file',{timeout:120000},function(){
    this.tmp=fs.mkdtempSync(path.join(os.tmpdir(),'structured-review-'));
    this.root=path.join(this.tmp,'repo');fs.mkdirSync(this.root);
    const git=(...args)=>exec('git',['-c','user.name=Fixture','-c','user.email=fixture@example.invalid','-c','commit.gpgsign=false',...args],{cwd:this.root}).trim();
    git('init','-q');fs.writeFileSync(path.join(this.root,'app.txt'),'incorrect output\n');git('add','.');git('commit','-qm','fixture');this.start=git('rev-parse','HEAD');
    this.bin=path.join(this.tmp,'driver');
    exec('go',['build','-o',this.bin,'./features/steps/review-structured-repair-boundary__driver']);
  });
  When(prefix+'the reviewer submits:',function(text){
    this.args=JSON.parse(text);
    this.observed=JSON.parse(exec(this.bin,[this.root,this.start],{input:JSON.stringify(this.args)}));
  });
  Then(prefix+'the structured verdict is {word}',function(expected){judge(this.observed,expected,this.args);});
  After(function(){if(this.tmp) fs.rmSync(this.tmp,{recursive:true,force:true});});
}
