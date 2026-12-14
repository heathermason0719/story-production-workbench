import {assertDocumentGeneration,assertCreationGenerationScope} from './document-trash.mjs';
import { validateMediaBinding } from './media.mjs';
import { fail, keys, id, name, newId, canonical, hash } from './contracts.mjs';
import { validateAgentBinding, validateAgentCall, authorizeAgent, contextSources, queryCandidate } from './candidates.mjs';
import { queryContext, decodeContext } from './context.mjs';
import { state, revision } from './revisions.mjs';
import { writeContent, readContent } from './content-store.mjs';
import { authorizePersistentAgent, validateExecutionPolicy, validatePersistentBasis, reserveExecution } from './control.mjs';

export const executionSchema = `
CREATE TABLE execution_runs(id TEXT PRIMARY KEY, command_id TEXT NOT NULL UNIQUE REFERENCES receipts(command_id) DEFERRABLE INITIALLY DEFERRED, spec TEXT NOT NULL, spec_hash TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('open','completed'))) STRICT;
CREATE TABLE execution_work_items(id TEXT PRIMARY KEY, run_id TEXT NOT NULL REFERENCES execution_runs(id), ordinal INTEGER NOT NULL CHECK(ordinal>0), snapshot_id TEXT NOT NULL REFERENCES context_snapshots(id), binding TEXT NOT NULL, predecessor_candidate_id TEXT REFERENCES agent_candidates(id), status TEXT NOT NULL CHECK(status IN ('ready','running','succeeded','failed','interrupted','conflict')), active_attempt_id TEXT REFERENCES execution_attempts(id) DEFERRABLE INITIALLY DEFERRED, candidate_id TEXT UNIQUE REFERENCES agent_candidates(id), UNIQUE(run_id,ordinal)) STRICT;
CREATE TABLE execution_attempts(id TEXT PRIMARY KEY, work_id TEXT NOT NULL REFERENCES execution_work_items(id), ordinal INTEGER NOT NULL CHECK(ordinal>0), worker_id TEXT NOT NULL, lease_key_hash TEXT NOT NULL, lease_until INTEGER NOT NULL, started_at INTEGER NOT NULL, ended_at INTEGER, status TEXT NOT NULL CHECK(status IN ('running','succeeded','failed','interrupted','conflict')), candidate_id TEXT UNIQUE REFERENCES agent_candidates(id), error TEXT, basis TEXT NOT NULL, UNIQUE(work_id,ordinal)) STRICT;
CREATE UNIQUE INDEX execution_one_running ON execution_attempts(work_id) WHERE status='running';
CREATE TABLE execution_artifacts(attempt_id TEXT PRIMARY KEY REFERENCES execution_attempts(id), command_id TEXT NOT NULL UNIQUE REFERENCES receipts(command_id) DEFERRABLE INITIALLY DEFERRED, content_hash TEXT NOT NULL, sources TEXT NOT NULL) STRICT;
CREATE TABLE execution_events(sequence INTEGER PRIMARY KEY AUTOINCREMENT, command_id TEXT NOT NULL UNIQUE REFERENCES receipts(command_id) DEFERRABLE INITIALLY DEFERRED, run_id TEXT NOT NULL REFERENCES execution_runs(id), work_id TEXT REFERENCES execution_work_items(id), attempt_id TEXT REFERENCES execution_attempts(id), kind TEXT NOT NULL, payload TEXT NOT NULL, occurred_at INTEGER NOT NULL) STRICT;
CREATE TRIGGER immutable_execution_spec BEFORE UPDATE OF id,command_id,spec,spec_hash ON execution_runs BEGIN SELECT RAISE(ABORT,'immutable execution spec'); END;
CREATE TRIGGER immutable_execution_work BEFORE UPDATE OF id,run_id,ordinal,snapshot_id,binding,predecessor_candidate_id ON execution_work_items BEGIN SELECT RAISE(ABORT,'immutable execution work'); END;
CREATE TRIGGER immutable_execution_owner BEFORE UPDATE OF id,work_id,ordinal,worker_id,lease_key_hash,lease_until,started_at,basis ON execution_attempts BEGIN SELECT RAISE(ABORT,'immutable execution owner'); END;
CREATE TRIGGER terminal_execution_attempt BEFORE UPDATE ON execution_attempts WHEN OLD.status!='running' BEGIN SELECT RAISE(ABORT,'terminal execution attempt'); END;
CREATE TRIGGER terminal_execution_work BEFORE UPDATE ON execution_work_items WHEN OLD.status IN ('succeeded','conflict') BEGIN SELECT RAISE(ABORT,'terminal execution work'); END;
${['execution_runs','execution_work_items','execution_attempts','execution_artifacts','execution_events'].map(t=>`CREATE TRIGGER retain_${t} BEFORE DELETE ON ${t} BEGIN SELECT RAISE(ABORT,'retain execution history'); END;`).join('\n')}
${['execution_artifacts','execution_events'].map(t=>`CREATE TRIGGER immutable_${t} BEFORE UPDATE ON ${t} BEGIN SELECT RAISE(ABORT,'immutable execution history'); END;`).join('\n')}
PRAGMA user_version=9;`;

export const executionCommands = ['createExecutionRun','advanceExecutionRun','claimExecutionWork','reconcileExecutionWork','stageExecutionArtifact','completeExecutionAttempt','failExecutionAttempt','appendExecutionEvent'];
export const executionQueries = ['executionRun','executionRuns'];
export const mockExecutorCapabilities = Object.freeze({schema:'agent-executor/v1',id:'mock-text',version:'1',
  prepare:true,submit:true,query:'host-durable-facts',cancel:false,reconcile:'expired-local-attempt-only',externalEffects:false});
const exact=(v,fs,error='INVALID_EXECUTION_COMMAND')=>keys(v,fs,fs,error);
const command=(projectId,type,payload)=>({projectId,commandId:newId(),type,expectedVersion:null,payload});
const integer=(v,min,max)=>{if(!Number.isSafeInteger(v)||v<min||v>max)fail('INVALID_EXECUTION_COMMAND');};
function validateSpec(p) {
  exact(p,['responsibility','binding','maxIterations','maxAttempts']);
  name(p.responsibility);validateAgentBinding(p.binding);
  if(canonical([...p.binding.allowedTools].sort())!==canonical(['candidateResult','readContext','submitCandidate']))fail('INVALID_EXECUTION_COMMAND');
  integer(p.maxIterations,1,10);integer(p.maxAttempts,1,5);
}
export function validateExecutionCommand(c) {
  exact(c,['projectId','commandId','type','expectedVersion','payload']);id(c.projectId);id(c.commandId);
  if(c.expectedVersion!==null||!executionCommands.includes(c.type))fail('INVALID_EXECUTION_COMMAND');
  const p=c.payload;
  if(c.type==='createExecutionRun') {validateSpec(p);if(p.binding.projectId!==c.projectId)fail('CROSS_PROJECT_REFERENCE');}
  else {
    const fs={advanceExecutionRun:['runId'],reconcileExecutionWork:['workId'],claimExecutionWork:['workId','workerId','leaseMs'],
      stageExecutionArtifact:['attemptId','workerId','output','sources'],completeExecutionAttempt:['attemptId','workerId'],
      failExecutionAttempt:['attemptId','workerId','reason'],appendExecutionEvent:['attemptId','workerId','message']}[c.type];
    exact(p,fs);for(const k of ['runId','workId','attemptId'])if(p[k]!==undefined)id(p[k]);
    if(p.workerId!==undefined)name(p.workerId);
    if(c.type==='claimExecutionWork')integer(p.leaseMs,50,p.workerId==='studio-media'?900000:300000);
    if(c.type==='stageExecutionArtifact')validateAgentCall({tool:'submitCandidate',arguments:{requestId:c.commandId,output:p.output,sources:p.sources}},{allowedTools:['submitCandidate']});
    if(p.reason!==undefined)name(p.reason);if(p.message!==undefined)name(p.message);
  }
  return hash(canonical(c));
}
function get(db,table,value) {const r=db.prepare(`SELECT * FROM ${table} WHERE id=?`).get(value);if(!r)fail('EXECUTION_NOT_FOUND');return r;}
function decodeRun(r) {const spec=JSON.parse(r.spec);validateSpec(spec);if(hash(r.spec)!==r.spec_hash)fail('CORRUPT_EXECUTION');return {runId:r.id,spec,status:r.status};}
function scopeFor(run) {return {runId:run.runId,projectId:run.spec.binding.projectId,specHash:hash(canonical(run.spec))};}
function validateBasis(basis,scope) {
  if(basis?.schema==='persistent-execution-control/v1') {
    exact(basis,['schema','scope','candidateBasis'],'INVALID_EXECUTION_CONTROL');validateExecutionPolicy(basis.candidateBasis.policy);
    if(canonical(basis.scope)!==canonical(scope))fail('EXECUTION_SCOPE_MISMATCH');return;
  }
  exact(basis,['schema','synthetic','fixtureId','revision','scope','candidateBasis'],'INVALID_EXECUTION_CONTROL');
  if(basis.schema!=='synthetic-execution-control/v1'||basis.synthetic!==true)fail('SYNTHETIC_CONTROL_REQUIRED');
  name(basis.fixtureId);name(basis.revision);
  if(canonical(basis.scope)!==canonical(scope))fail('EXECUTION_SCOPE_MISMATCH');
}
function context(db,b) {return queryContext(db,{type:'contextSnapshot',projectId:b.projectId,snapshotId:b.snapshotId});}
function authorizeBinding(db,control,run,binding,operation) {
  if(typeof control==='object') {
    const agent={binding,policy:control},authorization=authorizeAgent(db,agent,'submitCandidate');
    validateMediaBinding(db,binding,control,authorization.snapshot);
    const checked=authorizePersistentAgent(db,control,binding,authorization.snapshot,'execute');
    if(run.spec.responsibility!==control.responsibility||run.spec.maxIterations>checked.current.rule.maxIterations)fail('CONTROL_SCOPE_MISMATCH');
    if(operation==='createExecutionRun'&&checked.current.startRevisionId!==null&&binding.expectedHead!==checked.current.startRevisionId)fail('REDELEGATION_START_REQUIRED');
    if(operation==='advanceExecutionRun'&&(checked.authorization.derivation!=='within-scope'||!checked.current.rule.actions.includes('derive')))fail('CONTROL_ACTION_DENIED');
    const created=db.prepare("SELECT payload FROM execution_events WHERE run_id=? AND kind='createExecutionRun'").get(run.runId);
    if(created&&canonical(JSON.parse(created.payload).basis.candidateBasis.policy)!==canonical(control))fail('EXECUTION_POLICY_MISMATCH');
    return {basis:{schema:'persistent-execution-control/v1',scope:scopeFor(run),candidateBasis:authorization.basis},agent,authorization};
  }
  validateMediaBinding(db,binding,null,context(db,binding));
  let basis;
  const agent={binding,control:({historicalDelegation})=>{
    basis=control({operation,scope:scopeFor(run),binding:structuredClone(binding),historicalDelegation});
    validateBasis(basis,scopeFor(run));return basis.candidateBasis;
  }};
  const authorization=authorizeAgent(db,agent,'submitCandidate');
  return {basis:structuredClone(basis),agent,authorization};
}
// This host-only seam is checked even before an idempotent receipt is returned.
export function authorizeExecution(db,c,host) {
  let run,work=null,attempt=null;
  if(c.type==='createExecutionRun')run={runId:c.commandId,spec:c.payload,status:'open'};
  else {
    if(c.payload.attemptId) {attempt=get(db,'execution_attempts',c.payload.attemptId);work=get(db,'execution_work_items',attempt.work_id);}
    else if(c.payload.workId)work=get(db,'execution_work_items',c.payload.workId);
    run=decodeRun(get(db,'execution_runs',work?.run_id??c.payload.runId));
    if(c.type==='advanceExecutionRun')work=db.prepare('SELECT * FROM execution_work_items WHERE run_id=? ORDER BY ordinal DESC LIMIT 1').get(run.runId);
  }
  const binding=work?JSON.parse(work.binding):run.spec.binding;
  assertDocumentGeneration(db,binding.documentId,host.control?.authorizationId);
  if(['createExecutionRun','claimExecutionWork','advanceExecutionRun','admitControlledSubmission','launchControlledSubmission'].includes(c.type))assertCreationGenerationScope(db,host.control?.authorizationId);
  if(binding.projectId!==c.projectId)fail('CROSS_PROJECT_REFERENCE');
  if(attempt&&(typeof host.leaseKey!=='string'||!/^[a-f0-9]{64}$/.test(host.leaseKey)||hash(host.leaseKey)!==attempt.lease_key_hash||attempt.worker_id!==c.payload.workerId))fail('INVALID_EXECUTION_OWNERSHIP');
  if(typeof host.control==='object'&&work) {
    if(['stageExecutionArtifact','completeExecutionAttempt','failExecutionAttempt'].includes(c.type)&&!host.receiving)fail('CONTROLLED_RESULT_BOUNDARY_REQUIRED');
    const previous=work.active_attempt_id?db.prepare('SELECT status FROM execution_dispatches WHERE attempt_id=?').get(work.active_attempt_id):null;
    if(['claimExecutionWork','reconcileExecutionWork'].includes(c.type)&&previous&&['submitted','unknown','cancel_requested'].includes(previous.status))fail('EXECUTION_RECONCILIATION_REQUIRED');
    if(c.type==='claimExecutionWork'&&previous&&['late','cancelled'].includes(previous.status))fail('EXECUTION_TERMINAL');
    if(['stageExecutionArtifact','completeExecutionAttempt'].includes(c.type)&&!['submitted','succeeded','conflict'].includes(previous?.status))fail('EXECUTION_SUBMISSION_REQUIRED');
    if(c.type==='failExecutionAttempt'&&previous&&previous.status!=='reserved')fail('EXECUTION_RECONCILIATION_REQUIRED');
  }
  return {run,work,attempt,...authorizeBinding(db,host.control,run,binding,c.type)};
}
// The secret never enters a command fingerprint, receipt, query or event. A
// replay from another host cannot mint a replacement for the original claim.
export function executionResponse(db,c,host,result) {
  if(c.type!=='claimExecutionWork')return result;
  const a=get(db,'execution_attempts',result.attemptId);
  const leaseKey=[host.claimKey,host.leaseKey].find(key=>typeof key==='string'&&/^[a-f0-9]{64}$/.test(key)&&hash(key)===a.lease_key_hash)??null;
  return {...result,leaseKey};
}
export function fresh(db,b,allowTargetConflict=false) {
  const s=context(db,b);
  // The minimal continuous planner uses only explicitly selected full documents.
  // Adopted references follow selection; exploration references follow head.
  for(const m of s.materials) {
    if(allowTargetConflict&&m.reference.documentId===b.documentId)continue;
    if(['context-request/v2','context-request/v3'].includes(s.request.schema)&&m.baseline==='fixed'&&m.reference.documentId!==b.documentId)continue;
    const st=state(db,b.branchId,m.reference.documentId),actual=m.baseline==='adopted'?st.selection:st.head;
    if(actual!==m.reference.revisionId)fail('STALE_EXECUTION_INPUT',{documentId:m.reference.documentId,expected:m.reference.revisionId,actual});
  }
  if(!allowTargetConflict&&state(db,b.branchId,b.documentId).head!==b.expectedHead)fail('STALE_EXECUTION_INPUT',{documentId:b.documentId});
}
function planSupported(s,b,spec) {
  if(s.materials.some(m=>m.status!=='included'||!(s.request.schema==='context-request/v3'?['full','excerpt','summary']:['full']).includes(m.representation.type))||new Set(s.materials.map(m=>m.reference.documentId)).size!==s.materials.length)fail('UNSUPPORTED_EXECUTION_CONTEXT');
  const target=s.materials.find(m=>m.reference.documentId===b.documentId);
  // A first draft has no target Revision to include. It is a bounded single
  // work item under the same persistent control/material checks. Its output
  // cannot silently enter a continuous plan's previously authorized sources.
  if(b.expectedHead===null&&!target&&spec.maxIterations===1)return;
  if(!target||target.representation.type!=='full'||target.baseline!=='exploration'||target.reference.revisionId!==b.expectedHead)fail('UNSUPPORTED_EXECUTION_CONTEXT');
}
function workReceipt(w,a) {return {runId:w.run_id,workId:w.id,attemptId:a?.id??null,workerId:a?.worker_id??null,
  leaseUntil:a?.lease_until??null,status:w.status,candidateId:w.candidate_id,executionPermission:'none'};}
function insertWork(db,run,b,ordinal,predecessor=null) {
  const workId=newId();db.prepare('INSERT INTO execution_work_items VALUES (?,?,?,?,?,?,?,NULL,NULL)').run(workId,run.runId,ordinal,b.snapshotId,canonical(b),predecessor,'ready');
  return get(db,'execution_work_items',workId);
}
function active(db,a,p,now) {
  const w=get(db,'execution_work_items',a.work_id);
  if(a.status!=='running'||w.status!=='running'||w.active_attempt_id!==a.id||a.worker_id!==p.workerId||a.lease_until<=now)fail('STALE_EXECUTION_LEASE');
  return w;
}
function finish(db,a,status,now,candidateId=null,error=null) {
  const result=db.prepare("UPDATE execution_attempts SET status=?,ended_at=?,candidate_id=?,error=? WHERE id=? AND status='running'").run(status,now,candidateId,error,a.id);
  if(result.changes!==1)fail('STALE_EXECUTION_LEASE');
  const changed=db.prepare("UPDATE execution_work_items SET status=?,candidate_id=? WHERE id=? AND active_attempt_id=? AND status='running'").run(status,candidateId,a.work_id,a.id);
  if(changed.changes!==1)fail('STALE_EXECUTION_LEASE');
}
function event(db,c,auth,result,now) {
  db.prepare('INSERT INTO execution_events(command_id,run_id,work_id,attempt_id,kind,payload,occurred_at) VALUES (?,?,?,?,?,?,?)')
    .run(c.commandId,auth.run.runId,result.workId??null,result.attemptId??null,c.type,canonical({result,basis:auth.basis}),now);
}
export function executeExecution(db,c,host,auth,dispatch) {
  const p=c.payload,now=Date.now(),run=auth.run;let w=auth.work,a=auth.attempt,result;
  if(c.type==='createExecutionRun') {
    const b=run.spec.binding;planSupported(auth.authorization.snapshot,b,run.spec);fresh(db,b);
    db.prepare('INSERT INTO execution_runs VALUES (?,?,?,?,?)').run(run.runId,c.commandId,canonical(run.spec),hash(canonical(run.spec)),'open');
    w=insertWork(db,run,b,1);result=workReceipt(w);
  } else if(c.type==='advanceExecutionRun') {
    w=db.prepare('SELECT * FROM execution_work_items WHERE run_id=? ORDER BY ordinal DESC LIMIT 1').get(run.runId);
    if(run.status==='completed'||w.status!=='succeeded') {result=workReceipt(w);}
    else {
      if(w.ordinal>=run.spec.maxIterations)fail('EXECUTION_BOUND_EXHAUSTED');
      const previous=queryCandidate(db,{type:'agentCandidate',projectId:c.projectId,candidateId:w.candidate_id});
      const b=JSON.parse(w.binding);
      if(state(db,b.branchId,b.documentId).head!==previous.revisionId)fail('STALE_EXECUTION_INPUT',{documentId:b.documentId});
      const request=structuredClone(context(db,b).request);
      for(const m of request.materials) {
        const st=state(db,b.branchId,m.reference.documentId);
        m.reference.revisionId=m.baseline==='adopted'?st.selection:st.head;
        if(!m.reference.revisionId)fail('STALE_EXECUTION_INPUT');
      }
      const snapshot=dispatch(command(c.projectId,'createContextSnapshot',request));
      const next={...b,snapshotId:snapshot.snapshotId,inputHash:snapshot.inputHash,expectedHead:previous.revisionId};
      const newAuth=authorizeBinding(db,host.control,run,next,c.type);auth.basis=newAuth.basis;
      planSupported(newAuth.authorization.snapshot,next,run.spec);fresh(db,next);
      w=insertWork(db,run,next,w.ordinal+1,previous.candidateId);result=workReceipt(w);
    }
  } else if(c.type==='reconcileExecutionWork') {
    if(w.active_attempt_id)a=get(db,'execution_attempts',w.active_attempt_id);
    if(a?.status==='running'&&a.lease_until<=now) {
      finish(db,a,'interrupted',now,null,'lease-expired');w=get(db,'execution_work_items',w.id);
    }
    result=workReceipt(w,a);
  } else if(c.type==='claimExecutionWork') {
    // Async media can spend several minutes in a supplier queue. Only the
    // controlled media worker can claim the longer, still immutable lease.
    if(p.leaseMs>300000&&(!auth.agent?.policy||!['image','video'].includes(run.spec.responsibility)))fail('INVALID_EXECUTION_COMMAND');
    if(['succeeded','conflict'].includes(w.status))fail('EXECUTION_TERMINAL');
    if(w.status==='running') {
      const old=get(db,'execution_attempts',w.active_attempt_id);
      if(old.lease_until>now)fail('EXECUTION_BUSY');
      // Reclaim never transfers an Attempt. The old lease is fenced forever.
      finish(db,old,'interrupted',now,null,'lease-expired');
    }
    const count=db.prepare('SELECT count(*) n FROM execution_attempts WHERE work_id=?').get(w.id).n;
    if(count>=run.spec.maxAttempts)fail('EXECUTION_BOUND_EXHAUSTED');
    fresh(db,JSON.parse(w.binding));
    a={id:newId(),worker_id:p.workerId,lease_until:now+p.leaseMs};
    db.prepare('INSERT INTO execution_attempts VALUES (?,?,?,?,?,?,?,NULL,?,NULL,NULL,?)').run(a.id,w.id,count+1,a.worker_id,hash(host.claimKey),a.lease_until,now,'running',canonical(auth.basis));
    reserveExecution(db,c,a.id,auth);
    db.prepare('UPDATE execution_work_items SET status=?,active_attempt_id=? WHERE id=?').run('running',a.id,w.id);
    w=get(db,'execution_work_items',w.id);result=workReceipt(w,a);
  } else if(c.type==='completeExecutionAttempt'&&a.status!=='running') {
    if(a.worker_id!==p.workerId||!['succeeded','conflict'].includes(a.status))fail('STALE_EXECUTION_LEASE');
    const candidate=queryCandidate(db,{type:'agentCandidate',projectId:c.projectId,candidateId:a.candidate_id});
    if(candidate.revisionId)revision(db,candidate.revisionId); // Includes blob integrity.
    result={...workReceipt(w,a),revisionId:candidate.revisionId};
  } else {
    w=active(db,a,p,now);
    if(c.type==='stageExecutionArtifact') {
      const b=JSON.parse(w.binding),sources=contextSources(auth.authorization.snapshot);
      if(canonical(p.sources.map(canonical).sort())!==canonical(sources.map(canonical).sort()))fail('CANDIDATE_SOURCE_MISMATCH');
      const digest=writeContent(db,canonical(p.output)),existing=db.prepare('SELECT * FROM execution_artifacts WHERE attempt_id=?').get(a.id);
      if(existing&&(existing.content_hash!==digest||existing.sources!==canonical(sources)))fail('EXECUTION_ARTIFACT_CONFLICT');
      if(!existing)db.prepare('INSERT INTO execution_artifacts VALUES (?,?,?,?)').run(a.id,c.commandId,digest,canonical(sources));
      active(db,a,p,Date.now());
      result={...workReceipt(w,a),contentHash:digest};
    } else if(c.type==='completeExecutionAttempt') {
      const artifact=db.prepare('SELECT * FROM execution_artifacts WHERE attempt_id=?').get(a.id);
      if(!artifact)fail('EXECUTION_ARTIFACT_REQUIRED');
      fresh(db,JSON.parse(w.binding),true);
      const output=readContent(db,artifact.content_hash);
      const candidate=dispatch(command(c.projectId,'submitAgentCandidate',{output,sources:JSON.parse(artifact.sources)}),auth.agent);
      if(candidate.status==='accepted') {
        const r=revision(db,candidate.revisionId);
        const accepted=JSON.parse(db.prepare('SELECT payload FROM agent_candidates WHERE id=?').get(candidate.candidateId).payload);if(accepted.outputHash!==artifact.content_hash||r.contentHash!==(accepted.revisionOutputHash??artifact.content_hash))fail('EXECUTION_RESULT_MISMATCH');
      }
      // Validation and the P2b receipt are in this same transaction. Neither a
      // process exit code nor an executor's claimed status reaches this branch.
      const status=candidate.status==='accepted'?'succeeded':'conflict';
      active(db,a,p,Date.now());
      finish(db,a,status,Date.now(),candidate.candidateId);
      if(status==='succeeded'&&w.ordinal===run.spec.maxIterations)db.prepare("UPDATE execution_runs SET status='completed' WHERE id=?").run(run.runId);
      w=get(db,'execution_work_items',w.id);result={...workReceipt(w,a),revisionId:candidate.revisionId};
    } else if(c.type==='failExecutionAttempt') {
      finish(db,a,'failed',now,null,p.reason);w=get(db,'execution_work_items',w.id);result=workReceipt(w,a);
    } else result={...workReceipt(w,a),message:p.message};
  }
  event(db,c,auth,result,now);return result;
}
export function validateExecutionQuery(q) {
  exact(q,q.type==='executionRun'?['type','projectId','runId']:['type','projectId'],'INVALID_QUERY');id(q.projectId);if(q.runId)id(q.runId);
}
export function queryExecution(db,q) {
  if(q.type==='executionRuns')return db.prepare('SELECT * FROM execution_runs ORDER BY id').all().map(decodeRun);
  const run=decodeRun(get(db,'execution_runs',q.runId));
  const workItems=db.prepare('SELECT * FROM execution_work_items WHERE run_id=? ORDER BY ordinal').all(run.runId).map(w=>{
    const b=JSON.parse(w.binding),s=context(db,b);
    return {workId:w.id,ordinal:w.ordinal,status:w.status,binding:b,predecessorCandidateId:w.predecessor_candidate_id,
      candidateId:w.candidate_id,activeAttemptId:w.active_attempt_id,sources:contextSources(s),
      attempts:db.prepare('SELECT * FROM execution_attempts WHERE work_id=? ORDER BY ordinal').all(w.id).map(a=>{
        const artifact=db.prepare('SELECT * FROM execution_artifacts WHERE attempt_id=?').get(a.id);
        return {attemptId:a.id,ordinal:a.ordinal,workerId:a.worker_id,leaseUntil:a.lease_until,startedAt:a.started_at,endedAt:a.ended_at,
          status:a.status,candidateId:a.candidate_id,error:a.error,basis:JSON.parse(a.basis),
          artifact:artifact?{contentHash:artifact.content_hash,output:readContent(db,artifact.content_hash),sources:JSON.parse(artifact.sources)}:null};
      })};
  });
  const events=db.prepare('SELECT * FROM execution_events WHERE run_id=? ORDER BY sequence').all(run.runId).map(e=>({...e,payload:JSON.parse(e.payload)}));
  return {...run,executor:mockExecutorCapabilities,workItems,events,executionPermission:'none'};
}

// Called by backup without a live controller: it checks facts, never grants
// ownership or resumes work. Content validation is performed separately.
export function validateExecutionFacts(rows,projectId) {
  const bad=()=>fail('EXECUTION_RELATION_MISMATCH');
  const eventsFor=(kind,key,value)=>(rows.execution_events??[]).filter(e=>e.kind===kind&&e[key]===value);
  for(const r of rows.execution_runs??[]) {
    const run=decodeRun(r);if(run.spec.binding.projectId!==projectId||r.command_id!==r.id)bad();
    if(!eventsFor('createExecutionRun','run_id',r.id).some(e=>e.command_id===r.command_id))bad();
    const works=rows.execution_work_items.filter(w=>w.run_id===r.id).sort((a,b)=>a.ordinal-b.ordinal);
    if(!works.length||works.length>run.spec.maxIterations)bad();
    if((r.status==='completed')!==(works.length===run.spec.maxIterations&&works.every(w=>w.status==='succeeded')))bad();
    for(const [i,w] of works.entries()) {
      const b=JSON.parse(w.binding);validateAgentBinding(b);
      const sr=rows.context_snapshots.find(s=>s.id===w.snapshot_id);if(!sr)bad();
      const s=decodeContext(sr,projectId);planSupported(s,b,run.spec);
      if(w.ordinal!==i+1||b.snapshotId!==sr.id||b.inputHash!==s.inputHash||b.branchId!==run.spec.binding.branchId||b.documentId!==run.spec.binding.documentId||b.toolId!==run.spec.binding.toolId||canonical(b.allowedTools)!==canonical(run.spec.binding.allowedTools))bad();
      if(i===0) {if(canonical(b)!==canonical(run.spec.binding)||w.predecessor_candidate_id!==null)bad();}
      else {
        if(!eventsFor('advanceExecutionRun','work_id',w.id).length)bad();
        const previous=works[i-1],candidate=rows.agent_candidates.find(c=>c.id===w.predecessor_candidate_id);
        if(previous.status!=='succeeded'||previous.candidate_id!==candidate?.id||candidate.revision_id!==b.expectedHead||sr.id===previous.snapshot_id)bad();
        const old=decodeContext(rows.context_snapshots.find(s=>s.id===previous.snapshot_id),projectId);
        const template=x=>({...x.request,materials:x.request.materials.map(m=>({...m,reference:{...m.reference,revisionId:null}}))});
        if(canonical(template(old))!==canonical(template(s)))bad();
      }
      const attempts=rows.execution_attempts.filter(a=>a.work_id===w.id).sort((a,b)=>a.ordinal-b.ordinal);
      if(attempts.length>run.spec.maxAttempts||w.active_attempt_id!==(attempts.at(-1)?.id??null))bad();
      if(w.status==='ready'?(attempts.length!==0):attempts.at(-1)?.status!==w.status)bad();
      if(w.candidate_id!==(attempts.at(-1)?.candidate_id??null))bad();
      for(const [j,a]of attempts.entries()) {
        if(a.ordinal!==j+1||a.lease_until<=a.started_at||((a.status==='running')!==(a.ended_at===null))||(j<attempts.length-1&&!['failed','interrupted'].includes(a.status)))bad();
        if(!/^[a-f0-9]{64}$/.test(a.lease_key_hash)&&a.lease_key_hash!=='backup-disabled:attempt-'+a.id)bad();
        const claim=eventsFor('claimExecutionWork','attempt_id',a.id);
        if(claim.length!==1)bad();
        const claimed=JSON.parse(claim[0].payload);
        if(claimed.result.workerId!==a.worker_id||claimed.result.leaseUntil!==a.lease_until||claimed.result.status!=='running'||canonical(claimed.basis)!==a.basis)bad();
        if(a.ended_at!==null&&a.ended_at<a.started_at)bad();
        const controlled=(rows.execution_dispatches??[]).find(d=>d.attempt_id===a.id);
        const controlledEnd=!!controlled&&typeof a.error==='string'&&a.error.startsWith('controlled-');
        if(controlledEnd) {
          const status=a.error.slice('controlled-'.length);
          if(!controlled||!['failed','cancelled','late'].includes(status)||controlled.status!==status||controlled.settled_at!==a.ended_at||a.status!==(status==='failed'?'failed':'interrupted')||!(rows.execution_dispatch_events??[]).some(e=>e.attempt_id===a.id&&e.occurred_at===a.ended_at&&JSON.parse(e.payload).status===status))bad();
        }
        if(!controlledEnd) {
        if(a.status==='failed'&&!eventsFor('failExecutionAttempt','attempt_id',a.id).some(e=>e.occurred_at===a.ended_at&&JSON.parse(e.payload).result.status==='failed'))bad();
        if(a.status==='interrupted') {
          if(a.error!=='lease-expired'||a.ended_at<a.lease_until)bad();
          const reconciled=eventsFor('reconcileExecutionWork','attempt_id',a.id).some(e=>e.occurred_at===a.ended_at&&JSON.parse(e.payload).result.status==='interrupted');
          const reclaimed=attempts[j+1]&&eventsFor('claimExecutionWork','attempt_id',attempts[j+1].id).some(e=>e.occurred_at===a.ended_at);
          if(!reconciled&&!reclaimed)bad();
        }
        }
        const basis=JSON.parse(a.basis);validateBasis(basis,scopeFor(run));
        const cb=basis.candidateBasis;
        if(cb.schema==='persistent-control/v1')validatePersistentBasis(cb,b,s);
        else if(cb.schema!=='synthetic-control/v1'||cb.synthetic!==true||canonical(cb.scope)!==canonical(b)||cb.historicalDelegationHash!==hash(canonical(s.request.delegation)))bad();
        const artifact=rows.execution_artifacts.find(f=>f.attempt_id===a.id);
        if(artifact) {
          if(canonical(JSON.parse(artifact.sources))!==canonical(contextSources(s)))bad();
          const receipt=JSON.parse(rows.receipts.find(r=>r.command_id===artifact.command_id)?.result??'null');
          if(receipt?.attemptId!==a.id||receipt.contentHash!==artifact.content_hash)bad();
        }
        if(['succeeded','conflict'].includes(a.status)) {
          if(!eventsFor('completeExecutionAttempt','attempt_id',a.id).some(e=>JSON.parse(e.payload).result.candidateId===a.candidate_id))bad();
          const c=rows.agent_candidates.find(c=>c.id===a.candidate_id);if(!c||!artifact)bad();const cp=JSON.parse(c.payload);
          if(cp.outputHash!==artifact.content_hash||canonical(cp.binding)!==canonical(b)||(a.status==='succeeded'?(cp.status!=='accepted'):(cp.status!=='conflict')))bad();
        } else if(a.candidate_id!==null)bad();
      }
    }
  }
  for(const e of rows.execution_events??[]) {
    const p=JSON.parse(e.payload),r=rows.execution_runs.find(r=>r.id===e.run_id);if(!r)bad();
    validateBasis(p.basis,scopeFor(decodeRun(r)));
    const receipt=rows.receipts.find(r=>r.command_id===e.command_id),event=rows.events.find(r=>r.command_id===e.command_id);
    if(!receipt||!event||event.type!==e.kind||canonical(JSON.parse(receipt.result))!==canonical(p.result)||p.result.runId!==e.run_id||(p.result.workId??null)!==e.work_id||(p.result.attemptId??null)!==e.attempt_id)bad();
    if(e.work_id&&!rows.execution_work_items.some(w=>w.id===e.work_id&&w.run_id===e.run_id))bad();
    if(e.attempt_id&&!rows.execution_attempts.some(a=>a.id===e.attempt_id&&a.work_id===e.work_id))bad();
  }
  for(const e of rows.events.filter(e=>executionCommands.includes(e.type)))if(!rows.execution_events?.some(x=>x.command_id===e.command_id))bad();
}
export function validateExecutionContents(rows,contentForHash) {
  for(const a of rows.execution_artifacts??[]) {
    validateAgentCall({tool:'submitCandidate',arguments:{requestId:a.command_id,output:contentForHash(a.content_hash),sources:JSON.parse(a.sources)}},{allowedTools:['submitCandidate']});
  }
}
