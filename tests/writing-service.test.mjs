import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './p0b-support.mjs';
import { newId } from '../src/core.mjs';
import { createWritingService } from '../src/writing-service.mjs';
const executor={id:'codex-cli',version:'0.160.1',model:'gpt-6-astra'};
function fixture(t){
  const s=setup(t),session=s.core.openReviewSession(s.projectId,s.members[0].actorId);
  const idea=s.core.execute(s.command('createDocument',{name:'故事想法',purpose:'intent',episodeId:null})),target=s.core.execute(s.command('createDocument',{name:'大纲',purpose:'outline',episodeId:null}));
  const rev=s.core.executeHumanRevision(s.command('createRevision',{objectId:idea.objectId,branchId:s.branch,expectedHead:null,parentRevisionIds:[],content:{schema:'text/v1',text:'合成：旧钟铺中的告别。'},inputs:[]}),session);
  const e={actorId:s.members[0].actorId,projectId:s.projectId,branchId:s.branch,session,actions:['controlAgent','executeAgent']};
  const request={projectId:s.projectId,objectId:target.objectId,commandId:newId(),expectedHead:null,expectedControlVersion:0,instruction:'根据故事想法写一个温暖的故事大纲。',materials:[{documentId:idea.objectId,revisionId:rev.revisionId,descendants:false}],maxCalls:3,expiresAt:Date.now()+3600000};
  let launches=0;
  const service=createWritingService({core:s.core,runtime:{executor,accountLabel:'synthetic-test',mode:'synthetic'},start:async({core,projectId,policy,binding,commandId})=>{launches++;const run=core.controlledExecutionHost(policy).execute({projectId,commandId,type:'createExecutionRun',expectedVersion:null,payload:{responsibility:'writing',binding,maxIterations:1,maxAttempts:1}});return {runId:run.runId,completion:Promise.resolve({synthetic:true}),cancel:()=>{}};}});
  t.after(()=>service.close());return {...s,session,e,idea:rev,target,request,service,launches:()=>launches};
}
test('writing application prepares first empty target through persistent contract; launch remains separate and replay binds exact input',async t=>{
  const s=fixture(t),r=await s.service.invoke('prepareWriting',s.request,s.e);
  assert.equal(s.launches(),0);assert.equal(s.query('branchObject',{branchId:s.branch,objectId:s.target.objectId}).head,null);
  const run=s.query('executionRun',{runId:r.runId}),snapshot=s.query('contextSnapshot',{snapshotId:run.spec.binding.snapshotId});
  assert.equal(run.spec.binding.expectedHead,null);assert.equal(snapshot.request.prompt.text,s.request.instruction);
  const readable=await s.service.invoke('readWritingState',{projectId:s.projectId,objectId:s.target.objectId},s.e);
  assert.equal(readable.runs.find(run=>run.runId===r.runId).instruction,s.request.instruction);
  assert.equal(snapshot.request.materials[0].reference.revisionId,s.idea.revisionId);
  assert.deepEqual(await s.service.invoke('prepareWriting',s.request,s.e),{...r,replayed:true});
  await assert.rejects(()=>s.service.invoke('prepareWriting',{...s.request,instruction:'同键改指令'},s.e),/IDEMPOTENCY_CONFLICT/);
  assert.equal(s.query('projectControl').history.length,4);
  await s.service.invoke('startWriting',{projectId:s.projectId,objectId:s.target.objectId,runId:r.runId},s.e);assert.equal(s.launches(),1);
});
test('writing application rejects old edit authority, arbitrary executor, source changes and empty redelegation bypass',async t=>{
  const s=fixture(t);
  await assert.rejects(()=>s.service.invoke('prepareWriting',s.request,{...s.e,actions:['edit']}),/ACTION_NOT_ALLOWED/);
  await assert.rejects(()=>s.service.invoke('prepareWriting',{...s.request,executor},s.e),/INVALID_WRITING_REQUEST/);
  const r=await s.service.invoke('prepareWriting',s.request,s.e);
  const state=await s.service.invoke('readWritingState',{projectId:s.projectId,objectId:s.target.objectId},s.e);
  await s.service.invoke('takeoverWriting',{projectId:s.projectId,objectId:s.target.objectId,commandId:newId(),expectedControlVersion:state.control.version,text:'我先接手'},s.e);
  await assert.rejects(()=>s.service.invoke('startWriting',{projectId:s.projectId,objectId:s.target.objectId,runId:r.runId},s.e),/CONTROL_NOT_CURRENT/);
  const next={...s.request,commandId:newId(),expectedControlVersion:s.query('projectControl').version};
  await assert.rejects(()=>s.service.invoke('prepareWriting',next,s.e),/REDELEGATION_START_REQUIRED/);
  assert.equal(s.launches(),0);
});
test('another first target preserves prior default rules and partial preparation replays original control records',async t=>{
  const s=fixture(t);await s.service.invoke('prepareWriting',s.request,s.e);
  const d=s.core.execute(s.command('createDocument',{name:'人物设定',purpose:'setting',episodeId:null}));
  const p={...s.request,commandId:newId(),objectId:d.objectId,expectedControlVersion:s.query('projectControl').version,instruction:'创建人物设定'};
  await s.service.invoke('prepareWriting',p,s.e);
  for(const documentId of [s.target.objectId,d.objectId])assert.equal(s.query('effectiveControl',{branchId:s.branch,documentId,responsibility:'writing'}).allowed,true);
  assert.equal(s.query('projectControl').history.filter(r=>r.kind==='setCreationContract').length,1);
  assert.equal(s.query('branchObject',{branchId:s.branch,objectId:d.objectId}).head,null);
});
test('human first draft can receive its first persistent delegation without an earlier AI contract',async t=>{
  const s=fixture(t),revision=s.core.executeHumanRevision(s.command('createRevision',{objectId:s.target.objectId,branchId:s.branch,expectedHead:null,parentRevisionIds:[],content:{schema:'text/v1',text:'人工先写的真实初稿（合成测试）'},inputs:[]}),s.session);
  const p={...s.request,expectedHead:revision.revisionId,materials:[...s.request.materials,{documentId:s.target.objectId,revisionId:revision.revisionId,descendants:false}]};
  assert.equal(s.query('projectControl').contract,null);
  const r=await s.service.invoke('prepareWriting',p,s.e);
  assert.ok(s.query('projectControl').contract);assert.equal(s.query('executionRun',{runId:r.runId}).spec.binding.expectedHead,revision.revisionId);
  assert.deepEqual(await s.service.invoke('prepareWriting',p,s.e),{...r,replayed:true});
  assert.equal(s.query('revisions',{objectId:s.target.objectId}).length,1);
});
