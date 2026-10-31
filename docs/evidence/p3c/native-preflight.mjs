import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {queryControl,memberActions} from '../../../src/control.mjs';
import {trashedDocumentIds} from '../../../src/document-trash.mjs';
import {queryCreationPlan,validateCreationPlanCommand} from '../../../src/creation-plan.mjs';
import {queryCandidate} from '../../../src/candidates.mjs';
import {revision} from '../../../src/revisions.mjs';
import {bindStore} from '../../../src/content-store.mjs';
import {authorizeMemberAction} from '../../../src/review.mjs';
import {canonical,hash} from '../../../src/contracts.mjs';
import {createCreationCoordinator} from '../../../src/creation-coordinator.mjs';

// Exercise the real completed resume branch with read-only capabilities. No
// Core, execution host, runtime resolver, credential or network is available.
// Only an exact existing human-edit receipt may be replayed without a write.
async function completedResume(db,projectId,control,authorization){
 let replays=0,finished=false;const denied=[];
 const deny=reason=>{denied.push(reason);throw Error(reason);};
 const read=q=>{
  switch(q.type){
   case 'projectControl':return {...control,authorizations:[authorization]};
   case 'creationPlan':case 'creationPlanVersion':return queryCreationPlan(db,q);
   case 'candidateForRevision':return queryCandidate(db,q);
   case 'documentTrashIds':return trashedDocumentIds(db);
   case 'revision':return revision(db,q.revisionId);
   default:return deny('unverified resume query: '+q.type);
  }
 };
 const core={
  query(q){try{return read(q);}catch(error){denied.push(error.message);throw error;}},
  queryForMember(q){
   const member=db.prepare('SELECT active,os_uid FROM review_members WHERE actor_id=?').get(authorization.actor.actorId);
   if(q.type!=='project'||!member?.active||member.os_uid!==process.getuid())return deny('unverified resume membership');
   return db.prepare('SELECT * FROM projects WHERE singleton=1').get();
  },
  executeHumanRevision(c){
   if(c.type!=='recordCreationIssue')return deny('recovery would write '+c.type);
   authorizeMemberAction(db,authorization.actor.actorId,'edit');
   const fingerprint=hash(canonical({fingerprint:validateCreationPlanCommand(c),actorId:authorization.actor.actorId,mode:'human-edit'})),receipt=db.prepare('SELECT fingerprint,result FROM receipts WHERE command_id=?').get(c.commandId);
   if(!receipt||receipt.fingerprint!==fingerprint)return deny('recovery would write or conflict: '+c.type);
   replays++;return JSON.parse(receipt.result);
  },
  execute(c){return deny('recovery would write '+c.type);},
  executeCreationControlIntent(c){return deny('recovery would write '+c.type);},
  controlledExecutionHost(){return deny('recovery would execute');},
  controlHost(){return deny('recovery would change control');},
  authorizeAgentTool(){return deny('recovery would access execution');}
 };
 const coordinator=createCreationCoordinator({core,runtime:{},startAndWait:()=>deny('recovery would call a model'),recoverAndRead:()=>deny('recovery would reconcile execution'),onProgress:async()=>{finished=true;}});
 try{
  coordinator.resume([{projectId,actorId:authorization.actor.actorId,branchId:authorization.payload.scope.branchId,actions:memberActions}]);
  // Current completed progress is synchronous up to onProgress. If a future
  // change introduces another asynchronous path, do not cancel it and pass.
  await Promise.resolve();assert.ok(finished&&!denied.length,'An existing creation recovery would write or has an unverified resume path: '+denied.join('; '));
  return replays;
 }finally{await coordinator.close();}
}

export async function assertNativeQuiescent(projectDirectory){
 const db=new DatabaseSync(join(projectDirectory,'metadata.sqlite'),{readOnly:true});
 try{
  db.exec('PRAGMA query_only=ON; PRAGMA busy_timeout=5000; BEGIN');
  bindStore(db,join(projectDirectory,'blobs'));
  const rows=table=>db.prepare(`SELECT * FROM ${table}`).all();
  assert.ok(rows('execution_attempts').every(r=>r.status!=='running'),'An existing execution is active');
  assert.ok(rows('execution_dispatches').every(r=>!['reserved','submitted','unknown','cancel_requested'].includes(r.status)),'An existing submission needs reconciliation');
  assert.ok(rows('discussion_turns').every(r=>!['submitted','running','unknown','cancel_requested'].includes(r.status)),'An existing discussion needs reconciliation');
  // Production finish callbacks and media polling are separate resume paths.
  // Keep their existing native handoff boundary fail-closed, not no-op stubs
  // presented as proof that a real conversion/media operation is safe.
  const intents=rows('creation_requests').map(r=>JSON.parse(r.intent));
  assert.ok(intents.every(i=>!String(i.schema??'').startsWith('production-generation')),'A native production conversion requires a separate recovery review');
  assert.ok(intents.every(i=>!['media-work/v1','media-operation-group/v1'].includes(i.schema)),'A native media operation requires a separate recovery review');
  const projectId=db.prepare('SELECT id FROM projects WHERE singleton=1').get().id,hidden=new Set(trashedDocumentIds(db)),control=queryControl(db,{type:'projectControl',projectId}),result={trashBlocked:0,completedNoWrite:0,issueReceiptReplays:0,blockedRemaining:0};
  for(const a of control.authorizations.filter(a=>a.payload.creation)){
   const saved=queryCreationPlan(db,{type:'creationPlanVersion',projectId,planVersionId:a.payload.creation.planVersionId}),p=queryCreationPlan(db,{type:'creationPlan',projectId,planId:saved.plan_id}),targets=saved.payload.targets.filter(t=>a.payload.creation.targetIds.includes(t.id));
   if(p.targets.some(t=>hidden.has(t.objectId))){result.trashBlocked++;result.blockedRemaining+=targets.filter(t=>!p.bindings.some(b=>b.targetId===t.id&&b.authorizationId===a.id&&b.origin==='automatic')).length;continue;}
   assert.ok(targets.length===a.payload.creation.targetIds.length&&targets.every(t=>{
    const actual=p.targets.find(x=>x.id===t.id),binding=p.bindings.find(b=>b.targetId===t.id&&b.authorizationId===a.id&&b.origin==='automatic');
    if(!actual||canonical(actual)!==canonical(t)||!binding||binding.objectId!==t.objectId||binding.branchId!==t.branchId)return false;
    const candidate=queryCandidate(db,{type:'candidateForRevision',projectId,revisionId:binding.revisionId});
    return candidate.status==='accepted'&&candidate.candidateId===binding.candidateId&&candidate.basis.policy.authorizationId===a.id&&candidate.binding.documentId===t.objectId&&candidate.binding.branchId===t.branchId;
   }),'An unfinished or changed creation requires recovery review; leave the original host untouched');
   result.issueReceiptReplays+=await completedResume(db,projectId,control,a);result.completedNoWrite++;
  }
  return result;
 }finally{db.close();}
}
