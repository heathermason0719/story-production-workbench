import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {setup} from './p0b-support.mjs';
import {Core,newId} from '../src/core.mjs';
import {canonical,hash} from '../src/contracts.mjs';
import {createDiscussionService} from '../src/discussion-service.mjs';
import {createCreationService} from '../src/creation-service.mjs';
import {workspaceNotes} from '../src/workspace-notes.mjs';
import {validateDiscussionFacts} from '../src/discussion.mjs';
import {createBackup,restoreBackup} from '../src/backup.mjs';
import {facts,contentBytes} from './p0d-support.mjs';

const parent=resolve('tmp/u2/sm/unit');mkdirSync(parent,{recursive:true});
const selection={accountId:'synthetic',accountHash:hash('synthetic-story-account'),cliVersion:'0.164.0',executableHash:hash('synthetic-story-cli'),codeModeHostHash:hash('synthetic-story-host'),model:'synthetic-story-discussion',reasoningEffort:'high'};
function fixture(t){
  const s=setup(t,parent),session=s.core.openReviewSession(s.projectId,s.members[0].actorId),other=s.core.openReviewSession(s.projectId,s.members[1].actorId),objectId=s.core.execute(s.command('createDocument',{name:'共同的已保存文稿',purpose:'script',episodeId:null})).objectId,revision=s.revision(objectId,'原稿：她把铜钥匙放在桌上。🌧️');
  const route=(type,p={})=>s.core.queryForMember({projectId:s.projectId,type,homeBranchId:s.branch,...p},session),a=route('storyRoute',{routeId:route('storyRoutes').routes[0].routeId}),b=s.core.executeHumanRevision(s.command('forkStoryRoute',{homeBranchId:s.branch,routeId:a.routeId,expectedVersion:a.version,expectedToken:a.token,name:'B 故事'}),session);
  const e={actorId:s.members[0].actorId,projectId:s.projectId,branchId:s.branch,session,actions:['controlAgent','executeAgent']},counts={catalog:0,resolve:0,start:0,recover:0},records=[];
  const runtime={mode:'synthetic',catalog:async()=>{counts.catalog++;return [{id:'synthetic',models:[{model:selection.model}]}];},resolve:async chosen=>{counts.resolve++;return {mode:'synthetic',selection:structuredClone(chosen)};}};
  const start=async({runtime,thread,turn,onObservation})=>{counts.start++;records.push({runtime,thread,turn});onObservation({nativeThreadId:'native-'+thread.threadId,nativeTurnId:'native-'+turn.turnId,status:'running'});return {completion:Promise.resolve({status:'completed',nativeTurnId:'native-'+turn.turnId,assistantText:'合成答复：'+turn.instruction+'\n'+turn.snapshot.materials.map(m=>m.text).join('\n'),diagnostic:null})};};
  const recover=async({turn})=>{counts.recover++;return {status:'completed',nativeTurnId:'native-'+turn.turnId,assistantText:'核对找回的 B 原答复',diagnostic:null};};
  const service=createDiscussionService({core:s.core,runtime,start,recover}),call=(method,p,entry=e)=>service.invoke(method,{projectId:s.projectId,objectId,...p},entry);t.after(()=>service.close());
  const input=(p={})=>({commandId:newId(),threadId:null,expectedLastTurnId:null,selection,instruction:'讨论她为何递出钥匙。',materials:[{documentId:objectId,revisionId:revision.revisionId}],...p}),locator=(prepared,routeId)=>({threadId:prepared.thread.threadId,turnId:prepared.turn.turnId,...(routeId!==undefined?{routeId}:{})});
  const complete=async prepared=>{await call('startDiscussion',locator(prepared,prepared.turn.snapshot.routeId));await new Promise(resolve=>setImmediate(resolve));};
  return {...s,session,other,objectId,revision,a,b,e,counts,records,route,service,call,input,locator,complete};
}

test('route discussions isolate original private threads and preserve exact quoted replies through the synthetic runtime',async t=>{
  const s=fixture(t),legacy=await s.call('prepareDiscussion',s.input()),defaultInput=s.input({routeId:s.a.routeId,instruction:'A 明确讨论'}),a=await s.call('prepareDiscussion',defaultInput),bInput=s.input({routeId:s.b.routeId,instruction:'B 明确讨论'}),b=await s.call('prepareDiscussion',bInput);
  assert.equal(legacy.turn.snapshot.schema,'discussion-snapshot/v1');assert.equal(b.turn.snapshot.schema,'discussion-snapshot/v3');assert.equal(b.turn.snapshot.routeId,s.b.routeId);
  assert.deepEqual((await s.call('readDiscussionState',{routeId:s.a.routeId})).threads.map(t=>t.threadId).sort(),[legacy.thread.threadId,a.thread.threadId].sort());assert.deepEqual((await s.call('readDiscussionState',{routeId:s.b.routeId})).threads.map(t=>t.threadId),[b.thread.threadId]);
  assert.deepEqual((await s.call('readDiscussionState',{})).threads.map(t=>t.threadId).sort(),[legacy.thread.threadId,a.thread.threadId].sort());
  const resolves=s.counts.resolve,replayed=await s.call('prepareDiscussion',bInput);assert.equal(replayed.replayed,true);assert.equal(s.counts.resolve,resolves);assert.equal(replayed.thread.threadId,b.thread.threadId);
  for(const method of ['readDiscussion','startDiscussion','recoverDiscussion','cancelDiscussion']){
    const p=method==='readDiscussion'?{threadId:b.thread.threadId}:{...s.locator(b)};
    await assert.rejects(()=>s.call(method,{...p,routeId:s.a.routeId}),/DISCUSSION_ROUTE_MISMATCH/);await assert.rejects(()=>s.call(method,p),/DISCUSSION_ROUTE_MISMATCH/);
    await assert.rejects(()=>s.call(method,{...p,routeId:s.b.routeId},{...s.e,actorId:s.members[1].actorId,session:s.other}),/DISCUSSION_SCOPE_MISMATCH/);
  }
  const before=facts(join(s.root,s.projectId));await s.complete(b);assert.equal(s.counts.start,1);assert.equal(s.records[0].turn.snapshot.routeId,s.b.routeId);
  const bRead=await s.call('readDiscussion',{routeId:s.b.routeId,threadId:b.thread.threadId}),reply=bRead.turns[0].assistantText,nextInput=s.input({routeId:s.b.routeId,threadId:b.thread.threadId,expectedLastTurnId:b.turn.turnId,instruction:'请解释刚才的建议。',replyReference:{threadId:b.thread.threadId,turnId:b.turn.turnId}}),next=await s.call('prepareDiscussion',nextInput);
  assert.deepEqual(next.turn.snapshot.replyReference,{...nextInput.replyReference,text:reply,textHash:hash(reply)});assert.equal(next.turn.snapshot.schema,'discussion-snapshot/v3');await s.complete(next);assert.equal(s.counts.start,2);
  assert.equal((await s.call('readDiscussion',{routeId:s.b.routeId,threadId:b.thread.threadId})).turns.length,2);assert.deepEqual(s.query('revisions',{objectId:s.objectId}).map(r=>r.revisionId),before.revisions.filter(r=>r.object_id===s.objectId).map(r=>r.id));
  assert.deepEqual((await s.call('readDiscussionState',{routeId:s.b.routeId},{...s.e,actorId:s.members[1].actorId,session:s.other})).threads,[]);
});

test('ordinary route reads never resolve or load a model catalog, while explicit configuration refresh does',async t=>{
  const s=fixture(t),prepared=await s.call('prepareDiscussion',s.input({routeId:s.b.routeId})),before={...s.counts};
  for(let i=0;i<3;i++){const state=await s.call('readDiscussionState',{routeId:s.b.routeId});assert.equal(state.accounts,null);await s.call('readDiscussion',{routeId:s.b.routeId,threadId:prepared.thread.threadId});}
  assert.deepEqual(s.counts,before);const result=await s.call('refreshDiscussionConfiguration',{routeId:s.b.routeId});assert.equal(result.accounts[0].id,'synthetic');assert.equal(s.counts.catalog,1);assert.equal(s.counts.resolve,before.resolve);assert.equal(s.counts.start,0);
});

test('project-wide B discussion keeps a null document scope and remains separate from both default and document threads',async t=>{
  const s=fixture(t),prepared=await s.call('prepareDiscussion',s.input({objectId:null,routeId:s.b.routeId,materials:[],instruction:'讨论 B 故事的整体安排。'}));assert.equal(prepared.thread.objectId,null);assert.equal(prepared.turn.snapshot.object,null);assert.equal(prepared.turn.snapshot.routeId,s.b.routeId);
  assert.deepEqual((await s.call('readDiscussionState',{objectId:null,routeId:s.b.routeId})).threads.map(t=>t.threadId),[prepared.thread.threadId]);assert.deepEqual((await s.call('readDiscussionState',{objectId:null,routeId:s.a.routeId})).threads,[]);assert.deepEqual((await s.call('readDiscussionState',{routeId:s.b.routeId})).threads,[]);
  await s.call('startDiscussion',{...s.locator(prepared,s.b.routeId),objectId:null});await new Promise(resolve=>setImmediate(resolve));const read=await s.call('readDiscussion',{objectId:null,routeId:s.b.routeId,threadId:prepared.thread.threadId});assert.equal(read.turns[0].status,'completed');assert.equal(s.counts.start,1);assert.deepEqual(s.records[0].turn.snapshot.materials,[]);
});

test('route and turn associations commit atomically and invalid route scope leaves no orphan discussion',async t=>{
  const s=fixture(t),host=s.core.discussionHost(),db=new DatabaseSync(join(s.root,s.projectId,'metadata.sqlite'));t.after(()=>db.close());
  const input={projectId:s.projectId,branchId:s.branch,objectId:s.objectId,...s.input({routeId:s.b.routeId})},before=facts(join(s.root,s.projectId));
  for(const table of ['story_route_threads','discussion_turns']){db.exec('CREATE TRIGGER story_discussion_fault BEFORE INSERT ON '+table+" BEGIN SELECT RAISE(ABORT,'synthetic atomic discussion failure'); END;");assert.throws(()=>host.prepare(input,s.session),/synthetic atomic discussion failure/);assert.deepEqual(facts(join(s.root,s.projectId)),before);db.exec('DROP TRIGGER story_discussion_fault');}
  const foreign=s.core.execute(s.command('createBranch',{name:'其他入口',fromBranchId:null,expectedSourceVersion:null})).branchId,late=s.core.execute(s.command('createDocument',{name:'B 分岔后 A 新建',purpose:'script',episodeId:null})).objectId;
  for(const extra of [{routeId:newId()},{branchId:foreign},{objectId:late}])assert.throws(()=>host.prepare({...input,...extra},s.session),/DISCUSSION_ROUTE_MISMATCH/);
  assert.equal(db.prepare('SELECT count(*) n FROM discussion_threads').get().n,0);assert.equal(db.prepare('SELECT count(*) n FROM discussion_turns').get().n,0);assert.equal(db.prepare('SELECT count(*) n FROM story_route_threads').get().n,0);
  const prepared=host.prepare(input,s.session);assert.equal(db.prepare('SELECT route_id FROM story_route_threads WHERE thread_id=?').get(prepared.thread.threadId).route_id,s.b.routeId);assert.equal(host.prepare(input,s.session).replayed,true);
  assert.throws(()=>host.read({projectId:s.projectId,branchId:s.branch,objectId:s.objectId,threadId:prepared.thread.threadId,routeId:s.a.routeId},s.session),/DISCUSSION_ROUTE_MISMATCH/);
  await assert.rejects(()=>s.call('prepareDiscussion',s.input({routeId:s.a.routeId,threadId:prepared.thread.threadId,expectedLastTurnId:prepared.turn.turnId})),/DISCUSSION_ROUTE_MISMATCH/);assert.equal(s.counts.resolve,0);
});

test('default route can continue legacy input without rewriting it, and B unknown recovery never resubmits',async t=>{
  const s=fixture(t),legacy=await s.call('prepareDiscussion',s.input());await s.complete(legacy);
  const next=await s.call('prepareDiscussion',s.input({routeId:s.a.routeId,threadId:legacy.thread.threadId,expectedLastTurnId:legacy.turn.turnId}));assert.equal(next.turn.snapshot.schema,'discussion-snapshot/v3');assert.equal(s.route('storyThreads',{routeId:s.a.routeId}).length,0);assert.equal((await s.call('readDiscussion',{routeId:s.a.routeId,threadId:legacy.thread.threadId})).turns[0].snapshot.schema,'discussion-snapshot/v1');
  const b=await s.call('prepareDiscussion',s.input({routeId:s.b.routeId})),host=s.core.discussionHost(),key={projectId:s.projectId,threadId:b.thread.threadId,turnId:b.turn.turnId};host.claim(key);host.observe({...key,patch:{status:'unknown',diagnostic:'synthetic interrupted host'}});const before={...s.counts};
  await assert.rejects(()=>s.call('recoverDiscussion',s.locator(b,s.a.routeId)),/DISCUSSION_ROUTE_MISMATCH/);assert.deepEqual(s.counts,before);
  const recovered=await s.call('recoverDiscussion',s.locator(b,s.b.routeId));assert.equal(recovered.assistantText,'核对找回的 B 原答复');assert.equal(s.counts.start,before.start);assert.equal(s.counts.recover,1);assert.equal((await s.call('startDiscussion',s.locator(b,s.b.routeId))).replayed,true);assert.equal(s.counts.start,before.start);
});

test('route-bound input and reply snapshots survive backup and reject forged route links or source metadata',async t=>{
  const s=fixture(t),legacy=await s.call('prepareDiscussion',s.input()),first=await s.call('prepareDiscussion',s.input({routeId:s.b.routeId}));await s.complete(first);
  const second=await s.call('prepareDiscussion',s.input({routeId:s.b.routeId,threadId:first.thread.threadId,expectedLastTurnId:first.turn.turnId,replyReference:{threadId:first.thread.threadId,turnId:first.turn.turnId}}));await s.complete(second);
  const directory=join(s.root,s.projectId),stored=facts(directory),bytes=contentBytes(directory),backup=join(s.root,'discussion-backup');validateDiscussionFacts(stored,s.projectId);createBackup({root:s.root,projectId:s.projectId,destination:backup});const restored=restoreBackup({backup,destination:join(s.root,'discussion-restored')});assert.deepEqual(facts(restored.projectDirectory),stored);assert.deepEqual(contentBytes(restored.projectDirectory),bytes);
  const reopen=new Core(join(s.root,'discussion-restored'),{members:s.members,confirm:async(_view,challenge)=>challenge}),session=reopen.openReviewSession(s.projectId,s.members[0].actorId);assert.deepEqual(reopen.discussionHost().read({projectId:s.projectId,branchId:s.branch,objectId:s.objectId,routeId:s.b.routeId,threadId:first.thread.threadId},session).turns,(await s.call('readDiscussion',{routeId:s.b.routeId,threadId:first.thread.threadId})).turns);
  const forgeries=[rows=>rows.story_route_threads.find(r=>r.thread_id===first.thread.threadId).route_id=s.a.routeId,rows=>rows.story_route_threads.splice(0,1),rows=>rows.story_route_threads.push({thread_id:legacy.thread.threadId,route_id:s.b.routeId}),rows=>{const turn=rows.discussion_turns.find(t=>t.id===first.turn.turnId),snapshot=JSON.parse(turn.snapshot),prepared=JSON.parse(turn.preparation_result);snapshot.routeId=s.a.routeId;prepared.turn.snapshot=snapshot;turn.snapshot=canonical(snapshot);turn.preparation_result=canonical(prepared);},rows=>{const turn=rows.discussion_turns.find(t=>t.id===second.turn.turnId),snapshot=JSON.parse(turn.snapshot),prepared=JSON.parse(turn.preparation_result);snapshot.replyReference.text='伪造旧答复';snapshot.replyReference.textHash=hash(snapshot.replyReference.text);prepared.turn.snapshot=snapshot;turn.snapshot=canonical(snapshot);turn.preparation_result=canonical(prepared);}];
  for(const forge of forgeries){const changed=structuredClone(stored);forge(changed);assert.throws(()=>validateDiscussionFacts(changed,s.projectId),/BACKUP_DISCUSSION_MISMATCH/);}
});

test('trusted exact B reply capture remains available to original notes and creation sources without exposing B through default UI',async t=>{
  const s=fixture(t),prepared=await s.call('prepareDiscussion',s.input({routeId:s.b.routeId}));await s.complete(prepared);
  const threadId=prepared.thread.threadId,turnId=prepared.turn.turnId,source={projectId:s.projectId,objectId:s.objectId,threadId,turnId},entry={...s.e,actions:[...s.e.actions,'edit']},creation=createCreationService({core:s.core}),notes=workspaceNotes({core:s.core,directory:join(s.root,'synthetic-notes')}),identity={actorId:s.e.actorId,entries:new Map([[s.projectId,entry]])},before=facts(join(s.root,s.projectId)),counts={...s.counts};
  const direct=s.core.discussionHost().read({projectId:s.projectId,branchId:s.branch,objectId:s.objectId,threadId},s.session),reply=direct.turns[0].assistantText;
  const preview=await creation.invoke('previewCreationSource',{projectId:s.projectId,routeId:s.b.routeId,source:{kind:'discussion',objectId:s.objectId,threadId,turnId}},entry),note=await notes.api('capture',{source},identity,()=>entry);assert.equal(preview.text,reply);assert.equal(note.text,reply);assert.equal(note.source.hash,hash(reply));
  const other={...entry,actorId:s.members[1].actorId,session:s.other};await assert.rejects(()=>creation.invoke('previewCreationSource',{projectId:s.projectId,routeId:s.b.routeId,source:{kind:'discussion',objectId:s.objectId,threadId,turnId}},other),/DISCUSSION_SCOPE_MISMATCH/);await assert.rejects(()=>notes.api('capture',{source},{actorId:other.actorId,entries:new Map([[s.projectId,other]])},()=>other),/DISCUSSION_SCOPE_MISMATCH/);
  await assert.rejects(()=>s.call('readDiscussion',{threadId}),/DISCUSSION_ROUTE_MISMATCH/);assert.deepEqual(facts(join(s.root,s.projectId)),before);assert.deepEqual(s.counts,counts);
});
