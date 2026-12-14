import {canonical,hash,keys,id,name,fail} from './contracts.mjs';
import {creatorCommandId} from './controlled-creator.mjs';
import {buildProductionDraft,inspectProductionDraft,validateProductionDraft,unchangedShotActions} from './production-draft.mjs';
import {productionPreviewHash,productionDraftFromMetadata,isProductionRequestIntent,productionValidationOptions,productionObjectName} from './production.mjs';
import {readScreenplayOutput} from './screenplay-output.mjs';
import {currentMemberActions} from './workspace-policy.mjs';

export const productionMethods=['readProductionState','previewProduction','inspectProduction','saveProduction','readProduction','reviseProduction','readProductionOperation','readProductionLog','cancelProduction'];
const ref=r=>({objectId:r.objectId,revisionId:r.revisionId,contentHash:r.contentHash});
const fullSource=(q,s)=>{const r=q('revision',{revisionId:s.revisionId});if(r.objectId!==s.documentId||r.contentHash!==s.contentHash||r.content.schema!=='text/v1')fail('PRODUCTION_SOURCE_MISMATCH');return {...s,text:r.content.text};};
const metadataRows=rows=>rows.filter(r=>r.intent.schema==='production-handoff/v1');
const cancelled=(rows,requestId)=>{const generationId=rows.find(r=>r.requestId===requestId)?.intent.generationId;return rows.find(r=>r.intent.schema==='production-cancellation/v1'&&r.intent.requestId===requestId||generationId&&r.intent.schema==='production-generation-stop/v1'&&r.intent.generationId===generationId);};
const operationInput=r=>({commandId:r.requestId,previewHash:r.intent.previewHash,draft:r.intent.draft,...(r.intent.expectedVersion?{handoffId:r.intent.handoffId,expectedVersion:r.intent.expectedVersion,reason:r.intent.reason}:{})});
const latest=(rows,handoffId)=>metadataRows(rows).filter(r=>r.intent.handoffId===handoffId).at(-1)?.intent??null;
const entityRole={Character:'character',Location:'location',VoiceProfile:'voice'};
export function createProductionService({core}){
 const q=(e,type,p={})=>core.queryForMember({projectId:e.projectId,type,...p},e.session);
 const rows=e=>q(e,'productionRecords',{branchId:e.branchId});
 const edit=(e,type,payload,commandId)=>core.executeHumanRevision({projectId:e.projectId,commandId,type,expectedVersion:null,payload},e.session);
 const allow=e=>{if(!currentMemberActions(core,e).includes('edit'))fail('ACTION_NOT_ALLOWED');};
 function read(e,handoffId,version){
  id(handoffId);const history=metadataRows(rows(e)).filter(r=>r.intent.handoffId===handoffId).map(r=>r.intent),m=version===undefined?history.at(-1):history.find(m=>m.version===version);if(!m)fail('PRODUCTION_NOT_FOUND');
  const sources=m.sources.map(s=>fullSource((type,p)=>q(e,type,p),s)),plans=m.plans.map(p=>{const plan=q(e,'avPlan',{objectId:p.objectId,branchId:e.branchId}),r=q(e,'revision',{revisionId:p.revisionId}),v=plan.versions.find(v=>v.revisionId===p.revisionId);if(!v||r.contentHash!==p.contentHash)fail('PRODUCTION_RELATION_MISMATCH');return {...p,name:plan.name,branchId:e.branchId,proposal:v.proposal,state:plan.state,review:q(e,'reviewHistory',{branchId:e.branchId,objectId:p.objectId}).filter(r=>r.revisionId===p.revisionId),inputs:v.inputs,affected:v.affected};});
  // Reading shows what needs attention for an edit today. Replay and backup
  // always validate with the syntax frozen by the original request.
  const originalRequest=rows(e).find(r=>r.requestId===m.requestId);
  const draft=productionDraftFromMetadata(m,p=>plans.find(x=>x.objectId===p.objectId&&x.revisionId===p.revisionId)?.proposal),inspection=inspectProductionDraft(sources,draft,productionValidationOptions()),adopted=plans.every(p=>p.state.selection===p.revisionId),manualInputs=plans.every(p=>!p.affected.length);
  const generationId=originalRequest?.intent.generationId??null;return {generation:generationId?{requestId:generationId,origin:'model'}:null,id:m.handoffId,title:m.title,version:m.version,sources,draft,inspection,entities:draft.entities,scenes:draft.scenes,shots:draft.shots,plans,history:history.map(m=>({version:m.version,title:m.title,reason:m.reason})),readiness:{prepared:inspection.ok,mediaReady:false,selectedForProduction:adopted&&manualInputs,taskSelected:sources.some(s=>s.selection?.origin==='automatic'),reason:adopted&&manualInputs?'方案和准确依据已正式采用，可进入已有素材准备。媒体生成需另行确认范围。':'镜头与声音需求已保存。自动选用与人工认可分别保留，后续素材生产仍需确认准确输入和授权。'}};
 }
 function source(e,input,index){
  keys(input,['objectId','revisionId','start','end','planId','bindingId'],['objectId','revisionId']);id(input.objectId);id(input.revisionId);const d=q(e,'document',{objectId:input.objectId}),r=q(e,'revision',{revisionId:input.revisionId});if(d.purpose!=='script'||r.objectId!==d.objectId||r.content.schema!=='text/v1'||q(e,'documentTrashState',{objectId:d.objectId}).trashed)fail('PRODUCTION_SCRIPT_REQUIRED');
  const episode=d.episodeId?q(e,'episode',{objectId:d.episodeId}):null;let branchId=r.branchId,selection;
  if(input.planId!==undefined||input.bindingId!==undefined){id(input.planId);id(input.bindingId);const plan=q(e,'creationPlan',{planId:input.planId}),current=readScreenplayOutput({core,entry:e,planId:input.planId}),output=current.outputs.find(x=>x.status==='available'&&x.taskSelection.bindingId===input.bindingId);if(!output||plan.branchId!==e.branchId||output.reference.objectId!==d.objectId||output.reference.revisionId!==r.revisionId||output.scope.episodeId!==d.episodeId)fail('PRODUCTION_SELECTION_CHANGED');branchId=output.scope.branchId;selection={planId:input.planId,bindingId:input.bindingId,origin:output.taskSelection.origin};}
  return {key:`source-${index+1}`,documentId:d.objectId,documentVersion:d.version,revisionId:r.revisionId,contentHash:r.contentHash,episodeId:d.episodeId,branchId,name:d.name,text:r.content.text,start:input.start??0,end:input.end??Array.from(r.content.text).length,...(episode?{episodeName:episode.name,...(episode.displayNumber??episode.position?{episodeNumber:episode.displayNumber??episode.position}:{})}:{}),...(selection?{selection}:{})};
 }
 function normalizeRevision(old,draft,reason,options){
  const unchanged=options.allowCameraDirections?unchangedShotActions(old.sources,options):()=>false;
  const d=structuredClone(draft);for(const shot of d.shots??[]){const before=old.draft.shots.find(x=>x.key===shot.key&&x.sourceKey===shot.sourceKey);if(before&&before.description!==shot.description&&!unchanged(shot)&&!d.adaptations.some(a=>a.sourceKey===shot.sourceKey&&a.start<=shot.start&&a.end>=shot.end))d.adaptations.push({sourceKey:shot.sourceKey,start:shot.start,end:shot.end,reason});}return d;
 }
 function save(e,p,revise,generationId=null){
  const write=(e,type,payload,commandId)=>generationId?core.executeGeneratedProduction({projectId:e.projectId,commandId,type,expectedVersion:null,payload},e.session,generationId):edit(e,type,payload,commandId);
  allow(e);id(p.commandId);const all=rows(e),existing=all.find(r=>r.requestId===p.commandId);
  if(existing&&existing.actorId!==e.actorId)fail('ACTION_NOT_ALLOWED');
  let draft=structuredClone(p.draft),handoffId=revise?p.handoffId:p.commandId,expectedVersion=revise?p.expectedVersion:0,reason=revise?p.reason:generationId?'按本次授权自动登记模型镜头与声音方案':'从准确剧本整理制作方案',previous=null;
  if(revise){id(handoffId);name(reason);if(!Number.isSafeInteger(expectedVersion)||expectedVersion<1)fail('INVALID_COMMAND');previous=read(e,handoffId,expectedVersion);draft=normalizeRevision(previous,draft,reason,productionValidationOptions(existing?.intent));}
  draft.diagnostics=[];
  const previewHash=revise?productionPreviewHash(e.projectId,e.branchId,draft.sources):p.previewHash,payload={branchId:e.branchId,handoffId,expectedVersion,previewHash,draft,reason,...(generationId?{generationId}:{})};
  if(existing&&(!isProductionRequestIntent(existing.intent)||canonical((({capture,...intent})=>intent)(existing.intent))!==canonical({schema:existing.intent.schema,...payload})))fail('IDEMPOTENCY_CONFLICT');
  if(cancelled(all,p.commandId))fail('PRODUCTION_OPERATION_CANCELLED');
  const complete=metadataRows(all).find(r=>r.intent.requestId===p.commandId);if(complete)return {handoffId:complete.intent.handoffId,version:complete.intent.version};
  write(e,'recordProductionRequest',payload,p.commandId);
  // The immutable request is the retry boundary; each child has the same Core
  // receipt key after a lost response. A newer completed version never replays.
  const request=rows(e).find(r=>r.requestId===p.commandId).intent;draft=request.draft;
  if(latest(rows(e),handoffId)?.version!==expectedVersion&&expectedVersion!==0)fail('PRODUCTION_VERSION_CONFLICT');
  const sources=draft.sources.map(s=>fullSource((type,p)=>q(e,type,p),s));validateProductionDraft(sources,draft,productionValidationOptions(request));
  const priorMeta=expectedVersion?metadataRows(rows(e)).find(r=>r.intent.handoffId===handoffId&&r.intent.version===expectedVersion)?.intent:null;
  const ids=label=>creatorCommandId(p.commandId,`production:${label}`),entities=new Map(),local=[];
  for(const entity of [...draft.entities.filter(x=>x.kind!=='VoiceProfile'),...draft.entities.filter(x=>x.kind==='VoiceProfile')]){
   let reference=entity.reference;if(reference){const object=q(e,'object',{objectId:reference.objectId}),revision=q(e,'revision',{revisionId:reference.revisionId});if(object.kind!==entity.kind||revision.objectId!==object.objectId||revision.contentHash!==reference.contentHash)fail('PRODUCTION_REFERENCE_MISMATCH');}
   else{const created=write(e,'createAVReference',{kind:entity.kind,name:entity.name,parentId:entity.parentKey?entities.get(entity.parentKey)?.objectId??null:null,text:canonical({name:entity.name,aliases:entity.aliases}),branchId:e.branchId},ids(`entity:${entity.key}`));reference=ref(created);}
   entities.set(entity.key,reference);local.push({...entity,reference});
  }
  const shots=[];for(const [index,shot]of draft.shots.entries()){
   const old=priorMeta?.shots.find(x=>x.key===shot.key&&x.sourceKey===shot.sourceKey&&x.start===shot.start&&x.end===shot.end),s=sources.find(s=>s.key===shot.sourceKey);let shotId=old?.shotId;
   if(!shotId){const created=write(e,'createShot',{name:`${productionObjectName(draft.title,480)} · 镜头 ${index+1}`,displayNumber:index+1,episodeId:s.episodeId,position:index+1,source:{documentId:s.documentId,documentVersion:s.documentVersion,revisionId:s.revisionId,contentHash:s.contentHash,start:shot.start,end:shot.end,text:Array.from(s.text).slice(shot.start,shot.end).join('')},productionOrigin:{requestId:p.commandId,shotKey:shot.key}},ids(`shot:${shot.key}`));shotId=created.objectId;}
   const oldCues=old?.cues??[],oldReq=old?.requirements??[];shots.push({...shot,shotId,cues:shot.cues.map(c=>({...c,cueId:oldCues.find(x=>x.key===c.key)?.cueId??ids(`cue:${c.key}`)})),requirements:shot.requirements.map(r=>({...r,requirementId:oldReq.find(x=>x.key===r.key)?.requirementId??ids(`requirement:${r.key}`)}))});
  }
  const plans=[];for(const s of sources){
   const scoped=shots.filter(x=>x.sourceKey===s.key),references=shot=>shot.entityKeys.map(k=>({role:entityRole[draft.entities.find(e=>e.key===k)?.kind],...entities.get(k)}));
   const proposal={schema:'av-plan/v1',projectId:e.projectId,episodeId:s.episodeId,shots:scoped.map(x=>({shotId:x.shotId,description:x.description,references:references(x)})),cues:scoped.flatMap(x=>x.cues.map(c=>({cueId:c.cueId,kind:c.kind,shotIds:[x.shotId],source:c.start===null?null:{shotId:x.shotId,start:c.start,end:c.end,text:c.text},voice:c.voiceKey?entities.get(c.voiceKey):null,instruction:c.instruction}))),requirements:scoped.flatMap(x=>x.requirements.map(r=>{const cue=r.cueKey===null?null:x.cues.find(c=>r.cueKey===c.key);return {requirementId:r.requirementId,targetType:cue?'cue':'shot',targetId:cue?.cueId??x.shotId,medium:r.medium,description:r.description,references:references(x)};}))};
   const prior=priorMeta?.plans.find(p=>p.sourceKey===s.key),oldPlan=prior&&q(e,'avPlan',{objectId:prior.objectId,branchId:e.branchId}),sameScope=oldPlan&&canonical(oldPlan.shotIds)===canonical(scoped.map(s=>s.shotId)),oldRevision=prior&&q(e,'revision',{revisionId:prior.revisionId});
   if(sameScope&&canonical(JSON.parse(oldRevision.content.text))===canonical(proposal)){plans.push(prior);continue;}
   const captured=request.capture.plans.find(p=>p.sourceKey===s.key),reuse=sameScope&&captured?.head===prior.revisionId;
   const objectId=reuse?prior.objectId:write(e,'createAVPlan',{name:productionObjectName(sources.length>1?`${draft.title} · ${s.name}`:draft.title),branchId:e.branchId,episodeId:s.episodeId,shotIds:scoped.map(s=>s.shotId)},ids(`plan:${s.key}`)).objectId;
   const saved=write(e,'saveAVRevision',{objectId,branchId:e.branchId,expectedHead:reuse?prior.revisionId:null,proposal},ids(`plan-revision:${s.key}`));plans.push({sourceKey:s.key,...ref(saved)});
  }
  const metadata={schema:'production-handoff/v1',handoffId,version:expectedVersion+1,branchId:e.branchId,title:draft.title,sources:draft.sources,entities:draft.entities.map(e=>local.find(x=>x.key===e.key)),scenes:draft.scenes,shots:shots.map(({description,...s})=>({...s,cues:s.cues.map(({text,instruction,...c})=>c),requirements:s.requirements.map(({description,...r})=>r)})),adaptations:draft.adaptations,plans,requestId:p.commandId,reason};
  const result=write(e,'recordProductionHandoff',{branchId:e.branchId,metadata},ids('complete'));return {handoffId:result.handoffId,version:result.version};
 }
 return {saveGenerated(p,e){return save(e,p,!!p.handoffId,p.generationId);},invoke(method,p,e){
  if(method==='readProductionState'){
   if(p.summary!==undefined){
    keys(p,['projectId','summary'],['projectId','summary']);if(p.summary!==true)fail('INVALID_COMMAND');
    // Project-wide index. A film map must never load every historical script to find the current cut.
    const handoffs=new Map();
    for(const {intent} of metadataRows(rows(e))){
     const {handoffId:id,title,version,sources}=intent;
     handoffs.delete(id);
     handoffs.set(id,{id,title,version,sources:sources.map(({documentId,revisionId,episodeId})=>({documentId,revisionId,episodeId}))});
    }
    return {handoffs:[...handoffs.values()].reverse()};
   }
   keys(p,['projectId','routeId'],['projectId']);const route=p.routeId===undefined?null:q(e,'storyRoute',{homeBranchId:e.branchId,routeId:p.routeId}),selected=route?new Map(route.documents.map(d=>[d.objectId,d.revisionId])):null,materials=q(e,'avMaterials',{branchId:e.branchId}),trash=new Set(q(e,'documentTrashIds')),tasks=[];
   for(const plan of q(e,'creationPlans',{branchId:e.branchId})){
    if(route){const link=q(e,'storyPlan',{homeBranchId:e.branchId,planId:plan.planId});if(link?link.routeId!==route.routeId:!route.isDefault)continue;}
    try{for(const o of readScreenplayOutput({core,entry:e,planId:plan.planId}).outputs)if(o.status==='available')tasks.push({objectId:o.reference.objectId,revisionId:o.reference.revisionId,planId:plan.planId,bindingId:o.taskSelection.bindingId,title:plan.title,origin:o.taskSelection.origin,reason:o.taskSelection.reason});}catch(error){if(!['SCREENPLAY_BINDING_MISMATCH','SCREENPLAY_PLAN_SCOPE_MISMATCH'].includes(error.code))throw error;}
   }
   const sources=q(e,'documents',{purpose:'script'}).filter(d=>!trash.has(d.objectId)).flatMap(d=>{const workspace=q(e,'workspaceDocument',{objectId:d.objectId,branchId:e.branchId}),material=materials.find(m=>m.objectId===d.objectId);return (material?.revisions??[]).map(r=>{const revision=q(e,'revision',{revisionId:r.revisionId}),n=workspace.revisions?.find(v=>v.revisionId===r.revisionId);return {objectId:d.objectId,revisionId:r.revisionId,contentHash:r.contentHash,documentVersion:d.version,branchId:revision.branchId,episodeId:d.episodeId,name:d.name,versionName:n?.versionName??'已保存版本',currentHead:(selected?selected.get(d.objectId):workspace.state.head)===r.revisionId,text:r.content.text,adopted:material.state.selection===r.revisionId,taskBindings:tasks.filter(t=>t.objectId===d.objectId&&t.revisionId===r.revisionId).map(({objectId,revisionId,...t})=>t)};});});
   const handoffs=[...new Map(metadataRows(rows(e)).map(r=>[r.intent.handoffId,{id:r.intent.handoffId,title:r.intent.title,version:r.intent.version}])).values()];
   const references=materials.filter(m=>['Character','Location','VoiceProfile'].includes(m.kind)).flatMap(m=>m.revisions.map(r=>({objectId:m.objectId,revisionId:r.revisionId,contentHash:r.contentHash,kind:m.kind,name:m.name,text:r.content.text,parentId:m.parentId})));const all=rows(e),unfinished=all.filter(r=>r.actorId===e.actorId&&isProductionRequestIntent(r.intent)&&!r.intent.generationId&&!metadataRows(all).some(x=>x.intent.requestId===r.requestId)),summary=(r,status)=>({commandId:r.requestId,handoffId:r.intent.handoffId,title:r.intent.draft.title,expectedVersion:r.intent.expectedVersion,status}),operations=unfinished.filter(r=>!cancelled(all,r.requestId)).map(r=>summary(r,'pending')),stoppedOperations=unfinished.filter(r=>cancelled(all,r.requestId)).map(r=>summary(r,'cancelled'));return {sources,handoffs,references,operations,stoppedOperations,...(route?{route:{routeId:route.routeId,name:route.name,isDefault:route.isDefault}}:{})};
  }
  if(method==='previewProduction'){keys(p,['projectId','title','sources'],['projectId','sources']);if(!Array.isArray(p.sources)||!p.sources.length||p.sources.length>30)fail('INVALID_PRODUCTION_SCOPE');const sources=p.sources.map((s,i)=>source(e,s,i)),draft=buildProductionDraft(sources,{title:p.title??'制作方案'});return {draft,inspection:inspectProductionDraft(sources,draft),previewHash:productionPreviewHash(e.projectId,e.branchId,draft.sources)};}
  if(method==='inspectProduction'){keys(p,['projectId','draft','previewHash'],['projectId','draft']);const previewHash=productionPreviewHash(e.projectId,e.branchId,p.draft.sources);if(p.previewHash&&p.previewHash!==previewHash)fail('PRODUCTION_PREVIEW_CHANGED');return {inspection:inspectProductionDraft(p.draft.sources.map(s=>fullSource((type,p)=>q(e,type,p),s)),p.draft,productionValidationOptions()),previewHash};}
  if(method==='saveProduction'){keys(p,['projectId','commandId','previewHash','draft'],['projectId','commandId','previewHash','draft']);return save(e,p,false);}
  if(method==='reviseProduction'){keys(p,['projectId','commandId','handoffId','expectedVersion','draft','reason'],['projectId','commandId','handoffId','expectedVersion','draft','reason']);return save(e,p,true);}
  if(method==='readProduction'){keys(p,['projectId','handoffId','version'],['projectId','handoffId']);return read(e,p.handoffId,p.version);}
  if(method==='cancelProduction'){keys(p,['projectId','commandId','requestId','reason'],['projectId','commandId','requestId','reason']);allow(e);id(p.commandId);id(p.requestId);name(p.reason);const result=edit(e,'recordProductionCancellation',{branchId:e.branchId,requestId:p.requestId,reason:p.reason},p.commandId);return {status:'cancelled',requestId:p.requestId,handoffId:result.handoffId,version:result.version};}
  if(method==='readProductionOperation'){keys(p,['projectId','commandId'],['projectId','commandId']);id(p.commandId);const all=rows(e),request=all.find(r=>r.requestId===p.commandId&&isProductionRequestIntent(r.intent));if(!request)return {status:'absent'};if(request.actorId!==e.actorId)fail('ACTION_NOT_ALLOWED');const done=metadataRows(all).find(r=>r.intent.requestId===p.commandId),stopped=cancelled(all,p.commandId);if(stopped)return {status:'cancelled',input:operationInput(request),result:{status:'cancelled',requestId:p.commandId,handoffId:request.intent.handoffId,version:request.intent.expectedVersion}};return done?{status:'complete',result:{handoffId:done.intent.handoffId,version:done.intent.version}}:{status:'pending',input:operationInput(request)};}
  if(method==='readProductionLog'){keys(p,['projectId','handoffId'],['projectId']);if(p.handoffId)id(p.handoffId);const all=rows(e);return {entries:all.filter(r=>r.actorId===e.actorId&&isProductionRequestIntent(r.intent)&&(!p.handoffId||r.intent.handoffId===p.handoffId)).map(r=>{const done=metadataRows(all).find(x=>x.intent.requestId===r.requestId);return {action:r.intent.expectedVersion?'reviseProduction':'saveProduction',requestId:r.requestId,handoffId:r.intent.handoffId,status:done?'complete':cancelled(all,r.requestId)?'cancelled':'pending',version:done?.intent.version??r.intent.expectedVersion+1};})};}
  fail('NOT_FOUND');
 }};
}
