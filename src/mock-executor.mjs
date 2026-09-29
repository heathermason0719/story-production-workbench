import { fail, newId, hash } from './contracts.mjs';
import { mockExecutorCapabilities } from './execution.mjs';

// Adapter contract: receives frozen input and two Attempt-scoped callbacks only.
// No Core, database path, controller, human session or adoption capability.
export function createMockExecutor() {
  return Object.freeze({capabilities:mockExecutorCapabilities,
    prepare(input) {
      if(hash(input.input)!==input.inputHash)fail('EXECUTOR_INPUT_MISMATCH');
      return structuredClone(input);
    },
    submit(prepared,channel) {
      channel.progress('mock 开始处理准确输入');
      const content=JSON.parse(prepared.input);
      const target=content.materials.find(m=>m.reference.documentId===prepared.documentId);
      if(!target)fail('EXECUTOR_INPUT_MISMATCH');
      channel.artifact({schema:'text/v1',text:target.text+`\n合成 mock 第${prepared.iteration}次迭代；输入 ${prepared.inputHash}。`},prepared.sources);
      return {exitCode:0,reportedStatus:'completed'};
    }});
}

// One bounded scheduler step. Calling this in a fresh process progresses from
// stored facts, not a loop counter or conversation. P2d must supply real control
// before any future real executor is connected; this entry uses only mock-text.
export function runMockStep({core,host,projectId,runId,workerId,leaseMs=30000}) {
  let leaseKey;
  const execute=(type,payload)=>host.execute({projectId,commandId:newId(),type,expectedVersion:null,payload},leaseKey);
  const view=()=>core.query({type:'executionRun',projectId,runId});
  let run=view();
  if(run.status==='completed')return run;
  let work=run.workItems.at(-1);
  if(work.status==='succeeded') {execute('advanceExecutionRun',{runId});run=view();work=run.workItems.at(-1);}
  if(work.status==='running'&&work.attempts.at(-1).leaseUntil<=Date.now())execute('reconcileExecutionWork',{workId:work.workId});
  const attempt=execute('claimExecutionWork',{workId:work.workId,workerId,leaseMs});
  leaseKey=attempt.leaseKey;
  const ownership={attemptId:attempt.attemptId,workerId};
  const executor=createMockExecutor();
  try {
    const snapshot=core.query({type:'rebuildContext',projectId,snapshotId:work.binding.snapshotId});
    const prepared=executor.prepare({...snapshot,documentId:work.binding.documentId,iteration:work.ordinal,sources:work.sources});
    executor.submit(prepared,Object.freeze({progress:message=>execute('appendExecutionEvent',{...ownership,message}),
      artifact:(output,sources)=>execute('stageExecutionArtifact',{...ownership,output,sources})}));
  } catch(error) {
    execute('failExecutionAttempt',{...ownership,reason:error.code??'MOCK_EXECUTOR_FAILED'});throw error;
  }
  // Never turn the adapter's exit code or reportedStatus into a success record.
  execute('completeExecutionAttempt',ownership);
  return view();
}
