import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { Core, newId } from '../src/core.mjs';
import { canonical, hash } from '../src/contracts.mjs';
import { createBackup, restoreBackup } from '../src/backup.mjs';
import { setup } from './p0b-support.mjs';
import { facts, contentBytes } from './p0d-support.mjs';
import { dropStoryRouteSchema, withoutStoryRouteFacts } from './schema-fixture.mjs';

const stagingRoot=new URL('../tmp/u2/discussion-storage/',import.meta.url).pathname;
mkdirSync(stagingRoot,{recursive:true});
const selection = {accountId:'main',accountHash:'a'.repeat(64),cliVersion:'0.999.1',executableHash:'b'.repeat(64),codeModeHostHash:'c'.repeat(64),model:'synthetic-text',reasoningEffort:'high'};
function fixture(t) {
  const s=setup(t,stagingRoot),objectId=s.object(),revision=s.revision(objectId,'原始材料\r\n合成正文。');
  const session=s.core.openReviewSession(s.projectId,s.members[0].actorId);
  const secondSession=s.core.openReviewSession(s.projectId,s.members[1].actorId);
  const scope={projectId:s.projectId,branchId:s.branch,objectId};
  const request=(extra={})=>({...scope,commandId:newId(),threadId:null,expectedLastTurnId:null,selection:{...selection},instruction:'请讨论人物动机。',materials:[{documentId:objectId,revisionId:revision.revisionId}],...extra});
  const db=()=>new DatabaseSync(join(s.root,s.projectId,'metadata.sqlite'));
  return {...s,makeRevision:s.revision,objectId,revision,session,secondSession,scope,request,db,directory:join(s.root,s.projectId)};
}
function otherFacts(directory) {
  const db=new DatabaseSync(join(directory,'metadata.sqlite'),{readOnly:true});
  try {
    return Object.fromEntries(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT IN ('creation_issue_actions','creation_issues','creation_plan_executions','creation_transfers','creation_plan_bindings','creation_plan_versions','creation_requests','revision_names','discussion_threads','discussion_turns') ORDER BY name").all().map(({name})=>[name,db.prepare(`SELECT * FROM "${name}"`).all().map(r=>({...r})).sort((a,b)=>canonical(a).localeCompare(canonical(b),'en'))]));
  } finally {db.close();}
}
function finish(host,s,result,text='合成讨论答复。') {
  const key={projectId:s.projectId,threadId:result.thread.threadId,turnId:result.turn.turnId};
  assert.equal(host.claim(key).claimed,true);
  host.observe({...key,patch:{status:'running',nativeThreadId:'native-'+result.thread.threadId,nativeTurnId:'native-'+result.turn.turnId,assistantText:'讨论中'}});
  return host.observe({...key,patch:{status:'completed',assistantText:text}});
}
function child(root,operation,input) {
  return new Promise((resolve,reject)=>{
    const source="import {Core} from './src/core.mjs';let text='';for await(const chunk of process.stdin)text+=chunk;const p=JSON.parse(text);const core=new Core(p.root);process.stdout.write(JSON.stringify(p.operation==='query'?core.query(p.input):core.discussionHost().claim(p.input)));";
    const p=spawn(process.execPath,['--input-type=module','-e',source],{cwd:new URL('..',import.meta.url),stdio:['pipe','pipe','pipe']});let out='',error='';
    p.stdout.on('data',b=>out+=b);p.stderr.on('data',b=>error+=b);p.on('error',reject);p.on('exit',code=>code===0?resolve(JSON.parse(out)):reject(Error(error+out)));p.stdin.end(JSON.stringify({root,operation,input}));
  });
}

// Detects missing durable transcripts, implicitly taking current head/drafts, or changing writing facts.
test('two discussion turns freeze exact materials and survive Core reopen without altering writing facts or blobs',t=>{
  const s=fixture(t),host=s.core.discussionHost(),before=otherFacts(s.directory),blobs=contentBytes(s.directory),request=s.request();
  const first=host.prepare(request,s.session);assert.equal(first.replayed,false);assert.equal(first.turn.turnId,request.commandId);assert.equal(first.turn.status,'prepared');
  assert.equal(first.thread.actorId,s.members[0].actorId);assert.deepEqual(first.thread.selection,selection);
  assert.equal(first.turn.snapshot.project.name,'合成-v1-作品');assert.equal(first.turn.snapshot.object.name,'合成正文');
  assert.deepEqual(first.turn.snapshot.materials.map(m=>({documentId:m.documentId,revisionId:m.revisionId,text:m.text,textHash:m.textHash,contentHash:m.contentHash})),[{documentId:s.objectId,revisionId:s.revision.revisionId,text:'原始材料\r\n合成正文。',textHash:hash('原始材料\r\n合成正文。'),contentHash:s.revision.contentHash}]);
  request.instruction='调用方后来改动';request.selection.model='changed';request.materials.length=0;
  finish(host,s,first,'第一条讨论结果');
  const second=host.prepare(s.request({threadId:first.thread.threadId,expectedLastTurnId:first.turn.turnId,instruction:'请解释刚才的建议。',materials:[]}),s.session);
  finish(host,s,second,'第二条讨论结果');
  const reopened=new Core(s.root).discussionHost().read({...s.scope,threadId:first.thread.threadId},s.session);
  assert.deepEqual(reopened.turns.map(x=>[x.sequence,x.instruction,x.assistantText]),[[1,'请讨论人物动机。','第一条讨论结果'],[2,'请解释刚才的建议。','第二条讨论结果']]);
  assert.equal(reopened.thread.lastTurnId,second.turn.turnId);assert.equal(host.list(s.scope,s.session).length,1);
  assert.deepEqual(otherFacts(s.directory),before);assert.deepEqual(contentBytes(s.directory),blobs);
});

// Detects replay/snapshot reconstruction from renamed current documents or a newer head.
test('discussion replay retains historical names and exact source revision after normal writing changes',t=>{
  const s=fixture(t),host=s.core.discussionHost(),request=s.request(),first=host.prepare(request,s.session);
  s.makeRevision(s.objectId,'后来修改的正文',[s.revision.revisionId]);
  s.core.execute(s.command('renameObject',{objectId:s.objectId,name:'后来的标题'},{expectedVersion:1}));
  s.core.execute(s.command('renameProject',{name:'后来的作品名'},{expectedVersion:1}));
  finish(host,s,first);
  const replay=host.prepare(request,s.session);assert.deepEqual(replay,{...first,replayed:true});
  const read=host.read({...s.scope,threadId:first.thread.threadId},s.session);
  assert.equal(read.turns[0].snapshot.object.name,'合成正文');assert.equal(read.turns[0].snapshot.project.name,'合成-v1-作品');
  assert.equal(read.turns[0].snapshot.materials[0].text,'原始材料\r\n合成正文。');
  assert.equal(createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'renamed-backup')}).complete,true);
});

// Detects replay accepted for another member/configuration, or reads escaping exact owner/scope.
test('replay and access are bound to member, full configuration and exact project branch object',t=>{
  const s=fixture(t),host=s.core.discussionHost(),request=s.request(),first=host.prepare(request,s.session);
  assert.deepEqual(host.prepare(structuredClone(request),s.session),{...first,replayed:true});
  for(const changed of [{instruction:'另一问题'},{selection:{...selection,accountId:'alt'}},{selection:{...selection,accountHash:'d'.repeat(64)}},{selection:{...selection,reasoningEffort:'low'}}])assert.throws(()=>host.prepare({...request,...changed},s.session),/IDEMPOTENCY_CONFLICT/);
  assert.throws(()=>host.prepare(request,s.secondSession),/IDEMPOTENCY_CONFLICT/);
  assert.deepEqual(host.list(s.scope,s.secondSession),[]);
  assert.throws(()=>host.read({...s.scope,threadId:first.thread.threadId},s.secondSession),/DISCUSSION_SCOPE_MISMATCH/);
  const other=s.object(),branch=s.core.execute(s.command('createBranch',{name:'另一工作线',fromBranchId:null,expectedSourceVersion:null})).branchId;
  for(const scope of [{...s.scope,objectId:other},{...s.scope,branchId:branch},{...s.scope,objectId:null}])assert.throws(()=>host.read({...scope,threadId:first.thread.threadId},s.session),/DISCUSSION_SCOPE_MISMATCH/);
  assert.throws(()=>host.read({...s.scope,threadId:newId()},s.session),/DISCUSSION_NOT_FOUND/);
  assert.throws(()=>host.list({...s.scope,branchId:newId()},s.session),/BRANCH_NOT_FOUND/);
  assert.throws(()=>host.list({...s.scope,objectId:newId()},s.session),/DOCUMENT_NOT_FOUND/);
  const foreign=setup(t,stagingRoot);assert.throws(()=>foreign.core.discussionHost().read({projectId:foreign.projectId,branchId:foreign.branch,objectId:null,threadId:first.thread.threadId},s.session),/INVALID_MEMBER_SESSION/);
  assert.throws(()=>s.core.execute(s.command('prepareDiscussion',request)),/INVALID_COMMAND/);
  assert.throws(()=>s.core.query({...s.scope,type:'discussion'}),/INVALID_QUERY/);
});

// Detects lost prepare responses becoming unrecoverable when the current model catalog is unavailable.
test('read-only replay returns the original prepare result without runtime lookup or writes and rejects mismatches',t=>{
  const s=fixture(t),host=s.core.discussionHost(),request=s.request(),before=facts(s.directory);
  assert.equal(host.replay(request,s.session),null);assert.deepEqual(facts(s.directory),before);
  const first=host.prepare(request,s.session);finish(host,s,first);
  const after=facts(s.directory),reopened=new Core(s.root).discussionHost();
  assert.deepEqual(reopened.replay(structuredClone(request),s.session),{...first,replayed:true});
  assert.throws(()=>reopened.replay({...request,selection:{...selection,model:'new-catalog-selection'}},s.session),/IDEMPOTENCY_CONFLICT/);
  assert.throws(()=>reopened.replay(request,s.secondSession),/IDEMPOTENCY_CONFLICT/);
  assert.deepEqual(facts(s.directory),after);
});

// Detects a no-result replay silently migrating an old project before selected-runtime validation.
test('read-only replay of an old v18 project does not upgrade schema or change any fact',t=>{
  const s=fixture(t),db=s.db();db.exec(dropStoryRouteSchema + 'ALTER TABLE working_drafts DROP COLUMN source_inputs; ALTER TABLE edit_conflicts DROP COLUMN source_inputs; DROP TABLE creation_issue_actions; DROP TABLE creation_issues; DROP TABLE creation_plan_executions; DROP TABLE creation_transfers; DROP TABLE creation_plan_bindings; DROP TABLE creation_plan_versions; DROP TABLE creation_requests; DROP TABLE revision_names; DROP TABLE discussion_turns; DROP TABLE discussion_threads; PRAGMA user_version=18');db.close();
  const before=facts(s.directory);assert.equal(s.core.discussionHost().replay(s.request(),s.session),null);assert.deepEqual(facts(s.directory),before);
  const check=s.db();assert.equal(check.prepare('PRAGMA user_version').get().user_version,18);check.close();
});

// Detects accidentally overwriting a pending turn or silently changing the thread's account.
test('append requires terminal predecessor and exact last turn; account changes require a new thread',t=>{
  const s=fixture(t),host=s.core.discussionHost(),first=host.prepare(s.request(),s.session);
  const next=()=>s.request({threadId:first.thread.threadId,expectedLastTurnId:first.turn.turnId});
  assert.throws(()=>host.prepare(next(),s.session),/DISCUSSION_TURN_PENDING/);
  finish(host,s,first);
  assert.throws(()=>host.prepare({...next(),expectedLastTurnId:null},s.session),/DISCUSSION_STALE_TURN/);
  assert.throws(()=>host.prepare({...next(),selection:{...selection,model:'another'}},s.session),/DISCUSSION_SCOPE_MISMATCH/);
  const second=host.prepare(next(),s.session);finish(host,s,second);
  assert.throws(()=>host.prepare(next(),s.session),/DISCUSSION_STALE_TURN/);
});

// Detects the check/write split that permits two external dispatches of one prepared turn.
test('two independent SQLite claimants produce exactly one dispatch winner and never reclaim unknown',async t=>{
  const s=fixture(t),host=s.core.discussionHost(),first=host.prepare(s.request(),s.session),key={projectId:s.projectId,threadId:first.thread.threadId,turnId:first.turn.turnId};
  const results=await Promise.all([child(s.root,'claim',key),child(s.root,'claim',key)]);
  assert.equal(results.filter(x=>x.claimed).length,1);assert.ok(results.every(x=>x.turn.status==='submitted'));
  host.observe({...key,patch:{status:'unknown',diagnostic:'合成宿主中断'}});
  assert.equal(host.claim(key).claimed,false);
  assert.throws(()=>host.prepare(s.request({threadId:first.thread.threadId,expectedLastTurnId:first.turn.turnId}),s.session),/DISCUSSION_TURN_PENDING/);
});

// Detects lost late output after session expiry, native identity replacement, or final text rewrites.
test('trusted observation preserves late results after session expiry and rejects native identity replacement',t=>{
  const s=fixture(t),host=s.core.discussionHost(),first=host.prepare(s.request(),s.session),key={projectId:s.projectId,threadId:first.thread.threadId,turnId:first.turn.turnId};
  assert.throws(()=>host.observe({...key,patch:{status:'submitted'}}),/DISCUSSION_INVALID_TRANSITION/);
  host.claim(key);host.observe({...key,patch:{status:'running',nativeThreadId:'thread-one',nativeTurnId:'turn-one',assistantText:'部分答复'}});
  for(const patch of [{nativeThreadId:'thread-two'},{nativeTurnId:'turn-two'},{actorId:s.members[1].actorId}])assert.throws(()=>host.observe({...key,patch}),/DISCUSSION_(?:IDENTITY_MISMATCH|INVALID_REQUEST)/);
  host.observe({...key,patch:{status:'cancel_requested'}});assert.equal(host.claim(key).claimed,false);
  const db=s.db();db.exec('UPDATE review_members SET active=0');db.close();
  assert.throws(()=>host.read({...s.scope,threadId:key.threadId},s.session),/INVALID_MEMBER_SESSION/);
  assert.equal(new Core(s.root).discussionHost().observe({...key,patch:{status:'completed',assistantText:'取消后实际完成的结果'}}).turn.status,'completed');
  for(const patch of [{status:'failed'},{assistantText:'替换人工已经看到的结果'}])assert.throws(()=>host.observe({...key,patch}),/DISCUSSION_FINALIZED/);
  assert.throws(()=>host.observe({...key,turnId:newId(),patch:{status:'failed'}}),/DISCUSSION_NOT_FOUND/);
  const fresh=s.core.openReviewSession(s.projectId,s.members[0].actorId);assert.equal(host.read({...s.scope,threadId:key.threadId},fresh).turns[0].assistantText,'取消后实际完成的结果');
});

// Detects missing final evidence and byte limits, or reading a private draft in place of an exact revision.
test('preparation excludes private drafts and unsupported objects; UTF-8 input and output bounds fail closed',t=>{
  const s=fixture(t),host=s.core.discussionHost();
  s.core.executeHumanRevision(s.command('saveDraft',{homeBranchId:s.branch,branchId:s.branch,objectId:s.objectId,baseRevisionId:s.revision.revisionId,expectedDraftVersion:0,text:'未授权私有草稿'}),s.session);
  const first=host.prepare(s.request(),s.session);assert.equal(JSON.stringify(first).includes('未授权私有草稿'),false);
  const character=s.object('Character'),foreign=setup(t,stagingRoot),foreignObject=foreign.object(),foreignRevision=foreign.revision(foreignObject,'外部项目正文');
  for(const change of [{objectId:character},{materials:[{documentId:character,revisionId:s.revision.revisionId}]},{materials:[{documentId:foreignObject,revisionId:foreignRevision.revisionId}]}])assert.throws(()=>host.prepare(s.request(change),s.session),/DOCUMENT_NOT_FOUND|DISCUSSION_STORY_DOCUMENT_REQUIRED/);
  for(const change of [{instruction:''},{instruction:'界'.repeat(2731)},{materials:Array.from({length:101},()=>({documentId:s.objectId,revisionId:s.revision.revisionId}))},{materials:[{documentId:s.objectId,revisionId:s.revision.revisionId,draft:true}]},{selection:{...selection,path:'/private/path'}}])assert.throws(()=>host.prepare(s.request(change),s.session),/DISCUSSION_INVALID_REQUEST/);
  const long=s.makeRevision(s.object(),'界'.repeat(90000));assert.throws(()=>host.prepare(s.request({materials:[{documentId:long.objectId,revisionId:long.revisionId}]}),s.session),/DISCUSSION_INPUT_LIMIT/);
  const key={projectId:s.projectId,threadId:first.thread.threadId,turnId:first.turn.turnId};host.claim(key);
  assert.throws(()=>host.observe({...key,patch:{status:'completed',assistantText:'缺少原生轮次'}}),/DISCUSSION_COMPLETION_REQUIRED/);
  assert.throws(()=>host.observe({...key,patch:{nativeTurnId:'one',status:'completed',assistantText:''}}),/DISCUSSION_COMPLETION_REQUIRED/);
  assert.throws(()=>host.observe({...key,patch:{assistantText:'界'.repeat(21846)}}),/DISCUSSION_OUTPUT_LIMIT/);
});

// Detects treating a registered production Document as a story just because it has the same base kind.
test('registered audiovisual documents cannot become discussion targets or materials on any branch',t=>{
  const s=fixture(t),host=s.core.discussionHost();
  const script=s.core.execute(s.command('createDocument',{name:'合成剧本',purpose:'script',episodeId:null})),revision=s.makeRevision(script.objectId,'原始剧本');
  const shot=s.core.execute(s.command('createShot',{name:'合成镜头',displayNumber:1,episodeId:null,position:1,source:{documentId:script.objectId,documentVersion:1,revisionId:revision.revisionId,contentHash:revision.contentHash,start:0,end:2,text:'原始'}}));
  const plan=s.core.execute(s.command('createAVPlan',{name:'普通标题',branchId:s.branch,episodeId:null,shotIds:[shot.objectId]}));
  const branch=s.core.execute(s.command('createBranch',{name:'另一工作线',fromBranchId:null,expectedSourceVersion:null})).branchId;
  for(const branchId of [s.branch,branch]){
    assert.throws(()=>host.prepare(s.request({branchId,objectId:plan.objectId,materials:[]}),s.session),/DISCUSSION_STORY_DOCUMENT_REQUIRED/);
    assert.throws(()=>host.prepare(s.request({branchId,materials:[{documentId:plan.objectId,revisionId:s.revision.revisionId}]}),s.session),/DISCUSSION_STORY_DOCUMENT_REQUIRED/);
  }
});

// Detects partial thread/turn writes and consumed claim after a transaction failure.
test('SQLite insert, claim and observation failures roll back all discussion facts',t=>{
  const s=fixture(t),host=s.core.discussionHost(),db=s.db(),request=s.request();
  db.exec("CREATE TRIGGER synthetic_prepare_failure BEFORE INSERT ON discussion_turns BEGIN SELECT RAISE(ABORT,'synthetic prepare failure'); END");
  assert.throws(()=>host.prepare(request,s.session),/synthetic prepare failure/);assert.deepEqual(host.list(s.scope,s.session),[]);db.exec('DROP TRIGGER synthetic_prepare_failure');
  const first=host.prepare(request,s.session),key={projectId:s.projectId,threadId:first.thread.threadId,turnId:first.turn.turnId};
  db.exec("CREATE TRIGGER synthetic_thread_failure BEFORE UPDATE ON discussion_threads BEGIN SELECT RAISE(ABORT,'synthetic thread failure'); END");
  assert.throws(()=>host.claim(key),/synthetic thread failure/);assert.equal(host.read({...s.scope,threadId:key.threadId},s.session).turns[0].status,'prepared');
  db.exec('DROP TRIGGER synthetic_thread_failure');assert.equal(host.claim(key).claimed,true);
  db.exec("CREATE TRIGGER synthetic_observe_failure BEFORE UPDATE ON discussion_turns BEGIN SELECT RAISE(ABORT,'synthetic observe failure'); END");
  assert.throws(()=>host.observe({...key,patch:{nativeThreadId:'uncommitted-native',nativeTurnId:'uncommitted-turn',status:'completed',assistantText:'回滚正文'}}),/synthetic observe failure/);
  const read=host.read({...s.scope,threadId:key.threadId},s.session);assert.equal(read.thread.nativeThreadId,null);assert.equal(read.turns[0].assistantText,'');assert.equal(read.turns[0].nativeTurnId,null);
  db.exec('DROP TRIGGER synthetic_observe_failure');db.close();assert.equal(host.observe({...key,patch:{nativeThreadId:'committed-native',nativeTurnId:'committed-turn',status:'completed',assistantText:'保留正文'}}).turn.status,'completed');
});

// Detects non-additive v18 migration or a schema race on opening the same project.
test('populated v18 upgrades concurrently while every old fact and blob remains unchanged',async t=>{
  const s=fixture(t),db=s.db();db.exec(dropStoryRouteSchema + 'ALTER TABLE working_drafts DROP COLUMN source_inputs; ALTER TABLE edit_conflicts DROP COLUMN source_inputs; DROP TABLE creation_issue_actions; DROP TABLE creation_issues; DROP TABLE creation_plan_executions; DROP TABLE creation_transfers; DROP TABLE creation_plan_bindings; DROP TABLE creation_plan_versions; DROP TABLE creation_requests; DROP TABLE revision_names; DROP TABLE discussion_turns; DROP TABLE discussion_threads; PRAGMA user_version=18');db.close();
  const before=otherFacts(s.directory),blobs=contentBytes(s.directory),backup=join(s.root,'v18-backup');assert.equal(createBackup({root:s.root,projectId:s.projectId,destination:backup}).schemaVersion,18);
  await Promise.all(Array.from({length:4},()=>child(s.root,'query',{projectId:s.projectId,type:'project'})));
  assert.deepEqual(withoutStoryRouteFacts(otherFacts(s.directory)),before);assert.deepEqual(contentBytes(s.directory),blobs);
  const opened=s.db();assert.equal(opened.prepare('PRAGMA user_version').get().user_version,23);opened.close();assert.equal(s.core.discussionHost().prepare(s.request(),s.session).turn.status,'prepared');
});

// Detects a half-created v19 schema when DDL aborts after the first discussion table.
test('discussion migration failure rolls back schema and permits a later exact retry',t=>{
  const s=fixture(t),db=s.db();db.exec(dropStoryRouteSchema + 'ALTER TABLE working_drafts DROP COLUMN source_inputs; ALTER TABLE edit_conflicts DROP COLUMN source_inputs; DROP TABLE creation_issue_actions; DROP TABLE creation_issues; DROP TABLE creation_plan_executions; DROP TABLE creation_transfers; DROP TABLE creation_plan_bindings; DROP TABLE creation_plan_versions; DROP TABLE creation_requests; DROP TABLE revision_names; DROP TABLE discussion_turns; DROP TABLE discussion_threads; PRAGMA user_version=18; CREATE TABLE discussion_turns(fault TEXT) STRICT');
  const before=facts(s.directory);assert.throws(()=>s.query('project'),/already exists/);assert.deepEqual(facts(s.directory),before);
  assert.equal(db.prepare('PRAGMA user_version').get().user_version,18);assert.equal(db.prepare("SELECT count(*) n FROM sqlite_master WHERE name='discussion_threads'").get().n,0);
  db.exec('DROP TABLE discussion_turns');db.close();assert.equal(s.core.discussionHost().prepare(s.request(),s.session).turn.status,'prepared');
});

// Detects recovering only final answers, reliance on private CLI cache, or reusable session secrets.
test('backup restores all discussion states and exact inputs while disabling credentials and preserving other facts',t=>{
  const s=fixture(t),host=s.core.discussionHost(),first=host.prepare(s.request(),s.session);finish(host,s,first,'历史完成答复');
  const next=host.prepare(s.request({threadId:first.thread.threadId,expectedLastTurnId:first.turn.turnId}),s.session),key={projectId:s.projectId,threadId:next.thread.threadId,turnId:next.turn.turnId};host.claim(key);host.observe({...key,patch:{status:'unknown',assistantText:'待核对的部分答复'}});
  for(const status of ['prepared','submitted','running','failed','interrupted','cancel_requested']){
    const r=host.prepare(s.request({objectId:null,materials:[]}),s.session),k={projectId:s.projectId,threadId:r.thread.threadId,turnId:r.turn.turnId};
    if(status!=='prepared')host.claim(k);if(!['prepared','submitted'].includes(status))host.observe({...k,patch:{status,diagnostic:'合成'+status}});
    if(status!=='prepared')assert.equal(host.claim(k).claimed,false);
  }
  const before=facts(s.directory),blobs=contentBytes(s.directory),backup=join(s.root,'discussion-backup'),destination=join(s.root,'restored');
  assert.equal(createBackup({root:s.root,projectId:s.projectId,destination:backup}).schemaVersion,23);const out=restoreBackup({backup,destination});assert.deepEqual(facts(out.projectDirectory),before);assert.deepEqual(contentBytes(out.projectDirectory),blobs);
  const restored=new Core(destination,{members:s.members,confirm:async(_v,c)=>c});assert.throws(()=>restored.discussionHost().read({...s.scope,threadId:first.thread.threadId},s.session),/INVALID_MEMBER_SESSION/);
  const fresh=restored.openReviewSession(s.projectId,s.members[0].actorId);assert.deepEqual(restored.discussionHost().read({...s.scope,threadId:first.thread.threadId},fresh),host.read({...s.scope,threadId:first.thread.threadId},s.session));
  assert.equal(restored.discussionHost().claim(key).claimed,false);assert.equal(readFileSync(join(backup,'metadata.sqlite')).includes(Buffer.from(hash(s.session))),false);
});

// Detects a sealed backup declaring success for impossible transcript status or missing native evidence.
test('backup semantic validation rejects impossible discussion completion',t=>{
  const s=fixture(t),host=s.core.discussionHost(),first=host.prepare(s.request(),s.session),db=s.db(),bad=join(s.root,'invalid-backup');
  db.prepare("UPDATE discussion_turns SET status='completed',assistant_text='虚假完成' WHERE id=?").run(first.turn.turnId);db.close();
  assert.throws(()=>createBackup({root:s.root,projectId:s.projectId,destination:bad}),/BACKUP_DISCUSSION_MISMATCH/);assert.equal(existsSync(bad),false);
});

// Detects trusting a self-consistent frozen text/hash without verifying its exact immutable source bytes.
test('backup rejects snapshot text that disagrees with the referenced revision even with matching local hashes',t=>{
  const s=fixture(t),host=s.core.discussionHost(),first=host.prepare(s.request(),s.session),db=s.db(),bad=join(s.root,'tampered-backup');
  const row=db.prepare('SELECT snapshot,preparation_result FROM discussion_turns WHERE id=?').get(first.turn.turnId),snapshot=JSON.parse(row.snapshot),prepared=JSON.parse(row.preparation_result);
  snapshot.materials[0].text='内容被篡改';snapshot.materials[0].textHash=hash('内容被篡改');prepared.turn.snapshot=snapshot;
  const trigger=db.prepare("SELECT sql FROM sqlite_master WHERE name='immutable_discussion_turn_input'").get().sql;
  db.exec('DROP TRIGGER immutable_discussion_turn_input');db.prepare('UPDATE discussion_turns SET snapshot=?,preparation_result=? WHERE id=?').run(canonical(snapshot),canonical(prepared),first.turn.turnId);db.exec(trigger);db.close();
  assert.throws(()=>createBackup({root:s.root,projectId:s.projectId,destination:bad}),/BACKUP_DISCUSSION_MISMATCH/);assert.equal(existsSync(bad),false);
});

test('reply reference freezes completed Markdown independently of later conversation and survives backup',t=>{
 const s=fixture(t),host=s.core.discussionHost(),first=host.prepare(s.request(),s.session),text='**准确回复**\n\n铜钥匙递出。🌧️';finish(host,s,first,text);
 const request=s.request({threadId:first.thread.threadId,expectedLastTurnId:first.turn.turnId,replyReference:{threadId:first.thread.threadId,turnId:first.turn.turnId}}),next=host.prepare(request,s.session);
 assert.deepEqual(next.turn.snapshot.replyReference,{...request.replyReference,text,textHash:hash(text)});assert.equal(next.turn.snapshot.schema,'discussion-snapshot/v2');assert.deepEqual(next.turn.replyReference,request.replyReference);
 finish(host,s,next,'后续不同回复');assert.deepEqual(host.prepare(request,s.session),{...next,replayed:true});
 const backup=join(s.root,'quoted-backup'),destination=join(s.root,'quoted-restored');createBackup({root:s.root,projectId:s.projectId,destination:backup});restoreBackup({backup,destination});
 const restored=new Core(destination,{members:s.members,confirm:async(_v,c)=>c}),session=restored.openReviewSession(s.projectId,s.members[0].actorId);assert.deepEqual(restored.discussionHost().read({...s.scope,threadId:first.thread.threadId},session),host.read({...s.scope,threadId:first.thread.threadId},s.session));
});
test('reply reference rejects another thread, another member, missing and unfinished replies',t=>{
 const s=fixture(t),host=s.core.discussionHost(),a=host.prepare(s.request(),s.session),b=host.prepare(s.request(),s.session),foreign=host.prepare(s.request(),s.secondSession);finish(host,s,a);finish(host,s,b);
 for(const reference of [{threadId:b.thread.threadId,turnId:b.turn.turnId},{threadId:foreign.thread.threadId,turnId:foreign.turn.turnId},{threadId:a.thread.threadId,turnId:newId()}])assert.throws(()=>host.prepare(s.request({threadId:a.thread.threadId,expectedLastTurnId:a.turn.turnId,replyReference:reference}),s.session),/DISCUSSION_REPLY_REFERENCE_INVALID/);
 assert.throws(()=>host.prepare(s.request({replyReference:{threadId:a.thread.threadId,turnId:a.turn.turnId}}),s.session),/DISCUSSION_REPLY_REFERENCE_INVALID/);
});
test('backup rejects a locally rehashed reply quote which does not match its original completed turn',t=>{
 const s=fixture(t),host=s.core.discussionHost(),first=host.prepare(s.request(),s.session);finish(host,s,first,'原回复');const second=host.prepare(s.request({threadId:first.thread.threadId,expectedLastTurnId:first.turn.turnId,replyReference:{threadId:first.thread.threadId,turnId:first.turn.turnId}}),s.session),db=s.db();
 const row=db.prepare('SELECT snapshot,preparation_result FROM discussion_turns WHERE id=?').get(second.turn.turnId),snapshot=JSON.parse(row.snapshot),prepared=JSON.parse(row.preparation_result);snapshot.replyReference.text='篡改后的回复';snapshot.replyReference.textHash=hash(snapshot.replyReference.text);prepared.turn.snapshot=snapshot;
 const trigger=db.prepare("SELECT sql FROM sqlite_master WHERE name='immutable_discussion_turn_input'").get().sql;db.exec('DROP TRIGGER immutable_discussion_turn_input');db.prepare('UPDATE discussion_turns SET snapshot=?,preparation_result=? WHERE id=?').run(canonical(snapshot),canonical(prepared),second.turn.turnId);db.exec(trigger);db.close();assert.throws(()=>createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'bad-quote')}),/BACKUP_DISCUSSION_MISMATCH/);
});
