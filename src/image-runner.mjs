import { newId,canonical,fail } from './contracts.mjs';
import { delegationFor } from './control.mjs';
import { runControlledStep } from './controlled-runner.mjs';

export const imageExecutor=config=>({id:config.provider,version:config.adapterVersion,model:config.model});
const command=(projectId,type,payload,commandId=newId())=>({projectId,type,payload,commandId,expectedVersion:null});
export function imageMaterials(core,projectId,objectId){const t=core.query({projectId,type:'imageTarget',objectId});return [{documentId:objectId,revisionId:t.state.head,descendants:false},...t.request.inputs.map(i=>({documentId:i.objectId,revisionId:i.revisionId,descendants:false}))];}
// Trusted host preparation. Authorization is a separate explicit human action.
export function prepareImageRun({core,projectId,objectId,authorizationId,commandId=newId()}){
  const t=core.query({projectId,type:'imageTarget',objectId}),branchId=t.request.branchId;
  const policy={authorizationId,responsibility:'image',executor:imageExecutor(t.request.config)};
  const old=core.query({projectId,type:'executionRuns'}).find(r=>r.runId===commandId);
  if(old){const run=core.query({projectId,type:'executionRun',runId:commandId});if(old.spec.binding.documentId!==objectId||canonical(run.events.find(e=>e.kind==='createExecutionRun').payload.basis.candidateBasis.policy)!==canonical(policy))fail('IDEMPOTENCY_CONFLICT');return {runId:commandId,workId:run.workItems[0].workId};}
  const current=core.query({projectId,type:'effectiveControl',branchId,documentId:objectId,responsibility:'image'});
  const snap=core.execute(command(projectId,'createContextSnapshot',{schema:'context-request/v1',branchId,episodeIds:null,
    materials:imageMaterials(core,projectId,objectId).map(m=>({reference:{projectId,documentId:m.documentId,revisionId:m.revisionId},baseline:m.documentId===objectId?'exploration':'adopted',representation:{type:'full'}})),
    prompt:{id:'image',version:'1',text:'按准确已采用需求生成一张图像候选；不改变采用。'},tools:{id:'image',version:'1',text:canonical(t.request)},outputSchema:'text/v1',delegation:delegationFor(current),maxInputBytes:2*1024*1024}));
  const binding={projectId,branchId,documentId:objectId,snapshotId:snap.snapshotId,inputHash:snap.inputHash,expectedHead:t.state.head,toolId:'image-production',allowedTools:['readContext','candidateResult','submitCandidate']};
  return core.controlledExecutionHost(policy).execute(command(projectId,'createExecutionRun',{responsibility:'image',binding,maxIterations:1,maxAttempts:2},commandId));
}
export async function runImageStep(options){return runControlledStep(options);}

// A supplier query is read-only. A missing/ambiguous remote response never
// calls submit again. After a lost local lease, received media stays late.
export async function reconcileImage({core,projectId,runId,attemptId,adapter,leaseKey}){
  const run=core.query({projectId,type:'executionRun',runId}),a=run.workItems.flatMap(w=>w.attempts).find(a=>a.attemptId===attemptId);
  if(!a?.runtime)fail('EXECUTION_NOT_FOUND');
  const policy=a.runtime.request.policy,host=core.controlledExecutionHost(policy),own={attemptId,workerId:a.workerId};
  const observed=await adapter.query({requestId:attemptId,request:a.runtime.request});
  if(!observed||observed.status==='unknown')return host.execute(command(projectId,'recordControlledOutcome',{...own,status:'unknown',diagnostic:'REMOTE_STATUS_UNKNOWN',usage:null}));
  if(observed.status!=='succeeded')return host.execute(command(projectId,'recordControlledOutcome',{...own,status:observed.status==='cancelled'?'cancelled':'failed',diagnostic:'REMOTE_TERMINAL_CONFIRMED',usage:null}));
  if(leaseKey&&a.runtime.status==='unknown')host.execute(command(projectId,'reconcileImageSubmission',{...own,requestId:attemptId,remoteId:observed.provenance.sessionId}),leaseKey);
  const p={...own,output:observed.output,sources:run.workItems.find(w=>w.attempts.some(x=>x.attemptId===attemptId)).sources,usage:null,provenance:observed.provenance};
  host.observeMedia(command(projectId,'observeControlledResult',p),observed.bytes);
  return host.execute(command(projectId,'receiveControlledResult',p),leaseKey);
}

// Provider-neutral, host-only seam. Credentials belong in the transport
// closure; only this allowlisted frozen request reaches it. No network
// transport is enabled by this module or by the workspace.
export function prepareImageSubmission(input,executor){
  if(!input.media||canonical(input.request.policy.executor)!==canonical(executor)||canonical(imageExecutor(input.media.request.config))!==canonical(executor))fail('MEDIA_EXECUTOR_MISMATCH');
  return Object.freeze({requestId:input.attemptId,inputHash:input.inputHash,requestHash:input.media.requestHash,request:structuredClone(input.media.request),input:structuredClone(input.input)});
}
