import test from 'node:test';
import { assert } from './support.mjs';
import { setup } from './p0b-support.mjs';
import { Core, newId } from '../src/core.mjs';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { readFileSync, writeFileSync, unlinkSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dropStoryRouteSchema } from './schema-fixture.mjs';
const dbFor=(s,t)=>{const db=new DatabaseSync(join(s.root,s.projectId,'metadata.sqlite'));t.after(()=>db.close());return db;};
const payload=(s,objectId,revisionId)=>({branchId:s.branch,objectId,revisionId,expectedSelection:0,baseline:'current',reason:'合成明确确认'});

// Detects confirmations accepted without an actual matching answer, or state changing while a human reads.
test('declined and changed review snapshots issue no approval; caller mutation cannot alter a confirmed intent',async t=>{
  const s=setup(t), objectId=s.object(), r=s.revision(objectId,'审核稿');
  const c=s.command('approveRevision',payload(s,objectId,r.revisionId));
  const denied=new Core(s.root,{members:s.members,confirm:async()=>''});
  await assert.rejects(denied.confirmReview(c,denied.openReviewSession(s.projectId,s.members[0].actorId)),e=>e.code==='REVIEW_DECLINED');
  const changing=new Core(s.root,{members:s.members,confirm:async(_v,challenge)=>{s.revision(objectId,'审阅期间新稿',[r.revisionId]);return challenge;}});
  await assert.rejects(changing.confirmReview(c,changing.openReviewSession(s.projectId,s.members[0].actorId)),e=>e.code==='REVIEW_CHANGED');
  const db=dbFor(s,t); assert.equal(db.prepare('SELECT count(*) n FROM approval_grants').get().n,0);
  const mutating=new Core(s.root,{members:s.members,confirm:async(view,challenge)=>{view.reason='篡改视图';c.payload.reason='篡改请求';return challenge;}});
  const tok=await mutating.confirmReview(c,mutating.openReviewSession(s.projectId,s.members[0].actorId));
  assert.throws(()=>s.core.execute({...c,approvalToken:tok}),e=>e.code==='APPROVAL_SCOPE_MISMATCH');
  assert.equal(s.query('reviewHistory',{branchId:s.branch,objectId}).length,0);
});

// Detects expiry/member validation being skipped at consumption, including persisted approvals after reopen.
test('expired grants, revoked membership fail closed without consuming approval',async t=>{
  const s=setup(t),objectId=s.object(),r=s.revision(objectId,'审核稿'),db=dbFor(s,t);
  for(const [sql,code] of [
    ['UPDATE approval_grants SET expires_at=0','APPROVAL_EXPIRED'],
    ['UPDATE review_members SET active=0','INVALID_MEMBER_SESSION']
  ]) {
    const c=s.command('approveRevision',payload(s,objectId,r.revisionId));
    const session=s.core.openReviewSession(s.projectId,s.members[0].actorId), approvalToken=await s.core.confirmReview(c,session);
    db.exec(sql);
    assert.throws(()=>new Core(s.root).execute({...c,approvalToken}),e=>e.code===code);
  }
  assert.equal(db.prepare('SELECT count(*) n FROM approval_grants WHERE used_command IS NOT NULL').get().n,0);
  const foreign=new Core(s.root,{members:[{...s.members[0],uid:process.getuid()+1}],confirm:async(_v,c)=>c});
  assert.throws(()=>foreign.openReviewSession(s.projectId,s.members[0].actorId),e=>e.code==='NOT_PROJECT_MEMBER');
});

// Detects split transactions between consumption, decisions, selection, receipts and events.
test('event failure rolls back approval use and all adopted facts; same signed command then succeeds',async t=>{
  const s=setup(t),objectId=s.object(),r=s.revision(objectId,'事务稿');
  const p=payload(s,objectId,r.revisionId);await s.human('approveRevision',p);
  const c=s.command('adoptRevision',p), session=s.core.openReviewSession(s.projectId,s.members[0].actorId);
  const approvalToken=await s.core.confirmReview(c,session), signed={...c,approvalToken}, db=dbFor(s,t);
  db.exec("CREATE TRIGGER fail_adopt_event BEFORE INSERT ON events WHEN NEW.type='adoptRevision' BEGIN SELECT RAISE(ABORT,'synthetic adopt failure'); END;");
  assert.throws(()=>s.core.execute(signed),/synthetic adopt failure/);
  assert.equal(s.query('branchObject',{branchId:s.branch,objectId}).selection,null);
  assert.equal(s.query('selectionHistory',{branchId:s.branch,objectId}).length,0);
  assert.equal(s.query('reviewHistory',{branchId:s.branch,objectId}).length,1);
  assert.equal(db.prepare('SELECT count(*) n FROM receipts WHERE command_id=?').get(c.commandId).n,0);
  assert.equal(db.prepare('SELECT count(*) n FROM approval_grants WHERE used_command=?').get(c.commandId).n,0);
  db.exec('DROP TRIGGER fail_adopt_event');
  assert.equal(s.core.execute(signed).selection,r.revisionId);
  const dump=JSON.stringify(db.prepare('SELECT * FROM receipts').all())+JSON.stringify(s.query('events',{limit:200}));
  assert.equal(dump.includes(approvalToken),false); assert.equal(dump.includes(session),false);
});

// Detects in-place content/history mutation, hash-blind reads/adoption or accepting missing content.
test('immutable content and decision history survive reopen; corrupt or missing blobs cannot be adopted',async t=>{
  const s=setup(t),objectId=s.object(),r=s.revision(objectId,'不可变正文');
  await s.adopt(objectId,r.revisionId);
  const db=dbFor(s,t), file=join(s.root,s.projectId,'blobs',r.contentHash), bytes=readFileSync(file);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),r.contentHash);
  assert.throws(()=>db.prepare('UPDATE revisions SET content_hash=? WHERE id=?').run('x',r.revisionId),/immutable revision/);
  assert.throws(()=>db.exec('DELETE FROM revisions'),/immutable revision/);
  assert.throws(()=>db.exec('UPDATE decisions SET reason=\'伪造\''),/immutable decision/);
  assert.throws(()=>db.exec('DELETE FROM selection_history'),/immutable history/);
  const b=s.revision(objectId,'不可变正文',[r.revisionId]);
  assert.equal(b.contentHash,r.contentHash);
  assert.equal(readdirSync(join(s.root,s.projectId,'blobs')).length,1);
  assert.equal(new Core(s.root).query({projectId:s.projectId,type:'revision',revisionId:r.revisionId}).content.text,'不可变正文');
  writeFileSync(file,JSON.stringify({schema:'text/v1',text:'被篡改但仍合法的正文'}));
  await assert.rejects(s.adopt(objectId,b.revisionId),e=>e.code==='CORRUPT_CONTENT');
  unlinkSync(file);
  assert.throws(()=>s.query('revision',{revisionId:r.revisionId}),e=>e.code==='MISSING_CONTENT');
  writeFileSync(file,bytes);
  assert.equal(s.query('branchObject',{branchId:s.branch,objectId}).selection,r.revisionId);
});

// Detects treating a legacy local database as disposable or updating the schema of a copied foreign project.
test('additive P0a schema upgrade preserves object, receipt and event bytes',async t=>{
  const s=setup(t),objectId=s.object(),db=dbFor(s,t);
  const before=['projects','objects','receipts','events'].map(table=>JSON.stringify(db.prepare(`SELECT * FROM ${table}`).all()));
  // Reconstruct the actual v1 boundary by removing only new empty P0b tables and its branch command.
  db.exec('PRAGMA foreign_keys=OFF');
  db.exec("DELETE FROM events WHERE type='createBranch'; DELETE FROM receipts WHERE command_id NOT IN (SELECT command_id FROM events)");
  db.exec(dropStoryRouteSchema);
  for(const table of ['creation_issue_actions','creation_issues','creation_plan_executions','creation_transfers','creation_plan_bindings','creation_plan_versions','creation_requests','revision_names','discussion_turns','discussion_threads','reused_media_receipts','reused_media_targets','edit_documents','local_audio_receipts','local_audio_targets','audio_receipts','audio_targets','audio_batches','video_receipts','video_targets','video_batches','local_image_receipts','local_image_targets','media_receipts','image_targets','image_batches','av_documents','shot_sources','shot_positions','execution_deliveries','execution_dispatch_events','execution_dispatches','production_authorizations','control_conflicts','control_records','execution_events','execution_artifacts','execution_attempts','execution_work_items','execution_runs','agent_candidates','context_snapshots','edit_conflicts','working_drafts','creative_directions','document_purposes','episode_positions','import_mappings','import_entities','import_receipts','source_artifacts','import_namespaces','selection_history','decisions','approval_grants','review_sessions','review_members','branch_objects','revisions','branches']) db.exec(`DROP TABLE ${table}`);
  db.exec('PRAGMA user_version=1');
  const legacy=['projects','objects','receipts','events'].map(table=>JSON.stringify(db.prepare(`SELECT * FROM ${table}`).all()));
  const result=new Core(s.root).query({projectId:s.projectId,type:'object',objectId});
  assert.equal(result.objectId,objectId);
  assert.equal(db.prepare('PRAGMA user_version').get().user_version,24);
  assert.deepEqual(['projects','objects','receipts','events'].map(table=>JSON.stringify(db.prepare(`SELECT * FROM ${table}`).all())),legacy);
  assert.ok(before[1].includes(objectId));
});

// Detects reading every unrelated blob merely to compute dependency edges.
test('missing unrelated candidate does not block adopting an independent object',async t=>{
  const s=setup(t),objectId=s.object(),unrelated=s.object();
  const first=s.revision(objectId,'独立第一稿');await s.adopt(objectId,first.revisionId);
  const other=s.revision(unrelated,'无关候选');unlinkSync(join(s.root,s.projectId,'blobs',other.contentHash));
  const next=s.revision(objectId,'独立第二稿',[first.revisionId]);
  assert.equal((await s.adopt(objectId,next.revisionId)).selection,next.revisionId);
});
