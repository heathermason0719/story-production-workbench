import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createWritingConfiguration} from '../../../src/writing-configuration.mjs';
import {controlledCreator} from '../../../src/controlled-creator.mjs';
import {newId} from '../../../src/core.mjs';

// Browser engineering fixtures use the selected accounts' local catalog files.
// There is no app-server launch, network refresh or inference in this adapter.
export function cachedConfiguration(stagingRoot){
  const registry=createWritingConfiguration({stagingRoot,discover:async({codexHome})=>{
    const cache=JSON.parse(readFileSync(join(codexHome,'models_cache.json'),'utf8'));
    return cache.models.map(m=>({model:m.slug,displayName:m.display_name,hidden:m.visibility!=='list',inputModalities:m.input_modalities,defaultReasoningEffort:m.default_reasoning_level,supportedReasoningEfforts:m.supported_reasoning_levels.map(e=>({reasoningEffort:e.effort,description:e.description??''}))}));
  }});
  return {...registry,mode:'synthetic',catalog:async options=>(await registry.catalog(options)).map(a=>({...a,source:'local-account-model-cache/not-refreshed'}))};
}
export function syntheticExecutors({delayMs=1800}={}){
  const starts=[],discussionStarts=[],recovered=[];
  async function writingStart({core,projectId,policy,binding,commandId}){
    const host=core.controlledExecutionHost(policy),command=(type,payload,key=newId())=>({projectId,commandId:key,type,expectedVersion:null,payload});
    const run=host.execute(command('createExecutionRun',{responsibility:'writing',binding,maxIterations:1,maxAttempts:1},commandId)),workerId='u2-synthetic-writer';
    const attempt=host.execute(command('claimExecutionWork',{workId:run.workId,workerId,leaseMs:60000}));
    host.submit(command('admitControlledSubmission',{attemptId:attempt.attemptId,workerId}),attempt.leaseKey,()=>({processId:process.pid}));
    starts.push({projectId,runId:run.runId,selection:policy.executor,documentId:binding.documentId});
    const port=controlledCreator({core,projectId,policy,runId:run.runId,...attempt,workerId,provenance:{executorId:'codex-cli',adapterVersion:'u2-synthetic-browser',cliVersion:policy.executor.version,model:policy.executor.model,sessionId:'synthetic-only',configuration:policy.executor.configuration}});
    const completion=(async()=>{await new Promise(r=>setTimeout(r,delayMs));const context=await port.call({tool:'readContext',arguments:{}});return port.call({tool:'submitCandidate',arguments:{requestId:context.requestId,output:{schema:'text/v1',text:'U2 合成候选 · '+policy.executor.configuration.accountId+'\n钟声停下时，人物决定亲自送出那封信。🙂\n不证明真实模型调用。'},sources:context.sources}});})();
    return {runId:run.runId,completion,cancel:()=>{}};
  }
  const answer=(thread,turn)=>({status:'completed',nativeTurnId:'synthetic-turn-'+turn.turnId,assistantText:`U2 合成讨论 · ${thread.selection.accountId} · 第 ${turn.sequence} 轮\n回应：${turn.instruction}\n仅讨论，不改文稿。`,diagnostic:null});
  async function discussionStart({thread,turn,onObservation}){
    discussionStarts.push({threadId:thread.threadId,turnId:turn.turnId,selection:thread.selection,snapshot:turn.snapshot});
    onObservation({nativeThreadId:'synthetic-thread-'+thread.threadId});onObservation({status:'running',nativeTurnId:'synthetic-turn-'+turn.turnId});
    let resolveCompletion;const completion=new Promise(r=>{resolveCompletion=r;});
    const timer=setTimeout(()=>resolveCompletion(answer(thread,turn)),delayMs);
    return {completion,cancel:async()=>{clearTimeout(timer);resolveCompletion({status:'unknown',diagnostic:'SYNTHETIC_CANCEL_UNCONFIRMED'});}};
  }
  const discussionRecover=async({thread,turn})=>{recovered.push(turn.turnId);return answer(thread,turn);};
  return {writingStart,discussionStart,discussionRecover,starts,discussionStarts,recovered};
}
