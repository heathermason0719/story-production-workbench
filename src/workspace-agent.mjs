import { watchWorkspaceQueue } from './workspace-queue.mjs';
import { keys,id,name,fail,newId,canonical,hash } from './contracts.mjs';
import { delegationFor,controlCommands } from './control.mjs';
import { runControlledStep,controlledMockExecutor,recoverControlledObservation } from './controlled-runner.mjs';

export const workspaceExecutor=Object.freeze({id:'mock-text',version:'1',model:'synthetic'});
const toolId='workspace-mock-writer';
const cmd=(projectId,type,payload,commandId=newId())=>({projectId,commandId,type,expectedVersion:null,payload});
const snapshotKey=key=>{const h=hash('workspace-context:'+key);return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-8${h.slice(17,20)}-${h.slice(20,32)}`;};
const policyFor=run=>run.events.find(e=>e.kind==='createExecutionRun')?.payload.basis?.candidateBasis?.policy??null;
const mockPolicy=p=>p&&canonical(p.executor)===canonical(workspaceExecutor);

// A local trusted adapter only. No second queue or browser-owned control facts.
export function workspaceAgent(core,projects) {
 let stopped=false,ticking=false;const active=new Map();
 const q=(projectId,type,fields={})=>core.query({projectId,type,...fields});
 const runs=projectId=>q(projectId,'executionRuns').map(r=>q(projectId,'executionRun',{runId:r.runId}));
 function blocked(run,control,all) {
  if(run.status==='completed')return null;
  const w=run.workItems.at(-1),a=w?.attempts.at(-1),p=policyFor(run);
  if(!mockPolicy(p)||run.spec.binding.toolId!==toolId)return '此工作区不派发该执行器或历史工程任务';
  if(a?.runtime&&['unknown','cancel_requested'].includes(a.runtime.status))return '需核对：外部状态未确认；不会自动重发';
  if(a?.runtime?.status==='submitted'&&!active.has(run.runId))return '本宿主未持有该提交的执行句柄；租期结束后可核对，不重发';
  if(a?.runtime?.observation&&!a.runtime.delivery)return '已保全产物，等待恢复接收';
  if(['failed','interrupted','conflict'].includes(w.status)||a?.runtime&&['late','cancelled','failed','conflict'].includes(a.runtime.status))return '此项已停止；保留产物与来源，选择准确版本重新委派';
  const b=w.binding,e=q(b.projectId,'effectiveControl',{branchId:b.branchId,documentId:b.documentId,responsibility:run.spec.responsibility});
  const grant=control.authorizations.find(g=>g.id===p.authorizationId)?.payload;
  if(!e.allowed)return `职责已停止：${e.mode} · ${e.reason.text}`;
  if(!grant||grant.controlHashes.find(h=>h.documentId===b.documentId)?.controlHash!==e.controlHash)return '控制已改变，旧计划不再有效；需要准确起点和新调用授权';
  if(control.history.some(r=>r.kind==='revokeProductionAuthorization'&&r.payload.authorizationId===p.authorizationId))return '调用授权已撤销';
  if(grant.expiresAt!==null&&grant.expiresAt<=Date.now())return '调用授权已到期';
  if(w.status==='succeeded'&&(grant.derivation!=='within-scope'||!e.rule.actions.includes('derive')))return '未获连续派生许可；选择单轮或重新明确委派';
  const snapshot=q(b.projectId,'contextSnapshot',{snapshotId:b.snapshotId});
  for(const m of snapshot.request.materials){const state=q(b.projectId,'branchObject',{branchId:b.branchId,objectId:m.reference.documentId});
   const expected=w.status==='succeeded'&&m.reference.documentId===b.documentId?q(b.projectId,'agentCandidate',{candidateId:w.candidateId}).revisionId:m.reference.revisionId;
   if(w.status==='succeeded'&&m.reference.documentId!==b.documentId){const next=m.baseline==='adopted'?state.selection:state.head;for(const permits of [grant.materials,e.rule.materials]){const permit=permits.find(x=>x.documentId===m.reference.documentId);if(!permit||(!permit.descendants&&next!==permit.revisionId))return '参考材料已超出准确授权范围；请核对并重新委派';}}
   if((w.status!=='succeeded'||m.reference.documentId===b.documentId)&&(m.baseline==='adopted'?state.selection:state.head)!==expected)return '输入版本已改变；选择准确版本重新委派';
  }
  const ds=all.flatMap(r=>r.workItems.flatMap(w=>w.attempts.map(a=>a.runtime))).filter(d=>d?.authorizationId===p.authorizationId);
  if(w.status!=='running'&&ds.length>=grant.limits.maxCalls)return '调用机会已用尽';
  if(w.status!=='running'&&ds.filter(d=>['reserved','submitted','unknown','cancel_requested'].includes(d.status)).length>=grant.limits.maxConcurrent)return '等待共享并发额度；unknown/取消待确认继续占额';
  return null;
 }
 function state(e,p) {
  const control=q(e.projectId,'projectControl'),all=runs(e.projectId);
  const dispatches=all.flatMap(r=>r.workItems.flatMap(w=>w.attempts.map(a=>a.runtime))).filter(Boolean);
  const budgets=control.authorizations.map(a=>{const ds=dispatches.filter(d=>d.authorizationId===a.id);return {authorizationId:a.id,usedCalls:ds.length,remainingCalls:Math.max(0,a.payload.limits.maxCalls-ds.length),occupied:ds.filter(d=>['reserved','submitted','unknown','cancel_requested'].includes(d.status)).length};});
  const selection=q(e.projectId,'branchObject',{branchId:e.branchId,objectId:p.objectId}).selection;
  const reviews=q(e.projectId,'reviewHistory',{branchId:e.branchId,objectId:p.objectId});
  const candidate=candidateId=>{const c=q(e.projectId,'agentCandidate',{candidateId});return {...c,reviewStatus:!c.revisionId?'冲突产物（未形成修订）':selection===c.revisionId?'正式采用':reviews.some(r=>r.revisionId===c.revisionId&&r.action==='approveRevision')?'已有批准记录，采用需复核':'待审候选'};};
  return {control,budgets,effective:q(e.projectId,'effectiveControl',{branchId:e.branchId,documentId:p.objectId,responsibility:p.responsibility}),executor:workspaceExecutor,
   runs:all.filter(r=>r.spec.binding.branchId===e.branchId&&r.spec.binding.documentId===p.objectId&&r.spec.responsibility===p.responsibility).map(r=>({...r,policy:policyFor(r),blockedReason:blocked(r,control,all),candidates:r.workItems.filter(w=>w.candidateId).map(w=>candidate(w.candidateId))}))};
 }
 async function api(path,p,e) {
  const allow=a=>{if(!e.actions.includes(a))fail('ACTION_NOT_ALLOWED');};
  if(path==='/api/agent-state') {
   keys(p,['projectId','objectId','responsibility'],['projectId','objectId','responsibility']);id(p.objectId);name(p.responsibility);q(e.projectId,'document',{objectId:p.objectId});return state(e,p);
  }
  if(path==='/api/agent-control') {
   allow('controlAgent');keys(p,['projectId','commandId','expectedVersion','type','payload'],['projectId','commandId','expectedVersion','type','payload']);
   if(!controlCommands.includes(p.type))fail('INVALID_CONTROL_COMMAND');
   const body=p.payload;
   if(p.type==='setCreationContract') {
    if(!Array.isArray(body.rules))fail('INVALID_CONTROL_COMMAND');
    const previous=q(e.projectId,'projectControl').contract?.payload.rules??[];
    const foreign=rules=>rules.filter(r=>r.branchId!==e.branchId).map(canonical).sort();
    if(canonical(foreign(previous))!==canonical(foreign(body.rules)))fail('CONTROL_SCOPE_MISMATCH');
   } else if(body.scope&&body.scope.branchId!==e.branchId)fail('CONTROL_SCOPE_MISMATCH');
   if(p.type==='authorizeProduction'&&canonical(body.executor)!==canonical(workspaceExecutor))fail('WORKSPACE_MOCK_ONLY');
   if(p.type==='revokeProductionAuthorization'){
    const grant=q(e.projectId,'projectControl').authorizations.find(a=>a.id===body.authorizationId);
    if(!grant||grant.payload.scope.branchId!==e.branchId)fail('CONTROL_SCOPE_MISMATCH');
   }
   const permissions=[{actorId:e.actorId,actions:['contract','override','authorize','revoke']}];
   return core.controlHost(permissions).execute(p,e.session);
  }
  allow('executeAgent');
  if(path==='/api/agent-start') {
   const fields=['projectId','objectId','commandId','authorizationId','responsibility','revisionId','materials','maxIterations'];keys(p,fields,fields);
   for(const k of ['objectId','commandId','authorizationId','revisionId'])id(p[k]);name(p.responsibility);
   if(!Array.isArray(p.materials)||!p.materials.length||p.materials.length>100)fail('INVALID_CONTROL_COMMAND');
   for(const m of p.materials){keys(m,['documentId','revisionId','descendants'],['documentId','revisionId','descendants']);id(m.documentId);id(m.revisionId);if(typeof m.descendants!=='boolean')fail('INVALID_CONTROL_COMMAND');}
   if(!p.materials.some(m=>m.documentId===p.objectId&&m.revisionId===p.revisionId))fail('REDELEGATION_START_REQUIRED');
   if(!Number.isSafeInteger(p.maxIterations)||p.maxIterations<1||p.maxIterations>10)fail('INVALID_CONTROL_COMMAND');
   const existing=q(e.projectId,'executionRuns').find(r=>r.runId===p.commandId);
   if(existing){const saved=q(e.projectId,'contextSnapshot',{snapshotId:existing.spec.binding.snapshotId});if(saved.request.tools.text!==canonical(p))fail('IDEMPOTENCY_CONFLICT');return {runId:existing.runId,workId:q(e.projectId,'executionRun',{runId:existing.runId}).workItems[0].workId};}
   const current=q(e.projectId,'effectiveControl',{branchId:e.branchId,documentId:p.objectId,responsibility:p.responsibility});
   if(!current.allowed)fail('CONTROL_NOT_CURRENT');
   const projectControl=q(e.projectId,'projectControl'),contract=projectControl.contract;
   const authorization=projectControl.authorizations.find(a=>a.id===p.authorizationId)?.payload;
   if(!authorization)fail('AUTHORIZATION_NOT_FOUND');
   if(p.maxIterations>1&&(authorization.derivation!=='within-scope'||!current.rule.actions.includes('derive')))fail('CONTROL_ACTION_DENIED');
   const applicableDefault=contract?.payload.rules.some(r=>r.branchId===e.branchId&&r.responsibility===p.responsibility&&r.documentIds.includes(p.objectId));
   const direction=current.reason.kind==='override'?`${applicableDefault?'项目默认指令：'+contract.payload.text+'\n':''}当前覆盖指令（仅在其范围内优先）：${current.reason.text}`:current.reason.text;
   const request={schema:'context-request/v1',branchId:e.branchId,episodeIds:null,
    materials:p.materials.map(m=>({reference:{projectId:e.projectId,documentId:m.documentId,revisionId:m.revisionId},baseline:'exploration',representation:{type:'full'}})),
    prompt:{id:'workspace-creation',version:'1',text:direction},tools:{id:'workspace-bounded-candidate',version:'1',text:canonical(p)},outputSchema:'text/v1',delegation:delegationFor(current),maxInputBytes:authorization.limits.maxInputBytes};
   const snapshot=core.execute(cmd(e.projectId,'createContextSnapshot',request,snapshotKey(p.commandId)));
   const policy={authorizationId:p.authorizationId,responsibility:p.responsibility,executor:workspaceExecutor};
   const binding={projectId:e.projectId,branchId:e.branchId,documentId:p.objectId,snapshotId:snapshot.snapshotId,inputHash:snapshot.inputHash,expectedHead:p.revisionId,toolId,allowedTools:['readContext','candidateResult','submitCandidate']};
   const result=core.controlledExecutionHost(policy).execute(cmd(e.projectId,'createExecutionRun',{responsibility:p.responsibility,binding,maxIterations:p.maxIterations,maxAttempts:1},p.commandId));
   return {runId:result.runId,workId:result.workId};
  }
  if(path==='/api/agent-recover'){
   keys(p,['projectId','objectId','runId','attemptId'],['projectId','objectId','runId','attemptId']);id(p.objectId);id(p.runId);id(p.attemptId);
   const run=q(e.projectId,'executionRun',{runId:p.runId}),policy=policyFor(run);
   if(run.spec.binding.branchId!==e.branchId||run.spec.binding.documentId!==p.objectId||run.spec.binding.toolId!==toolId||!mockPolicy(policy))fail('CONTROL_SCOPE_MISMATCH');
   const attempt=run.workItems.flatMap(w=>w.attempts).find(a=>a.attemptId===p.attemptId);if(!attempt)fail('EXECUTION_NOT_FOUND');
   if(active.has(run.runId)||attempt.leaseUntil>Date.now())fail('EXECUTION_BUSY');
   if(attempt.runtime?.observation&&!attempt.runtime.delivery)return recoverControlledObservation({core,projectId:e.projectId,policy,runId:p.runId,attemptId:p.attemptId});
   return core.controlledExecutionHost(policy).execute(cmd(e.projectId,'reconcileControlledAttempt',{attemptId:p.attemptId}));
  }
  fail('NOT_FOUND');
 }
 async function tick(changed) {
  if(stopped||ticking)return;ticking=true;
  try{for(const project of projects){
   if(!changed.has(project.projectId)||!project.access?.some(a=>a.actions.includes('executeAgent')))continue;
   const all=runs(project.projectId),control=q(project.projectId,'projectControl');
   for(const run of all){
    if(active.has(run.runId)||run.spec.binding.branchId!==project.branchId||blocked(run,control,all)||run.status==='completed')continue;
    const policy=policyFor(run);if(!mockPolicy(policy))continue;
    let work=run.workItems.at(-1);const host=core.controlledExecutionHost(policy);
    try{
     if(work.status==='succeeded'){host.execute(cmd(project.projectId,'advanceExecutionRun',{runId:run.runId}));work=q(project.projectId,'executionRun',{runId:run.runId}).workItems.at(-1);}
     if(work.status!=='ready')continue;
     const source=q(project.projectId,'revision',{revisionId:work.binding.expectedHead});
     const snapshot=q(project.projectId,'contextSnapshot',{snapshotId:work.binding.snapshotId});
     const executor=controlledMockExecutor({delayMs:800,text:`${source.content.text}\n\n[本机 mock 第 ${work.ordinal} 次候选；方向：${snapshot.request.prompt.text}]`});
     const promise=runControlledStep({core,projectId:project.projectId,policy,workId:work.workId,workerId:'workspace-mock',executor,leaseMs:5000,pollMs:40}).catch(()=>{}).finally(()=>active.delete(run.runId));
     active.set(run.runId,promise);
    }catch{/* The authoritative controls/inputs may have changed between reads. Next projection explains the fence. */}
   }
  }}finally{ticking=false;}
 }
 const stopWatching=watchWorkspaceQueue(core,projects,tick);
 return {api,close:async()=>{stopped=true;await stopWatching();await Promise.allSettled([...active.values()]);}};
}
