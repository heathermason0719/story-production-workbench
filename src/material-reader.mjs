import {fail} from './contracts.mjs';
import {materialSources} from './material-sources.mjs';
import {materialStatus,sameMaterialRequirement} from './material-source.mjs';

// One read-time semantic view of original domain facts. Independent reads are
// not a transaction; writes still revalidate their own exact references.
export function createMaterialReader(core,{sources=materialSources(),taskSelection=(e,reference,port)=>{if(!port.taskUse)return {status:'unsupported',uses:[]};const rows=core.query({projectId:e.projectId,type:'mediaUses',branchId:e.branchId});return {status:'supported',uses:rows.filter(r=>r.intent.objectId===reference.objectId&&r.intent.revisionId===reference.revisionId).map(r=>({useId:r.requestId,...r.intent,current:rows.filter(x=>x.intent.requestId===r.intent.requestId&&x.intent.requirementId===r.intent.requirementId).at(-1)?.requestId===r.requestId}))};}}={}){
 const query=e=>(type,args={})=>core.query({projectId:e.projectId,type,...args});
 function registrations(e,{metadataOnly=false}={}){const base=query(e),q=metadataOnly?(type,args)=>base(type,{...args,metadataOnly:true}):base,seen=new Set();return sources.sources.flatMap(port=>port.list(q,e.branchId).map(t=>{if(seen.has(t.objectId))fail('MATERIAL_TARGET_AMBIGUOUS');seen.add(t.objectId);if(!['image','video','audio'].includes(port.medium(t.basis)))fail('MATERIAL_MEDIUM_UNSUPPORTED');if(t.basis.projectId!==e.projectId||t.basis.branchId!==e.branchId)fail('MATERIAL_SCOPE_MISMATCH');return {...t,sourceId:port.id,source:port.source,medium:port.medium(t.basis),port};}));}
 function candidate(e,t,c,edits){
  const q=query(e),revision=q('revision',{revisionId:c.revisionId});if(revision.objectId!==t.objectId)fail('EDIT_REFERENCE_MISMATCH');
  const reference={objectId:t.objectId,revisionId:revision.revisionId,contentHash:revision.contentHash},manifest=t.port.manifest(t,c,revision),material={reference,revisionId:revision.revisionId,basis:t.basis,manifest};
  const status=materialStatus(material,{state:objectId=>q('branchObject',{branchId:e.branchId,objectId}),revision:revisionId=>q('revision',{revisionId}),bytes:()=>t.port.bytes(q,material)});
  const decisions=q('reviewHistory',{branchId:e.branchId,objectId:t.objectId}).filter(d=>d.revisionId===revision.revisionId),latest=decisions.filter(d=>['approveRevision','rejectRevision'].includes(d.action)).at(-1);
  return {objectId:t.objectId,revisionId:revision.revisionId,name:q('object',{objectId:t.objectId}).name,medium:t.medium,source:t.source,sourceId:t.sourceId,basis:t.basis,origin:c.origin??null,manifest,
   contentHash:revision.contentHash,parents:revision.parentRevisionIds,inputs:revision.inputs,author:revision.author,state:t.state,...status,review:latest?.action==='rejectRevision'?'rejected':latest?'approved':'pending',decisions,
   taskSelection:taskSelection(e,reference,t.port),usedBy:edits.flatMap(edit=>edit.versions.filter(v=>[...v.proposal.clips,...v.proposal.sounds].some(x=>x.material?.objectId===t.objectId&&x.material?.revisionId===revision.revisionId)).map(v=>({objectId:edit.objectId,revisionId:v.revisionId,name:edit.name,adopted:edit.state.selection===v.revisionId})))};
 }
 function requirement(e,scope){const matches=registrations(e).filter(t=>sameMaterialRequirement(t.basis,scope)),edits=query(e)('editPlans',{branchId:e.branchId});return {targets:matches.filter(t=>t.basis.planRevisionId===scope.planRevisionId),candidates:matches.flatMap(t=>t.candidates.filter(c=>c.revisionId).map(c=>({...candidate(e,t,c,edits),exactPlan:t.basis.planRevisionId===scope.planRevisionId})))};}
 function bytes(e,reference){const t=registrations(e).find(t=>t.objectId===reference.objectId),c=t?.candidates.find(c=>c.revisionId===reference.revisionId);if(!t||!c)fail('MEDIA_REQUIREMENT_SCOPE');const material=candidate(e,t,c,[]);if(!material.readable)fail('MEDIA_NOT_READABLE',{issues:material.issues});return t.port.bytes(query(e),{...material,reference});}
 return Object.freeze({registrations,requirement,bytes});
}
