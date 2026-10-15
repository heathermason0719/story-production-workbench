import {newId} from '../../../src/core.mjs';
import {controlledCreator} from '../../../src/controlled-creator.mjs';
export const syntheticRuntime={executor:{id:'codex-cli',version:'0.160.1',model:'synthetic-ar01'},accountLabel:'独立合成验收根',mode:'synthetic'};
export async function syntheticWriter({core,projectId,policy,binding,commandId}){
  const host=core.controlledExecutionHost(policy),command=(type,payload,key=newId())=>({projectId,commandId:key,type,expectedVersion:null,payload});
  const run=host.execute(command('createExecutionRun',{responsibility:'writing',binding,maxIterations:1,maxAttempts:1},commandId));
  const workerId='synthetic-ui-worker',attempt=host.execute(command('claimExecutionWork',{workId:run.workId,workerId,leaseMs:60000}));
  host.submit(command('admitControlledSubmission',{attemptId:attempt.attemptId,workerId}),attempt.leaseKey,()=>({processId:process.pid}));
  const port=controlledCreator({core,projectId,policy,runId:run.runId,attemptId:attempt.attemptId,leaseKey:attempt.leaseKey,workerId,provenance:{executorId:'codex-cli',adapterVersion:'synthetic-ui',cliVersion:'0.160.1',model:'synthetic-ar01',sessionId:'synthetic-only'}});
  const completion=(async()=>{await new Promise(r=>setTimeout(r,40));const context=await port.call({tool:'readContext',arguments:{}});return port.call({tool:'submitCandidate',arguments:{requestId:context.requestId,output:{schema:'text/v1',text:'合成验收候选，不能证明真实创作。\n一段明确的中文正文，海边、告别与新的开端 😀。\n'+binding.documentId},sources:context.sources}});})();
  return {runId:run.runId,completion,cancel:()=>{}};
}
