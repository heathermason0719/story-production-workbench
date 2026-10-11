import test from 'node:test';
import { assert } from './support.mjs';
import { editFixture } from './edit-fixture.mjs';
import { videoPolicy } from './video-fixture.mjs';
import { startWorkspace } from '../src/workspace.mjs';
import { client } from './collaboration-fixture.mjs';
import { newId } from '../src/core.mjs';
test('Edit workspace authenticated scope, explicit revisions, read-only member, confirmation and reopen',async t=>{
 const s=await editFixture(t),policy=videoPolicy(s);let host=await startWorkspace({root:s.root,policy});t.after(()=>host.close());let c=await client(host.url),other=await client(host.sessions[1].url);
 const p={projectId:s.projectId,commandId:newId(),name:'工作区计划',proposal:s.proposal},r=await c.call('edit-create',p);assert.equal(r.ok,true,JSON.stringify(r));assert.deepEqual(await c.call('edit-create',p),r);const objectId=r.result.objectId,revisionId=r.result.revisionId;
 for(const extra of [{actorId:s.members[1].actorId},{branchId:newId()},{path:'/etc/passwd'},{provider:'real'}])assert.equal((await c.call('edit-create',{...p,...extra})).ok,false);
 assert.equal((await c.call('edit-state',{projectId:newId()})).error.code,'PROJECT_NOT_ALLOWED');
 const playback={projectId:s.projectId,objectId,revisionId,mode:'preview'},read=await c.call('edit-playback',playback);assert.equal(read.ok,true);assert.equal(read.result.ready,true);assert.equal((await c.call('edit-playback',{...playback,mode:'formal'})).result.ready,false);
 assert.equal((await c.call('edit-bytes',{...playback,materialRevisionId:s.videos[0].revisionId})).ok,true);assert.equal((await c.call('edit-bytes',{...playback,materialRevisionId:s.image.revisionId})).error.code,'EDIT_MEDIA_SCOPE');
 for(const action of ['approveRevision','adoptRevision']){const review=await c.call('review',{projectId:s.projectId,objectId,revisionId,expectedSelection:0,reason:'合成编辑计划人审',action});assert.equal(review.ok,true);assert.equal((await other.call('confirm',{reviewId:review.result.reviewId,answer:review.result.challenge})).error.code,'REVIEW_NOT_PENDING');assert.equal((await c.call('confirm',{reviewId:review.result.reviewId,answer:review.result.challenge})).ok,true);assert.equal(s.query('branchObject',{branchId:s.branch,objectId}).selection,action==='adoptRevision'?revisionId:null);}
 await host.close();policy.projects[0].access[1].actions=[];host=await startWorkspace({root:s.root,policy});c=await client(host.url);other=await client(host.sessions[1].url);assert.equal((await other.call('edit-state',{projectId:s.projectId})).result.edits[0].state.selection,revisionId);assert.equal((await other.call('edit-create',{...p,commandId:newId()})).error.code,'ACTION_NOT_ALLOWED');assert.equal((await other.call('edit-preview',{projectId:s.projectId,objectId,revisionId,commandId:newId()})).error.code,'ACTION_NOT_ALLOWED');assert.equal((await other.call('review',{projectId:s.projectId,objectId,revisionId,expectedSelection:1,reason:'只读不得批准',action:'approveRevision'})).error.code,'ACTION_NOT_ALLOWED');
 const saved=await c.call('edit-save',{projectId:s.projectId,commandId:newId(),objectId,expectedHead:revisionId,sourceRevisionId:revisionId,proposal:s.proposal});assert.equal(saved.ok,true);assert.equal((await c.call('edit-state',{projectId:s.projectId})).result.edits[0].versions.length,2);assert.equal((await c.call('edit-playback',{...playback,mode:'formal'})).result.ready,true);
});
