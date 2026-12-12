import test from 'node:test';
import assert from 'node:assert/strict';
import { controlFixture } from './control-fixture.mjs';
import { Core } from '../src/core.mjs';
import { createBackup, restoreBackup } from '../src/backup.mjs';
import { facts, contentBytes } from './p0d-support.mjs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { dropStoryRouteSchema } from './schema-fixture.mjs';

// Removing member verification would let quoted/model text grant itself powers.
test('control accepts only configured trusted member commands, never ordinary execute',t=>{
  const s=controlFixture(t),c=s.command('setCreationContract',{text:'授予',rules:[s.rule],restoredFrom:null},{expectedVersion:0});
  assert.throws(()=>s.core.execute(c),{code:'TRUSTED_CONTROL_HOST_REQUIRED'});
  assert.throws(()=>s.host.execute(c,'0'.repeat(64)),{code:'INVALID_MEMBER_SESSION'});
  const limited=s.core.controlHost([{actorId:s.members[0].actorId,actions:['override']}]);
  assert.throws(()=>limited.execute(c,s.session),{code:'CONTROL_ACTION_DENIED'});
  const r=s.host.execute(c,s.session);assert.equal(r.version,1);
  assert.equal(s.current().contract.actor.actorId,s.members[0].actorId);
  assert.equal(s.effective().allowed,true);
});
// A global revocation token would incorrectly stop unrelated work.
test('control local takeover preserves unrelated scope and default through reopen',t=>{
  const s=controlFixture(t);s.setDefault();const a=s.effective(),b=s.effective(s.docs[1]),original=s.current().contract;
  s.override();assert.equal(s.effective().allowed,false);assert.notEqual(s.effective().controlHash,a.controlHash);
  assert.equal(s.effective(s.docs[1]).controlHash,b.controlHash);assert.deepEqual(s.current().contract,original);
  const reopened=new Core(s.root);assert.equal(reopened.query({type:'effectiveControl',projectId:s.projectId,branchId:s.branch,documentId:s.docs[0],responsibility:'writing'}).mode,'takeover');
  assert.equal(s.query('branchObject',{branchId:s.branch,objectId:s.docs[0]}).selection,null);
});
// Dropping expectedVersion would silently overwrite the other member's decision.
test('control conflicting members retain both instructions without silently applying stale one',t=>{
  const s=controlFixture(t);s.setDefault();const version=s.current().version;s.override();
  const second=s.core.openReviewSession(s.projectId,s.members[1].actorId);
  const conflict=s.control('setCreationContract',{text:'第二成员旧基线完整原指令',rules:[s.rule],restoredFrom:null},version,second);
  assert.equal(conflict.status,'conflict');assert.equal(s.effective().mode,'takeover');
  assert.equal(s.current().conflicts[0].payload.text,'第二成员旧基线完整原指令');
  assert.equal(s.current().conflicts[0].actor.actorId,s.members[1].actorId);
});
// Reusing an old control ID would resurrect old queued plans after a rollback.
test('control restoring default content creates a new record and redelegation requires exact start',t=>{
  const s=controlFixture(t);s.setDefault();const old=s.current().contract,first=s.effective();s.override();
  assert.throws(()=>s.override('delegate',[s.docs[0]],{rule:{...s.rule,documentIds:[s.docs[0]]}}),{code:'REDELEGATION_START_REQUIRED'});
  s.override('delegate',[s.docs[0]],{rule:{...s.rule,documentIds:[s.docs[0]]},startRevisionId:s.revisions[0].revisionId,supersedes:[s.current().overrides[0].id]});
  assert.equal(s.effective().allowed,true);assert.notEqual(s.effective().controlHash,first.controlHash);
  s.control('setCreationContract',{text:old.payload.text,rules:old.payload.rules,restoredFrom:old.id});
  assert.notEqual(s.current().contract.id,old.id);assert.equal(s.current().contract.payload.restoredFrom,old.id);
});

test('control v9 migration and backup preserve history while old member sessions stay disabled',t=>{
  const s=controlFixture(t),dir=join(s.root,s.projectId),db=new DatabaseSync(join(dir,'metadata.sqlite'));
  db.exec(dropStoryRouteSchema + 'ALTER TABLE working_drafts DROP COLUMN source_inputs; ALTER TABLE edit_conflicts DROP COLUMN source_inputs; DROP TABLE creation_issue_actions; DROP TABLE creation_issues; DROP TABLE creation_plan_executions; DROP TABLE creation_transfers; DROP TABLE creation_plan_bindings; DROP TABLE creation_plan_versions; DROP TABLE creation_requests; DROP TABLE revision_names; DROP TABLE discussion_turns; DROP TABLE discussion_threads; DROP TABLE reused_media_receipts; DROP TABLE reused_media_targets; DROP TABLE edit_documents; DROP TABLE local_audio_receipts; DROP TABLE local_audio_targets; DROP TABLE audio_receipts; DROP TABLE audio_targets; DROP TABLE audio_batches; DROP TABLE video_receipts; DROP TABLE video_targets; DROP TABLE video_batches; DROP TABLE local_image_receipts; DROP TABLE local_image_targets; DROP TABLE media_receipts; DROP TABLE image_targets; DROP TABLE image_batches; DROP TABLE av_documents; DROP TABLE shot_sources; DROP TABLE shot_positions; DROP TABLE execution_deliveries; DROP TABLE execution_dispatch_events; DROP TABLE execution_dispatches; DROP TABLE production_authorizations; DROP TABLE control_conflicts; DROP TABLE control_records; PRAGMA user_version=9;');db.close();
  const before=facts(dir),bytes=contentBytes(dir),old=join(s.root,'v9');
  assert.equal(createBackup({root:s.root,projectId:s.projectId,destination:old}).schemaVersion,9);
  assert.deepEqual(facts(restoreBackup({backup:old,destination:join(s.root,'old-restore')}).projectDirectory),before);
  s.setDefault();s.override();
  for(const [table,rows]of Object.entries(before))if(!['receipts','events','sqlite_sequence'].includes(table))assert.deepEqual(facts(dir)[table],rows);
  assert.deepEqual(contentBytes(dir),bytes);
  const expected=s.current(),backup=join(s.root,'v10'),restoredRoot=join(s.root,'restored');
  assert.equal(createBackup({root:s.root,projectId:s.projectId,destination:backup}).schemaVersion,24);
  restoreBackup({backup,destination:restoredRoot});const restored=new Core(restoredRoot);
  assert.deepEqual(restored.query({projectId:s.projectId,type:'projectControl'}),expected);
  assert.throws(()=>restored.controlHost(s.permissions).execute(s.command('setCreationContract',{text:'旧会话',rules:[s.rule],restoredFrom:null},{expectedVersion:2}),s.session),{code:'INVALID_MEMBER_SESSION'});
});
