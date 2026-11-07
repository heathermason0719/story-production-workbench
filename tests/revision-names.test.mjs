import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { Core, newId } from '../src/core.mjs';
import { canonical, hash } from '../src/contracts.mjs';
import { createWorkspaceApplication, WRITING_API_VERSION } from '../src/workspace-application.mjs';
import { createBackup, restoreBackup } from '../src/backup.mjs';
import { setup } from './p0b-support.mjs';
import { facts, contentBytes } from './p0d-support.mjs';
import { request, material } from './context-fixture.mjs';
import { dropStoryRouteSchema } from './schema-fixture.mjs';

const stagingRoot=new URL('../tmp/u2/ux-rebuild/tasks/version-name-storage/',import.meta.url).pathname;
mkdirSync(stagingRoot,{recursive:true});
const metadata=r=>({revisionId:r.revisionId,versionName:r.versionName,nameVersion:r.nameVersion,versionNumber:r.versionNumber});
function fixture(t) {
  const s=setup(t,stagingRoot),document=s.core.execute(s.command('createDocument',{name:'合成命名正文',purpose:'script',episodeId:null}));
  const sessions=s.members.map(m=>s.core.openReviewSession(s.projectId,m.actorId)),scope={projectId:s.projectId,objectId:document.objectId};
  const application=createWorkspaceApplication({core:s.core,reviewHost:(e,confirm)=>new Core(s.root,{members:e.members,confirm})});
  t.after(()=>application.close());
  const context=(index=0,actions=['edit','approveRevision','adoptRevision'])=>application.createContext({actorId:s.members[index].actorId,entries:new Map([[s.projectId,{projectId:s.projectId,branchId:s.branch,members:s.members,actorId:s.members[index].actorId,actions,session:sessions[index]}]])});
  const contexts=[context(),context(1)],call=(method,input,ctx=contexts[0])=>application.invoke(ctx,{version:WRITING_API_VERSION,method,input});
  const db=()=>new DatabaseSync(join(s.root,s.projectId,'metadata.sqlite'));
  const read=()=>call('readDocument',scope);
  const save=text=>call('saveRevision',{...scope,commandId:newId(),expectedHead:s.query('branchObject',{branchId:s.branch,objectId:document.objectId}).head,text});
  const rename=(revisionId,versionName,expectedNameVersion=0,extra={})=>({...scope,commandId:newId(),revisionId,versionName,expectedNameVersion,...extra});
  return {...s,document,sessions,scope,application,contexts,context,call,db,read,save,rename,directory:join(s.root,s.projectId)};
}
function child(s,operation,command,session=s.sessions[0]) {
  const source=`import { Core } from './src/core.mjs';let input='';for await(const chunk of process.stdin)input+=chunk;const p=JSON.parse(input);try{const c=new Core(p.root);const result=p.operation==='query'?c.query(p.command):c.executeHumanRevision(p.command,p.session);process.stdout.write(JSON.stringify({ok:true,result}));}catch(e){process.stdout.write(JSON.stringify({ok:false,code:e.code,message:e.message,details:e.details}));}`;
  return new Promise((resolve,reject)=>{const p=spawn(process.execPath,['--input-type=module','-e',source],{cwd:new URL('..',import.meta.url),env:{PATH:process.env.PATH}});let output='',error='';p.stdout.on('data',b=>output+=b);p.stderr.on('data',b=>error+=b);p.on('error',reject);p.on('close',code=>{try{assert.equal(code,0,error);resolve(JSON.parse(output));}catch(e){reject(e);}});p.stdin.end(JSON.stringify({root:s.root,operation,command,session}));});
}

// Detects a display-only name, non-atomic retain, or loss of names during reopening/recovery.
test('named retain persists through reopen, rename and exact backup restore without changing revision facts',async t=>{
  const s=fixture(t),draft={...s.scope,branchId:s.branch,commandId:newId(),baseRevisionId:null,expectedDraftVersion:0,text:'合成正文 😀\r\n保留原样'};
  await s.call('saveDraft',draft);
  const retain={...s.scope,branchId:s.branch,commandId:newId(),expectedDraftVersion:1,versionName:'  初稿 · <b>雨夜</b> 😀  '};
  const saved=await s.call('retainVersion',retain);
  assert.deepEqual(metadata(saved),{revisionId:saved.revisionId,versionName:'初稿 · <b>雨夜</b> 😀',nameVersion:1,versionNumber:1});
  assert.deepEqual(await s.call('retainVersion',retain),saved);
  const fresh=new Core(s.root).query({projectId:s.projectId,type:'workspaceDocument',branchId:s.branch,objectId:s.document.objectId});
  assert.deepEqual(metadata(fresh.revisions[0]),metadata(saved));
  await s.adopt(s.document.objectId,saved.revisionId);
  const original=s.query('revision',{revisionId:saved.revisionId}),before=facts(s.directory),bytes=contentBytes(s.directory);
  const renamed=await s.call('renameRevision',s.rename(saved.revisionId,'雨夜 · 定稿候选',1));
  assert.deepEqual(renamed,{revisionId:saved.revisionId,versionName:'雨夜 · 定稿候选',nameVersion:2,versionNumber:1});
  assert.deepEqual(s.query('revision',{revisionId:saved.revisionId}),original);
  const after=facts(s.directory);
  for(const table of Object.keys(before).filter(k=>!['revision_names','receipts','events','sqlite_sequence'].includes(k)))assert.deepEqual(after[table],before[table],table);
  assert.deepEqual(contentBytes(s.directory),bytes);
  const named=(await s.read()).revisions.map(metadata),backup=join(s.root,'named-backup'),destination=join(s.root,'named-restored');
  assert.equal(createBackup({root:s.root,projectId:s.projectId,destination:backup}).schemaVersion,23);
  restoreBackup({backup,destination});
  assert.deepEqual(facts(join(destination,s.projectId)),after);
  assert.deepEqual(new Core(destination).query({projectId:s.projectId,type:'workspaceDocument',branchId:s.branch,objectId:s.document.objectId}).revisions.map(metadata),named);
  const next=await s.save('后续版本');
  assert.deepEqual((await s.read()).revisions.map(metadata).sort((a,b)=>a.versionNumber-b.versionNumber),[renamed,{revisionId:next.revisionId,versionName:'版本 2',nameVersion:0,versionNumber:2}]);
});

// Detects relaxed replay fingerprints, another member replaying a receipt, or silent stale overwrite.
test('rename has exact member-bound replay and stale CAS returns the current metadata',async t=>{
  const s=fixture(t),r=await s.save('合成初稿'),p=s.rename(r.revisionId,'新名'),renamed=await s.call('renameRevision',p);
  assert.deepEqual(await s.call('renameRevision',p),renamed);
  await assert.rejects(()=>s.call('renameRevision',{...p,versionName:'同键改名'}),{code:'IDEMPOTENCY_CONFLICT'});
  await assert.rejects(()=>s.call('renameRevision',p,s.contexts[1]),{code:'IDEMPOTENCY_CONFLICT'});
  await assert.rejects(()=>s.call('renameRevision',{...p,commandId:newId(),versionName:'过期名'}),e=>{assert.equal(e.code,'REVISION_NAME_CONFLICT');assert.deepEqual(e.details.current,renamed);return true;});
  assert.deepEqual((await s.read()).revisions.map(metadata),[renamed]);
});

// Detects a lost-update window between checking the name counter and taking the write lock.
test('independent processes race one name version and exactly one rename commits',async t=>{
  const s=fixture(t),r=await s.save('合成并发初稿');
  const commands=['并发甲','并发乙'].map(versionName=>s.command('renameRevision',{objectId:s.document.objectId,revisionId:r.revisionId,expectedNameVersion:0,versionName}));
  const result=await Promise.all(commands.map(c=>child(s,'rename',c)));
  assert.equal(result.filter(r=>r.ok).length,1);assert.equal(result.find(r=>!r.ok).code,'REVISION_NAME_CONFLICT');
  const winner=result.find(r=>r.ok).result;assert.deepEqual((await s.read()).revisions.map(metadata),[winner]);
  assert.deepEqual((await child(s,'rename',commands[result.findIndex(r=>r.ok)])).result,winner);
});

// Detects bypassing the application edit capability, exact object/project scope, or human session.
test('reader, foreign scope, forged member and Agent cannot rename; authorized members can name a candidate',async t=>{
  const s=fixture(t),r=await s.save('合成候选起稿'),input=request(s,[material(s,r,'exploration')]),snapshot=s.core.execute(s.command('createContextSnapshot',input));
  const binding={projectId:s.projectId,branchId:s.branch,documentId:s.document.objectId,snapshotId:snapshot.snapshotId,inputHash:snapshot.inputHash,expectedHead:r.revisionId,toolId:'synthetic-namer',allowedTools:['readContext','submitCandidate','candidateResult']};
  const basis={schema:'synthetic-control/v1',synthetic:true,fixtureId:'revision-names-synthetic',revision:'1',scope:binding,historicalDelegationHash:hash(canonical(input.delegation))};
  const tools=s.core.agentTools(binding,()=>basis),candidate=tools.call({tool:'submitCandidate',arguments:{requestId:newId(),output:{schema:'text/v1',text:'合成 Agent 候选'},sources:input.materials.map(m=>m.reference)}});
  const p=s.rename(candidate.revisionId,'候选名称'),before=facts(s.directory);
  await assert.rejects(()=>s.call('renameRevision',p,s.context(0,[])),{code:'ACTION_NOT_ALLOWED'});
  await assert.rejects(()=>s.call('renameRevision',{...p,projectId:newId()}),{code:'PROJECT_NOT_ALLOWED'});
  const other=s.core.execute(s.command('createDocument',{name:'另文',purpose:'script',episodeId:null}));
  await assert.rejects(()=>s.call('renameRevision',{...p,objectId:other.objectId}),{code:'REVISION_OBJECT_MISMATCH'});
  await assert.rejects(()=>s.call('renameRevision',{...p,actorId:s.members[1].actorId}),{code:'INVALID_COMMAND'});
  const c=s.command('renameRevision',{objectId:p.objectId,revisionId:p.revisionId,expectedNameVersion:0,versionName:p.versionName});
  assert.throws(()=>s.core.execute(c),{code:'TRUSTED_HUMAN_EDIT_REQUIRED'});
  assert.throws(()=>s.core.executeHumanRevision(c,'0'.repeat(64)),{code:'INVALID_MEMBER_SESSION'});
  assert.throws(()=>tools.call({tool:'renameRevision',arguments:p}),{code:'TOOL_NOT_ALLOWED'});
  const renamed=await s.call('renameRevision',p,s.contexts[1]);assert.equal(renamed.versionNumber,2);
  const view=await s.read();assert.equal(view.state.selection,null);assert.deepEqual(view.reviews,[]);assert.equal(view.revisions.find(x=>x.revisionId===candidate.revisionId).versionName,p.versionName);
  assert.deepEqual(facts(s.directory).agent_candidates,before.agent_candidates);
});

// Detects UTF-16-length validation, blank/control acceptance, or renaming a saved version outside its transaction.
test('names trim and count Unicode codepoints; invalid retain/rename leaves all facts unchanged',async t=>{
  const s=fixture(t),r=await s.save('原稿');
  const valid='😀'.repeat(120);assert.equal((await s.call('renameRevision',s.rename(r.revisionId,' '+valid+' '))).versionName,valid);
  await s.call('saveDraft',{...s.scope,commandId:newId(),branchId:s.branch,expectedDraftVersion:0,baseRevisionId:r.revisionId,text:'等待留存'});
  for(const value of ['', '   ', '\n命名', 'a\u0000b', 'x\u007fy', '😀'.repeat(121), 42, null]) {
    const before=facts(s.directory);
    await assert.rejects(()=>s.call('renameRevision',s.rename(r.revisionId,value,1)),{code:'INVALID_REVISION_NAME'});
    await assert.rejects(()=>s.call('retainVersion',{...s.scope,commandId:newId(),branchId:s.branch,expectedDraftVersion:1,versionName:value}),{code:'INVALID_REVISION_NAME'});
    assert.deepEqual(facts(s.directory),before);
  }
  const retain={...s.scope,commandId:newId(),branchId:s.branch,expectedDraftVersion:1};
  const oldCaller=await s.call('retainVersion',retain);assert.deepEqual(await s.call('retainVersion',retain),oldCaller);
  assert.deepEqual(metadata((await s.read()).revisions.find(x=>x.revisionId===oldCaller.revisionId)),{revisionId:oldCaller.revisionId,versionName:'版本 2',nameVersion:0,versionNumber:2});
});

// Detects a partial revision/name/draft/receipt commit after any new write fails.
test('retain and rename roll back metadata, revision and receipts on transaction failure',async t=>{
  const s=fixture(t),r=await s.save('旧稿');
  await s.call('saveDraft',{...s.scope,commandId:newId(),branchId:s.branch,baseRevisionId:r.revisionId,expectedDraftVersion:0,text:'新稿待命名'});
  const db=s.db();
  try {
    for(const table of ['revision_names','receipts','events']) {
      db.exec(`CREATE TRIGGER name_fault BEFORE INSERT ON ${table} BEGIN SELECT RAISE(ABORT,'synthetic name failure'); END;`);
      const before=facts(s.directory);
      await assert.rejects(()=>s.call('retainVersion',{...s.scope,commandId:newId(),branchId:s.branch,expectedDraftVersion:1,versionName:'新稿'}),/synthetic name failure/);
      assert.deepEqual(facts(s.directory),before);db.exec('DROP TRIGGER name_fault');
    }
    for(const table of ['revision_names','receipts','events']) {
      db.exec(`CREATE TRIGGER name_fault BEFORE ${table==='revision_names'?'UPDATE':'INSERT'} ON ${table} BEGIN SELECT RAISE(ABORT,'synthetic name failure'); END;`);
      const before=facts(s.directory);await assert.rejects(()=>s.call('renameRevision',s.rename(r.revisionId,'不应保留')),/synthetic name failure/);
      assert.deepEqual(facts(s.directory),before);db.exec('DROP TRIGGER name_fault');
    }
  }finally{db.close();}
});

// Detects physical row order as chronology, renumbered parents, or a racing/additive migration rewriting old facts.
test('populated v19 upgrades deterministically with parent precedence, event order and UUID fallback',async t=>{
  const s=fixture(t),first=await s.save('第一份合成版本');
  const alternate=s.core.execute(s.command('createBranch',{name:'独立旧分支',fromBranchId:null,expectedSourceVersion:null}));
  const independent=s.revision(s.document.objectId,'较早的独立稿',[],[],alternate.branchId),second=await s.save('原主线第二稿');
  const parent='ffffffff-ffff-4fff-8fff-ffffffffffff',childId='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',other='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const db=s.db();
  db.exec(dropStoryRouteSchema + 'ALTER TABLE working_drafts DROP COLUMN source_inputs; ALTER TABLE edit_conflicts DROP COLUMN source_inputs; DROP TABLE creation_issue_actions; DROP TABLE creation_issues; DROP TABLE creation_plan_executions; DROP TABLE creation_transfers; DROP TABLE creation_plan_bindings; DROP TABLE creation_plan_versions; DROP TABLE creation_requests; DROP TABLE revision_names; PRAGMA user_version=19');
  const insert=db.prepare('INSERT INTO revisions VALUES (?,?,?,?,?,?,?)');
  for(const [rid,parents]of [[childId,[parent]],[parent,[]],[other,[]]])insert.run(rid,s.document.objectId,s.branch,first.contentHash,JSON.stringify(parents),'[]',JSON.stringify({kind:'tool'}));
  db.close();
  const before=facts(s.directory),bytes=contentBytes(s.directory),backup=join(s.root,'legacy-v19');
  assert.equal(createBackup({root:s.root,projectId:s.projectId,destination:backup}).schemaVersion,19);
  const old=restoreBackup({backup,destination:join(s.root,'legacy-restored')});assert.deepEqual(facts(old.projectDirectory),before);
  const results=await Promise.all(Array.from({length:4},()=>child(s,'query',{projectId:s.projectId,type:'project'})));
  assert.ok(results.every(r=>r.ok));
  const after=facts(s.directory);for(const [table,rows]of Object.entries(before))assert.deepEqual(after[table],rows,table);
  assert.deepEqual(contentBytes(s.directory),bytes);
  const named=(await s.read()).revisions.map(metadata).sort((a,b)=>a.versionNumber-b.versionNumber);
  assert.deepEqual(named.map(r=>r.revisionId),[first.revisionId,independent.revisionId,second.revisionId,other,parent,childId]);
  assert.deepEqual(named.map(r=>[r.versionNumber,r.versionName,r.nameVersion]),[[1,'版本 1',0],[2,'版本 2',0],[3,'版本 3',0],[4,'版本 4',0],[5,'版本 5',0],[6,'版本 6',0]]);
  assert.deepEqual(new Core(join(s.root,'legacy-restored')).query({projectId:s.projectId,type:'workspaceDocument',branchId:s.branch,objectId:s.document.objectId}).revisions.map(metadata).sort((a,b)=>a.versionNumber-b.versionNumber),named);
  const next=await s.save('升级后的新稿');assert.equal((await s.read()).revisions.find(r=>r.revisionId===next.revisionId).versionNumber,7);
});

// Detects accepting a partially installed schema or a wrong-owner legacy revision during migration.
test('v19 migration failure rolls back the entire new schema and can retry after the synthetic fault is removed',async t=>{
  const s=fixture(t);await s.save('旧库正文');const db=s.db();
  db.exec(dropStoryRouteSchema + 'ALTER TABLE working_drafts DROP COLUMN source_inputs; ALTER TABLE edit_conflicts DROP COLUMN source_inputs; DROP TABLE creation_issue_actions; DROP TABLE creation_issues; DROP TABLE creation_plan_executions; DROP TABLE creation_transfers; DROP TABLE creation_plan_bindings; DROP TABLE creation_plan_versions; DROP TABLE creation_requests; DROP TABLE revision_names; PRAGMA user_version=19; CREATE TABLE revision_names(fault TEXT) STRICT');
  const before=facts(s.directory);await assert.rejects(()=>s.read(),/already exists/);assert.deepEqual(facts(s.directory),before);assert.equal(db.prepare('PRAGMA user_version').get().user_version,19);
  db.exec('DROP TABLE revision_names');
  const immutable=db.prepare("SELECT sql FROM sqlite_master WHERE name='immutable_revision_update'").get().sql;
  db.exec('DROP TRIGGER immutable_revision_update');const original=db.prepare('SELECT id,parents FROM revisions').get();
  db.prepare('UPDATE revisions SET parents=?').run(JSON.stringify([original.id]));db.exec(immutable);
  await assert.rejects(()=>s.read(),{code:'REVISION_NAME_MIGRATION_INVALID'});
  assert.equal(db.prepare('PRAGMA user_version').get().user_version,19);assert.equal(db.prepare("SELECT count(*) n FROM sqlite_master WHERE name='revision_names'").get().n,0);
  db.exec('DROP TRIGGER immutable_revision_update');db.prepare('UPDATE revisions SET parents=?').run(original.parents);db.exec(immutable);db.close();
  assert.equal((await s.read()).revisions[0].versionName,'版本 1');
});

// Detects a new optional field silently changing the identity/result of a previously completed unnamed retain.
test('v19 completed unnamed retain replays its original receipt after upgrade',async t=>{
  const s=fixture(t);
  await s.call('saveDraft',{...s.scope,commandId:newId(),branchId:s.branch,baseRevisionId:null,expectedDraftVersion:0,text:'v19已留存稿'});
  const p={...s.scope,commandId:newId(),branchId:s.branch,expectedDraftVersion:1},retained=await s.call('retainVersion',p);
  const {versionName,nameVersion,versionNumber,...legacy}=retained,db=s.db(),result=JSON.stringify(legacy);
  db.prepare('UPDATE receipts SET result=? WHERE command_id=?').run(result,p.commandId);db.prepare('UPDATE events SET result=? WHERE command_id=?').run(result,p.commandId);
  db.exec(dropStoryRouteSchema + 'ALTER TABLE working_drafts DROP COLUMN source_inputs; ALTER TABLE edit_conflicts DROP COLUMN source_inputs; DROP TABLE creation_issue_actions; DROP TABLE creation_issues; DROP TABLE creation_plan_executions; DROP TABLE creation_transfers; DROP TABLE creation_plan_bindings; DROP TABLE creation_plan_versions; DROP TABLE creation_requests; DROP TABLE revision_names; PRAGMA user_version=19');db.close();
  assert.deepEqual(await s.call('retainVersion',p),legacy);
  assert.deepEqual(metadata((await s.read()).revisions[0]),{revisionId:legacy.revisionId,versionName:'版本 1',nameVersion:0,versionNumber:1});
});

function alterNames(database,change) {
  const db=new DatabaseSync(database),triggers=db.prepare("SELECT name,sql FROM sqlite_master WHERE type='trigger' AND tbl_name='revision_names'").all();
  try{for(const trigger of triggers)db.exec(`DROP TRIGGER ${trigger.name}`);db.exec('PRAGMA foreign_keys=OFF; PRAGMA ignore_check_constraints=ON');change(db);for(const trigger of triggers)db.exec(trigger.sql);}finally{db.close();}
}
// Recompute the outer checksums so the restore must reject semantic corruption itself.
function resealMetadata(backup) {
  const db=new DatabaseSync(join(backup,'metadata.sqlite'),{readOnly:true}),rows=db.prepare('SELECT * FROM revision_names').all().map(r=>({...r})).sort((a,b)=>canonical(a).localeCompare(canonical(b),'en'));db.close();
  const manifest=JSON.parse(readFileSync(join(backup,'manifest.json'),'utf8')),bytes=readFileSync(join(backup,'metadata.sqlite'));
  Object.assign(manifest.files.find(f=>f.path==='metadata.sqlite'),{sha256:hash(bytes),size:bytes.length});
  manifest.tables.revision_names={count:rows.length,sha256:hash(canonical(rows))};
  writeFileSync(join(backup,'manifest.json'),canonical(manifest));writeFileSync(join(backup,'COMPLETE'),hash(canonical(manifest))+'\n');
}
// Detects a complete-looking backup accepting cross-owned names, missing rows or invalid values.
test('backup and resealed restore reject semantically invalid version metadata',async t=>{
  const s=fixture(t),r=await s.save('合成备份正文'),other=s.core.execute(s.command('createDocument',{name:'另文档',purpose:'script',episodeId:null}));
  const corruptions=[
    db=>db.prepare('UPDATE revision_names SET object_id=?').run(other.objectId),
    db=>db.prepare('UPDATE revision_names SET project_id=?').run(newId()),
    db=>db.exec('DELETE FROM revision_names'),
    db=>db.exec('UPDATE revision_names SET version_number=0'),
    db=>db.exec('UPDATE revision_names SET name_version=-1'),
    db=>db.prepare('UPDATE revision_names SET version_name=?,name_version=1').run('坏\u0000名称'),
    db=>db.prepare('UPDATE revision_names SET version_name=?,name_version=1').run(' '),
    db=>db.prepare('UPDATE revision_names SET version_name=?,name_version=1').run('😀'.repeat(121)),
    db=>db.prepare('UPDATE revision_names SET version_name=?').run('伪装为默认名')
  ];
  for(const [index,corrupt]of corruptions.entries()) {
    const backup=join(s.root,`bad-name-${index}`);createBackup({root:s.root,projectId:s.projectId,destination:backup});
    alterNames(join(backup,'metadata.sqlite'),corrupt);resealMetadata(backup);
    const destination=join(s.root,`refused-${index}`);
    assert.throws(()=>restoreBackup({backup,destination}),e=>['BACKUP_REVISION_NAME_MISMATCH','BACKUP_DATABASE_INCONSISTENT'].includes(e.code),`corruption ${index}`);assert.equal(existsSync(destination),false);
  }
  alterNames(join(s.directory,'metadata.sqlite'),db=>db.prepare('UPDATE revision_names SET version_name=?,name_version=1 WHERE revision_id=?').run('无效\n名字',r.revisionId));
  const rejected=join(s.root,'rejected-export');assert.throws(()=>createBackup({root:s.root,projectId:s.projectId,destination:rejected}),{code:'BACKUP_REVISION_NAME_MISMATCH'});assert.equal(existsSync(rejected),false);
});
