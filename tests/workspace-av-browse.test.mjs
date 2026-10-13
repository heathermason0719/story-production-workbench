import test from 'node:test';
import assert from 'node:assert/strict';
import {ux02aFixture} from './ux02a-fixture.mjs';
import {browseAV} from '../src/workspace-av-browse.mjs';
import {startWorkspace} from '../src/workspace.mjs';
import {client} from './collaboration-fixture.mjs';
import {newId} from '../src/core.mjs';
import {sourceSegments} from '../web/source-range.js';
import {locationURL,readLocation} from '../web/navigation-state.js';
import {renameSync} from 'node:fs';
import {join} from 'node:path';

test('UX02a Unicode ranges distinguish repeated text and reject invalid offsets',()=>{
  assert.deepEqual(sourceSegments('🌙你好。你好。',4,7),['🌙你好。','你好。','']);assert.equal(sourceSegments('🌙你好。你好。',1,4)[1],'你好。');
  for(const [a,b] of [[-1,2],[4,8],[4,4],[0,1.5]])assert.throws(()=>sourceSegments('🌙你好。你好。',a,b));
});
test('UX02a scoped source/shot/cue return location roundtrips and rejects malformed redirects',()=>{
  const projectId=newId(),objectId=newId(),revisionId=newId(),shotId=newId(),cueId=newId();
  const from=locationURL({path:'/av',projectId,episode:'project',objectId,revisionId,shotId,cueId});
  const target={path:'/',projectId,episode:'project',objectId:newId(),revisionId:newId(),sourceStart:4,sourceEnd:7,returnTo:from};
  assert.deepEqual(readLocation(locationURL(target).split('?')[1],'/'),{...target,directionId:null});
  for(const from of ['https://example.com','//example.com','/av?project='+newId(),'/av?from=bad'])assert.throws(()=>readLocation('project='+projectId+'&from='+encodeURIComponent(from),'/'));
  assert.throws(()=>readLocation('project='+projectId+'&object='+objectId+'&revision='+revisionId+'&shot='+shotId,'/images'));
});
test('UX02a exact scheme observation keeps sources, independent sounds, identities and material decisions without writes',async t=>{
  const s=await ux02aFixture(t),w=s.serial,e={projectId:w.projectId,branchId:w.branch,actions:[]};
  const before=s.facts();const result=browseAV(s.core,{projectId:w.projectId,objectId:w.current.objectId,revisionId:w.current.revisionId},e);
  assert.equal(result.sources[1].start,3);assert.equal(result.sources[1].text,result.sources[0].text);
  assert.deepEqual(result.proposal.cues.find(x=>x.cueId===w.ambience.cueId).shotIds,w.shots.map(x=>x.objectId));assert.deepEqual(result.proposal.cues.find(x=>x.cueId===w.independent.cueId).shotIds,[]);
  const appearance=result.references.find(x=>x.objectId===w.appearance.objectId);assert.equal(appearance.revisionId,w.appearance.revisionId);assert.equal(appearance.currentSelection,w.changed.revisionId);assert.match(appearance.text,/合成红衣/);
  const req=result.requirements.find(r=>r.requirementId===w.body.requirements.find(r=>r.medium==='image').requirementId);
  assert.ok(req.materials.some(m=>m.revisionId===w.currentImage.revisionId&&m.adopted&&m.exactPlan));assert.ok(req.materials.some(m=>m.revisionId===w.pendingImage.revisionId&&m.review==='pending'&&!m.adopted));assert.ok(req.materials.some(m=>m.revisionId===w.image.revisionId&&!m.exactPlan));
  assert.ok(result.requirements.find(r=>r.requirementId===w.missing.requirementId).missing);assert.equal(result.edits.length,0);
  const historical=browseAV(s.core,{projectId:w.projectId,objectId:w.planObject.objectId,revisionId:w.planRevision.revisionId},e);assert.equal(historical.edits[0].revisionId,w.edit.revisionId);
  const alternate=browseAV(s.core,{projectId:w.projectId,objectId:w.alternate.objectId,revisionId:w.altRevision.revisionId},e);assert.ok(alternate.requirements.every(r=>r.materials.length===0));assert.deepEqual(s.facts(),before);
  const manifest=JSON.parse(s.core.query({projectId:w.projectId,type:'revision',revisionId:w.pendingImage.revisionId}).content.text),blob=join(s.root,w.projectId,'blobs',manifest.contentHash);
  renameSync(blob,blob+'.synthetic-missing');
  try{const broken=browseAV(s.core,{projectId:w.projectId,objectId:w.current.objectId,revisionId:w.current.revisionId},e).requirements.flatMap(r=>r.materials).find(m=>m.revisionId===w.pendingImage.revisionId);assert.equal(broken.readable,false);assert.ok(broken.issues.some(i=>i.code==='MISSING_CONTENT'));assert.equal(broken.review,'pending');}finally{renameSync(blob+'.synthetic-missing',blob);}
  assert.throws(()=>browseAV(s.core,{projectId:w.projectId,objectId:w.current.objectId,revisionId:w.altRevision.revisionId},e),{code:'NAV_REVISION_MISMATCH'});
  assert.throws(()=>browseAV(s.core,{projectId:s.short.projectId,objectId:w.current.objectId,revisionId:w.current.revisionId},e),{code:'PROJECT_NOT_ALLOWED'});
});
test('UX02a HTTP read-only access permits browse but rejects arbitrary fields, cross-project and write attempts',async t=>{
  const s=await ux02aFixture(t),w=s.short,host=await startWorkspace({root:s.root,policy:s.policy});t.after(()=>host.close());
  const ro=await client(host.sessions[1].url),p={projectId:w.projectId,objectId:w.current.objectId,revisionId:w.current.revisionId};
  assert.equal((await ro.call('av-browse',p)).ok,true);
  assert.equal((await ro.call('av-browse',{...p,branchId:w.branch})).ok,false);
  assert.equal((await ro.call('av-browse',{...p,objectId:s.serial.current.objectId})).ok,false);
  assert.equal((await ro.call('av-save',{...p,commandId:newId(),expectedHead:w.current.revisionId,proposal:w.body})).ok,false);
});
