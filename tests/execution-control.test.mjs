import test from 'node:test';
import assert from 'node:assert/strict';
import { controlledFixture } from './control-fixture.mjs';
import { createBackup, restoreBackup } from '../src/backup.mjs';
import { Core } from '../src/core.mjs';
import { join } from 'node:path';

test('controlled execution multi-step proposals share one grant and never adopt',t=>{
  const s=controlledFixture(t),r=s.start(),a=s.claim(r);let launches=0;
  s.submit(a,()=>{launches++;return {processId:123};});const first=s.deliver(a);
  assert.equal(first.status,'succeeded');assert.equal(launches,1);
  const next=s.call('advanceExecutionRun',{runId:r.runId}),b=s.claim(next);s.submit(b);s.deliver(b);
  const run=s.run(r.runId);assert.equal(run.status,'completed');assert.equal(run.workItems.length,2);
  assert.equal(run.workItems[1].predecessorCandidateId,first.candidateId);
  assert.equal(run.workItems[0].attempts[0].runtime.usage,null);assert.equal(run.workItems[0].attempts[0].runtime.amount,null);
  assert.equal(s.query('branchObject',{branchId:s.branch,objectId:s.docs[0]}).selection,null);
});
test('controlled submission fences takeover before launch and preserves unrelated responsibility',t=>{
  const s=controlledFixture(t),one=s.start(),two=s.start(s.docs[1]),a=s.claim(one),b=s.claim(two);s.override();let launched=false;
  assert.throws(()=>s.submit(a,()=>{launched=true;return {processId:123};}),{code:'CONTROL_NOT_CURRENT'});
  assert.equal(launched,false);assert.equal(s.run(one.runId).workItems[0].attempts[0].runtime.status,'cancelled');
  s.submit(b);assert.equal(s.deliver(b).status,'succeeded');
});
test('controlled submitted work retains cancel intent and idempotent late output without moving head',t=>{
  const s=controlledFixture(t),r=s.start(),a=s.claim(r);s.submit(a);s.override();
  const previous=s.query('branchObject',{branchId:s.branch,objectId:s.docs[0]}).head;
  assert.equal(s.run(r.runId).workItems[0].attempts[0].runtime.status,'cancel_requested');
  assert.throws(()=>s.claim(r),{code:'EXECUTION_RECONCILIATION_REQUIRED'});
  let late;assert.doesNotThrow(()=>{late=s.deliver(a,'晚到全文');});assert.equal(late.status,'late');assert.equal(late.late,true);
  assert.equal(s.deliver(a,'晚到全文').contentHash,late.contentHash);
  assert.equal(s.query('branchObject',{branchId:s.branch,objectId:s.docs[0]}).head,previous);
  assert.equal(s.run(r.runId).workItems[0].attempts[0].runtime.delivery.output.text,'晚到全文');
  assert.throws(()=>s.call('advanceExecutionRun',{runId:r.runId}),{code:'CONTROL_NOT_CURRENT'});
});
test('controlled unknown occupies shared caps and cannot resubmit after launch transaction rollback',t=>{
  const s=controlledFixture(t,{maxCalls:1,maxConcurrent:1}),r=s.start(),a=s.claim(r);let launched=0;
  assert.throws(()=>s.submit(a,()=>{launched++;throw Error('after actual process start');}),/actual process start/);
  assert.equal(s.run(r.runId).workItems[0].attempts[0].runtime.status,'unknown');
  assert.throws(()=>s.submit(a,()=>{launched++;return {processId:123};}),{code:'EXECUTION_RECONCILIATION_REQUIRED'});
  assert.equal(launched,1);assert.throws(()=>s.claim(r),{code:'EXECUTION_RECONCILIATION_REQUIRED'});
  const another=s.start(s.docs[1]);assert.throws(()=>s.claim(another),{code:'CALL_CAP_EXHAUSTED'});
  assert.equal(s.run(another.runId).workItems[0].attempts.length,0);
});
test('controlled result and control history survive backup with no old execution capability',t=>{
  const s=controlledFixture(t),r=s.start(),a=s.claim(r);s.submit(a);s.override();s.deliver(a);
  const backup=join(s.root,'backup'),destination=join(s.root,'restored');createBackup({root:s.root,projectId:s.projectId,destination:backup});restoreBackup({backup,destination});
  const restored=new Core(destination),q={projectId:s.projectId,type:'executionRun',runId:r.runId};
  assert.deepEqual(restored.query(q),s.run(r.runId));
  assert.equal(restored.query({projectId:s.projectId,type:'effectiveControl',branchId:s.branch,documentId:s.docs[0],responsibility:'writing'}).allowed,false);
});
test('controlled output is durably observed before candidate commit and can be recovered without model session',t=>{
  const s=controlledFixture(t),r=s.start(),a=s.claim(r);s.submit(a);
  const observed=s.call('observeControlledResult',s.result(a,'事务前已形成的完整结果'));
  assert.equal(observed.status,'submitted');assert.equal(s.run(r.runId).workItems[0].attempts[0].runtime.observation.output.text,'事务前已形成的完整结果');
  assert.equal(s.query('branchObject',{branchId:s.branch,objectId:s.docs[0]}).head,s.revisions[0].revisionId);
  const head=s.deliver(a,'事务前已形成的完整结果');assert.equal(head.status,'succeeded');
  assert.equal(s.deliver(a,'事务前已形成的完整结果').revisionId,head.revisionId);
});
test('controlled host rejects artifact bypass and policy-mismatched receipt replay',t=>{
  const s=controlledFixture(t),r=s.start(),a=s.claim(r);s.submit(a);
  assert.throws(()=>s.call('completeExecutionAttempt',{attemptId:a.attemptId,workerId:a.workerId}),{code:'CONTROLLED_RESULT_BOUNDARY_REQUIRED'});
  const c=s.command('recordControlledOutcome',{attemptId:a.attemptId,workerId:a.workerId,status:'unknown',diagnostic:'connection-lost',usage:null});s.execution.execute(c,a.leaseKey);
  const other=s.core.controlledExecutionHost({...s.policy,executor:{...s.policy.executor,model:'other'}});
  assert.throws(()=>other.execute(c,a.leaseKey),{code:'EXECUTION_POLICY_MISMATCH'});
});
test('settled controlled late and failed outcomes close old work while retaining prior terminal outcomes',t=>{
 const s=controlledFixture(t),r=s.start(),a=s.claim(r);s.submit(a);s.override();s.deliver(a);
 const w=s.run(r.runId).workItems[0];assert.equal(w.status,'interrupted');assert.equal(w.attempts[0].status,'interrupted');assert.equal(w.attempts[0].runtime.status,'late');
 const r2=s.start(s.docs[1]),b=s.claim(r2);s.submit(b);s.call('recordControlledOutcome',{attemptId:b.attemptId,workerId:b.workerId,status:'failed',diagnostic:'verified executor failure',usage:null});
 assert.equal(s.run(r2.runId).workItems[0].status,'failed');const late=s.deliver(b);assert.equal(late.status,'failed');assert.equal(late.late,true);
 assert.equal(s.run(r2.runId).workItems[0].attempts[0].runtime.status,'failed');
 const backup=join(s.root,'settled-backup');assert.equal(createBackup({root:s.root,projectId:s.projectId,destination:backup}).schemaVersion,24);
});
