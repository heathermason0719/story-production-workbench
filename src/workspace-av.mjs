import { watchWorkspaceQueue } from './workspace-queue.mjs';
import { keys,id,fail,newId,canonical } from './contracts.mjs';
import { delegationFor } from './control.mjs';
import { runControlledStep,controlledMockExecutor,recoverControlledObservation } from './controlled-runner.mjs';
import { probeCodex,prepareCodex,launchCodex } from './codex-executor.mjs';
import { browseAV } from './workspace-av-browse.mjs';
const toolId='workspace-av';
const mock={id:'mock-text',version:'1',model:'synthetic'};
export function workspaceAV(core,projects,{codex={probe:probeCodex,prepare:prepareCodex,launch:launchCodex}}={}){
 const active=new Map();let stopped=false;
 const q=(e,type,p={})=>core.query({projectId:e.projectId,type,...p});
 const cmd=(e,type,payload,commandId=newId(),expectedVersion=null)=>({projectId:e.projectId,type,commandId,expectedVersion,payload});
 const exec=e=>e.avCodex?{id:'codex-cli',version:e.avCodex.version,model:e.avCodex.model}:mock;
 const plan=(e,objectId)=>q(e,'avPlan',{objectId,branchId:e.branchId});
 const current=(e,objectId)=>q(e,'effectiveControl',{branchId:e.branchId,documentId:objectId,responsibility:'audiovisual'});
 const scope=(e,objectId)=>({branchId:e.branchId,documentIds:[objectId],responsibility:'audiovisual'});
 const control=(e,type,payload,commandId,expectedVersion)=>core.controlHost([{actorId:e.actorId,actions:['contract','override','authorize','revoke']}]).execute(cmd(e,type,payload,commandId,expectedVersion),e.session);
 function materials(e,p){const r=q(e,'revision',{revisionId:p.revisionId});if(r.objectId!==p.objectId||(!q(e,'projectControl').history.some(h=>h.id===p.commandId)&&plan(e,p.objectId).state.head!==r.revisionId))fail('HEAD_CONFLICT');return [{documentId:p.objectId,revisionId:r.revisionId,descendants:false},...r.inputs.map(i=>({documentId:i.objectId,revisionId:i.revisionId,descendants:false}))];}
 async function api(path,p,e){
  const allow=a=>{if(!e.actions.includes(a))fail('ACTION_NOT_ALLOWED');};
  if(path==='/api/av-browse')return browseAV(core,p,e);
  if(path==='/api/av-state'){keys(p,['projectId'],['projectId']);return {plans:q(e,'avPlans',{branchId:e.branchId}),materials:q(e,'avMaterials',{branchId:e.branchId}),control:q(e,'projectControl'),executor:exec(e),runs:q(e,'executionRuns').filter(r=>r.spec.binding.toolId===toolId&&r.spec.binding.branchId===e.branchId).map(r=>q(e,'executionRun',{runId:r.runId}))};}
  if(path==='/api/av-shot'){allow('edit');keys(p,['projectId','commandId','name','episodeId','source'],['projectId','commandId','name','episodeId','source']);return core.execute(cmd(e,'createShot',{name:p.name,displayNumber:null,episodeId:p.episodeId,position:1,source:p.source},p.commandId));}
  if(path==='/api/av-create'||path==='/api/av-save'||path==='/api/av-reference'){
   allow('edit');const fields=path.endsWith('create')?['name','episodeId','shotIds']:path.endsWith('save')?['objectId','expectedHead','proposal']:['kind','name','parentId','text'];keys(p,['projectId','commandId',...fields,...(path.endsWith('save')?['sourceRevisionId']:[])],['projectId','commandId',...fields]);
   const {projectId,commandId,...body}=p;return core.executeHumanRevision(cmd(e,path.endsWith('create')?'createAVPlan':path.endsWith('save')?'saveAVRevision':'createAVReference',{...body,branchId:e.branchId},commandId),e.session);
  }
  if(path==='/api/av-reference-save'){allow('edit');keys(p,['projectId','objectId','commandId','expectedHead','text'],['projectId','objectId','commandId','expectedHead','text']);const o=q(e,'object',{objectId:p.objectId});if(!['Character','Location','Variant','VoiceProfile'].includes(o.kind))fail('AV_REFERENCE_ROLE');return core.executeHumanRevision(cmd(e,'createRevision',{objectId:p.objectId,branchId:e.branchId,expectedHead:p.expectedHead,parentRevisionIds:p.expectedHead?[p.expectedHead]:[],content:{schema:'text/v1',text:p.text},inputs:[]},p.commandId),e.session);}
  if(path==='/api/av-impact'){keys(p,['projectId','revisionId'],['projectId','revisionId']);return q(e,'avImpact',{revisionId:p.revisionId});}
  if(path==='/api/av-recover'){allow('executeAgent');keys(p,['projectId','runId','attemptId'],['projectId','runId','attemptId']);const r=q(e,'executionRun',{runId:p.runId});if(r.spec.binding.toolId!==toolId||r.spec.binding.branchId!==e.branchId||active.has(r.runId))fail('CONTROL_SCOPE_MISMATCH');const a=r.workItems.flatMap(w=>w.attempts).find(a=>a.attemptId===p.attemptId);if(!a||a.leaseUntil>Date.now())fail('EXECUTION_BUSY');const policy=r.events.find(x=>x.kind==='createExecutionRun').payload.basis.candidateBasis.policy;if(a.runtime?.observation)return recoverControlledObservation({core,projectId:e.projectId,policy,runId:r.runId,attemptId:p.attemptId});return core.controlledExecutionHost(policy).execute(cmd(e,'reconcileControlledAttempt',{attemptId:p.attemptId}));}
  const fields=['projectId','objectId','commandId',...(path==='/api/av-start'?['revisionId','authorizationId']:['expectedVersion']),...(['/api/av-delegate','/api/av-authorize'].includes(path)?['revisionId']:[]),...(path==='/api/av-delegate'?['direction']:[])];keys(p,fields,fields);id(p.objectId);id(p.commandId);plan(e,p.objectId);
  if(path==='/api/av-delegate') {
   allow('controlAgent');const state=q(e,'projectControl'),saved=state.history.find(h=>h.id===p.commandId);
   const rule={...scope(e,p.objectId),materials:materials(e,p),actions:['readContext','candidateResult','submitCandidate','execute'],maxIterations:1};
   if(saved?.kind==='setCreationContract'||(!saved&&!state.contract))return control(e,'setCreationContract',{text:p.direction,rules:[rule],restoredFrom:null},p.commandId,p.expectedVersion);
   return control(e,'setUserOverride',{text:p.direction,scope:scope(e,p.objectId),mode:'delegate',rule,expiresAt:null,supersedes:saved?.payload.supersedes??state.overrides.filter(r=>canonical(r.payload.scope)===canonical(scope(e,p.objectId))).map(r=>r.id),startRevisionId:p.revisionId},p.commandId,p.expectedVersion);
  }
  if(path==='/api/av-takeover'||path==='/api/av-narrow'){allow('controlAgent');const rule=q(e,'projectControl').history.find(h=>h.id===p.commandId)?.payload.rule??current(e,p.objectId).rule;return control(e,'setUserOverride',{text:path.endsWith('narrow')?'收窄为只读视听上下文':'创作者接管视听准备',scope:scope(e,p.objectId),mode:path.endsWith('narrow')?'narrow':'takeover',rule:path.endsWith('narrow')?{...rule,actions:['readContext']}:null,expiresAt:null,supersedes:[],startRevisionId:null},p.commandId,p.expectedVersion);}
  if(path==='/api/av-authorize'){allow('controlAgent');const effective=current(e,p.objectId);return control(e,'authorizeProduction',{text:'明确授权所选准确视听材料的一次执行',scope:scope(e,p.objectId),controlHashes:[{documentId:p.objectId,controlHash:q(e,'projectControl').history.find(h=>h.id===p.commandId)?.payload.controlHashes?.[0]?.controlHash??effective.controlHash}],executor:exec(e),materials:materials(e,p),expiresAt:q(e,'projectControl').authorizations.find(a=>a.id===p.commandId)?.payload.expiresAt??null,limits:{maxCalls:1,maxConcurrent:1,maxInputBytes:2*1024*1024,maxOutputBytes:512*1024,maxAmount:null},derivation:'none'},p.commandId,p.expectedVersion);}
  if(path==='/api/av-start'){
   allow('executeAgent');const existing=q(e,'executionRuns').find(r=>r.runId===p.commandId);if(existing){const snap=q(e,'contextSnapshot',{snapshotId:existing.spec.binding.snapshotId});if(snap.request.tools.text!==canonical({request:p,plan:plan(e,p.objectId).sources}))fail('IDEMPOTENCY_CONFLICT');return {runId:existing.runId};}
   const effective=current(e,p.objectId);if(!effective.allowed)fail('CONTROL_NOT_CURRENT');
   const grant=q(e,'projectControl').authorizations.find(g=>g.id===p.authorizationId)?.payload;if(!grant||canonical(grant.executor)!==canonical(exec(e)))fail('AUTHORIZATION_NOT_FOUND');
   const refs=materials(e,p),view=plan(e,p.objectId);
   const snapshot=core.execute(cmd(e,'createContextSnapshot',{schema:'context-request/v1',branchId:e.branchId,episodeIds:null,materials:refs.map(m=>({reference:{projectId:e.projectId,documentId:m.documentId,revisionId:m.revisionId},baseline:m.documentId!==p.objectId&&q(e,'branchObject',{branchId:e.branchId,objectId:m.documentId}).selection===m.revisionId?'adopted':'exploration',representation:{type:'full'}})),prompt:{id:'av-proposal',version:'1',text:`${effective.reason.text}\n返回text/v1，text字段必须是完整av-plan/v1 JSON。保留结构、准确shotId/来源/引用，修改创作描述与需求；不得扩大已授权材料，不得采用。`},tools:{id:'av-proposal',version:'1',text:canonical({request:p,plan:view.sources})},outputSchema:'text/v1',delegation:delegationFor(effective),maxInputBytes:grant.limits.maxInputBytes}));
   const policy={authorizationId:p.authorizationId,responsibility:'audiovisual',executor:exec(e)},binding={projectId:e.projectId,branchId:e.branchId,documentId:p.objectId,snapshotId:snapshot.snapshotId,inputHash:snapshot.inputHash,expectedHead:p.revisionId,toolId,allowedTools:['readContext','candidateResult','submitCandidate']};
   return core.controlledExecutionHost(policy).execute(cmd(e,'createExecutionRun',{responsibility:'audiovisual',binding,maxIterations:1,maxAttempts:1},p.commandId));
  }
  fail('NOT_FOUND');
 }
 async function tick(changed){if(stopped)return;for(const e of projects){if(!changed.has(e.projectId)||!e.access?.some(a=>a.actions.includes('executeAgent')))continue;for(const item of q(e,'executionRuns')){
  if(item.spec.binding.toolId!==toolId||item.spec.binding.branchId!==e.branchId||active.has(item.runId))continue;
  const r=q(e,'executionRun',{runId:item.runId}),w=r.workItems.at(-1);if(w.status!=='ready')continue;
  const policy=r.events.find(x=>x.kind==='createExecutionRun')?.payload.basis?.candidateBasis?.policy;if(canonical(policy?.executor)!==canonical(exec(e)))continue;
  let executor;if(e.avCodex)executor={prepare:input=>{const probe=codex.probe();return codex.prepare(input,{probe,model:e.avCodex.model,reasoningEffort:e.avCodex.reasoningEffort});},launch:codex.launch};
  else {const body=JSON.parse(q(e,'revision',{revisionId:w.binding.expectedHead}).content.text);body.shots[0].description+='（本机提案）';executor=controlledMockExecutor({text:canonical(body),delayMs:500});}
  const job=runControlledStep({core,projectId:e.projectId,policy,workId:w.workId,workerId:'workspace-av',executor,leaseMs:180000,pollMs:40}).catch(()=>{}).finally(()=>active.delete(r.runId));active.set(r.runId,job);
 }}}
 const stopWatching=watchWorkspaceQueue(core,projects,tick);return {api,close:async()=>{stopped=true;await stopWatching();await Promise.allSettled([...active.values()]);}};
}
