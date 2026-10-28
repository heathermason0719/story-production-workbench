import test from 'node:test';
import assert from 'node:assert/strict';
import {setup} from './p0b-support.mjs';
import {newId} from '../src/contracts.mjs';
import {startWorkspace} from '../src/workspace.mjs';
import {facts,contentBytes} from './p0d-support.mjs';
import {join} from 'node:path';
import {createStudioAdapter} from '../web/studio-api.js';
import {avFixture} from './av-fixture.mjs';
import {createWritingClient} from '../web/writing-client.js';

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
  assert.ok(calls.every(c=>['/api/connect','inspectSession','listProjects','listDocuments','readDocument','listCreationPlans','readCreationPlan','/api/navigation'].includes(c)));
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

test('studio explicit editing uses the original Core and lost retain response replays one unchanged version',async t=>{
  const s=setup(t),objectId=s.core.execute(s.command('createDocument',{name:'准确保存目标',purpose:'script',episodeId:null})).objectId;
  const first=s.revision(objectId,'原保存稿'),host=await startWorkspace({root:s.root,policy:{actorIds:[s.members[0].actorId],projects:[{projectId:s.projectId,branchId:s.branch,members:s.members,access:[{actorId:s.members[0].actorId,actions:['edit']}]}]}});
  t.after(()=>host.close());const url=new URL(host.sessions[0].url),retains=[];let cookie='',loseReply=true;
  const adapter=createStudioAdapter({fetchImpl:async(path,options)=>{const payload=JSON.parse(options.body),response=await fetch(url.origin+path,{...options,headers:{...options.headers,Origin:url.origin,Cookie:cookie}});if(response.headers.has('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];
    if(payload.method==='retainVersion'){retains.push(payload.input);if(loseReply){loseReply=false;await response.json();throw Error('reply lost after Core accepted');}}return response;
  }});
  await adapter.connect(url.hash.slice(1));const values=new Map(),storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)},client=createWritingClient({actorId:s.members[0].actorId,storage,invoke:adapter.action});
  await client.operation('draft/'+objectId,'saveDraft',{projectId:s.projectId,objectId,branchId:s.branch,commandId:newId(),baseRevisionId:first.revisionId,expectedDraftVersion:0,text:'手工新稿'});
  const key='retain/draft/'+objectId,input={projectId:s.projectId,objectId,branchId:s.branch,commandId:newId(),expectedDraftVersion:1};
  await assert.rejects(client.operation(key,'retainVersion',input),/连接中断/);
  const remount=createWritingClient({actorId:s.members[0].actorId,storage,invoke:adapter.action});const result=await remount.operation(key,'retainVersion',{...input,commandId:newId(),expectedDraftVersion:99});
  assert.equal(retains.length,2);assert.deepEqual(retains[1],retains[0]);
  const view=await adapter.read({projectId:s.projectId,objectId,revisionId:result.revisionId,panel:'script'});
  assert.equal(view.revision.content.text,'手工新稿');assert.equal(view.document.revisions.length,2);assert.equal(view.document.state.selection,null);assert.equal(view.document.reviews.length,0);
  assert.throws(()=>adapter.action('executeArbitraryCommand',{}),/ACTION_NOT_ALLOWED/);
});

test('studio reads exact plan process identities without generating or mutating the arranged work',async t=>{
 const s=setup(t),objectId=s.core.execute(s.command('createDocument',{name:'人工大纲',purpose:'outline',episodeId:null})).objectId,r=s.revision(objectId,'明确人工故事依据。');
 const host=await startWorkspace({root:s.root,policy:{actorIds:[s.members[0].actorId],projects:[{projectId:s.projectId,branchId:s.branch,members:s.members,access:[{actorId:s.members[0].actorId,actions:['edit','createWriting']}]}]}});t.after(()=>host.close());const url=new URL(host.sessions[0].url);let cookie='';const calls=[];
 const adapter=createStudioAdapter({fetchImpl:async(path,options)=>{calls.push(JSON.parse(options.body).method??path);const response=await fetch(url.origin+path,{...options,headers:{...options.headers,Origin:url.origin,Cookie:cookie}});if(response.headers.has('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];return response;}});await adapter.connect(url.hash.slice(1));
 const plan=await adapter.action('organizeCreation',{projectId:s.projectId,commandId:newId(),title:'本次短片',instruction:'依据人工稿完成短片。',basis:{objectId,revisionId:r.revisionId,branchId:s.branch},episodeIds:[],output:'script',existing:[{episodeId:null,role:'outline',objectId,revisionId:r.revisionId,branchId:s.branch}],continuity:'continuity/v1'}),before={facts:facts(join(s.root,s.projectId)),bytes:contentBytes(join(s.root,s.projectId))};calls.length=0;
 const view=await adapter.read({projectId:s.projectId,objectId,panel:'outline'});assert.equal(view.creationPlans.length,1);assert.equal(view.creationPlans[0].planId,plan.planId);assert.equal(view.creationPlans[0].targets.find(t=>t.role==='basis').objectId,objectId);assert.ok(view.creationPlans[0].targets.some(t=>t.role==='draft'&&!t.output));assert.ok(calls.includes('readCreationPlan'));assert.ok(!calls.includes('startCreation'));assert.deepEqual({facts:facts(join(s.root,s.projectId)),bytes:contentBytes(join(s.root,s.projectId))},before);
});
