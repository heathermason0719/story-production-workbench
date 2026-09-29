import test from 'node:test';
import assert from 'node:assert/strict';
import { controlledFixture } from './control-fixture.mjs';
import { runControlledStep, controlledMockExecutor, recoverControlledObservation } from '../src/controlled-runner.mjs';
import { Core } from '../src/core.mjs';

const opts=(s,r,executor)=>({core:s.core,projectId:s.projectId,policy:s.policy,workId:r.workId,workerId:'bounded-worker',executor,pollMs:10});
test('trusted runner routes actual executor events and output through durable observation and candidate boundary',async t=>{
  const s=controlledFixture(t),r=s.start(s.docs[0],1),executor=controlledMockExecutor();
  const result=await runControlledStep(opts(s,r,executor));assert.equal(result.received.status,'succeeded');
  const runtime=s.run(r.runId).workItems[0].attempts[0].runtime;
  assert.equal(runtime.observation.output.text,'合成受控 mock 结果');assert.ok(runtime.events.some(e=>e.kind==='recordControlledEvent'));
  assert.equal(s.query('branchObject',{branchId:s.branch,objectId:s.docs[0]}).selection,null);
});
test('durable takeover interrupts a submitted process and retains unconfirmed cancellation',async t=>{
  const s=controlledFixture(t),r=s.start(),executor=controlledMockExecutor({delayMs:1000});
  const p=runControlledStep(opts(s,r,executor));s.override();const result=await p;
  assert.equal(result.cancelSent,true);assert.equal(result.received.status,'cancel_requested');
  assert.equal(s.run(r.runId).workItems[0].attempts[0].runtime.diagnostic,'LOCAL_MOCK_CANCELLED');
  assert.equal(s.query('branchObject',{branchId:s.branch,objectId:s.docs[0]}).head,s.revisions[0].revisionId);
});
test('formed output survives controller failure before candidate transaction and model session loss',async t=>{
  const s=controlledFixture(t),r=s.start();let attemptId;
  await assert.rejects(runControlledStep({...opts(s,r,controlledMockExecutor()),onObserved:({attempt})=>{attemptId=attempt.attemptId;throw Error('host crashed before candidate commit');}}),/host crashed/);
  assert.equal(s.run(r.runId).workItems[0].attempts[0].runtime.status,'submitted');
  const reopened=new Core(s.root),recovered=recoverControlledObservation({core:reopened,projectId:s.projectId,policy:s.policy,runId:r.runId,attemptId});
  assert.equal(recovered.status,'late');assert.equal(recovered.reason,'INVALID_EXECUTION_OWNERSHIP');
  assert.equal(s.query('branchObject',{branchId:s.branch,objectId:s.docs[0]}).head,s.revisions[0].revisionId);
});
test('known prepare failure settles before-launch failure and frees only concurrent capacity',async t=>{
 const s=controlledFixture(t,{maxCalls:2,maxConcurrent:1}),r=s.start();let launched=false;
 await assert.rejects(runControlledStep(opts(s,r,{prepare:()=>{throw Error('local preparation failed');},launch:()=>{launched=true;}})),/local preparation failed/);
 const a=s.run(r.runId).workItems[0].attempts[0];assert.equal(launched,false);assert.equal(a.runtime.status,'failed');assert.equal(a.status,'failed');
 const other=s.start(s.docs[1]);assert.ok(s.claim(other).attemptId);
});
test('interrupted valid partial output is durable but cannot settle unknown or become a candidate',async t=>{
 const s=controlledFixture(t,{maxConcurrent:1}),r=s.start();
 const executor={prepare:input=>input,launch:()=>({processId:process.pid,cancel:()=>{},completion:Promise.resolve({status:'unknown',diagnostic:'PROCESS_INTERRUPTED',output:{schema:'text/v1',text:'中断前已经形成的完整文字'},usage:null,provenance:{executorId:'mock-text',adapterVersion:'1',cliVersion:'1',model:'synthetic',sessionId:'lost-session'}})})};
 const result=await runControlledStep(opts(s,r,executor)),a=s.run(r.runId).workItems[0].attempts[0];
 assert.equal(a.runtime.status,'unknown');assert.equal(a.runtime.partialObservation.output.text,'中断前已经形成的完整文字');assert.equal(a.runtime.observation,null);
 assert.throws(()=>recoverControlledObservation({core:s.core,projectId:s.projectId,policy:s.policy,runId:r.runId,attemptId:a.attemptId}),{code:'EXECUTION_OBSERVATION_REQUIRED'});
 assert.equal(s.query('branchObject',{branchId:s.branch,objectId:s.docs[0]}).head,s.revisions[0].revisionId);
 assert.throws(()=>s.claim(s.start(s.docs[1])),{code:'CONCURRENCY_CAP_EXHAUSTED'});
});
