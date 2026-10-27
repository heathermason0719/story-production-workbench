import {Core} from './core.mjs';
import {canonical,fail,hash,id,keys} from './contracts.mjs';

const error='INVALID_SCREENPLAY_OUTPUT';
function access(core,entry){
 if(!entry||!core?.queryForMember)fail(error);
 for(const field of ['projectId','branchId','actorId'])id(entry[field],error);
 // members is the application's trusted host configuration, never request data.
 // Inspect the existing credential; this interface never creates a session.
 const host=new Core(core.root,{members:entry.members,confirm:()=>{fail('READ_ONLY_INTERFACE');}});
 if(host.inspectReviewSession(entry.projectId,entry.session).actorId!==entry.actorId)fail('SCREENPLAY_MEMBER_MISMATCH');
 const query=(type,args={})=>core.queryForMember({projectId:entry.projectId,type,...args},entry.session);
 const project=query('project'),branch=query('branch',{branchId:entry.branchId});
 return {query,project,branch};
}
function exactVersion(plan,versionId,branchId){
 const version=plan.versions.find(v=>v.id===versionId);
 if(!version||version.plan_id!==plan.planId||version.branch_id!==branchId||version.payload.planId!==plan.planId||version.payload.branchId!==branchId)fail('SCREENPLAY_PLAN_SCOPE_MISMATCH');
 if(hash(canonical(version.payload))!==version.payload_hash)fail('CREATION_PLAN_CORRUPT');
 return version;
}
function exactRevision(query,reference){
 const revision=query('revision',{revisionId:reference.revisionId});
 if(revision.objectId!==reference.objectId||revision.contentHash!==reference.contentHash)fail('SCREENPLAY_REFERENCE_MISMATCH');
 if(hash(canonical(revision.content))!==revision.contentHash)fail('SCREENPLAY_REFERENCE_MISMATCH');
 return revision;
}
function textRevision(query,reference){
 const revision=exactRevision(query,reference);if(revision.content.schema!=='text/v1'||typeof revision.content.text!=='string')fail('SCREENPLAY_TEXT_REQUIRED');return revision;
}
function issueState(issue){
 const latest=issue.actions.at(-1),status=latest?.action==='resolve'?'resolved':latest?.action==='defer'?'deferred':latest?.action==='request-revision'?'revision-requested':'open';
 return {...issue,status,resolved:status==='resolved'};
}
function selectionBasis(query,plan,binding,target){
 if(binding.origin==='human'){
  if(binding.authorizationId!==null||binding.candidateId!==null)fail('SCREENPLAY_BINDING_MISMATCH');
  return {kind:'explicit-human-selection',actorId:binding.actorId,bindingId:binding.bindingId};
 }
 if(binding.origin!=='automatic')fail('SCREENPLAY_BINDING_MISMATCH');
 const controls=query('projectControl'),authorization=controls.authorizations.find(a=>a.id===binding.authorizationId),candidate=query('agentCandidate',{candidateId:binding.candidateId});
 const allowance=authorization?.payload.creation,version=plan.versions.find(v=>v.id===allowance?.planVersionId),authorizedTarget=version?.payload.targets.find(t=>t.id===target.id);
 if(!authorization||version?.plan_id!==plan.planId||authorization.payload.scope.branchId!==plan.branchId||!authorization.payload.scope.documentIds.includes(binding.objectId)||!allowance.targetIds.includes(target.id)||authorizedTarget?.objectId!==binding.objectId||authorizedTarget.branchId!==binding.branchId||candidate.status!=='accepted'||candidate.revisionId!==binding.revisionId||candidate.basis.policy?.authorizationId!==binding.authorizationId)fail('SCREENPLAY_AUTHORIZATION_MISMATCH');
 return {kind:'creation-authorization',authorization,candidateId:binding.candidateId,revocations:controls.history.filter(r=>r.kind==='revokeProductionAuthorization'&&r.payload.authorizationId===binding.authorizationId)};
}
function selectedOutput(query,entry,plan,binding){
 const version=exactVersion(plan,binding.planVersionId,entry.branchId),target=version.payload.targets.find(t=>t.id===binding.targetId);
 if(!target||!target.output||target.role!=='script'||target.objectId!==binding.objectId||target.branchId!==binding.branchId||target.episodeId!==binding.episodeId||binding.planId!==plan.planId)fail('SCREENPLAY_BINDING_MISMATCH');
 const revision=textRevision(query,binding),workspace=query('workspaceDocument',{branchId:entry.branchId,objectId:target.objectId}),direction=workspace.directions.find(d=>d.branchId===binding.branchId);
 if(!direction||(revision.branchId!==binding.branchId&&direction.sourceRevisionId!==revision.revisionId))fail('SCREENPLAY_DIRECTION_MISMATCH');
 const state=query('branchObject',{branchId:binding.branchId,objectId:binding.objectId}),decisions=query('reviewHistory',{branchId:binding.branchId,objectId:binding.objectId}).filter(d=>d.revisionId===binding.revisionId),selectionHistory=query('selectionHistory',{branchId:binding.branchId,objectId:binding.objectId}),lastReview=decisions.filter(d=>['approveRevision','rejectRevision'].includes(d.action)).at(-1);
 const issues=plan.issues.filter(i=>i.targetId===target.id&&i.revisionId===binding.revisionId).map(issueState);
 return {status:'available',targetId:target.id,planVersionId:version.id,
  reference:{projectId:entry.projectId,objectId:binding.objectId,revisionId:binding.revisionId,contentHash:revision.contentHash,textHash:hash(revision.content.text)},
  text:revision.content.text,contentSchema:revision.content.schema,inputs:revision.inputs,parents:revision.parentRevisionIds,author:revision.author,
  scope:{homeBranchId:entry.branchId,branchId:binding.branchId,episodeId:binding.episodeId,purpose:target.role},
  direction:{branchId:direction.branchId,sourceRevisionId:direction.sourceRevisionId,name:direction.name},
  currentOrganization:{document:workspace.document,episode:workspace.episode},
  taskSelection:{...binding,permissionBasis:selectionBasis(query,plan,binding,target)},
  humanReview:{recognition:lastReview?.action==='rejectRevision'?'rejected':lastReview?'approved':'pending',decisions,selection:state.selection,selected:state.selection===binding.revisionId,selectionVersion:state.selectionVersion,selectionDecisionId:state.decisionId,selectionHistory},
  issues,unresolvedIssues:issues.filter(i=>!i.resolved),resolvedIssues:issues.filter(i=>i.resolved)};
}

// A projection of original immutable plan/binding/Revision facts. Current names,
// organization and human review are observations, never rewritten frozen scope.
// Returning readable text grants no conversion, production or adoption authority.
export function readScreenplayOutput(input){
 keys(input,['core','entry','planId','planVersionId','bindingIds'],['core','entry','planId'],error);
 const {core,entry,planId,planVersionId,bindingIds}=input;id(planId,error);if(planVersionId!==undefined)id(planVersionId,error);
 if(bindingIds!==undefined){if(!Array.isArray(bindingIds)||!bindingIds.length||bindingIds.length>100||new Set(bindingIds).size!==bindingIds.length)fail(error);bindingIds.forEach(b=>id(b,error));}
 const {query,project,branch}=access(core,entry),plan=query('creationPlan',{planId});if(plan.branchId!==entry.branchId)fail('SCREENPLAY_PLAN_SCOPE_MISMATCH');
 const version=exactVersion(plan,planVersionId??plan.planVersionId,entry.branchId),targets=version.payload.targets.filter(t=>t.output&&t.role==='script');
 let outputs;
 if(bindingIds!==undefined){outputs=bindingIds.map(bindingId=>{const binding=plan.bindings.find(b=>b.bindingId===bindingId);if(!binding||(planVersionId!==undefined&&binding.planVersionId!==version.id))fail('SCREENPLAY_BINDING_NOT_FOUND');return selectedOutput(query,entry,plan,binding);});}
 else outputs=targets.map(target=>{
  const binding=plan.bindings.filter(b=>b.targetId===target.id&&b.objectId===target.objectId&&b.branchId===target.branchId&&b.episodeId===target.episodeId&&(planVersionId===undefined||b.planVersionId===version.id)).at(-1);
  return binding?selectedOutput(query,entry,plan,binding):{status:'missing',targetId:target.id,planVersionId:version.id,scope:{homeBranchId:entry.branchId,branchId:target.branchId,episodeId:target.episodeId,purpose:target.role},reason:'NO_SELECTED_RESULT'};
 });
 return {schema:'screenplay-output/v1',project,branchId:branch.branchId,planId,planVersionId:version.id,planVersion:version.version,title:version.payload.title,instruction:version.payload.instruction,outputs,
  issues:plan.issues.map(issueState),complete:outputs.length>0&&outputs.every(o=>o.status==='available'),authority:{readOnly:true,production:false,adoption:false}};
}

// Sources are confined to one selected screenplay and its exact input closure.
// A later head or an unrelated project Revision is never an implicit fallback.
export function readScreenplaySource(input){
 keys(input,['core','entry','planId','bindingId','reference','range'],['core','entry','planId','bindingId','reference'],error);
 const {core,entry,planId,bindingId,reference,range}=input;id(bindingId,error);keys(reference,['objectId','revisionId','contentHash'],['objectId','revisionId','contentHash'],error);id(reference.objectId,error);id(reference.revisionId,error);if(typeof reference.contentHash!=='string'||!/^[a-f0-9]{64}$/.test(reference.contentHash))fail(error);
 const result=readScreenplayOutput({core,entry,planId,bindingIds:[bindingId]}),output=result.outputs[0],query=(type,args)=>core.queryForMember({projectId:entry.projectId,type,...args},entry.session);
 const queue=[output.reference],seen=new Set();let revision=null;
 while(queue.length){const ref=queue.shift(),key=ref.objectId+'/'+ref.revisionId;if(seen.has(key))continue;seen.add(key);if(seen.size>1000)fail('SCREENPLAY_SOURCE_LIMIT');const r=exactRevision(query,ref);
  if(ref.objectId===reference.objectId&&ref.revisionId===reference.revisionId){if(ref.contentHash!==reference.contentHash)fail('SCREENPLAY_REFERENCE_MISMATCH');if(r.content.schema!=='text/v1'||typeof r.content.text!=='string')fail('SCREENPLAY_TEXT_REQUIRED');revision=r;break;}queue.push(...r.inputs);
 }
 if(!revision)fail('SCREENPLAY_SOURCE_NOT_ALLOWED');
 const points=Array.from(revision.content.text);let start=0,end=points.length;
 if(range!==undefined){keys(range,['start','end','text'],['start','end'],error);({start,end}=range);if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start||end>points.length)fail('INVALID_SOURCE_RANGE');}
 const text=points.slice(start,end).join('');if(range?.text!==undefined&&range.text!==text)fail('SCREENPLAY_SOURCE_TEXT_MISMATCH');
 const object=query('object',{objectId:reference.objectId}),document=object.kind==='Document'?query('document',{objectId:reference.objectId}):null;
 return {schema:'screenplay-source/v1',projectId:entry.projectId,planId,bindingId,screenplayScope:output.scope,reference,rangeUnit:'unicode-code-point',start,end,text,textHash:hash(text),inputs:revision.inputs,source:document?{documentId:reference.objectId,documentVersion:document.version,revisionId:reference.revisionId,contentHash:reference.contentHash,start,end,text}:null,currentOrganization:{object,document}};
}
