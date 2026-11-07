import test from 'node:test';
import { assert } from './support.mjs';
import { mkdtempSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Core,newId } from '../src/core.mjs';
import { startWorkspace } from '../src/workspace.mjs';
import { createBackup,restoreBackup } from '../src/backup.mjs';
import { draftSchema } from '../src/drafts.mjs';
import { collaborationFixture,client } from './collaboration-fixture.mjs';
import { facts } from './p0d-support.mjs';
import { dropStoryRouteSchema } from './schema-fixture.mjs';

async function fixture(t,count=3) {
  const directory=mkdtempSync(join(tmpdir(),'p1e-test-'));t.after(()=>rmSync(directory,{recursive:true,force:true}));
  const f=await collaborationFixture(directory,count);return {...f,directory};
}
const command=(p,type,payload)=>({projectId:p.projectId,commandId:newId(),type,expectedVersion:null,payload});
const scope=p=>({projectId:p.projectId,objectId:p.objectId});
const draft=(p,text,version=0)=>({...scope(p),commandId:newId(),branchId:p.branchId,expectedDraftVersion:version,baseRevisionId:p.candidate.revisionId,text});

for(const serial of [false,true])test(`collaboration shared authority conflict recovery ${serial?'serial':'zero Episode'}`,async t=>{
  const f=await fixture(t),p=f.projects.find(p=>p.serial===serial);
  let host=await startWorkspace(f);t.after(()=>host.close());
  const clients=await Promise.all(host.sessions.slice(0,2).map(s=>client(s.url)));
  const snapshots=await Promise.all(clients.map(c=>c.call('document',scope(p))));assert.deepEqual(snapshots[0],snapshots[1]);
  const saves=await Promise.all(clients.map((c,i)=>c.call('draft',draft(p,`独立正文 ${i}`))));
  saves.forEach((r,i)=>{assert.equal(r.ok,true);assert.equal(r.result.author.actorId,f.members[i].actorId);});
  const attempts=clients.map(()=>({...scope(p),commandId:newId(),branchId:p.branchId,expectedDraftVersion:1}));
  const results=await Promise.all(clients.map((c,i)=>c.call('save-version',attempts[i])));
  assert.equal(results.filter(r=>r.ok).length,1);const winner=results.findIndex(r=>r.ok),loser=1-winner;
  const saved=results[winner].result,conflict=results[loser].error;
  assert.equal(conflict.code,'HEAD_CONFLICT');assert.ok(conflict.recoveryId);
  assert.deepEqual(saved.parentRevisionIds,[p.candidate.revisionId]);assert.equal(saved.author.actorId,f.members[winner].actorId);
  const failed=await clients[loser].call('save-version',attempts[loser]);assert.deepEqual(failed,results[loser]);
  for(let i=0;i<clients.length;i++){
    const s=(await clients[i].call('document',scope(p))).result;
    assert.equal(s.state.head,saved.revisionId);assert.equal(s.state.selection,p.first.revisionId);
    assert.ok(s.directions[0].draft);assert.equal(s.directions[0].draft.author.actorId,f.members[i].actorId);
    assert.equal(s.directions[0].draft.text,`独立正文 ${i}`);assert.equal(s.directions[0].drafts.length,1);
    assert.equal(s.conflicts.length,i===loser?1:0);
    const {versionName,nameVersion,versionNumber,...candidate}=s.revisions.find(r=>r.revisionId===p.candidate.revisionId);
    assert.deepEqual(candidate,p.candidate);assert.equal(versionName,'版本 2');assert.equal(nameVersion,0);assert.equal(versionNumber,2);
  }
  // The third member enters after the competing writes and has its own identity.
  const third=await client(host.sessions[2].url);clients.push(third);
  const current=(await third.call('document',scope(p))).result;assert.equal(current.state.head,saved.revisionId);assert.equal(current.directions[0].draft,null);
  const fork=(await third.call('direction',{...scope(p),commandId:newId(),sourceRevisionId:p.first.revisionId,name:'第三位的历史探索'})).result;
  assert.equal(fork.author.actorId,f.members[2].actorId);
  const edit={...draft(p,'第三成员的新写法',1),branchId:fork.branchId,baseRevisionId:p.first.revisionId};
  assert.equal((await third.call('draft',edit)).ok,true);
  const alternate=(await third.call('save-version',{...scope(p),commandId:newId(),branchId:fork.branchId,expectedDraftVersion:2})).result;
  assert.deepEqual(alternate.parentRevisionIds,[p.first.revisionId]);assert.equal(alternate.author.actorId,f.members[2].actorId);
  assert.equal((await clients[loser].call('document',scope(p))).result.directions[0].draft.text,`独立正文 ${loser}`);
  for(const [index,action] of [[2,'approveRevision'],[winner,'adoptRevision']]){
    const before=(await clients[index].call('document',scope(p))).result;
    const pending=(await clients[index].call('review',{...scope(p),revisionId:alternate.revisionId,expectedSelection:before.state.selectionVersion,reason:'合成多人决定',action})).result;
    assert.equal(pending.view.member.actorId,f.members[index].actorId);
    assert.equal((await clients[(index+1)%3].call('confirm',{reviewId:pending.reviewId,answer:pending.challenge})).error?.code,'REVIEW_NOT_PENDING');
    assert.equal((await clients[index].call('confirm',{reviewId:pending.reviewId,answer:pending.challenge})).ok,true);
  }
  const before=await Promise.all(clients.map(async c=>(await c.call('document',scope(p))).result));
  assert.equal(before[0].state.selection,alternate.revisionId);
  assert.deepEqual(before[0].reviews.slice(-2).map(d=>[d.actorId,d.action,d.revisionId]),[[f.members[2].actorId,'approveRevision',alternate.revisionId],[f.members[winner].actorId,'adoptRevision',alternate.revisionId]]);
  const reading=await Promise.all(clients.map(c=>c.call('reading',{projectId:p.projectId})));assert.deepEqual(reading[0],reading[1]);assert.deepEqual(reading[1],reading[2]);
  assert.equal(reading[0].result.episodes.length,serial?1:0);
  await host.close();host=await startWorkspace(f);
  for(const [i,s] of host.sessions.entries()){
    const c=await client(s.url);assert.deepEqual((await c.call('document',scope(p))).result,before[i]);
  }
  const directory=join(f.root,p.projectId),backup=join(f.directory,'backup'),destination=join(f.directory,'restored'),all=facts(directory);
  createBackup({root:f.root,projectId:p.projectId,destination:backup});restoreBackup({backup,destination});assert.deepEqual(facts(join(destination,p.projectId)),all);
  const restored=new Core(destination,{members:f.members,confirm:async(_v,c)=>c});
  for(const [i,m] of f.members.entries()){
    const session=restored.openReviewSession(p.projectId,m.actorId);
    assert.deepEqual(restored.queryForMember({projectId:p.projectId,type:'workspaceDocument',branchId:p.branchId,objectId:p.objectId},session),before[i]);
  }
});

test('collaboration capabilities isolate identities actions replay and project membership without member slots',async t=>{
  const f=await fixture(t,7),p=f.projects[0];
  f.policy.projects[0].access[5].actions=[];f.policy.projects[0].access=f.policy.projects[0].access.filter(a=>a.actorId!==f.members[6].actorId);
  const host=await startWorkspace(f);t.after(()=>host.close());assert.equal(host.sessions.length,7);
  const clients=await Promise.all(host.sessions.map(s=>client(s.url)));
  const read=await Promise.all(clients.slice(0,6).map(c=>c.call('projects')));
  assert.equal(new Set(read.map(r=>r.result[0].member.actorId)).size,6);
  assert.equal((await clients[6].call('document',scope(p))).error?.code,'PROJECT_NOT_ALLOWED');
  assert.equal((await clients[5].call('draft',draft(p,'无权限'))).error?.code,'ACTION_NOT_ALLOWED');
  const c=draft(p,'只能归属会话成员');assert.equal((await clients[0].call('draft',c)).ok,true);
  assert.equal((await clients[1].call('draft',c)).error?.code,'IDEMPOTENCY_CONFLICT');
  for(const extra of [{actorId:f.members[1].actorId},{author:{name:'任意作者'}},{name:'冒名'}])assert.equal((await clients[0].call('draft',{...draft(p,'伪造'),...extra})).error?.code,'INVALID_COMMAND');
  assert.equal((await clients[0].call('connect',{key:new URL(host.sessions[1].url).hash.slice(1)})).error?.code,'SESSION_MEMBER_MISMATCH');
  const review={...scope(p),revisionId:p.first.revisionId,expectedSelection:1,action:'adoptRevision',reason:'未经许可'};
  assert.equal((await clients[5].call('review',review)).error?.code,'ACTION_NOT_ALLOWED');
  assert.equal((await clients[0].call('review',{...review,actorId:f.members[1].actorId})).error?.code,'INVALID_COMMAND');
  const db=new DatabaseSync(join(f.root,p.projectId,'metadata.sqlite'));t.after(()=>db.close());
  db.prepare('UPDATE review_members SET active=0 WHERE actor_id=?').run(f.members[0].actorId);
  assert.equal((await clients[0].call('document',scope(p))).error?.code,'INVALID_MEMBER_SESSION');
  assert.equal((await clients[0].call('draft',c)).error?.code,'INVALID_MEMBER_SESSION');
});

test('collaboration stale same-member draft and initial-base writes preserve exact submitted text atomically',async t=>{
  const f=await fixture(t),p=f.projects[0],session=f.core.openReviewSession(p.projectId,f.members[0].actorId);
  const payload={homeBranchId:p.branchId,branchId:p.branchId,objectId:p.objectId,baseRevisionId:p.candidate.revisionId,expectedDraftVersion:0,text:'先持久化'};
  const exec=(type,body)=>f.core.executeHumanRevision(command(p,type,body),session);
  exec('saveDraft',payload);
  const stale=command(p,'saveDraft',{...payload,text:'另一窗口尚未整合的全文\n保持字节'});
  let recovery;assert.throws(()=>f.core.executeHumanRevision(stale,session),e=>{recovery=e.details.recoveryId;return e.code==='DRAFT_CONFLICT'&&!!recovery;});
  const query=()=>f.core.queryForMember({projectId:p.projectId,type:'workspaceDocument',branchId:p.branchId,objectId:p.objectId},session);
  assert.equal(query().directions[0].draft.text,'先持久化');assert.equal(query().conflicts[0].text,stale.payload.text);
  const stable=facts(join(f.root,p.projectId));assert.throws(()=>f.core.executeHumanRevision(stale,session),e=>e.details.recoveryId===recovery);assert.deepEqual(facts(join(f.root,p.projectId)),stable);
  const db=new DatabaseSync(join(f.root,p.projectId,'metadata.sqlite'));t.after(()=>db.close());
  assert.throws(()=>db.exec('DELETE FROM edit_conflicts'),/immutable edit conflict/);assert.throws(()=>db.exec("UPDATE edit_conflicts SET text='rewrite'"),/immutable edit conflict/);
  db.exec("CREATE TRIGGER fail_conflict BEFORE INSERT ON events BEGIN SELECT RAISE(ABORT,'synthetic conflict failure'); END;");
  assert.throws(()=>exec('saveDraft',{...payload,text:'不得留下半个冲突'}),/synthetic conflict failure/);assert.deepEqual(facts(join(f.root,p.projectId)),stable);db.exec('DROP TRIGGER fail_conflict');
  const doc=f.core.execute(command(p,'createDocument',{name:'空白起点',purpose:'script',episodeId:null}));
  const make=text=>({objectId:doc.objectId,branchId:p.branchId,expectedHead:null,parentRevisionIds:[],content:{schema:'text/v1',text},inputs:[]});
  const first=exec('createRevision',make('首个正式留存节点'));
  assert.throws(()=>exec('createRevision',make('同起点另一份正文')),{code:'HEAD_CONFLICT'});
  const data=f.core.query({projectId:p.projectId,type:'workspaceDocument',branchId:p.branchId,objectId:doc.objectId});
  assert.equal(data.state.head,first.revisionId);assert.equal(data.conflicts[0].baseRevisionId,null);assert.equal(data.conflicts[0].text,'同起点另一份正文');assert.equal(data.state.selection,null);
  const otherSession=f.core.openReviewSession(p.projectId,f.members[1].actorId);
  const late=command(p,'saveDraft',{...payload,objectId:doc.objectId,baseRevisionId:null,text:'首次自动保存时共同版本已推进'});
  assert.throws(()=>f.core.executeHumanRevision(late,otherSession),{code:'DRAFT_BASE_CONFLICT'});
  const lateQuery=f.core.queryForMember({projectId:p.projectId,type:'workspaceDocument',branchId:p.branchId,objectId:doc.objectId},otherSession);
  assert.equal(lateQuery.directions[0].draft,null);assert.equal(lateQuery.conflicts[0].text,late.payload.text);assert.equal(lateQuery.conflicts[0].baseRevisionId,null);
});

test('collaboration populated v5 migration preserves drafts and old backups before member isolation',async t=>{
  const f=await fixture(t),p=f.projects[0],session=f.core.openReviewSession(p.projectId,f.member.actorId);
  const directory=join(f.root,p.projectId),db=new DatabaseSync(join(directory,'metadata.sqlite'));t.after(()=>db.close());
  db.exec(dropStoryRouteSchema + 'DROP TABLE creation_issue_actions; DROP TABLE creation_issues; DROP TABLE creation_plan_executions; DROP TABLE creation_transfers; DROP TABLE creation_plan_bindings; DROP TABLE creation_plan_versions; DROP TABLE creation_requests; DROP TABLE revision_names; DROP TABLE discussion_turns; DROP TABLE discussion_threads; DROP TABLE reused_media_receipts; DROP TABLE reused_media_targets; DROP TABLE edit_documents; DROP TABLE local_audio_receipts; DROP TABLE local_audio_targets; DROP TABLE audio_receipts; DROP TABLE audio_targets; DROP TABLE audio_batches; DROP TABLE video_receipts; DROP TABLE video_targets; DROP TABLE video_batches; DROP TABLE local_image_receipts; DROP TABLE local_image_targets; DROP TABLE media_receipts; DROP TABLE image_targets; DROP TABLE image_batches; DROP TABLE av_documents; DROP TABLE shot_sources; DROP TABLE shot_positions; DROP TABLE execution_deliveries; DROP TABLE execution_dispatch_events; DROP TABLE execution_dispatches; DROP TABLE production_authorizations; DROP TABLE control_conflicts; DROP TABLE control_records; DROP TABLE execution_events; DROP TABLE execution_artifacts; DROP TABLE execution_attempts; DROP TABLE execution_work_items; DROP TABLE execution_runs; DROP TABLE agent_candidates; DROP TABLE context_snapshots; DROP TABLE edit_conflicts; DROP TABLE working_drafts; DROP TABLE creative_directions;');db.exec(draftSchema);
  const author=JSON.stringify({kind:'human',actorId:f.member.actorId,name:f.member.name,osUid:f.member.uid});
  db.prepare('INSERT INTO working_drafts VALUES (?,?,?,?,?,?)').run(p.branchId,p.objectId,p.candidate.revisionId,'v5已确认的连续创作',37,author);
  const old=facts(directory),backup=join(f.directory,'legacy-backup');assert.equal(createBackup({root:f.root,projectId:p.projectId,destination:backup}).schemaVersion,5);
  const q={projectId:p.projectId,type:'workspaceDocument',branchId:p.branchId,objectId:p.objectId};
  const upgraded=f.core.queryForMember(q,session);assert.ok(upgraded.directions[0].draft);assert.equal(upgraded.directions[0].draft.version,37);assert.equal(upgraded.directions[0].draft.text,'v5已确认的连续创作');
  const after=facts(directory);for(const [table,rows] of Object.entries(old))assert.deepEqual(after[table].map(r=>{const v={...r};if(table==='working_drafts')delete v.actor_id;return v;}),rows);
  const dest=join(f.directory,'restored-legacy');restoreBackup({backup,destination:dest});assert.equal(new Core(dest).query(q).directions[0].draft.text,'v5已确认的连续创作');
  const second=f.core.openReviewSession(p.projectId,f.members[1].actorId);assert.equal(f.core.queryForMember(q,second).directions[0].draft,null);
  db.prepare('UPDATE working_drafts SET actor_id=?').run(f.members[1].actorId);
  assert.throws(()=>createBackup({root:f.root,projectId:p.projectId,destination:join(f.directory,'invalid-backup')}),{code:'BACKUP_RELATION_MISMATCH'});
});

test('collaboration organization records session operator and rejects stale shared metadata',async t=>{
  const f=await fixture(t),p=f.projects[0],host=await startWorkspace(f);t.after(()=>host.close());
  const clients=await Promise.all(host.sessions.map(s=>client(s.url)));
  const payload={...scope(p),commandId:newId(),expectedVersion:1,purpose:'outline',episodeId:null};
  const result=await clients[2].call('organize-document',payload);assert.equal(result.ok,true);assert.equal(result.result.operator.actorId,f.members[2].actorId);
  assert.deepEqual(await clients[2].call('organize-document',payload),result);
  assert.equal((await clients[0].call('organize-document',{...payload,commandId:newId(),purpose:'setting'})).error?.code,'VERSION_CONFLICT');
  assert.equal((await clients[0].call('organize-document',payload)).error?.code,'IDEMPOTENCY_CONFLICT');
  const event=f.core.query({projectId:p.projectId,type:'events'}).find(e=>e.commandId===payload.commandId);assert.equal(event.result.operator.actorId,f.members[2].actorId);
  assert.equal((await clients[1].call('document',scope(p))).result.document.purpose,'outline');
  assert.equal((await clients[1].call('connect',{key:'0'.repeat(64)})).error?.code,'FORBIDDEN');
  assert.equal((await clients[1].call('projects',{actorId:f.members[0].actorId})).error?.code,'INVALID_COMMAND');
});
