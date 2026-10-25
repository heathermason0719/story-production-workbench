import test from 'node:test';
import assert from 'node:assert/strict';
import {setup} from './p0b-support.mjs';
import {newId} from '../src/contracts.mjs';
import {startWorkspace} from '../src/workspace.mjs';
import {facts,contentBytes} from './p0d-support.mjs';
import {join} from 'node:path';
import {createStudioAdapter} from '../web/studio-api.js';
import {avFixture} from './av-fixture.mjs';

test('studio reads exact saved text and adoption from real Core without mutating facts or invoking writing',async t=>{
  const s=setup(t),objectId=s.core.execute(s.command('createDocument',{name:'同名文稿',purpose:'script',episodeId:null})).objectId;
  const first=s.revision(objectId,'旧稿正文'),second=s.revision(objectId,'新稿正文',[first.revisionId]);
  await s.adopt(objectId,first.revisionId);
  const session=s.core.openReviewSession(s.projectId,s.members[0].actorId);
  const fork=s.core.executeHumanRevision(s.command('createDirection',{objectId,homeBranchId:s.branch,sourceRevisionId:first.revisionId,name:'另一写法'}),session);
  const host=await startWorkspace({root:s.root,policy:{actorIds:[s.members[0].actorId],projects:[{projectId:s.projectId,branchId:s.branch,members:s.members,access:[{actorId:s.members[0].actorId,actions:[]}]}]},writingRuntime:{catalog(){throw Error('unexpected catalog');}}});
  t.after(()=>host.close());const url=new URL(host.sessions[0].url);let cookie='';const calls=[];
  const adapter=createStudioAdapter({fetchImpl:async(path,options)=>{
    const body=JSON.parse(options.body);calls.push(body.method??path);
    const response=await fetch(url.origin+path,{...options,headers:{...options.headers,Origin:url.origin,Cookie:cookie}});
    if(response.headers.has('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];return response;
  }});
  await adapter.connect(url.hash.slice(1));
  const before={facts:facts(join(s.root,s.projectId)),bytes:contentBytes(join(s.root,s.projectId))};
  assert.equal((await adapter.session()).actorId,s.members[0].actorId);
  assert.equal((await adapter.projects())[0].project.projectId,s.projectId);
  const view=await adapter.read({projectId:s.projectId,objectId,revisionId:first.revisionId,directionId:fork.branchId,panel:'script'});
  assert.equal(view.revision.content.text,'旧稿正文');assert.equal(view.revision.revisionId,first.revisionId);
  assert.equal(view.document.state.selection,first.revisionId);assert.equal(view.document.state.head,second.revisionId);
  assert.equal(view.position.directionId,fork.branchId);
  const latest=await adapter.read({projectId:s.projectId,objectId,panel:'script'});
  assert.equal(latest.position.revisionId,second.revisionId);
  await assert.rejects(()=>adapter.read({projectId:s.projectId,objectId,revisionId:newId()}),/NAV_REVISION_MISMATCH/);
  await assert.rejects(()=>adapter.read({projectId:newId(),objectId}),/PROJECT_NOT_ALLOWED/);
  assert.deepEqual({facts:facts(join(s.root,s.projectId)),bytes:contentBytes(join(s.root,s.projectId))},before);
  assert.ok(calls.every(c=>['/api/connect','inspectSession','listProjects','listDocuments','readDocument','/api/navigation'].includes(c)));
  assert.equal(adapter.invoke,undefined);
});

test('studio recognizes a registered media document even when its manifest uses text/v1',async t=>{
  const s=avFixture(t),plan=s.create('已登记视听方案'),saved=s.save(plan.objectId,s.proposal());
  const host=await startWorkspace({root:s.root,policy:{actorIds:[s.members[0].actorId],projects:[{projectId:s.projectId,branchId:s.branch,members:s.members,access:[{actorId:s.members[0].actorId,actions:[]}]}]}});t.after(()=>host.close());
  const url=new URL(host.url),calls=[];let cookie='';
  const adapter=createStudioAdapter({fetchImpl:async(path,options)=>{calls.push(JSON.parse(options.body).method??path);const r=await fetch(url.origin+path,{...options,headers:{...options.headers,Origin:url.origin,Cookie:cookie}});if(r.headers.has('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];return r;}});
  await adapter.connect(url.hash.slice(1));
  const view=await adapter.read({projectId:s.projectId,objectId:plan.objectId,revisionId:saved.revisionId,panel:'production'});
  assert.equal(view.catalog.target.type,'av');assert.equal(view.catalog.target.path,'/av');
  assert.equal(view.position.revisionId,saved.revisionId);assert.equal(view.document,null);assert.equal(view.revision,null);
  assert.ok(!calls.includes('readDocument'));
});
