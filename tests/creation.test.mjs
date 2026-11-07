import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { assert } from './support.mjs';
import { setup } from './p0b-support.mjs';
import { Core, newId } from '../src/core.mjs';
import { createBackup, restoreBackup } from '../src/backup.mjs';
import { facts, contentBytes, richFixture } from './p0d-support.mjs';
import { readFileSync } from 'node:fs';
import { dropStoryRouteSchema } from './schema-fixture.mjs';

// Catches title-based inference and mandatory/fabricated Episode parents.
test('short film documents have explicit purposes, project ownership and no episodes after reopen', t => {
  const s=setup(t);
  for(const purpose of ['reference','intent','setting','outline','script']) {
    const doc=s.core.execute(s.command('createDocument',{name:'同一个标题',purpose,episodeId:null}));
    const reopened=new Core(s.root).query({projectId:s.projectId,type:'document',objectId:doc.objectId});
    assert.equal(reopened.purpose,purpose); assert.equal(reopened.projectId,s.projectId);
    assert.equal(reopened.episodeId,null);
    const rev=s.revision(doc.objectId,'共同的修订核心');
    assert.equal(s.query('branchObject',{branchId:s.branch,objectId:doc.objectId}).selection,null);
    assert.equal(s.query('revision',{revisionId:rev.revisionId}).objectId,doc.objectId);
  }
  assert.deepEqual(s.query('episodes'),[]);
  assert.deepEqual(s.query('objects',{kind:'Episode'}),[]);
});

// Catches cross-project/kind associations and accidental receipt on invalid input.
test('creation boundaries reject invalid purposes, parents and positions atomically',t=>{
  const s=setup(t), foreign=setup(t), wrong=s.object('Character');
  const ep=foreign.core.execute(foreign.command('createEpisode',{name:'别的作品',position:1}));
  const before=s.query('events');
  for(const [payload,code] of [
    [{name:'稿',purpose:'script',episodeId:wrong},'OBJECT_KIND_MISMATCH'],
    [{name:'稿',purpose:'script',episodeId:ep.objectId},'OBJECT_NOT_FOUND'],
    [{name:'稿',purpose:'guess-from-title',episodeId:null},'INVALID_DOCUMENT_PURPOSE'],
    [{name:'稿',purpose:'script'},'INVALID_COMMAND']
  ]) assert.throws(()=>s.core.execute(s.command('createDocument',payload)),{code});
  for(const position of [0,-1,1.5,null,Number.MAX_SAFE_INTEGER+1]) assert.throws(()=>s.core.execute(s.command('createEpisode',{name:'集',position})),{code:'INVALID_COMMAND'});
  assert.deepEqual(s.query('events'),before);assert.deepEqual(s.query('episodes'),[]);
  assert.throws(()=>s.query('document',{objectId:wrong}),{code:'OBJECT_KIND_MISMATCH'});
});

test('creation and member-edit event failure roll back organization, head, author and receipts',t=>{
  const s=setup(t), doc=s.core.execute(s.command('createDocument',{name:'独立剧本',purpose:'script',episodeId:null}));
  const ep=s.core.execute(s.command('createEpisode',{name:'分集',position:1}));
  const session=s.core.openReviewSession(s.projectId,s.members[0].actorId);
  const db=new DatabaseSync(join(s.root,s.projectId,'metadata.sqlite'));
  try {
    const before=facts(join(s.root,s.projectId));
    db.exec("CREATE TRIGGER fail_creation_event BEFORE INSERT ON events BEGIN SELECT RAISE(ABORT,'synthetic event failure'); END;");
    const move=s.command('organizeDocument',{objectId:doc.objectId,purpose:'outline',episodeId:ep.objectId},{expectedVersion:doc.version});
    const edit=s.command('createRevision',{objectId:doc.objectId,branchId:s.branch,parentRevisionIds:[],expectedHead:null,content:{schema:'text/v1',text:'人工写入'},inputs:[]});
    for(const fn of [()=>s.core.execute(move),()=>s.core.executeHumanRevision(edit,session),()=>s.core.execute(s.command('createEpisode',{name:'不可留下',position:2}))]) {
      assert.throws(fn,/synthetic event failure/);assert.deepEqual(facts(join(s.root,s.projectId)),before);
    }
    db.exec('DROP TRIGGER fail_creation_event');
    assert.equal(s.core.execute(move).episodeId,ep.objectId);
    assert.equal(s.core.executeHumanRevision(edit,session).author.actorId,s.members[0].actorId);
  } finally {db.close();}
});

test('human edit sessions expire, revoke and remain scoped to one project, including replay',t=>{
  const s=setup(t), foreign=setup(t), objectId=s.object();
  const c=s.command('createRevision',{objectId,branchId:s.branch,parentRevisionIds:[],expectedHead:null,content:{schema:'text/v1',text:'稿'},inputs:[]});
  const db=new DatabaseSync(join(s.root,s.projectId,'metadata.sqlite'));
  try {
    const foreignSession=foreign.core.openReviewSession(foreign.projectId,foreign.members[0].actorId);
    assert.throws(()=>s.core.executeHumanRevision(c,foreignSession),{code:'INVALID_MEMBER_SESSION'});
    const session=s.core.openReviewSession(s.projectId,s.members[0].actorId);
    const rev=s.core.executeHumanRevision(c,session);
    db.exec('UPDATE review_members SET active=0');
    assert.throws(()=>s.core.executeHumanRevision(c,session),{code:'INVALID_MEMBER_SESSION'});
    const fresh=s.core.openReviewSession(s.projectId,s.members[0].actorId);
    assert.deepEqual(s.core.executeHumanRevision(c,fresh),rev);
    db.exec('UPDATE review_members SET active=0');
    assert.throws(()=>s.core.executeHumanRevision(c,fresh),{code:'INVALID_MEMBER_SESSION'});
    assert.throws(()=>s.core.executeHumanRevision(s.command('createBranch',{}),fresh),{code:'INVALID_HUMAN_EDIT'});
    assert.deepEqual(s.query('revisions',{objectId}),[rev]);
  } finally {db.close();}
});

// Actual v3 tables with content, imports, approvals and receipts survive additive migration.
test('populated v3 upgrade and old-format backup preserve all prior facts without inferred roles or authors',async t=>{
  const s=setup(t), f=await richFixture(s), episodeId=s.core.execute(s.command('createObject',{kind:'Episode',name:'旧第1集',displayNumber:1})).objectId;
  const path=join(s.root,s.projectId,'metadata.sqlite'),db=new DatabaseSync(path);
  db.exec(dropStoryRouteSchema + 'DROP TABLE creation_issue_actions; DROP TABLE creation_issues; DROP TABLE creation_plan_executions; DROP TABLE creation_transfers; DROP TABLE creation_plan_bindings; DROP TABLE creation_plan_versions; DROP TABLE creation_requests; DROP TABLE revision_names; DROP TABLE discussion_turns; DROP TABLE discussion_threads; DROP TABLE reused_media_receipts; DROP TABLE reused_media_targets; DROP TABLE edit_documents; DROP TABLE local_audio_receipts; DROP TABLE local_audio_targets; DROP TABLE audio_receipts; DROP TABLE audio_targets; DROP TABLE audio_batches; DROP TABLE video_receipts; DROP TABLE video_targets; DROP TABLE video_batches; DROP TABLE local_image_receipts; DROP TABLE local_image_targets; DROP TABLE media_receipts; DROP TABLE image_targets; DROP TABLE image_batches; DROP TABLE av_documents; DROP TABLE shot_sources; DROP TABLE shot_positions; DROP TABLE execution_deliveries; DROP TABLE execution_dispatch_events; DROP TABLE execution_dispatches; DROP TABLE production_authorizations; DROP TABLE control_conflicts; DROP TABLE control_records; DROP TABLE execution_events; DROP TABLE execution_artifacts; DROP TABLE execution_attempts; DROP TABLE execution_work_items; DROP TABLE execution_runs; DROP TABLE agent_candidates; DROP TABLE context_snapshots; DROP TABLE edit_conflicts; DROP TABLE working_drafts; DROP TABLE creative_directions; DROP TABLE document_purposes; DROP TABLE episode_positions; PRAGMA user_version=3');db.close();
  const before=facts(f.directory),blobs=contentBytes(f.directory),original=readFileSync(path);
  const backup=join(s.root,'v3-backup');
  assert.equal(createBackup({root:s.root,projectId:s.projectId,destination:backup}).schemaVersion,3);
  const restored=restoreBackup({backup,destination:join(s.root,'v3-restored')});
  assert.deepEqual(facts(restored.projectDirectory),before);assert.deepEqual(readFileSync(path),original);
  assert.equal(s.query('document',{objectId:f.objectId}).purpose,'unspecified');
  assert.equal(s.query('episode',{objectId:episodeId}).position,null);
  const after=facts(f.directory);
  for(const [table,rows] of Object.entries(before)) assert.deepEqual(after[table],rows);
  assert.deepEqual(after.document_purposes,[]);assert.deepEqual(after.episode_positions,[]);
  assert.deepEqual(contentBytes(f.directory),blobs);
  assert.deepEqual(s.query('revision',{revisionId:f.a.revisionId}).author,{kind:'tool'});
  assert.deepEqual(s.core.execute(f.importCommand),f.receipt);
  const doc=s.query('document',{objectId:f.objectId});
  s.core.execute(s.command('organizeDocument',{objectId:doc.objectId,purpose:'script',episodeId:null},{expectedVersion:doc.version}));
  assert.equal(s.query('document',{objectId:doc.objectId}).purpose,'script');
  assert.deepEqual(s.query('revision',{revisionId:f.a.revisionId}),f.a);
});

test('current schema backup preserves organization and human authors but disables old edit sessions',t=>{
  const s=setup(t), ep=s.core.execute(s.command('createEpisode',{name:'独立分集',position:2}));
  const doc=s.core.execute(s.command('createDocument',{name:'剧本',purpose:'script',episodeId:ep.objectId}));
  const session=s.core.openReviewSession(s.projectId,s.members[0].actorId);
  const c=s.command('createRevision',{objectId:doc.objectId,branchId:s.branch,parentRevisionIds:[],expectedHead:null,content:{schema:'text/v1',text:'人工稿'},inputs:[]});
  const rev=s.core.executeHumanRevision(c,session), before=facts(join(s.root,s.projectId));
  const backup=join(s.root,'v4-backup'),destination=join(s.root,'restored');
  assert.equal(createBackup({root:s.root,projectId:s.projectId,destination:backup}).schemaVersion,23);
  const out=restoreBackup({backup,destination}),restored=new Core(destination,{members:s.members,confirm:async(_v,c)=>c});
  assert.deepEqual(facts(out.projectDirectory),before);
  assert.deepEqual(restored.query({projectId:s.projectId,type:'document',objectId:doc.objectId}),doc);
  assert.deepEqual(restored.query({projectId:s.projectId,type:'episodes'}),[ep]);
  assert.deepEqual(restored.query({projectId:s.projectId,type:'revision',revisionId:rev.revisionId}),rev);
  assert.throws(()=>restored.executeHumanRevision(c,session),{code:'INVALID_MEMBER_SESSION'});
  assert.deepEqual(restored.executeHumanRevision(c,restored.openReviewSession(s.projectId,s.members[0].actorId)),rev);
});

// Logical snapshots can reinsert rows in any order; review chronology is a domain query.
test('review history chronological query survives logical backup reconstruction',async t=>{
  const s=setup(t), f=await richFixture(s);
  const before=s.query('reviewHistory',{branchId:s.branch,objectId:f.objectId});
  assert.deepEqual(before.map(d=>d.action),['approveRevision','adoptRevision','approveRevision','adoptRevision','approveRevision','adoptRevision','setLock']);
  const backup=join(s.root,'chronology'),destination=join(s.root,'chronology-restored');
  createBackup({root:s.root,projectId:s.projectId,destination:backup});restoreBackup({backup,destination});
  assert.deepEqual(new Core(destination).query({projectId:s.projectId,type:'reviewHistory',branchId:s.branch,objectId:f.objectId}),before);
});

// Catches positional identity and accidental global reorder/reparent.
test('serial episode order and script relationships change independently with optimistic concurrency',t=>{
  const s=setup(t);
  const a=s.core.execute(s.command('createEpisode',{name:'后播',position:20}));
  const b=s.core.execute(s.command('createEpisode',{name:'先播',position:10}));
  const doc=s.core.execute(s.command('createDocument',{name:'剧本',purpose:'script',episodeId:a.objectId}));
  assert.deepEqual(s.query('episodes').map(x=>x.objectId),[b.objectId,a.objectId]);
  const other=s.core.execute(s.command('createDocument',{name:'另一剧本',purpose:'script',episodeId:b.objectId}));
  const moved=s.core.execute(s.command('organizeDocument',{objectId:doc.objectId,purpose:'script',episodeId:b.objectId},{expectedVersion:doc.version}));
  assert.equal(moved.episodeId,b.objectId);
  assert.deepEqual(s.query('document',{objectId:other.objectId}),other);
  const reordered=s.core.execute(s.command('orderEpisode',{objectId:a.objectId,position:5},{expectedVersion:a.version}));
  assert.equal(reordered.position,5);
  assert.deepEqual(s.query('episodes').map(x=>x.objectId),[a.objectId,b.objectId]);
  assert.deepEqual(s.query('episode',{objectId:b.objectId}),b);
  assert.throws(()=>s.core.execute(s.command('orderEpisode',{objectId:a.objectId,position:30},{expectedVersion:1})),{code:'VERSION_CONFLICT'});
  assert.throws(()=>s.core.execute(s.command('createEpisode',{name:'冲突',position:10})),{code:'EPISODE_POSITION_CONFLICT'});
  assert.deepEqual(s.query('documents',{episodeId:b.objectId}).map(x=>x.objectId).sort(),[doc.objectId,other.objectId].sort());
});

// Catches recording all edits as tools, accepting author payloads, and adoption on save.
test('member edits persist distinct server-derived authors and preserve immutable candidates and adoption',async t=>{
  const s=setup(t), doc=s.object();
  const edit=(text,head=null)=>s.command('createRevision',{objectId:doc,branchId:s.branch,parentRevisionIds:head?[head]:[],expectedHead:head,content:{schema:'text/v1',text},inputs:[]});
  const sessionA=s.core.openReviewSession(s.projectId,s.members[0].actorId);
  const command=edit('甲写的正文');
  const a=s.core.executeHumanRevision(command,sessionA);
  assert.deepEqual(a.author,{kind:'human',actorId:s.members[0].actorId,name:'甲',osUid:process.getuid()});
  assert.deepEqual(s.core.executeHumanRevision(command,sessionA),a);
  assert.equal(s.query('branchObject',{branchId:s.branch,objectId:doc}).selection,null);
  await s.adopt(doc,a.revisionId);
  const before=s.query('branchObject',{branchId:s.branch,objectId:doc});
  const sessionB=s.core.openReviewSession(s.projectId,s.members[1].actorId);
  const b=s.core.executeHumanRevision(edit('乙改的正文',a.revisionId),sessionB);
  assert.equal(b.author.actorId,s.members[1].actorId);
  assert.throws(()=>s.core.executeHumanRevision(edit('甲的过时编辑',a.revisionId),sessionA),{code:'HEAD_CONFLICT'});
  assert.equal(s.query('branchObject',{branchId:s.branch,objectId:doc}).selection,before.selection);
  assert.deepEqual(new Core(s.root).query({projectId:s.projectId,type:'revision',revisionId:a.revisionId}),a);
  assert.deepEqual(new Core(s.root).query({projectId:s.projectId,type:'revision',revisionId:b.revisionId}),b);
  assert.throws(()=>s.core.executeHumanRevision(command,sessionB),{code:'IDEMPOTENCY_CONFLICT'});
  assert.throws(()=>s.core.execute(command),{code:'IDEMPOTENCY_CONFLICT'});
  assert.throws(()=>s.core.execute({...edit('伪造'),author:{kind:'human',actorId:newId()}}),{code:'INVALID_COMMAND'});
  assert.throws(()=>s.core.executeHumanRevision(edit('伪造'), '0'.repeat(64)),{code:'INVALID_MEMBER_SESSION'});
  const db=new DatabaseSync(join(s.root,s.projectId,'metadata.sqlite'));
  try { assert.throws(()=>db.prepare('UPDATE revisions SET author=? WHERE id=?').run('{}',a.revisionId),/immutable revision/); }
  finally {db.close();}
});

test('backup rejects mismatched creation kinds and missing human membership rather than declaring complete',t=>{
  const s=setup(t), wrong=s.object('Character'), db=new DatabaseSync(join(s.root,s.projectId,'metadata.sqlite'));
  const backup=()=>createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'invalid-backup')});
  try {
    db.prepare('INSERT INTO document_purposes VALUES (?,?)').run(wrong,'script');
    assert.throws(backup,{code:'BACKUP_RELATION_MISMATCH'});
    db.exec('DELETE FROM document_purposes');
    db.prepare('INSERT INTO episode_positions VALUES (?,?)').run(wrong,1);
    assert.throws(backup,{code:'BACKUP_RELATION_MISMATCH'});
    db.exec('DELETE FROM episode_positions');
    const session=s.core.openReviewSession(s.projectId,s.members[0].actorId);
    s.core.executeHumanRevision(s.command('createRevision',{objectId:wrong,branchId:s.branch,parentRevisionIds:[],expectedHead:null,content:{schema:'text/v1',text:'人物设定人工稿'},inputs:[]}),session);
    db.exec('DELETE FROM review_members');
    assert.throws(backup,{code:'BACKUP_RELATION_MISMATCH'});
  } finally {db.close();}
});
