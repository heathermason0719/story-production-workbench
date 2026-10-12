import { setup } from './p0b-support.mjs';
import { request, material } from './context-fixture.mjs';
import { delegationFor } from '../src/control.mjs';
export function controlFixture(t) {
  const s=setup(t),docs=[s.object(),s.object()],revisions=docs.map((d,i)=>s.revision(d,`合成控制剧本 ${i+1}`));
  const session=s.core.openReviewSession(s.projectId,s.members[0].actorId);
  const permissions=s.members.map(m=>({actorId:m.actorId,actions:['contract','override','authorize','revoke']}));
  const host=s.core.controlHost(permissions);
  const rule={responsibility:'writing',branchId:s.branch,documentIds:docs,
    materials:revisions.map(r=>({documentId:r.objectId,revisionId:r.revisionId,descendants:true})),
    actions:['readContext','candidateResult','submitCandidate','execute','derive'],maxIterations:3};
  const current=()=>s.query('projectControl');
  const control=(type,payload,version=current().version,who=session)=>host.execute(s.command(type,payload,{expectedVersion:version}),who);
  const setDefault=()=>control('setCreationContract',{text:'合成明确委派：在选定目标和材料内连续改写，最多三轮。',rules:[rule],restoredFrom:null});
  const effective=(documentId=docs[0])=>s.query('effectiveControl',{branchId:s.branch,documentId,responsibility:'writing'});
  const override=(mode='takeover',documentIds=[docs[0]],extra={})=>control('setUserOverride',{
    text:'合成用户当前指令',scope:{branchId:s.branch,documentIds,responsibility:'writing'},mode,rule:null,expiresAt:null,supersedes:[],startRevisionId:null,...extra});
  return {...s,docs,revisions,session,permissions,host,rule,current,control,setDefault,effective,override};
}
export function controlledFixture(t,limits={},executor={id:'mock-text',version:'1',model:'synthetic'}) {
  const s=controlFixture(t);s.setDefault();
  const authorization=s.control('authorizeProduction',{text:'合成明确调用授权',scope:{branchId:s.branch,documentIds:s.docs,responsibility:'writing'},
    controlHashes:s.docs.map(documentId=>({documentId,controlHash:s.effective(documentId).controlHash})),executor,materials:s.rule.materials,
    expiresAt:Date.now()+3600000,limits:{maxCalls:6,maxConcurrent:2,maxInputBytes:262144,maxOutputBytes:16384,maxAmount:null,...limits},derivation:'within-scope'});
  const policy={authorizationId:authorization.id,responsibility:'writing',executor},execution=s.core.controlledExecutionHost(policy),leases=new Map();
  const start=(documentId=s.docs[0],maxIterations=2)=>{
    const revisionId=s.query('branchObject',{branchId:s.branch,objectId:documentId}).head;
    const p=request(s,[material(s,{objectId:documentId,revisionId},'exploration')],{delegation:delegationFor(s.effective(documentId))});
    const snapshot=s.core.execute(s.command('createContextSnapshot',p));
    const binding={projectId:s.projectId,branchId:s.branch,documentId,snapshotId:snapshot.snapshotId,inputHash:snapshot.inputHash,expectedHead:revisionId,toolId:'controlled-writer',allowedTools:['readContext','candidateResult','submitCandidate']};
    return execution.execute(s.command('createExecutionRun',{responsibility:'writing',binding,maxIterations,maxAttempts:3}));
  };
  const run=runId=>s.query('executionRun',{runId});
  const claim=(r,workerId='controlled-worker',leaseMs=30000)=>{const a=execution.execute(s.command('claimExecutionWork',{workId:r.workId,workerId,leaseMs}));leases.set(a.attemptId,a.leaseKey);return a;};
  const call=(type,payload)=>execution.execute(s.command(type,payload),leases.get(payload.attemptId));
  const submit=(a,launch=()=>({processId:123}))=>execution.submit(s.command('admitControlledSubmission',{attemptId:a.attemptId,workerId:a.workerId}),a.leaseKey,launch);
  const result=(a,text='合成受控结果')=>({attemptId:a.attemptId,workerId:a.workerId,output:{schema:'text/v1',text},sources:run(a.runId).workItems.find(w=>w.workId===a.workId).sources,
    usage:null,provenance:{executorId:executor.id,adapterVersion:'1',cliVersion:'fixture',model:executor.model,sessionId:null}});
  const deliver=(a,text)=>{call('observeControlledResult',result(a,text));return call('receiveControlledResult',result(a,text));};
  return {...s,authorization,policy,execution,start,run,claim,call,submit,result,deliver};
}
