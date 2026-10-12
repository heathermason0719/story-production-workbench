import test from 'node:test';
import { assert } from './support.mjs';
import { videoFixture,videoPolicy } from './video-fixture.mjs';
import { startWorkspace } from '../src/workspace.mjs';
import { client } from './collaboration-fixture.mjs';
import { newId } from '../src/core.mjs';
const wait=async fn=>{for(let i=0;i<100;i++){const value=await fn();if(value)return value;await new Promise(r=>setTimeout(r,40));}throw Error('video wait timeout');};
for(const serial of [false,true])test('video workspace batch shared authorization comparison adoption local redo and reopen '+serial,async t=>{
 const s=await videoFixture(t,serial),policy=videoPolicy(s);let host=await startWorkspace({root:s.root,policy});t.after(()=>host.close());let c=await client(host.url);const call=(path,p={})=>c.call(path,{projectId:s.projectId,...p});
 const ids=s.batch.targets.map(t=>t.objectId),base=()=>({batchId:s.batch.batchId,targetIds:ids,commandId:newId(),expectedVersion:s.query('projectControl').version});
 const delegate=base();assert.equal((await call('video-delegate',delegate)).ok,true);assert.equal((await call('video-delegate',delegate)).ok,true);
 const authorized=await call('video-authorize',base());assert.equal(authorized.ok,true,JSON.stringify(authorized));
 for(const objectId of ids)assert.equal((await call('video-start',{objectId,authorizationId:authorized.result.id,commandId:newId()})).ok,true);
 await wait(()=>s.query('executionRuns').filter(r=>r.status==='completed').length===2);const first=s.query('videoTarget',{objectId:ids[0]}).candidates[0];assert.equal(first.status,'accepted');
 const bytes=await call('video-bytes',{objectId:ids[0],attemptId:JSON.parse(first.output.text).requestId});assert.equal(bytes.ok,true);assert.ok(bytes.result.base64);
 assert.equal((await call('video-preview',{objectId:ids[0],revisionId:first.revisionId,commandId:newId()})).ok,true);assert.equal(s.query('videoTarget',{objectId:ids[0]}).state.selection,null);
 const second=await client(host.sessions[1].url);
 for(const action of ['approveRevision','adoptRevision']){const review=await call('review',{objectId:ids[0],revisionId:first.revisionId,expectedSelection:0,reason:'合成视频人审',action});assert.equal(review.ok,true);assert.equal((await second.call('confirm',{reviewId:review.result.reviewId,answer:review.result.challenge})).ok,false);assert.equal((await c.call('confirm',{reviewId:review.result.reviewId,answer:review.result.challenge})).ok,true);}
 await host.close();host=await startWorkspace({root:s.root,policy});c=await client(host.url);assert.equal(s.query('videoTarget',{objectId:ids[0]}).state.selection,first.revisionId);
 assert.equal((await call('video-delegate',{...base(),targetIds:[ids[0]]})).ok,true);const redo=await call('video-authorize',{...base(),targetIds:[ids[0]]});assert.equal(redo.ok,true);assert.equal((await call('video-start',{objectId:ids[0],authorizationId:redo.result.id,commandId:newId()})).ok,true);await wait(()=>s.query('videoTarget',{objectId:ids[0]}).candidates.length===2);assert.equal(s.query('videoTarget',{objectId:ids[1]}).candidates.length,1);assert.equal(s.query('videoTarget',{objectId:ids[0]}).state.selection,first.revisionId);
});
test('video workspace refuses foreign scope, arbitrary provider parameters and absent control permission',async t=>{
 const s=await videoFixture(t),policy=videoPolicy(s);policy.projects[0].access[0].actions=['edit'];const host=await startWorkspace({root:s.root,policy});t.after(()=>host.close());const c=await client(host.url),base={projectId:s.projectId,batchId:s.batch.batchId,targetIds:s.batch.targets.map(t=>t.objectId),commandId:newId(),expectedVersion:s.query('projectControl').version};
 assert.equal((await c.call('video-authorize',base)).error.code,'ACTION_NOT_ALLOWED');assert.equal((await c.call('video-create',{projectId:s.projectId,commandId:newId(),planId:s.planObject.objectId,revisionId:s.planRevision.revisionId,requirementIds:s.body.requirements.map(r=>r.requirementId),provider:'real'})).ok,false);assert.equal((await c.call('video-state',{projectId:newId()})).ok,false);
});
