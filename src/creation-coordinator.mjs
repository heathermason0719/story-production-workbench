import {canonical,hash,keys,id,fail} from './contracts.mjs';
import {creatorCommandId} from './controlled-creator.mjs';
import {delegationFor} from './control.mjs';
import {currentMemberActions} from './workspace-policy.mjs';
const responsibility='writing',toolId='codex-writer';
export function createCreationCoordinator({core,runtime,startAndWait,recoverAndRead}){
 const active=new Map();let closed=false;
 const query=(e,type,p={})=>core.query({projectId:e.projectId,type,...p}),cmd=(e,type,payload,commandId,expectedVersion=null)=>({projectId:e.projectId,type,payload,commandId,expectedVersion});
 const allow=(e,required=['controlAgent','executeAgent'])=>{const a=currentMemberActions(core,e);if(required.some(action=>!a.includes(action)))fail('ACTION_NOT_ALLOWED');core.queryForMember({projectId:e.projectId,type:'project'},e.session);};
 const edit=(e,type,payload,key)=>core.executeHumanRevision(cmd(e,type,payload,key),e.session);
 const control=(e,type,payload,key,version)=>{const r=core.controlHost([{actorId:e.actorId,actions:['contract','override','authorize','revoke']}]).execute(cmd(e,type,payload,key,version),e.session);if(r.status!=='applied')fail('CONTROL_CONFLICT',r);return r;};
 const effective=(e,t)=>query(e,'effectiveControl',{branchId:t.branchId,documentId:t.objectId,responsibility});
 const plan=(e,planId)=>{const p=query(e,'creationPlan',{planId});if(p.branchId!==e.branchId)fail('CREATION_SCOPE_MISMATCH');return p;};
 const isUnresolved=run=>run.workItems.some(w=>w.attempts.some(a=>['submitted','unknown','cancel_requested'].includes(a.runtime?.status)));
 function descendants(p,keys){const ids=new Set(keys);let changed=true;while(changed){changed=false;for(const t of p.targets)if(!ids.has(t.id)&&t.dependsOn.some(id=>ids.has(id))){ids.add(t.id);changed=true;}}return p.targets.filter(t=>ids.has(t.id));}
 function records(e,planId){const p=plan(e,planId);return query(e,'projectControl').authorizations.filter(a=>a.payload.creation&&p.versions.some(v=>v.id===a.payload.creation.planVersionId));}
 async function prepare(p,e){
  allow(e);if(!runtime)fail('WRITING_RUNTIME_NOT_CONFIGURED');const fields=['projectId','commandId','planId','expectedPlanVersion','selection','maxCalls','expiresAt'];keys(p,[...fields,'targetIds'],fields,'INVALID_CREATION_REQUEST');id(p.commandId);id(p.planId);if(!Number.isSafeInteger(p.maxCalls)||p.maxCalls<1||p.maxCalls>1000||!Number.isSafeInteger(p.expectedPlanVersion)||p.expectedPlanVersion<1||p.expiresAt!==null&&(!Number.isSafeInteger(p.expiresAt)||p.expiresAt<=Date.now()||p.expiresAt>Date.now()+7*86400000))fail('INVALID_CREATION_REQUEST');
  const journal=query(e,'creationRequest',{commandId:p.commandId});if(journal&&(journal.actorId!==e.actorId||canonical(journal.intent.request)!==canonical(p)))fail('IDEMPOTENCY_CONFLICT');
  const authorizationId=creatorCommandId(p.commandId,'authorization'),existing=query(e,'projectControl').authorizations.find(a=>a.id===authorizationId);if(existing)return existing;
  let prepared=journal?.intent.prepared;
  if(!prepared){
   const original=plan(e,p.planId);if(original.version!==p.expectedPlanVersion)fail('CREATION_PLAN_CONFLICT');const selectedRuntime=runtime.resolve?await runtime.resolve(p.selection):runtime;allow(e);
   const ids=p.targetIds??original.targets.filter(t=>!original.bindings.some(b=>b.targetId===t.id&&b.objectId===t.objectId&&b.branchId===t.branchId)).map(t=>t.id);if(!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length||ids.some(id=>!original.targets.some(t=>t.id===id&&t.role!=='basis')))fail('INVALID_CREATION_REQUEST');
   const targets=p.targetIds?descendants(original,ids):original.targets.filter(t=>ids.includes(t.id)),bindings=original.targets.map(t=>original.bindings.filter(b=>b.targetId===t.id&&b.objectId===t.objectId&&b.branchId===t.branchId).at(-1)).filter(Boolean);if(new Set(targets.map(t=>t.objectId)).size!==targets.length)fail('AMBIGUOUS_CREATION_TARGET');
   for(const x of original.executions){const run=query(e,'executionRun',{runId:x.run_id});if(targets.some(t=>t.objectId===run.spec.binding.documentId)&&isUnresolved(run))fail('EXECUTION_RECONCILIATION_REQUIRED');}
   const starts=targets.map(t=>{const state=query(e,'branchObject',{branchId:t.branchId,objectId:t.objectId}),bound=bindings.find(b=>b.targetId===t.id);if(state.head!==null&&state.head!==bound?.revisionId)fail('REDELEGATION_START_REQUIRED');return {targetId:t.id,revisionId:state.head};});
   const materials=[];for(const b of bindings){const prior=materials.find(m=>m.documentId===b.objectId);if(prior&&prior.revisionId!==b.revisionId)fail('AMBIGUOUS_CREATION_MATERIAL');if(!prior)materials.push({documentId:b.objectId,revisionId:b.revisionId,descendants:false});}
   if(!materials.length)fail('CREATION_SOURCE_REQUIRED');prepared={planVersionId:original.planVersionId,planId:p.planId,targets,starts,bindings:bindings.map(b=>b.bindingId),materials,executor:selectedRuntime.executor,controlVersion:query(e,'projectControl').version};
   try{edit(e,'recordCreationRequest',{branchId:e.branchId,intent:canonical({request:p,prepared})},p.commandId);}catch(error){const raced=query(e,'creationRequest',{commandId:p.commandId});if(error.code!=='IDEMPOTENCY_CONFLICT'||!raced||raced.actorId!==e.actorId||canonical(raced.intent.request)!==canonical(p))throw error;prepared=raced.intent.prepared;}
  }
  let version=prepared.controlVersion;const before=query(e,'projectControl').history.filter(r=>r.version<=prepared.controlVersion),foundation=before.some(r=>r.kind==='setCreationContract');
  if(!foundation)control(e,'setCreationContract',{text:'明确创作目标分别委派；项目本身不授予任何默认生成权。',rules:[],restoredFrom:null},creatorCommandId(p.commandId,'foundation'),version++);
  for(const t of prepared.targets){const scope={branchId:t.branchId,documentIds:[t.objectId],responsibility},rule={...scope,materials:prepared.materials,actions:['readContext','candidateResult','submitCandidate','execute','derive'],maxIterations:1},start=prepared.starts.find(s=>s.targetId===t.id).revisionId,resume=start===null&&query(e,'projectControl').overrides.some(r=>r.payload.scope.branchId===t.branchId&&r.payload.scope.documentIds.includes(t.objectId)&&r.payload.mode==='pause');control(e,'setUserOverride',{text:'本次连续创作：'+p.planId+'；'+t.instruction,scope,mode:start===null?(resume?'resume-plan-empty/v1':'delegate-empty/v1'):'delegate',rule,expiresAt:null,supersedes:[],startRevisionId:start,...(resume?{creationRequestId:p.commandId}:{})},creatorCommandId(p.commandId,'delegate-'+t.id),version++);}
  const scope={branchId:e.branchId,documentIds:prepared.targets.map(t=>t.objectId),responsibility};
  control(e,'authorizeProduction',{text:'一次明确委派，连续做到本次指定文字成果；自动选用不冒充人工认可。',scope,controlHashes:prepared.targets.map(t=>({documentId:t.objectId,controlHash:effective(e,t).controlHash})),executor:prepared.executor,materials:prepared.materials,expiresAt:p.expiresAt,limits:{maxCalls:p.maxCalls,maxConcurrent:1,maxInputBytes:262144,maxOutputBytes:65536,maxAmount:null},derivation:'within-scope',creation:{schema:'creation-authorization/v1',planVersionId:prepared.planVersionId,targetIds:prepared.targets.map(t=>t.id),starts:prepared.starts,bindingIds:prepared.bindings}},authorizationId,version);
  return query(e,'projectControl').authorizations.find(a=>a.id===authorizationId);
 }
 function selectionFor(p,a,targetId){
  const ids=a.payload.creation.targetIds,selected=new Map();for(const t of p.targets){const binding=p.bindings.filter(b=>b.targetId===t.id&&b.objectId===t.objectId&&b.branchId===t.branchId&&(a.payload.creation.bindingIds.includes(b.bindingId)||b.origin==='automatic'&&b.authorizationId===a.id)).at(-1);if(binding&&(!ids.includes(t.id)||t.id===targetId||binding.authorizationId===a.id))selected.set(t.id,binding);}return selected;
 }
 async function progress(e,a){
  const policy={authorizationId:a.id,responsibility,executor:a.payload.executor},saved=query(e,'creationPlanVersion',{planVersionId:a.payload.creation.planVersionId}),frozen=plan(e,saved.plan_id);
  const v=frozen.versions.find(v=>v.id===a.payload.creation.planVersionId),definition=v.payload;let advanced=true;
  while(!closed&&advanced){advanced=false;allow(e);
   for(const target of definition.targets.filter(t=>a.payload.creation.targetIds.includes(t.id))){
    if(closed)return;const current=plan(e,frozen.planId),actual=current.targets.find(t=>t.id===target.id);if(!actual||canonical(actual)!==canonical(target))continue;
    if(current.bindings.some(b=>b.targetId===target.id&&b.authorizationId===a.id&&b.origin==='automatic'))continue;
    const chosen=selectionFor(current,a,target.id);if(target.dependsOn.some(id=>!chosen.has(id)))continue;
    const originalRunId=creatorCommandId(a.id,'run-'+target.id),linked=current.executions.find(x=>x.run_id===originalRunId);let run=linked?query(e,'executionRun',{runId:linked.run_id}):null;
    try{
     const sourceBindings=[...new Map([...target.dependsOn.map(id=>chosen.get(id)),...(a.payload.creation.starts.find(s=>s.targetId===target.id).revisionId?[chosen.get(target.id)]:[])].filter(Boolean).map(b=>[b.objectId,b])).values()];
     if(!run){
      const request={schema:'context-request/v3',branchId:target.branchId,episodeIds:null,materials:sourceBindings.map(b=>({reference:{projectId:e.projectId,documentId:b.objectId,revisionId:b.revisionId},baseline:b.objectId===target.objectId?'exploration':'fixed',representation:{type:'full'}})),prompt:{id:'continuous-creation',version:'1',text:definition.instruction+'\n'+target.instruction},tools:{id:'workbench-creator',version:'1',text:canonical({planVersionId:v.id,targetId:target.id,authorizationId:a.id})},outputSchema:'text/v1',delegation:delegationFor(effective(e,target)),maxInputBytes:a.payload.limits.maxInputBytes,creation:{authorizationId:a.id,planVersionId:v.id,targetId:target.id,bindingIds:sourceBindings.map(b=>b.bindingId)}};
      const snapshot=core.execute(cmd(e,'createContextSnapshot',request,creatorCommandId(a.id,'context-'+target.id)));if(snapshot.preparationStatus!=='prepared')fail('CREATION_CONTEXT_BLOCKED');const binding={projectId:e.projectId,branchId:target.branchId,documentId:target.objectId,snapshotId:snapshot.snapshotId,inputHash:snapshot.inputHash,expectedHead:a.payload.creation.starts.find(s=>s.targetId===target.id).revisionId,toolId,allowedTools:['readContext','candidateResult','submitCandidate']};
      core.controlledExecutionHost(policy).execute(cmd(e,'createExecutionRun',{responsibility,binding,maxIterations:1,maxAttempts:1},originalRunId));edit(e,'linkCreationExecution',{planVersionId:v.id,targetId:target.id,authorizationId:a.id,runId:originalRunId},creatorCommandId(a.id,'link-'+target.id));run=query(e,'executionRun',{runId:originalRunId});
     }
     const work=run.workItems[0],attempt=work.attempts.at(-1);if(work.status==='ready'&&!attempt){await startAndWait({...e,branchId:target.branchId},target.objectId,run.runId);run=query(e,'executionRun',{runId:run.runId});}else if(isUnresolved(run))continue;
     const candidateId=run.workItems[0].candidateId;if(!candidateId)continue;const candidate=query(e,'agentCandidate',{candidateId});if(candidate.status!=='accepted'||!candidate.revisionId)continue;
     core.authorizeAgentTool(run.spec.binding,policy,'readContext');const previous=current.bindings.filter(b=>b.targetId===target.id).at(-1);edit(e,'bindCreationResult',{planId:frozen.planId,expectedPlanVersion:v.version,targetId:target.id,revisionId:candidate.revisionId,origin:'automatic',reason:'本次有界委派按用途自动选用，待创作者审阅。',authorizationId:a.id,candidateId,replaces:previous?.bindingId??null},creatorCommandId(a.id,'bind-'+target.id));advanced=true;
    }catch(error){if(error.code==='WRITING_RUNTIME_BUSY'){await new Promise(r=>setTimeout(r,300));advanced=true;break;}if(!error.code)throw error;}
   }
  }
 }
 function schedule(e,a){if(active.has(a.id))return;const pending=progress(e,a).catch(()=>{}).finally(()=>active.delete(a.id));active.set(a.id,pending);}
 async function invoke(method,p,e){
  if(method==='startCreation'){const a=await prepare(p,e);schedule(e,a);return {authorizationId:a.id,planId:p.planId};}
  if(method==='takeoverCreation'){
   allow(e,['controlAgent']);const fields=['projectId','commandId','planId','targetId','expectedPlanVersion','text'];keys(p,fields,fields);const original=plan(e,p.planId);if(original.version!==p.expectedPlanVersion)fail('CREATION_PLAN_CONFLICT');const targets=descendants(original,[p.targetId]);if(!targets.some(t=>t.id===p.targetId))fail('CREATION_TARGET_NOT_FOUND');const old=query(e,'creationRequest',{commandId:p.commandId});if(old&&canonical(old.intent.request)!==canonical(p))fail('IDEMPOTENCY_CONFLICT');const version=old?.intent.controlVersion??query(e,'projectControl').version;edit(e,'recordCreationRequest',{branchId:e.branchId,intent:canonical({request:p,controlVersion:version})},p.commandId);for(const [i,t]of targets.entries())control(e,'setUserOverride',{text:p.text,scope:{branchId:t.branchId,documentIds:[t.objectId],responsibility},mode:t.id===p.targetId?'takeover':'pause',rule:null,expiresAt:null,supersedes:[],startRevisionId:null},creatorCommandId(p.commandId,t.id),version+i);return {targetIds:targets.map(t=>t.id)};
  }
  if(method==='recoverCreation'){
   allow(e,['executeAgent']);keys(p,['projectId','planId'],['projectId','planId']);const original=plan(e,p.planId);for(const x of original.executions){const run=query(e,'executionRun',{runId:x.run_id});if(isUnresolved(run)){try{await recoverAndRead?.({...e,branchId:run.spec.binding.branchId},run.spec.binding.documentId,run.runId);}catch(error){if(!['EXECUTION_BUSY','CONTROL_NOT_CURRENT'].includes(error.code))throw error;}}}for(const a of records(e,p.planId))schedule(e,a);return {reconciled:true};
  }
  fail('NOT_FOUND');
 }
 return {invoke,resume(entries){if(!runtime||closed)return;for(const e of entries){try{allow(e);for(const a of query(e,'projectControl').authorizations.filter(a=>a.actor.actorId===e.actorId&&a.payload.creation))schedule(e,a);}catch{}}},stop(){closed=true;},async beforeReplace(e,planId,targetId,commandId){const original=plan(e,planId);if(records(e,planId).some(a=>a.payload.creation.targetIds.includes(targetId)))await invoke('takeoverCreation',{projectId:e.projectId,planId,targetId,commandId:creatorCommandId(commandId,'takeover'),expectedPlanVersion:original.version,text:'创作者改选本次成果，暂停实际依赖后继；原稿和在途结果保留。'},e);},close:async()=>{closed=true;await Promise.allSettled(active.values());}};
}
