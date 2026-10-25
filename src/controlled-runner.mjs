import { newId, fail, canonical } from './contracts.mjs';
import { bailianEvent } from './bailian-contract.mjs';

// This is a trusted host driver, never an Agent tool. Executors receive only
// the exact submission and event callback. Core, grants and leases stay here.
export async function runControlledStep({core,projectId,policy,workId,workerId,executor,leaseMs=180000,pollMs=100,onClaim=()=>{},onObserved=()=>{}}) {
  if(!Number.isSafeInteger(pollMs)||pollMs<10||pollMs>5000)fail('INVALID_EXECUTOR_POLL');
  const host=core.controlledExecutionHost(policy);
  const command=(type,payload)=>({projectId,commandId:newId(),type,expectedVersion:null,payload});
  const a=host.execute(command('claimExecutionWork',{workId,workerId,leaseMs}));onClaim(a);
  const own={attemptId:a.attemptId,workerId},call=(type,payload)=>host.execute(command(type,payload),a.leaseKey);
  const state=()=>core.query({type:'executionRun',projectId,runId:a.runId}).workItems.find(w=>w.workId===workId).attempts.find(x=>x.attemptId===a.attemptId).runtime;
  let handle,timer,cancelSent=false,observerFailure=null,prepareFailure=null;
  try {
    host.submit(command('admitControlledSubmission',own),a.leaseKey,input=>{
      let prepared;
      try{prepared=executor.prepare(input);}catch(error){prepareFailure=error;throw error;}
      handle=executor.launch(prepared,{onEvent:e=>{
        try {call('recordControlledEvent',{...own,event:bailianEvent(e)??{type:String(e.type).slice(0,200),message:'executor-protocol-event',sessionId:typeof e.thread_id==='string'?e.thread_id:null}});}
        catch(error){observerFailure=error.code??'EVENT_PERSISTENCE_FAILED';}
      }});
      return {processId:handle.processId};
    });
    const poll=()=>{
      try {
        let current=state();
        const b=current.request.binding,control=core.query({type:'effectiveControl',projectId,branchId:b.branchId,documentId:b.documentId,responsibility:policy.responsibility});
        const grant=core.query({type:'projectControl',projectId}).authorizations.find(g=>g.id===policy.authorizationId);
        if(current.status==='submitted'&&(!control.allowed||control.controlHash!==current.request.controlHash||(grant.payload.expiresAt!==null&&grant.payload.expiresAt<=Date.now()))){call('refreshControlledAttempt',own);current=state();}
        if(current.status==='cancel_requested'&&!cancelSent){cancelSent=true;handle.cancel();}
      } catch(error) {observerFailure=error.code??'CONTROL_POLL_FAILED';if(!cancelSent){cancelSent=true;handle.cancel();}}
    };
    timer=setInterval(poll,pollMs);poll();
    const observed=await handle.completion;clearInterval(timer);poll();
    let received,payload;
    if(observed.output) {
      payload={...own,output:observed.output,sources:core.query({type:'executionRun',projectId,runId:a.runId}).workItems.find(w=>w.workId===workId).sources,usage:observed.usage,provenance:observed.provenance};
      try {if(observed.bytes)host.observeMedia(command('observeControlledResult',payload),observed.bytes);else call(observed.status==='succeeded'?'observeControlledResult':'observeControlledPartial',payload);}
      catch(error) {
        if(!/^(?:INVALID_IMAGE|UNSUPPORTED_IMAGE|INVALID_VIDEO|UNSUPPORTED_VIDEO|VIDEO_BOUNDS|INVALID_AUDIO|UNSUPPORTED_AUDIO|AUDIO_BOUNDS|MEDIA_CONTENT|MEDIA_PROVENANCE|INVALID_MEDIA)/.test(error.code??'')&&!['AUTHORIZATION_OUTPUT_LIMIT','CANDIDATE_SOURCE_MISMATCH','EXECUTOR_PROVENANCE_MISMATCH','INVALID_CANDIDATE_OUTPUT','INVALID_USAGE'].includes(error.code))throw error;
        const diagnostic=error.code??'RESULT_OBSERVATION_FAILED';
        // An invalid bounded result is a recorded failure; an interrupted
        // producer remains unknown even when its partial output is rejected.
        const status=observed.status==='unknown'?'unknown':'failed';
        received=call('recordControlledOutcome',{...own,status,diagnostic,usage:observed.usage});
        return {attempt:a.attemptId,runId:a.runId,observed,received,cancelSent,observerFailure};
      }
    }
    if(observed.output&&observed.status==='succeeded') {
      onObserved({attempt:a,observed}); // fault-injection seam after durable output
      try {received=call('receiveControlledResult',payload);} catch(error) {
        if(!/^(?:AV_|INVALID_AV_|DUPLICATE_AV_)/.test(error.code??''))throw error;
        received=call('recordControlledOutcome',{...own,status:'failed',diagnostic:error.code,usage:observed.usage});
      }
    } else received=call('recordControlledOutcome',{...own,status:observed.status==='cancelled'?'unknown':observed.status,diagnostic:observed.diagnostic??'EXECUTION_DISCONNECTED',usage:observed.usage});
    return {attempt:a.attemptId,runId:a.runId,observed,received,cancelSent,observerFailure};
  } catch(error) {
    // The launch callback was never invoked after this synchronous preparation
    // failure. Launch exceptions remain unknown because a process may exist.
    if(prepareFailure)call('recordControlledOutcome',{...own,status:'failed',diagnostic:'EXECUTOR_PREPARATION_FAILED',usage:null});
    throw error;
  } finally {if(timer)clearInterval(timer);}
}

// Recovery uses only a durable observation. It never resumes a model session or
// reissues a submission. A lost lease conservatively makes the artifact late.
export function recoverControlledObservation({core,projectId,policy,runId,attemptId}) {
  const attempt=core.query({type:'executionRun',projectId,runId}).workItems.flatMap(w=>w.attempts).find(a=>a.attemptId===attemptId);
  if(!attempt?.runtime?.observation)fail('EXECUTION_OBSERVATION_REQUIRED');
  if(attempt.runtime.delivery)return attempt.runtime;
  const host=core.controlledExecutionHost(policy),payload=attempt.runtime.observation;
  return host.execute({projectId,commandId:newId(),type:'receiveControlledResult',expectedVersion:null,payload});
}

export function controlledMockExecutor({text='合成受控 mock 结果',delayMs=0,onLaunch=()=>{},executor={id:'mock-text',version:'1',model:'synthetic'}}={}) {
  return {prepare:input=>structuredClone(input),launch:(input,{onEvent=()=>{}}={})=>{
    if(canonical(input.request.policy.executor)!==canonical(executor))fail('EXECUTOR_CONFIGURATION_MISMATCH');
    let resolve;const completion=new Promise(r=>{resolve=r;});
    const timer=setTimeout(()=>{onEvent({type:'turn.completed'});resolve({status:'succeeded',output:{schema:'text/v1',text},usage:null,
      provenance:{executorId:executor.id,adapterVersion:'1',cliVersion:executor.version,model:executor.model,sessionId:null}});},delayMs);
    onLaunch(input);
    return {processId:process.pid,completion,cancel:()=>{clearTimeout(timer);resolve({status:'cancelled',diagnostic:'LOCAL_MOCK_CANCELLED',output:null,usage:null});}};
  }};
}
