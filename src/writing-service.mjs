import {createCreationCoordinator} from './creation-coordinator.mjs';
import {currentMemberActions} from './workspace-policy.mjs';
import { canonical,fail,id,keys,newId } from './contracts.mjs';
import { delegationFor } from './control.mjs';
import { creatorCommandId } from './controlled-creator.mjs';
import { startControlledWriting } from './writing-runner.mjs';
import { recoverControlledObservation } from './controlled-runner.mjs';

const responsibility='writing',toolId='codex-writer';
const command=(projectId,type,payload,commandId=newId(),expectedVersion=null)=>({projectId,type,payload,commandId,expectedVersion});
function eventFor(core,projectId,commandId){
  let after=0;for(;;){const rows=core.query({projectId,type:'events',after,limit:200});const found=rows.find(e=>e.commandId===commandId);if(found)return found;if(rows.length<200)return null;after=rows.at(-1).sequence;}
}
function policyFor(run){return run.events.find(e=>e.kind==='createExecutionRun')?.payload.basis.candidateBasis.policy;}

// Member application service. Transport supplies a trusted member entry;
// only the composition root can install a runtime. No worker starts on construct.
export function createWritingService({core,runtime,start=startControlledWriting}){
  const active=new Map();let closed=false;let creationProgress=async()=>{};
  const coordinator=createCreationCoordinator({core,runtime,onProgress:(e,planId,a)=>creationProgress(e,planId,a),recoverAndRead:(e,objectId,runId)=>invoke('recoverWriting',{projectId:e.projectId,objectId,runId},e),startAndWait:async(e,objectId,runId)=>{await invoke('startWriting',{projectId:e.projectId,objectId,runId},e);await active.get(runId)?.completion;}});
  const query=(projectId,type,p={})=>core.query({projectId,type,...p});
  const control=(e,type,payload,key,version)=>{
    const r=core.controlHost([{actorId:e.actorId,actions:['contract','override','authorize','revoke']}]).execute(command(e.projectId,type,payload,key,version),e.session);
    if(r.status==='conflict')fail('CONTROL_CONFLICT',r);return r;
  };
  const effective=(e,objectId)=>query(e.projectId,'effectiveControl',{branchId:e.branchId,documentId:objectId,responsibility});
  const allRuns=e=>query(e.projectId,'executionRuns').filter(r=>r.spec.binding.branchId===e.branchId&&r.spec.binding.toolId===toolId).map(r=>query(e.projectId,'executionRun',{runId:r.runId}));
  const boundRun=(e,p)=>{id(p.runId);const r=query(e.projectId,'executionRun',{runId:p.runId});if(r.spec.binding.branchId!==e.branchId||r.spec.binding.documentId!==p.objectId||r.spec.binding.toolId!==toolId)fail('CONTROL_SCOPE_MISMATCH');return r;};
  async function invoke(method,p,e){
    if(closed)fail('WRITING_HOST_STOPPED');
    if(p?.projectId!==e.projectId)fail('PROJECT_NOT_ALLOWED');
    if(['startCreation','takeoverCreation','recoverCreation'].includes(method))return coordinator.invoke(method,p,e);
    id(p.objectId);
    core.queryForMember({projectId:e.projectId,type:'document',objectId:p.objectId},e.session);
    const allow=action=>{if(!currentMemberActions(core,e).includes(action))fail('ACTION_NOT_ALLOWED');};
    const base=['projectId','objectId'];
    if(method==='refreshWritingConfiguration'){
      allow('controlAgent');allow('executeAgent');keys(p,base,base);if(!runtime?.catalog)fail('WRITING_RUNTIME_NOT_CONFIGURED');return {accounts:await runtime.catalog({refresh:true})};
    }
    if(method==='readWritingState'){
      keys(p,base,base);const accounts=runtime?.catalog?await runtime.catalog():null;return {accounts,executor:runtime?.executor??null,accountLabel:runtime?.accountLabel??null,mode:runtime?.mode??'unconfigured',enabled:!!runtime,control:query(e.projectId,'projectControl'),effective:effective(e,p.objectId),runs:allRuns(e).filter(r=>r.spec.binding.documentId===p.objectId).map(r=>({...r,instruction:query(e.projectId,'contextSnapshot',{snapshotId:r.spec.binding.snapshotId}).request.prompt.text})),activeRunIds:[...active.keys()]};
    }
    if(method==='readWritingPreparation'){
      keys(p,[...base,'commandId'],[...base,'commandId']);id(p.commandId);
      const history=query(e.projectId,'projectControl').history,intent=history.find(r=>r.id===creatorCommandId(p.commandId,'preparation'));
      if(intent&&(intent.actor.actorId!==e.actorId||intent.payload.scope.documentIds[0]!==p.objectId||intent.payload.scope.branchId!==e.branchId))fail('CONTROL_SCOPE_MISMATCH');
      return {recorded:!!intent,runId:allRuns(e).find(r=>r.runId===p.commandId)?.runId??null,steps:['preparation','foundation','control','authorization','context'].filter(step=>eventFor(core,e.projectId,creatorCommandId(p.commandId,step)))};
    }
    if(method==='readWritingOutcome'){
      keys(p,[...base,'runId'],[...base,'runId']);const run=boundRun(e,p);
      return {run,candidates:run.workItems.filter(w=>w.candidateId).map(w=>query(e.projectId,'agentCandidate',{candidateId:w.candidateId}))};
    }
    if(method==='prepareWriting'){
      allow('controlAgent');allow('executeAgent');if(!runtime)fail('WRITING_RUNTIME_NOT_CONFIGURED');
      const fields=[...base,'commandId','expectedHead','expectedControlVersion','instruction','materials','maxCalls','expiresAt'];keys(p,[...fields,'schema',...(runtime.resolve?['selection']:[])],fields,'INVALID_WRITING_REQUEST');id(p.commandId);if(p.expectedHead!==null)id(p.expectedHead);
      if(typeof p.instruction!=='string'||!p.instruction.trim()||Buffer.byteLength(p.instruction)>8192)fail('INVALID_WRITING_REQUEST');
      if(!Number.isSafeInteger(p.maxCalls)||p.maxCalls<1||p.maxCalls>10||(p.expiresAt!==null&&(!Number.isSafeInteger(p.expiresAt)||p.expiresAt>Date.now()+7*86400000))||!Number.isSafeInteger(p.expectedControlVersion)||p.expectedControlVersion<0)fail('INVALID_WRITING_REQUEST');
      if(!Array.isArray(p.materials)||!p.materials.length||p.materials.length>100)fail('INVALID_WRITING_REQUEST');
      if(p.schema!==undefined&&p.schema!=='writing-request/v2')fail('INVALID_WRITING_REQUEST');
      for(const m of p.materials){keys(m,['documentId','revisionId','descendants',...(p.schema?['baseline']:[])],['documentId','revisionId','descendants',...(p.schema?['baseline']:[])],'INVALID_WRITING_REQUEST');id(m.documentId);id(m.revisionId);if(typeof m.descendants!=='boolean'||(p.schema&&!['adopted','exploration','fixed'].includes(m.baseline)))fail('INVALID_WRITING_REQUEST');}
      const permits=p.materials.map(({documentId,revisionId,descendants})=>({documentId,revisionId,descendants}));
      const preparationId=creatorCommandId(p.commandId,'preparation'),history=query(e.projectId,'projectControl').history;
      const intent=history.find(r=>r.id===preparationId);
      if(intent&&(intent.payload.request!==canonical(p)||intent.actor.actorId!==e.actorId))fail('IDEMPOTENCY_CONFLICT');
      const run=allRuns(e).find(r=>r.runId===p.commandId);
      if(run){const snapshot=query(e.projectId,'contextSnapshot',{snapshotId:run.spec.binding.snapshotId});if(snapshot.request.tools.text!==canonical(p))fail('IDEMPOTENCY_CONFLICT');return {runId:run.runId,replayed:true};}
      const selectedRuntime=runtime.resolve?await runtime.resolve(p.selection):runtime;
      allow('controlAgent');allow('executeAgent');core.queryForMember({projectId:e.projectId,type:'project'},e.session);
      if(p.expiresAt!==null&&p.expiresAt<=Date.now())fail('AUTHORIZATION_EXPIRED');
      const state=query(e.projectId,'branchObject',{branchId:e.branchId,objectId:p.objectId});if(state.head!==p.expectedHead)fail('STALE_EXECUTION_INPUT');
      const current=query(e.projectId,'projectControl'),scope={branchId:e.branchId,documentIds:[p.objectId],responsibility};
      const rule={...scope,materials:permits,actions:['readContext','candidateResult','submitCandidate','execute','derive'],maxIterations:p.maxCalls};
      const controlId=creatorCommandId(p.commandId,'control'),authorizationId=creatorCommandId(p.commandId,'authorization');
      // Preflight reads are repeated by the transactional context/authorization gates.
      // Bind complete intent before the first control side effect, including failures.
      for(const m of p.materials){
        const r=query(e.projectId,'revision',{revisionId:m.revisionId});if(r.objectId!==m.documentId)fail('REVISION_OBJECT_MISMATCH');
        const st=query(e.projectId,'branchObject',{branchId:e.branchId,objectId:m.documentId});
        if(m.baseline==='adopted'&&st.selection!==m.revisionId)fail('ADOPTED_REFERENCE_MISMATCH');
        if((m.baseline??'exploration')==='exploration'&&st.head!==m.revisionId)fail('STALE_EXECUTION_INPUT');
      }
      if(new Set(permits.map(m=>m.documentId)).size!==permits.length)fail('INVALID_WRITING_REQUEST');
      if(p.schema&&p.expectedHead!==null&&p.materials.find(m=>m.documentId===p.objectId)?.baseline!=='exploration')fail('REDELEGATION_START_REQUIRED');
      if(p.expectedHead!==null&&!permits.some(m=>m.documentId===p.objectId&&m.revisionId===p.expectedHead))fail('REDELEGATION_START_REQUIRED');
      const old=current.history.filter(r=>r.version<=p.expectedControlVersion),prior=old.filter(r=>r.kind==='setCreationContract').at(-1);
      const legacy=current.history.find(r=>r.id===controlId)&&!intent;
      if(legacy)fail('WRITING_LEGACY_PREPARATION_REQUIRES_NEW_REQUEST');
      let nextVersion=p.expectedControlVersion;
      control(e,'recordWritingPreparation',{scope,request:canonical(p),executor:selectedRuntime.executor},preparationId,nextVersion++);
      if(!prior){
        control(e,'setCreationContract',{text:'创作者的文字创作合同；只有明确委派的目标可以执行。',rules:[],restoredFrom:null},creatorCommandId(p.commandId,'foundation'),nextVersion++);
      }
      control(e,'setUserOverride',{text:p.instruction,scope,mode:p.expectedHead===null?'delegate-empty/v1':'delegate',rule,expiresAt:null,supersedes:[],startRevisionId:p.expectedHead},controlId,nextVersion++);
      const after=query(e.projectId,'projectControl'),existingAuthorization=after.authorizations.find(a=>a.id===authorizationId);
      const controlHash=existingAuthorization?.payload.controlHashes[0].controlHash??effective(e,p.objectId).controlHash;
      control(e,'authorizeProduction',{text:'创作者在工作台明确启动：'+p.instruction,scope,controlHashes:[{documentId:p.objectId,controlHash}],executor:selectedRuntime.executor,materials:permits,expiresAt:p.expiresAt,limits:{maxCalls:p.maxCalls,maxConcurrent:1,maxInputBytes:262144,maxOutputBytes:65536,maxAmount:null},derivation:'within-scope'},authorizationId,nextVersion);
      const snapshotId=eventFor(core,e.projectId,creatorCommandId(p.commandId,'context'))?.result.snapshotId;
      let snapshot;
      if(snapshotId){snapshot=query(e.projectId,'contextSnapshot',{snapshotId});if(snapshot.request.tools.text!==canonical(p))fail('IDEMPOTENCY_CONFLICT');}
      else{
        const now=effective(e,p.objectId);if(now.controlHash!==controlHash)fail('CONTROL_NOT_CURRENT');
        const request={schema:p.schema?'context-request/v2':'context-request/v1',branchId:e.branchId,episodeIds:null,materials:p.materials.map(m=>({reference:{projectId:e.projectId,documentId:m.documentId,revisionId:m.revisionId},baseline:m.baseline??'exploration',representation:{type:'full'}})),prompt:{id:'creator-writing',version:'1',text:p.instruction},tools:{id:'workbench-creator',version:'1',text:canonical(p)},outputSchema:'text/v1',delegation:delegationFor(now),maxInputBytes:262144};
        snapshot=core.execute(command(e.projectId,'createContextSnapshot',request,creatorCommandId(p.commandId,'context')));
      }
      const binding={projectId:e.projectId,branchId:e.branchId,documentId:p.objectId,snapshotId:snapshot.snapshotId,inputHash:snapshot.inputHash,expectedHead:p.expectedHead,toolId,allowedTools:['readContext','candidateResult','submitCandidate']};
      const policy={authorizationId,responsibility,executor:selectedRuntime.executor};
      const created=core.controlledExecutionHost(policy).execute(command(e.projectId,'createExecutionRun',{responsibility,binding,maxIterations:1,maxAttempts:1},p.commandId));
      return {runId:created.runId,replayed:false};
    }
    if(method==='startWriting'){
      allow('executeAgent');keys(p,[...base,'runId'],[...base,'runId']);if(!runtime)fail('WRITING_RUNTIME_NOT_CONFIGURED');
      const run=boundRun(e,p),policy=policyFor(run);
      core.authorizeAgentTool(run.spec.binding,policy,'readContext');
      if(active.has(run.runId)||run.workItems[0].status!=='ready')return {runId:run.runId,replayed:true};
      if(active.size)fail('WRITING_RUNTIME_BUSY');
      let selectedRuntime=runtime;
      if(runtime.resolve){
        if(!policy.executor.configuration)fail('WRITING_LEGACY_TASK_REQUIRES_NEW_AUTHORIZATION');
        selectedRuntime=await runtime.resolve({...policy.executor.configuration,cliVersion:policy.executor.version,model:policy.executor.model});
      }
      if(canonical(policy.executor)!==canonical(selectedRuntime.executor))fail('EXECUTOR_CONFIGURATION_MISMATCH');
      if(active.size)fail('WRITING_RUNTIME_BUSY');
      allow('executeAgent');core.queryForMember({projectId:e.projectId,type:'project'},e.session);
      core.authorizeAgentTool(run.spec.binding,policy,'readContext');
      const pending=start({core,projectId:e.projectId,policy,binding:run.spec.binding,commandId:run.runId,runtime:selectedRuntime});
      active.set(run.runId,{pending});
      try{const handle=await pending;active.set(run.runId,handle);handle.completion.catch(()=>{}).finally(()=>active.delete(run.runId));return {runId:run.runId,replayed:handle.replayed??false};}
      catch(error){active.delete(run.runId);throw error;}
    }
    if(method==='takeoverWriting'){
      allow('controlAgent');const fields=[...base,'commandId','expectedControlVersion','text'];keys(p,fields,fields);
      return control(e,'setUserOverride',{text:p.text,scope:{branchId:e.branchId,documentIds:[p.objectId],responsibility},mode:'takeover',rule:null,expiresAt:null,supersedes:[],startRevisionId:null},p.commandId,p.expectedControlVersion);
    }
    if(method==='recoverWriting'){
      allow('executeAgent');keys(p,[...base,'runId'],[...base,'runId']);const run=boundRun(e,p),policy=policyFor(run),attempt=run.workItems.at(-1).attempts.at(-1);
      if(!attempt)return {status:'not_started'};if(active.has(run.runId)||attempt.leaseUntil>Date.now())fail('EXECUTION_BUSY');
      if(attempt.runtime?.observation&&!attempt.runtime.delivery)return recoverControlledObservation({core,projectId:e.projectId,policy,runId:run.runId,attemptId:attempt.attemptId});
      return core.controlledExecutionHost(policy).execute(command(e.projectId,'reconcileControlledAttempt',{attemptId:attempt.attemptId}));
    }
    fail('NOT_FOUND');
  }
  return Object.freeze({invoke,onCreationProgress(listener){creationProgress=listener;},configuration:async()=>({accounts:runtime?.catalog?await runtime.catalog():null,executor:runtime?.executor??null,enabled:!!runtime}),resumeCreations:coordinator.resume,beforeReplaceCreation:coordinator.beforeReplace,close:async()=>{closed=true;coordinator.stop();const handles=await Promise.all([...active.values()].map(h=>h.pending??h));handles.forEach(h=>h.cancel?.());await Promise.allSettled(handles.map(h=>h.completion));await coordinator.close();}});
}
