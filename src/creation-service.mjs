import {canonical,hash,keys,id,name,fail} from './contracts.mjs';
import {creatorCommandId} from './controlled-creator.mjs';
import {captureNoteSource} from './note-source.mjs';
import {currentMemberActions} from './workspace-policy.mjs';
const rawInputs=xs=>xs.map(({objectId,revisionId,role})=>({objectId,revisionId,role}));
export function createCreationService({core,notes,beforeReplace}){
 const query=(e,type,p={})=>core.query({projectId:e.projectId,type,...p});
 const command=(e,type,payload,commandId)=>({projectId:e.projectId,type,payload,commandId,expectedVersion:null});
 const edit=(e,type,payload,key)=>core.executeHumanRevision(command(e,type,payload,key),e.session);
 const allow=(e,a)=>{if(!currentMemberActions(core,e).includes(a))fail('ACTION_NOT_ALLOWED');};
 const journal=(e,input)=>{const r=query(e,'creationRequest',{commandId:input.commandId});if(r&&(r.actorId!==e.actorId||r.branchId!==e.branchId||canonical(r.intent.request??r.intent)!==canonical(input)))fail('IDEMPOTENCY_CONFLICT');return r;};
 const begin=(e,input,capture)=>{edit(e,'recordCreationRequest',{branchId:e.branchId,intent:canonical(capture?{request:input,capture}:input)},input.commandId);};
 const resultFor=(e,key)=>{let after=0;for(;;){const es=query(e,'events',{after,limit:200}),found=es.find(x=>x.commandId===key);if(found)return found.result;if(es.length<200)return null;after=es.at(-1).sequence;}};
 const exactRevision=(e,r)=>{keys(r,['objectId','revisionId','branchId'],['objectId','revisionId','branchId'],'INVALID_CREATION_SOURCE');id(r.objectId);id(r.revisionId);id(r.branchId);const revision=query(e,'revision',{revisionId:r.revisionId});if(revision.objectId!==r.objectId||revision.content.schema!=='text/v1')fail('CREATION_SOURCE_MISMATCH');const d=core.queryForMember({projectId:e.projectId,type:'workspaceDocument',branchId:e.branchId,objectId:r.objectId},e.session);if(!d.directions.some(d=>d.branchId===r.branchId))fail('CREATION_DIRECTION_MISMATCH');return revision;};
 async function preview(e,source){
  if(source.kind==='idea'){
   keys(source,['kind','text'],['kind','text']);if(typeof source.text!=='string'||!source.text.trim()||Buffer.byteLength(source.text)>65536)fail('INVALID_CREATION_SOURCE');return {text:source.text,source:{kind:'idea',identity:'creator-input',originHash:hash(source.text),start:0,length:Array.from(source.text).length,selectedHash:hash(source.text),rangeUnit:'unicode-code-point'}};
  }
  if(source.kind==='discussion'){
   keys(source,['kind','objectId','threadId','turnId','selection'],['kind','objectId','threadId','turnId']);const d=core.discussionHost().read({projectId:e.projectId,branchId:e.branchId,objectId:source.objectId,threadId:source.threadId},e.session),turn=d.turns.find(t=>t.turnId===source.turnId);if(!turn)fail('CREATION_SOURCE_UNAVAILABLE');const captured=captureNoteSource(turn,{projectId:e.projectId,objectId:source.objectId,threadId:source.threadId,turnId:source.turnId},source.selection);return {text:captured.text,source:{kind:'discussion',identity:source.threadId+'/'+source.turnId,originHash:captured.source.hash,start:captured.source.range?.start??0,length:captured.source.range?captured.source.range.end-captured.source.range.start:Array.from(captured.text).length,selectedHash:hash(captured.text),rangeUnit:captured.source.range?'utf16-visible':'unicode-code-point'}};
  }
  if(source.kind==='note'){
   keys(source,['kind','id','revision','start','length'],['kind','id','revision','start','length']);if(!notes?.captureForCreation)fail('NOTES_NOT_AVAILABLE');return notes.captureForCreation(e,source);
  }
  fail('INVALID_CREATION_SOURCE');
 }
 function read(e,planId){
  const p=query(e,'creationPlan',{planId});if(p.branchId!==e.branchId)fail('CREATION_SCOPE_MISMATCH');
  const docs=new Map(),activations=query(e,'projectControl').authorizations.filter(a=>a.payload.creation&&p.versions.some(v=>v.id===a.payload.creation.planVersionId)),executions=p.executions.map(x=>({...x,run:query(e,'executionRun',{runId:x.run_id})}));
  const usage=activations.map(a=>{const attempts=executions.filter(x=>x.authorization_id===a.id).flatMap(x=>x.run.workItems.flatMap(w=>w.attempts)).filter(a=>a.runtime);return {authorizationId:a.id,maxCalls:a.payload.limits.maxCalls,used:attempts.length,unknown:attempts.filter(a=>['unknown','cancel_requested'].includes(a.runtime.status)).length};});
  return {...p,activations,usage,executions,targets:p.targets.map(t=>{const binding=p.bindings.filter(b=>b.targetId===t.id&&b.objectId===t.objectId&&b.branchId===t.branchId).at(-1)??null,document=query(e,'document',{objectId:t.objectId}),state=query(e,'branchObject',{branchId:t.branchId,objectId:t.objectId});if(!docs.has(t.objectId))docs.set(t.objectId,core.queryForMember({projectId:e.projectId,type:'workspaceDocument',branchId:e.branchId,objectId:t.objectId},e.session));const revisions=binding?[docs.get(t.objectId).revisions.find(r=>r.revisionId===binding.revisionId)??query(e,'revision',{revisionId:binding.revisionId})]:[];const activation=activations.filter(a=>a.payload.creation.targetIds.includes(t.id)).at(-1),execution=executions.filter(x=>x.target_id===t.id&&(!activation||x.authorization_id===activation.id)).at(-1),work=execution?.run.workItems[0],attempt=work?.attempts.at(-1),control=activation?query(e,'effectiveControl',{branchId:t.branchId,documentId:t.objectId,responsibility:'writing'}):null,executionState=activation&&activation.payload.controlHashes.find(h=>h.documentId===t.objectId)?.controlHash!==control.controlHash?'paused':attempt?.runtime?.status??work?.status??null;const pendingGeneration=!!activation&&control.allowed&&activation.payload.controlHashes.find(h=>h.documentId===t.objectId)?.controlHash===control.controlHash&&binding?.authorizationId!==activation.id;const affected=binding?.origin==='automatic'&&t.dependsOn.some(id=>{const dep=p.targets.find(d=>d.id===id),latest=p.bindings.filter(b=>b.targetId===id&&b.objectId===dep?.objectId&&b.branchId===dep?.branchId).at(-1);return latest&&!revisions[0]?.inputs.some(i=>i.objectId===latest.objectId&&i.revisionId===latest.revisionId);});return {...t,executionState,pendingGeneration,affected,name:document.name,binding,revision:revisions[0]??null,currentHead:state.head,humanSelection:state.selection,reviews:binding?query(e,'reviewHistory',{branchId:t.branchId,objectId:t.objectId}).filter(r=>r.revisionId===binding.revisionId):[],needs: t.dependsOn.filter(d=>!p.bindings.some(b=>b.targetId===d))};})};
 }
 async function invoke(method,p,e){
  if(p?.projectId!==e.projectId)fail('PROJECT_NOT_ALLOWED');core.queryForMember({projectId:e.projectId,type:'project'},e.session);
  if(method==='listCreationPlans'){keys(p,['projectId'],['projectId']);return query(e,'creationPlans',{branchId:e.branchId});}
  if(method==='readCreationPlan'){keys(p,['projectId','planId'],['projectId','planId']);return read(e,p.planId);}
  if(method==='previewCreationSource'){allow(e,'edit');keys(p,['projectId','source'],['projectId','source']);const value=await preview(e,p.source);return {...value,previewHash:hash(canonical(value))};}
  if(method==='transferCreationSource'){
   allow(e,'createWriting');allow(e,'edit');keys(p,['projectId','commandId','source','previewHash','name','purpose','episodeId'],['projectId','commandId','source','previewHash','name','purpose','episodeId']);id(p.commandId);name(p.name);const original=journal(e,p);
   const transferredId=creatorCommandId(p.commandId,'transfer');let after=0;for(;;){const events=query(e,'events',{after,limit:200}),found=events.find(x=>x.commandId===transferredId);if(found)return found.result;if(events.length<200)break;after=events.at(-1).sequence;}
   const captured=original?.intent.capture??await preview(e,p.source);if(hash(canonical(captured))!==p.previewHash)fail('CREATION_SOURCE_CHANGED');
   // Complete intent is frozen before child writes; each completed child keeps
   // its receipt. A partial transfer never changes request identity or content.
   begin(e,p,captured);const key=part=>creatorCommandId(p.commandId,part),document=core.executeHumanOrganization(command(e,'createDocument',{name:p.name,purpose:p.purpose,episodeId:p.episodeId},key('document')),e.session);
   edit(e,'saveDraft',{homeBranchId:e.branchId,branchId:e.branchId,objectId:document.objectId,baseRevisionId:null,expectedDraftVersion:0,text:captured.text,inputs:[]},key('draft'));
   const retained=edit(e,'saveDraftVersion',{homeBranchId:e.branchId,branchId:e.branchId,objectId:document.objectId,expectedDraftVersion:1},key('version'));
   return edit(e,'recordCreationTransfer',{revisionId:retained.revisionId,source:captured.source},transferredId);
  }
  if(method==='organizeCreation'){
   allow(e,'createWriting');allow(e,'edit');const fields=['projectId','commandId','title','instruction','basis','episodeIds','output','existing'];keys(p,fields,fields);id(p.commandId);name(p.title);if(typeof p.instruction!=='string'||!p.instruction.trim()||Buffer.byteLength(p.instruction)>8192||!['outline','script'].includes(p.output))fail('INVALID_CREATION_PLAN');
   journal(e,p);exactRevision(e,p.basis);if(!Array.isArray(p.episodeIds)||p.episodeIds.length>40||new Set(p.episodeIds).size!==p.episodeIds.length||!Array.isArray(p.existing))fail('INVALID_CREATION_PLAN');for(const episodeId of p.episodeIds)query(e,'episode',{objectId:episodeId});
   const scopes=p.episodeIds.length?p.episodeIds:[null],slots=new Set();for(const x of p.existing){keys(x,['episodeId','role','objectId','revisionId','branchId'],['episodeId','role','objectId','revisionId','branchId']);if(!scopes.includes(x.episodeId)||!['outline','script'].includes(x.role))fail('CREATION_SCOPE_MISMATCH');exactRevision(e,{objectId:x.objectId,revisionId:x.revisionId,branchId:x.branchId});const doc=query(e,'document',{objectId:x.objectId});if(doc.episodeId!==x.episodeId)fail('CREATION_SCOPE_MISMATCH');const slot=canonical([x.episodeId,x.role]);if(slots.has(slot))fail('AMBIGUOUS_CREATION_TARGET');slots.add(slot);}
   begin(e,p);const key=part=>creatorCommandId(p.commandId,part),targets=[{id:'basis',objectId:p.basis.objectId,branchId:p.basis.branchId,episodeId:query(e,'document',{objectId:p.basis.objectId}).episodeId,role:'basis',dependsOn:[],output:false,instruction:'使用创作者明确选择的准确依据。'}],selected=[{targetId:'basis',...p.basis}];let previous=null;
   for(const [i,episodeId] of scopes.entries()){
    const label=episodeId?query(e,'episode',{objectId:episodeId}).name:'本片';let outline=null;
    for(const role of p.output==='outline'?['outline']:['outline','script']){
     const slot=String(i+1)+'-'+role,existing=p.existing.find(x=>x.episodeId===episodeId&&x.role===role),objectId=existing?.objectId??core.executeHumanOrganization(command(e,'createDocument',{name:label+' · '+(role==='outline'?'分集大纲':'剧本'),purpose:role,episodeId},key(slot)),e.session).objectId;
     const dependsOn=[role==='script'?outline:'basis',...(previous?[previous]:[])];targets.push({id:slot,objectId,branchId:existing?.branchId??e.branchId,episodeId,role,dependsOn:[...new Set(dependsOn)],output:role===p.output,instruction:p.instruction+'\n本项交付：'+label+'的'+(role==='outline'?'完整大纲':'完整剧本')+'。忠实于明确依据与相邻成果；歧义保留说明，不代签人工认可。'});if(existing)selected.push({targetId:slot,...existing});if(role==='outline')outline=slot;else previous=slot;
    }
   }
   const saved=edit(e,'saveCreationPlan',{planId:key('plan'),branchId:e.branchId,expectedPlanVersion:0,title:p.title,instruction:p.instruction,targets},key('plan'));
   for(const x of selected)edit(e,'bindCreationResult',{planId:saved.planId,expectedPlanVersion:1,targetId:x.targetId,revisionId:x.revisionId,origin:'human',reason:x.targetId==='basis'?'创作者明确选择本次依据':'明确复用已有稿，跳过生成',authorizationId:null,candidateId:null,replaces:null},key('bind-'+x.targetId));
   return {planId:saved.planId,planVersionId:saved.planVersionId};
  }
  if(method==='attachCreationResult'){
   allow(e,'edit');const fields=['projectId','commandId','planId','expectedPlanVersion','targetId','reference'];keys(p,fields,fields);journal(e,p);const completed=resultFor(e,creatorCommandId(p.commandId,'binding'));if(completed)return completed;const original=read(e,p.planId);if(original.version!==p.expectedPlanVersion&&!query(e,'creationRequest',{commandId:p.commandId}))fail('CREATION_PLAN_CONFLICT');const t=original.targets.find(t=>t.id===p.targetId);if(!t||t.objectId!==p.reference.objectId)fail('CREATION_SCOPE_MISMATCH');exactRevision(e,p.reference);await beforeReplace?.(e,p.planId,t.id,p.commandId);begin(e,p);let version=p.expectedPlanVersion;
   if(t.branchId!==p.reference.branchId){const changed={planId:p.planId,branchId:e.branchId,expectedPlanVersion:version,title:original.title,instruction:original.instruction,targets:original.targets.map(({name,binding,revision,currentHead,humanSelection,reviews,needs,executionState,pendingGeneration,affected,...target})=>({...target,...(target.id===t.id?{branchId:p.reference.branchId}:{})}))};const saved=edit(e,'saveCreationPlan',changed,creatorCommandId(p.commandId,'direction'));version=saved.version;}
   const previous=original.bindings.filter(b=>b.targetId===t.id).at(-1);return edit(e,'bindCreationResult',{planId:p.planId,expectedPlanVersion:version,targetId:t.id,revisionId:p.reference.revisionId,origin:'human',reason:'创作者明确挂接保存稿作为本次成果',authorizationId:null,candidateId:null,replaces:previous?.bindingId??null},creatorCommandId(p.commandId,'binding'));
  }
  if(method==='answerCreationIssue'){
   allow(e,'edit');const fields=['projectId','commandId','planId','issueId','action','text','revisionId','recheckId'];keys(p,fields,fields);const plan=read(e,p.planId);if(!plan.issues.some(i=>i.issueId===p.issueId))fail('CREATION_ISSUE_NOT_FOUND');const {projectId,commandId,planId,...payload}=p;return edit(e,method,payload,commandId);
  }
  fail('NOT_FOUND');
 }
 return {invoke,read,preview};
}
