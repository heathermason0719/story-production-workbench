import { watchWorkspaceQueue } from './workspace-queue.mjs';
import { join } from 'node:path';
import { keys,id,newId,canonical,hash,fail } from './contracts.mjs';
import { imageMaterials,imageExecutor,prepareImageRun,runImageStep,reconcileImage } from './image-runner.mjs';
import { fakeImageConfig,fakeImageProvider } from './fake-image-provider.mjs';

export function workspaceImages(core,projects){
  const active=new Map();let stopped=false;
  const adapter=fakeImageProvider(join(core.root,'.synthetic-image-provider.sqlite'));
  const q=(e,type,p={})=>core.query({projectId:e.projectId,type,...p});
  const cmd=(e,type,payload,commandId=newId(),expectedVersion=null)=>({projectId:e.projectId,type,payload,commandId,expectedVersion});
  const control=(e,type,payload,commandId,expectedVersion)=>core.controlHost([{actorId:e.actorId,actions:['contract','override','authorize','revoke']}]).execute(cmd(e,type,payload,commandId,expectedVersion),e.session);
  const target=(e,objectId)=>{const t=q(e,'imageTarget',{objectId});if(t.request.branchId!==e.branchId)fail('CONTROL_SCOPE_MISMATCH');return t;};
  const batch=(e,batchId)=>{const b=q(e,'imageBatch',{batchId});if(b.branchId!==e.branchId)fail('CONTROL_SCOPE_MISMATCH');return b;};
  const childId=(base,suffix)=>{const h=hash(base+suffix);return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-8${h.slice(17,20)}-${h.slice(20,32)}`;};
  async function api(path,p,e,generationRequest){
    const allow=a=>{if(!e.actions.includes(a))fail('ACTION_NOT_ALLOWED');};
    if(path==='/api/image-state'){keys(p,['projectId'],['projectId']);return {localTargets:q(e,'localImageTargets',{branchId:e.branchId}),batches:q(e,'imageBatches',{branchId:e.branchId}),plans:q(e,'avPlans',{branchId:e.branchId}),control:q(e,'projectControl'),runs:q(e,'executionRuns').filter(r=>r.spec.binding.toolId==='image-production'&&r.spec.binding.branchId===e.branchId).map(r=>q(e,'executionRun',{runId:r.runId})),config:fakeImageConfig,controls:q(e,'imageBatches',{branchId:e.branchId}).flatMap(b=>b.targets.map(t=>q(e,'effectiveControl',{branchId:e.branchId,documentId:t.objectId,responsibility:'image'})))};}
    if(path==='/api/image-import'){
      allow('edit');keys(p,['projectId','commandId','planId','planRevisionId','requirementId','objectId','expectedHead','source','base64'],['projectId','commandId','planId','planRevisionId','requirementId','objectId','expectedHead','source','base64']);
      if(typeof p.base64!=='string'||p.base64.length>Math.ceil(16*1024*1024/3)*4||p.base64.length%4!==0||/[^A-Za-z0-9+/=]/.test(p.base64))fail('INVALID_LOCAL_IMAGE');
      const bytes=Buffer.from(p.base64,'base64');if(bytes.toString('base64')!==p.base64)fail('INVALID_LOCAL_IMAGE');
      return core.receiveLocalImage(cmd(e,'receiveLocalImage',{branchId:e.branchId,planId:p.planId,planRevisionId:p.planRevisionId,requirementId:p.requirementId,objectId:p.objectId,expectedHead:p.expectedHead,contentHash:hash(bytes),source:p.source},p.commandId),e.session,bytes);
    }
    if(['/api/image-local-bytes','/api/image-local-preview'].includes(path)){
      const fields=['projectId','objectId','revisionId',...(path.endsWith('preview')?['commandId']:[])];keys(p,fields,fields);
      const t=q(e,'localImageTarget',{objectId:p.objectId});if(t.basis.branchId!==e.branchId)fail('CONTROL_SCOPE_MISMATCH');
      if(path.endsWith('bytes'))return q(e,'localImageBytes',{objectId:p.objectId,revisionId:p.revisionId});
      allow('edit');return core.execute(cmd(e,'previewRevision',{branchId:e.branchId,objectId:p.objectId,revisionId:p.revisionId},p.commandId));
    }
    if(path==='/api/image-bytes'){keys(p,['projectId','objectId','attemptId'],['projectId','objectId','attemptId']);const t=target(e,p.objectId);if(!t.receipts.some(m=>m.requestId===p.attemptId))fail('MEDIA_NOT_FOUND');return q(e,'imageBytes',{attemptId:p.attemptId});}
    if(path==='/api/image-create'){allow('edit');keys(p,['projectId','commandId','planId','revisionId','requirementIds'],['projectId','commandId','planId','revisionId','requirementIds']);return core.executeHumanRevision(cmd(e,'createImageBatch',{branchId:e.branchId,planId:p.planId,revisionId:p.revisionId,requirementIds:p.requirementIds,config:structuredClone(fakeImageConfig)},p.commandId),e.session);}
    if(path==='/api/image-generate'){
      allow('controlAgent');allow('executeAgent');
      keys(p,['projectId','commandId','batchId','targetIds','expectedVersion'],['projectId','commandId','batchId','targetIds','expectedVersion']);
      const delegated=await api('/api/image-delegate',{...p,commandId:childId(p.commandId,'delegate')},e,p);
      const expectedVersion=delegated.results.at(-1).version;
      const authorizationId=childId(p.commandId,'request');
      await api('/api/image-authorize',{...p,commandId:authorizationId,expectedVersion},e,p);
      const runs=[];
      for(const objectId of p.targetIds)runs.push(prepareImageRun({core,projectId:e.projectId,objectId,authorizationId,commandId:childId(p.commandId,objectId)}));
      return {runs};
    }
    if(path==='/api/image-start'){allow('executeAgent');keys(p,['projectId','commandId','objectId','authorizationId'],['projectId','commandId','objectId','authorizationId']);target(e,p.objectId);return prepareImageRun({core,projectId:e.projectId,objectId:p.objectId,authorizationId:p.authorizationId,commandId:p.commandId});}
    if(path==='/api/image-preview'){allow('edit');keys(p,['projectId','objectId','revisionId','commandId'],['projectId','objectId','revisionId','commandId']);target(e,p.objectId);return core.execute(cmd(e,'previewRevision',{branchId:e.branchId,objectId:p.objectId,revisionId:p.revisionId},p.commandId));}
    if(path==='/api/image-reconcile'){allow('executeAgent');keys(p,['projectId','runId','attemptId'],['projectId','runId','attemptId']);const run=q(e,'executionRun',{runId:p.runId});target(e,run.spec.binding.documentId);if(run.spec.binding.toolId!=='image-production'||active.has(p.runId))fail('EXECUTION_BUSY');return reconcileImage({core,projectId:e.projectId,runId:p.runId,attemptId:p.attemptId,adapter});}
    allow('controlAgent');const fields=['projectId','batchId','targetIds','commandId','expectedVersion'];keys(p,fields,fields);id(p.commandId);
    const b=batch(e,p.batchId);if(!Array.isArray(p.targetIds)||!p.targetIds.length||new Set(p.targetIds).size!==p.targetIds.length||p.targetIds.some(x=>!b.targets.some(t=>t.objectId===x)))fail('MEDIA_REQUIREMENT_SCOPE');
    const scope={branchId:e.branchId,documentIds:p.targetIds,responsibility:'image'},state=q(e,'projectControl');
    const materials=[...new Map(p.targetIds.flatMap(x=>imageMaterials(core,e.projectId,x)).map(m=>[m.documentId,m])).values()];
    if(path==='/api/image-delegate'){
      let version=p.expectedVersion;const results=[];
      const apply=(type,payload,commandId)=>{const saved=state.history.find(r=>r.id===commandId);if(generationRequest){payload={...payload,text:canonical(generationRequest)};if(saved&&saved.payload.text!==payload.text)fail('IDEMPOTENCY_CONFLICT');}const result=control(e,type,saved?.payload??payload,commandId,version++);results.push(result);if(result.status!=='applied')fail('CONTROL_NOT_CURRENT');};
      if(!state.contract||state.contract.id===childId(p.commandId,'base'))apply('setCreationContract',{text:'本机图像创作合同',rules:[],restoredFrom:null},childId(p.commandId,'base'));
      for(const objectId of p.targetIds){const t=target(e,objectId);apply('setUserOverride',{text:'明确委派所选需求的本机fake图像候选',scope:{...scope,documentIds:[objectId]},mode:'delegate',rule:{...scope,documentIds:[objectId],materials,actions:['readContext','candidateResult','submitCandidate','execute'],maxIterations:1},expiresAt:null,supersedes:[],startRevisionId:t.state.head},childId(p.commandId,objectId));}
      return {results};
    }
    if(path==='/api/image-authorize'){
      const saved=state.history.find(r=>r.id===p.commandId),payload={text:generationRequest?canonical(generationRequest):'本机fake图像批次：每项一次，共享并发1；金额未知；无真实服务',scope,materials,executor:imageExecutor(fakeImageConfig),controlHashes:p.targetIds.map(documentId=>({documentId,controlHash:q(e,'effectiveControl',{branchId:e.branchId,documentId,responsibility:'image'}).controlHash})),expiresAt:null,limits:{maxCalls:p.targetIds.length,maxConcurrent:1,maxInputBytes:2*1024*1024,maxOutputBytes:16384,maxAmount:null},derivation:'none'};
      if(saved&&(canonical(saved.payload.scope)!==canonical(scope)||(generationRequest&&saved.payload.text!==canonical(generationRequest))))fail('IDEMPOTENCY_CONFLICT');
      return control(e,'authorizeProduction',saved?.payload??payload,p.commandId,p.expectedVersion);
    }
    if(['/api/image-takeover','/api/image-cancel'].includes(path))return control(e,'setUserOverride',{text:'创作者停止所选图像职责',scope,mode:path.endsWith('cancel')?'cancel':'takeover',rule:null,expiresAt:null,supersedes:[],startRevisionId:null},p.commandId,p.expectedVersion);
    fail('NOT_FOUND');
  }
  async function tick(changed){if(stopped)return;for(const e of projects){if(!changed.has(e.projectId)||!e.access?.some(a=>a.actions.includes('executeAgent')))continue;for(const run of q(e,'executionRuns')){
    if(run.spec.binding.toolId!=='image-production'||run.spec.binding.branchId!==e.branchId||active.has(run.runId))continue;
    const r=q(e,'executionRun',{runId:run.runId}),w=r.workItems[0];if(w.status!=='ready')continue;
    const policy=r.events.find(e=>e.kind==='createExecutionRun').payload.basis.candidateBasis.policy;if(canonical(policy.executor)!==canonical(imageExecutor(fakeImageConfig)))continue;
    const job=runImageStep({core,projectId:e.projectId,workId:w.workId,workerId:'workspace-image',policy,executor:adapter,pollMs:40}).catch(()=>{}).finally(()=>active.delete(run.runId));active.set(run.runId,job);
  }}}
  const stopWatching=watchWorkspaceQueue(core,projects,tick);return {api,close:async()=>{stopped=true;await stopWatching();await Promise.allSettled([...active.values()]);}};
}
