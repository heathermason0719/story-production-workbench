import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {resolve,join} from 'node:path';
import {setup} from './p0b-support.mjs';
import {Core,newId} from '../src/core.mjs';
import {canonical,hash} from '../src/contracts.mjs';
import {createDiscussionService} from '../src/discussion-service.mjs';
import {startWorkspace} from '../src/workspace.mjs';

const pick=accountId=>({accountId,accountHash:hash(accountId),cliVersion:'0.164.0',executableHash:hash('synthetic-cli'),codeModeHostHash:hash('synthetic-host'),model:'catalog-'+accountId,reasoningEffort:accountId==='main'?'high':'medium'});
function fixture(t){
  const parent=resolve('tmp/u2/unit');mkdirSync(parent,{recursive:true,mode:0o700});const s=setup(t,parent);
  const session=s.core.openReviewSession(s.projectId,s.members[0].actorId),other=s.core.openReviewSession(s.projectId,s.members[1].actorId);
  const document=s.core.execute(s.command('createDocument',{name:'合成讨论对象',purpose:'script',episodeId:null}));
  const revision=s.core.executeHumanRevision(s.command('createRevision',{objectId:document.objectId,branchId:s.branch,expectedHead:null,parentRevisionIds:[],content:{schema:'text/v1',text:'人工保存的准确原稿'},inputs:[]}),session);
  const e={projectId:s.projectId,branchId:s.branch,actorId:s.members[0].actorId,session,actions:['controlAgent','executeAgent']};
  const request={projectId:s.projectId,objectId:document.objectId,commandId:newId(),threadId:null,expectedLastTurnId:null,selection:pick('main'),instruction:'讨论人物选择，不要修改文稿。',materials:[{documentId:document.objectId,revisionId:revision.revisionId}]};
  let resolves=0,launches=0,recoveries=0,unavailable=false;const handles=[];
  const runtime={mode:'synthetic',catalog:async()=>['main','alt'].map(id=>({id,label:id,available:true,...pick(id),models:[{model:'catalog-'+id,label:id,defaultEffort:pick(id).reasoningEffort,efforts:[{value:pick(id).reasoningEffort}]}]})),resolve:async selection=>{resolves++;if(unavailable)throw Object.assign(Error('WRITING_ACCOUNT_CHANGED'),{code:'WRITING_ACCOUNT_CHANGED'});return {mode:'synthetic',selection:structuredClone(selection)};}};
  const start=async({runtime,thread,turn,onObservation})=>{
    launches++;onObservation({nativeThreadId:'native-'+thread.threadId});onObservation({status:'running',nativeTurnId:'native-'+turn.turnId});
    let finish;const completion=new Promise(resolve=>{finish=result=>resolve(result);});
    const handle={completion,cancel:()=>finish({status:'unknown',diagnostic:'DISCUSSION_CANCEL_UNCONFIRMED'})};handles.push({...handle,finish,runtime,thread,turn,onObservation});return handle;
  };
  const recover=async({turn})=>{recoveries++;return {status:'completed',nativeTurnId:'native-'+turn.turnId,assistantText:'找回原讨论回复',diagnostic:null};};
  const create=()=>createDiscussionService({core:s.core,runtime,start,recover});const service=create();t.after(()=>service.close());
  const locator=r=>({projectId:s.projectId,objectId:document.objectId,threadId:r.thread.threadId,turnId:r.turn.turnId});
  return {...s,e,other,request,runtime,start,recover,create,service,handles,locator,document,revision,counts:()=>({resolves,launches,recoveries}),unavailable:value=>{unavailable=value;}};
}
test('discussion preparation is no-inference, replay survives catalog outage and result preserves every writing fact',async t=>{
  const s=fixture(t),scope={projectId:s.projectId,objectId:s.document.objectId};
  const before=s.query('workspaceDocument',{branchId:s.branch,objectId:s.document.objectId});
  const prepared=await s.service.invoke('prepareDiscussion',s.request,s.e);assert.equal(s.counts().launches,0);
  s.unavailable(true);assert.equal((await s.service.invoke('prepareDiscussion',s.request,s.e)).replayed,true);assert.equal(s.counts().resolves,1);
  await assert.rejects(()=>s.service.invoke('prepareDiscussion',{...s.request,instruction:'同键改写'},s.e),/IDEMPOTENCY_CONFLICT/);
  s.unavailable(false);await s.service.invoke('startDiscussion',s.locator(prepared),s.e);
  assert.equal(s.handles[0].runtime.selection.accountId,'main');
  await s.runtime.resolve(pick('alt'));
  s.handles[0].finish({status:'completed',nativeTurnId:'native-'+prepared.turn.turnId,assistantText:'仅为讨论建议，不写入正文',diagnostic:null});await new Promise(r=>setImmediate(r));
  const read=await s.service.invoke('readDiscussion',{...scope,threadId:prepared.thread.threadId},s.e);
  assert.equal(read.turns[0].assistantText,'仅为讨论建议，不写入正文');assert.equal(read.thread.selection.accountId,'main');
  assert.equal(canonical(s.query('workspaceDocument',{branchId:s.branch,objectId:s.document.objectId})),canonical(before));
  assert.equal((await s.service.invoke('startDiscussion',s.locator(prepared),s.e)).replayed,true);assert.equal(s.counts().launches,1);
});
test('scope and current permissions fence both accounts, members, objects and anonymous context',async t=>{
  const s=fixture(t),prepared=await s.service.invoke('prepareDiscussion',s.request,s.e);
  await assert.rejects(()=>s.service.invoke('prepareDiscussion',{...s.request,commandId:newId()},{...s.e,actions:['edit']}),/ACTION_NOT_ALLOWED/);
  await assert.rejects(()=>s.service.invoke('readDiscussion',{projectId:s.projectId,objectId:s.document.objectId,threadId:prepared.thread.threadId},{...s.e,session:s.other,actorId:s.members[1].actorId}),/DISCUSSION/);
  await assert.rejects(()=>s.service.invoke('startDiscussion',{...s.locator(prepared),selection:pick('alt')},s.e),/INVALID_COMMAND/);
  assert.deepEqual((await s.service.invoke('readDiscussionState',{projectId:s.projectId,objectId:null},s.e)).threads,[]);
  await assert.rejects(()=>s.service.invoke('startDiscussion',{...s.locator(prepared),objectId:newId()},s.e),/DOCUMENT_NOT_FOUND|DISCUSSION/);
  assert.equal(s.counts().launches,0);
});
test('concurrent start resolves frozen identity but only one durable claim launches',async t=>{
  const s=fixture(t),prepared=await s.service.invoke('prepareDiscussion',s.request,s.e),locator=s.locator(prepared);
  const outcomes=await Promise.allSettled([s.service.invoke('startDiscussion',locator,s.e),s.service.invoke('startDiscussion',locator,s.e)]);
  assert.equal(s.counts().launches,1);assert.ok(outcomes.some(r=>r.status==='fulfilled'));
  s.handles[0].finish({status:'completed',nativeTurnId:'native-'+prepared.turn.turnId,assistantText:'原任务回答',diagnostic:null});await new Promise(r=>setImmediate(r));
});
test('host interruption and restart keep unknown result; explicit recovery reads original without resubmission',async t=>{
  const s=fixture(t),prepared=await s.service.invoke('prepareDiscussion',s.request,s.e),locator=s.locator(prepared);
  await s.service.invoke('startDiscussion',locator,s.e);await s.service.close();
  const next=s.create();t.after(()=>next.close());
  const state=await next.invoke('readDiscussionState',{projectId:s.projectId,objectId:s.document.objectId},s.e);assert.equal(state.threads[0].status,'unknown');assert.equal(s.counts().launches,1);
  await assert.rejects(()=>next.invoke('prepareDiscussion',{...s.request,commandId:newId(),threadId:prepared.thread.threadId,expectedLastTurnId:prepared.turn.turnId},s.e),/DISCUSSION/);
  await next.invoke('startDiscussion',locator,s.e);assert.equal(s.counts().launches,1);
  const found=await next.invoke('recoverDiscussion',locator,s.e);assert.equal(found.assistantText,'找回原讨论回复');assert.equal(s.counts().recoveries,1);assert.equal(s.counts().launches,1);
});
test('late completion is retained after membership revocation and remains isolated',async t=>{
  const s=fixture(t),short=new Core(s.root,{members:s.members,confirm:()=>''});
  const e={...s.e,session:short.openReviewSession(s.projectId,s.members[0].actorId)};
  const prepared=await s.service.invoke('prepareDiscussion',s.request,e);await s.service.invoke('startDiscussion',s.locator(prepared),e);
  const db=new DatabaseSync(join(s.root,s.projectId,'metadata.sqlite'));db.prepare('UPDATE review_members SET active=0 WHERE actor_id=?').run(s.members[0].actorId);db.close();s.handles[0].finish({status:'completed',nativeTurnId:'native-'+prepared.turn.turnId,assistantText:'会话到期后到达的原讨论',diagnostic:null});await new Promise(r=>setImmediate(r));
  await assert.rejects(()=>s.service.invoke('readDiscussion',{projectId:s.projectId,objectId:s.document.objectId,threadId:prepared.thread.threadId},e),/INVALID_MEMBER_SESSION/);
  s.core.openReviewSession(s.projectId,s.members[0].actorId);
  const value=await s.service.invoke('readDiscussion',{projectId:s.projectId,objectId:s.document.objectId,threadId:prepared.thread.threadId},s.e);assert.equal(value.turns[0].status,'completed');
});
test('HTTP application wiring preserves per-member discussion history and denies forged scope and permissions',async t=>{
  const s=fixture(t),actions=['edit','controlAgent','executeAgent'];
  const host=await startWorkspace({root:s.root,policy:{actorIds:s.members.map(m=>m.actorId),projects:[{projectId:s.projectId,branchId:s.branch,members:s.members,access:s.members.map((m,i)=>({actorId:m.actorId,actions:i===0?actions:['edit']}))}]},writingRuntime:s.runtime,discussionStart:s.start,discussionRecover:s.recover});t.after(()=>host.close());
  const calls=await Promise.all(host.sessions.map(async session=>{
    const url=new URL(session.url),origin=url.origin;
    const connect=await fetch(origin+'/api/connect',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({key:url.hash.slice(1)})});
    const cookie=connect.headers.get('set-cookie').split(';')[0];
    return async(method,input)=>{const r=await fetch(origin+'/api/v1',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify({version:'workbench/writing/v1',method,input})});const data=await r.json();if(!data.ok)throw Object.assign(Error(data.error.code),data.error);return data.result;};
  }));
  const prepared=await calls[0]('prepareDiscussion',s.request),locator=s.locator(prepared),scope={projectId:s.projectId,objectId:s.document.objectId};
  assert.equal((await calls[0]('readDiscussionState',scope)).threads.length,1);
  assert.equal((await calls[1]('readDiscussionState',scope)).threads.length,0);
  await assert.rejects(()=>calls[1]('startDiscussion',locator),/ACTION_NOT_ALLOWED/);
  await assert.rejects(()=>calls[0]('readDiscussion',{...scope,projectId:newId(),threadId:prepared.thread.threadId}),/PROJECT_NOT_ALLOWED/);
  await assert.rejects(()=>calls[0]('startDiscussion',{...locator,actorId:s.members[1].actorId}),/INVALID_COMMAND/);
  await calls[0]('startDiscussion',locator);s.handles[0].finish({status:'completed',nativeTurnId:'native-'+prepared.turn.turnId,assistantText:'HTTP 原账户讨论结果',diagnostic:null});await new Promise(r=>setImmediate(r));
  assert.equal((await calls[0]('readDiscussion',{...scope,threadId:prepared.thread.threadId})).turns[0].assistantText,'HTTP 原账户讨论结果');
  await calls[0]('startDiscussion',locator);assert.equal(s.counts().launches,1);
  const projectDiscussion=await calls[0]('prepareDiscussion',{...s.request,objectId:null,materials:[],commandId:newId(),selection:pick('alt')});
  assert.equal((await calls[0]('readDiscussionState',{...scope,objectId:null})).threads[0].threadId,projectDiscussion.thread.threadId);
  assert.equal((await calls[0]('readDiscussionState',scope)).threads[0].selection.accountId,'main');
});

test('discussion history uses the original prompt and turn count without changing facts or member isolation',async t=>{
  const s=fixture(t),scope={projectId:s.projectId,objectId:s.document.objectId};
  const first=await s.service.invoke('prepareDiscussion',s.request,s.e);await s.service.invoke('startDiscussion',s.locator(first),s.e);
  s.handles[0].finish({status:'completed',nativeTurnId:'native-'+first.turn.turnId,assistantText:'先把冲突放进人物动作里。',diagnostic:null});await new Promise(r=>setImmediate(r));
  await s.service.invoke('prepareDiscussion',{...s.request,commandId:newId(),threadId:first.thread.threadId,expectedLastTurnId:first.turn.turnId,instruction:'再说说第二种可能。'},s.e);
  const before=s.query('workspaceDocument',{branchId:s.branch,objectId:s.document.objectId});
  const state=await s.service.invoke('readDiscussionState',scope,s.e);assert.equal(state.threads[0].title,s.request.instruction);assert.equal(state.threads[0].turnCount,2);
  assert.deepEqual((await s.service.invoke('readDiscussionState',scope,{...s.e,actorId:s.members[1].actorId,session:s.other})).threads,[]);
  assert.deepEqual(s.query('workspaceDocument',{branchId:s.branch,objectId:s.document.objectId}),before);assert.equal(s.counts().launches,1);
});

test('HTTP service preparation freezes an explicitly selected completed reply without dispatching it',async t=>{
 const s=fixture(t),first=await s.service.invoke('prepareDiscussion',s.request,s.e),host=s.core.discussionHost(),key={projectId:s.projectId,threadId:first.thread.threadId,turnId:first.turn.turnId};host.claim(key);host.observe({...key,patch:{status:'completed',nativeTurnId:'synthetic-original',assistantText:'**递出钥匙**\n原回复的下一行。'}});
 const next=await s.service.invoke('prepareDiscussion',{...s.request,commandId:newId(),threadId:first.thread.threadId,expectedLastTurnId:first.turn.turnId,replyReference:{threadId:first.thread.threadId,turnId:first.turn.turnId}},s.e);assert.equal(next.turn.snapshot.replyReference.text,'**递出钥匙**\n原回复的下一行。');assert.equal(s.counts().launches,0);
});
