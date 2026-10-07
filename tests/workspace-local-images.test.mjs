import test from 'node:test';
import { assert } from './support.mjs';
import { localFixture,localPNG,localSource } from './local-images-fixture.mjs';
import { imagePolicy } from './media-fixture.mjs';
import { startWorkspace } from '../src/workspace.mjs';
import { client } from './collaboration-fixture.mjs';
import { newId } from '../src/core.mjs';
for(const serial of [false,true])test('trusted local file HTTP entry, human confirmation and reopening '+serial,async t=>{
 const s=await localFixture(t,serial),policy=imagePolicy(s);let host=await startWorkspace({root:s.root,policy});t.after(()=>host.close());let c=await client(host.url);
 const payload={projectId:s.projectId,commandId:newId(),planId:s.planObject.objectId,planRevisionId:s.planRevision.revisionId,requirementId:s.body.requirements[0].requirementId,objectId:null,expectedHead:null,source:localSource,base64:localPNG(20).toString('base64')};
 const a=await c.call('image-import',payload);assert.equal(a.ok,true,JSON.stringify(a));assert.deepEqual(await c.call('image-import',payload),a);const b=await c.call('image-import',{...payload,commandId:newId(),objectId:a.result.objectId,expectedHead:a.result.revisionId,base64:localPNG(21).toString('base64')});assert.equal(b.ok,true);
 for(const action of ['rejectRevision','approveRevision','adoptRevision']){const r=await c.call('review',{projectId:s.projectId,objectId:a.result.objectId,revisionId:action==='rejectRevision'?b.result.revisionId:a.result.revisionId,expectedSelection:0,action,reason:'本机合成人审'});assert.equal(r.ok,true);const other=await client(host.sessions[1].url);assert.equal((await other.call('confirm',{reviewId:r.result.reviewId,answer:r.result.challenge})).ok,false);assert.equal((await c.call('confirm',{reviewId:r.result.reviewId,answer:r.result.challenge})).ok,true);}
 await host.close();host=await startWorkspace({root:s.root,policy});c=await client(host.url);const state=(await c.call('image-state',{projectId:s.projectId})).result;assert.equal(state.localTargets[0].state.selection,a.result.revisionId);assert.equal(state.localTargets[0].candidates.length,2);assert.equal((await c.call('image-local-bytes',{projectId:s.projectId,objectId:a.result.objectId,revisionId:b.result.revisionId})).result.base64,localPNG(21).toString('base64'));
 for(const extra of [{path:'/etc/passwd'},{provider:'fake'},{projectId:newId()},{base64:'???'},{source:{...localSource,receiver:'forged'}}])assert.equal((await c.call('image-import',{...payload,...extra})).ok,false);
 await host.close();policy.projects[0].access[0].actions=['approveRevision'];host=await startWorkspace({root:s.root,policy});c=await client(host.url);assert.equal((await c.call('image-import',payload)).error.code,'ACTION_NOT_ALLOWED');
});
