import test from 'node:test';
import assert from 'node:assert/strict';
import {ux02bFixture} from './ux02b-fixture.mjs';
import {workspaceMaterials} from '../src/workspace-materials.mjs';
import {startWorkspace} from '../src/workspace.mjs';
import {client} from './collaboration-fixture.mjs';
import {newId} from '../src/core.mjs';
import {locationURL,readLocation} from '../web/navigation-state.js';
import {renameSync,writeFileSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
test('UX02b comparison and exact demand return URL preserves two independent targets and rejects forged locations',()=>{
  const value={path:'/materials',projectId:newId(),episode:'project',objectId:newId(),revisionId:newId(),planId:newId(),planRevisionId:newId(),requirementId:newId(),compareObjectId:newId(),compareRevisionId:newId()};
  assert.deepEqual(readLocation(locationURL(value).split('?')[1],'/materials'),{...value,directionId:null});
  const from=locationURL(value);assert.equal(readLocation('project='+value.projectId+'&from='+encodeURIComponent(from),'/videos').returnTo,from);
  for(const search of ['project='+value.projectId+'&compareObject='+newId(),'project='+value.projectId+'&from='+encodeURIComponent(from+'&from=bad'),'project='+value.projectId+'&from='+encodeURIComponent(from.replace(value.projectId,newId()))])assert.throws(()=>readLocation(search,'/materials'));
});
test('UX02b read-only projection groups exact registered need, preserves independent adoption/source/history and bytes',async t=>{
  const s=await ux02bFixture(t),api=workspaceMaterials(s.core),before=s.facts();
  for(const w of [s.short,s.serial]){
    const e={projectId:w.projectId,branchId:w.branch,actions:[]},p={projectId:w.projectId,planId:w.current.objectId,planRevisionId:w.current.revisionId,requirementId:w.body.requirements.find(r=>r.medium==='image').requirementId};
    const result=api.api('/api/material-state',p,e);
    assert.ok(result.candidates.some(c=>c.revisionId===w.generatedImage.revisionId&&c.source==='generated'&&c.review==='approved'&&!c.adopted));
    assert.ok(result.candidates.some(c=>c.revisionId===w.pendingImage.revisionId&&c.review==='rejected'&&!c.adopted));
    assert.equal(result.candidates.filter(c=>c.exactPlan&&c.adopted).length,2);
    assert.ok(result.candidates.some(c=>c.revisionId===w.image.revisionId&&!c.exactPlan));
    assert.equal(new Set(result.candidates.filter(c=>c.name==='同名画面').map(c=>c.objectId)).size,3);
    assert.ok(result.candidates.every(c=>c.issues.some(i=>i.code==='EDIT_STALE_INPUTS')));
    const bytes=api.api('/api/material-bytes',{...p,objectId:w.pendingImage.objectId,revisionId:w.pendingImage.revisionId},e);assert.ok(Buffer.from(bytes.base64,'base64').length>0);
    const video=api.api('/api/material-state',{...p,requirementId:w.body.requirements.find(r=>r.medium==='video').requirementId},e);
    assert.ok(video.candidates.some(c=>c.source==='reuse'&&c.revisionId===w.reused.revisionId));assert.ok(video.candidates.some(c=>c.source==='generated'&&c.revisionId===w.generatedVideo.revisionId));
    assert.ok(video.candidates.find(c=>c.revisionId===w.videos[0].revisionId).usedBy.some(u=>u.revisionId===w.edit.revisionId));
    assert.throws(()=>api.api('/api/material-bytes',{...p,objectId:w.generatedVideo.objectId,revisionId:w.generatedVideo.revisionId},e),{code:'MEDIA_REQUIREMENT_SCOPE'});
    assert.throws(()=>api.api('/api/material-state',{...p,planRevisionId:w.altRevision.revisionId},e),{code:'NAV_REVISION_MISMATCH'});
    const alternate=api.api('/api/material-state',{...p,planId:w.alternate.objectId,planRevisionId:w.altRevision.revisionId},e);assert.equal(alternate.candidates.length,0);
  }
  assert.deepEqual(s.facts(),before);
  const w=s.short,p={projectId:w.projectId,planId:w.current.objectId,planRevisionId:w.current.revisionId,requirementId:w.body.requirements.find(r=>r.medium==='image').requirementId},e={projectId:w.projectId,branchId:w.branch,actions:[]};
  const c=api.api('/api/material-state',p,e).candidates.find(c=>c.revisionId===w.extra.revisionId),blob=join(s.root,w.projectId,'blobs',c.manifest.contentHash),original=readFileSync(blob);
  for(const mode of ['missing','corrupt']){if(mode==='missing')renameSync(blob,blob+'.held');else writeFileSync(blob,'invalid synthetic bytes');try{const next=api.api('/api/material-state',p,e),bad=next.candidates.find(x=>x.revisionId===c.revisionId&&x.objectId===w.extra.objectId);assert.equal(bad.readable,false);assert.equal(bad.adopted,true);assert.ok(next.candidates.find(c=>c.revisionId===w.generatedImage.revisionId).readable);assert.throws(()=>api.api('/api/material-bytes',{...p,objectId:c.objectId,revisionId:c.revisionId},e),{code:'MEDIA_NOT_READABLE'});}finally{if(mode==='missing')renameSync(blob+'.held',blob);else writeFileSync(blob,original);}}
});
test('UX02b trustworthy independent review, reject/reapprove, CAS and member-bound lost response resolution',async t=>{
  const s=await ux02bFixture(t),w=s.short;
  // Both creators have explicit existing human-review permissions.
  for(const p of s.policy.projects)p.access[1].actions=['approveRevision','adoptRevision'];
  const host=await startWorkspace({root:s.root,policy:s.policy});t.after(()=>host.close());
  const a=await client(host.sessions[0].url),b=await client(host.sessions[1].url);
  const state=()=>s.core.query({projectId:w.projectId,type:'branchObject',branchId:w.branch,objectId:w.pendingImage.objectId});
  const base={projectId:w.projectId,objectId:w.pendingImage.objectId,revisionId:w.pendingImage.revisionId,baseline:'retain',reason:'准确旧基线保留原因'};
  assert.equal((await a.call('review',{...base,expectedSelection:state().selectionVersion,action:'adoptRevision'})).error.code,'REVISION_NOT_APPROVED');
  const c={...base,expectedSelection:state().selectionVersion,action:'approveRevision',commandId:newId()},review=await a.call('review',c);assert.equal(review.ok,true);
  assert.equal((await b.call('confirm',{reviewId:review.result.reviewId,answer:review.result.challenge})).error.code,'REVIEW_NOT_PENDING');
  assert.equal((await a.call('confirm',{reviewId:review.result.reviewId,answer:review.result.challenge})).ok,true);assert.equal(state().selection,w.currentImage.revisionId);
  assert.equal((await a.call('review',c)).error.code,'REVIEW_ALREADY_APPLIED');assert.equal((await b.call('review',c)).error.code,'ACTION_NOT_ALLOWED');
  const resolved=await a.call('material-review-result',{...base,baseline:undefined,reason:undefined,commandId:c.commandId});assert.equal(resolved.result.applied,true);
  assert.equal((await b.call('material-review-result',{projectId:w.projectId,objectId:base.objectId,revisionId:base.revisionId,commandId:c.commandId})).error.code,'ACTION_NOT_ALLOWED');
  const old={...base,expectedSelection:state().selectionVersion,action:'adoptRevision'},r1=await a.call('review',old),r2=await b.call('review',old);
  assert.equal((await b.call('confirm',{reviewId:r2.result.reviewId,answer:r2.result.challenge})).ok,true);
  assert.ok(['REVIEW_CHANGED','SELECTION_CONFLICT'].includes((await a.call('confirm',{reviewId:r1.result.reviewId,answer:r1.result.challenge})).error.code));assert.equal(state().selection,base.revisionId);
  const roPolicy=structuredClone(s.policy);roPolicy.projects.forEach(p=>p.access[1].actions=[]);await host.close();const roHost=await startWorkspace({root:s.root,policy:roPolicy});t.after(()=>roHost.close());const ro=await client(roHost.sessions[1].url);
  const p={projectId:w.projectId,planId:w.current.objectId,planRevisionId:w.current.revisionId,requirementId:w.body.requirements.find(r=>r.medium==='image').requirementId};
  assert.equal((await ro.call('material-state',p)).ok,true);assert.equal((await ro.call('material-state',{...p,actorId:s.members[0].actorId})).ok,false);assert.equal((await ro.call('review',{...base,action:'approveRevision',expectedSelection:state().selectionVersion})).error.code,'ACTION_NOT_ALLOWED');
});
