import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './p0b-support.mjs';
import { Core,newId } from '../src/core.mjs';
import { createWorkspaceApplication,WRITING_API_VERSION } from '../src/workspace-application.mjs';
import { startWorkspace } from '../src/workspace.mjs';

async function fixture(t,transport) {
  const s=setup(t),document=s.core.execute(s.command('createDocument',{name:'新文字',purpose:'script',episodeId:null}));
  const actions=['edit','organize','approveRevision','adoptRevision'];
  const project={projectId:s.projectId,branchId:s.branch,members:s.members,access:s.members.map(m=>({actorId:m.actorId,actions}))};
  let calls,application,contexts;
  if(transport==='direct'){
    application=createWorkspaceApplication({core:s.core,reviewHost:(e,confirm)=>new Core(s.root,{members:e.members,confirm})});t.after(()=>application.close());
    contexts=s.members.map(m=>application.createContext({actorId:m.actorId,entries:new Map([[s.projectId,{...project,actorId:m.actorId,actions,session:s.core.openReviewSession(s.projectId,m.actorId)}]])}));
    calls=contexts.map(c=>(method,input)=>application.invoke(c,{version:WRITING_API_VERSION,method,input}));
  }else{
    const host=await startWorkspace({root:s.root,policy:{actorIds:s.members.map(m=>m.actorId),projects:[project]}});t.after(()=>host.close());
    calls=await Promise.all(host.sessions.map(async session=>{
      const url=new URL(session.url),origin=url.origin;
      const connect=await fetch(origin+'/api/connect',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({key:url.hash.slice(1)})});
      const cookie=connect.headers.get('set-cookie').split(';')[0];
      return async(method,input)=>{const r=await fetch(origin+'/api/v1',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify({version:WRITING_API_VERSION,method,input})});const data=await r.json();if(!data.ok)throw Object.assign(Error(data.error.code),data.error);return data.result;};
    }));
  }
  return {...s,document,calls,application,contexts,scope:{projectId:s.projectId,objectId:document.objectId}};
}

for(const transport of ['direct','http']){
  test(`${transport} v1 contract: drafts, immutable versions, exact forks and independent review share authority`,async t=>{
    const s=await fixture(t,transport),call=s.calls[0];
    assert.equal((await call('listProjects',{}))[0].project.projectId,s.projectId);
    assert.equal((await call('readDocument',s.scope)).state.head,null);
    const draft={...s.scope,commandId:newId(),branchId:s.branch,baseRevisionId:null,expectedDraftVersion:0,text:'长中文首稿 😀\n尚未留存'};
    const saved=await call('saveDraft',draft);assert.equal(saved.version,1);
    assert.deepEqual(await call('saveDraft',draft),saved);
    assert.equal((await call('readDocument',s.scope)).revisions.length,0);
    const first=await call('retainVersion',{...s.scope,commandId:newId(),branchId:s.branch,expectedDraftVersion:1,versionName:'  初稿 · 雨夜  '});
    assert.equal(first.author.actorId,s.members[0].actorId);
    assert.equal(first.versionName,'初稿 · 雨夜');assert.equal(first.nameVersion,1);assert.equal(first.versionNumber,1);
    const renamed=await call('renameRevision',{...s.scope,commandId:newId(),revisionId:first.revisionId,expectedNameVersion:1,versionName:'初稿 · 修订说明'});
    assert.deepEqual(renamed,{revisionId:first.revisionId,versionName:'初稿 · 修订说明',nameVersion:2,versionNumber:1});
    const second=await call('saveRevision',{...s.scope,commandId:newId(),expectedHead:first.revisionId,text:'明确留存第二稿'});
    const fork=await call('forkFromRevision',{...s.scope,commandId:newId(),sourceRevisionId:first.revisionId,name:'旧稿另写'});assert.notEqual(fork.branchId,s.branch);
    assert.equal((await call('readDocument',s.scope)).state.selection,null);
    for(const action of ['approveRevision','adoptRevision']){
      const commandId=newId(),review={...s.scope,commandId,revisionId:second.revisionId,expectedSelection:0,reason:'工程成员核验',action};
      const pending=await call('prepareReview',review);
      await assert.rejects(()=>s.calls[1]('answerReview',{reviewId:pending.reviewId,answer:pending.challenge}),/REVIEW_NOT_PENDING/);
      await call('answerReview',{reviewId:pending.reviewId,answer:pending.challenge});
      const outcome=await call('reviewOutcome',{...s.scope,commandId,revisionId:second.revisionId});assert.equal(outcome.applied,true);assert.equal(outcome.action,action);
      await assert.rejects(()=>call('prepareReview',review),/REVIEW_ALREADY_APPLIED/);
      await assert.rejects(()=>s.calls[1]('reviewOutcome',{...s.scope,commandId,revisionId:second.revisionId}),/ACTION_NOT_ALLOWED/);
      assert.equal((await call('readDocument',s.scope)).state.selection,action==='adoptRevision'?second.revisionId:null);
    }
    const doc=await call('readDocument',s.scope);assert.equal(doc.revisions.length,2);assert.equal(doc.directions.length,2);
    assert.equal(doc.revisions.find(r=>r.revisionId===first.revisionId).versionName,'初稿 · 修订说明');
  });
  test(`${transport} v1 contract: forged identity, stale review and scope escalation fail without blocking other writes`,async t=>{
    const s=await fixture(t,transport),call=s.calls[0];
    const first=await call('saveRevision',{...s.scope,commandId:newId(),expectedHead:null,text:'初稿'});
    await assert.rejects(()=>call('saveRevision',{...s.scope,commandId:newId(),expectedHead:first.revisionId,text:'伪造',actorId:s.members[1].actorId}),/INVALID_COMMAND/);
    await assert.rejects(()=>call('readDocument',{...s.scope,projectId:newId()}),/PROJECT_NOT_ALLOWED/);
    const pending=await call('prepareReview',{...s.scope,revisionId:first.revisionId,expectedSelection:0,reason:'读稿中',action:'approveRevision'});
    const second=await s.calls[1]('saveRevision',{...s.scope,commandId:newId(),expectedHead:first.revisionId,text:'另一人编辑'});assert.ok(second.revisionId);
    await assert.rejects(()=>call('answerReview',{reviewId:pending.reviewId,answer:pending.challenge}),/REVIEW_CHANGED/);
    assert.equal(s.query('reviewHistory',{branchId:s.branch,objectId:s.document.objectId}).length,0);
    if(s.application)await assert.rejects(()=>s.application.invoke({actorId:s.members[0].actorId},{version:WRITING_API_VERSION,method:'listProjects',input:{}}),/TRUSTED_CONTEXT_REQUIRED/);
  });
}

test('the local operator with organize may retitle one film without touching text, selection or project identity',async t=>{
  const s=await fixture(t,'direct'),{application,projectId,scope}=s,member=s.members[0];
  const original=application.authorizedEntry(s.contexts[0],projectId);
  const operator=application.createContext({actorId:member.actorId,operator:true,entries:new Map([[projectId,original]])});
  const edit=input=>application.invoke(operator,{version:WRITING_API_VERSION,method:'renameProject',input});
  const call=s.calls[0];
  await call('saveDraft',{...scope,branchId:s.branch,commandId:newId(),expectedDraftVersion:0,baseRevisionId:null,text:'镜子里，空椅子高了一截。'});
  const before=await call('readDocument',scope),project=(await call('listProjects',{}))[0].project;
  const input={projectId,commandId:newId(),expectedVersion:project.version,name:'留灯'};
  await assert.rejects(()=>call('renameProject',input),/ACTION_NOT_ALLOWED/);
  await assert.rejects(()=>edit({...input,actorId:member.actorId}),/INVALID_COMMAND/);
  await assert.rejects(()=>edit({...input,projectId:newId()}),/PROJECT_NOT_ALLOWED/);
  const changed=await edit(input);
  assert.equal(changed.projectId,projectId);assert.equal(changed.name,'留灯');
  assert.equal(changed.version,project.version+1);
  assert.deepEqual(await edit(input),changed);
  await assert.rejects(()=>edit({...input,name:'另一个名字'}),/IDEMPOTENCY_CONFLICT/);
  await assert.rejects(()=>edit({...input,commandId:newId(),name:'另一片名'}),/VERSION_CONFLICT/);
  const after=await call('readDocument',scope);
  assert.deepEqual({...after,project:before.project},before);
  assert.deepEqual((await call('listProjects',{}))[0].project,changed);
  application.updateActions(projectId,member.actorId,['edit']);
  await assert.rejects(()=>edit(input),/ACTION_NOT_ALLOWED/);
  await assert.rejects(()=>edit({...input,commandId:newId(),expectedVersion:changed.version,name:'不应改名'}),/ACTION_NOT_ALLOWED/);
});
