import {creationCandidateOutput,validateCreationCandidateOutput} from './creation-text.mjs';
import {validateTypedRevision} from './revision-guards.mjs';
import { fail, keys, id, name, newId, canonical, hash } from './contracts.mjs';
import { authorizePersistentAgent, validatePersistentBasis } from './control.mjs';
import { queryContext, decodeContext } from './context.mjs';
import { executeRevision, validateRevisionCommand, state, revision } from './revisions.mjs';

export const candidateSchema = `
CREATE TABLE agent_candidates(id TEXT PRIMARY KEY, command_id TEXT NOT NULL UNIQUE REFERENCES receipts(command_id) DEFERRABLE INITIALLY DEFERRED, snapshot_id TEXT NOT NULL REFERENCES context_snapshots(id), object_id TEXT NOT NULL REFERENCES objects(id), branch_id TEXT NOT NULL REFERENCES branches(id), revision_id TEXT UNIQUE REFERENCES revisions(id), payload TEXT NOT NULL, payload_hash TEXT NOT NULL) STRICT;
CREATE TRIGGER immutable_candidate_update BEFORE UPDATE ON agent_candidates BEGIN SELECT RAISE(ABORT,'immutable candidate'); END;
CREATE TRIGGER immutable_candidate_delete BEFORE DELETE ON agent_candidates BEGIN SELECT RAISE(ABORT,'immutable candidate'); END;
PRAGMA user_version=8;`;
export const candidateQueries = ['agentCandidate','candidateForRevision'];
export const agentToolNames = Object.freeze(['readContext','submitCandidate','candidateResult']);
const bindingFields = ['projectId','branchId','documentId','snapshotId','inputHash','expectedHead','toolId','allowedTools'];
const digest = v => { if(typeof v!=='string'||!/^[a-f0-9]{64}$/.test(v))fail('INVALID_AGENT_BINDING'); };
const exact = (v,fields,error='INVALID_TOOL_ARGUMENTS') => keys(v,fields,fields,error);
const at = (locator, fn) => {
  try {return fn();} catch(e) {if(e.code && e.details && !e.details.locator)e.details={...e.details,locator};throw e;}
};
export function validateAgentBinding(b) {
  exact(b,bindingFields,'INVALID_AGENT_BINDING');
  for(const k of ['projectId','branchId','documentId','snapshotId'])at(k,()=>id(b[k],'INVALID_AGENT_BINDING'));
  if(b.expectedHead!==null)id(b.expectedHead,'INVALID_AGENT_BINDING');
  digest(b.inputHash);name(b.toolId,'INVALID_AGENT_BINDING');
  if(!Array.isArray(b.allowedTools)||!b.allowedTools.length||new Set(b.allowedTools).size!==b.allowedTools.length||b.allowedTools.some(n=>!agentToolNames.includes(n)))fail('INVALID_AGENT_BINDING');
}
export function validateAgentCall(raw,b) {
  let c=raw;
  if(typeof raw==='string') {
    if(Buffer.byteLength(raw)>1024*1024)fail('TOOL_REQUEST_TOO_LARGE',{locator:'request'});
    try {c=JSON.parse(raw);}catch{fail('INVALID_TOOL_JSON',{locator:'request'});}
  }
  at('request',()=>exact(c,['tool','arguments']));
  if(!agentToolNames.includes(c.tool)||!b.allowedTools.includes(c.tool))fail('TOOL_NOT_ALLOWED',{locator:'tool'});
  const a=c.arguments;
  at('arguments',()=>exact(a,{readContext:[],submitCandidate:['requestId','output','sources'],candidateResult:['candidateId']}[c.tool]));
  if(c.tool==='candidateResult')at('arguments.candidateId',()=>id(a.candidateId,'INVALID_TOOL_ARGUMENTS'));
  if(c.tool==='submitCandidate') {
    at('arguments.requestId',()=>id(a.requestId,'INVALID_TOOL_ARGUMENTS'));
    at('arguments.output',()=>{
      exact(a.output,['schema','text'],'INVALID_CANDIDATE_OUTPUT');
      if(a.output.schema!=='text/v1'||typeof a.output.text!=='string'||!a.output.text.trim()||Buffer.byteLength(a.output.text)>512*1024)fail('INVALID_CANDIDATE_OUTPUT');
    });
    at('arguments.sources',()=>{
      if(!Array.isArray(a.sources)||a.sources.length>200)fail('INVALID_CANDIDATE_SOURCES');
      for(const [i,r] of a.sources.entries())at(`arguments.sources[${i}]`,()=>{
        exact(r,['projectId','documentId','revisionId'],'INVALID_CANDIDATE_SOURCES');
        Object.values(r).forEach(x=>id(x,'INVALID_CANDIDATE_SOURCES'));
      });
    });
  }
  return structuredClone(c);
}
// All included original and summary references are retained; omitted data is not
// promoted into a dependency. Multiple representations of one revision coalesce.
export function contextSources(s) {
  const refs=[];
  for(const m of s.materials.filter(m=>m.status==='included'))for(const src of [m.source,m.summarySource].filter(Boolean)) {
    const r={projectId:src.projectId,documentId:src.documentId,revisionId:src.revisionId};
    if(!refs.some(x=>canonical(x)===canonical(r)))refs.push(r);
  }
  return refs;
}
function validateScope(s,b) {
  if(s.preparationStatus!=='prepared')fail('CONTEXT_NOT_PREPARED',{locator:'snapshotId'});
  if(s.project.id!==b.projectId||s.branch.id!==b.branchId||s.inputHash!==b.inputHash||s.snapshotId!==b.snapshotId)fail('CONTEXT_BINDING_MISMATCH',{locator:'binding'});
  if(b.expectedHead!==null&&!contextSources(s).some(r=>r.documentId===b.documentId&&r.revisionId===b.expectedHead))fail('CONTEXT_BASELINE_MISSING',{locator:'expectedHead'});
}
function validateBasis(basis,b,s) {
  if(basis?.schema==='persistent-control/v1')return validatePersistentBasis(basis,b,s);
  at('controlBasis',()=>{
    exact(basis,['schema','synthetic','fixtureId','revision','scope','historicalDelegationHash'],'INVALID_CONTROL_BASIS');
    if(basis.schema!=='synthetic-control/v1'||basis.synthetic!==true)fail('SYNTHETIC_CONTROL_REQUIRED');
    name(basis.fixtureId,'INVALID_CONTROL_BASIS');name(basis.revision,'INVALID_CONTROL_BASIS');
    if(canonical(basis.scope)!==canonical(b)||basis.historicalDelegationHash!==hash(canonical(s.request.delegation)))fail('CONTROL_SCOPE_MISMATCH');
  });
}
export function authorizeAgent(db,agent,tool) {
  const b=agent.binding;
  if(!b.allowedTools.includes(tool))fail('TOOL_NOT_ALLOWED',{locator:'tool'});
  const snapshot=queryContext(db,{type:'contextSnapshot',projectId:b.projectId,snapshotId:b.snapshotId});
  validateScope(snapshot,b);
  const doc=db.prepare("SELECT id FROM objects WHERE id=? AND project_id=? AND kind='Document'").get(b.documentId,b.projectId);
  if(!doc)fail('CANDIDATE_DOCUMENT_REQUIRED',{locator:'documentId'});
  if(agent.policy) {
    const {basis}=authorizePersistentAgent(db,agent.policy,b,snapshot,tool);
    return {snapshot,basis};
  }
  if(snapshot.request.delegation.schema==='project-control/v1')fail('PERSISTENT_CONTROL_HOST_REQUIRED');
  // Synchronous trusted host seam, executed inside the same read/write transaction,
  // including retries. Neither the model output nor the snapshot is an authority.
  const basis=at('controlBasis',()=>agent.control({tool,binding:structuredClone(b),historicalDelegation:structuredClone(snapshot.request.delegation)}));
  validateBasis(basis,b,snapshot);
  return {snapshot,basis:structuredClone(basis)};
}
export function validateCandidateCommand(c) {
  exact(c,['projectId','commandId','type','expectedVersion','payload'],'INVALID_COMMAND');
  id(c.projectId);id(c.commandId);
  if(c.expectedVersion!==null)fail('INVALID_COMMAND');
  exact(c.payload,['output','sources']);
  // Reuse the public protocol validation; no alternate permissive receiver.
  validateAgentCall({tool:'submitCandidate',arguments:{requestId:c.commandId,...c.payload}},{allowedTools:['submitCandidate']});
  return hash(canonical(c));
}
function inputsFor(s,b) {
  const byObject=new Map();
  for(const r of contextSources(s)) {
    if(r.documentId===b.documentId)continue; // Self sources are represented by the exact parent plus snapshot.
    const previous=byObject.get(r.documentId);
    if(previous&&previous.revisionId!==r.revisionId)fail('AMBIGUOUS_CONTEXT_INPUT',{locator:'sources',documentId:r.documentId});
    byObject.set(r.documentId,{objectId:r.documentId,revisionId:r.revisionId,role:'context-source'});
  }
  return [...byObject.values()];
}
const sameSources=(a,b)=>canonical(a.map(canonical).sort())===canonical(b.map(canonical).sort());
export function candidateReceipt(p) {
  return {candidateId:p.candidateId,projectId:p.projectId,objectId:p.binding.documentId,snapshotId:p.binding.snapshotId,
    status:p.status,revisionId:p.revisionId,diagnostics:p.diagnostics,executionPermission:'none'};
}
export function executeCandidate(db,c,agent,authorization) {
  const b=agent.binding,s=authorization.snapshot,sources=contextSources(s);
  if(c.payload.sources.some(r=>r.projectId!==b.projectId))fail('CROSS_PROJECT_REFERENCE',{locator:'arguments.sources'});
  if(!sameSources(c.payload.sources,sources))fail('CANDIDATE_SOURCE_MISMATCH',{locator:'arguments.sources'});
  const inputs=inputsFor(s,b),current=state(db,b.branchId,b.documentId);
  // Validate pinned inputs even on the conflict path; malformed output must not
  // turn into a durable conflict record that appears legitimate.
  for(const r of sources)revision(db,r.revisionId,r.documentId);
  const realized=creationCandidateOutput(db,s,c.payload.output),output=realized?.output??c.payload.output;if(realized&&agent.policy){const allowance=JSON.parse(db.prepare('SELECT payload FROM production_authorizations WHERE id=?').get(agent.policy.authorizationId).payload);if(Buffer.byteLength(output.text)>allowance.limits.maxOutputBytes)fail('AUTHORIZATION_OUTPUT_LIMIT');}
  validateTypedRevision(db,{branchId:b.branchId,objectId:b.documentId,content:output,inputs},{kind:'tool',toolId:b.toolId});
  const conflict=current.head!==b.expectedHead;
  let created=null;
  if(!conflict) {
    const rc={...c,type:'createRevision',payload:{branchId:b.branchId,objectId:b.documentId,
      expectedHead:b.expectedHead,parentRevisionIds:b.expectedHead?[b.expectedHead]:[],content:output,inputs}};
    validateRevisionCommand(rc);
    created=executeRevision(db,rc,{kind:'tool',toolId:b.toolId});
  }
  const p={schema:realized?'agent-candidate/v2':'agent-candidate/v1',...(realized?{revisionOutput:output,revisionOutputHash:hash(canonical(output)),creationResult:realized.result}:{}),candidateId:newId(),requestId:c.commandId,projectId:c.projectId,
    binding:structuredClone(b),basis:authorization.basis,sources,output:c.payload.output,outputHash:hash(canonical(c.payload.output)),
    status:conflict?'conflict':'accepted',revisionId:created?.revisionId??null,
    diagnostics:conflict?[{code:'HEAD_CONFLICT',locator:'expectedHead',expectedHead:b.expectedHead,currentHead:current.head}]:[],
    executionPermission:'none'};
  const payload=canonical(p);
  db.prepare('INSERT INTO agent_candidates VALUES (?,?,?,?,?,?,?,?)').run(p.candidateId,c.commandId,b.snapshotId,b.documentId,b.branchId,p.revisionId,payload,hash(payload));
  return candidateReceipt(p);
}
export function validateCandidateQuery(q) {
  const key=q.type==='agentCandidate'?'candidateId':'revisionId';
  exact(q,['type','projectId',key],'INVALID_QUERY');id(q.projectId,'INVALID_QUERY');id(q[key],'INVALID_QUERY');
}
function decodeCandidate(row,projectId) {
  if(hash(row.payload)!==row.payload_hash)fail('CORRUPT_CANDIDATE');
  try {
    const p=JSON.parse(row.payload),b=p.binding;
    exact(p,['schema','candidateId','requestId','projectId','binding','basis','sources','output','outputHash','status','revisionId','diagnostics','executionPermission',...(p.schema==='agent-candidate/v2'?['revisionOutput','revisionOutputHash','creationResult']:[])],'CORRUPT_CANDIDATE');
    validateAgentBinding(b);
    if(!['agent-candidate/v1','agent-candidate/v2'].includes(p.schema)||p.projectId!==projectId||b.projectId!==projectId||p.candidateId!==row.id||p.requestId!==row.command_id||b.snapshotId!==row.snapshot_id||b.documentId!==row.object_id||b.branchId!==row.branch_id||p.revisionId!==row.revision_id||p.executionPermission!=='none'||hash(canonical(p.output))!==p.outputHash)fail('CORRUPT_CANDIDATE');
    validateAgentCall({tool:'submitCandidate',arguments:{requestId:p.requestId,output:p.output,sources:p.sources}},b);if(p.schema==='agent-candidate/v2'){validateAgentCall({tool:'submitCandidate',arguments:{requestId:p.requestId,output:p.revisionOutput,sources:p.sources}},b);if(hash(canonical(p.revisionOutput))!==p.revisionOutputHash)fail('CORRUPT_CANDIDATE');}
    if(p.status==='accepted') {id(p.revisionId,'CORRUPT_CANDIDATE');if(canonical(p.diagnostics)!=='[]')fail('CORRUPT_CANDIDATE');}
    else if(p.status==='conflict') {
      if(p.revisionId!==null||p.diagnostics.length!==1)fail('CORRUPT_CANDIDATE');
      const d=p.diagnostics[0];exact(d,['code','locator','expectedHead','currentHead'],'CORRUPT_CANDIDATE');
      if(d.code!=='HEAD_CONFLICT'||d.locator!=='expectedHead'||d.expectedHead!==b.expectedHead||d.currentHead===b.expectedHead)fail('CORRUPT_CANDIDATE');
      if(d.currentHead!==null)id(d.currentHead,'CORRUPT_CANDIDATE');
    }else fail('CORRUPT_CANDIDATE');
    return p;
  }catch(e){if(e.code)throw e;fail('CORRUPT_CANDIDATE');}
}
export function queryCandidate(db,q,binding) {
  const row=q.type==='agentCandidate'?db.prepare('SELECT * FROM agent_candidates WHERE id=?').get(q.candidateId):db.prepare('SELECT * FROM agent_candidates WHERE revision_id=?').get(q.revisionId);
  if(!row)fail('CANDIDATE_NOT_FOUND',{locator:'candidateId'});
  const p=decodeCandidate(row,q.projectId);
  if(binding&&canonical(p.binding)!==canonical(binding))fail('CANDIDATE_SCOPE_MISMATCH',{locator:'candidateId'});
  return p;
}
// Validate durable historical facts during backup; never call today's controller
// or infer a renewed permission from a restored record.
export function validateCandidateFacts(rows,projectId) {
  for(const row of rows.agent_candidates??[]) {
    const p=decodeCandidate(row,projectId),b=p.binding;
    const sr=rows.context_snapshots?.find(s=>s.id===b.snapshotId);
    if(!sr)fail('CANDIDATE_RELATION_MISMATCH');
    const s=decodeContext(sr,projectId);validateScope(s,b);validateBasis(p.basis,b,s);if(p.schema==='agent-candidate/v2')validateCreationCandidateOutput(rows,s,p);
    if(!rows.objects.some(o=>o.id===b.documentId&&o.kind==='Document')||!sameSources(p.sources,contextSources(s)))fail('CANDIDATE_RELATION_MISMATCH');
    const rr=rid=>rows.revisions.find(r=>r.id===rid&&r.object_id===b.documentId);
    if(b.expectedHead&&!rr(b.expectedHead))fail('CANDIDATE_RELATION_MISMATCH');
    if(p.status==='accepted') {
      const r=rr(p.revisionId),inputs=inputsFor(s,b).map(i=>({...i,contentHash:rows.revisions.find(r=>r.id===i.revisionId)?.content_hash}));
      if(!r||r.branch_id!==b.branchId||r.content_hash!==(p.revisionOutputHash??p.outputHash)||canonical(JSON.parse(r.parents))!==canonical(b.expectedHead?[b.expectedHead]:[])||canonical(JSON.parse(r.author))!==canonical({kind:'tool',toolId:b.toolId})||canonical(JSON.parse(r.inputs))!==canonical(inputs))fail('CANDIDATE_RELATION_MISMATCH');
    } else if(p.diagnostics[0].currentHead&&!rr(p.diagnostics[0].currentHead))fail('CANDIDATE_RELATION_MISMATCH');
    const receipt=rows.receipts.find(r=>r.command_id===p.requestId);
    if(!receipt||canonical(JSON.parse(receipt.result))!==canonical(candidateReceipt(p)))fail('CANDIDATE_RELATION_MISMATCH');
  }
}
