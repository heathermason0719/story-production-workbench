import test from 'node:test';
import assert from 'node:assert/strict';
import {newId} from '../src/core.mjs';
import {mediaFixture,imagePolicy} from './media-fixture.mjs';
import {workspaceImages} from '../src/workspace-images.mjs';
import {startWorkspace} from '../src/workspace.mjs';
import {client} from './collaboration-fixture.mjs';
import {fakeImageProvider} from '../src/fake-image-provider.mjs';
import {join} from 'node:path';

test('explicit media generation freezes an untimed bounded request and replays one run without a separate credential',async t=>{
 const s=await mediaFixture(t,false,undefined,{targetCount:1}),policy=imagePolicy(s),e={...policy.projects[0],actorId:s.members[0].actorId,actions:policy.projects[0].access[0].actions,session:s.core.openReviewSession(s.projectId,s.members[0].actorId)};
 const media=workspaceImages(s.core,policy.projects);t.after(()=>media.close());
 const p={projectId:s.projectId,batchId:s.batch.batchId,targetIds:[s.batch.targets[0].objectId],commandId:newId(),expectedVersion:s.query('projectControl').version};
 const result=await media.api('/api/image-generate',p,e);assert.equal(result.runs.length,1);
 const authorization=s.query('projectControl').authorizations.at(-1);assert.equal(authorization.payload.expiresAt,null);assert.equal(authorization.payload.limits.maxCalls,1);assert.equal(authorization.actor.actorId,e.actorId);
 const runId=result.runs[0].runId;
 assert.equal((await media.api('/api/image-generate',p,e)).runs[0].runId,runId);
 await assert.rejects(()=>media.api('/api/image-generate',{...p,targetIds:[s.batch.targets[0].objectId,newId()]},e),/MEDIA_REQUIREMENT_SCOPE|IDEMPOTENCY_CONFLICT/);
 await assert.rejects(()=>media.api('/api/image-generate',{...p,model:'arbitrary-paid-provider'},e),/INVALID_COMMAND/);
 await assert.rejects(()=>media.api('/api/image-generate',p,{...e,actions:['executeAgent']}),/ACTION_NOT_ALLOWED/);
 assert.equal(s.query('executionRuns').length,1);
});

test('an interrupted external submission retains one occupied call and recovery never pays twice',async t=>{
 const s=await mediaFixture(t,false,undefined,{targetCount:1});
 const original=s.query('projectControl').authorizations.at(-1).payload;
 const authorization=s.control('authorizeProduction',{...original,expiresAt:null,limits:{...original.limits,maxCalls:1}}),policy={...s.policy,authorizationId:authorization.id};
 const run=s.prepare(s.batch.targets[0].objectId,policy),executor=fakeImageProvider(join(s.root,'lost-response.sqlite'),{mode:'lost-response'});
 const result=await s.run(run.workId,policy,executor);assert.equal(result.received.status,'unknown');
 assert.equal(s.query('executionRun',{runId:run.runId}).workItems[0].attempts.length,1);
 await assert.rejects(()=>s.run(run.workId,policy,executor),/EXECUTION_RECONCILIATION_REQUIRED/);
 assert.equal(s.query('executionRun',{runId:run.runId}).workItems[0].attempts.length,1);
 const next=s.prepare(s.batch.targets[0].objectId,policy);
 await assert.rejects(()=>s.run(next.workId,policy,executor),/CALL_CAP_EXHAUSTED|CONCURRENCY_CAP_EXHAUSTED/);
});

test('operator revocation removes generation permission and durably fences previous bounded requests',async t=>{
 const s=await mediaFixture(t,false,undefined,{targetCount:1}),host=await startWorkspace({root:s.root,policy:imagePolicy(s)});t.after(()=>host.close());
 const browser=await client(host.url),actorId=s.members[0].actorId;
 host.updateAccess({projectId:s.projectId,actorId,actions:['edit']});
 const state=s.query('projectControl');assert.ok(state.history.some(r=>r.kind==='revokeProductionAuthorization'&&r.payload.authorizationId===s.policy.authorizationId));
 const p={projectId:s.projectId,batchId:s.batch.batchId,targetIds:[s.batch.targets[0].objectId],commandId:newId(),expectedVersion:state.version};
 assert.equal((await browser.call('image-generate',p)).error.code,'ACTION_NOT_ALLOWED');
 assert.equal(s.query('executionRuns').length,0);
});

for(const kind of ['video','audio'])test(`${kind} generation uses the same one-action bounded request without an expiry credential`,async t=>{
 const fixtureModule=await import('./'+kind+'-fixture.mjs'),workspaceModule=await import('../src/workspace-'+(kind==='video'?'videos':'audio')+'.mjs');
 const s=await fixtureModule[kind+'Fixture'](t),policy=fixtureModule[kind+'Policy'](s),e={...policy.projects[0],actorId:s.members[0].actorId,actions:policy.projects[0].access[0].actions,session:s.core.openReviewSession(s.projectId,s.members[0].actorId)};
 const media=workspaceModule[kind==='video'?'workspaceVideos':'workspaceAudio'](s.core,policy.projects);t.after(()=>media.close());
 const p={projectId:s.projectId,batchId:s.batch.batchId,targetIds:[s.batch.targets[0].objectId],commandId:newId(),expectedVersion:s.query('projectControl').version};
 const result=await media.api('/api/'+kind+'-generate',p,e);assert.equal(result.runs.length,1);
 assert.equal(s.query('projectControl').authorizations.at(-1).payload.expiresAt,null);
 assert.equal((await media.api('/api/'+kind+'-generate',p,e)).runs[0].runId,result.runs[0].runId);
 await assert.rejects(()=>media.api('/api/'+kind+'-generate',p,{...e,actions:['controlAgent']}),/ACTION_NOT_ALLOWED/);
});

test('revoking a submitted task keeps its late result and regrant cannot revive the old spending request',async t=>{
 const {controlledFixture}=await import('./control-fixture.mjs'),s=controlledFixture(t,{maxCalls:1,maxConcurrent:1}),r=s.start(),a=s.claim(r);s.submit(a);
 const owner=s.members[0].actorId,operator=s.core.controlHost([{actorId:owner,actions:['permissions']}]);
 const change=actions=>operator.execute(s.command('setMemberPermissions',{actorId:owner,actions},{expectedVersion:s.current().version}),s.session);
 assert.throws(()=>s.core.controlHost(s.permissions).execute(s.command('setMemberPermissions',{actorId:owner,actions:[]},{expectedVersion:s.current().version}),s.session),/CONTROL_ACTION_DENIED/);
 const head=s.query('branchObject',{branchId:s.branch,objectId:s.docs[0]}).head;change(['edit']);
 assert.equal(s.run(r.runId).workItems[0].attempts[0].runtime.status,'cancel_requested');
 const late=s.deliver(a,'撤销后的原结果');assert.equal(late.status,'late');assert.equal(s.query('branchObject',{branchId:s.branch,objectId:s.docs[0]}).head,head);
 change(['edit','controlAgent','executeAgent']);
 assert.throws(()=>s.start(),/AUTHORIZATION_REVOKED/);assert.equal(s.run(r.runId).workItems[0].attempts.length,1);
});
