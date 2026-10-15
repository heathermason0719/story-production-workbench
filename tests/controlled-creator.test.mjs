import test from 'node:test';
import assert from 'node:assert/strict';
import { writingFixture } from './writing-fixture.mjs';
import { newId } from '../src/core.mjs';

async function running(t,options={}) {
  const {controlledCreator}=await import('../src/controlled-creator.mjs');
  const s=writingFixture(t,undefined,options),host=s.core.controlledExecutionHost(s.policy);
  const run=host.execute(s.command('createExecutionRun',{responsibility:'writing',binding:s.binding,maxIterations:1,maxAttempts:1}));
  const attempt=host.execute(s.command('claimExecutionWork',{workId:run.workId,workerId:'bridge-test',leaseMs:60000}));
  host.submit(s.command('admitControlledSubmission',{attemptId:attempt.attemptId,workerId:'bridge-test'}),attempt.leaseKey,()=>({processId:process.pid}));
  const open=()=>controlledCreator({core:s.core,projectId:s.projectId,policy:s.policy,runId:run.runId,attemptId:attempt.attemptId,leaseKey:attempt.leaseKey,workerId:'bridge-test',provenance:{executorId:'codex-cli',adapterVersion:'mcp-1',cliVersion:'0.160.1',model:'gpt-6-astra',sessionId:'synthetic-protocol-session'}});
  return {...s,run,attempt,port:open(),open};
}

test('managed result query requires its own action even before a candidate exists',async t=>{
  const s=await running(t,{actions:['readContext','submitCandidate','execute','derive']});
  assert.ok(await s.port.call({tool:'readContext',arguments:{}}));
  await assert.rejects(()=>s.port.call({tool:'candidateResult',arguments:{}}),/CONTROL_ACTION_DENIED/);
});

test('empty first draft cannot silently expand into a continuous plan or replace a new head',t=>{
  const s=writingFixture(t),host=s.core.controlledExecutionHost(s.policy);
  const spec={responsibility:'writing',binding:s.binding,maxIterations:2,maxAttempts:1};
  assert.throws(()=>host.execute(s.command('createExecutionRun',spec)),/UNSUPPORTED_EXECUTION_CONTEXT/);
  s.revision(s.documentId,'另一创作者已写的正文');
  assert.throws(()=>host.execute(s.command('createExecutionRun',{...spec,maxIterations:1})),/STALE_EXECUTION_INPUT/);
});

test('managed MCP submission persists through P2 once and recovers the same outcome after bridge recreation',async t=>{
  const s=await running(t),context=await s.port.call({tool:'readContext',arguments:{}});
  const args={requestId:context.requestId,output:{schema:'text/v1',text:'离线受管工具接收测试 😀'},sources:context.sources};
  const result=await s.port.call({tool:'submitCandidate',arguments:args});
  assert.equal(result.status,'succeeded');assert.ok(result.candidateId);assert.ok(result.revisionId);
  const reopened=s.open();assert.deepEqual(await reopened.call({tool:'submitCandidate',arguments:args}),result);
  const outcome=await reopened.call({tool:'candidateResult',arguments:{}});assert.equal(outcome.candidateId,result.candidateId);
  await assert.rejects(()=>reopened.call({tool:'submitCandidate',arguments:{...args,output:{schema:'text/v1',text:'同键不同内容'}}}),/IDEMPOTENCY_CONFLICT/);
  await assert.rejects(()=>reopened.call({tool:'submitCandidate',arguments:{...args,requestId:newId()}}),/SUBMISSION_REQUEST_MISMATCH/);
  const run=s.query('executionRun',{runId:s.run.runId});
  assert.equal(run.workItems[0].attempts.length,1);assert.equal(run.workItems[0].attempts[0].runtime.status,'succeeded');
  assert.equal(s.query('agentCandidate',{candidateId:result.candidateId}).binding.expectedHead,null);
  assert.equal(s.query('branchObject',{branchId:s.branch,objectId:s.documentId}).selection,null);
});

test('managed output arriving after takeover is durable late output, never a candidate or selection',async t=>{
  const s=await running(t),context=await s.port.call({tool:'readContext',arguments:{}});
  s.control('setUserOverride',{text:'工程成员接管',scope:{branchId:s.branch,documentIds:[s.documentId],responsibility:'writing'},mode:'takeover',rule:null,expiresAt:null,supersedes:[],startRevisionId:null});
  await assert.rejects(()=>s.port.call({tool:'readContext',arguments:{}}),/CONTROL_NOT_CURRENT/);
  const result=await s.port.call({tool:'submitCandidate',arguments:{requestId:context.requestId,output:{schema:'text/v1',text:'在接管后才到达的正文'},sources:context.sources}});
  assert.equal(result.late,true);assert.equal(result.status,'late');assert.equal(result.candidateId??null,null);
  assert.equal(s.query('branchObject',{branchId:s.branch,objectId:s.documentId}).head,null);
  assert.equal(s.query('executionRun',{runId:s.run.runId}).workItems[0].attempts[0].runtime.delivery.output.text,'在接管后才到达的正文');
});
