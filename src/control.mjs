import {validateMediaAllowance,checkMediaAllowance,checkMediaExecution,checkMediaGroupReservation} from './media-input.mjs';
import {assertProductionGenerationActive} from './production.mjs';
import {assertDocumentGeneration} from './document-trash.mjs';
import {validateCreationAllowance,creationTarget,checkCreationAllowance,checkCreationContext} from './creation-authorization.mjs';
import { fail, keys, id, name, canonical, hash } from './contracts.mjs';
import { validateExecutor } from './executor-identity.mjs';
import { memberAuthor,authorizeMemberAction } from './review.mjs';

export const controlSchema=`
CREATE TABLE control_records(sequence INTEGER PRIMARY KEY AUTOINCREMENT,id TEXT NOT NULL UNIQUE REFERENCES receipts(command_id) DEFERRABLE INITIALLY DEFERRED,kind TEXT NOT NULL,actor TEXT NOT NULL,payload TEXT NOT NULL,created_at INTEGER NOT NULL) STRICT;
CREATE TABLE control_conflicts(id TEXT PRIMARY KEY REFERENCES receipts(command_id) DEFERRABLE INITIALLY DEFERRED,kind TEXT NOT NULL,actor TEXT NOT NULL,payload TEXT NOT NULL,expected_version INTEGER NOT NULL,actual_version INTEGER NOT NULL,created_at INTEGER NOT NULL) STRICT;
CREATE TABLE production_authorizations(id TEXT PRIMARY KEY REFERENCES control_records(id),payload TEXT NOT NULL) STRICT;
CREATE TABLE execution_dispatches(attempt_id TEXT PRIMARY KEY REFERENCES execution_attempts(id),authorization_id TEXT NOT NULL REFERENCES production_authorizations(id),request TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN ('reserved','submitted','unknown','cancel_requested','succeeded','failed','cancelled','late','conflict')),admitted_at INTEGER NOT NULL,submitted_at INTEGER,settled_at INTEGER,usage TEXT,diagnostic TEXT) STRICT;
CREATE TABLE execution_dispatch_events(sequence INTEGER PRIMARY KEY AUTOINCREMENT,command_id TEXT NOT NULL REFERENCES receipts(command_id) DEFERRABLE INITIALLY DEFERRED,attempt_id TEXT NOT NULL REFERENCES execution_dispatches(attempt_id),kind TEXT NOT NULL,payload TEXT NOT NULL,occurred_at INTEGER NOT NULL,UNIQUE(command_id,attempt_id,kind)) STRICT;
CREATE TABLE execution_deliveries(attempt_id TEXT PRIMARY KEY REFERENCES execution_dispatches(attempt_id),command_id TEXT NOT NULL UNIQUE REFERENCES receipts(command_id) DEFERRABLE INITIALLY DEFERRED,content_hash TEXT NOT NULL,sources TEXT NOT NULL,late INTEGER NOT NULL CHECK(late IN (0,1)),reason TEXT NOT NULL,provenance TEXT NOT NULL) STRICT;
CREATE TRIGGER immutable_dispatch_request BEFORE UPDATE OF attempt_id,authorization_id,request,admitted_at ON execution_dispatches BEGIN SELECT RAISE(ABORT,'immutable dispatch input'); END;
CREATE TRIGGER retain_execution_dispatches BEFORE DELETE ON execution_dispatches BEGIN SELECT RAISE(ABORT,'retain dispatch'); END;
${['execution_dispatch_events','execution_deliveries'].flatMap(t=>['UPDATE','DELETE'].map(op=>`CREATE TRIGGER retain_${t}_${op.toLowerCase()} BEFORE ${op} ON ${t} BEGIN SELECT RAISE(ABORT,'immutable execution fact'); END;`)).join('\n')}
${['control_records','control_conflicts','production_authorizations'].flatMap(t=>['UPDATE','DELETE'].map(op=>`CREATE TRIGGER retain_${t}_${op.toLowerCase()} BEFORE ${op} ON ${t} BEGIN SELECT RAISE(ABORT,'immutable control fact'); END;`)).join('\n')}
PRAGMA user_version=10;`;
export const controlCommands=['setCreationContract','setUserOverride','authorizeProduction','revokeProductionAuthorization','setMemberPermissions','recordWritingPreparation'];
export const controlQueries=['projectControl','effectiveControl'];
const actions={setCreationContract:'contract',setUserOverride:'override',authorizeProduction:'authorize',revokeProductionAuthorization:'revoke',recordWritingPreparation:'override',setMemberPermissions:'permissions'};
export const memberActions=['edit','organize','approveRevision','adoptRevision','controlAgent','executeAgent','createWriting'];
const exact=(x,fs)=>keys(x,fs,fs,'INVALID_CONTROL_COMMAND');
const integer=(n,min,max)=>{if(!Number.isSafeInteger(n)||n<min||n>max)fail('INVALID_CONTROL_COMMAND');};
const ids=a=>{if(!Array.isArray(a)||!a.length||a.length>100||new Set(a).size!==a.length)fail('INVALID_CONTROL_COMMAND');a.forEach(x=>id(x));};
const text=x=>{if(typeof x!=='string'||!x.trim()||Buffer.byteLength(x)>16384)fail('INVALID_CONTROL_COMMAND');};
function scope(s) {exact(s,['branchId','documentIds','responsibility']);id(s.branchId);ids(s.documentIds);name(s.responsibility);}
function ruleShape(r,allowEmpty=false) {
  exact(r,['responsibility','branchId','documentIds','materials','actions','maxIterations']);
  scope({branchId:r.branchId,documentIds:r.documentIds,responsibility:r.responsibility});
  if(!Array.isArray(r.materials)||!allowEmpty&&!r.materials.length||r.materials.length>100)fail('INVALID_CONTROL_COMMAND');
  for(const m of r.materials){exact(m,['documentId','revisionId','descendants']);id(m.documentId);id(m.revisionId);if(typeof m.descendants!=='boolean')fail('INVALID_CONTROL_COMMAND');}
  if(new Set(r.materials.map(m=>m.documentId)).size!==r.materials.length)fail('INVALID_CONTROL_COMMAND');
  if(!Array.isArray(r.actions)||!r.actions.length||new Set(r.actions).size!==r.actions.length||r.actions.some(a=>!['readContext','candidateResult','submitCandidate','execute','derive'].includes(a)))fail('INVALID_CONTROL_COMMAND');
  integer(r.maxIterations,1,10);
}
export function validateRule(r){ruleShape(r);}
export function validateControlCommand(c) {
  exact(c,['projectId','commandId','type','expectedVersion','payload']);id(c.projectId);id(c.commandId);integer(c.expectedVersion,0,Number.MAX_SAFE_INTEGER);
  const p=c.payload;
  if(c.type==='recordWritingPreparation') {
    exact(p,['scope','request','executor']);scope(p.scope);validateExecutor(p.executor);
    if(typeof p.request!=='string'||Buffer.byteLength(p.request)>131072)fail('INVALID_CONTROL_COMMAND');
    const intent=JSON.parse(p.request);if(canonical(intent)!==p.request||intent.projectId!==c.projectId||intent.objectId!==p.scope.documentIds[0]||p.scope.documentIds.length!==1)fail('CONTROL_SCOPE_MISMATCH');
  } else if(c.type==='setCreationContract') {
    exact(p,['text','rules','restoredFrom']);text(p.text);
    if(!Array.isArray(p.rules)||p.rules.length>100)fail('INVALID_CONTROL_COMMAND');p.rules.forEach(validateRule);if(p.restoredFrom!==null)id(p.restoredFrom);
    const targets=p.rules.flatMap(r=>r.documentIds.map(d=>canonical([r.branchId,r.responsibility,d])));
    if(new Set(targets).size!==targets.length)fail('AMBIGUOUS_CONTROL_RULE');
  } else if(c.type==='setUserOverride') {
    exact(p,['text','scope','mode','rule','expiresAt','supersedes','startRevisionId',...(['resume-plan-empty/v1','delegate-story-empty/v1'].includes(p.mode)?['creationRequestId']:[])]);text(p.text);scope(p.scope);
    if(!['takeover','pause','cancel','delegate','narrow','delegate-empty/v1','resume-plan-empty/v1','delegate-story-empty/v1'].includes(p.mode))fail('INVALID_CONTROL_COMMAND');
    if(p.expiresAt!==null)integer(p.expiresAt,1,Number.MAX_SAFE_INTEGER);
    if(!Array.isArray(p.supersedes)||p.supersedes.length>100||new Set(p.supersedes).size!==p.supersedes.length)fail('INVALID_CONTROL_COMMAND');p.supersedes.forEach(x=>id(x));
    if(['delegate','narrow','delegate-empty/v1','resume-plan-empty/v1','delegate-story-empty/v1'].includes(p.mode)) {ruleShape(p.rule,p.mode==='delegate-story-empty/v1');if(canonical({branchId:p.rule.branchId,documentIds:p.rule.documentIds,responsibility:p.rule.responsibility})!==canonical(p.scope))fail('CONTROL_SCOPE_MISMATCH');}
    else if(p.rule!==null)fail('INVALID_CONTROL_COMMAND');
    if(p.mode==='delegate'&&(p.scope.documentIds.length!==1||p.startRevisionId===null))fail('REDELEGATION_START_REQUIRED');
    if(['resume-plan-empty/v1','delegate-story-empty/v1'].includes(p.mode))id(p.creationRequestId);
    if(['delegate-empty/v1','resume-plan-empty/v1','delegate-story-empty/v1'].includes(p.mode)&&(p.scope.documentIds.length!==1||p.startRevisionId!==null))fail('REDELEGATION_START_REQUIRED');
    if(p.mode==='delegate-story-empty/v1'&&p.rule.materials.length)fail('INVALID_CONTROL_COMMAND');
    if(p.startRevisionId!==null)id(p.startRevisionId);
  } else if(c.type==='authorizeProduction') {
    keys(p,['text','scope','controlHashes','executor','materials','expiresAt','limits','derivation','creation','media'],['text','scope','controlHashes','executor','materials','expiresAt','limits','derivation'],'INVALID_CONTROL_COMMAND');if(p.media)validateMediaAllowance(p.media);if(p.creation)validateCreationAllowance(p.creation);text(p.text);scope(p.scope);
    validateExecutor(p.executor);
    if(!['none','within-scope'].includes(p.derivation))fail('INVALID_CONTROL_COMMAND');
    if(p.expiresAt!==null)integer(p.expiresAt,1,Number.MAX_SAFE_INTEGER);
    exact(p.limits,['maxCalls','maxConcurrent','maxInputBytes','maxOutputBytes','maxAmount']);
    integer(p.limits.maxCalls,1,1000);integer(p.limits.maxConcurrent,1,p.limits.maxCalls);integer(p.limits.maxInputBytes,1024,2097152);integer(p.limits.maxOutputBytes,1,524288);
    if(p.limits.maxAmount!==null)fail('UNSUPPORTED_HARD_AMOUNT_CAP');
    ruleShape({...p.scope,materials:p.materials,actions:['execute'],maxIterations:1},!!p.creation&&p.creation.starts.every(s=>s.revisionId===null)&&p.creation.bindingIds.length===0);
    if(!Array.isArray(p.controlHashes)||p.controlHashes.length!==p.scope.documentIds.length)fail('CONTROL_SCOPE_MISMATCH');
    for(const h of p.controlHashes){exact(h,['documentId','controlHash']);id(h.documentId);if(!/^[a-f0-9]{64}$/.test(h.controlHash))fail('INVALID_CONTROL_COMMAND');}
    if(canonical(p.controlHashes.map(h=>h.documentId).sort())!==canonical([...p.scope.documentIds].sort()))fail('CONTROL_SCOPE_MISMATCH');
  } else if(c.type==='setMemberPermissions') {
    exact(p,['actorId','actions']);id(p.actorId);
    if(!Array.isArray(p.actions)||new Set(p.actions).size!==p.actions.length||p.actions.some(a=>!memberActions.includes(a)))fail('INVALID_CONTROL_PERMISSIONS');
  } else if(c.type==='revokeProductionAuthorization') {exact(p,['text','authorizationId']);text(p.text);id(p.authorizationId);}
  else fail('INVALID_CONTROL_COMMAND');
  return hash(canonical(c));
}
export function validateControlPermissions(permissions) {
  if(!Array.isArray(permissions)||!permissions.length)fail('TRUSTED_CONTROL_HOST_REQUIRED');
  const seen=new Set();
  for(const p of permissions){exact(p,['actorId','actions']);id(p.actorId);if(seen.has(p.actorId)||!Array.isArray(p.actions)||p.actions.some(a=>!Object.values(actions).includes(a)))fail('INVALID_CONTROL_PERMISSIONS');seen.add(p.actorId);}
}
export function authorizeControl(db,c,host) {
  const actor=memberAuthor(db,host.sessionToken);
  if(!host.permissions.some(p=>p.actorId===actor.actorId&&p.actions.includes(actions[c.type])))fail('CONTROL_ACTION_DENIED');
  if(['contract','override','authorize'].includes(actions[c.type]))authorizeMemberAction(db,actor.actorId,'controlAgent');
  if(c.type==='authorizeProduction'){authorizeMemberAction(db,actor.actorId,'executeAgent');if(c.payload.creation)assertProductionGenerationActive(db,c.payload.creation.planVersionId);}
  return actor;
}
const decode=r=>({id:r.id,version:r.sequence,kind:r.kind,actor:JSON.parse(r.actor),payload:JSON.parse(r.payload),createdAt:r.created_at});
export const controlVersion=db=>db.prepare('SELECT coalesce(max(sequence),0) version FROM control_records').get().version;
function records(db) {return db.prepare('SELECT * FROM control_records ORDER BY sequence').all().map(decode);}
const applies=(s,q)=>s.branchId===q.branchId&&s.responsibility===q.responsibility&&s.documentIds.includes(q.documentId);
export function effectiveControl(db,q,now=Date.now()) {
  const all=records(db),contract=all.filter(r=>r.kind==='setCreationContract').at(-1)??null;
  const base=contract?.payload.rules.find(r=>applies(r,q))??null;
  const relevant=all.filter(r=>r.kind==='setUserOverride'&&applies(r.payload.scope,q));
  // Expiry is itself part of the fence. An expired instruction cannot make an
  // old plan valid again, even when the default becomes applicable again.
  const live=relevant.filter(r=>r.payload.expiresAt===null||r.payload.expiresAt>now);
  const superseded=new Set(relevant.flatMap(r=>r.payload.supersedes));
  const override=live.filter(r=>!superseded.has(r.id)).at(-1)??null;
  const mode=override?.payload.mode??(base?'delegate':'unassigned');
  const rule=override?override.payload.rule:base;
  const allowed=['delegate','narrow','delegate-empty/v1','resume-plan-empty/v1','delegate-story-empty/v1'].includes(mode)&&rule!==null;
  const basis={schema:'project-control/v1',projectId:q.projectId,branchId:q.branchId,documentId:q.documentId,responsibility:q.responsibility,
    contractId:contract?.id??null,overrideIds:relevant.map(r=>r.id)};
  const controlHash=hash(canonical({basis,mode,rule,live:live.map(r=>r.id)}));
  return {...basis,controlHash,allowed,mode,rule,startRevisionId:override?.payload.startRevisionId??null,
    reason:override?{kind:'override',id:override.id,text:override.payload.text}:{kind:base?'contract':'unassigned',id:contract?.id??null,text:contract?.payload.text??'No delegation'}};
}
function checkScope(db,s) {
  if(!db.prepare('SELECT id FROM branches WHERE id=?').get(s.branchId))fail('BRANCH_NOT_FOUND');
  for(const d of s.documentIds)if(!db.prepare("SELECT id FROM objects WHERE id=? AND kind='Document'").get(d))fail('CONTROL_DOCUMENT_REQUIRED');
}
function checkRule(db,r) {checkScope(db,r);for(const m of r.materials)if(!db.prepare('SELECT id FROM revisions WHERE id=? AND object_id=?').get(m.revisionId,m.documentId))fail('CONTROL_MATERIAL_REQUIRED');}
// Close the original local lease fact when the richer controlled projection is
// settled. Historical attempts never mutate a newer active work item.
export function settleControlledAttempt(db,attemptId,status,now) {
  if(!['failed','cancelled','late'].includes(status))return;
  const a=db.prepare('SELECT * FROM execution_attempts WHERE id=?').get(attemptId);
  if(!a||a.status!=='running')return;
  const local=status==='failed'?'failed':'interrupted';
  db.prepare("UPDATE execution_attempts SET status=?,ended_at=?,error=? WHERE id=? AND status='running'").run(local,now,'controlled-'+status,attemptId);
  db.prepare("UPDATE execution_work_items SET status=? WHERE id=? AND active_attempt_id=? AND status='running'").run(local,a.work_id,attemptId);
}
export function executeControl(db,c,actor) {
  const actual=controlVersion(db),p=c.payload,now=Date.now();
  if(actual!==c.expectedVersion) {
    db.prepare('INSERT INTO control_conflicts VALUES (?,?,?,?,?,?,?)').run(c.commandId,c.type,canonical(actor),canonical(p),c.expectedVersion,actual,now);
    return {status:'conflict',conflictId:c.commandId,expectedVersion:c.expectedVersion,actualVersion:actual,executionPermission:'none'};
  }
  if(c.type==='recordWritingPreparation') {checkScope(db,p.scope);}
  else if(c.type==='setCreationContract') {
    p.rules.forEach(r=>checkRule(db,r));
    if(p.restoredFrom!==null&&!db.prepare("SELECT id FROM control_records WHERE id=? AND kind='setCreationContract'").get(p.restoredFrom))fail('CONTROL_RECORD_NOT_FOUND');
  } else if(c.type==='setUserOverride') {
    checkScope(db,p.scope);if(p.rule)checkRule(db,p.rule);
    if(p.mode==='delegate-story-empty/v1'){
      const request=db.prepare('SELECT * FROM creation_requests WHERE id=?').get(p.creationRequestId),prepared=request&&JSON.parse(request.intent).prepared;
      const version=prepared&&db.prepare('SELECT plan_id FROM creation_plan_versions WHERE id=?').get(prepared.planVersionId),link=version&&db.prepare('SELECT kind FROM story_route_plans WHERE plan_id=?').get(version.plan_id);
      const target=prepared?.targets.find(t=>t.objectId===p.scope.documentIds[0]&&t.branchId===p.scope.branchId);
      if(!request||request.actor_id!==actor.actorId||link?.kind!=='single'||!target||prepared.targets.length!==1||prepared.bindings.length||prepared.materials.length||prepared.starts.some(s=>s.revisionId!==null)||db.prepare('SELECT head FROM branch_objects WHERE branch_id=? AND object_id=?').get(target.branchId,target.objectId)?.head||records(db).some(r=>r.kind==='setUserOverride'&&applies(r.payload.scope,{...p.scope,documentId:target.objectId})&&!['delegate-story-empty/v1','pause'].includes(r.payload.mode)))fail('REDELEGATION_START_REQUIRED');
    }
    if(p.mode==='resume-plan-empty/v1'){
      const d=p.scope.documentIds[0],request=db.prepare('SELECT * FROM creation_requests WHERE id=?').get(p.creationRequestId),intent=request&&JSON.parse(request.intent),target=intent?.prepared?.targets.find(t=>t.objectId===d&&t.branchId===p.scope.branchId);
      if(!request||request.actor_id!==actor.actorId||!target||intent.prepared.starts.find(s=>s.targetId===target.id)?.revisionId!==null||db.prepare('SELECT head FROM branch_objects WHERE branch_id=? AND object_id=?').get(p.scope.branchId,d)?.head||records(db).some(r=>r.kind==='setUserOverride'&&applies(r.payload.scope,{...p.scope,documentId:d})&&!['delegate-empty/v1','resume-plan-empty/v1','pause'].includes(r.payload.mode)))fail('REDELEGATION_START_REQUIRED');
    }
    if(p.mode==='delegate-empty/v1') {
      const documentId=p.scope.documentIds[0];
      if(db.prepare('SELECT head FROM branch_objects WHERE branch_id=? AND object_id=?').get(p.scope.branchId,documentId)?.head||records(db).some(r=>r.kind==='setUserOverride'&&r.payload.mode!=='delegate-empty/v1'&&applies(r.payload.scope,{...p.scope,documentId})))fail('REDELEGATION_START_REQUIRED');
    }
    if(p.mode==='narrow')for(const documentId of p.scope.documentIds) {
      const current=effectiveControl(db,{...p.scope,documentId,projectId:c.projectId},now),old=current.rule;
      if(!current.allowed||p.rule.maxIterations>old.maxIterations||p.rule.actions.some(a=>!old.actions.includes(a))||p.rule.materials.some(m=>!old.materials.some(x=>x.documentId===m.documentId&&x.revisionId===m.revisionId&&(!m.descendants||x.descendants))))fail('CONTROL_NARROWING_REQUIRED');
    }
    if(p.expiresAt!==null&&p.expiresAt<=now)fail('CONTROL_EXPIRED');
    for(const x of p.supersedes) {
      const r=db.prepare("SELECT * FROM control_records WHERE id=? AND kind='setUserOverride'").get(x);
      if(!r||canonical(JSON.parse(r.payload).scope)!==canonical(p.scope))fail('CONTROL_SUPERSESSION_SCOPE');
    }
    if(p.startRevisionId!==null) {
      if(p.scope.documentIds.length!==1||!db.prepare('SELECT id FROM revisions WHERE id=? AND object_id=?').get(p.startRevisionId,p.scope.documentIds[0]))fail('REDELEGATION_START_REQUIRED');
      if(!p.rule?.materials.some(m=>m.documentId===p.scope.documentIds[0]&&m.revisionId===p.startRevisionId))fail('REDELEGATION_START_REQUIRED');
    }
  } else if(c.type==='authorizeProduction') {
    checkScope(db,p.scope);if(p.expiresAt!==null&&p.expiresAt<=now)fail('AUTHORIZATION_EXPIRED');
    checkRule(db,{...p.scope,materials:p.materials});
    if(p.creation)checkCreationAllowance(db,p);checkMediaAllowance(db,p,actor.actorId);
    if(!p.materials.length){const version=db.prepare('SELECT plan_id FROM creation_plan_versions WHERE id=?').get(p.creation?.planVersionId),link=version&&db.prepare('SELECT kind FROM story_route_plans WHERE plan_id=?').get(version.plan_id);if(link?.kind!=='single'||p.creation.targetIds.length!==1)fail('CONTROL_MATERIAL_REQUIRED');}
    for(const h of p.controlHashes) {
      const target=p.creation?creationTarget(db,p,h.documentId).target:null;
      const current=effectiveControl(db,{...p.scope,branchId:target?.branchId??p.scope.branchId,documentId:h.documentId,projectId:c.projectId},now);
      if(!current.allowed||current.controlHash!==h.controlHash||!current.rule.actions.includes('execute'))fail('CONTROL_NOT_CURRENT');
      for(const m of p.materials)if(!current.rule.materials.some(x=>canonical(x)===canonical(m)))fail('AUTHORIZATION_MATERIAL_SCOPE');
      if(p.derivation==='within-scope'&&!current.rule.actions.includes('derive'))fail('CONTROL_ACTION_DENIED');
    }
  } else if(c.type==='setMemberPermissions') {
    if(!db.prepare('SELECT actor_id FROM review_members WHERE actor_id=?').get(p.actorId))fail('NOT_PROJECT_MEMBER');
  } else if(!db.prepare('SELECT id FROM production_authorizations WHERE id=?').get(p.authorizationId))fail('AUTHORIZATION_NOT_FOUND');
  db.prepare('INSERT INTO control_records(id,kind,actor,payload,created_at) VALUES (?,?,?,?,?)').run(c.commandId,c.type,canonical(actor),canonical(p),now);
  if(c.type==='authorizeProduction')db.prepare('INSERT INTO production_authorizations VALUES (?,?)').run(c.commandId,canonical(p));
  // The human instruction and cancellation intent share this transaction.
  // No process prompt or notification can undo the durable fence.
  for(const dispatch of db.prepare("SELECT d.*,w.binding,r.spec FROM execution_dispatches d JOIN execution_attempts a ON a.id=d.attempt_id JOIN execution_work_items w ON w.id=a.work_id JOIN execution_runs r ON r.id=w.run_id WHERE d.status IN ('reserved','submitted','unknown','cancel_requested')").all()) {
    const b=JSON.parse(dispatch.binding),spec=JSON.parse(dispatch.spec),request=JSON.parse(dispatch.request);
    const active=effectiveControl(db,{projectId:c.projectId,branchId:b.branchId,documentId:b.documentId,responsibility:spec.responsibility},now);
    const owner=JSON.parse(db.prepare('SELECT actor FROM control_records WHERE id=?').get(dispatch.authorization_id).actor).actorId;
    const revoked=(c.type==='revokeProductionAuthorization'&&p.authorizationId===dispatch.authorization_id)||(c.type==='setMemberPermissions'&&p.actorId===owner&&['controlAgent','executeAgent'].some(a=>!p.actions.includes(a)));
    if(!revoked&&active.allowed&&active.controlHash===request.controlHash)continue;
    const status=dispatch.status==='reserved'?'cancelled':'cancel_requested';
    if(status===dispatch.status)continue;
    db.prepare('UPDATE execution_dispatches SET status=?,settled_at=?,diagnostic=? WHERE attempt_id=?').run(status,status==='cancelled'?now:null,'user-control-changed',dispatch.attempt_id);
    settleControlledAttempt(db,dispatch.attempt_id,status,now);
    db.prepare('INSERT INTO execution_dispatch_events(command_id,attempt_id,kind,payload,occurred_at) VALUES (?,?,?,?,?)').run(c.commandId,dispatch.attempt_id,'control-intervention',canonical({status,controlId:c.commandId,alreadyAdmitted:dispatch.submitted_at!==null}),now);
  }
  return {status:'applied',id:c.commandId,version:controlVersion(db),executionPermission:'none'};
}
export function validateControlQuery(q) {
  const fs=q.type==='effectiveControl'?['type','projectId','branchId','documentId','responsibility']:['type','projectId'];exact(q,fs);id(q.projectId);
  if(q.type==='effectiveControl'){id(q.branchId);id(q.documentId);name(q.responsibility);}
}
export function queryControl(db,q) {
  if(q.type==='effectiveControl')return effectiveControl(db,q);
  const all=records(db);
  return {version:controlVersion(db),contract:all.filter(r=>r.kind==='setCreationContract').at(-1)??null,
    overrides:all.filter(r=>r.kind==='setUserOverride'),history:all,
    authorizations:all.filter(r=>r.kind==='authorizeProduction'),conflicts:db.prepare('SELECT * FROM control_conflicts ORDER BY created_at,id').all().map(r=>({...r,actor:JSON.parse(r.actor),payload:JSON.parse(r.payload)})),executionPermission:'none'};
}
export function validateControlFacts(rows,projectId) {
  const bad=()=>fail('CONTROL_RELATION_MISMATCH'),all=rows.control_records??[];
  const commands=new Map((rows.receipts??[]).map(r=>[r.command_id,JSON.parse(r.result)]));
  const checkActor=a=>{if(a.kind!=='human'||!(rows.review_members??[]).some(m=>m.actor_id===a.actorId))bad();};
  const checkRule=r=>{
    if(!(rows.branches??[]).some(b=>b.id===r.branchId))bad();
    if(r.documentIds.some(d=>!rows.objects.some(o=>o.id===d&&o.kind==='Document')))bad();
    if(r.materials.some(m=>!rows.revisions.some(x=>x.id===m.revisionId&&x.object_id===m.documentId)))bad();
  };
  for(const r of all) {
    const p=JSON.parse(r.payload);checkActor(JSON.parse(r.actor));
    validateControlCommand({projectId,commandId:r.id,type:r.kind,expectedVersion:r.sequence-1,payload:p});
    const receipt=commands.get(r.id);
    if(receipt?.status!=='applied'||receipt.id!==r.id||receipt.version!==r.sequence)bad();
    if(!rows.events.some(e=>e.command_id===r.id&&e.type===r.kind))bad();
    if(r.kind==='recordWritingPreparation') {checkRule({...p.scope,materials:[]});}
    if(r.kind==='setCreationContract') {p.rules.forEach(checkRule);if(p.restoredFrom!==null&&!all.some(x=>x.id===p.restoredFrom&&x.kind===r.kind&&x.sequence<r.sequence))bad();}
    if(r.kind==='setUserOverride') {
      checkRule({...p.scope,materials:[]});
      if(p.rule)checkRule(p.rule);
      for(const x of p.supersedes)if(!all.some(a=>a.id===x&&a.kind===r.kind&&a.sequence<r.sequence&&canonical(JSON.parse(a.payload).scope)===canonical(p.scope)))bad();
      if(p.startRevisionId!==null&&!rows.revisions.some(x=>x.id===p.startRevisionId&&x.object_id===p.scope.documentIds[0]))bad();
      if(p.mode==='delegate-story-empty/v1'){
        const request=(rows.creation_requests??[]).find(x=>x.id===p.creationRequestId),intent=request&&JSON.parse(request.intent),prepared=intent?.prepared,version=(rows.creation_plan_versions??[]).find(v=>v.id===prepared?.planVersionId),link=(rows.story_route_plans??[]).find(l=>l.plan_id===version?.plan_id),target=prepared?.targets.find(t=>t.objectId===p.scope.documentIds[0]&&t.branchId===p.scope.branchId);
        if(request?.actor_id!==JSON.parse(r.actor).actorId||link?.kind!=='single'||!target||prepared.targets.length!==1||prepared.bindings.length||prepared.materials.length||prepared.starts.some(s=>s.revisionId!==null))bad();
      }
    }
    if(r.kind==='authorizeProduction') {
      checkRule({...p.scope,materials:p.materials});
      if(!(rows.production_authorizations??[]).some(a=>a.id===r.id&&a.payload===r.payload))bad();
      if(!p.materials.length){const version=(rows.creation_plan_versions??[]).find(v=>v.id===p.creation?.planVersionId),link=(rows.story_route_plans??[]).find(l=>l.plan_id===version?.plan_id);if(link?.kind!=='single'||p.creation.targetIds.length!==1)bad();}
    }
    if(r.kind==='revokeProductionAuthorization'&&!all.some(a=>a.id===p.authorizationId&&a.kind==='authorizeProduction'&&a.sequence<r.sequence))bad();
    if(r.kind==='setMemberPermissions'&&!(rows.review_members??[]).some(m=>m.actor_id===p.actorId))bad();
  }
  const sorted=[...all].sort((a,b)=>a.sequence-b.sequence);if(sorted.some((r,i)=>r.sequence!==i+1))bad();
  for(const a of rows.production_authorizations??[])if(!all.some(r=>r.id===a.id&&r.kind==='authorizeProduction'&&r.payload===a.payload))bad();
  for(const r of rows.control_conflicts??[]) {
    checkActor(JSON.parse(r.actor));validateControlCommand({projectId,commandId:r.id,type:r.kind,expectedVersion:r.expected_version,payload:JSON.parse(r.payload)});
    const receipt=commands.get(r.id);
    if(r.expected_version===r.actual_version||r.actual_version>all.length||receipt?.status!=='conflict'||receipt.conflictId!==r.id||receipt.actualVersion!==r.actual_version||receipt.expectedVersion!==r.expected_version)bad();
  }
  for(const e of rows.events.filter(e=>controlCommands.includes(e.type)))if(![...all,...(rows.control_conflicts??[])].some(r=>r.id===e.command_id))bad();
  // Historical snapshots retain references to real control facts, never a
  // detached token that becomes authority merely because a backup contains it.
  for(const row of rows.context_snapshots??[]) {
    const s=JSON.parse(row.payload),d=s.request.delegation;
    if(d.schema!=='project-control/v1')continue;
    validateDelegation(d);
    const contract=all.find(r=>r.id===d.contractId&&r.kind==='setCreationContract');
    if(!contract||d.projectId!==projectId||d.branchId!==row.branch_id||!rows.objects.some(o=>o.id===d.documentId&&o.kind==='Document'))bad();
    for(const id of d.overrideIds)if(!all.some(r=>r.id===id&&r.kind==='setUserOverride'&&applies(JSON.parse(r.payload).scope,d)))bad();
  }
  for(const row of rows.agent_candidates??[]) {
    const candidate=JSON.parse(row.payload),basis=candidate.basis;
    if(basis?.schema==='persistent-control/v1'&&!(rows.production_authorizations??[]).some(r=>r.id===basis.policy.authorizationId))bad();
  }
}
export function delegationFor(e) {
  return Object.fromEntries(['schema','projectId','branchId','documentId','responsibility','contractId','overrideIds','controlHash'].map(k=>[k,e[k]]));
}
export function validateDelegation(d) {
  exact(d,['schema','projectId','branchId','documentId','responsibility','contractId','overrideIds','controlHash']);
  if(d.schema!=='project-control/v1')fail('INVALID_CONTROL_BASIS');
  for(const k of ['projectId','branchId','documentId','contractId'])id(d[k]);name(d.responsibility);
  if(!Array.isArray(d.overrideIds)||d.overrideIds.length>1000||new Set(d.overrideIds).size!==d.overrideIds.length)fail('INVALID_CONTROL_BASIS');d.overrideIds.forEach(x=>id(x));
  if(!/^[a-f0-9]{64}$/.test(d.controlHash))fail('INVALID_CONTROL_BASIS');
}
export function validateCurrentDelegation(db,d) {
  validateDelegation(d);const current=effectiveControl(db,d);
  if(!current.allowed||canonical(delegationFor(current))!==canonical(d))fail('CONTROL_NOT_CURRENT');
  return current;
}
export function validateExecutionPolicy(p) {
  exact(p,['authorizationId','responsibility','executor']);id(p.authorizationId);name(p.responsibility);
  validateExecutor(p.executor);
}
function descendant(db,revisionId,rootId,documentId,seen=new Set()) {
  if(revisionId===rootId)return true;if(seen.has(revisionId))return false;seen.add(revisionId);
  const r=db.prepare('SELECT parents FROM revisions WHERE id=? AND object_id=?').get(revisionId,documentId);
  return !!r&&JSON.parse(r.parents).some(p=>descendant(db,p,rootId,documentId,seen));
}
export function authorizePersistentAgent(db,policy,b,s,tool) {
  assertDocumentGeneration(db,b.documentId,policy.authorizationId);
  validateExecutionPolicy(policy);
  const current=validateCurrentDelegation(db,s.request.delegation),d=s.request.delegation;
  if(d.projectId!==b.projectId||d.branchId!==b.branchId||d.documentId!==b.documentId||d.responsibility!==policy.responsibility)fail('CONTROL_SCOPE_MISMATCH');
  if(!current.rule.actions.includes(tool))fail('CONTROL_ACTION_DENIED');
  const row=db.prepare('SELECT * FROM production_authorizations WHERE id=?').get(policy.authorizationId);
  if(!row)fail('AUTHORIZATION_NOT_FOUND');const a=JSON.parse(row.payload);if(a.creation)assertProductionGenerationActive(db,a.creation.planVersionId);
  if(records(db).some(r=>r.kind==='revokeProductionAuthorization'&&r.payload.authorizationId===row.id))fail('AUTHORIZATION_REVOKED');
  const owner=JSON.parse(db.prepare('SELECT actor FROM control_records WHERE id=?').get(row.id).actor).actorId;
  const permissionHistory=records(db).filter(r=>r.kind==='setMemberPermissions'&&r.payload.actorId===owner);
  const permissions=permissionHistory.at(-1),issuedAt=records(db).find(r=>r.id===row.id).version;
  if((permissions&&['controlAgent','executeAgent'].some(a=>!permissions.payload.actions.includes(a)))||permissionHistory.some(r=>r.version>issuedAt&&['controlAgent','executeAgent'].some(a=>!r.payload.actions.includes(a))))fail('AUTHORIZATION_REVOKED');
  if(!db.prepare('SELECT actor_id FROM review_members WHERE actor_id=? AND active=1').get(owner))fail('AUTHORIZATION_REVOKED');
  if(a.expiresAt!==null&&a.expiresAt<=Date.now())fail('AUTHORIZATION_EXPIRED');
  if(s.request.schema==='context-request/v3'&&!a.creation)fail('CREATION_BINDING_NOT_AUTHORIZED');
  checkMediaExecution(db,a,b);
  if(a.creation&&s.request.creation?.authorizationId!==policy.authorizationId)fail('CREATION_BINDING_NOT_AUTHORIZED');
  const planContext=a.creation?checkCreationContext(db,a,b,s):null;
  if(!(planContext?(a.scope.documentIds.includes(b.documentId)&&planContext.target.branchId===d.branchId):applies(a.scope,d))||a.controlHashes.find(h=>h.documentId===b.documentId)?.controlHash!==d.controlHash)fail('AUTHORIZATION_SCOPE_MISMATCH');
  if(canonical(a.executor)!==canonical(policy.executor))fail('AUTHORIZATION_EXECUTOR_MISMATCH');
  if(s.inputBytes>a.limits.maxInputBytes)fail('AUTHORIZATION_INPUT_LIMIT');
  for(const m of s.materials.filter(m=>m.status==='included'))for(const source of [m.source,m.summarySource].filter(Boolean)) {
    for(const rules of [a.materials,current.rule.materials]) {
      const permit=rules.find(x=>x.documentId===source.documentId);
      if(a.creation&&source.projectId===b.projectId&&planContext.bindings.some(p=>p.objectId===source.documentId&&p.revisionId===source.revisionId&&p.contentHash===source.contentHash))continue;
      if(!permit||source.projectId!==b.projectId||!(permit.revisionId===source.revisionId||(permit.descendants&&a.derivation==='within-scope'&&descendant(db,source.revisionId,permit.revisionId,source.documentId))))fail('AUTHORIZATION_MATERIAL_SCOPE');
    }
  }
  return {basis:{schema:'persistent-control/v1',scope:structuredClone(b),policy:structuredClone(policy),controlHash:d.controlHash,
    historicalDelegationHash:hash(canonical(d))},current,authorization:a};
}
export function validatePersistentBasis(basis,b,s) {
  exact(basis,['schema','scope','policy','controlHash','historicalDelegationHash']);validateExecutionPolicy(basis.policy);validateDelegation(s.request.delegation);
  if(basis.schema!=='persistent-control/v1'||canonical(basis.scope)!==canonical(b)||basis.controlHash!==s.request.delegation.controlHash||basis.historicalDelegationHash!==hash(canonical(s.request.delegation)))fail('CONTROL_SCOPE_MISMATCH');
}
export function reserveExecution(db,c,attemptId,auth) {
  const cb=auth.basis.candidateBasis;
  if(cb.schema!=='persistent-control/v1')return;
  const a=JSON.parse(db.prepare('SELECT payload FROM production_authorizations WHERE id=?').get(cb.policy.authorizationId).payload);
  checkMediaGroupReservation(db,a);
  const rows=db.prepare('SELECT status FROM execution_dispatches WHERE authorization_id=?').all(cb.policy.authorizationId);
  if(rows.length>=a.limits.maxCalls)fail('CALL_CAP_EXHAUSTED');
  if(rows.filter(r=>['reserved','submitted','unknown','cancel_requested'].includes(r.status)).length>=a.limits.maxConcurrent)fail('CONCURRENCY_CAP_EXHAUSTED');
  const request={schema:'execution-submission/v1',attemptId,policy:cb.policy,controlHash:cb.controlHash,binding:cb.scope,inputHash:cb.scope.inputHash};
  const now=Date.now();
  db.prepare('INSERT INTO execution_dispatches VALUES (?,?,?,?,?,NULL,NULL,NULL,NULL)').run(attemptId,cb.policy.authorizationId,canonical(request),'reserved',now);
  db.prepare('INSERT INTO execution_dispatch_events(command_id,attempt_id,kind,payload,occurred_at) VALUES (?,?,?,?,?)').run(c.commandId,attemptId,'reserved',canonical({status:'reserved',request}),now);
}
