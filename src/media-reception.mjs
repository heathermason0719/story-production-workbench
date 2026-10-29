import {requireMediaInputs} from './media-input.mjs';
import { fail,canonical,hash } from './contracts.mjs';
import { readBytes,writeBytes,readContent } from './content-store.mjs';
// Trusted callers provide fixed table names and modality-specific codecs.
// These helpers never choose a type from provider JSON or create an identity.
export function validateGeneratedBinding(db,b,policy,s,{row,responsibility,currentInputs}){
 const r=JSON.parse(row.request),config=r.config;
 if(!policy||policy.responsibility!==responsibility||canonical(policy.executor)!==canonical({id:config.provider,version:config.adapterVersion,model:config.model}))fail('MEDIA_EXECUTOR_MISMATCH');
 if(b.branchId!==r.branchId||b.projectId!==r.projectId||b.toolId!==responsibility+'-production'||s.request.tools.text!==row.request)fail('MEDIA_INPUT_MISMATCH');
 const wanted=[{objectId:b.documentId,revisionId:b.expectedHead},...r.inputs];
 if(s.materials.length!==wanted.length||s.materials.some(m=>m.status!=='included'||m.representation.type!=='full'||!wanted.some(i=>i.objectId===m.reference.documentId&&i.revisionId===m.reference.revisionId)||m.baseline!==(m.reference.documentId===b.documentId?'exploration':r.inputMode?'fixed':'adopted')))fail('MEDIA_INPUT_MISMATCH');
 if(r.inputMode)requireMediaInputs(db,r,{objectId:b.documentId});else currentInputs(db,r);
}
export function receiveGeneratedMedia(db,c,host,{target,receiptTable,reconcileCommand,manifestValue,inspect,validateRequested}){
 const m=manifestValue(c.payload.output),r=JSON.parse(target.request),config=r.config;
 if(m.requestId!==c.payload.attemptId||m.requestHash!==target.request_hash||m.provider!==config.provider||m.model!==config.model||m.adapterVersion!==config.adapterVersion||c.payload.provenance.sessionId!==m.remoteId||c.payload.provenance.cliVersion!==config.adapterVersion||c.payload.provenance.adapterVersion!==config.adapterVersion)fail('MEDIA_PROVENANCE_MISMATCH');
 const remote=db.prepare(`SELECT manifest FROM ${receiptTable} WHERE attempt_id!=?`).all(m.requestId).map(x=>JSON.parse(x.manifest));if(remote.some(x=>x.provider===m.provider&&x.remoteId===m.remoteId))fail('MEDIA_REMOTE_ID_CONFLICT');
 const reconciled=db.prepare('SELECT payload FROM execution_dispatch_events WHERE attempt_id=? AND kind=? ORDER BY sequence DESC LIMIT 1').get(m.requestId,reconcileCommand);if(reconciled&&JSON.parse(reconciled.payload).remoteId!==m.remoteId)fail('MEDIA_PROVENANCE_MISMATCH');
 const old=db.prepare(`SELECT * FROM ${receiptTable} WHERE attempt_id=?`).get(m.requestId);
 if(old&&old.manifest!==canonical(m))fail('EXECUTION_ARTIFACT_CONFLICT');
 const bytes=host.mediaBytes===undefined?readBytes(db,m.contentHash):Buffer.from(host.mediaBytes),actual=inspect(bytes,config);
 if(hash(bytes)!==m.contentHash||Object.entries(actual).some(([k,v])=>canonical(m[k])!==canonical(v)))fail('MEDIA_CONTENT_MISMATCH');
 validateRequested(m,r,actual);
 if(!old){if(c.type!=='observeControlledResult'||host.mediaBytes===undefined)fail('MEDIA_RECEIPT_REQUIRED');writeBytes(db,bytes);db.prepare(`INSERT INTO ${receiptTable} VALUES (?,?,?,?,?)`).run(m.requestId,c.commandId,target.object_id,m.contentHash,canonical(m));}
}
export function validateGeneratedRevision(db,p,actor,{target,receiptTable,toolId,manifestValue,inspect}){
 const m=manifestValue(p.content),receipt=db.prepare(`SELECT * FROM ${receiptTable} WHERE attempt_id=? AND object_id=?`).get(m.requestId,p.objectId);
 if(actor?.kind!=='tool'||actor.toolId!==toolId||!receipt||receipt.manifest!==canonical(m)||!db.prepare('SELECT 1 FROM execution_deliveries WHERE attempt_id=? AND late=0').get(m.requestId))fail('MEDIA_RECEIPT_REQUIRED');
 if(JSON.parse(target.request).inputs.some(i=>!p.inputs.some(x=>x.objectId===i.objectId&&x.revisionId===i.revisionId)))fail('MEDIA_INPUT_MISMATCH');
 inspect(readBytes(db,m.contentHash),JSON.parse(target.request).config);
}
export function validateGeneratedReview(db,p,{manifestValue,inspect}){
 const candidate=db.prepare('SELECT 1 FROM agent_candidates WHERE object_id=? AND revision_id=?').get(p.objectId,p.revisionId);if(!candidate)fail('MEDIA_CANDIDATE_REQUIRED');
 const r=readContent(db,db.prepare('SELECT content_hash FROM revisions WHERE id=?').get(p.revisionId).content_hash),m=manifestValue(r);inspect(readBytes(db,m.contentHash));
}
