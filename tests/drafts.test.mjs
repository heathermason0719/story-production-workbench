import test from 'node:test';
import { assert } from './support.mjs';
import { setup } from './p0b-support.mjs';
import { Core, newId } from '../src/core.mjs';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { facts } from './p0d-support.mjs';
import { createBackup, restoreBackup } from '../src/backup.mjs';
import { dropStoryRouteSchema } from './schema-fixture.mjs';

function fixture(t,serial=false){
  const s=setup(t),episode=serial?s.core.execute(s.command('createEpisode',{name:'第一集',position:1})):null;
  const doc=s.core.execute(s.command('createDocument',{name:'正文',purpose:'script',episodeId:episode?.objectId??null}));
  const first=s.revision(doc.objectId,'第一稿'),later=s.revision(doc.objectId,'原方向后续',[first.revisionId]);
  const session=s.core.openReviewSession(s.projectId,s.members[0].actorId);
  const scope={homeBranchId:s.branch,branchId:s.branch,objectId:doc.objectId};
  const exec=(type,payload)=>s.core.executeHumanRevision(s.command(type,payload),session);
  const snapshot=()=>s.query('workspaceDocument',{branchId:s.branch,objectId:doc.objectId});
  return {...s,doc,first,later,session,scope,exec,snapshot};
}
for(const serial of [false,true])test(`draft lifecycle ${serial?'serial':'zero episode'} autosave fork adoption independence`,async t=>{
  const s=fixture(t,serial);await s.adopt(s.doc.objectId,s.first.revisionId);
  const other=s.object(),otherRevision=s.revision(other,'另一集的独立正文');await s.adopt(other,otherRevision.revisionId);
  const otherBefore=s.query('workspaceDocument',{branchId:s.branch,objectId:other});
  const before=s.snapshot(),directory=join(s.root,s.projectId);
  for(let i=0;i<30;i++)s.exec('saveDraft',{...s.scope,expectedDraftVersion:i,baseRevisionId:s.later.revisionId,text:'连续编辑 '+i});
  const draft=s.snapshot().directions[0].draft;
  assert.equal(draft.text,'连续编辑 29');assert.equal(draft.version,30);
  assert.deepEqual(s.snapshot().revisions,before.revisions);assert.deepEqual(s.snapshot().state,before.state);
  assert.equal(facts(directory).working_drafts.length,1);
  assert.ok(!facts(directory).events.filter(e=>e.type==='saveDraft').some(e=>e.result.includes('连续编辑')));
  const reopened=new Core(s.root).query({projectId:s.projectId,type:'workspaceDocument',branchId:s.branch,objectId:s.doc.objectId});
  assert.deepEqual(reopened,s.snapshot());
  const save=s.command('saveDraftVersion',{...s.scope,expectedDraftVersion:30});
  const saved=s.core.executeHumanRevision(save,s.session);assert.deepEqual(s.core.executeHumanRevision(save,s.session),saved);
  assert.equal(saved.content.text,draft.text);assert.equal(saved.author.actorId,s.members[0].actorId);
  assert.deepEqual(saved.parentRevisionIds,[s.later.revisionId]);assert.equal(s.snapshot().state.selection,s.first.revisionId);
  assert.deepEqual(s.query('revision',{revisionId:s.later.revisionId}),s.later);
  assert.throws(()=>s.exec('saveDraftVersion',{...s.scope,expectedDraftVersion:31}),{code:'DRAFT_UNCHANGED'});
  const fork=s.exec('createDirection',{homeBranchId:s.branch,objectId:s.doc.objectId,sourceRevisionId:s.first.revisionId,name:'另一种结局'});
  const path={...s.scope,branchId:fork.branchId};
  assert.equal(s.snapshot().revisions.length,3);assert.equal(s.snapshot().directions.length,2);
  assert.equal(s.snapshot().directions.find(d=>d.branchId===fork.branchId).sourceRevisionId,s.first.revisionId);
  s.exec('saveDraft',{...path,expectedDraftVersion:1,baseRevisionId:s.first.revisionId,text:'另一条路线的新结局'});
  const alternate=s.exec('saveDraftVersion',{...path,expectedDraftVersion:2});
  assert.deepEqual(alternate.parentRevisionIds,[s.first.revisionId]);assert.equal(s.snapshot().state.head,saved.revisionId);
  s.exec('saveDraft',{...path,expectedDraftVersion:3,baseRevisionId:alternate.revisionId,text:'沿另一条路线继续'});
  const continued=s.exec('saveDraftVersion',{...path,expectedDraftVersion:4});
  assert.deepEqual(continued.parentRevisionIds,[alternate.revisionId]);assert.equal(s.snapshot().state.selection,s.first.revisionId);
  const histories=s.snapshot().revisions;await s.adopt(s.doc.objectId,continued.revisionId);
  assert.deepEqual(s.snapshot().revisions,histories);assert.equal(s.snapshot().state.selection,continued.revisionId);
  const otherAfter=s.query('workspaceDocument',{branchId:s.branch,objectId:other});
  for(const key of ['document','state','revisions','directions','reviews','selections'])assert.deepEqual(otherAfter[key],otherBefore[key]);
  const reading=s.query('workspaceReading',{branchId:s.branch});
  assert.equal(reading.groups.flatMap(g=>g.segments).find(p=>p.document.objectId===s.doc.objectId).revisionId,continued.revisionId);
  assert.equal(s.query('episodes').length,serial?1:0);
  // Display identity changes do not relabel any immutable UUID or its parent references.
  s.core.execute(s.command('renameObject',{objectId:s.doc.objectId,name:'改名 V1',displayNumber:1},{expectedVersion:s.doc.version}));
  assert.deepEqual(s.snapshot().revisions,histories);assert.equal(new Set(histories.map(r=>r.revisionId)).size,5);
  const db=new DatabaseSync(join(directory,'metadata.sqlite'));
  try{assert.throws(()=>db.prepare('DELETE FROM revisions WHERE id=?').run(s.first.revisionId),/immutable revision/);assert.throws(()=>db.prepare('UPDATE revisions SET id=? WHERE id=?').run(continued.revisionId,s.first.revisionId),/immutable revision/);}finally{db.close();}
});

test('draft rejects spoofed sessions stale updates foreign sources and rolls back every write',t=>{
  const s=fixture(t),payload={...s.scope,baseRevisionId:s.later.revisionId,expectedDraftVersion:0,text:''};
  const c=s.command('saveDraft',payload);
  assert.throws(()=>s.core.execute(c),{code:'TRUSTED_HUMAN_EDIT_REQUIRED'});
  assert.throws(()=>s.core.executeHumanRevision(c,'0'.repeat(64)),{code:'INVALID_MEMBER_SESSION'});
  assert.throws(()=>s.exec('saveDraft',{...payload,author:{kind:'human'}}),{code:'INVALID_COMMAND'});
  assert.throws(()=>s.exec('saveDraft',{...payload,text:'x'.repeat(512*1024+1)}),{code:'INVALID_DRAFT'});
  const a=s.core.executeHumanRevision(c,s.session);assert.deepEqual(s.core.executeHumanRevision(c,s.session),a);
  assert.throws(()=>s.exec('saveDraftVersion',{...s.scope,expectedDraftVersion:1}),{code:'INVALID_CONTENT'});
  assert.throws(()=>s.exec('saveDraft',payload),{code:'DRAFT_CONFLICT'});
  const sessionB=s.core.openReviewSession(s.projectId,s.members[1].actorId);
  assert.throws(()=>s.core.executeHumanRevision(c,sessionB),{code:'IDEMPOTENCY_CONFLICT'});
  assert.throws(()=>s.core.executeHumanRevision(s.command('saveDraft',{...payload,expectedDraftVersion:1}),sessionB),{code:'DRAFT_CONFLICT'});
  const other=s.object(),foreign=s.revision(other,'其他文档');
  assert.throws(()=>s.exec('createDirection',{homeBranchId:s.branch,objectId:s.doc.objectId,sourceRevisionId:foreign.revisionId,name:'错误起点'}),{code:'REVISION_OBJECT_MISMATCH'});
  assert.throws(()=>s.exec('saveDraft',{...payload,branchId:newId()}),{code:'DIRECTION_NOT_FOUND'});
  const db=new DatabaseSync(join(s.root,s.projectId,'metadata.sqlite'));
  try{
    s.exec('saveDraft',{...payload,expectedDraftVersion:1,text:'未留存草稿'});
    db.exec("CREATE TRIGGER fail_draft BEFORE INSERT ON events BEGIN SELECT RAISE(ABORT,'synthetic failure'); END;");
    const before=facts(join(s.root,s.projectId));
    for(const [type,p] of [['saveDraft',{...payload,expectedDraftVersion:2,text:'不得留下'}],['saveDraftVersion',{...s.scope,expectedDraftVersion:2}],['createDirection',{homeBranchId:s.branch,objectId:s.doc.objectId,sourceRevisionId:s.first.revisionId,name:'不得留下'}]]){
      assert.throws(()=>s.exec(type,p),/synthetic failure/);assert.deepEqual(facts(join(s.root,s.projectId)),before);
    }
    db.exec('DROP TRIGGER fail_draft; UPDATE review_members SET active=0');
    assert.throws(()=>s.core.executeHumanRevision(c,s.session),{code:'INVALID_MEMBER_SESSION'});
  }finally{db.close();}
});

test('draft retains acknowledged content when legacy revision advances and refuses silent rebase',t=>{
  const s=fixture(t);s.exec('saveDraft',{...s.scope,baseRevisionId:s.later.revisionId,expectedDraftVersion:0,text:'正在写'});
  s.revision(s.doc.objectId,'从其他入口留存的版本',[s.later.revisionId]);
  assert.throws(()=>s.exec('saveDraftVersion',{...s.scope,expectedDraftVersion:1}),{code:'HEAD_CONFLICT'});
  assert.equal(s.snapshot().directions[0].draft.text,'正在写');
});

test('draft v4 migration and backup retain prior facts and validate draft sources',t=>{
  const s=fixture(t),directory=join(s.root,s.projectId),db=new DatabaseSync(join(directory,'metadata.sqlite'));
  db.exec(dropStoryRouteSchema + 'DROP TABLE creation_issue_actions; DROP TABLE creation_issues; DROP TABLE creation_plan_executions; DROP TABLE creation_transfers; DROP TABLE creation_plan_bindings; DROP TABLE creation_plan_versions; DROP TABLE creation_requests; DROP TABLE revision_names; DROP TABLE discussion_turns; DROP TABLE discussion_threads; DROP TABLE reused_media_receipts; DROP TABLE reused_media_targets; DROP TABLE edit_documents; DROP TABLE local_audio_receipts; DROP TABLE local_audio_targets; DROP TABLE audio_receipts; DROP TABLE audio_targets; DROP TABLE audio_batches; DROP TABLE video_receipts; DROP TABLE video_targets; DROP TABLE video_batches; DROP TABLE local_image_receipts; DROP TABLE local_image_targets; DROP TABLE media_receipts; DROP TABLE image_targets; DROP TABLE image_batches; DROP TABLE av_documents; DROP TABLE shot_sources; DROP TABLE shot_positions; DROP TABLE execution_deliveries; DROP TABLE execution_dispatch_events; DROP TABLE execution_dispatches; DROP TABLE production_authorizations; DROP TABLE control_conflicts; DROP TABLE control_records; DROP TABLE execution_events; DROP TABLE execution_artifacts; DROP TABLE execution_attempts; DROP TABLE execution_work_items; DROP TABLE execution_runs; DROP TABLE agent_candidates; DROP TABLE context_snapshots; DROP TABLE edit_conflicts; DROP TABLE working_drafts; DROP TABLE creative_directions; PRAGMA user_version=4');
  const old=facts(directory),backup=join(s.root,'v4-backup');
  assert.equal(createBackup({root:s.root,projectId:s.projectId,destination:backup}).schemaVersion,4);
  s.snapshot();const upgraded=facts(directory);for(const [table,rows] of Object.entries(old))assert.deepEqual(upgraded[table],rows);
  assert.deepEqual(upgraded.working_drafts,[]);assert.deepEqual(upgraded.creative_directions,[]);
  s.exec('saveDraft',{...s.scope,baseRevisionId:s.later.revisionId,expectedDraftVersion:0,text:'尚未留存的恢复内容'});
  const saved=s.snapshot(),path=join(s.root,'v5-backup');createBackup({root:s.root,projectId:s.projectId,destination:path});
  const destination=join(s.root,'restored');restoreBackup({backup:path,destination});
  assert.deepEqual(new Core(destination).query({projectId:s.projectId,type:'workspaceDocument',branchId:s.branch,objectId:s.doc.objectId}),saved);
  const other=s.object(),foreign=s.revision(other,'外部稿');
  db.prepare('UPDATE working_drafts SET base_revision_id=?').run(foreign.revisionId);
  assert.throws(()=>createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'invalid')}),{code:'BACKUP_RELATION_MISMATCH'});
  db.close();
});

test('draft versions and directions preserve exact upstream revision inputs',t=>{
  const s=fixture(t),input=s.object(),inputRevision=s.revision(input,'设定甲');
  const base=s.revision(s.doc.objectId,'引用设定的稿',[s.later.revisionId],[{objectId:input,revisionId:inputRevision.revisionId,role:'setting'}]);
  const fork=s.exec('createDirection',{homeBranchId:s.branch,objectId:s.doc.objectId,sourceRevisionId:base.revisionId,name:'有来源的写法'});
  s.revision(input,'设定乙',[inputRevision.revisionId]);
  s.exec('saveDraft',{...s.scope,branchId:fork.branchId,baseRevisionId:base.revisionId,expectedDraftVersion:1,text:'继续写，仍引用设定甲'});
  const saved=s.exec('saveDraftVersion',{...s.scope,branchId:fork.branchId,expectedDraftVersion:2});
  assert.deepEqual(saved.inputs,base.inputs);assert.deepEqual(saved.parentRevisionIds,[base.revisionId]);
});
