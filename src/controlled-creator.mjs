import { canonical, fail, hash, keys } from './contracts.mjs';
import { matchWritingProvenance } from './executor-identity.mjs';
import { contextSources } from './candidates.mjs';

// Stable command IDs derive from the durable Attempt, not a connection lifetime.
export function creatorCommandId(attemptId,kind) {
  const h=hash(canonical(['workbench-creator/v1',attemptId,kind]));
  return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-8${h.slice(17,20)}-${h.slice(20,32)}`;
}

// Trusted application capability. The MCP adapter only receives its call method;
// lease, policy, model provenance and Core never become tool parameters.
export function controlledCreator({core,projectId,policy,runId,attemptId,leaseKey,workerId,provenance}) {
  const host=core.controlledExecutionHost(policy);
  const inspect=()=>{
    const run=core.query({type:'executionRun',projectId,runId});
    const attempt=run.workItems.flatMap(w=>w.attempts).find(a=>a.attemptId===attemptId);
    if(!attempt?.runtime||canonical(attempt.runtime.request.policy)!==canonical(policy))fail('CREATOR_ATTEMPT_MISMATCH');
    return attempt;
  };
  const first=inspect(),binding=first.runtime.request.binding;
  if(provenance.executorId!==policy.executor.id||provenance.model!==policy.executor.model||provenance.cliVersion!==policy.executor.version)fail('EXECUTOR_PROVENANCE_MISMATCH');
  matchWritingProvenance(provenance,policy.executor);
  const tools=core.agentTools(binding,policy),requestId=creatorCommandId(attemptId,'receive');
  const command=(type,payload,key)=>({projectId,commandId:key,type,expectedVersion:null,payload});
  const result=()=>{
    const a=inspect(),r=a.runtime;
    return {requestId,attemptId,runId,status:r.status,candidateId:a.candidateId??null,revisionId:a.candidateId?core.query({type:'agentCandidate',projectId,candidateId:a.candidateId}).revisionId:null,contentHash:r.delivery?.contentHash??null,late:r.delivery?.late??false,executionPermission:'none'};
  };
  return Object.freeze({call:async raw=>{
    keys(raw,['tool','arguments'],['tool','arguments'],'INVALID_TOOL_ARGUMENTS');
    if(raw.tool==='submitCandidate') {
      keys(raw.arguments,['requestId','output','sources'],['requestId','output','sources'],'INVALID_TOOL_ARGUMENTS');
      if(raw.arguments.requestId!==requestId)fail('SUBMISSION_REQUEST_MISMATCH');
      const p={attemptId,workerId,output:raw.arguments.output,sources:raw.arguments.sources,usage:null,provenance:structuredClone(provenance)};
      // P2 observes before receiving. If control changed, the same receiver
      // retains late bytes but cannot create an AgentCandidate or move a head.
      host.execute(command('observeControlledResult',p,creatorCommandId(attemptId,'observe')),leaseKey);
      host.execute(command('receiveControlledResult',p,requestId),leaseKey);
      return result();
    }
    keys(raw.arguments,[],[],'INVALID_TOOL_ARGUMENTS');
    if(!['readContext','candidateResult','status'].includes(raw.tool))fail('TOOL_NOT_ALLOWED');
    if(raw.tool==='readContext'){
      const context=tools.call({tool:'readContext',arguments:{}});
      return {...context,requestId,sources:contextSources(core.query({type:'contextSnapshot',projectId,snapshotId:binding.snapshotId})),target:{documentId:binding.documentId,expectedHead:binding.expectedHead}};
    }
    core.authorizeAgentTool(binding,policy,raw.tool==='status'?'readContext':'candidateResult');
    return result();
  }});
}
