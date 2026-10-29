import { newId,canonical,fail } from './contracts.mjs';
import { delegationFor } from './control.mjs';
import { runControlledStep } from './controlled-runner.mjs';
import { bailianEvent } from './bailian-contract.mjs';
// Fixed trusted module configuration, not an HTTP/Agent-extensible registry.
// Image, video and speech share preparation/reconciliation while retaining
// their historical tool names, prompts, policies and typed domain validation.
export function mediaRunner({responsibility,targetQuery,promptText,reconcileCommand}){
 const executor=config=>({id:config.provider,version:config.adapterVersion,model:config.model});
 const command=(projectId,type,payload,commandId=newId())=>({projectId,type,payload,commandId,expectedVersion:null});
 const target=(core,projectId,objectId)=>core.query({projectId,type:targetQuery,objectId});
 function materials(core,projectId,objectId){const t=target(core,projectId,objectId);return [{documentId:objectId,revisionId:t.state.head,descendants:false},...t.request.inputs.map(i=>({documentId:i.objectId,revisionId:i.revisionId,descendants:false}))];}
 function prepareRun({core,projectId,objectId,authorizationId,commandId=newId()}){
  const t=target(core,projectId,objectId),branchId=t.request.branchId,policy={authorizationId,responsibility,executor:executor(t.request.config)};
  const old=core.query({projectId,type:'executionRuns'}).find(r=>r.runId===commandId);
  if(old){const run=core.query({projectId,type:'executionRun',runId:commandId});if(old.spec.binding.documentId!==objectId||canonical(run.events.find(e=>e.kind==='createExecutionRun').payload.basis.candidateBasis.policy)!==canonical(policy))fail('IDEMPOTENCY_CONFLICT');return {runId:commandId,workId:run.workItems[0].workId};}
  const current=core.query({projectId,type:'effectiveControl',branchId,documentId:objectId,responsibility});
  const snap=core.execute(command(projectId,'createContextSnapshot',{schema:t.request.inputMode?'context-request/v2':'context-request/v1',branchId,episodeIds:null,
   materials:materials(core,projectId,objectId).map(m=>({reference:{projectId,documentId:m.documentId,revisionId:m.revisionId},baseline:m.documentId===objectId?'exploration':t.request.inputMode?'fixed':'adopted',representation:{type:'full'}})),
   prompt:{id:responsibility,version:'1',text:promptText},tools:{id:responsibility,version:'1',text:canonical(t.request)},outputSchema:'text/v1',delegation:delegationFor(current),maxInputBytes:2*1024*1024}));
  const binding={projectId,branchId,documentId:objectId,snapshotId:snap.snapshotId,inputHash:snap.inputHash,expectedHead:t.state.head,toolId:responsibility+'-production',allowedTools:['readContext','candidateResult','submitCandidate']};
  return core.controlledExecutionHost(policy).execute(command(projectId,'createExecutionRun',{responsibility,binding,maxIterations:1,maxAttempts:2},commandId));
 }
 async function reconcile({core,projectId,runId,attemptId,adapter,leaseKey}){
  const run=core.query({projectId,type:'executionRun',runId}),work=run.workItems.find(w=>w.attempts.some(a=>a.attemptId===attemptId)),a=work?.attempts.find(a=>a.attemptId===attemptId);
  if(!a?.runtime)fail('EXECUTION_NOT_FOUND');
  const policy=a.runtime.request.policy,host=core.controlledExecutionHost(policy),own={attemptId,workerId:a.workerId};
  const t=target(core,projectId,a.runtime.request.binding.documentId);
  const observed=await adapter.query({requestId:attemptId,request:a.runtime.request,media:{request:t.request,requestHash:t.requestHash},events:a.runtime.events,onEvent:e=>{
   const event=bailianEvent(e);if(event)host.execute(command(projectId,'recordControlledEvent',{...own,event}));
  }});
  if(!observed||observed.status==='unknown')return host.execute(command(projectId,'recordControlledOutcome',{...own,status:'unknown',diagnostic:observed?.diagnostic??'REMOTE_STATUS_UNKNOWN',usage:null}));
  if(observed.status!=='succeeded')return host.execute(command(projectId,'recordControlledOutcome',{...own,status:observed.status==='cancelled'?'cancelled':'failed',diagnostic:'REMOTE_TERMINAL_CONFIRMED',usage:null}));
  if(leaseKey&&a.runtime.status==='unknown')host.execute(command(projectId,reconcileCommand,{...own,requestId:attemptId,remoteId:observed.provenance.sessionId}),leaseKey);
  const payload={...own,output:observed.output,sources:work.sources,usage:null,provenance:observed.provenance};
  host.observeMedia(command(projectId,'observeControlledResult',payload),observed.bytes);
  return host.execute(command(projectId,'receiveControlledResult',payload),leaseKey);
 }
 function prepareSubmission(input,expected){
  if(!input.media||canonical(input.request.policy.executor)!==canonical(expected)||canonical(executor(input.media.request.config))!==canonical(expected))fail('MEDIA_EXECUTOR_MISMATCH');
  return Object.freeze({requestId:input.attemptId,inputHash:input.inputHash,requestHash:input.media.requestHash,request:structuredClone(input.media.request),input:structuredClone(input.input)});
 }
 return {executor,materials,prepareRun,runStep:runControlledStep,reconcile,prepareSubmission};
}
