import test from 'node:test';
import { assert } from './support.mjs';
import { videoFixture } from './video-fixture.mjs';
import { fakeVideoConfig,fakeVideoProvider } from '../src/fake-video-provider.mjs';
import { reconcileVideo } from '../src/video-runner.mjs';
import { newId } from '../src/core.mjs';
import { join } from 'node:path';

test('video confirmed failure retries with a new Attempt under the same frozen authorization and consumes its call cap',async t=>{
 const s=await videoFixture(t,false,fakeVideoConfig,{maxCalls:2}),one=s.prepare();
 const failed={prepare:s.adapter.prepare,launch:()=>({processId:process.pid,completion:Promise.resolve({status:'failed',output:null,usage:null,diagnostic:'SYNTHETIC_CONFIRMED_REJECTION'}),cancel:()=>{}})};
 const a=await s.run(one.workId,s.policy,failed);assert.equal(a.received.status,'failed');
 const b=await s.run(one.workId);assert.equal(b.received.status,'succeeded');assert.notEqual(a.attempt,b.attempt);
 const attempts=s.query('executionRun',{runId:one.runId}).workItems[0].attempts;
 assert.deepEqual(attempts.map(a=>a.runtime.status),['failed','succeeded']);
 assert.ok(attempts.every(a=>a.runtime.authorizationId===s.policy.authorizationId));
 const two=s.prepare(s.batch.targets[1].objectId);await assert.rejects(s.run(two.workId),/CALL_CAP_EXHAUSTED/);
 assert.equal(s.adapter.ledger().length,1);
});

test('video cancellation retains unknown, blocks further calls and preserves late bytes without a candidate',async t=>{
 const s=await videoFixture(t),objectId=s.batch.targets[0].objectId,one=s.prepare();let claim;
 await s.run(one.workId,s.policy,fakeVideoProvider(join(s.root,'fake-ledger.sqlite'),{mode:'lost-response'}),{onClaim:a=>claim=a});
 s.control('setUserOverride',{text:'取消这项视频',scope:{branchId:s.branch,documentIds:[objectId],responsibility:'video'},mode:'cancel',rule:null,expiresAt:null,supersedes:[],startRevisionId:null});
 assert.equal(s.query('executionRun',{runId:one.runId}).workItems[0].attempts[0].runtime.status,'cancel_requested');
 await assert.rejects(s.run(one.workId),/CONTROL_NOT_CURRENT|EXECUTION_RECONCILIATION_REQUIRED/);
 const received=await reconcileVideo({core:s.core,projectId:s.projectId,runId:one.runId,attemptId:claim.attemptId,adapter:s.adapter,leaseKey:claim.leaseKey});
 assert.equal(received.late,true);assert.equal(s.query('videoTarget',{objectId}).candidates.length,0);
 assert.equal(s.query('videoTarget',{objectId}).state.selection,null);assert.ok(s.query('videoBytes',{attemptId:claim.attemptId}).base64);
 assert.equal(s.adapter.ledger()[0].submissions,1);
});

test('two independent video runs at one head keep the winning revision and retain the other as conflict',async t=>{
 const s=await videoFixture(t,false,fakeVideoConfig,{maxConcurrent:2}),objectId=s.batch.targets[0].objectId;
 const first=s.prepare(),second=s.prepare(),adapter=fakeVideoProvider(join(s.root,'fake-ledger.sqlite'),{delayMs:100});
 const results=await Promise.all([s.run(first.workId,s.policy,adapter),s.run(second.workId,s.policy,adapter)]);
 assert.deepEqual(results.map(r=>r.received.status).sort(),['conflict','succeeded']);
 const target=s.query('videoTarget',{objectId});assert.equal(target.candidates.length,2);assert.equal(target.receipts.length,2);assert.equal(target.state.selection,null);
 assert.equal(target.state.head,results.find(r=>r.received.status==='succeeded').received.revisionId);
 assert.equal(adapter.ledger().length,2);assert.ok(adapter.ledger().every(r=>r.submissions===1));
});

test('video frozen authorization cannot be forged, revoked, or widened by tools or an executor',async t=>{
 const s=await videoFixture(t),objectId=s.batch.targets[0].objectId,one=s.prepare();
 assert.throws(()=>s.prepare(objectId,{...s.policy,authorizationId:newId()}),/AUTHORIZATION/);
 const run=s.query('executionRun',{runId:one.runId}),binding=run.spec.binding;
 const tools=s.core.agentTools(binding,()=>({}));assert.throws(()=>tools.call({tool:'approveRevision',arguments:{}}),/INVALID_AGENT|TOOL/);
 assert.throws(()=>s.core.execute(s.command('approveRevision',{branchId:s.branch,objectId,revisionId:s.batch.targets[0].revisionId,expectedSelection:0,baseline:'current',reason:'执行器伪造人审'})));
 s.control('revokeProductionAuthorization',{authorizationId:s.policy.authorizationId,text:'合成撤销许可'});
 await assert.rejects(s.run(one.workId),/AUTHORIZATION_REVOKED|CONTROL_NOT_CURRENT/);assert.equal(s.adapter.ledger().length,0);
});
