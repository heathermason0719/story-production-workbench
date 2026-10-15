import { fail, newId } from './contracts.mjs';
import { controlledCreator, creatorCommandId } from './controlled-creator.mjs';
import { startCreatorBridge } from './creator-bridge.mjs';
import { prepareWritingCodex, launchWritingCodex, WRITING_CODEX_VERSION } from './writing-codex.mjs';

// One user-requested writing turn, one existing P2 Run/Attempt, one receiver.
// The real CLI performs the tool loop; this host never plans a model loop.
export async function startControlledWriting({core,projectId,policy,binding,commandId,runtime,onProtocol=()=>{},onProgress=()=>{}}) {
  const host=core.controlledExecutionHost(policy),cmd=(type,payload,id=newId())=>({projectId,commandId:id,type,expectedVersion:null,payload});
  const run=host.execute(cmd('createExecutionRun',{responsibility:policy.responsibility,binding,maxIterations:1,maxAttempts:1},commandId));
  const state=()=>core.query({type:'executionRun',projectId,runId:run.runId});
  const existing=state().workItems[0];
  if(existing.status!=='ready')return {runId:run.runId,replayed:true,completion:Promise.resolve({run:state(),started:false})};
  const workerId='codex-writing-host';
  const attempt=host.execute(cmd('claimExecutionWork',{workId:run.workId,workerId,leaseMs:300000},creatorCommandId(run.runId,'claim')));
  if(!attempt.leaseKey)fail('WRITING_ALREADY_CLAIMED');
  const own={attemptId:attempt.attemptId,workerId},call=(type,payload,id)=>host.execute(cmd(type,payload,id),attempt.leaseKey);
  let handle,port,prepared,closed=false;
  const bridge=await startCreatorBridge({onProtocol,call:async raw=>{
    const identity=handle?.identity();if(!identity)fail('WRITING_CLIENT_IDENTITY_UNOBSERVED');
    if(!port)port=controlledCreator({core,projectId,policy,runId:run.runId,...own,leaseKey:attempt.leaseKey,provenance:{executorId:policy.executor.id,adapterVersion:WRITING_CODEX_VERSION,cliVersion:identity.cliVersion,model:identity.model,sessionId:identity.sessionId,...(policy.executor.configuration?{configuration:structuredClone(policy.executor.configuration)}:{})}});
    const response=await port.call(raw);onProgress();return response;
  }});
  try {
    prepared=prepareWritingCodex({...runtime,bridge});
    if(prepared.model!==policy.executor.model||prepared.version!==policy.executor.version||(policy.executor.configuration&&(prepared.accountHash!==policy.executor.configuration.accountHash||prepared.reasoningEffort!==policy.executor.configuration.reasoningEffort||prepared.executableHash!==policy.executor.configuration.executableHash||prepared.codeModeHostHash!==policy.executor.configuration.codeModeHostHash)))fail('EXECUTOR_CONFIGURATION_MISMATCH');
  }catch(e){call('recordControlledOutcome',{...own,status:'failed',diagnostic:e.code??'WRITING_PREPARATION_FAILED',usage:null});await bridge.close();throw e;}
  try {host.submit(cmd('admitControlledSubmission',own,creatorCommandId(attempt.attemptId,'admit')),attempt.leaseKey,()=>{
    runtime.beforeLaunch?.();
    handle=launchWritingCodex(prepared,{onProgress,timeoutMs:280000});return {processId:handle.processId};
  });}catch(e){await bridge.close();throw e;}
  const poll=setInterval(()=>{
    try {const r=state().workItems[0].attempts.find(a=>a.attemptId===attempt.attemptId).runtime;
      if(['reserved','submitted','unknown'].includes(r.status))call('refreshControlledAttempt',own);
      if(state().workItems[0].attempts.find(a=>a.attemptId===attempt.attemptId).runtime.status==='cancel_requested')handle.cancel();
    }catch{handle.cancel();}
  },500);poll.unref();
  const completion=(async()=>{
    try {
      const client=await handle.completion;
      const r=state().workItems[0].attempts.find(a=>a.attemptId===attempt.attemptId).runtime;
      if(!r.delivery)call('recordControlledOutcome',{...own,status:client.exitCode===0?'failed':'unknown',diagnostic:client.diagnostic??'WRITING_NO_SUBMITTED_CANDIDATE',usage:null});
      return {run:state(),client,identity:handle.identity(),prepared:{...prepared,env:undefined},started:true};
    }finally{clearInterval(poll);await bridge.close();closed=true;onProgress();}
  })();
  return {runId:run.runId,attemptId:attempt.attemptId,replayed:false,completion,cancel:()=>{if(!closed)handle.cancel();}};
}
