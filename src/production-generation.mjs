import {canonical,id,keys,name,fail} from './contracts.mjs';
import {creatorCommandId} from './controlled-creator.mjs';
import {productionGenerationPlanId,productionGenerationSaveId,productionGenerationPlanTitle,productionPreviewHash,productionObjectName,isProductionGenerationIntent,productionConversionSchema} from './production.mjs';
import {combineProductionDrafts} from './production-model.mjs';
import {currentMemberActions} from './workspace-policy.mjs';

export const productionGenerationMethods=['startProductionGeneration','readProductionGeneration','listProductionGenerations','recoverProductionGeneration','takeoverProductionGeneration','readProductionGenerationConfiguration'];
const stopSchema='production-generation-stop/v1';
const safeCode=error=>typeof error?.code==='string'&&/^[A-Z][A-Z0-9_]{0,100}$/.test(error.code)?error.code:'PRODUCTION_GENERATION_INTERRUPTED';
const reasonFor=code=>({PRODUCTION_VERSION_CONFLICT:'方案已被修改，本次生成没有覆盖新内容。请查看原结果，再按当前版本选择要重做的镜头。',PRODUCTION_OPERATION_PENDING:'这份方案还有一次保存待核对，请先完成原保存。',PRODUCTION_GENERATION_STOPPED:'已停止本次生成，已保存的成果保留。',ACTION_NOT_ALLOWED:'当前操作权限已变化，本次生成暂停；已有结果保留。',AUTHORIZATION_REVOKED:'本次生成授权已撤销，已有结果保留。',CONTROL_NOT_CURRENT:'本次创作已被接手或调整，已有结果保留。',WRITING_RUNTIME_NOT_CONFIGURED:'当前没有可用的生成助手，请检查助手设置。',PRODUCTION_MODEL_COVERAGE:'模型方案未通过原文覆盖检查，未登记为完成方案。请查看生成记录。',PRODUCTION_MODEL_INVALID:'模型返回的方案结构不完整，未登记为完成方案。请查看生成记录。',PRODUCTION_MODEL_DIALOGUE_COVERAGE:'模型方案遗漏、重复或错引了对白，没有保存为制作方案。已有返回保留，可以调整创作要求后重新生成。',PRODUCTION_MODEL_SPEAKER_MISMATCH:'模型方案中的说话人与原文不一致，没有保存为制作方案。请核对人物称呼后重新生成。',PRODUCTION_MODEL_REQUIREMENTS:'模型方案缺少画面需求或对应声音素材，尚未登记为制作方案。原稿和模型返回保留。',CALL_CAP_EXHAUSTED:'本次模型调用次数已用完。已生成的提案保留在项目文件中；如需继续，请重新选择未完成的范围并确认调用上限。',PRODUCTION_MODEL_SOURCE_MISMATCH:'模型提案使用的剧本或片段与本次选定范围不一致，已阻止登记。请核对准确来源后重新生成。',AUTHORIZATION_EXPIRED:'本次生成授权已到期，已有提案保留。继续生成需要重新明确本次范围与调用条件。'}[code]??'本次生成或保存尚未完成，已有结果保留。请查看工程日志，并按原请求核对续办。');

// Orchestration only: immutable request intent uses the existing journal;
// model execution and shared allowance remain in the original coordinator.
export function createProductionGenerationService({core,production,creation,writing}){
 const q=(e,type,p={})=>core.queryForMember({projectId:e.projectId,type,...p},e.session),rows=e=>q(e,'productionRecords',{branchId:e.branchId});
 const command=(e,type,payload,commandId)=>({projectId:e.projectId,type,payload,commandId,expectedVersion:null}),edit=(e,type,payload,key)=>core.executeHumanRevision(command(e,type,payload,key),e.session);
 const allow=(e,actions)=>{const current=currentMemberActions(core,e);if(actions.some(a=>!current.includes(a)))fail('ACTION_NOT_ALLOWED');};
 const absent=requestId=>({requestId,status:'absent',result:null});
 function request(e,requestId){id(requestId);const r=rows(e).find(r=>r.requestId===requestId&&isProductionGenerationIntent(r.intent));if(r&&r.actorId!==e.actorId)fail('ACTION_NOT_ALLOWED');return r??null;}
 const stopped=(e,requestId)=>rows(e).find(r=>r.intent.schema===stopSchema&&r.intent.generationId===requestId);
 const completed=(e,requestId)=>rows(e).find(r=>r.intent.schema==='production-handoff/v1'&&r.intent.requestId===productionGenerationSaveId(requestId))?.intent;
 function optionalPlan(e,planId){try{return creation.read(e,planId);}catch(error){if(error.code==='CREATION_PLAN_NOT_FOUND')return null;throw error;}}
 function logBlock(e,requestId,error){
  const code=safeCode(error),key=creatorCommandId(requestId,'production-block-'+code);try{if(!q(e,'creationRequest',{commandId:key}))core.executeCreationControlIntent(command(e,'recordCreationRequest',{branchId:e.branchId,intent:canonical({schema:'production-generation-block/v1',generationId:requestId,code})},key),e.session);}catch(recordError){if(!['ACTION_NOT_ALLOWED','INVALID_MEMBER_SESSION'].includes(recordError.code))throw recordError;}
 }
 function read(e,requestId){
  const g=request(e,requestId);if(!g)return absent(requestId);const p=g.intent,planId=productionGenerationPlanId(requestId),plan=optionalPlan(e,planId),done=completed(e,requestId),stop=stopped(e,requestId),all=rows(e),blocks=all.filter(r=>r.intent.schema==='production-generation-block/v1'&&r.intent.generationId===requestId);let code=blocks.at(-1)?.intent.code??plan?.delivery.blocks.at(-1)?.code??null;
  const authorizationId=creatorCommandId(creatorCommandId(requestId,'generation-start'),'authorization'),targets=p.pieces.map(piece=>{const t=plan?.targets.find(t=>t.id===piece.id);let status=done?'complete':t?.binding?.origin==='automatic'?'complete':stop?'stopped':plan?.delivery.blocks.some(b=>b.targetId===piece.id)?'blocked':!t?'preparing':t.executionState===null?'ready':['submitted','running','ready'].includes(t.executionState)?'running':'blocked';return {id:piece.id,name:t?.name??(piece.shotKey?'选中镜头':'剧本')+' · '+piece.source.name,status};}),usedCalls=(plan?.usage??[]).filter(u=>u.authorizationId===authorizationId).reduce((n,u)=>n+u.used,0);
  if(plan?.activations.length&&plan.delivery.phase==='running'&&targets.some(t=>['ready','running'].includes(t.status)))code=null;
  if(!done&&plan?.activations.length&&['edit','controlAgent','executeAgent'].some(a=>!currentMemberActions(core,e).includes(a)))code='ACTION_NOT_ALLOWED';
  if(!done&&p.request.expiresAt!==null&&p.request.expiresAt<=Date.now())code='AUTHORIZATION_EXPIRED';
  let status,reason;if(done){status='complete';reason='镜头与声音方案已生成并保存，可以打开编辑和审阅。自动选用不表示你已审阅认可。';}else if(stop){status='stopped';reason='已停止本次生成，已有提案和保存结果保留；不会自动登记迟到结果。';}else if(code){status='blocked';reason=reasonFor(code);}else if(!plan?.activations.length){status='preparing';reason='已记住本次剧本范围与生成设置，正在准备镜头方案。';}else if(['blocked','paused','needs_confirmation'].includes(plan.delivery.phase)||targets.some(t=>t.status==='blocked')){status='blocked';reason=plan.delivery.reason.replaceAll('写作','生成').replaceAll('正文','提案');}else{status='running';reason=targets.every(t=>t.status==='complete')?'模型提案已保存，正在登记可编辑的镜头与声音方案。':'正在为选定剧本设计镜头与声音，完成后会自动保存。';}
  return {requestId,planId,title:p.request.title,status,reason,usedCalls,maxCalls:p.request.maxCalls,selection:p.request.selection,sources:p.sources,targets,result:done?{handoffId:done.handoffId,version:done.version}:null,...(code?{code}:{})};
 }
 function freeze(e,p){
  keys(p,['projectId','commandId','title','instruction','sources','selection','maxCalls','expiresAt','repair'],['projectId','commandId','title','instruction','selection','maxCalls','expiresAt']);id(p.commandId);name(p.title);const prior=request(e,p.commandId);if(prior){if(canonical(prior.intent.request)!==canonical(p))fail('IDEMPOTENCY_CONFLICT');return prior;}
  allow(e,['edit','createWriting','controlAgent','executeAgent']);let sources,pieces,previous=null;
  if(p.repair){keys(p.repair,['handoffId','expectedVersion','shotKeys'],['handoffId','expectedVersion','shotKeys']);const original=production.invoke('readProduction',{projectId:e.projectId,handoffId:p.repair.handoffId},e);if(original.version!==p.repair.expectedVersion)fail('PRODUCTION_VERSION_CONFLICT');if(!Array.isArray(p.repair.shotKeys)||!p.repair.shotKeys.length||new Set(p.repair.shotKeys).size!==p.repair.shotKeys.length)fail('PRODUCTION_REPAIR_SCOPE');sources=original.draft.sources;pieces=p.repair.shotKeys.map((key,i)=>{const shot=original.draft.shots.find(s=>s.key===key);if(!shot)fail('PRODUCTION_REPAIR_SCOPE');const source={...sources.find(s=>s.key===shot.sourceKey),start:shot.start,end:shot.end};return {id:'piece-'+(i+1),sourceId:'basis-'+source.key,source,shotKey:key};});previous={handoffId:original.id,version:original.version};}
  else {const preview=production.invoke('previewProduction',{projectId:e.projectId,title:p.title,sources:p.sources},e);sources=preview.draft.sources;pieces=sources.map((source,i)=>({id:'piece-'+(i+1),sourceId:'basis-'+source.key,source,shotKey:null}));}
  // This transaction precedes any await or runtime resolution: an uncertain
  // transport can always read the accepted original key without reissuing.
  edit(e,'recordProductionGeneration',{branchId:e.branchId,request:structuredClone(p),sources,pieces,previous},p.commandId);return request(e,p.commandId);
 }
 function prepare(e,g){
  const p=g.intent,r=p.request,key=part=>creatorCommandId(g.requestId,part),planId=productionGenerationPlanId(g.requestId);if(stopped(e,g.requestId))fail('PRODUCTION_GENERATION_STOPPED');allow(e,['edit','createWriting','controlAgent','executeAgent']);
  const targets=p.sources.map(s=>({id:'basis-'+s.key,objectId:s.documentId,branchId:s.branchId,episodeId:s.episodeId,role:'basis',dependsOn:[],output:false,instruction:'创作者明确选定的准确剧本，只用于本次镜头与声音设计。'}));
  for(const [i,piece] of p.pieces.entries()){
   const created=core.executeHumanOrganization(command(e,'createDocument',{name:productionObjectName(r.title,480)+' · 镜头提案 '+(i+1),purpose:'reference',episodeId:piece.source.episodeId},key('proposal-'+piece.id)),e.session),operation={schema:productionConversionSchema(p),kind:'production',sourceId:piece.sourceId,title:r.title,source:piece.source};
   targets.push({id:piece.id,objectId:created.objectId,branchId:e.branchId,episodeId:piece.source.episodeId,role:'production',dependsOn:[piece.sourceId],output:true,instruction:r.instruction+'\n交付所选准确范围的镜头与声音提案，自动选用不等于人工认可。',operation,context:[{targetId:piece.sourceId,kind:'range',start:piece.source.start,length:piece.source.end-piece.source.start}]});
  }
  const saved=edit(e,'saveCreationPlan',{planId,branchId:e.branchId,expectedPlanVersion:0,title:productionGenerationPlanTitle(r.title),instruction:r.instruction,targets},planId);
  for(const s of p.sources)edit(e,'bindCreationResult',{planId,expectedPlanVersion:1,targetId:'basis-'+s.key,revisionId:s.revisionId,origin:'human',reason:'创作者明确选择本次转换的准确剧本与范围，不代表人工批准或采用。',authorizationId:null,candidateId:null,replaces:null},key('basis-'+s.key));
  return saved;
 }
 function finish(e,g){
  if(completed(e,g.requestId)||stopped(e,g.requestId))return;const p=g.intent,plan=optionalPlan(e,productionGenerationPlanId(g.requestId));if(!plan||p.pieces.some(piece=>plan.targets.find(t=>t.id===piece.id)?.binding?.origin!=='automatic'))return;
  const pieces=p.pieces.map(piece=>{const t=plan.targets.find(t=>t.id===piece.id),candidate=q(e,'agentCandidate',{candidateId:t.binding.candidateId});if(candidate.creationResult?.schema!=='production-model-result/v1')fail('PRODUCTION_GENERATION_RESULT_MISMATCH');return {id:g.requestId+'/'+piece.id,draft:candidate.creationResult.draft};}),previous=p.previous?production.invoke('readProduction',{projectId:e.projectId,handoffId:p.previous.handoffId,version:p.previous.version},e).draft:null,draft=combineProductionDrafts({title:p.request.title,sources:p.sources,pieces,previous,shotKeys:p.request.repair?.shotKeys??[]});
  production.saveGenerated({commandId:productionGenerationSaveId(g.requestId),generationId:g.requestId,draft,previewHash:productionPreviewHash(e.projectId,e.branchId,p.sources),...(p.previous?{handoffId:p.previous.handoffId,expectedVersion:p.previous.version,reason:'按本次授权重做选中镜头，保留其余已保存内容。'}:{})},e);
 }
 async function continueOriginal(e,g){
  if(completed(e,g.requestId))return;if(stopped(e,g.requestId)){await stopChildren(e,g,stopped(e,g.requestId));return;}if(!writing)fail('WRITING_RUNTIME_NOT_CONFIGURED');
  prepare(e,g);const r=g.intent.request,planId=productionGenerationPlanId(g.requestId);await writing.invoke('startCreation',{projectId:e.projectId,commandId:creatorCommandId(g.requestId,'generation-start'),planId,expectedPlanVersion:1,selection:r.selection,maxCalls:r.maxCalls,expiresAt:r.expiresAt},e);
 }
 async function stopChildren(e,g,stop){
  const plan=optionalPlan(e,productionGenerationPlanId(g.requestId));if(!plan||!writing)return;
  for(const piece of g.intent.pieces)await writing.invoke('takeoverCreation',{projectId:e.projectId,commandId:creatorCommandId(stop.requestId,'stop-'+piece.id),planId:plan.planId,targetId:piece.id,expectedPlanVersion:1,text:stop.intent.reason},e);
 }
 return {read,logs(e,handoffId){return rows(e).filter(r=>r.actorId===e.actorId&&isProductionGenerationIntent(r.intent)).map(g=>{const r=read(e,g.requestId);return {action:'startProductionGeneration',requestId:r.requestId,planId:r.planId,handoffId:r.result?.handoffId??g.intent.previous?.handoffId??null,status:r.status,...(r.code?{code:r.code}:{})};}).filter(r=>!handoffId||r.handoffId===handoffId);},async progress(e,planId){const g=rows(e).find(r=>r.actorId===e.actorId&&isProductionGenerationIntent(r.intent)&&productionGenerationPlanId(r.requestId)===planId);if(g)try{finish(e,g);}catch(error){logBlock(e,g.requestId,error);}},async invoke(method,p,e){
  if(p.projectId!==e.projectId)fail('PROJECT_NOT_ALLOWED');
  if(method==='readProductionGenerationConfiguration'){keys(p,['projectId'],['projectId']);return writing?writing.configuration():{accounts:null,executor:null,enabled:false};}
  if(method==='listProductionGenerations'){keys(p,['projectId'],['projectId']);return rows(e).filter(r=>r.actorId===e.actorId&&isProductionGenerationIntent(r.intent)).map(r=>read(e,r.requestId));}
  if(method==='readProductionGeneration'){keys(p,['projectId','commandId'],['projectId','commandId']);return read(e,p.commandId);}
  if(method==='startProductionGeneration'){const g=freeze(e,p);try{await continueOriginal(e,g);}catch(error){logBlock(e,p.commandId,error);throw error;}return read(e,p.commandId);}
  if(method==='recoverProductionGeneration'){keys(p,['projectId','commandId'],['projectId','commandId']);const g=request(e,p.commandId);if(!g)return absent(p.commandId);try{if(completed(e,p.commandId))return read(e,p.commandId);if(stopped(e,p.commandId))await stopChildren(e,g,stopped(e,p.commandId));else{await continueOriginal(e,g);await writing.invoke('recoverCreation',{projectId:e.projectId,planId:productionGenerationPlanId(p.commandId)},e);finish(e,g);}}catch(error){logBlock(e,p.commandId,error);throw error;}return read(e,p.commandId);}
  if(method==='takeoverProductionGeneration'){keys(p,['projectId','commandId','requestId','text'],['projectId','commandId','requestId','text']);id(p.commandId);name(p.text);allow(e,['controlAgent']);const g=request(e,p.requestId);if(!g)return absent(p.requestId);if(completed(e,p.requestId))return read(e,p.requestId);core.executeCreationControlIntent(command(e,'recordProductionGenerationStop',{branchId:e.branchId,generationId:p.requestId,reason:p.text},p.commandId),e.session);await stopChildren(e,g,stopped(e,p.requestId));return read(e,p.requestId);}
  fail('NOT_FOUND');
 }};
}
