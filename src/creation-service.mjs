import {readScreenplayOutput,readScreenplaySource} from './screenplay-output.mjs';
import {creationAffected,creationGeneration} from './creation-impact.mjs';
import {organizeContinuity} from './creation-sequence.mjs';
import {canonical,hash,keys,id,name,fail} from './contracts.mjs';
import {creatorCommandId} from './controlled-creator.mjs';
import {captureNoteSource} from './note-source.mjs';
import {currentMemberActions} from './workspace-policy.mjs';
const rawInputs=xs=>xs.map(({objectId,revisionId,role})=>({objectId,revisionId,role}));
export function describeCreationDelivery({targets,activations,blocks,checks,unresolved,ready,usage}){
 const outputs=targets.filter(t=>t.output),readyOutputCount=outputs.filter(t=>t.binding&&t.revision?.content?.text?.trim()&&!t.affected&&!t.pendingGeneration).length,kept=readyOutputCount?'已保存的正文可以继续阅读，原稿也保留。':'原有稿件和已保存的安排都保留，目前还没有写出本次正文。';
 let phase,reason;
 if(ready&&readyOutputCount===outputs.length){phase='complete';reason='本次要写的正文已经完成，可以打开阅读。'+(checks.length?'人物和情节检查也已完成；建议你再通读确认。':'请通读确认是否符合你的想法。');}
 else if(ready){phase='blocked';reason='选中的稿件仍是空白，还没有可阅读的正文。原稿保留，请先补写正文或选择另一份稿件。';}
 else if(!activations.length){phase='not_started';reason=(readyOutputCount?'已选好现有稿，后续写作和检查尚未开始。':'安排已保存，写作尚未开始，还没有生成正文。')+'点击“开始连续写作”，确认账号和生成次数后才会开写。';}
 else if(usage.some(u=>u.unknown)){phase='needs_confirmation';reason='有一次写作还没确认是否完成。'+kept+'请先查看写作进度，核对后再决定是否继续。';}
 else if(blocks.length){phase='blocked';const code=blocks[0].code;reason=(code==='CALL_CAP_EXHAUSTED'?'本次允许的生成次数已用完，所以先停在这里。':code==='CREATION_CONTEXT_BLOCKED'?'这次选的参考文字超过了可处理的篇幅，尚未继续写作。请减少参考内容或拆成较小范围再开始。':['CONTROL_NOT_CURRENT','ACTION_NOT_ALLOWED'].includes(code)?'写作已暂停，当前的操作权限或参考稿发生了变化。请检查后再明确继续。':'这次写作没有完成，已停止后续生成。请查看写作进度中的失败说明，再决定是否继续。')+kept;}
 else if(targets.some(t=>['submitted','running','ready'].includes(t.executionState)&&t.pendingGeneration)){phase='running';reason='正在准备或写作'+(readyOutputCount?'，已有'+readyOutputCount+'份正文可以阅读。':'，目前还没有写完本次正文。')+'摘要和检查由助手接着处理，无需逐项操作。';}
 else if(targets.some(t=>t.executionState==='paused')){phase='paused';reason='写作已暂停，正在等待你的决定。'+kept+'完成修改后，可以选择继续写。';}
 else if(targets.some(t=>['failed','cancelled','cancel_requested'].includes(t.executionState))){phase='blocked';reason='这次写作未完成，后续内容还没有继续。'+kept+'请查看写作进度中的失败或停止说明。';}
 else if(unresolved.length||checks.some(c=>!c.ready)&&readyOutputCount){phase='needs_review';reason='已保存的正文可以阅读，但人物或情节检查还没有完成。请打开检查结果，处理指出的问题后再继续。';}
 else {phase='running';reason='正在按你的安排继续写作。'+kept;}
 return {phase,reason,ready:phase==='complete',readyOutputCount,outputCount:outputs.length};
}
export function createCreationService({core,notes,beforeReplace}){
 const query=(e,type,p={})=>core.query({projectId:e.projectId,type,...p});
 const command=(e,type,payload,commandId)=>({projectId:e.projectId,type,payload,commandId,expectedVersion:null});
 const edit=(e,type,payload,key)=>core.executeHumanRevision(command(e,type,payload,key),e.session);
 const allow=(e,a)=>{if(!currentMemberActions(core,e).includes(a))fail('ACTION_NOT_ALLOWED');};
 const journal=(e,input)=>{const r=query(e,'creationRequest',{commandId:input.commandId});if(r&&(r.actorId!==e.actorId||r.branchId!==e.branchId||canonical(r.intent.request??r.intent)!==canonical(input)))fail('IDEMPOTENCY_CONFLICT');return r;};
 const begin=(e,input,capture)=>{edit(e,'recordCreationRequest',{branchId:e.branchId,intent:canonical(capture?{request:input,capture}:input)},input.commandId);};
 const resultFor=(e,key)=>{let after=0;for(;;){const es=query(e,'events',{after,limit:200}),found=es.find(x=>x.commandId===key);if(found)return found.result;if(es.length<200)return null;after=es.at(-1).sequence;}};
 const storyQuery=(e,type,p={})=>core.queryForMember({projectId:e.projectId,type,homeBranchId:e.branchId,...p},e.session);
 const planRoute=(e,planId,routeId)=>{const link=storyQuery(e,'storyPlan',{planId});if(routeId!==undefined){id(routeId);const route=storyQuery(e,'storyRoute',{routeId});if(link?link.routeId!==routeId:!route.isDefault)fail('STORY_PLAN_MISMATCH');}else if(link&&!storyQuery(e,'storyRoute',{routeId:link.routeId}).isDefault)fail('STORY_PLAN_MISMATCH');return link;};
 // Freeze each CAS payload before its first write. A retry uses the original
 // child receipt or captured command, never the route's post-mutation version.
 function storyStep(e,p,part,prepare,routeCommand=true){
  const key=creatorCommandId(p.commandId,(routeCommand?'story-':'')+part),completed=resultFor(e,key);if(completed)return completed;
  const requestKey=creatorCommandId(p.commandId,'story-prepare-'+part),record=query(e,'creationRequest',{commandId:requestKey});
  if(record&&(record.actorId!==e.actorId||record.branchId!==e.branchId||record.intent.parentCommandId!==p.commandId||record.intent.routeId!==p.routeId))fail('IDEMPOTENCY_CONFLICT');
  const step=record?.intent.command??prepare();
  if(!record)edit(e,'recordCreationRequest',{branchId:e.branchId,intent:canonical({schema:'creation-story-step/v1',parentCommandId:p.commandId,routeId:p.routeId,command:step})},requestKey);
  return edit(e,step.type,routeCommand?{homeBranchId:e.branchId,routeId:p.routeId,...step.payload}:step.payload,key);
 }
 function storyDirection(e,p,target,selected){
  let route=storyQuery(e,'storyRoute',{routeId:p.routeId}),document=route.documents.find(d=>d.objectId===target.objectId);
  if(!document){storyStep(e,p,'attach-'+target.id,()=>({type:'attachStoryDocument',payload:{objectId:target.objectId,revisionId:selected?.revisionId??null,expectedVersion:route.version}}));}
  return storyStep(e,p,'direction-'+target.id,()=>{
   route=storyQuery(e,'storyRoute',{routeId:p.routeId});document=route.documents.find(d=>d.objectId===target.objectId);if(!document)fail('STORY_DOCUMENT_NOT_FOUND');
   const choose=selected&&document.revisionId!==selected.revisionId;
   return {type:choose?'selectStoryRevision':'ensureStoryDirection',payload:{objectId:target.objectId,expectedDocumentVersion:document.routeVersion,...(choose?{revisionId:selected.revisionId,carryReferences:true}:{})}};
  }).branchId;
 }
 const exactRevision=(e,r)=>{keys(r,['objectId','revisionId','branchId'],['objectId','revisionId','branchId'],'INVALID_CREATION_SOURCE');id(r.objectId);id(r.revisionId);id(r.branchId);const revision=query(e,'revision',{revisionId:r.revisionId});if(revision.objectId!==r.objectId||revision.content.schema!=='text/v1')fail('CREATION_SOURCE_MISMATCH');const d=core.queryForMember({projectId:e.projectId,type:'workspaceDocument',branchId:e.branchId,objectId:r.objectId},e.session);if(!d.directions.some(d=>d.branchId===r.branchId))fail('CREATION_DIRECTION_MISMATCH');return revision;};
 async function preview(e,source){
  if(source.kind==='collection'){
   keys(source,['kind','items'],['kind','items']);if(!Array.isArray(source.items)||!source.items.length||source.items.length>30)fail('INVALID_CREATION_SOURCE');let text='',entries=[];
   for(const item of source.items){keys(item,['title','source'],['title','source']);name(item.title);if(item.source.kind==='collection')fail('INVALID_CREATION_SOURCE');const part=await preview(e,item.source);text+=(text?'\n\n':'')+'## '+item.title+'\n\n';entries.push({source:part.source,targetStart:Array.from(text).length,targetLength:Array.from(part.text).length});text+=part.text;}
   return {text,source:{kind:'collection',entries}};
  }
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
 function targetDraft(e,target,routeId){
  keys(target,['objectId','branchId','revisionId','expectedDraftVersion'],['objectId','branchId','revisionId','expectedDraftVersion']);id(target.objectId);id(target.branchId);if(target.revisionId!==null)id(target.revisionId);if(!Number.isSafeInteger(target.expectedDraftVersion)||target.expectedDraftVersion<0)fail('INVALID_CREATION_SOURCE');
  if(routeId!==undefined&&!storyQuery(e,'storyHistory',{routeId,objectId:target.objectId,offset:0,limit:1}).directions.some(d=>d.branchId===target.branchId))fail('STORY_PLAN_TARGET_MISMATCH');
  const d=core.queryForMember({projectId:e.projectId,type:'workspaceDocument',branchId:e.branchId,objectId:target.objectId},e.session),direction=d.directions.find(x=>x.branchId===target.branchId);
  if(!['intent','reference'].includes(d.document.purpose)||query(e,'documentTrashIds').includes(target.objectId))fail('CREATION_TARGET_UNAVAILABLE');
  if(!direction||direction.head!==target.revisionId||(direction.draft?.version??0)!==target.expectedDraftVersion||direction.draft&&direction.draft.baseRevisionId!==target.revisionId)fail('CREATION_TARGET_CHANGED');
  const revision=target.revisionId?query(e,'revision',{revisionId:target.revisionId}):null;return {text:direction.draft?.text??revision?.content.text??'',inputs:rawInputs(direction.draft?.inputs??revision?.inputs??[])};
 }
 async function previewTransfer(e,p){
  const value=await preview(e,p.source);if(!p.target)return value;const base=targetDraft(e,p.target,p.routeId),prefix=base.text+(base.text?'\n\n':'');
  return {text:prefix+value.text,source:{kind:'collection',entries:(value.source.kind==='collection'?value.source.entries:[{source:value.source,targetStart:0,targetLength:Array.from(value.text).length}]).map(x=>({...x,targetStart:x.targetStart+Array.from(prefix).length}))},inputs:base.inputs};
 }
 function read(e,planId,routeId){
  planRoute(e,planId,routeId);
  const p=query(e,'creationPlan',{planId});if(p.branchId!==e.branchId)fail('CREATION_SCOPE_MISMATCH');
  const impacted=creationAffected(p,revisionId=>query(e,'revision',{revisionId})),docs=new Map(),activations=query(e,'projectControl').authorizations.filter(a=>a.payload.creation&&p.versions.some(v=>v.id===a.payload.creation.planVersionId)),executions=p.executions.map(x=>({...x,run:query(e,'executionRun',{runId:x.run_id})}));
  const usage=activations.map(a=>{const attempts=executions.filter(x=>x.authorization_id===a.id).flatMap(x=>x.run.workItems.flatMap(w=>w.attempts)).filter(a=>a.runtime);return {authorizationId:a.id,maxCalls:a.payload.limits.maxCalls,used:attempts.length,unknown:attempts.filter(a=>['unknown','cancel_requested'].includes(a.runtime.status)).length};});
  const projected={...p,activations,usage,executions,targets:p.targets.map(t=>{const binding=p.bindings.filter(b=>b.targetId===t.id&&b.objectId===t.objectId&&b.branchId===t.branchId).at(-1)??null,document=query(e,'document',{objectId:t.objectId}),state=query(e,'branchObject',{branchId:t.branchId,objectId:t.objectId});if(!docs.has(t.objectId))docs.set(t.objectId,core.queryForMember({projectId:e.projectId,type:'workspaceDocument',branchId:e.branchId,objectId:t.objectId},e.session));const revisions=binding?[docs.get(t.objectId).revisions.find(r=>r.revisionId===binding.revisionId)??query(e,'revision',{revisionId:binding.revisionId})]:[];const activation=activations.filter(a=>a.payload.creation.targetIds.includes(t.id)).at(-1),execution=executions.filter(x=>x.target_id===t.id&&(!activation||x.authorization_id===activation.id)).at(-1),work=execution?.run.workItems[0],attempt=work?.attempts.at(-1),control=activation?query(e,'effectiveControl',{branchId:t.branchId,documentId:t.objectId,responsibility:'writing'}):null,executionState=activation&&activation.payload.controlHashes.find(h=>h.documentId===t.objectId)?.controlHash!==control.controlHash?'paused':attempt?.runtime?.status??work?.status??null;const pendingGeneration=!!activation&&control.allowed&&activation.payload.controlHashes.find(h=>h.documentId===t.objectId)?.controlHash===control.controlHash&&binding?.authorizationId!==activation.id;const affected=impacted.has(t.id);return {...t,currentAuthorizationId:activation?.id??null,executionState,pendingGeneration,affected,name:document.name,binding,revision:revisions[0]??null,currentHead:state.head,humanSelection:state.selection,reviews:binding?query(e,'reviewHistory',{branchId:t.branchId,objectId:t.objectId}).filter(r=>r.revisionId===binding.revisionId):[],needs: t.dependsOn.filter(d=>!p.bindings.some(b=>b.targetId===d))};})};
  const issues=p.issues.map(i=>{const rechecks=p.issues.filter(x=>x.recheckOf===i.issueId),last=rechecks.at(-1),action=i.actions.at(-1),target=projected.targets.find(t=>t.id===i.targetId),stale=target?.binding?.revisionId!==i.revisionId;return {...i,stale,status:action?.action==='defer'?'deferred':action?.action==='resolve'?'resolved':last&&!last.blocking?'rechecked':stale?'historical':'open'};}),pending=projected.targets.filter(t=>t.role!=='basis'&&(!t.binding||t.pendingGeneration||t.affected)),checks=projected.targets.flatMap(t=>(t.completionChecks??[]).map(checkId=>{const check=projected.targets.find(x=>x.id===checkId);let report=null;if(check?.binding){try{report=query(e,'candidateForRevision',{revisionId:check.binding.revisionId}).creationResult;}catch(error){if(error.code!=='CANDIDATE_NOT_FOUND')throw error;}}return {targetId:t.id,checkId,ready:!!check?.binding&&!check.affected&&report?.schema==='creation-check/v1'&&!report.findings.some(f=>f.blocking)&&check.revision.inputs.some(i=>i.objectId===t.objectId&&i.revisionId===t.binding?.revisionId)};})),unresolved=issues.filter(i=>i.blocking&&['open','deferred','historical'].includes(i.status)&&!i.recheckOf);
  const trashedIds=new Set(query(e,'documentTrashIds')),trashedTargets=projected.targets.filter(t=>trashedIds.has(t.objectId));
  const currentAuthorizationIds=[...new Set(pending.map(t=>t.currentAuthorizationId).filter(Boolean))],currentUsage=usage.filter(u=>currentAuthorizationIds.includes(u.authorizationId)),allBlocks=activations.flatMap(a=>a.payload.creation.targetIds.map(targetId=>query(e,'creationRequest',{commandId:creatorCommandId(a.id,'block-'+targetId)})).filter(Boolean).map(r=>r.intent)),blocks=allBlocks.filter(b=>pending.some(t=>t.id===b.targetId&&t.currentAuthorizationId===b.authorizationId)),historicalBlocks=allBlocks.filter(b=>!blocks.includes(b)),delivered=trashedTargets.length===0&&pending.length===0&&checks.every(c=>c.ready)&&unresolved.length===0;
  const presentation=describeCreationDelivery({targets:projected.targets,activations,blocks,checks,unresolved,ready:delivered,usage:currentUsage});if(trashedTargets.length){presentation.reason='本次创作引用的'+trashedTargets.map(t=>'《'+t.name+'》').join('、')+'已在回收站，恢复后再继续；已有成果保留。';presentation.phase='blocked';}
  const generation=creationGeneration(p,revisionId=>query(e,'revision',{revisionId}));return {...projected,usage:usage.map(u=>({...u,current:currentAuthorizationIds.includes(u.authorizationId)})),generationTargetIds:generation.targetIds,generationScopeIds:generation.scopeIds,issues,delivery:{ready:delivered,...presentation,trashedTargetIds:trashedTargets.map(t=>t.id),blocks,historicalBlocks,currentAuthorizationIds,pendingTargetIds:pending.map(t=>t.id),checks,unresolvedIssueIds:unresolved.map(i=>i.issueId)}};
 }
 async function invoke(method,p,e){
  if(p?.projectId!==e.projectId)fail('PROJECT_NOT_ALLOWED');core.queryForMember({projectId:e.projectId,type:'project'},e.session);
  if(p.routeId!==undefined){id(p.routeId);storyQuery(e,'storyRoute',{routeId:p.routeId});}
  if(method==='listCreationPlans'){keys(p,['projectId','routeId'],['projectId']);const route=p.routeId!==undefined?storyQuery(e,'storyRoute',{routeId:p.routeId}):null;return query(e,'creationPlans',{branchId:e.branchId}).filter(plan=>{const link=storyQuery(e,'storyPlan',{planId:plan.planId});return route?link?link.routeId===route.routeId:route.isDefault:!link||storyQuery(e,'storyRoute',{routeId:link.routeId}).isDefault;});}
  if(method==='readScreenplayOutput'){keys(p,['projectId','routeId','planId','planVersionId','bindingIds'],['projectId','planId']);planRoute(e,p.planId,p.routeId);const {projectId,routeId,...input}=p,result=readScreenplayOutput({core,entry:e,...input});if(p.planVersionId!==undefined||p.bindingIds!==undefined)return result;const current=read(e,p.planId,p.routeId);return {...result,issues:current.issues,delivery:current.delivery,complete:current.delivery.ready};}
  if(method==='readScreenplaySource'){keys(p,['projectId','routeId','planId','bindingId','reference','range'],['projectId','planId','bindingId','reference']);planRoute(e,p.planId,p.routeId);const {projectId,routeId,...input}=p;return readScreenplaySource({core,entry:e,...input});}
  if(method==='readCreationOperation'){keys(p,['projectId','routeId','commandId'],['projectId','commandId']);const r=query(e,'creationRequest',{commandId:p.commandId});if(r&&r.actorId!==e.actorId)fail('CREATION_REQUEST_NOT_ALLOWED');const request=r?.intent.request??r?.intent;if(r&&request.routeId!==p.routeId&&(request.routeId!==undefined?(p.routeId!==undefined||!storyQuery(e,'storyRoute',{routeId:request.routeId}).isDefault):(p.routeId!==undefined&&!storyQuery(e,'storyRoute',{routeId:p.routeId}).isDefault)))fail('STORY_PLAN_MISMATCH');const parts=['plan','document','version','transfer','direction','binding','authorization','basis-summary',...Array.from({length:40},(_,i)=>['outline','script','draft','check','recheck','summary','continuity'].map(role=>String(i+1)+'-'+role)).flat()],ids=new Set(parts.flatMap(part=>[creatorCommandId(p.commandId,part),creatorCommandId(p.commandId,'story-'+part),creatorCommandId(p.commandId,'story-document-'+part)]));let after=0,steps=[];for(;;){const events=query(e,'events',{after,limit:200});steps.push(...events.filter(x=>ids.has(x.commandId)).map(x=>({type:x.type,result:x.result})));if(events.length<200)break;after=events.at(-1).sequence;}return {recorded:!!r,requestId:p.commandId,title:request?.title??null,createdDocuments:steps.filter(s=>['createDocument','createStoryDocument'].includes(s.type)).length,savedPlan:steps.find(s=>s.type==='saveCreationPlan')?.result??null,savedBinding:steps.find(s=>s.type==='bindCreationResult')?.result??null,authorized:steps.some(s=>s.type==='authorizeProduction'),canForget:!r&&steps.length===0};}
  if(method==='readCreationPlan'){keys(p,['projectId','routeId','planId'],['projectId','planId']);return read(e,p.planId,p.routeId);}
  if(method==='previewCreationSource'){allow(e,'edit');keys(p,['projectId','routeId','source','target'],['projectId','source']);const value=await previewTransfer(e,p);return {...value,previewHash:hash(canonical(value))};}
  if(method==='transferCreationSource'){
   allow(e,'createWriting');allow(e,'edit');keys(p,['projectId','routeId','commandId','source','previewHash','name','purpose','episodeId','target'],['projectId','commandId','source','previewHash','name','purpose','episodeId']);id(p.commandId);name(p.name);const original=journal(e,p);
   const transferredId=creatorCommandId(p.commandId,'transfer');let after=0;for(;;){const events=query(e,'events',{after,limit:200}),found=events.find(x=>x.commandId===transferredId);if(found)return found.result;if(events.length<200)break;after=events.at(-1).sequence;}
   const captured=original?.intent.capture??await previewTransfer(e,p);if(hash(canonical(captured))!==p.previewHash)fail('CREATION_SOURCE_CHANGED');
   // Complete intent is frozen before child writes; each completed child keeps
   // its receipt. A partial transfer never changes request identity or content.
   const key=part=>creatorCommandId(p.commandId,part);if(p.target&&!resultFor(e,key('draft')))targetDraft(e,p.target,p.routeId);
   begin(e,p,captured);const document=p.target??(p.routeId!==undefined?storyStep(e,p,'document',()=>({type:'createStoryDocument',payload:{name:p.name,purpose:p.purpose,episodeId:p.episodeId}})):core.executeHumanOrganization(command(e,'createDocument',{name:p.name,purpose:p.purpose,episodeId:p.episodeId},key('document')),e.session)),branchId=p.target?.branchId??(p.routeId!==undefined?storyDirection(e,p,{id:'transfer',objectId:document.objectId}):e.branchId);
   let retained;
   if(p.routeId!==undefined){
    const saved=storyStep(e,p,'draft',()=>{const direction=core.queryForMember({projectId:e.projectId,type:'workspaceDocument',branchId:e.branchId,objectId:document.objectId},e.session).directions.find(d=>d.branchId===branchId);if(!direction||direction.head!==(p.target?.revisionId??null))fail('CREATION_TARGET_CHANGED');return {type:'saveDraft',payload:{homeBranchId:e.branchId,branchId,objectId:document.objectId,baseRevisionId:p.target?.revisionId??null,expectedDraftVersion:p.target?.expectedDraftVersion??direction.draft?.version??0,text:captured.text,inputs:captured.inputs??[]}};},false);
    retained=storyStep(e,p,'version',()=>({type:'saveDraftVersion',payload:{homeBranchId:e.branchId,branchId,objectId:document.objectId,expectedDraftVersion:saved.version}}),false);
   }else{
    const draftVersion=p.target?.expectedDraftVersion??0;edit(e,'saveDraft',{homeBranchId:e.branchId,branchId,objectId:document.objectId,baseRevisionId:p.target?.revisionId??null,expectedDraftVersion:draftVersion,text:captured.text,inputs:captured.inputs??[]},key('draft'));
    retained=edit(e,'saveDraftVersion',{homeBranchId:e.branchId,branchId,objectId:document.objectId,expectedDraftVersion:draftVersion+1},key('version'));
   }
   return edit(e,'recordCreationTransfer',{revisionId:retained.revisionId,source:captured.source},transferredId);
  }
  if(method==='organizeCreation'){
   allow(e,'createWriting');allow(e,'edit');const fields=['projectId','commandId','title','instruction','basis','episodeIds','output','existing'];keys(p,[...fields,'continuity','routeId'],fields);if(p.continuity!==undefined&&(p.continuity!=='continuity/v1'||p.output!=='script'))fail('INVALID_CREATION_PLAN');id(p.commandId);name(p.title);if(typeof p.instruction!=='string'||!p.instruction.trim()||Buffer.byteLength(p.instruction)>8192||!['outline','script'].includes(p.output))fail('INVALID_CREATION_PLAN');
   journal(e,p);exactRevision(e,p.basis);if(!Array.isArray(p.episodeIds)||p.episodeIds.length>40||new Set(p.episodeIds).size!==p.episodeIds.length||!Array.isArray(p.existing))fail('INVALID_CREATION_PLAN');for(const episodeId of p.episodeIds)query(e,'episode',{objectId:episodeId});
   const scopes=p.episodeIds.length?p.episodeIds:[null],slots=new Set();if(p.continuity&&scopes.length*7+2>100)fail('CREATION_TARGET_LIMIT');for(const x of p.existing){keys(x,['episodeId','role','objectId','revisionId','branchId'],['episodeId','role','objectId','revisionId','branchId']);if(!scopes.includes(x.episodeId)||!['outline','script'].includes(x.role))fail('CREATION_SCOPE_MISMATCH');exactRevision(e,{objectId:x.objectId,revisionId:x.revisionId,branchId:x.branchId});const doc=query(e,'document',{objectId:x.objectId});if(doc.episodeId!==x.episodeId)fail('CREATION_SCOPE_MISMATCH');const slot=canonical([x.episodeId,x.role]);if(slots.has(slot))fail('AMBIGUOUS_CREATION_TARGET');slots.add(slot);}
   begin(e,p);const key=part=>creatorCommandId(p.commandId,part),initialTargets=[{id:'basis',objectId:p.basis.objectId,branchId:p.basis.branchId,episodeId:query(e,'document',{objectId:p.basis.objectId}).episodeId,role:'basis',dependsOn:[],output:false,instruction:'使用创作者明确选择的准确依据。'}],initialSelected=[{targetId:'basis',...p.basis}];let targets=initialTargets,selected=initialSelected,previous=null;
   if(p.routeId!==undefined)edit(e,'linkStoryPlan',{homeBranchId:e.branchId,routeId:p.routeId,planId:key('plan'),kind:'arrangement',threadId:null},key('story-plan'));
   const create=(slot,name,purpose,episodeId)=>p.routeId!==undefined?storyStep(e,p,'document-'+slot,()=>({type:'createStoryDocument',payload:{name,purpose,episodeId}})).objectId:core.executeHumanOrganization(command(e,'createDocument',{name,purpose,episodeId},key(slot)),e.session).objectId;
   if(p.continuity){({targets,selected}=organizeContinuity({p,scopes,basisTarget:initialTargets[0],create,episodeName:episodeId=>episodeId?query(e,'episode',{objectId:episodeId}).name:'本片'}));}
   else
   for(const [i,episodeId] of scopes.entries()){
    const label=episodeId?query(e,'episode',{objectId:episodeId}).name:'本片';let outline=null;
    for(const role of p.output==='outline'?['outline']:['outline','script']){
     const slot=String(i+1)+'-'+role,existing=p.existing.find(x=>x.episodeId===episodeId&&x.role===role),objectId=existing?.objectId??create(slot,label+' · '+(role==='outline'?(episodeId?'分集大纲':'大纲'):'剧本'),role,episodeId);
     const dependsOn=[role==='script'?outline:'basis',...(previous?[previous]:[])];targets.push({id:slot,objectId,branchId:existing?.branchId??e.branchId,episodeId,role,dependsOn:[...new Set(dependsOn)],output:role===p.output,instruction:p.instruction+'\n本项交付：'+label+'的'+(role==='outline'?'完整大纲':'完整剧本')+'。忠实于明确依据与相邻成果；歧义保留说明，不代签人工认可。'});if(existing)selected.push({targetId:slot,...existing});if(role==='outline')outline=slot;else previous=slot;
    }
   }
   if(p.routeId!==undefined)targets=targets.map(target=>target.role==='basis'?target:{...target,branchId:storyDirection(e,p,target,selected.find(x=>x.targetId===target.id))});
   const payload={planId:key('plan'),branchId:e.branchId,expectedPlanVersion:0,title:p.title,instruction:p.instruction,targets},saved=p.routeId!==undefined?storyStep(e,p,'plan',()=>({type:'saveCreationPlan',payload}),false):edit(e,'saveCreationPlan',payload,key('plan'));
   for(const x of selected)edit(e,'bindCreationResult',{planId:saved.planId,expectedPlanVersion:1,targetId:x.targetId,revisionId:x.revisionId,origin:'human',reason:x.targetId==='basis'?'创作者明确选择本次依据':'明确复用已有稿，跳过生成',authorizationId:null,candidateId:null,replaces:null},key('bind-'+x.targetId));
   return {planId:saved.planId,planVersionId:saved.planVersionId};
  }
  if(method==='attachCreationResult'){
   allow(e,'edit');const fields=['projectId','commandId','planId','expectedPlanVersion','targetId','reference'];keys(p,[...fields,'routeId'],fields);const route=planRoute(e,p.planId,p.routeId),request=journal(e,p),completed=resultFor(e,creatorCommandId(p.commandId,'binding'));if(completed)return completed;const original=read(e,p.planId,p.routeId),t=original.targets.find(t=>t.id===p.targetId);if(!t||t.objectId!==p.reference.objectId)fail('CREATION_SCOPE_MISMATCH');exactRevision(e,p.reference);
   if(route&&t.role!=='basis'&&!storyQuery(e,'storyHistory',{routeId:route.routeId,objectId:t.objectId,offset:0,limit:1}).directions.some(d=>d.branchId===p.reference.branchId))fail('STORY_PLAN_TARGET_MISMATCH');
   let capture=request?.intent.capture;
   if(!capture){
    const frozen=original.versions.find(v=>v.version===p.expectedPlanVersion);if(!frozen||!request&&original.version!==p.expectedPlanVersion)fail('CREATION_PLAN_CONFLICT');
    // Older partial requests predate this capture. Their event order, rather
    // than today's binding, supplies the original predecessor (including null).
    let previous=original.bindings.filter(b=>b.targetId===t.id).at(-1)??null;
    if(request){let after=0,events=[];for(;;){const page=query(e,'events',{after,limit:200});events.push(...page);if(page.length<200)break;after=page.at(-1).sequence;}const boundary=events.find(x=>x.commandId===p.commandId)?.sequence;if(!boundary)fail('CREATION_REQUEST_NOT_FOUND');previous=events.filter(x=>x.sequence<boundary&&x.type==='bindCreationResult'&&x.result.planId===p.planId&&x.result.targetId===t.id).at(-1)?.result??null;}
    const target=frozen.payload.targets.find(x=>x.id===t.id);capture={schema:'creation-attach/v1',replaces:previous?.bindingId??null,direction:target.branchId===p.reference.branchId?null:{...frozen.payload,planId:p.planId,expectedPlanVersion:p.expectedPlanVersion,targets:frozen.payload.targets.map(x=>({...x,...(x.id===t.id?{branchId:p.reference.branchId}:{})}))}};
    if(!request)begin(e,p,capture);
   }
   const recordedDirection=resultFor(e,creatorCommandId(p.commandId,'direction')),version=recordedDirection?.version??p.expectedPlanVersion,previous=original.bindings.filter(b=>b.targetId===t.id).at(-1);
   if((previous?.bindingId??null)!==capture.replaces)fail('CREATION_BINDING_CONFLICT');if(original.version!==version)fail('CREATION_PLAN_CONFLICT');
   await beforeReplace?.(e,p.planId,t.id,p.commandId,p.routeId);
   let bindingVersion=version;if(capture.direction){const saved=edit(e,'saveCreationPlan',capture.direction,creatorCommandId(p.commandId,'direction'));bindingVersion=saved.version;}
   return edit(e,'bindCreationResult',{planId:p.planId,expectedPlanVersion:bindingVersion,targetId:t.id,revisionId:p.reference.revisionId,origin:'human',reason:'创作者明确挂接保存稿作为本次成果',authorizationId:null,candidateId:null,replaces:capture.replaces},creatorCommandId(p.commandId,'binding'));
  }
  if(method==='answerCreationIssue'){
   allow(e,'edit');const fields=['projectId','commandId','planId','issueId','action','text','revisionId','recheckId'];keys(p,[...fields,'routeId'],fields);const plan=read(e,p.planId,p.routeId);if(!plan.issues.some(i=>i.issueId===p.issueId))fail('CREATION_ISSUE_NOT_FOUND');const {projectId,routeId,commandId,planId,...payload}=p;return edit(e,method,payload,commandId);
  }
  fail('NOT_FOUND');
 }
 return {invoke,read,preview};
}
