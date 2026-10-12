import { candidateFixture } from './candidates-fixture.mjs';
import { canonical, hash } from '../src/contracts.mjs';

// A deliberately synthetic trusted host, never a production authorization.
export function syntheticExecutionControl({scope,binding,historicalDelegation}) {
  return {schema:'synthetic-execution-control/v1',synthetic:true,fixtureId:'p2c-bounded-writing',revision:'1',scope,
    candidateBasis:{schema:'synthetic-control/v1',synthetic:true,fixtureId:'p2c-bounded-writing',revision:'1',
      scope:binding,historicalDelegationHash:hash(canonical(historicalDelegation))}};
}
export async function executionFixture(t,count=0) {
  const s=await candidateFixture(t,count);
  const host=s.core.executionHost(syntheticExecutionControl);
  const spec={responsibility:'合成有界职责：连续改写所选文档两次，保留准确参考与父链，不采用。',
    binding:s.binding,maxIterations:2,maxAttempts:3};
  const leases=new Map();
  const call=(type,payload,extra={})=>host.execute(s.command(type,payload,extra),leases.get(payload.attemptId));
  const start=()=>call('createExecutionRun',spec);
  const run=runId=>s.query('executionRun',{runId});
  const claim=(workId,workerId='mock-worker',leaseMs=30000)=>{const a=call('claimExecutionWork',{workId,workerId,leaseMs});leases.set(a.attemptId,a.leaseKey);return a;};
  const stage=(a,text='合成执行产物')=>host.execute(s.command('stageExecutionArtifact',{attemptId:a.attemptId,workerId:a.workerId,
    output:{schema:'text/v1',text},sources:run(a.runId).workItems.find(w=>w.workId===a.workId).sources}),a.leaseKey);
  const complete=a=>host.execute(s.command('completeExecutionAttempt',{attemptId:a.attemptId,workerId:a.workerId}),a.leaseKey);
  return {...s,host,spec,call,start,run,claim,stage,complete};
}
