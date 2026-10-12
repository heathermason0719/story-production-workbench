import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { existsSync, writeFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { controlledFixture } from './control-fixture.mjs';
const worker=new URL('./controlled-worker.mjs',import.meta.url).pathname;
function child(s,extra) {
  const p=spawn(process.execPath,[worker],{stdio:['pipe','pipe','pipe'],env:{PATH:process.env.PATH}});p.stdin.end(JSON.stringify({root:s.root,policy:s.policy,...extra}));
  let output='',stderr='';p.stdout.on('data',b=>output+=b);p.stderr.on('data',b=>stderr+=b);
  return new Promise(resolve=>p.on('close',(code,signal)=>resolve({code,signal,...(output?JSON.parse(output):{}),stderr})));
}
async function until(path){for(let i=0;i<400;i++){if(existsSync(path))return;await delay(5);}throw Error('marker not reached');}
const submit=(s,a)=>s.command('admitControlledSubmission',{attemptId:a.attemptId,workerId:a.workerId});
const override=s=>s.command('setUserOverride',{text:'竞争中的明确接管',scope:{branchId:s.branch,documentIds:[s.docs[0]],responsibility:'writing'},mode:'takeover',rule:null,expiresAt:null,supersedes:[],startRevisionId:null},{expectedVersion:s.current().version});
test('two processes atomically compete for a shared one-call quota across split work',async t=>{
  const s=controlledFixture(t,{maxCalls:1,maxConcurrent:1}),runs=[s.start(),s.start(s.docs[1])];
  const results=await Promise.all(runs.map((r,i)=>child(s,{command:s.command('claimExecutionWork',{workId:r.workId,workerId:'worker-'+i,leaseMs:30000})})));
  assert.equal(results.filter(r=>r.code===0).length,1);assert.equal(results.filter(r=>r.error==='CALL_CAP_EXHAUSTED').length,1);
  assert.equal(runs.flatMap(r=>s.run(r.runId).workItems[0].attempts).length,1);
});
test('two trusted members in different processes preserve a conflict at the same control baseline',async t=>{
  const s=controlledFixture(t),first=override(s),second={...override(s),payload:{...first.payload,text:'另一成员的完整暂停指令',mode:'pause'}};
  const sessions=s.members.map(m=>s.core.openReviewSession(s.projectId,m.actorId));
  const r=await Promise.all([first,second].map((command,i)=>child(s,{mode:'control',command,permissions:s.permissions,session:sessions[i]})));
  assert.deepEqual(r.map(x=>x.result.status).sort(),['applied','conflict']);assert.equal(s.current().conflicts.length,1);
});
test('ordered control-before-submit in separate processes never crosses launch boundary',async t=>{
  const s=controlledFixture(t),a=s.claim(s.start()),marker=join(s.root,'launch');
  const control=await child(s,{mode:'control',command:override(s),permissions:s.permissions,session:s.session});assert.equal(control.code,0);
  const result=await child(s,{mode:'submit',command:submit(s,a),leaseKey:a.leaseKey,marker});
  assert.equal(result.error,'CONTROL_NOT_CURRENT');assert.equal(existsSync(marker),false);
});
test('ordered submit-before-control records real local launch admission and subsequent cancel request',async t=>{
  const s=controlledFixture(t),r=s.start(),a=s.claim(r),marker=join(s.root,'launched'),release=join(s.root,'release');
  const submission=child(s,{mode:'submit',command:submit(s,a),leaseKey:a.leaseKey,marker,release});await until(marker);
  const control=child(s,{mode:'control',command:override(s),permissions:s.permissions,session:s.session});
  writeFileSync(release,'release launch transaction');const [submitted,changed]=await Promise.all([submission,control]);
  assert.equal(submitted.result.status,'submitted');assert.equal(changed.result.status,'applied');
  const runtime=s.run(r.runId).workItems[0].attempts[0].runtime;assert.equal(runtime.status,'cancel_requested');
  assert.equal(runtime.events.at(-1).payload.alreadyAdmitted,true);
});
test('process killed after launch leaves unknown and cannot cause automatic resubmission',async t=>{
  const s=controlledFixture(t),r=s.start(),a=s.claim(r),marker=join(s.root,'launched');
  const stopped=await child(s,{mode:'submit',command:submit(s,a),leaseKey:a.leaseKey,marker,killAfterLaunch:true});
  assert.equal(stopped.signal,'SIGKILL');assert.equal(existsSync(marker),true);
  assert.equal(s.run(r.runId).workItems[0].attempts[0].runtime.status,'unknown');
  assert.equal((await child(s,{mode:'submit',command:submit(s,a),leaseKey:a.leaseKey})).error,'EXECUTION_RECONCILIATION_REQUIRED');
});
test('eight processes replay one result transaction and notification loss does not duplicate revisions',async t=>{
  const s=controlledFixture(t),r=s.start(s.docs[0],1),a=s.claim(r);s.submit(a);s.call('observeControlledResult',s.result(a));
  const command=s.command('receiveControlledResult',s.result(a));
  assert.equal((await child(s,{command,leaseKey:a.leaseKey,killAfterCommit:true})).signal,'SIGKILL');
  const results=await Promise.all(Array.from({length:8},()=>child(s,{command,leaseKey:a.leaseKey})));
  assert.ok(results.every(x=>x.code===0&&x.result.status==='succeeded'));assert.equal(new Set(results.map(x=>x.result.revisionId)).size,1);
  assert.equal(s.run(r.runId).workItems[0].attempts.length,1);assert.equal(s.run(r.runId).workItems[0].attempts[0].runtime.events.filter(e=>e.kind==='receiveControlledResult').length,1);
});
