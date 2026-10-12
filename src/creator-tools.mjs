import { Core } from './core.mjs';
import { keys,fail,newId } from './contracts.mjs';
// The current Codex process is the creator tool. No inner model invocation,
// member credential, review host, provider executor or arbitrary query exists.
export function creatorTools({core,binding,policy}){
 binding=structuredClone(binding);let tools=core.agentTools(binding,policy);const q=(type,p={})=>core.query({projectId:binding.projectId,type,...p});
 return Object.freeze({call:async raw=>{
  keys(raw,['tool','arguments'],['tool','arguments'],'INVALID_TOOL_ARGUMENTS');
  if(['readContext','submitCandidate','candidateResult'].includes(raw.tool))return tools.call(raw);
  keys(raw.arguments,[],[],'INVALID_TOOL_ARGUMENTS');
  if(raw.tool==='continue'){
    tools.call({tool:'readContext',arguments:{}});
    const current=q('effectiveControl',{branchId:binding.branchId,documentId:binding.documentId,responsibility:policy.responsibility}),authorization=q('projectControl').authorizations.find(a=>a.id===policy.authorizationId)?.payload;
    if(!current.rule?.actions.includes('derive')||authorization?.derivation!=='within-scope')fail('CONTROL_DERIVATION_DENIED');
    const target=q('branchObject',{branchId:binding.branchId,objectId:binding.documentId});
    const permitted=permit=>{if(!permit)return false;if(permit.revisionId===target.head)return true;if(!permit.descendants)return false;const stack=[target.head],seen=new Set();while(stack.length){const id=stack.pop();if(seen.has(id))continue;seen.add(id);const r=q('revision',{revisionId:id});if(r.objectId!==binding.documentId)return false;if(id===permit.revisionId)return true;stack.push(...r.parentRevisionIds);}return false;};
    if(![current.rule.materials,authorization.materials].every(ms=>permitted(ms.find(m=>m.documentId===binding.documentId))))fail('AUTHORIZATION_MATERIAL_SCOPE');
    const previous=q('contextSnapshot',{snapshotId:binding.snapshotId}),request=structuredClone(previous.request);
    request.materials=request.materials.map(m=>m.reference.documentId===binding.documentId?{...m,baseline:'exploration',reference:{...m.reference,revisionId:target.head}}:m);
    const snapshot=core.execute({projectId:binding.projectId,commandId:newId(),type:'createContextSnapshot',expectedVersion:null,payload:request}),next={...binding,snapshotId:snapshot.snapshotId,inputHash:snapshot.inputHash,expectedHead:target.head},nextTools=core.agentTools(next,policy);
    const context=nextTools.call({tool:'readContext',arguments:{}});binding=next;tools=nextTools;return context;
  }
  if(raw.tool==='status'){let authorized=true,blocked=null;try{tools.call({tool:'readContext',arguments:{}});}catch(e){authorized=false;blocked=e.code;}const budget=authorized?core.creatorBudget(binding,policy):null;return {projectId:binding.projectId,documentId:binding.documentId,authorized,blocked,budget,writeBlocked:blocked??budget?.writeBlocked??null,control:q('effectiveControl',{branchId:binding.branchId,documentId:binding.documentId,responsibility:policy.responsibility}),authorization:q('projectControl').authorizations.find(a=>a.id===policy.authorizationId)??null,externalCallsEnabled:false};}
  if(raw.tool!=='mediaStatus')fail('TOOL_NOT_ALLOWED');
  tools.call({tool:'readContext',arguments:{}}); // Revalidate persistent scope on each read.
  if(raw.tool==='mediaStatus')return {reused:q('reusedMediaTargets',{branchId:binding.branchId}).filter(t=>t.basis.planId===binding.documentId),edits:q('editPlans',{branchId:binding.branchId}).filter(e=>e.planId===binding.documentId),externalCallsEnabled:false};
  fail('TOOL_NOT_ALLOWED');
 }});
}
export const openCreatorTools=({root,binding,policy})=>creatorTools({core:new Core(root),binding,policy});
