import test from 'node:test';
import assert from 'node:assert/strict';
import { controlFixture, controlledFixture } from './control-fixture.mjs';
import { delegationFor } from '../src/control.mjs';
import { request, material } from './context-fixture.mjs';

test('narrowing cannot add tools iterations or descendants and only changes selected responsibility',t=>{
  const s=controlFixture(t);s.setDefault();const unchanged=s.effective(s.docs[1]);
  const narrowed={...s.rule,documentIds:[s.docs[0]],actions:['readContext'],maxIterations:1};
  s.override('narrow',[s.docs[0]],{rule:narrowed});assert.deepEqual(s.effective().rule.actions,['readContext']);
  assert.equal(s.effective(s.docs[1]).controlHash,unchanged.controlHash);
  assert.throws(()=>s.override('narrow',[s.docs[0]],{rule:{...narrowed,actions:['readContext','execute']}}),{code:'CONTROL_NARROWING_REQUIRED'});
  assert.throws(()=>s.override('narrow',[s.docs[0]],{rule:{...narrowed,maxIterations:2}}),{code:'CONTROL_NARROWING_REQUIRED'});
});
test('override expiration never resurrects an old control hash or a superseded instruction',t=>{
  const s=controlFixture(t);s.setDefault();const old=s.effective(),takeover=s.override();const now=Date.now();
  s.override('pause',[s.docs[0]],{expiresAt:now+1000,supersedes:[takeover.id]});
  t.mock.method(Date,'now',()=>now+1001);const e=s.effective();
  assert.equal(e.mode,'delegate');assert.notEqual(e.controlHash,old.controlHash);
  assert.throws(()=>s.core.execute(s.command('createContextSnapshot',request(s,[material(s,s.revisions[0],'exploration')],{delegation:delegationFor(old)}))),{code:'CONTROL_NOT_CURRENT'});
});
test('default delegation alone grants neither calls nor adoption and hard unknown amount caps are rejected',t=>{
  const s=controlFixture(t);s.setDefault();const b=s.effective();
  const payload={text:'合成许可',scope:{branchId:s.branch,documentIds:s.docs,responsibility:'writing'},controlHashes:s.docs.map(documentId=>({documentId,controlHash:s.effective(documentId).controlHash})),executor:{id:'mock-text',version:'1',model:'synthetic'},materials:s.rule.materials,expiresAt:Date.now()+60000,limits:{maxCalls:1,maxConcurrent:1,maxInputBytes:262144,maxOutputBytes:16384,maxAmount:1},derivation:'within-scope'};
  assert.throws(()=>s.control('authorizeProduction',payload),{code:'UNSUPPORTED_HARD_AMOUNT_CAP'});
  assert.equal(s.current().authorizations.length,0);assert.equal(s.query('branchObject',{branchId:s.branch,objectId:s.docs[0]}).selection,null);
});
test('expired grants changed models and stale input are blocked before process launch',t=>{
  const s=controlledFixture(t),r=s.start(),a=s.claim(r);let count=0;
  const bad=s.core.controlledExecutionHost({...s.policy,executor:{...s.policy.executor,model:'different-model'}});
  assert.throws(()=>bad.submit(s.command('admitControlledSubmission',{attemptId:a.attemptId,workerId:a.workerId}),a.leaseKey,()=>{count++;return{processId:123};}),{code:'EXECUTION_POLICY_MISMATCH'});
  s.revision(s.docs[0],'人工先写的新版本',[s.revisions[0].revisionId]);
  assert.throws(()=>s.submit(a,()=>{count++;return {processId:123};}),{code:'STALE_EXECUTION_INPUT'});
  const grant=s.current().authorizations[0];t.mock.method(Date,'now',()=>grant.payload.expiresAt+1);
  assert.throws(()=>s.start(s.docs[1]),{code:'AUTHORIZATION_EXPIRED'});assert.equal(count,0);
});
test('call and concurrent caps are shared by split runs and retries while unknown retains its slot',t=>{
  const s=controlledFixture(t,{maxCalls:2,maxConcurrent:1}),r=s.start(),r2=s.start(s.docs[1]),a=s.claim(r);s.submit(a);
  assert.throws(()=>s.claim(r2),{code:'CONCURRENCY_CAP_EXHAUSTED'});
  s.call('recordControlledOutcome',{attemptId:a.attemptId,workerId:a.workerId,status:'unknown',diagnostic:'lost remote response',usage:null});
  assert.throws(()=>s.claim(r2),{code:'CONCURRENCY_CAP_EXHAUSTED'});
  s.call('recordControlledOutcome',{attemptId:a.attemptId,workerId:a.workerId,status:'failed',diagnostic:'host verified failure',usage:null});
  const b=s.claim(r2);s.submit(b);s.deliver(b);assert.throws(()=>s.claim(r2),{code:'EXECUTION_TERMINAL'});
  const r3=s.start(s.docs[1]);assert.throws(()=>s.claim(r3),{code:'CALL_CAP_EXHAUSTED'});
});
test('takeover manual continuation and exact redelegation preserve old queue and require fresh authorization',t=>{
  const s=controlledFixture(t),old=s.start(),a=s.claim(old);s.submit(a);const takeover=s.override();
  const c=s.command('createRevision',{objectId:s.docs[0],branchId:s.branch,parentRevisionIds:[s.revisions[0].revisionId],expectedHead:s.revisions[0].revisionId,content:{schema:'text/v1',text:'用户亲自续写'},inputs:[]});
  const manual=s.core.executeHumanRevision(c,s.session);
  s.override('delegate',[s.docs[0]],{rule:{...s.rule,documentIds:[s.docs[0]],materials:[{documentId:s.docs[0],revisionId:manual.revisionId,descendants:true}]},startRevisionId:manual.revisionId,supersedes:[takeover.id]});
  assert.throws(()=>s.start(),{code:'AUTHORIZATION_SCOPE_MISMATCH'});
  assert.throws(()=>s.submit(a),{code:'CONTROL_NOT_CURRENT'});
  assert.equal(s.deliver(a,'旧执行晚到').status,'late');assert.equal(s.query('branchObject',{branchId:s.branch,objectId:s.docs[0]}).head,manual.revisionId);
  assert.equal(s.run(old.runId).workItems.length,1);
});
test('forged input hashes unauthorized material and output bounds fail at trusted boundaries',t=>{
 const s=controlledFixture(t),r=s.start(),spec=s.run(r.runId).spec;
 assert.throws(()=>s.execution.execute(s.command('createExecutionRun',{...spec,binding:{...spec.binding,inputHash:'0'.repeat(64)}})),{code:'CONTEXT_BINDING_MISMATCH'});
 const outsider=s.object(),rev=s.revision(outsider,'未授权的合成材料');
 const req=request(s,[material(s,s.revisions[0],'exploration'),material(s,rev,'exploration')],{delegation:delegationFor(s.effective())});
 const snap=s.core.execute(s.command('createContextSnapshot',req));
 assert.throws(()=>s.execution.execute(s.command('createExecutionRun',{...spec,binding:{...spec.binding,snapshotId:snap.snapshotId,inputHash:snap.inputHash}})),{code:'AUTHORIZATION_MATERIAL_SCOPE'});
 const a=s.claim(r);s.submit(a);const forged=s.result(a);forged.provenance.model='different';
 assert.throws(()=>s.call('observeControlledResult',forged),{code:'EXECUTOR_PROVENANCE_MISMATCH'});
 assert.throws(()=>s.call('observeControlledResult',s.result(a,'x'.repeat(16385))),{code:'AUTHORIZATION_OUTPUT_LIMIT'});
 assert.equal(s.query('branchObject',{branchId:s.branch,objectId:s.docs[0]}).head,s.revisions[0].revisionId);
});
test('authorization input byte cap and revocation apply independently of default delegation',t=>{
 const s=controlledFixture(t,{maxInputBytes:1024});assert.throws(()=>s.start(),{code:'AUTHORIZATION_INPUT_LIMIT'});
 const other=controlledFixture(t),r=other.start(),a=other.claim(r);other.submit(a);
 other.control('revokeProductionAuthorization',{text:'撤销合成调用许可',authorizationId:other.authorization.id});
 assert.equal(other.effective().allowed,true);assert.equal(other.run(r.runId).workItems[0].attempts[0].runtime.status,'cancel_requested');
 assert.equal(other.deliver(a).late,true);assert.throws(()=>other.start(other.docs[1]),{code:'AUTHORIZATION_REVOKED'});
});
