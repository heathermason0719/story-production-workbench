import { validateWritingIdentity,matchWritingProvenance } from './executor-identity.mjs';
import { receiveMedia,mediaSubmission } from './media.mjs';
import { fail, keys, id, name, canonical, hash, newId } from './contracts.mjs';
import { authorizeExecution, fresh } from './execution.mjs';
import { validateAgentCall, contextSources } from './candidates.mjs';
import { queryContext } from './context.mjs';
import { writeContent, readContent } from './content-store.mjs';
import { settleControlledAttempt } from './control.mjs';

export const controlledCommands=['reconcileAudioSubmission','reconcileVideoSubmission','reconcileImageSubmission','admitControlledSubmission','launchControlledSubmission','observeControlledResult','observeControlledPartial','receiveControlledResult','recordControlledOutcome','recordControlledEvent','reconcileControlledAttempt','refreshControlledAttempt'];
const exact=(x,fs)=>keys(x,fs,fs,'INVALID_CONTROLLED_COMMAND');
const closed=['succeeded','failed','cancelled','late','conflict'];
const ownership=['attemptId','workerId'];
export function validateControlledCommand(c) {
  exact(c,['projectId','commandId','type','expectedVersion','payload']);id(c.projectId);id(c.commandId);if(c.expectedVersion!==null)fail('INVALID_CONTROLLED_COMMAND');
  const fs={reconcileAudioSubmission:[...ownership,'requestId','remoteId'],reconcileVideoSubmission:[...ownership,'requestId','remoteId'],reconcileImageSubmission:[...ownership,'requestId','remoteId'],admitControlledSubmission:ownership,launchControlledSubmission:ownership,
    observeControlledResult:[...ownership,'output','sources','usage','provenance'],observeControlledPartial:[...ownership,'output','sources','usage','provenance'],receiveControlledResult:[...ownership,'output','sources','usage','provenance'],recordControlledOutcome:[...ownership,'status','diagnostic','usage'],
    recordControlledEvent:[...ownership,'event'],reconcileControlledAttempt:['attemptId'],refreshControlledAttempt:ownership}[c.type];
  if(!fs)fail('INVALID_CONTROLLED_COMMAND');exact(c.payload,fs);id(c.payload.attemptId);if(c.payload.workerId!==undefined)name(c.payload.workerId);
  if(['observeControlledResult','observeControlledPartial','receiveControlledResult'].includes(c.type)) {
    validateAgentCall({tool:'submitCandidate',arguments:{requestId:c.commandId,output:c.payload.output,sources:c.payload.sources}},{allowedTools:['submitCandidate']});
    const p=c.payload.provenance;keys(p,['executorId','adapterVersion','cliVersion','model','sessionId','configuration'],['executorId','adapterVersion','cliVersion','model','sessionId'],'INVALID_CONTROLLED_COMMAND');if(p.configuration!==undefined)validateWritingIdentity(p.configuration);for(const k of ['executorId','adapterVersion','cliVersion','model'])name(p[k]);if(p.sessionId!==null)name(p.sessionId);
  }
  if(['reconcileImageSubmission','reconcileVideoSubmission','reconcileAudioSubmission'].includes(c.type)){id(c.payload.requestId);if(c.payload.requestId!==c.payload.attemptId||typeof c.payload.remoteId!=='string'||!/^[a-zA-Z0-9._-]{1,160}$/.test(c.payload.remoteId))fail('INVALID_MEDIA_REQUEST');}
  if(c.payload.usage!==undefined&&c.payload.usage!==null) {
    exact(c.payload.usage,['inputTokens','cachedInputTokens','outputTokens']);for(const n of Object.values(c.payload.usage))if(!Number.isSafeInteger(n)||n<0)fail('INVALID_USAGE');
  }
  if(c.type==='recordControlledOutcome') {if(!['failed','cancelled','unknown'].includes(c.payload.status))fail('INVALID_CONTROLLED_COMMAND');name(c.payload.diagnostic);}
  if(c.type==='recordControlledEvent') {
    exact(c.payload.event,['type','message','sessionId']);name(c.payload.event.type);name(c.payload.event.message);if(c.payload.event.sessionId!==null)name(c.payload.event.sessionId);
  }
  return hash(canonical(c));
}
export function authorizeControlled(db,c,host) {
  const p=c.payload,a=db.prepare('SELECT * FROM execution_attempts WHERE id=?').get(p.attemptId);
  if(!a)fail('EXECUTION_NOT_FOUND');
  const d=db.prepare('SELECT * FROM execution_dispatches WHERE attempt_id=?').get(a.id);
  if(!d)fail('CONTROLLED_ATTEMPT_REQUIRED');
  const request=JSON.parse(d.request);
  if(canonical(host.control)!==canonical(request.policy)||request.binding.projectId!==c.projectId)fail('EXECUTION_POLICY_MISMATCH');
  if(p.workerId!==undefined&&p.workerId!==a.worker_id)fail('INVALID_EXECUTION_OWNERSHIP');
  const w=db.prepare('SELECT * FROM execution_work_items WHERE id=?').get(a.work_id);
  return {a,d,w,request};
}
function event(db,c,status,payload={},at=Date.now()) {
  db.prepare('INSERT INTO execution_dispatch_events(command_id,attempt_id,kind,payload,occurred_at) VALUES (?,?,?,?,?)').run(c.commandId,c.payload.attemptId,c.type,canonical({status,...payload}),at);
}
function active(a,w,host) {
  if(typeof host.leaseKey!=='string'||hash(host.leaseKey)!==a.lease_key_hash)fail('INVALID_EXECUTION_OWNERSHIP');
  if(a.status!=='running'||w.active_attempt_id!==a.id||w.status!=='running'||a.lease_until<=Date.now())fail('STALE_EXECUTION_LEASE');
}
export function executeControlled(db,c,host,dispatch) {
  const {a,d,w,request}=authorizeControlled(db,c,host),p=c.payload,now=Date.now();let status=d.status,extra={};
  if(['reconcileImageSubmission','reconcileVideoSubmission','reconcileAudioSubmission'].includes(c.type)) {
    const media=mediaSubmission(db,request.binding);
    if(!media||media.request.schema!==({reconcileVideoSubmission:'video-request/v1',reconcileAudioSubmission:'audio-request/v1',reconcileImageSubmission:'image-request/v1'}[c.type])||d.status!=='unknown'||d.submitted_at===null)fail('EXECUTION_RECONCILIATION_REQUIRED');
    active(a,w,host);authorizeExecution(db,c,host);fresh(db,request.binding);
    status='submitted';extra={requestId:p.requestId,remoteId:p.remoteId};
    db.prepare('UPDATE execution_dispatches SET status=?,diagnostic=NULL WHERE attempt_id=?').run(status,a.id);
  } else if(c.type==='admitControlledSubmission') {
    const auth=authorizeExecution(db,c,host);active(a,w,host);fresh(db,request.binding);
    if(d.status!=='reserved')fail('EXECUTION_RECONCILIATION_REQUIRED');
    status='unknown';db.prepare('UPDATE execution_dispatches SET status=?,submitted_at=?,diagnostic=? WHERE attempt_id=?').run(status,now,'submission-admitted-not-confirmed',a.id);
    extra={inputHash:auth.authorization.snapshot.inputHash,submissionAdmitted:true};
  } else if(c.type==='launchControlledSubmission') {
    const auth=authorizeExecution(db,c,host);active(a,w,host);fresh(db,request.binding);
    if(d.status!=='unknown'||d.diagnostic!=='submission-admitted-not-confirmed'||typeof host.launch!=='function')fail('EXECUTION_RECONCILIATION_REQUIRED');
    status='submitted';
    db.prepare('UPDATE execution_dispatches SET status=?,diagnostic=NULL WHERE attempt_id=?').run(status,a.id);
    // This short synchronous launch is serialized with user control. Admission
    // was already committed. A crash/rollback after spawn leaves unknown, never
    // a retryable ready item. No lock is held during model/network execution.
    const started=host.launch(Object.freeze({attemptId:a.id,request:structuredClone(request),input:auth.authorization.snapshot.input,
      media:mediaSubmission(db,request.binding),inputHash:request.inputHash,sources:contextSources(auth.authorization.snapshot)}));
    exact(started,['processId']);if(!Number.isSafeInteger(started.processId)||started.processId<1)fail('INVALID_EXECUTOR_LAUNCH');
    extra={processId:started.processId};
  } else if(['observeControlledResult','observeControlledPartial','receiveControlledResult'].includes(c.type)) {
    if(d.submitted_at===null)fail('EXECUTION_SUBMISSION_REQUIRED');
    receiveMedia(db,c,host,request);
    const old=db.prepare('SELECT * FROM execution_deliveries WHERE attempt_id=?').get(a.id);
    const digest=hash(canonical(p.output)),sources=canonical(p.sources);
    if(old) {
      if(old.content_hash!==digest||old.sources!==sources||old.provenance!==canonical(p.provenance))fail('EXECUTION_ARTIFACT_CONFLICT');
      const candidate=a.candidate_id?db.prepare('SELECT revision_id FROM agent_candidates WHERE id=?').get(a.candidate_id):null;
      return {attemptId:a.id,status:d.status,contentHash:digest,late:old.late===1,candidateId:a.candidate_id,revisionId:candidate?.revision_id??null,executionPermission:'none'};
    }
    const snapshot=queryContext(db,{type:'contextSnapshot',projectId:c.projectId,snapshotId:request.binding.snapshotId});
    if(canonical(p.sources.map(canonical).sort())!==canonical(contextSources(snapshot).map(canonical).sort()))fail('CANDIDATE_SOURCE_MISMATCH');
    const permit=JSON.parse(db.prepare('SELECT payload FROM production_authorizations WHERE id=?').get(d.authorization_id).payload);
    if(Buffer.byteLength(p.output.text)>permit.limits.maxOutputBytes)fail('AUTHORIZATION_OUTPUT_LIMIT');
    matchWritingProvenance(p.provenance,request.policy.executor);
    if(p.provenance.executorId!==request.policy.executor.id||p.provenance.model!==request.policy.executor.model)fail('EXECUTOR_PROVENANCE_MISMATCH');
    if(c.type==='observeControlledPartial') {
      event(db,c,status,{partialObservation:p,observationHash:hash(canonical(p))},now);
      return {attemptId:a.id,status,observationHash:hash(canonical(p)),executionPermission:'none'};
    }
    const observation=JSON.parse(db.prepare("SELECT payload FROM execution_dispatch_events WHERE attempt_id=? AND kind='observeControlledResult' ORDER BY sequence DESC LIMIT 1").get(a.id)?.payload??'null')?.observation;
    if(observation&&canonical(observation)!==canonical(p))fail('EXECUTION_ARTIFACT_CONFLICT');
    if(c.type==='observeControlledResult') {
      event(db,c,status,{observation:p,observationHash:hash(canonical(p))});
      return {attemptId:a.id,status,observationHash:hash(canonical(p)),executionPermission:'none'};
    }
    if(!observation)fail('EXECUTION_OBSERVATION_REQUIRED');
    let reason='current',auth;
    try {
      if(d.status!=='submitted')fail('EXECUTION_NOT_ACTIVE');
      active(a,w,host);auth=authorizeExecution(db,{...c,type:'stageExecutionArtifact'},{...host,receiving:true});fresh(db,request.binding,true);
    } catch(e) {
      if(!['EXECUTION_NOT_ACTIVE','INVALID_EXECUTION_OWNERSHIP','STALE_EXECUTION_LEASE','CONTROL_NOT_CURRENT','AUTHORIZATION_EXPIRED','AUTHORIZATION_REVOKED','STALE_EXECUTION_INPUT','CONTROL_SCOPE_MISMATCH','AUTHORIZATION_SCOPE_MISMATCH','AUTHORIZATION_MATERIAL_SCOPE'].includes(e.code))throw e;
      reason=e.code;
    }
    writeContent(db,canonical(p.output));
    const late=reason!=='current';
    db.prepare('INSERT INTO execution_deliveries VALUES (?,?,?,?,?,?,?)').run(a.id,c.commandId,digest,sources,late?1:0,reason,canonical(p.provenance));
    if(!late) {
      const child=(type,payload)=>({projectId:c.projectId,commandId:newId(),type,expectedVersion:null,payload});
      dispatch(child('stageExecutionArtifact',{attemptId:a.id,workerId:a.worker_id,output:p.output,sources:p.sources}),undefined,{...host,receiving:true});
      const completed=dispatch(child('completeExecutionAttempt',{attemptId:a.id,workerId:a.worker_id}),undefined,{...host,receiving:true});
      status=completed.status;extra={candidateId:completed.candidateId,revisionId:completed.revisionId};
    } else status=closed.includes(d.status)?d.status:'late';
    db.prepare('UPDATE execution_dispatches SET status=?,settled_at=?,usage=?,diagnostic=? WHERE attempt_id=?').run(status,d.settled_at??now,p.usage===null?d.usage:canonical(p.usage),closed.includes(d.status)?d.diagnostic:(late?reason:null),a.id);
    extra={...extra,contentHash:digest,late,reason,provenance:p.provenance,usage:p.usage,amount:null};
  } else if(c.type==='recordControlledOutcome') {
    // Host evidence may settle uncertainty; receipt replay cannot erase a final
    // result or user cancel intent. A late result has its own immutable record.
    if(closed.includes(d.status))return {attemptId:a.id,status:d.status,executionPermission:'none'};
    status=d.status==='cancel_requested'&&p.status==='unknown'?'cancel_requested':p.status;
    db.prepare('UPDATE execution_dispatches SET status=?,settled_at=?,usage=?,diagnostic=? WHERE attempt_id=?').run(status,closed.includes(status)?now:null,p.usage===null?null:canonical(p.usage),p.diagnostic,a.id);
    extra={diagnostic:p.diagnostic,usage:p.usage,amount:null};
  } else if(c.type==='refreshControlledAttempt') {
    if(!closed.includes(d.status)&&d.status!=='cancel_requested') {
      try {authorizeExecution(db,c,host);fresh(db,request.binding,true);}
      catch(e) {
        if(!['CONTROL_NOT_CURRENT','AUTHORIZATION_EXPIRED','AUTHORIZATION_REVOKED','STALE_EXECUTION_INPUT','INVALID_EXECUTION_OWNERSHIP'].includes(e.code))throw e;
        status=d.submitted_at===null?'cancelled':'cancel_requested';extra={diagnostic:e.code};
        db.prepare('UPDATE execution_dispatches SET status=?,settled_at=?,diagnostic=? WHERE attempt_id=?').run(status,status==='cancelled'?now:null,e.code,a.id);
      }
    }
  } else if(c.type==='reconcileControlledAttempt') {
    if(a.lease_until>now&&!a.lease_key_hash.startsWith('backup-disabled:'))fail('EXECUTION_BUSY');
    if(d.status==='reserved') {status='cancelled';extra={diagnostic:'interrupted-before-submission'};}
    else if(d.status==='submitted') {status='unknown';extra={diagnostic:'execution-disconnected'};}
    db.prepare('UPDATE execution_dispatches SET status=?,settled_at=?,diagnostic=coalesce(?,diagnostic) WHERE attempt_id=?').run(status,closed.includes(status)?(d.settled_at??now):null,extra.diagnostic??null,a.id);
  } else {
    if(d.submitted_at===null)fail('EXECUTION_SUBMISSION_REQUIRED');extra={event:p.event};
  }
  settleControlledAttempt(db,a.id,status,now);
  event(db,c,status,extra,now);
  return {attemptId:a.id,status,...extra,executionPermission:'none'};
}
export function queryDispatch(db,attemptId) {
  const d=db.prepare('SELECT * FROM execution_dispatches WHERE attempt_id=?').get(attemptId);if(!d)return null;
  const delivery=db.prepare('SELECT * FROM execution_deliveries WHERE attempt_id=?').get(attemptId);
  const observation=JSON.parse(db.prepare("SELECT payload FROM execution_dispatch_events WHERE attempt_id=? AND kind='observeControlledResult' ORDER BY sequence DESC LIMIT 1").get(attemptId)?.payload??'null')?.observation??null;
  const partialObservation=JSON.parse(db.prepare("SELECT payload FROM execution_dispatch_events WHERE attempt_id=? AND kind='observeControlledPartial' ORDER BY sequence DESC LIMIT 1").get(attemptId)?.payload??'null')?.partialObservation??null;
  return {attemptId,status:d.status,authorizationId:d.authorization_id,request:JSON.parse(d.request),admittedAt:d.admitted_at,submittedAt:d.submitted_at,settledAt:d.settled_at,
    usage:d.usage===null?null:JSON.parse(d.usage),amount:null,diagnostic:d.diagnostic,observation,partialObservation,
    delivery:delivery?{contentHash:delivery.content_hash,output:readContent(db,delivery.content_hash),sources:JSON.parse(delivery.sources),late:delivery.late===1,reason:delivery.reason,provenance:JSON.parse(delivery.provenance)}:null,
    events:db.prepare('SELECT * FROM execution_dispatch_events WHERE attempt_id=? ORDER BY sequence').all(attemptId).map(e=>({...e,payload:JSON.parse(e.payload)}))};
}
export function validateControlledFacts(rows,projectId) {
  const bad=()=>fail('CONTROLLED_EXECUTION_RELATION_MISMATCH');
  const attempts=new Map((rows.execution_attempts??[]).map(a=>[a.id,a]));
  const receipts=new Map(rows.receipts.map(r=>[r.command_id,JSON.parse(r.result)]));
  for(const d of rows.execution_dispatches??[]) {
    const a=attempts.get(d.attempt_id),request=JSON.parse(d.request),w=rows.execution_work_items.find(w=>w.id===a?.work_id);
    const auth=rows.production_authorizations.find(x=>x.id===d.authorization_id);
    if(!a||!w||!auth||request.schema!=='execution-submission/v1'||request.attemptId!==a.id||request.policy.authorizationId!==auth.id||canonical(request.binding)!==w.binding||request.binding.projectId!==projectId||request.inputHash!==request.binding.inputHash)bad();
    const basis=JSON.parse(a.basis).candidateBasis;
    if(basis.schema!=='persistent-control/v1'||canonical(basis.policy)!==canonical(request.policy)||basis.controlHash!==request.controlHash)bad();
    const grant=JSON.parse(auth.payload);
    if(canonical(grant.executor)!==canonical(request.policy.executor)||grant.controlHashes.find(h=>h.documentId===request.binding.documentId)?.controlHash!==request.controlHash)bad();
    const events=(rows.execution_dispatch_events??[]).filter(e=>e.attempt_id===a.id).sort((a,b)=>a.sequence-b.sequence);
    if(events[0]?.kind!=='reserved'||canonical(JSON.parse(events[0].payload).request)!==d.request)bad();
    if(JSON.parse(events.at(-1).payload).status!==d.status)bad();
    if((d.status==='reserved')!==(d.submitted_at===null&&d.settled_at===null)) {
      if(!(d.submitted_at===null&&['failed','cancelled'].includes(d.status)&&d.settled_at!==null))bad();
    }
    if(d.submitted_at!==null&&!events.some(e=>e.kind==='admitControlledSubmission'&&e.occurred_at>=d.admitted_at))bad();
    if(closed.includes(d.status)!==(d.settled_at!==null))bad();
    if(d.status==='succeeded'&&a.status!=='succeeded')bad();
    if(d.status==='conflict'&&a.status!=='conflict')bad();
    if(d.usage!==null) {
      const u=JSON.parse(d.usage);exact(u,['inputTokens','cachedInputTokens','outputTokens']);if(Object.values(u).some(n=>!Number.isSafeInteger(n)||n<0))bad();
      if(!events.some(e=>canonical(JSON.parse(e.payload).usage)===canonical(u)))bad();
    }
    for(const e of events) {
      if(!receipts.has(e.command_id)||!rows.events.some(x=>x.command_id===e.command_id))bad();
      if(e.kind==='reserved'&&receipts.get(e.command_id).attemptId!==a.id)bad();
      if(e.kind==='control-intervention'&&!rows.control_records.some(x=>x.id===e.command_id))bad();
      if(controlledCommands.includes(e.kind)&&receipts.get(e.command_id).attemptId!==a.id)bad();
      if(['observeControlledResult','observeControlledPartial'].includes(e.kind)) {
        const observed=JSON.parse(e.payload),p=e.kind==='observeControlledResult'?observed.observation:observed.partialObservation;
        validateControlledCommand({projectId,commandId:e.command_id,type:e.kind,expectedVersion:null,payload:p});
        const snapshot=JSON.parse(rows.context_snapshots.find(s=>s.id===w.snapshot_id).payload);
        matchWritingProvenance(p.provenance,request.policy.executor);
        if(p.attemptId!==a.id||p.workerId!==a.worker_id||observed.observationHash!==hash(canonical(p))||receipts.get(e.command_id).observationHash!==observed.observationHash||canonical(p.sources.map(canonical).sort())!==canonical(contextSources(snapshot).map(canonical).sort())||Buffer.byteLength(p.output.text)>grant.limits.maxOutputBytes||p.provenance.executorId!==request.policy.executor.id||p.provenance.model!==request.policy.executor.model)bad();
      }
    }
    const delivery=(rows.execution_deliveries??[]).find(x=>x.attempt_id===a.id);
    if(['succeeded','conflict','late'].includes(d.status)&&!delivery)bad();
    if(delivery) {
      const snapshot=JSON.parse(rows.context_snapshots.find(s=>s.id===w.snapshot_id).payload),provenance=JSON.parse(delivery.provenance);
      matchWritingProvenance(provenance,request.policy.executor);
      if(canonical(JSON.parse(delivery.sources).map(canonical).sort())!==canonical(contextSources(snapshot).map(canonical).sort())||provenance.executorId!==request.policy.executor.id||provenance.model!==request.policy.executor.model)bad();
      const receipt=receipts.get(delivery.command_id);
      if(receipt?.contentHash!==delivery.content_hash||receipt.late!==(delivery.late===1)||receipt.attemptId!==a.id||(delivery.late===1?!['late','failed','cancelled'].includes(d.status):!['succeeded','conflict'].includes(d.status)))bad();
      if(!delivery.late) {
        const artifact=rows.execution_artifacts.find(f=>f.attempt_id===a.id);if(artifact?.content_hash!==delivery.content_hash)bad();
      }
    }
  }
  for(const a of rows.production_authorizations??[]) {
    const cap=JSON.parse(a.payload).limits,dispatches=(rows.execution_dispatches??[]).filter(d=>d.authorization_id===a.id);
    if(dispatches.length>cap.maxCalls||dispatches.filter(d=>!closed.includes(d.status)).length>cap.maxConcurrent)bad();
  }
  for(const a of rows.execution_attempts??[])if(JSON.parse(a.basis).schema==='persistent-execution-control/v1'&&!(rows.execution_dispatches??[]).some(d=>d.attempt_id===a.id))bad();
}
export function validateControlledContents(rows,contentForHash) {
  for(const d of rows.execution_deliveries??[])validateAgentCall({tool:'submitCandidate',arguments:{requestId:d.command_id,output:contentForHash(d.content_hash),sources:JSON.parse(d.sources)}},{allowedTools:['submitCandidate']});
}
