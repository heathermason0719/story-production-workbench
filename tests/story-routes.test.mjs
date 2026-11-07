import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {setup} from './p0b-support.mjs';
import {createBackup,restoreBackup} from '../src/backup.mjs';
import {validateStoryRouteFacts} from '../src/story-routes.mjs';
import {facts,contentBytes} from './p0d-support.mjs';
import {join} from 'node:path';

const parent=resolve('tmp/u2/sm/unit');mkdirSync(parent,{recursive:true});
function fixture(t){
  const s=setup(t,parent),session=s.core.openReviewSession(s.projectId,s.members[0].actorId);
  const read=(type,p={})=>s.core.queryForMember({projectId:s.projectId,type,homeBranchId:s.branch,...p},session);
  const edit=(type,p)=>s.core.executeHumanRevision(s.command(type,{homeBranchId:s.branch,...p}),session);
  const doc=name=>s.core.execute(s.command('createDocument',{name,purpose:'script',episodeId:null})).objectId;
  return {...s,session,read,edit,doc};
}
test('fork freezes saved manuscript choices and editing B never changes A or copies its draft',t=>{
  const s=fixture(t),objectId=s.doc('剧本'),r=s.revision(objectId,'A 保存稿'),root=s.read('storyRoutes').routes[0];
  s.core.executeHumanRevision(s.command('saveDraft',{homeBranchId:s.branch,branchId:s.branch,objectId,baseRevisionId:r.revisionId,expectedDraftVersion:0,text:'A 未留版文字'}),s.session);
  const a=s.read('storyRoute',{routeId:root.routeId});
  const fork=s.edit('forkStoryRoute',{routeId:root.routeId,expectedVersion:a.version,expectedToken:a.token,name:'B'});
  let b=s.read('storyRoute',{routeId:fork.routeId});
  assert.equal(b.documents[0].revisionId,r.revisionId);assert.equal(b.documents[0].hasDraft,false);
  s.revision(objectId,'A 后来的稿',[r.revisionId]);
  assert.equal(s.read('storyRoute',{routeId:fork.routeId}).documents[0].revisionId,r.revisionId);
  const before=s.query('branchObject',{branchId:s.branch,objectId});
  const direction=s.edit('ensureStoryDirection',{routeId:fork.routeId,objectId,expectedDocumentVersion:b.documents[0].routeVersion});
  assert.notEqual(direction.branchId,s.branch);
  s.core.executeHumanRevision(s.command('saveDraft',{homeBranchId:s.branch,branchId:direction.branchId,objectId,baseRevisionId:r.revisionId,expectedDraftVersion:1,text:'B 人工续写'}),s.session);
  const saved=s.core.executeHumanRevision(s.command('saveDraftVersion',{homeBranchId:s.branch,branchId:direction.branchId,objectId,expectedDraftVersion:2}),s.session);
  assert.equal(s.read('storyRoute',{routeId:fork.routeId}).documents[0].revisionId,saved.revisionId);
  assert.deepEqual(s.query('branchObject',{branchId:s.branch,objectId}),before);
  const aDraft=s.core.queryForMember({projectId:s.projectId,type:'workspaceDocument',branchId:s.branch,objectId},s.session).directions[0].draft;
  assert.equal(aDraft.text,'A 未留版文字');
});
test('historical references apply only to a new writing direction and retained manual draft stays accessible',t=>{
  const s=fixture(t),reference=s.doc('设定'),old=s.revision(reference,'旧设定'),latest=s.revision(reference,'新设定',[old.revisionId]),objectId=s.doc('剧本');
  const first=s.revision(objectId,'旧剧本',[],[{objectId:reference,revisionId:old.revisionId,role:'reference'}]),root=s.read('storyRoutes').routes[0];
  const route=s.read('storyRoute',{routeId:root.routeId}),entry=route.documents.find(d=>d.objectId===objectId);
  s.core.executeHumanRevision(s.command('saveDraft',{homeBranchId:s.branch,branchId:s.branch,objectId,baseRevisionId:first.revisionId,expectedDraftVersion:0,text:'生成期间保留的人工修改'}),s.session);
  const picked=s.edit('selectStoryRevision',{routeId:root.routeId,objectId,revisionId:first.revisionId,expectedDocumentVersion:entry.routeVersion,carryReferences:true});
  const after=s.read('storyRoute',{routeId:root.routeId});
  assert.equal(after.documents.find(d=>d.objectId===reference).revisionId,latest.revisionId);
  const doc=s.core.queryForMember({projectId:s.projectId,type:'workspaceDocument',branchId:s.branch,objectId},s.session);
  assert.equal(doc.directions.find(d=>d.branchId===picked.branchId).draft.inputs[0].revisionId,old.revisionId);
  const history=s.read('storyHistory',{routeId:root.routeId,objectId,offset:0,limit:50});
  assert.ok(history.directions.some(d=>d.branchId===s.branch&&d.hasDraft));
  assert.equal(doc.directions.find(d=>d.branchId===s.branch).draft.text,'生成期间保留的人工修改');
  assert.equal(JSON.stringify(history).includes('生成期间保留的人工修改'),false,'map history is metadata only');
  const cleared=s.edit('selectStoryRevision',{routeId:root.routeId,objectId,revisionId:first.revisionId,expectedDocumentVersion:after.documents.find(d=>d.objectId===objectId).routeVersion,carryReferences:false});
  assert.deepEqual(s.core.queryForMember({projectId:s.projectId,type:'workspaceDocument',branchId:s.branch,objectId},s.session).directions.find(d=>d.branchId===cleared.branchId).draft.inputs,[]);
});
test('empty route target has a private empty direction without fabricating a revision; retries and stale choices are guarded',t=>{
  const s=fixture(t),objectId=s.doc('空白稿'),root=s.read('storyRoutes').routes[0],a=s.read('storyRoute',{routeId:root.routeId});
  const c=s.command('forkStoryRoute',{homeBranchId:s.branch,routeId:root.routeId,expectedVersion:a.version,expectedToken:a.token,name:'B'}),b=s.core.executeHumanRevision(c,s.session);
  assert.deepEqual(s.core.executeHumanRevision(c,s.session),b);
  const d=s.read('storyRoute',{routeId:b.routeId}).documents[0],direction=s.edit('ensureStoryDirection',{routeId:b.routeId,objectId,expectedDocumentVersion:d.routeVersion});
  const state=s.query('branchObject',{branchId:direction.branchId,objectId});assert.equal(state.head,null);
  assert.equal(s.query('revisions',{objectId}).length,0);
  assert.throws(()=>s.edit('ensureStoryDirection',{routeId:b.routeId,objectId,expectedDocumentVersion:d.routeVersion}),/STORY_DOCUMENT_CONFLICT/);
  const other=s.core.openReviewSession(s.projectId,s.members[1].actorId);
  const foreign=s.core.queryForMember({projectId:s.projectId,type:'storyHistory',homeBranchId:s.branch,routeId:b.routeId,objectId,offset:0,limit:50},other);
  assert.equal(foreign.directions.some(x=>x.hasDraft),false);
});

test('detached AI direction leaves route choice and manual draft intact; lightweight reading loads only requested manuscript bodies',t=>{
  const s=fixture(t),objectId=s.doc('独立 AI 草稿'),r=s.revision(objectId,'原文😀\n\n**不动的结尾**'),root=s.read('storyRoutes').routes[0];
  s.core.executeHumanRevision(s.command('saveDraft',{homeBranchId:s.branch,branchId:s.branch,objectId,baseRevisionId:r.revisionId,expectedDraftVersion:0,text:'生成期间的人工修改'}),s.session);
  const before=s.read('storyRoute',{routeId:root.routeId}),entry=before.documents[0];
  const detached=s.edit('forkStoryDraft',{routeId:root.routeId,objectId,revisionId:r.revisionId,expectedDocumentVersion:entry.routeVersion});
  assert.deepEqual(s.read('storyRoute',{routeId:root.routeId}),before);
  const slice=s.read('storyDocument',{routeId:root.routeId,objectId,directionId:s.branch,revisionId:r.revisionId});
  assert.equal(slice.directions.find(d=>d.branchId===s.branch).draft.text,'生成期间的人工修改');
  assert.equal(slice.directions.find(d=>d.branchId===detached.branchId).draft,null);
  assert.equal(slice.revisions.length,1);
  const history=s.read('storyHistory',{routeId:root.routeId,objectId,offset:0,limit:1});
  assert.equal(history.revisions.length,1);assert.equal(history.revisions[0].content,undefined);
  const picked=s.edit('resumeStoryDirection',{routeId:root.routeId,objectId,branchId:detached.branchId,expectedDocumentVersion:entry.routeVersion});
  const original=s.read('storyDocument',{routeId:root.routeId,objectId,directionId:s.branch,revisionId:null});
  assert.equal(original.directions.find(d=>d.branchId===s.branch).draft.text,'生成期间的人工修改');assert.equal(picked.branchId,detached.branchId);
});

test('route choices and independent member drafts survive an exact backup; forged ownership or frozen source is rejected',t=>{
  const s=fixture(t),objectId=s.doc('恢复稿'),first=s.revision(objectId,'分岔时的保存稿'),latest=s.revision(objectId,'另一份历史稿',[first.revisionId]),root=s.read('storyRoutes').routes[0],a=s.read('storyRoute',{routeId:root.routeId});
  const b=s.edit('forkStoryRoute',{routeId:root.routeId,expectedVersion:a.version,expectedToken:a.token,name:'恢复路线 B'}),frozen=s.edit('forkStoryRoute',{routeId:root.routeId,expectedVersion:a.version,expectedToken:a.token,name:'固定路线 C'});
  const entry=s.read('storyRoute',{routeId:b.routeId}).documents[0],direction=s.edit('ensureStoryDirection',{routeId:b.routeId,objectId,expectedDocumentVersion:entry.routeVersion});
  s.core.executeHumanRevision(s.command('saveDraft',{homeBranchId:s.branch,branchId:direction.branchId,objectId,baseRevisionId:latest.revisionId,expectedDraftVersion:1,text:'恢复后仍可继续的人工文字'}),s.session);
  const directory=join(s.root,s.projectId),before=facts(directory),bytes=contentBytes(directory);
  validateStoryRouteFacts(before,s.projectId);
  const backup=join(s.root,'story-backup'),destination=join(s.root,'story-restore');createBackup({root:s.root,projectId:s.projectId,destination:backup});restoreBackup({backup,destination});
  assert.deepEqual(facts(join(destination,s.projectId)),before);assert.deepEqual(contentBytes(join(destination,s.projectId)),bytes);
  const wrongOwner=structuredClone(before);wrongOwner.story_route_documents.find(d=>d.route_id===b.routeId).branch_id=s.branch;
  assert.throws(()=>validateStoryRouteFacts(wrongOwner,s.projectId),/BACKUP_STORY_RELATION_MISMATCH/);
  const wrongSource=structuredClone(before);wrongSource.story_route_documents.find(d=>d.route_id===frozen.routeId).revision_id=first.revisionId;
  assert.throws(()=>validateStoryRouteFacts(wrongSource,s.projectId),/BACKUP_STORY_RELATION_MISMATCH/);
});
