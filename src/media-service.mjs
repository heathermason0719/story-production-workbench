import {createShotTakeService,shotTakeMethods} from './shot-take-service.mjs';
import {pickId} from './shot-take-plan.mjs';
import {canonical,hash,keys,id,name,newId,fail} from './contracts.mjs';
import {creatorCommandId} from './controlled-creator.mjs';
import {currentMemberActions} from './workspace-policy.mjs';
import {createMediaRuntime} from './media-runtime.mjs';
import {workspaceMaterials} from './workspace-materials.mjs';
import {createMaterialReader} from './material-reader.mjs';
import {imageMaterials,prepareImageRun,runImageStep,reconcileImage} from './image-runner.mjs';
import {videoMaterials,prepareVideoRun,runVideoStep,reconcileVideo} from './video-runner.mjs';
import {audioMaterials,prepareAudioRun,runAudioStep,reconcileAudio} from './audio-runner.mjs';
import {inspectPNG} from './image-codec.mjs';
import {inspectAudio} from './audio-codec.mjs';

export const mediaMethods=[...shotTakeMethods,'readMediaState','readMediaConfiguration','prepareMedia','startMedia','readMediaOperation','continueMedia','stopMedia','reconcileMedia','readMediaLog','readMediaMaterials','readMediaBytes','selectMedia','previewMediaFile','importMediaFile','reuseMedia'];
const runners={image:{materials:imageMaterials,prepare:prepareImageRun,run:runImageStep,reconcile:reconcileImage,create:'createImageBatch',target:'imageTarget',batches:'imageBatches'},video:{materials:videoMaterials,prepare:prepareVideoRun,run:runVideoStep,reconcile:reconcileVideo,create:'createVideoBatch',target:'videoTarget',batches:'videoBatches'},audio:{materials:audioMaterials,prepare:prepareAudioRun,run:runAudioStep,reconcile:reconcileAudio,create:'createAudioBatch',target:'audioTarget',batches:'audioBatches'}};
const busyStatuses=['reserved','submitted','unknown','cancel_requested'];
const safeCode=e=>/^[A-Z][A-Z0-9_]{0,99}$/.test(e?.code??e??'')?(e.code??e):'MEDIA_OPERATION_FAILED';
const key=(requestId,label)=>creatorCommandId(requestId,'media:'+label);
const limit=(n,min,max)=>{if(!Number.isSafeInteger(n)||n<min||n>max)fail('INVALID_MEDIA_LIMIT');return n;};
const nonemptyIds=xs=>{if(!Array.isArray(xs)||!xs.length||xs.length>20||new Set(xs).size!==xs.length)fail('MEDIA_REQUIREMENT_SCOPE');xs.forEach(id);return [...xs];};
const decodeFile=value=>{if(typeof value!=='string'||!value.length||value.length>Math.ceil(16*1024*1024/3)*4||/[^A-Za-z0-9+/=]/.test(value))fail('INVALID_LOCAL_MEDIA');const bytes=Buffer.from(value,'base64');if(bytes.toString('base64')!==value)fail('INVALID_LOCAL_MEDIA');return bytes;};
const explain=code=>({MEDIA_RUNTIME_NOT_CONFIGURED:'尚未配置此供应商的受信本机连接。',MEDIA_EXTERNAL_PERMISSION_REQUIRED:'请明确允许本次文字材料发送给所选供应商。',MEDIA_VOICE_ASSIGNMENT_REQUIRED:'请明确选择本次台词使用的供应商声音。',AUDIO_SOURCE_KIND:'音乐、音效和环境声请接收本地 WAV 或复用已许可素材。',MEDIA_REQUEST_STOPPED:'本次制作已停止，已有素材保留。',MEDIA_UNKNOWN_RECONCILE_REQUIRED:'远端结果尚未确定，先核对原任务，不能重复提交。',MEDIA_PREPARATION_CHANGED:'准确范围或配置已变化，请重新查看本次准备。'})[code]??'本次操作尚未完成，请查看运行记录后按原请求核对。';

// Application composition of existing media domains. The maps below contain
// only active host callbacks; all intent, input, output and execution facts are
// in Core's original request, Run/Attempt and media receipt stores.
export function createMediaService({core,mediaLeases,runtime=createMediaRuntime(),reuseSources=[]}={}){
 const active=new Map(),scheduled=new Map(),entries=new Map(),errors=new Map(),timers=new Map(),querying=new Map(),queries=new Map(),leases=new Map();let closed=false;
 const forgetLease=(e,objectId,attemptId)=>{
  leases.delete(e.projectId+'/'+objectId);
  // The local resumption cache never determines whether a result is valid.
  // Loss or damage of that cache must not lose a received result or a stop.
  if(attemptId)try{mediaLeases?.forget(e,objectId,attemptId);}catch{/* Never follow or unlink an untrusted path. */}
 };
 const runtimeFor=e=>runtime.forActor?.(e.actorId)??runtime;
 const reader=createMaterialReader(core),materials=workspaceMaterials(core,{reader});
 const q=(e,type,p={})=>core.queryForMember({projectId:e.projectId,type,...p},e.session);
 const command=(e,type,payload,commandId=newId(),expectedVersion=null)=>({projectId:e.projectId,type,payload,commandId,expectedVersion});
 const edit=(e,type,payload,commandId)=>core.executeHumanRevision(command(e,type,payload,commandId),e.session);
 const allow=(e,...actions)=>{const actual=currentMemberActions(core,e);for(const action of actions)if(!actual.includes(action))fail('ACTION_NOT_ALLOWED');};
 const events=e=>{const all=[];let after=0;for(;;){const page=q(e,'events',{after,limit:200});all.push(...page);if(page.length<200)break;after=page.at(-1).sequence;}return all;};
 const result=(e,commandId)=>events(e).find(r=>r.commandId===commandId)?.result??null;
 const journal=(e,requestId)=>{const r=q(e,'creationRequest',{commandId:requestId});if(r&&r.branchId!==e.branchId)fail('CONTROL_SCOPE_MISMATCH');return r;};
 const own=(e,r)=>{if(r.actorId!==e.actorId)fail('ACTION_NOT_ALLOWED');return r;};
 function planScope(e,p){
  id(p.planId);id(p.planRevisionId);const plan=q(e,'avPlan',{branchId:e.branchId,objectId:p.planId}),version=plan.versions.find(v=>v.revisionId===p.planRevisionId);if(!version)fail('MEDIA_REQUIREMENT_SCOPE');
  const requirements=nonemptyIds(p.requirementIds).map(requirementId=>{const r=version.proposal.requirements.find(r=>r.requirementId===requirementId);if(!r||p.medium&&r.medium!==p.medium)fail('MEDIA_REQUIREMENT_SCOPE');return r;});
  return {plan,version,requirements};
 }
 function prepare(e,p,step=null){
  keys(p,['projectId','planId','planRevisionId','requirementIds','scopes','medium','configuration','selectionMode','maxCalls','maxConcurrent','externalMaterialsAllowed','voiceAssignments'],['projectId','medium','configuration','selectionMode','maxCalls','maxConcurrent','externalMaterialsAllowed']);
  if(!runners[p.medium]||!['automatic','manual'].includes(p.selectionMode)||typeof p.externalMaterialsAllowed!=='boolean')fail('INVALID_MEDIA_CONFIGURATION');
  if(p.scopes!==undefined&&['planId','planRevisionId','requirementIds'].some(k=>p[k]!==undefined))fail('MEDIA_REQUIREMENT_SCOPE');
  const scopes=p.scopes??[{planId:p.planId,planRevisionId:p.planRevisionId,requirementIds:p.requirementIds}];if(!Array.isArray(scopes)||!scopes.length||scopes.length>20)fail('MEDIA_REQUIREMENT_SCOPE');
  const seen=new Set(),selected=scopes.map(s=>{keys(s,['planId','planRevisionId','requirementIds'],['planId','planRevisionId','requirementIds']);if(seen.has(s.planId))fail('MEDIA_REQUIREMENT_SCOPE');seen.add(s.planId);return {...planScope(e,{...s,medium:p.medium}),scope:{planId:s.planId,planRevisionId:s.planRevisionId,requirementIds:[...s.requirementIds]}};});
  const count=selected.reduce((n,s)=>n+s.requirements.length,0);limit(count,1,20);limit(p.maxCalls,count,20);limit(p.maxConcurrent,1,Math.min(4,p.maxCalls));
  const frozen=runtimeFor(e).resolve({medium:p.medium,configuration:p.configuration,...(step?{historical:true}:{})}),blockers=[];
  if(!frozen.available)blockers.push({code:frozen.reason??'MEDIA_RUNTIME_NOT_CONFIGURED',message:explain(frozen.reason??'MEDIA_RUNTIME_NOT_CONFIGURED')});
  if(frozen.external&&!p.externalMaterialsAllowed)blockers.push({code:'MEDIA_EXTERNAL_PERMISSION_REQUIRED',message:explain('MEDIA_EXTERNAL_PERMISSION_REQUIRED')});
  const voiceAssignments=p.voiceAssignments??[];if(!Array.isArray(voiceAssignments)||new Set(voiceAssignments.map(v=>v.requirementId)).size!==voiceAssignments.length)fail('INVALID_MEDIA_CONFIGURATION');
  for(const v of voiceAssignments){keys(v,['requirementId','voice'],['requirementId','voice']);id(v.requirementId);if(!selected.some(s=>s.requirements.some(r=>r.requirementId===v.requirementId))||v.voice!==frozen.voice?.id)fail('MEDIA_VOICE_ASSIGNMENT_MISMATCH');}
  const targets=[];
  for(const s of selected)for(const r of s.requirements){const cue=r.targetType==='cue'?s.version.proposal.cues.find(c=>c.cueId===r.targetId):null;
   if(p.medium==='audio'&&(!cue||!['dialogue','narration'].includes(cue.kind)))blockers.push({code:'AUDIO_SOURCE_KIND',message:explain('AUDIO_SOURCE_KIND')});
   if(p.medium==='audio'&&frozen.config.provider==='bailian-qwen-speech'&&!voiceAssignments.some(v=>v.requirementId===r.requirementId))blockers.push({code:'MEDIA_VOICE_ASSIGNMENT_REQUIRED',message:explain('MEDIA_VOICE_ASSIGNMENT_REQUIRED')});
   targets.push({requirementId:r.requirementId,description:r.description,targetName:cue?({dialogue:'对白',narration:'旁白',music:'音乐',effect:'音效',ambience:'环境声'})[cue.kind]:q(e,'object',{objectId:r.targetId}).name});
  }
  const summary={planName:selected.map(s=>s.plan.name).join('、'),medium:p.medium,requirements:targets,count,model:frozen.config.model,externalMaterialNotice:runtimeFor(e).describe().externalMaterialNotice,amountGuaranteed:false};
  const request={schema:'media-operation/v1',medium:p.medium,scopes:selected.map(s=>({...s.scope,contentHash:q(e,'revision',{revisionId:s.scope.planRevisionId}).contentHash})),configuration:frozen.configuration,config:frozen.config,profileId:frozen.profileId,external:frozen.external,selectionMode:p.selectionMode,maxCalls:p.maxCalls,maxConcurrent:p.maxConcurrent,externalMaterialsAllowed:p.externalMaterialsAllowed,voiceAssignments:voiceAssignments.map(v=>({...v})),summary};
  if(step){request.take=step.take;if(step.visual)request.visual=step.visual;}
  else if(request.config.provider==='bailian-wan'&&request.config.strategy!=='text-to-video')fail('INVALID_SHOT_FRAMES');
  return {ready:blockers.length===0,blockers,summary,preparationHash:hash(canonical(request)),request};
 }
 function parse(r){try{return typeof r.intent.intent==='string'?JSON.parse(r.intent.intent):r.intent;}catch{fail('INVALID_MEDIA_OPERATION');}}
 function childRecords(e,requestId){const r=journal(e,requestId);if(!r)return [];if(r.intent.schema==='media-work/v1')return [q(e,'mediaRequest',{requestId})];if(r.intent.schema==='media-operation-group/v1')return r.intent.children.flatMap(c=>{const child=journal(e,c.requestId);return child?[q(e,'mediaRequest',{requestId:c.requestId})]:[];});return [];}
 const stops=(e,row)=>[...row.stops,...(row.intent.groupId?q(e,'mediaGroup',{requestId:row.intent.groupId}).stops:[])];
 const stopsTarget=(rows,objectId=null)=>rows.some(s=>s.intent.objectIds==null||objectId&&s.intent.objectIds.includes(objectId));
 function generatedTargets(e,row){
  if(parse(row).request?.take){
   // Each take step creates its own batch. Fetching all other batches at
   // every step also walks all their candidates, reviews and authorizations.
   try{
    const batch=q(e,row.intent.medium+'Batch',{batchId:key(row.requestId,'batch')});
    if(batch.inputMode?.requestId!==row.requestId||batch.branchId!==e.branchId)fail('MEDIA_REQUIREMENT_SCOPE');
    return batch.targets;
   }catch(error){if(error.code==='MEDIA_NOT_FOUND')return [];throw error;}
  }
  return q(e,runners[row.intent.medium].batches,{branchId:e.branchId}).filter(b=>b.inputMode?.requestId===row.requestId).flatMap(b=>b.targets);
 }
 function preparationComplete(e,row){const targets=generatedTargets(e,row),runs=new Set(q(e,'executionRuns').map(r=>r.runId));return targets.length===row.intent.requirementIds.length&&targets.every(t=>runs.has(key(row.requestId,'run:'+t.objectId)));}
 function targetRuns(e,targets,row){
  if(row&&parse(row).request?.take)return targets.flatMap(t=>{
    try{return [q(e,'executionRun',{runId:key(row.requestId,'run:'+t.objectId)})];}
    catch(error){if(error.code==='EXECUTION_NOT_FOUND')return [];throw error;}
  });
  const runs=q(e,'executionRuns').filter(r=>targets.some(t=>t.objectId===r.spec.binding.documentId));return runs.map(r=>q(e,'executionRun',{runId:r.runId}));}
 function childView(e,row){
  const p=row.intent,operation=parse(row),targets=p.config?generatedTargets(e,row):reader.registrations(e).map(t=>({...t,request:t.basis,candidates:t.candidates.filter(c=>(c.manifest?.inputMode??t.basis.inputMode)?.requestId===row.requestId)})).filter(t=>t.candidates.length);
  const stopRows=stops(e,row),runs=targetRuns(e,targets,row),view=targets.map(t=>{const run=runs.find(r=>r.spec.binding.documentId===t.objectId),work=run?.workItems[0],attempt=work?.attempts.at(-1),runtimeState=attempt?.runtime,candidate=t.candidates?.filter(c=>c.revisionId).at(-1),isStopped=stopsTarget(stopRows,t.objectId),requirementId=t.request.requirement.requirementId,selectionPending=!isStopped&&p.selectionMode==='automatic'&&candidate?.status==='accepted'&&runtimeState?.status==='succeeded'&&!row.uses.some(u=>u.intent.requirementId===requirementId);return {objectId:t.objectId,mediaRequestId:row.requestId,requirementId,status:isStopped?'stopped':runtimeState?.status??(candidate?'succeeded':work?.status??'pending'),runId:run?.runId??null,attemptId:attempt?.attemptId??null,revisionId:candidate?.revisionId??null,selectionPending,diagnostic:runtimeState?.diagnostic??errors.get(row.requestId+'/'+t.objectId)??(selectionPending?'MEDIA_SELECTION_PENDING':null)};});
  const attempts=runs.flatMap(r=>r.workItems.flatMap(w=>w.attempts)).filter(a=>a.runtime),stopped=stopsTarget(stopRows),selectionPending=view.some(t=>t.selectionPending),done=view.length===p.requirementIds.length&&view.every(t=>t.revisionId&&t.status==='succeeded'&&!t.selectionPending);
  const status=stopped?'stopped':done?'complete':view.some(t=>t.status==='unknown'||t.status==='cancel_requested')?'unknown':view.some(t=>['reserved','submitted','running'].includes(t.status))?'running':view.some(t=>['failed','late','conflict','stopped'].includes(t.status))?'partial':errors.has(row.requestId)?'blocked':'pending';
  return {requestId:row.requestId,status,medium:p.medium,planId:p.planId,planRevisionId:p.planRevisionId,requirementIds:p.requirementIds,summary:operation.request?.summary??operation.summary??{planName:q(e,'object',{objectId:p.planId}).name,count:p.requirementIds.length,medium:p.medium},targets:view,usage:{calls:attempts.length,maxCalls:p.limits?.maxCalls??0,active:attempts.filter(a=>busyStatuses.includes(a.runtime.status)).length,maxConcurrent:p.limits?.maxConcurrent??0},stopped,canContinue:(selectionPending||['pending','blocked'].includes(status))&&!!p.config&&!stopped,reason:done?null:errors.get(row.requestId)??(selectionPending?'MEDIA_SELECTION_PENDING':null),...(!p.config&&view[0]?.revisionId?{result:{objectId:view[0].objectId,revisionId:view[0].revisionId,manifest:reader.bytes(e,{objectId:view[0].objectId,revisionId:view[0].revisionId}).manifest}}:{})};
 }
 function read(e,requestId){
  id(requestId);const record=journal(e,requestId);if(!record)return {requestId,status:'absent'};
  own(e,record);
  if(record.intent.schema==='media-use/v1')return {requestId,status:'complete',result:result(e,requestId)};
  if(['media-stop/v1','media-operation-group-stop/v1'].includes(record.intent.schema))return stopView(e,record);
  if(record.intent.schema==='media-work/v1')return childView(e,q(e,'mediaRequest',{requestId}));
  if(record.intent.schema!=='media-operation-group/v1')return {requestId,status:'absent'};
  const children=childRecords(e,requestId).map(r=>childView(e,r)),request=record.intent.request,stopped=stopsTarget(q(e,'mediaGroup',{requestId}).stops),all=children.length===request.scopes.length,states=children.map(c=>c.status),status=stopped?'stopped':all&&states.every(s=>s==='complete')?'complete':states.includes('unknown')?'unknown':states.includes('running')?'running':states.some(s=>['partial','blocked','stopped'].includes(s))?'partial':'pending';
  return {requestId,status,medium:request.medium,planId:null,planRevisionId:null,requirementIds:request.scopes.flatMap(s=>s.requirementIds),summary:request.summary,children,targets:children.flatMap(c=>c.targets),usage:{calls:children.reduce((n,c)=>n+c.usage.calls,0),maxCalls:request.maxCalls,active:children.reduce((n,c)=>n+c.usage.active,0),maxConcurrent:request.maxConcurrent},stopped,canContinue:!stopped&&(!all||children.some(c=>c.canContinue)),reason:errors.get(requestId)??null};
 }
 function control(e,type,payload,commandId){
  const state=q(e,'projectControl'),existing=state.history.find(r=>r.id===commandId);if(existing){if(existing.kind!==type||canonical(existing.payload)!==canonical(payload))fail('IDEMPOTENCY_CONFLICT');return {id:existing.id,status:'applied',version:existing.version};}
  const r=core.controlHost([{actorId:e.actorId,actions:['contract','override','authorize','revoke']}]).execute(command(e,type,payload,commandId,state.version),e.session);if(r.status!=='applied')fail('CONTROL_NOT_CURRENT');return r;
 }
 function freezeChild(e,requestId,request,scope,groupId=null){
  const maxCalls=groupId?scope.requirementIds.length:request.maxCalls,voiceAssignments=request.voiceAssignments.filter(v=>scope.requirementIds.includes(v.requirementId)).map(v=>({...v,provider:request.config.provider,model:request.config.model}));
  const payload={branchId:e.branchId,planId:scope.planId,planRevisionId:scope.planRevisionId,requirementIds:scope.requirementIds,medium:request.medium,selectionMode:request.selectionMode,reason:'按本次选定的准确方案制作媒体素材',intent:canonical({schema:'media-operation/v1',request,groupId}),config:request.config,limits:{maxCalls,maxConcurrent:Math.min(request.maxConcurrent,maxCalls),maxInputBytes:2*1024*1024,maxOutputBytes:16384,maxAmount:null},externalMaterialsAllowed:request.externalMaterialsAllowed,...(groupId?{groupId}:{}),...(voiceAssignments.length?{voiceAssignments}:{})};
  edit(e,'recordMediaRequest',payload,requestId);return q(e,'mediaRequest',{requestId});
 }
 function setupChild(e,row){
  allow(e,'edit','controlAgent','executeAgent');const p=row.intent,op=parse(row),request=op.request,stopRows=stops(e,row);if(stopsTarget(stopRows))fail('MEDIA_REQUEST_STOPPED');
  const frozen=runtimeFor(e).resolve({medium:p.medium,configuration:request.configuration,historical:true});if(!frozen.available)fail(frozen.reason??'MEDIA_RUNTIME_NOT_CONFIGURED');if(canonical(frozen.config)!==canonical(p.config))fail('MEDIA_CONFIGURATION_MISMATCH');
  const {plan,version}=planScope(e,{planId:p.planId,planRevisionId:p.planRevisionId,requirementIds:p.requirementIds,medium:p.medium}),runner=runners[p.medium],inputMode={schema:'media-input/v1',requestId:row.requestId};
  const audioTargets=p.medium==='audio'?p.requirementIds.map(requirementId=>{const requirement=version.proposal.requirements.find(r=>r.requirementId===requirementId),cue=version.proposal.cues.find(c=>c.cueId===requirement.targetId);return {requirementId,timing:{anchorShotId:cue.shotIds[0],startMs:0,intendedDurationMs:5000}};}):null;
  const batch=edit(e,runner.create,{branchId:e.branchId,planId:plan.objectId,revisionId:p.planRevisionId,...(audioTargets?{targets:audioTargets}:{requirementIds:p.requirementIds}),config:p.config,inputMode},key(row.requestId,'batch'));
  const ids=batch.targets.map(t=>t.objectId),materials=[...new Map(ids.flatMap(objectId=>runner.materials(core,e.projectId,objectId)).map(m=>[m.documentId,m])).values()],base=q(e,'projectControl');
  if(!base.contract)control(e,'setCreationContract',{text:'本机媒体制作职责；每次生成单独冻结范围和调用条件。',rules:[],restoredFrom:null},key(row.requestId,'contract'));
  for(const t of batch.targets){const scope={branchId:e.branchId,documentIds:[t.objectId],responsibility:p.medium},old=q(e,'projectControl').history.find(r=>r.id===key(row.requestId,'delegate:'+t.objectId));
   const payload=old?.payload??{text:'明确委派本次准确媒体需求',scope,mode:'delegate',rule:{...scope,materials,actions:['readContext','candidateResult','submitCandidate','execute'],maxIterations:1},expiresAt:null,supersedes:[],startRevisionId:t.revisionId};
   control(e,'setUserOverride',payload,key(row.requestId,'delegate:'+t.objectId));
  }
  const authorizationId=key(row.requestId,'authorization'),existing=q(e,'projectControl').authorizations.find(a=>a.id===authorizationId),executor={id:p.config.provider,version:p.config.adapterVersion,model:p.config.model},scope={branchId:e.branchId,documentIds:ids,responsibility:p.medium};
  const payload=existing?.payload??{text:'本次明确媒体制作；首个有效结果可按所选方式继续；金额未知。',scope,materials,executor,controlHashes:ids.map(documentId=>({documentId,controlHash:q(e,'effectiveControl',{branchId:e.branchId,documentId,responsibility:p.medium}).controlHash})),expiresAt:null,limits:p.limits,derivation:'none',media:{schema:'media-authorization/v1',requestId:row.requestId}};
  control(e,'authorizeProduction',payload,authorizationId);
  for(const t of batch.targets)if(!stopsTarget(stopRows,t.objectId))runner.prepare({core,projectId:e.projectId,objectId:t.objectId,authorizationId,commandId:key(row.requestId,'run:'+t.objectId)});
 }
 function start(e,requestId,request,preparationHash,child=false){
  if(!child&&(request?.take||request?.visual))fail('MEDIA_REQUIREMENT_SCOPE');
  allow(e,'edit','controlAgent','executeAgent');id(requestId);if(request?.schema!=='media-operation/v1'||hash(canonical(request))!==preparationHash)fail('MEDIA_PREPARATION_CHANGED');
  const existing=journal(e,requestId);if(existing){own(e,existing);const original=existing.intent.schema==='media-operation-group/v1'?existing.intent.request:parse(existing).request;if(canonical(original)!==canonical(request))fail('IDEMPOTENCY_CONFLICT');}
  else{
   const prepared=prepare(e,{projectId:e.projectId,medium:request.medium,scopes:request.scopes.map(({contentHash,...s})=>s),configuration:request.configuration,selectionMode:request.selectionMode,maxCalls:request.maxCalls,maxConcurrent:request.maxConcurrent,externalMaterialsAllowed:request.externalMaterialsAllowed,voiceAssignments:request.voiceAssignments},child?{take:request.take,visual:request.visual}:null);
   if(canonical(prepared.request)!==canonical(request))fail('MEDIA_PREPARATION_CHANGED');if(!prepared.ready)fail(prepared.blockers[0].code);
   if(request.scopes.length>1)edit(e,'recordMediaGroup',{branchId:e.branchId,request,children:request.scopes.map((scope,i)=>({requestId:key(requestId,'scope:'+i),scope}))},requestId);
  }
  if(existing&&read(e,requestId).stopped)fail('MEDIA_REQUEST_STOPPED');
  const records=request.scopes.map((scope,i)=>freezeChild(e,request.scopes.length===1?requestId:key(requestId,'scope:'+i),request,scope,request.scopes.length>1?requestId:null));
  for(const row of records)try{if(!stopsTarget(stops(e,row))&&!preparationComplete(e,row))setupChild(e,row);errors.delete(row.requestId);}catch(error){errors.set(row.requestId,safeCode(error));throw error;}
  entries.set(e.projectId+'/'+e.actorId,e);schedule(e,requestId);return read(e,requestId);
 }
 function selectAutomatic(e,row,target){
  if(row.intent.selectionMode!=='automatic')return;
  const current=q(e,'mediaRequest',{requestId:row.requestId}),requirementId=target.request.requirement.requirementId;if(current.uses.some(u=>u.intent.requirementId===requirementId)){errors.delete(row.requestId+'/'+target.objectId);return;}
  const candidate=target.candidates.find(c=>c.status==='accepted'&&c.revisionId&&c.basis.policy?.authorizationId===key(row.requestId,'authorization'));if(!candidate)return;
  const link=parse(row).request?.take;
  const commandId=link&&row.intent.medium==='image'?pickId(link.id,target.request.requirement.targetId):key(row.requestId,'automatic:'+target.objectId);
  edit(e,'recordMediaUse',{branchId:e.branchId,requestId:row.requestId,objectId:target.objectId,revisionId:candidate.revisionId,expectedUseId:null,origin:'automatic',reason:'本次范围内首个通过格式、来源和字节核验的已接收候选；未代替人工审阅。',candidateId:candidate.candidateId,authorizationId:key(row.requestId,'authorization')},commandId);
  errors.delete(row.requestId+'/'+target.objectId);
 }
 function schedule(e,requestId){if(closed)return;const sk=e.projectId+'/'+requestId;if(scheduled.has(sk))return;const task=Promise.resolve().then(()=>pump(e,requestId)).catch(error=>errors.set(requestId,safeCode(error))).finally(()=>scheduled.delete(sk));scheduled.set(sk,task);}
 async function pump(e,requestId){
  if(closed)return;const op=read(e,requestId);if(op.stopped)return;
  const rows=childRecords(e,requestId),limitConcurrent=op.usage.maxConcurrent;
  for(const row of rows){
   const stopRows=stops(e,row);if(stopsTarget(stopRows)||!row.intent.config)continue;
   const p=row.intent,runner=runners[p.medium],targets=generatedTargets(e,row);
   for(const target of targets){
    const objectId=target.objectId,jobId=e.projectId+'/'+objectId;if(stopsTarget(stopRows,objectId))continue;
    try{
      selectAutomatic(e,row,target);
      const link=parse(row).request?.take;
      if(link&&target.candidates.some(c=>c.status==='accepted'&&c.revisionId))takes.schedule(e,link.id);
    }catch(error){errors.set(row.requestId+'/'+objectId,safeCode(error));}
    const runId=key(row.requestId,'run:'+objectId),listed=q(e,'executionRuns').find(r=>r.runId===runId);if(!listed||active.has(jobId))continue;
    const run=q(e,'executionRun',{runId}),work=run.workItems[0];if(work.status!=='ready'||work.attempts.length)continue;
    const frozen=runtimeFor(e).resolve({medium:p.medium,configuration:parse(row).request.configuration,historical:true});
    if(canonical(frozen.config)!==canonical(p.config)||!frozen.available){errors.set(row.requestId,'MEDIA_RUNTIME_NOT_CONFIGURED');continue;}
    if(read(e,requestId).usage.active>=limitConcurrent)continue;
    allow(e,'edit','controlAgent','executeAgent');const policy={authorizationId:key(row.requestId,'authorization'),responsibility:p.medium,executor:{id:p.config.provider,version:p.config.adapterVersion,model:p.config.model}};
    const take=parse(row).request.take;
    const job=runner.run({core,projectId:e.projectId,workId:work.workId,workerId:'studio-media',policy,
     executor:runtimeFor(e).executor(frozen),leaseMs:take&&p.medium!=='audio'?900000:180000,pollMs:250,
     onClaim:a=>{
      errors.delete(row.requestId+'/'+objectId);leases.set(jobId,a);
      if(take)try{mediaLeases?.save(e,objectId,a);}catch{/* Same-process receipt still uses the original in-memory lease. */}
     }})
     .then(()=>{try{selectAutomatic(e,q(e,'mediaRequest',{requestId:row.requestId}),q(e,runner.target,{objectId}));}catch(error){errors.set(row.requestId+'/'+objectId,safeCode(error));}automaticQuery(e,requestId,row.requestId,objectId);})
     .catch(error=>{errors.set(row.requestId+'/'+objectId,safeCode(error));const a=leases.get(jobId);if(a){const attempt=q(e,'executionRun',{runId}).workItems.flatMap(w=>w.attempts).find(x=>x.attemptId===a.attemptId);if(attempt?.runtime&&['submitted','reserved'].includes(attempt.runtime.status))try{core.controlledExecutionHost(policy).execute(command(e,'recordControlledOutcome',{attemptId:a.attemptId,workerId:'studio-media',status:'unknown',diagnostic:'MEDIA_SUBMISSION_UNCONFIRMED',usage:null}),a.leaseKey);}catch{}}}).finally(()=>{
      active.delete(jobId);
      if(take){
       try{
        const target=read(e,row.requestId).targets.find(t=>t.objectId===objectId);
        if(target&&target.status!=='unknown')forgetLease(e,objectId,target.attemptId);
       }catch(error){errors.set(row.requestId+'/'+objectId,safeCode(error));}
       takes.schedule(e,take.id);
      }else schedule(e,requestId);
     });
    active.set(jobId,job);
   }
  }
 }
 const queryKey=(requestId,objectId)=>requestId+'/'+objectId;
 function following(requestId,objectId){
  const k=queryKey(requestId,objectId);
  return timers.has(k)||querying.has(k);
 }
 function stopFollowing(requestId,objectId){
  const k=queryKey(requestId,objectId);clearTimeout(timers.get(k));timers.delete(k);
 }
 function automaticQuery(e,groupId,requestId,objectId){
  if(closed||following(requestId,objectId))return;
  const k=queryKey(requestId,objectId),row=q(e,'mediaRequest',{requestId}),op=parse(row).request;
  const policy=runtimeFor(e).queryPolicy?.(row.intent.medium,op.configuration)??{automatic:false},count=queries.get(k)??0;
  if(!policy.automatic||count>=policy.maxQueries)return;
  const target=read(e,requestId).targets.find(t=>t.objectId===objectId);
  if(target?.status!=='unknown')return;
  // Only follow a task the service has acknowledged. A dropped submission
  // with no task ID needs reconciliation, never another POST or a busy loop.
  if(op.take&&!/^(IMAGE|BAILIAN)_(QUERY_REQUIRED|REMOTE_PENDING_OR_UNKNOWN|QUERY_UNCONFIRMED)$/.test(target.diagnostic??''))return;
  const timer=setTimeout(async()=>{
    timers.delete(k);if(closed)return;
    queries.set(k,count+1);
    try{
     await reconcile(e,requestId,objectId);
     if(!op.take)schedule(e,groupId);
     automaticQuery(e,groupId,requestId,objectId);
    }catch(error){errors.set(k,safeCode(error));}
  },policy.intervalMs);
  timer.unref?.();timers.set(k,timer);
 }
 function reconcile(e,requestId,objectId){
  allow(e,'executeAgent');own(e,journal(e,requestId)??fail('MEDIA_REQUEST_NOT_FOUND'));
  const k=queryKey(requestId,objectId),existing=querying.get(k);
  if(existing)return existing;
  const job=reconcileOne(e,requestId,objectId).finally(()=>querying.delete(k));
  querying.set(k,job);return job;
 }
 async function reconcileOne(e,requestId,objectId){
  allow(e,'executeAgent');const row=childRecords(e,requestId).find(r=>read(e,r.requestId).targets.some(t=>t.objectId===objectId));if(!row)fail('MEDIA_REQUIREMENT_SCOPE');own(e,row);const runner=runners[row.intent.medium],t=read(e,row.requestId).targets.find(t=>t.objectId===objectId);if(active.has(e.projectId+'/'+objectId))fail('EXECUTION_BUSY');if(!t.attemptId)fail('EXECUTION_NOT_FOUND');
  if(['succeeded','failed','late','conflict'].includes(t.status))return read(e,requestId);
  const frozen=runtimeFor(e).resolve({medium:row.intent.medium,configuration:parse(row).request.configuration,historical:true});if(canonical(frozen.config)!==canonical(row.intent.config))fail('MEDIA_CONFIGURATION_MISMATCH');
  const linked=parse(row).request?.take;
  const lease=leases.get(e.projectId+'/'+objectId)??(linked?mediaLeases?.load(e,objectId,t.attemptId):null);
  await runner.reconcile({core,projectId:e.projectId,runId:t.runId,attemptId:t.attemptId,adapter:runtimeFor(e).executor(frozen),...(lease?.attemptId===t.attemptId&&lease.leaseUntil>Date.now()?{leaseKey:lease.leaseKey}:{})});
  try{selectAutomatic(e,q(e,'mediaRequest',{requestId:row.requestId}),q(e,runner.target,{objectId}));}catch(error){errors.set(row.requestId+'/'+objectId,safeCode(error));}const op=parse(row);
  const result=read(e,requestId);
  if(linked){
   if(result.targets.find(i=>i.objectId===objectId)?.status!=='unknown')forgetLease(e,objectId,t.attemptId);
   takes.schedule(e,linked.id);
  }else schedule(e,op.groupId??row.requestId);
  return result;
 }
 function stopParts(e,p){const rows=childRecords(e,p.requestId),allTargets=rows.flatMap(r=>childView(e,r).targets);return {rows,allTargets,parts:rows.map(row=>({row,targetIds:allTargets.filter(t=>t.mediaRequestId===row.requestId&&(p.objectIds==null||p.objectIds.includes(t.objectId))).map(t=>t.objectId)})).filter(part=>p.objectIds==null||part.targetIds.length)};}
 function stopView(e,record){
  const p=record.intent,isGroup=p.schema==='media-operation-group-stop/v1',{parts}=stopParts(e,p),history=q(e,'projectControl').history;
  const complete=parts.every(({row,targetIds})=>(!isGroup||journal(e,key(record.requestId,row.requestId)))&&(!targetIds.length||history.some(c=>c.id===key(record.requestId,'control:'+row.requestId))));
  return {requestId:record.requestId,status:complete?'complete':'pending',action:'stop',canContinue:!complete,stopped:true,result:result(e,record.requestId)};
 }
 function stop(e,p){
  allow(e,'edit','controlAgent');id(p.commandId);id(p.requestId);name(p.reason);if(!['stop','takeover'].includes(p.mode))fail('INVALID_MEDIA_OPERATION');if(p.objectIds!==null)nonemptyIds(p.objectIds);
  const record=own(e,journal(e,p.requestId)??fail('MEDIA_REQUEST_NOT_FOUND')),isGroup=record.intent.schema==='media-operation-group/v1',{allTargets,parts}=stopParts(e,p);if(p.objectIds?.some(objectId=>!allTargets.some(t=>t.objectId===objectId)))fail('MEDIA_REQUIREMENT_SCOPE');
  if(isGroup)edit(e,'recordMediaGroupStop',{branchId:e.branchId,requestId:p.requestId,objectIds:p.objectIds,reason:p.reason,mode:p.mode},p.commandId);
  for(const {row,targetIds} of parts){
   for(const objectId of targetIds){
    stopFollowing(row.requestId,objectId);
    if(parse(row).request?.take)forgetLease(e,objectId,allTargets.find(t=>t.objectId===objectId)?.attemptId);
   }
   edit(e,'recordMediaStop',{branchId:e.branchId,requestId:row.requestId,objectIds:p.objectIds===null?null:targetIds,reason:p.reason,mode:p.mode},isGroup?key(p.commandId,row.requestId):p.commandId);
   if(targetIds.length)control(e,'setUserOverride',{text:p.reason,scope:{branchId:e.branchId,documentIds:targetIds,responsibility:row.intent.medium},mode:p.mode==='takeover'?'takeover':'cancel',rule:null,expiresAt:null,supersedes:[],startRevisionId:null},key(p.commandId,'control:'+row.requestId));
  }return read(e,p.requestId);
 }
 function localTarget(e,p,reuse=false){const t=reader.registrations(e).find(t=>t.basis.planId===p.planId&&t.basis.planRevisionId===p.planRevisionId&&t.basis.requirement.requirementId===p.requirementId&&t.source===(reuse?'reuse':'local'));return {objectId:t?.objectId??null,expectedHead:t?.state.head??null};}
 function localPreview(e,p,target=localTarget(e,p)){
  const {plan,version,requirements}=planScope(e,{planId:p.planId,planRevisionId:p.planRevisionId,requirementIds:[p.requirementId],medium:p.medium}),requirement=requirements[0];if(!['image','audio'].includes(p.medium))fail('INVALID_LOCAL_MEDIA');
  if(p.medium==='audio'){const cue=version.proposal.cues.find(c=>c.cueId===requirement.targetId);if(!cue||!['music','effect','ambience'].includes(cue.kind))fail('AUDIO_SOURCE_KIND');}
  const bytes=decodeFile(p.base64),manifest=p.medium==='image'?inspectPNG(bytes):inspectAudio(bytes),contentHash=hash(bytes),previewHash=hash(canonical({projectId:e.projectId,branchId:e.branchId,planId:p.planId,planRevisionId:p.planRevisionId,requirementId:p.requirementId,medium:p.medium,contentHash,target}));
  return {previewHash,contentHash,manifest,summary:{planName:plan.name,description:requirement.description},bytes,target};
 }
 function receive(e,p,reuse=false){
  allow(e,'edit');id(p.commandId);const original=journal(e,p.commandId),stored=original?parse(own(e,original)):null,{base64,...input}=p;
  if(stored&&(stored.schema!=='media-local-operation/v1'||stored.kind!==(reuse?'reuse':'import')||canonical(stored.input)!==canonical(input)||!reuse&&hash(decodeFile(base64))!==stored.contentHash))fail('IDEMPOTENCY_CONFLICT');
  const received=result(e,key(p.commandId,'receive'));if(received)return {requestId:p.commandId,...received};
  const requirement=planScope(e,{planId:p.planId,planRevisionId:p.planRevisionId,requirementIds:[p.requirementId]}),r=requirement.requirements[0],medium=r.medium;
  const target=stored?.target??localTarget(e,p,reuse);let preview,source;if(reuse){source=[...reuseSources,...core.reuseSources(e.projectId)].find(s=>s.originHash===p.originHash);if(!source)fail('REUSE_SOURCE_NOT_ALLOWED');}
  else{preview=localPreview(e,p,target);if(preview.previewHash!==p.previewHash)fail('MEDIA_PREPARATION_CHANGED');}
  const operation={schema:'media-local-operation/v1',kind:reuse?'reuse':'import',input,target,...(!reuse?{contentHash:preview.contentHash}:{})};
  edit(e,'recordMediaRequest',{branchId:e.branchId,planId:p.planId,planRevisionId:p.planRevisionId,requirementIds:[p.requirementId],medium,selectionMode:'manual',reason:reuse?'明确复用已许可素材':'明确接收本地文件',intent:canonical(operation),config:null,limits:null,externalMaterialsAllowed:false},p.commandId);
  const basis={branchId:e.branchId,planId:p.planId,planRevisionId:p.planRevisionId,requirementId:p.requirementId,...target,inputMode:{schema:'media-input/v1',requestId:p.commandId}},cue=requirement.version.proposal.cues.find(c=>c.cueId===r.targetId),timing=p.timing??(medium==='audio'?{anchorShotId:cue.shotIds[0],startMs:0,intendedDurationMs:5000}:null);
  const response=reuse?core.receiveReusedMedia(command(e,'receiveReusedMedia',{...basis,originHash:p.originHash,usage:p.usage,timing},key(p.commandId,'receive')),e.session,source):medium==='image'?core.receiveLocalImage(command(e,'receiveLocalImage',{...basis,contentHash:preview.contentHash,source:p.source},key(p.commandId,'receive')),e.session,preview.bytes):core.receiveLocalAudio(command(e,'receiveLocalAudio',{...basis,contentHash:preview.contentHash,source:p.source,timing},key(p.commandId,'receive')),e.session,preview.bytes);
  return {requestId:p.commandId,...response};
 }
 function states(e){
  const groups=q(e,'mediaGroups',{branchId:e.branchId}).filter(r=>r.actorId===e.actorId),children=new Set(groups.flatMap(r=>r.intent.children.map(c=>c.requestId))),requests=q(e,'mediaRequests',{branchId:e.branchId}).filter(r=>r.actorId===e.actorId&&!children.has(r.requestId)&&!parse(r).request?.take);return [...groups,...requests].map(r=>read(e,r.requestId));
 }
 const takes=createShotTakeService({q,edit,journal,allow,runtimeFor,active:(projectId,objectId)=>active.has(projectId+'/'+objectId),prepareMedia:prepare,startMedia:start,stopMedia:stop,reconcile,following,follow:(e,id,objectId)=>automaticQuery(e,id,id,objectId),errors});
 async function invoke(method,p,e){
  if(p.projectId!==e.projectId)fail('PROJECT_NOT_ALLOWED');q(e,'project');
  if(shotTakeMethods.includes(method))return takes.invoke(method,p,e);
  if(method==='readMediaConfiguration'){keys(p,['projectId'],['projectId']);return runtimeFor(e).describe();}
  if(method==='readMediaState'){
   keys(p,['projectId'],['projectId']);const records=q(e,'productionRecords',{branchId:e.branchId}).filter(r=>r.intent.schema==='production-handoff/v1'),plans=q(e,'avPlans',{branchId:e.branchId}).map(plan=>({...plan,versions:plan.versions.map(v=>{const m=records.filter(r=>r.intent.plans.some(p=>p.objectId===plan.objectId&&p.revisionId===v.revisionId)).at(-1)?.intent;return {...v,contentHash:q(e,'revision',{revisionId:v.revisionId}).contentHash,production:m?{handoffId:m.handoffId,version:m.version,shotKeys:m.shots.map(s=>({shotId:s.shotId,key:s.key}))}:null};})}));
   const sources=[...reuseSources,...core.reuseSources(e.projectId)].filter((s,i,a)=>a.findIndex(x=>x.originHash===s.originHash)===i);return {schema:'studio-media/v1',plans,operations:states(e),configuration:runtimeFor(e).describe(),actions:currentMemberActions(core,e),reuseSources:sources.map(s=>({...s}))};
  }
  if(method==='prepareMedia')return prepare(e,p);
  if(method==='startMedia'){keys(p,['projectId','commandId','preparationHash','request'],['projectId','commandId','preparationHash','request']);return start(e,p.commandId,p.request,p.preparationHash);}
  if(method==='readMediaOperation'){keys(p,['projectId','requestId'],['projectId','requestId']);return read(e,p.requestId);}
  if(method==='continueMedia'){keys(p,['projectId','requestId'],['projectId','requestId']);const r=own(e,journal(e,p.requestId)??fail('MEDIA_REQUEST_NOT_FOUND'));if(['media-stop/v1','media-operation-group-stop/v1'].includes(r.intent.schema)){const intent=r.intent;if(!intent.mode)fail('MEDIA_OPERATION_NOT_CONTINUABLE');stop(e,{commandId:r.requestId,requestId:intent.requestId,objectIds:intent.objectIds??null,reason:intent.reason,mode:intent.mode});return read(e,r.requestId);}const request=r.intent.schema==='media-operation-group/v1'?r.intent.request:parse(r).request;if(!request)fail('MEDIA_FILE_REQUIRED');return start(e,p.requestId,request,hash(canonical(request)));}
  if(method==='stopMedia'){keys(p,['projectId','commandId','requestId','objectIds','reason','mode'],['projectId','commandId','requestId','objectIds','reason','mode']);return stop(e,p);}
  if(method==='reconcileMedia'){keys(p,['projectId','requestId','objectId'],['projectId','requestId','objectId']);return reconcile(e,p.requestId,p.objectId);}
  if(method==='readMediaLog'){keys(p,['projectId','requestId'],['projectId']);return {entries:(p.requestId?[read(e,p.requestId)]:states(e)).map(v=>({requestId:v.requestId,medium:v.medium,status:v.status,usage:v.usage,targets:(v.targets??[]).map(t=>({objectId:t.objectId,status:t.status,diagnostic:t.diagnostic? safeCode(t.diagnostic):null}))}))};}
  if(method==='readMediaMaterials')return materials.api('/api/material-state',p,e);
  if(method==='readMediaBytes')return materials.api('/api/material-bytes',p,e);
  if(method==='selectMedia'){
   keys(p,['projectId','commandId','requestId','objectId','revisionId','expectedUseId','reason'],['projectId','commandId','requestId','objectId','revisionId','expectedUseId','reason']);allow(e,'edit');const target=reader.registrations(e).find(t=>t.objectId===p.objectId),row=childRecords(e,p.requestId).find(r=>target&&r.intent.planId===target.basis.planId&&r.intent.planRevisionId===target.basis.planRevisionId&&r.intent.medium===target.medium&&r.intent.requirementIds.includes(target.basis.requirement.requirementId));if(!row)fail('MEDIA_REQUIREMENT_SCOPE');return edit(e,'recordMediaUse',{branchId:e.branchId,requestId:row.requestId,objectId:p.objectId,revisionId:p.revisionId,expectedUseId:p.expectedUseId,origin:'human',reason:p.reason,candidateId:null,authorizationId:null},p.commandId);
  }
  if(method==='previewMediaFile'){keys(p,['projectId','planId','planRevisionId','requirementId','medium','base64'],['projectId','planId','planRevisionId','requirementId','medium','base64']);const {bytes,target,...value}=localPreview(e,p);return value;}
  if(method==='importMediaFile'){keys(p,['projectId','commandId','planId','planRevisionId','requirementId','medium','base64','previewHash','source','timing'],['projectId','commandId','planId','planRevisionId','requirementId','medium','base64','previewHash','source']);return receive(e,p);}
  if(method==='reuseMedia'){keys(p,['projectId','commandId','planId','planRevisionId','requirementId','originHash','usage','timing'],['projectId','commandId','planId','planRevisionId','requirementId','originHash','usage']);return receive(e,p,true);}
  fail('NOT_FOUND');
 }
 return {invoke,resume(authorizedEntries){if(closed)return;for(const e of authorizedEntries){entries.set(e.projectId+'/'+e.actorId,e);takes.resume(e);for(const operation of states(e))if(!operation.stopped&&operation.status!=='complete')schedule(e,operation.requestId);}},async close(){closed=true;await takes.close();for(const timer of timers.values())clearTimeout(timer);timers.clear();await Promise.allSettled([...scheduled.values(),...active.values(),...querying.values()]);}};
}
