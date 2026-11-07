import {assertDocumentWritable} from './document-trash.mjs';
import {keys,id,name,fail,canonical} from './contracts.mjs';
const exact=(x,fs)=>keys(x,fs,fs,'INVALID_CREATION_AUTHORIZATION');
export function validateCreationAllowance(c){
 exact(c,['schema','planVersionId','targetIds','starts','bindingIds']);if(c.schema!=='creation-authorization/v1')fail('INVALID_CREATION_AUTHORIZATION');id(c.planVersionId);
 for(const key of ['targetIds','bindingIds'])if(!Array.isArray(c[key])||new Set(c[key]).size!==c[key].length||c[key].length>100)fail('INVALID_CREATION_AUTHORIZATION');c.targetIds.forEach(x=>name(x));c.bindingIds.forEach(x=>id(x));if(!c.targetIds.length||!Array.isArray(c.starts)||c.starts.length!==c.targetIds.length)fail('INVALID_CREATION_AUTHORIZATION');
 for(const s of c.starts){exact(s,['targetId','revisionId']);name(s.targetId);if(!c.targetIds.includes(s.targetId))fail('INVALID_CREATION_AUTHORIZATION');if(s.revisionId!==null)id(s.revisionId);}if(new Set(c.starts.map(s=>s.targetId)).size!==c.starts.length)fail('INVALID_CREATION_AUTHORIZATION');
}
export function creationTarget(db,authorization,documentId){
 const c=authorization.creation;validateCreationAllowance(c);const v=db.prepare('SELECT * FROM creation_plan_versions WHERE id=?').get(c.planVersionId);if(!v)fail('CREATION_PLAN_NOT_FOUND');const plan=JSON.parse(v.payload),targets=plan.targets.filter(t=>c.targetIds.includes(t.id)),t=targets.find(t=>t.objectId===documentId);
 const storyLinked=db.prepare('SELECT 1 FROM story_route_plans WHERE plan_id=?').get(v.plan_id);
 const foreignDirection=!storyLinked&&targets.some(t=>db.prepare('SELECT 1 FROM story_route_directions d JOIN story_routes r ON r.id=d.route_id WHERE d.object_id=? AND d.branch_id=? AND (r.is_default=0 OR r.home_branch_id<>?)').get(t.objectId,t.branchId,plan.branchId));
 if(!t||storyLinked&&targets.some(t=>t.role==='basis')||foreignDirection||new Set(targets.map(t=>t.objectId)).size!==targets.length||targets.length!==c.targetIds.length||plan.branchId!==authorization.scope.branchId||canonical(targets.map(t=>t.objectId).sort())!==canonical([...authorization.scope.documentIds].sort()))fail('CREATION_SCOPE_MISMATCH');
 return {version:v,plan,target:t};
}
// Only explicitly routed plans use the story contract's readonly basis role.
// Unlinked historical plans retain their original authorization interpretation,
// including after migration, without gaining write access to a new story route.
export function validateCreationAuthorizationFacts(rows){
 for(const row of rows.production_authorizations??[]){
  const allowance=JSON.parse(row.payload).creation;if(!allowance)continue;
  const version=(rows.creation_plan_versions??[]).find(v=>v.id===allowance.planVersionId),targets=version&&JSON.parse(version.payload).targets;
  const storyLinked=(rows.story_route_plans??[]).some(link=>link.plan_id===version?.plan_id);
  const selected=targets?.filter(t=>allowance.targetIds.includes(t.id)),foreignDirection=!storyLinked&&selected?.some(t=>(rows.story_route_directions??[]).some(d=>d.object_id===t.objectId&&d.branch_id===t.branchId&&(rows.story_routes??[]).some(r=>r.id===d.route_id&&(!r.is_default||r.home_branch_id!==version.branch_id))));
  if(!targets||storyLinked&&selected.some(t=>t.role==='basis')||foreignDirection)fail('CREATION_PLAN_RELATION_MISMATCH');
 }
}
export function checkCreationAllowance(db,a){
 const frozen=db.prepare('SELECT payload FROM creation_plan_versions WHERE id=?').get(a.creation.planVersionId);if(frozen)for(const t of JSON.parse(frozen.payload).targets)assertDocumentWritable(db,t.objectId);
 for(const documentId of a.scope.documentIds){const {target:t}=creationTarget(db,a,documentId),start=a.creation.starts.find(s=>s.targetId===t.id);const st=db.prepare('SELECT head FROM branch_objects WHERE branch_id=? AND object_id=?').get(t.branchId,t.objectId);if((st?.head??null)!==start.revisionId)fail('REDELEGATION_START_REQUIRED');}
 const ids=a.creation.bindingIds;for(const bindingId of ids){const b=db.prepare('SELECT * FROM creation_plan_bindings WHERE id=?').get(bindingId),v=db.prepare('SELECT plan_id FROM creation_plan_versions WHERE id=?').get(a.creation.planVersionId);if(!b||b.plan_id!==v.plan_id)fail('CREATION_BINDING_NOT_AUTHORIZED');const p=JSON.parse(b.payload);if(!a.materials.some(m=>m.documentId===p.objectId&&m.revisionId===p.revisionId))fail('AUTHORIZATION_MATERIAL_SCOPE');}
}
export function validateCreationContextSpec(x){exact(x,['authorizationId','planVersionId','targetId','bindingIds']);id(x.authorizationId);id(x.planVersionId);name(x.targetId);if(!Array.isArray(x.bindingIds)||new Set(x.bindingIds).size!==x.bindingIds.length)fail('CREATION_BINDING_NOT_AUTHORIZED');x.bindingIds.forEach(x=>id(x));
}
export function checkCreationContext(db,a,b,s){
 const x=s.request.creation;validateCreationContextSpec(x);
 const {version,plan,target}=creationTarget(db,a,b.documentId);if(x.planVersionId!==version.id||x.targetId!==target.id||b.branchId!==target.branchId||b.expectedHead!==a.creation.starts.find(s=>s.targetId===target.id).revisionId)fail('CREATION_SCOPE_MISMATCH');
 const allowed=new Set(),visit=id=>{const t=plan.targets.find(t=>t.id===id);if(!t)fail('CREATION_TARGET_NOT_FOUND');for(const dep of t.dependsOn)if(!allowed.has(dep)){allowed.add(dep);visit(dep);}};visit(target.id);allowed.add(target.id);
 const bindings=x.bindingIds.map(bindingId=>{const r=db.prepare('SELECT * FROM creation_plan_bindings WHERE id=?').get(bindingId);if(!r||r.plan_id!==version.plan_id||!allowed.has(r.target_id))fail('CREATION_BINDING_NOT_AUTHORIZED');const p=JSON.parse(r.payload);if(!a.creation.bindingIds.includes(bindingId)&&!(p.origin==='automatic'&&p.authorizationId===x.authorizationId))fail('CREATION_BINDING_NOT_AUTHORIZED');return p;});
 // A replaced task binding withdraws its old consumer chain, even when an
 // older exact Revision remains a readable historical reference.
 const inspected=new Set(),visitBinding=(bindingId)=>{if(inspected.has(bindingId))return;inspected.add(bindingId);const row=db.prepare('SELECT * FROM creation_plan_bindings WHERE id=?').get(bindingId),p=row&&JSON.parse(row.payload);if(!row||row.plan_id!==version.plan_id)fail('CREATION_BINDING_NOT_AUTHORIZED');if(row.target_id===target.id)return;if(row.target_id!==target.id){const latest=db.prepare('SELECT b.id FROM creation_plan_bindings b JOIN events e ON e.command_id=b.id WHERE b.plan_id=? AND b.target_id=? ORDER BY e.sequence DESC LIMIT 1').get(row.plan_id,row.target_id);if(latest?.id!==row.id)fail('CREATION_BINDING_SUPERSEDED');}if(p.origin==='automatic'){const c=db.prepare('SELECT snapshot_id FROM agent_candidates WHERE id=?').get(p.candidateId),snapshot=c&&db.prepare('SELECT payload FROM context_snapshots WHERE id=?').get(c.snapshot_id),prior=snapshot&&JSON.parse(snapshot.payload).request.creation;if(prior)for(const id of prior.bindingIds){const parent=db.prepare('SELECT target_id FROM creation_plan_bindings WHERE id=?').get(id);if(parent?.target_id!==prior.targetId)visitBinding(id);}}};x.bindingIds.forEach(visitBinding);
 for(const m of s.materials.filter(m=>m.status==='included'))for(const source of [m.source,m.summarySource].filter(Boolean))if(!bindings.some(p=>p.objectId===source.documentId&&p.revisionId===source.revisionId&&p.contentHash===source.contentHash))fail('CREATION_BINDING_NOT_AUTHORIZED');
 return {target,bindings};
}
