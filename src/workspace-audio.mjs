import { watchWorkspaceQueue } from './workspace-queue.mjs';
import { join } from 'node:path';
import { keys,id,newId,canonical,hash,fail } from './contracts.mjs';
import { audioMaterials,audioExecutor,prepareAudioRun,runAudioStep,reconcileAudio } from './audio-runner.mjs';
import { fakeAudioConfig,fakeAudioProvider } from './fake-audio-provider.mjs';

export function workspaceAudio(core,projects){
  const active=new Map();let stopped=false;
  const adapter=fakeAudioProvider(join(core.root,'.synthetic-audio-provider.sqlite'));
  const q=(e,type,p={})=>core.query({projectId:e.projectId,type,...p});
  const cmd=(e,type,payload,commandId=newId(),expectedVersion=null)=>({projectId:e.projectId,type,payload,commandId,expectedVersion});
  const control=(e,type,payload,commandId,expectedVersion)=>core.controlHost([{actorId:e.actorId,actions:['contract','override','authorize','revoke']}]).execute(cmd(e,type,payload,commandId,expectedVersion),e.session);
  const target=(e,objectId)=>{const t=q(e,'audioTarget',{objectId});if(t.request.branchId!==e.branchId)fail('CONTROL_SCOPE_MISMATCH');return t;};
  const batch=(e,batchId)=>{const b=q(e,'audioBatch',{batchId});if(b.branchId!==e.branchId)fail('CONTROL_SCOPE_MISMATCH');return b;};
  const childId=(base,suffix)=>{const h=hash(base+suffix);return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-8${h.slice(17,20)}-${h.slice(20,32)}`;};
  async function api(path,p,e,generationRequest){
    const allow=a=>{if(!e.actions.includes(a))fail('ACTION_NOT_ALLOWED');};
    if(path==='/api/audio-state'){keys(p,['projectId'],['projectId']);return {localTargets:q(e,'localAudioTargets',{branchId:e.branchId}),batches:q(e,'audioBatches',{branchId:e.branchId}),plans:q(e,'avPlans',{branchId:e.branchId}),control:q(e,'projectControl'),runs:q(e,'executionRuns').filter(r=>r.spec.binding.toolId==='audio-production'&&r.spec.binding.branchId===e.branchId).map(r=>q(e,'executionRun',{runId:r.runId})),config:fakeAudioConfig,controls:q(e,'audioBatches',{branchId:e.branchId}).flatMap(b=>b.targets.map(t=>q(e,'effectiveControl',{branchId:e.branchId,documentId:t.objectId,responsibility:'audio'})))};}
    if(path==='/api/audio-import'){
      allow('edit');keys(p,['projectId','commandId','planId','planRevisionId','requirementId','objectId','expectedHead','source','timing','base64'],['projectId','commandId','planId','planRevisionId','requirementId','objectId','expectedHead','source','timing','base64']);
      if(typeof p.base64!=='string'||p.base64.length>Math.ceil(16*1024*1024/3)*4||p.base64.length%4!==0||/[^A-Za-z0-9+/=]/.test(p.base64))fail('INVALID_LOCAL_AUDIO');
      const bytes=Buffer.from(p.base64,'base64');if(bytes.toString('base64')!==p.base64)fail('INVALID_LOCAL_AUDIO');
      return core.receiveLocalAudio(cmd(e,'receiveLocalAudio',{branchId:e.branchId,planId:p.planId,planRevisionId:p.planRevisionId,requirementId:p.requirementId,objectId:p.objectId,expectedHead:p.expectedHead,contentHash:hash(bytes),source:p.source,timing:p.timing},p.commandId),e.session,bytes);
    }
    if(['/api/audio-local-bytes','/api/audio-local-preview'].includes(path)){
      const fields=['projectId','objectId','revisionId',...(path.endsWith('preview')?['commandId']:[])];keys(p,fields,fields);
      const t=q(e,'localAudioTarget',{objectId:p.objectId});if(t.basis.branchId!==e.branchId)fail('CONTROL_SCOPE_MISMATCH');
      if(path.endsWith('bytes'))return q(e,'localAudioBytes',{objectId:p.objectId,revisionId:p.revisionId});
      allow('edit');return core.execute(cmd(e,'previewRevision',{branchId:e.branchId,objectId:p.objectId,revisionId:p.revisionId},p.commandId));
    }
    if(path==='/api/audio-bytes'){keys(p,['projectId','objectId','attemptId'],['projectId','objectId','attemptId']);const t=target(e,p.objectId);if(!t.receipts.some(m=>m.requestId===p.attemptId))fail('MEDIA_NOT_FOUND');return q(e,'audioBytes',{attemptId:p.attemptId});}
    if(path==='/api/audio-create'){allow('edit');keys(p,['projectId','commandId','planId','revisionId','targets'],['projectId','commandId','planId','revisionId','targets']);return core.executeHumanRevision(cmd(e,'createAudioBatch',{branchId:e.branchId,planId:p.planId,revisionId:p.revisionId,targets:p.targets,config:structuredClone(fakeAudioConfig)},p.commandId),e.session);}
    if(path==='/api/audio-generate'){
      allow('controlAgent');allow('executeAgent');
      keys(p,['projectId','commandId','batchId','targetIds','expectedVersion'],['projectId','commandId','batchId','targetIds','expectedVersion']);
      const delegated=await api('/api/audio-delegate',{...p,commandId:childId(p.commandId,'delegate')},e,p);
      const expectedVersion=delegated.results.at(-1).version;
      const authorizationId=childId(p.commandId,'request');
      await api('/api/audio-authorize',{...p,commandId:authorizationId,expectedVersion},e,p);
      const runs=[];
      for(const objectId of p.targetIds)runs.push(prepareAudioRun({core,projectId:e.projectId,objectId,authorizationId,commandId:childId(p.commandId,objectId)}));
      return {runs};
    }
    if(path==='/api/audio-start'){allow('executeAgent');keys(p,['projectId','commandId','objectId','authorizationId'],['projectId','commandId','objectId','authorizationId']);target(e,p.objectId);return prepareAudioRun({core,projectId:e.projectId,objectId:p.objectId,authorizationId:p.authorizationId,commandId:p.commandId});}
    if(path==='/api/audio-preview'){allow('edit');keys(p,['projectId','objectId','revisionId','commandId'],['projectId','objectId','revisionId','commandId']);target(e,p.objectId);return core.execute(cmd(e,'previewRevision',{branchId:e.branchId,objectId:p.objectId,revisionId:p.revisionId},p.commandId));}
    if(path==='/api/audio-reconcile'){allow('executeAgent');keys(p,['projectId','runId','attemptId'],['projectId','runId','attemptId']);const run=q(e,'executionRun',{runId:p.runId});target(e,run.spec.binding.documentId);if(run.spec.binding.toolId!=='audio-production'||active.has(p.runId))fail('EXECUTION_BUSY');return reconcileAudio({core,projectId:e.projectId,runId:p.runId,attemptId:p.attemptId,adapter});}
    allow('controlAgent');const fields=['projectId','batchId','targetIds','commandId','expectedVersion'];keys(p,fields,fields);id(p.commandId);
    const b=batch(e,p.batchId);if(!Array.isArray(p.targetIds)||!p.targetIds.length||new Set(p.targetIds).size!==p.targetIds.length||p.targetIds.some(x=>!b.targets.some(t=>t.objectId===x)))fail('MEDIA_REQUIREMENT_SCOPE');
    const scope={branchId:e.branchId,documentIds:p.targetIds,responsibility:'audio'},state=q(e,'projectControl');
    const materials=[...new Map(p.targetIds.flatMap(x=>audioMaterials(core,e.projectId,x)).map(m=>[m.documentId,m])).values()];
    if(path==='/api/audio-delegate'){
      let version=p.expectedVersion;const results=[];
      const apply=(type,payload,commandId)=>{const saved=state.history.find(r=>r.id===commandId);if(generationRequest){payload={...payload,text:canonical(generationRequest)};if(saved&&saved.payload.text!==payload.text)fail('IDEMPOTENCY_CONFLICT');}const result=control(e,type,saved?.payload??payload,commandId,version++);results.push(result);if(result.status!=='applied')fail('CONTROL_NOT_CURRENT');};
      if(!state.contract||state.contract.id===childId(p.commandId,'base'))apply('setCreationContract',{text:'本机人声创作合同',rules:[],restoredFrom:null},childId(p.commandId,'base'));
      for(const objectId of p.targetIds){const t=target(e,objectId);apply('setUserOverride',{text:'明确委派所选需求的本机fake人声候选',scope:{...scope,documentIds:[objectId]},mode:'delegate',rule:{...scope,documentIds:[objectId],materials,actions:['readContext','candidateResult','submitCandidate','execute'],maxIterations:1},expiresAt:null,supersedes:[],startRevisionId:t.state.head},childId(p.commandId,objectId));}
      return {results};
    }
    if(path==='/api/audio-authorize'){
      const saved=state.history.find(r=>r.id===p.commandId),payload={text:generationRequest?canonical(generationRequest):'本机fake人声批次：每项一次，共享并发1；金额未知；无真实服务',scope,materials,executor:audioExecutor(fakeAudioConfig),controlHashes:p.targetIds.map(documentId=>({documentId,controlHash:q(e,'effectiveControl',{branchId:e.branchId,documentId,responsibility:'audio'}).controlHash})),expiresAt:null,limits:{maxCalls:p.targetIds.length,maxConcurrent:1,maxInputBytes:2*1024*1024,maxOutputBytes:16384,maxAmount:null},derivation:'none'};
      if(saved&&(canonical(saved.payload.scope)!==canonical(scope)||(generationRequest&&saved.payload.text!==canonical(generationRequest))))fail('IDEMPOTENCY_CONFLICT');
      return control(e,'authorizeProduction',saved?.payload??payload,p.commandId,p.expectedVersion);
    }
    if(['/api/audio-takeover','/api/audio-cancel'].includes(path))return control(e,'setUserOverride',{text:'创作者停止所选人声职责',scope,mode:path.endsWith('cancel')?'cancel':'takeover',rule:null,expiresAt:null,supersedes:[],startRevisionId:null},p.commandId,p.expectedVersion);
    fail('NOT_FOUND');
  }
  async function tick(changed){if(stopped)return;for(const e of projects){if(!changed.has(e.projectId)||!e.access?.some(a=>a.actions.includes('executeAgent')))continue;for(const run of q(e,'executionRuns')){
    if(run.spec.binding.toolId!=='audio-production'||run.spec.binding.branchId!==e.branchId||active.has(run.runId))continue;
    const r=q(e,'executionRun',{runId:run.runId}),w=r.workItems[0];if(w.status!=='ready')continue;
    const policy=r.events.find(e=>e.kind==='createExecutionRun').payload.basis.candidateBasis.policy;if(canonical(policy.executor)!==canonical(audioExecutor(fakeAudioConfig)))continue;
    const job=runAudioStep({core,projectId:e.projectId,workId:w.workId,workerId:'workspace-audio',policy,executor:adapter,pollMs:40}).catch(()=>{}).finally(()=>active.delete(run.runId));active.set(run.runId,job);
  }}}
  const stopWatching=watchWorkspaceQueue(core,projects,tick);return {api,close:async()=>{stopped=true;await stopWatching();await Promise.allSettled([...active.values()]);}};
}
