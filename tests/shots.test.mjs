import test from 'node:test';
import { assert, invoke } from './support.mjs';
import { shotFixture } from './shots-fixture.mjs';
import { Core, newId, schema } from '../src/core.mjs';
import { revisionSchema } from '../src/revisions.mjs';
import { importSchema } from '../src/imports.mjs';
import { creationSchema } from '../src/creation.mjs';
import { draftSchema } from '../src/drafts.mjs';
import { collaborationSchema } from '../src/collaboration.mjs';
import { contextSchema } from '../src/context.mjs';
import { candidateSchema } from '../src/candidates.mjs';
import { executionSchema } from '../src/execution.mjs';
import { controlSchema } from '../src/control.mjs';
import { createBackup, restoreBackup } from '../src/backup.mjs';
import { facts, contentBytes, richFixture } from './p0d-support.mjs';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { dropStoryRouteSchema } from './schema-fixture.mjs';
const open=s=>new DatabaseSync(join(s.root,s.projectId,'metadata.sqlite'));
const read=(s,o)=>s.query('shot',{objectId:o.objectId});

for(const serial of [false,true]) test(`P3a ${serial?'serial':'zero Episode'} stable source survives rename order head and document reorganization`,t=>{
  const s=shotFixture(t,serial),c=s.shotCommand(),a=s.core.execute(c),b=s.core.execute(s.shotCommand());
  assert.notEqual(a.objectId,b.objectId); assert.deepEqual(s.core.execute(c),a);
  assert.equal(s.query('episodes').length,serial?1:0);
  assert.deepEqual(s.query('shots',{episodeId:a.episodeId}).map(x=>x.objectId).sort(),[a.objectId,b.objectId].sort());
  const renamed=s.core.execute(s.command('renameObject',{objectId:a.objectId,name:'新名',displayNumber:99},{expectedVersion:1}));
  const ordered=s.core.execute(s.command('orderShot',{objectId:a.objectId,position:4},{expectedVersion:renamed.version}));
  assert.equal(ordered.objectId,a.objectId); assert.deepEqual(ordered.source,a.source);
  if(serial) s.core.execute(s.command('orderEpisode',{objectId:s.episode.objectId,position:20},{expectedVersion:1}));
  const later=s.revision(s.doc.objectId,'完全新剧本',[s.rev.revisionId]);
  assert.deepEqual(read(s,a).source,a.source);
  assert.deepEqual(s.query('inspectShotImpact',{revisionId:later.revisionId}),[]);
  assert.equal(s.query('inspectShotImpact',{revisionId:s.rev.revisionId}).length,2);
  assert.equal(s.query('inspectShotImpact',{revisionId:s.rev.revisionId,range:{start:2,end:5}}).length,0);
  assert.equal(s.query('inspectShotImpact',{revisionId:s.rev.revisionId,range:{start:1,end:2}}).length,2);
  const separate=s.core.execute(s.shotCommand({}, {start:3,end:5,text:'门。'}));
  assert.deepEqual(s.query('inspectShotImpact',{revisionId:s.rev.revisionId,range:{start:3,end:5}}).map(x=>x.objectId),[separate.objectId]);
  assert.equal(s.query('inspectShotImpact',{revisionId:s.rev.revisionId,range:{start:1,end:2}}).length,2);
  const ep=s.core.execute(s.command('createEpisode',{name:'另一集',position:30}));
  s.core.execute(s.command('organizeDocument',{objectId:s.doc.objectId,purpose:'reference',episodeId:ep.objectId},{expectedVersion:1}));
  assert.deepEqual(read(s,a),ordered);
  assert.deepEqual(new Core(s.root).query({projectId:s.projectId,type:'shot',objectId:a.objectId}),ordered);
  const backup=join(s.root,'backup'),destination=join(s.root,'restored'),before=facts(join(s.root,s.projectId));
  createBackup({root:s.root,projectId:s.projectId,destination:backup});
  assert.deepEqual(facts(restoreBackup({backup,destination}).projectDirectory),before);
  assert.deepEqual(new Core(destination).query({projectId:s.projectId,type:'shot',objectId:a.objectId}),ordered);
});

test('P3a rejects wrong project revision scope range text hash and stale document baseline without partial facts',t=>{
  const s=shotFixture(t,true),other=shotFixture(t,true),foreign=s.object(),r=s.revision(foreign,'他稿');
  const before=facts(join(s.root,s.projectId));
  const bad=[
    [s.shotCommand({}, {revisionId:r.revisionId}),'REVISION_OBJECT_MISMATCH'],
    [s.shotCommand({}, {revisionId:other.rev.revisionId}),'REVISION_NOT_FOUND'],
    [s.shotCommand({}, {documentId:other.doc.objectId}),'OBJECT_NOT_FOUND'],
    [s.shotCommand({episodeId:null}),'SHOT_SOURCE_SCOPE_MISMATCH'],
    [s.shotCommand({episodeId:other.episode.objectId}),'OBJECT_NOT_FOUND'],
    [s.shotCommand({}, {contentHash:'0'.repeat(64)}),'SHOT_SOURCE_HASH_MISMATCH'],
    [s.shotCommand({}, {text:'错字'}),'SHOT_SOURCE_TEXT_MISMATCH'],
    [s.shotCommand({}, {start:0,end:999,text:'越界'}),'INVALID_SOURCE_RANGE'],
    [s.shotCommand({}, {start:2,end:2,text:''}),'INVALID_SOURCE_RANGE'],
    [s.shotCommand({}, {documentVersion:2}),'VERSION_CONFLICT'],
    [{...s.shotCommand(),projectId:other.projectId},'PROJECT_NOT_FOUND'],
  ];
  for(const [c,code] of bad) assert.throws(()=>s.core.execute(c),{code});
  assert.deepEqual(facts(join(s.root,s.projectId)),before);
  const ep=s.core.execute(s.command('createEpisode',{name:'同名集',position:13}));
  assert.throws(()=>s.core.execute(s.shotCommand({episodeId:ep.objectId})),{code:'SHOT_SOURCE_SCOPE_MISMATCH'});
  s.core.execute(s.command('organizeDocument',{objectId:s.doc.objectId,purpose:'outline',episodeId:s.episode.objectId},{expectedVersion:1}));
  assert.throws(()=>s.core.execute(s.shotCommand({}, {documentVersion:2})),{code:'SHOT_SCRIPT_REQUIRED'});
  assert.throws(()=>s.query('shots',{}),{code:'INVALID_QUERY'});
});

test('P3a immutable source legacy binding and stale Shot baseline preserve historical revisions and receipts',async t=>{
  const s=shotFixture(t,true),rich=await richFixture(s);
  const legacy=s.core.execute(s.command('createObject',{kind:'Shot',name:'旧镜头',parentId:s.episode.objectId}));
  const ownRevision=s.revision(legacy.objectId,'旧镜头text/v1');
  const before=facts(join(s.root,s.projectId));
  assert.equal(read(s,legacy).sourceStatus,'legacy-unbound');
  const c=s.command('bindShotSource',{objectId:legacy.objectId,source:s.shotCommand().payload.source},{expectedVersion:1});
  const bound=s.core.execute(c);assert.deepEqual(s.core.execute(c),bound);
  assert.throws(()=>s.core.execute({...c,commandId:newId()}),{code:'VERSION_CONFLICT'});
  assert.throws(()=>s.core.execute({...c,commandId:newId(),expectedVersion:2}),{code:'SHOT_SOURCE_ALREADY_BOUND'});
  assert.throws(()=>s.core.execute({...c,payload:{...c.payload,source:{...c.payload.source,start:0}}}),{code:'IDEMPOTENCY_CONFLICT'});
  assert.throws(()=>s.core.execute(s.command('orderShot',{objectId:legacy.objectId,position:3},{expectedVersion:1})),{code:'VERSION_CONFLICT'});
  const db=open(s);try {
    assert.throws(()=>db.exec('UPDATE shot_sources SET payload=\'{}\''),/immutable shot source/);
    assert.throws(()=>db.exec('DELETE FROM shot_sources'),/immutable shot source/);
  } finally {db.close();}
  assert.deepEqual(s.query('revision',{revisionId:ownRevision.revisionId}),ownRevision);
  assert.deepEqual(s.core.execute(rich.importCommand),rich.receipt);
  const after=facts(join(s.root,s.projectId));
  for(const table of ['revisions','decisions','selection_history','import_receipts','import_mappings']) assert.deepEqual(after[table],before[table]);
});

test('P3a transaction faults at source position receipt and event leave no partial business writes',t=>{
  const s=shotFixture(t),db=open(s);
  try {
    for(const table of ['shot_sources','shot_positions','receipts','events']) {
      const before=facts(join(s.root,s.projectId)),c=s.shotCommand();
      db.exec(`CREATE TRIGGER fail_shot BEFORE INSERT ON ${table} BEGIN SELECT RAISE(ABORT,'synthetic shot fault'); END;`);
      assert.throws(()=>s.core.execute(c),/synthetic shot fault/);
      assert.deepEqual(facts(join(s.root,s.projectId)),before);
      db.exec('DROP TRIGGER fail_shot'); const a=s.core.execute(c);assert.deepEqual(s.core.execute(c),a);
    }
    const a=s.core.execute(s.shotCommand()),before=facts(join(s.root,s.projectId));
    db.exec("CREATE TRIGGER fail_shot BEFORE INSERT ON events BEGIN SELECT RAISE(ABORT,'synthetic order fault'); END;");
    assert.throws(()=>s.core.execute(s.command('orderShot',{objectId:a.objectId,position:9},{expectedVersion:1})),/synthetic order fault/);
    assert.deepEqual(facts(join(s.root,s.projectId)),before);
  } finally {db.close();}
});

test('P3a eight process replay and competing old baseline commit exactly one fact',async t=>{
  const s=shotFixture(t),c=s.shotCommand();
  const replies=await Promise.all(Array.from({length:8},()=>invoke(s.root,'command',c)));
  for(const r of replies) {assert.equal(r.status,0);assert.deepEqual(r.body,replies[0].body);}
  const shots=s.query('shots',{episodeId:null});assert.equal(shots.length,1);
  const results=await Promise.all([3,4].map(position=>invoke(s.root,'command',s.command('orderShot',{objectId:shots[0].objectId,position},{expectedVersion:1}))));
  assert.deepEqual(results.map(r=>r.status).sort(),[0,1]);
  assert.equal(results.find(r=>r.status===1).body.error.code,'VERSION_CONFLICT');
  assert.equal(read(s,shots[0]).version,2);
});

test('P3a every supported v1 through v10 opens and legacy backup restores without rewriting old facts',async t=>{
  const s=shotFixture(t),schemas=[schema,revisionSchema,importSchema,creationSchema,draftSchema,collaborationSchema,contextSchema,candidateSchema,executionSchema,controlSchema];
  for(let v=1;v<=10;v++) {
    const projectId=newId(),dir=join(s.root,projectId);mkdirSync(dir);mkdirSync(join(dir,'blobs'));
    const db=new DatabaseSync(join(dir,'metadata.sqlite')),episodeId=newId(),shotId=newId();
    db.exec(schemas.slice(0,v).join(''));db.prepare('INSERT INTO projects VALUES (1,?,?,1)').run(projectId,'旧库');
    db.prepare('INSERT INTO objects VALUES (?,?,?,?,NULL,?,1)').run(episodeId,projectId,'Episode','旧集',null);
    db.prepare('INSERT INTO objects VALUES (?,?,?,?,NULL,?,1)').run(shotId,projectId,'Shot','旧镜头',episodeId);db.close();
    const before=facts(dir),backup=join(s.root,'legacy-'+v),destination=join(s.root,'restored-'+v);
    assert.equal(createBackup({root:s.root,projectId,destination:backup}).schemaVersion,v);
    assert.deepEqual(facts(restoreBackup({backup,destination}).projectDirectory),before);
    // Concurrent first opens exercise the version recheck under the migration lock.
    const replies=await Promise.all(Array.from({length:4},()=>invoke(destination,'query',{projectId,type:'shot',objectId:shotId})));
    for(const r of replies) {assert.equal(r.status,0);assert.equal(r.body.result.sourceStatus,'legacy-unbound');}
    const after=facts(join(destination,projectId));for(const [table,rows] of Object.entries(before)) assert.deepEqual(after[table],rows);
    assert.deepEqual(after.shot_sources,[]);assert.deepEqual(after.shot_positions,[]);
    assert.deepEqual(facts(dir),before);
  }
});

test('P3a backup detects source relationship and exact span corruption',t=>{
  const s=shotFixture(t),shot=s.core.execute(s.shotCommand()),db=open(s);
  const sql=db.prepare("SELECT sql FROM sqlite_master WHERE name='immutable_shot_source_update'").get().sql;
  try {
    const original=db.prepare('SELECT payload FROM shot_sources').get().payload;
    for(const patch of [{revisionId:newId()},{text:'篡改'},{end:999},{episodeId:newId()}]) {
      db.exec('DROP TRIGGER immutable_shot_source_update');db.prepare('UPDATE shot_sources SET payload=?').run(JSON.stringify({...shot.source,...patch}));db.exec(sql);
      assert.throws(()=>createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'bad')}));
      db.exec('DROP TRIGGER immutable_shot_source_update');db.prepare('UPDATE shot_sources SET payload=?').run(original);db.exec(sql);
    }
    const before=facts(join(s.root,s.projectId)),bytes=contentBytes(join(s.root,s.projectId)),backup=join(s.root,'good');
    createBackup({root:s.root,projectId:s.projectId,destination:backup});
    const out=restoreBackup({backup,destination:join(s.root,'good-restored')});assert.deepEqual(facts(out.projectDirectory),before);assert.deepEqual(contentBytes(out.projectDirectory),bytes);
  } finally {db.close();}
});

// Corrupt both a payload and its receipt/event mirror: validation must still read
// the immutable source bytes, rather than trusting matching metadata copies.
test('P3a backup rechecks exact source bytes even when receipt and event agree',t=>{
  const s=shotFixture(t),c=s.shotCommand(),shot=s.core.execute(c),db=open(s);
  try {
    const forged={...shot,source:{...shot.source,text:'伪'}};
    db.exec('DROP TRIGGER immutable_shot_source_update');
    db.prepare('UPDATE shot_sources SET payload=?').run(JSON.stringify(forged.source));
    db.prepare('UPDATE receipts SET result=? WHERE command_id=?').run(JSON.stringify(forged),c.commandId);
    db.prepare('UPDATE events SET result=? WHERE command_id=?').run(JSON.stringify(forged),c.commandId);
    db.exec("CREATE TRIGGER immutable_shot_source_update BEFORE UPDATE ON shot_sources BEGIN SELECT RAISE(ABORT,'immutable shot source'); END;");
    assert.throws(()=>createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'forged')}),{code:'SHOT_SOURCE_TEXT_MISMATCH'});
  } finally {db.close();}
});

test('P3a migration failure rolls back new DDL and preserves populated v10 facts',async t=>{
  const s=shotFixture(t);await richFixture(s);const db=open(s);
  try {
    db.exec(dropStoryRouteSchema + 'ALTER TABLE working_drafts DROP COLUMN source_inputs; ALTER TABLE edit_conflicts DROP COLUMN source_inputs; DROP TABLE creation_issue_actions; DROP TABLE creation_issues; DROP TABLE creation_plan_executions; DROP TABLE creation_transfers; DROP TABLE creation_plan_bindings; DROP TABLE creation_plan_versions; DROP TABLE creation_requests; DROP TABLE revision_names; DROP TABLE discussion_turns; DROP TABLE discussion_threads; DROP TABLE reused_media_receipts; DROP TABLE reused_media_targets; DROP TABLE edit_documents; DROP TABLE local_audio_receipts; DROP TABLE local_audio_targets; DROP TABLE audio_receipts; DROP TABLE audio_targets; DROP TABLE audio_batches; DROP TABLE video_receipts; DROP TABLE video_targets; DROP TABLE video_batches; DROP TABLE local_image_receipts; DROP TABLE local_image_targets; DROP TABLE media_receipts; DROP TABLE image_targets; DROP TABLE image_batches; DROP TABLE av_documents; DROP TABLE shot_sources; DROP TABLE shot_positions; PRAGMA user_version=10; CREATE TABLE shot_positions(synthetic_fault TEXT) STRICT;');
    const before=facts(join(s.root,s.projectId));
    assert.throws(()=>s.query('shots',{episodeId:null}),/already exists/);
    assert.deepEqual(facts(join(s.root,s.projectId)),before);
    assert.equal(db.prepare('PRAGMA user_version').get().user_version,10);
    assert.equal(db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name='shot_sources'").get().n,0);
    db.exec('DROP TABLE shot_positions');
    assert.deepEqual(s.query('shots',{episodeId:null}),[]);
    assert.equal(db.prepare('PRAGMA user_version').get().user_version,23);
  } finally {db.close();}
});

test('P3a new Shot can explicitly use an old exact Revision after the head changes',t=>{
  const s=shotFixture(t),old=s.rev;
  const newer=s.revision(s.doc.objectId,'另一版剧本',[old.revisionId]);
  const shot=s.core.execute(s.shotCommand());
  assert.equal(shot.source.revisionId,old.revisionId);
  assert.equal(shot.source.contentHash,old.contentHash);
  assert.deepEqual(s.query('inspectShotImpact',{revisionId:newer.revisionId}),[]);
});

test('P3a backup rejects missing entire source or position instead of degrading to legacy',t=>{
  const s=shotFixture(t),c=s.shotCommand(),shot=s.core.execute(c),db=open(s);
  try {
    const source=db.prepare('SELECT * FROM shot_sources').get();
    const trigger=db.prepare("SELECT sql FROM sqlite_master WHERE name='immutable_shot_source_delete'").get().sql;
    db.exec('DROP TRIGGER immutable_shot_source_delete; DELETE FROM shot_sources');db.exec(trigger);
    assert.throws(()=>createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'missing-source')}),{code:'BACKUP_RELATION_MISMATCH'});
    db.prepare('INSERT INTO shot_sources VALUES (?,?,?,?)').run(source.object_id,source.revision_id,source.command_id,source.payload);
    db.prepare('DELETE FROM shot_positions WHERE object_id=?').run(shot.objectId);
    assert.throws(()=>createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'missing-position')}),{code:'BACKUP_RELATION_MISMATCH'});
  } finally {db.close();}
});
