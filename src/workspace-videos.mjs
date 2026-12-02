import { watchWorkspaceQueue } from './workspace-queue.mjs';
import { join } from 'node:path';
import { keys,id,newId,canonical,hash,fail } from './contracts.mjs';
import { videoMaterials,videoExecutor,prepareVideoRun,runVideoStep,reconcileVideo } from './video-runner.mjs';
import { fakeVideoConfig,fakeVideoProvider } from './fake-video-provider.mjs';

export function workspaceVideos(core,projects){
  const active=new Map();let stopped=false;
  const adapter=fakeVideoProvider(join(core.root,'.synthetic-video-provider.sqlite'));
  const q=(e,type,p={})=>core.query({projectId:e.projectId,type,...p});
  const cmd=(e,type,payload,commandId=newId(),expectedVersion=null)=>({projectId:e.projectId,type,payload,commandId,expectedVersion});
  const control=(e,type,payload,commandId,expectedVersion)=>core.controlHost([{actorId:e.actorId,actions:['contract','override','authorize','revoke']}]).execute(cmd(e,type,payload,commandId,expectedVersion),e.session);
  const target=(e,objectId)=>{const t=q(e,'videoTarget',{objectId});if(t.request.branchId!==e.branchId)fail('CONTROL_SCOPE_MISMATCH');return t;};
  const batch=(e,batchId)=>{const b=q(e,'videoBatch',{batchId});if(b.branchId!==e.branchId)fail('CONTROL_SCOPE_MISMATCH');return b;};
  const childId=(base,suffix)=>{const h=hash(base+suffix);return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-8${h.slice(17,20)}-${h.slice(20,32)}`;};
  async function api(path,p,e,generationRequest){
    const allow=a=>{if(!e.actions.includes(a))fail('ACTION_NOT_ALLOWED');};
    if(path==='/api/video-state'){keys(p,['projectId'],['projectId']);return {batches:q(e,'videoBatches',{branchId:e.branchId}),plans:q(e,'avPlans',{branchId:e.branchId}),control:q(e,'projectControl'),runs:q(e,'executionRuns').filter(r=>r.spec.binding.toolId==='video-production'&&r.spec.binding.branchId===e.branchId).map(r=>q(e,'executionRun',{runId:r.runId})),config:fakeVideoConfig,controls:q(e,'videoBatches',{branchId:e.branchId}).flatMap(b=>b.targets.map(t=>q(e,'effectiveControl',{branchId:e.branchId,documentId:t.objectId,responsibility:'video'})))};}
    if(path==='/api/video-bytes'){keys(p,['projectId','objectId','attemptId'],['projectId','objectId','attemptId']);const t=target(e,p.objectId);if(!t.receipts.some(m=>m.requestId===p.attemptId))fail('MEDIA_NOT_FOUND');return q(e,'videoBytes',{attemptId:p.attemptId});}
    if(path==='/api/video-create'){allow('edit');keys(p,['projectId','commandId','planId','revisionId','requirementIds'],['projectId','commandId','planId','revisionId','requirementIds']);return core.executeHumanRevision(cmd(e,'createVideoBatch',{branchId:e.branchId,planId:p.planId,revisionId:p.revisionId,requirementIds:p.requirementIds,config:structuredClone(fakeVideoConfig)},p.commandId),e.session);}
    if(path==='/api/video-generate'){
      allow('controlAgent');allow('executeAgent');
      keys(p,['projectId','commandId','batchId','targetIds','expectedVersion'],['projectId','commandId','batchId','targetIds','expectedVersion']);
      const delegated=await api('/api/video-delegate',{...p,commandId:childId(p.commandId,'delegate')},e,p);
      const expectedVersion=delegated.results.at(-1).version;
      const authorizationId=childId(p.commandId,'request');
      await api('/api/video-authorize',{...p,commandId:authorizationId,expectedVersion},e,p);
      const runs=[];
      for(const objectId of p.targetIds)runs.push(prepareVideoRun({core,projectId:e.projectId,objectId,authorizationId,commandId:childId(p.commandId,objectId)}));
      return {runs};
    }
    if(path==='/api/video-start'){allow('executeAgent');keys(p,['projectId','commandId','objectId','authorizationId'],['projectId','commandId','objectId','authorizationId']);target(e,p.objectId);return prepareVideoRun({core,projectId:e.projectId,objectId:p.objectId,authorizationId:p.authorizationId,commandId:p.commandId});}
    if(path==='/api/video-preview'){allow('edit');keys(p,['projectId','objectId','revisionId','commandId'],['projectId','objectId','revisionId','commandId']);target(e,p.objectId);return core.execute(cmd(e,'previewRevision',{branchId:e.branchId,objectId:p.objectId,revisionId:p.revisionId},p.commandId));}
    if(path==='/api/video-reconcile'){allow('executeAgent');keys(p,['projectId','runId','attemptId'],['projectId','runId','attemptId']);const run=q(e,'executionRun',{runId:p.runId});target(e,run.spec.binding.documentId);if(run.spec.binding.toolId!=='video-production'||active.has(p.runId))fail('EXECUTION_BUSY');return reconcileVideo({core,projectId:e.projectId,runId:p.runId,attemptId:p.attemptId,adapter});}
    allow('controlAgent');const fields=['projectId','batchId','targetIds','commandId','expectedVersion'];keys(p,fields,fields);id(p.commandId);
    const b=batch(e,p.batchId);if(!Array.isArray(p.targetIds)||!p.targetIds.length||new Set(p.targetIds).size!==p.targetIds.length||p.targetIds.some(x=>!b.targets.some(t=>t.objectId===x)))fail('MEDIA_REQUIREMENT_SCOPE');
    const scope={branchId:e.branchId,documentIds:p.targetIds,responsibility:'video'},state=q(e,'projectControl');
    const materials=[...new Map(p.targetIds.flatMap(x=>videoMaterials(core,e.projectId,x)).map(m=>[m.documentId,m])).values()];
    if(path==='/api/video-delegate'){
      let version=p.expectedVersion;const results=[];
      const apply=(type,payload,commandId)=>{const saved=state.history.find(r=>r.id===commandId);if(generationRequest){payload={...payload,text:canonical(generationRequest)};if(saved&&saved.payload.text!==payload.text)fail('IDEMPOTENCY_CONFLICT');}const result=control(e,type,saved?.payload??payload,commandId,version++);results.push(result);if(result.status!=='applied')fail('CONTROL_NOT_CURRENT');};
      if(!state.contract||state.contract.id===childId(p.commandId,'base'))apply('setCreationContract',{text:'本机视频创作合同',rules:[],restoredFrom:null},childId(p.commandId,'base'));
      for(const objectId of p.targetIds){const t=target(e,objectId);apply('setUserOverride',{text:'明确委派所选需求的本机fake视频候选',scope:{...scope,documentIds:[objectId]},mode:'delegate',rule:{...scope,documentIds:[objectId],materials,actions:['readContext','candidateResult','submitCandidate','execute'],maxIterations:1},expiresAt:null,supersedes:[],startRevisionId:t.state.head},childId(p.commandId,objectId));}
      return {results};
    }
    if(path==='/api/video-authorize'){
      const saved=state.history.find(r=>r.id===p.commandId),payload={text:generationRequest?canonical(generationRequest):'本机fake视频批次：每项一次，共享并发1；金额未知；无真实服务',scope,materials,executor:videoExecutor(fakeVideoConfig),controlHashes:p.targetIds.map(documentId=>({documentId,controlHash:q(e,'effectiveControl',{branchId:e.branchId,documentId,responsibility:'video'}).controlHash})),expiresAt:null,limits:{maxCalls:p.targetIds.length,maxConcurrent:1,maxInputBytes:2*1024*1024,maxOutputBytes:16384,maxAmount:null},derivation:'none'};
      if(saved&&(canonical(saved.payload.scope)!==canonical(scope)||(generationRequest&&saved.payload.text!==canonical(generationRequest))))fail('IDEMPOTENCY_CONFLICT');
      return control(e,'authorizeProduction',saved?.payload??payload,p.commandId,p.expectedVersion);
    }
    if(['/api/video-takeover','/api/video-cancel'].includes(path))return control(e,'setUserOverride',{text:'创作者停止所选视频职责',scope,mode:path.endsWith('cancel')?'cancel':'takeover',rule:null,expiresAt:null,supersedes:[],startRevisionId:null},p.commandId,p.expectedVersion);
    fail('NOT_FOUND');
  }
  async function tick(changed){if(stopped)return;for(const e of projects){if(!changed.has(e.projectId)||!e.access?.some(a=>a.actions.includes('executeAgent')))continue;for(const run of q(e,'executionRuns')){
    if(run.spec.binding.toolId!=='video-production'||run.spec.binding.branchId!==e.branchId||active.has(run.runId))continue;
    const r=q(e,'executionRun',{runId:run.runId}),w=r.workItems[0];if(w.status!=='ready')continue;
    const policy=r.events.find(e=>e.kind==='createExecutionRun').payload.basis.candidateBasis.policy;if(canonical(policy.executor)!==canonical(videoExecutor(fakeVideoConfig)))continue;
    const job=runVideoStep({core,projectId:e.projectId,workId:w.workId,workerId:'workspace-video',policy,executor:adapter,pollMs:40}).catch(()=>{}).finally(()=>active.delete(run.runId));active.set(run.runId,job);
  }}}
  const stopWatching=watchWorkspaceQueue(core,projects,tick);return {api,close:async()=>{stopped=true;await stopWatching();await Promise.allSettled([...active.values()]);}};
}
