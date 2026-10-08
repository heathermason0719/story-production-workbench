import { audioBasis,requireCurrentAudioBasis,audioBasisStatus,audioPlacement,verifyAudioBasis,validateAudioTiming } from './audio-basis.mjs';
import { validateGeneratedBinding,receiveGeneratedMedia,validateGeneratedRevision,validateGeneratedReview } from './media-reception.mjs';
import { inputStatus } from './revisions.mjs';
import { fail,keys,id,name,newId,canonical,hash } from './contracts.mjs';
import { readContent,readBytes,writeBytes } from './content-store.mjs';
import { inspectAudio } from './audio-codec.mjs';
import { queryAV } from './audiovisual.mjs';

export const audioSchema=`
CREATE TABLE audio_batches(id TEXT PRIMARY KEY REFERENCES receipts(command_id) DEFERRABLE INITIALLY DEFERRED,branch_id TEXT NOT NULL REFERENCES branches(id),payload TEXT NOT NULL) STRICT;
CREATE TABLE audio_targets(object_id TEXT PRIMARY KEY REFERENCES objects(id),batch_id TEXT NOT NULL REFERENCES audio_batches(id),initial_revision_id TEXT NOT NULL REFERENCES revisions(id),request TEXT NOT NULL,request_hash TEXT NOT NULL) STRICT;
CREATE TABLE audio_receipts(attempt_id TEXT PRIMARY KEY REFERENCES execution_dispatches(attempt_id),command_id TEXT NOT NULL REFERENCES receipts(command_id) DEFERRABLE INITIALLY DEFERRED,object_id TEXT NOT NULL REFERENCES audio_targets(object_id),content_hash TEXT NOT NULL,manifest TEXT NOT NULL) STRICT;
${['audio_batches','audio_targets','audio_receipts'].flatMap(t=>['UPDATE','DELETE'].map(op=>`CREATE TRIGGER immutable_${t}_${op.toLowerCase()} BEFORE ${op} ON ${t} BEGIN SELECT RAISE(ABORT,'immutable media fact'); END;`)).join('\n')}
PRAGMA user_version=16;`;
export const audioCommands=['createAudioBatch'];
export const audioQueries=['audioBatches','audioBatch','audioTarget','audioBytes','audioImpact'];
const exact=(x,f)=>keys(x,f,f,'INVALID_MEDIA_REQUEST');
const digest=x=>{if(typeof x!=='string'||!/^[a-f0-9]{64}$/.test(x))fail('INVALID_MEDIA_REQUEST');};
export function validateAudioConfig(c){
 exact(c,['provider','adapterVersion','model','parameters','maxBytes','maxDurationMs']);
 for(const k of ['provider','adapterVersion','model']){name(c[k]);if(!/^[a-zA-Z0-9._-]{1,80}$/.test(c[k]))fail('INVALID_AUDIO_REQUEST');}
 exact(c.parameters,['voice','rate','variation','sampleRate','channels','outputFormat']);const p=c.parameters;name(p.voice);
 if(p.voice.length>80||!Number.isSafeInteger(p.rate)||p.rate<90||p.rate>290||!Number.isSafeInteger(p.variation)||p.variation<0||p.variation>10||p.sampleRate!==22050||p.channels!==1||p.outputFormat!=='wav'||!Number.isSafeInteger(c.maxBytes)||c.maxBytes<128||c.maxBytes>16*1024*1024||!Number.isSafeInteger(c.maxDurationMs)||c.maxDurationMs<100||c.maxDurationMs>60000)fail('INVALID_AUDIO_REQUEST');
}
export function validateAudioCommand(c){
 exact(c,['projectId','commandId','type','expectedVersion','payload']);id(c.projectId);id(c.commandId);if(c.type!=='createAudioBatch'||c.expectedVersion!==null)fail('INVALID_AUDIO_REQUEST');const p=c.payload;exact(p,['branchId','planId','revisionId','targets','config']);['branchId','planId','revisionId'].forEach(k=>id(p[k]));
 if(!Array.isArray(p.targets)||!p.targets.length||p.targets.length>20||new Set(p.targets.map(t=>t.requirementId)).size!==p.targets.length)fail('INVALID_AUDIO_REQUEST');
 for(const t of p.targets){exact(t,['requirementId','timing']);id(t.requirementId);validateAudioTiming(t.timing);}validateAudioConfig(p.config);return hash(canonical(c));
}
export function validateAudioQuery(q){const f={audioBatches:['branchId'],audioBatch:['batchId'],audioTarget:['objectId'],audioBytes:['attemptId'],audioImpact:['revisionId']}[q.type];exact(q,['projectId','type',...f]);id(q.projectId);f.forEach(k=>id(q[k]));}
function registered(db,objectId){return db.prepare("SELECT 1 FROM sqlite_master WHERE name='audio_targets'").get()?db.prepare('SELECT * FROM audio_targets WHERE object_id=?').get(objectId):null;}
export function executeAudio(db,c,author,save){
 const p=c.payload,plan=queryAV(db,{projectId:c.projectId,type:'avPlan',objectId:p.planId,branchId:p.branchId}),version=plan.versions.find(r=>r.revisionId===p.revisionId);
 if(!version||plan.state.selection!==p.revisionId)fail('MEDIA_ADOPTED_PLAN_REQUIRED');
 const requests=p.targets.map(t=>({schema:'audio-request/v1',...audioBasis({projectId:c.projectId,branchId:p.branchId,planId:p.planId,planRevisionId:p.revisionId},plan,version,t.requirementId,t.timing,'speech'),config:p.config}));
 requests.forEach(r=>requireCurrentAudioBasis(db,r));
 db.prepare('INSERT INTO audio_batches VALUES (?,?,?)').run(c.commandId,p.branchId,canonical(p));const targets=[];
 for(const request of requests){const objectId=newId(),requestHash=hash(canonical(request));
  db.prepare("INSERT INTO objects VALUES (?,?,'Document',?,NULL,?,1)").run(objectId,c.projectId,'人声：'+request.requirement.description.slice(0,60),plan.episodeId);
  const r=save(db,{...c,type:'createRevision',payload:{objectId,branchId:p.branchId,expectedHead:null,parentRevisionIds:[],content:{schema:'text/v1',text:canonical(request)},inputs:request.inputs}},author);
  db.prepare('INSERT INTO audio_targets VALUES (?,?,?,?,?)').run(objectId,c.commandId,r.revisionId,canonical(request),requestHash);targets.push({objectId,revisionId:r.revisionId,requirementId:request.requirement.requirementId,requestHash});
 }return {batchId:c.commandId,targets,expectedCalls:targets.length,executionPermission:'none'};
}
export function validateAudioBinding(db,b,policy,s){const row=registered(db,b.documentId);if(!row){return;}return validateGeneratedBinding(db,b,policy,s,{row,responsibility:'audio',currentInputs:requireCurrentAudioBasis});}
export function audioSubmission(db,b){const r=registered(db,b.documentId);return r?{request:JSON.parse(r.request),requestHash:r.request_hash}:null;}
const audioFields=['mimeType','byteLength','codec','sampleRate','channels','bitsPerSample','sampleFrames','durationMs','timeBase','nonSilentFrames'];
function manifestValue(output){let m;try{m=JSON.parse(output.text);}catch{fail('INVALID_MEDIA_MANIFEST');}exact(m,['schema','requestHash','requestId','remoteId','contentHash',...audioFields,'provider','model','adapterVersion','cueIdentity','voice','spokenTextHash','rendering','placement']);if(m.schema!=='audio-result/v1'||m.mimeType!=='audio/wav')fail('INVALID_MEDIA_MANIFEST');id(m.requestId);if(typeof m.remoteId!=='string'||!/^[a-zA-Z0-9._-]{1,160}$/.test(m.remoteId))fail('INVALID_MEDIA_MANIFEST');digest(m.contentHash);digest(m.requestHash);digest(m.spokenTextHash);return m;}
export const audioCueIdentity=r=>({planId:r.planId,planRevisionId:r.planRevisionId,cueId:r.cue.cueId,requirementId:r.requirement.requirementId});
function requested(m,r,actual){const p=r.config.parameters;exact(m.rendering,['voice','rate']);
 if(m.sampleRate!==p.sampleRate||m.channels!==p.channels||!actual.nonSilentFrames||canonical(m.cueIdentity)!==canonical(audioCueIdentity(r))||canonical(m.voice)!==canonical(r.cue.voice)||m.spokenTextHash!==hash(r.cue.source.text)||m.rendering.voice!==p.voice||!Number.isSafeInteger(m.rendering.rate)||Math.abs(m.rendering.rate-p.rate)>p.variation||canonical(m.placement)!==canonical(audioPlacement(r,actual)))fail('MEDIA_CONTENT_MISMATCH');
}
const inspect=(bytes,config)=>inspectAudio(bytes,config?{maxBytes:config.maxBytes,maxDurationMs:config.maxDurationMs}:undefined);
export function receiveAudio(db,c,host,request){const target=registered(db,request.binding.documentId);if(!target){if(host.mediaBytes!==undefined)fail('MEDIA_TARGET_REQUIRED');return;}return receiveGeneratedMedia(db,c,host,{target,receiptTable:'audio_receipts',reconcileCommand:'reconcileAudioSubmission',manifestValue,inspect,validateRequested:requested});}
export function validateAudioRevision(db,p,actor){const target=registered(db,p.objectId);if(!target)return;return validateGeneratedRevision(db,p,actor,{target,receiptTable:'audio_receipts',toolId:'audio-production',manifestValue,inspect});}
export function validateAudioReview(db,p){if(!registered(db,p.objectId))return;return validateGeneratedReview(db,p,{manifestValue,inspect});}
export function queryAudio(db,q){
 if(q.type==='audioImpact'){
  if(!db.prepare('SELECT 1 FROM revisions WHERE id=?').get(q.revisionId))fail('REVISION_NOT_FOUND');
  const rows=[...db.prepare('SELECT object_id,request AS basis FROM audio_targets').all(),...db.prepare('SELECT object_id,basis FROM local_audio_targets').all()];
  return rows.flatMap(t=>{const r=JSON.parse(t.basis),references=r.directDependencies.filter(i=>i.revisionId===q.revisionId);if(r.planRevisionId!==q.revisionId&&!references.length)return [];return [{objectId:t.object_id,planId:r.planId,planRevisionId:r.planRevisionId,cueId:r.cue.cueId,requirementId:r.requirement.requirementId,shotIds:r.cue.shotIds,references,planBaselineChanged:r.planRevisionId===q.revisionId}];});
 }

  if(q.type==='audioBytes'){const r=db.prepare('SELECT * FROM audio_receipts WHERE attempt_id=?').get(q.attemptId);if(!r)fail('MEDIA_NOT_FOUND');const bytes=readBytes(db,r.content_hash);inspectAudio(bytes);return {manifest:JSON.parse(r.manifest),base64:bytes.toString('base64')};}
  if(q.type==='audioTarget'){
    const t=registered(db,q.objectId);if(!t)fail('MEDIA_NOT_FOUND');const r=JSON.parse(t.request),state=db.prepare('SELECT head,selection,preview,selection_version AS selectionVersion FROM branch_objects WHERE object_id=? AND branch_id=?').get(q.objectId,r.branchId);
    const candidates=db.prepare('SELECT payload FROM agent_candidates WHERE object_id=? ORDER BY id').all(q.objectId).map(c=>JSON.parse(c.payload));
    return {objectId:q.objectId,batchId:t.batch_id,initialRevisionId:t.initial_revision_id,request:r,requestHash:t.request_hash,state,...audioBasisStatus(db,r),candidates,reviews:db.prepare('SELECT d.id,d.revision_id AS revisionId,d.action,d.reason,d.actor_id AS actorId FROM decisions d JOIN approval_grants g ON g.id=d.grant_id JOIN events e ON e.command_id=g.used_command WHERE d.object_id=? AND d.branch_id=? ORDER BY e.sequence').all(q.objectId,r.branchId),receipts:db.prepare('SELECT manifest FROM audio_receipts WHERE object_id=? ORDER BY attempt_id').all(q.objectId).map(x=>JSON.parse(x.manifest))};
  }
  const batch=row=>{if(!row)fail('MEDIA_NOT_FOUND');const p=JSON.parse(row.payload),targets=db.prepare('SELECT object_id FROM audio_targets WHERE batch_id=? ORDER BY object_id').all(row.id).map(t=>queryAudio(db,{...q,type:'audioTarget',objectId:t.object_id}));return {batchId:row.id,...p,targets,expectedCalls:targets.length,authorizationStatus:targets.map(t=>({objectId:t.objectId,authorizationIds:db.prepare('SELECT id,payload FROM production_authorizations ORDER BY id').all().filter(a=>JSON.parse(a.payload).scope.documentIds.includes(t.objectId)).map(a=>a.id)})),executionPermission:'none'};};
  return q.type==='audioBatch'?batch(db.prepare('SELECT * FROM audio_batches WHERE id=?').get(q.batchId)):db.prepare('SELECT * FROM audio_batches WHERE branch_id=? ORDER BY id').all(q.branchId).map(batch);
}
export function validateAudioFacts(rows,projectId,bytesForHash){
 const bad=()=>fail('AUDIO_RELATION_MISMATCH'),targets=rows.audio_targets??[],batches=rows.audio_batches??[],receipts=rows.audio_receipts??[];
 for(const e of rows.events.filter(e=>e.type==='createAudioBatch'))if(!batches.some(b=>b.id===e.command_id))bad();
 for(const t of targets)if(!batches.some(b=>b.id===t.batch_id))bad();
 for(const batch of batches){const p=JSON.parse(batch.payload);validateAudioCommand({projectId,commandId:batch.id,type:'createAudioBatch',expectedVersion:null,payload:p});
  const result=JSON.parse(rows.receipts.find(r=>r.command_id===batch.id)?.result??'null'),members=targets.filter(t=>t.batch_id===batch.id);
  if(batch.branch_id!==p.branchId||result?.batchId!==batch.id||members.length!==p.targets.length||result.targets.length!==members.length||!rows.events.some(e=>e.type==='createAudioBatch'&&e.command_id===batch.id))bad();
  for(const t of members){const r=JSON.parse(t.request),rev=rows.revisions.find(x=>x.id===t.initial_revision_id),item=p.targets.find(x=>x.requirementId===r.requirement.requirementId),o=rows.objects.find(o=>o.id===t.object_id);
   if(r.schema!=='audio-request/v1'||hash(t.request)!==t.request_hash||r.projectId!==projectId||r.branchId!==p.branchId||r.planId!==p.planId||r.planRevisionId!==p.revisionId||canonical(r.config)!==canonical(p.config)||!item||canonical(item.timing)!==canonical(r.timing)||rev?.object_id!==t.object_id||o?.kind!=='Document'||o.project_id!==projectId||!result.targets.some(x=>x.objectId===t.object_id&&x.revisionId===rev.id&&x.requestHash===t.request_hash))bad();
   const {reg}=verifyAudioBasis(rows,r,bytesForHash,'speech');if(o.parent_id!==reg.episode_id)bad();
   if(bytesForHash&&JSON.parse(bytesForHash(rev.content_hash)).text!==t.request)bad();
   if(canonical(JSON.parse(rev.inputs).map(({objectId,revisionId,role})=>({objectId,revisionId,role})))!==canonical(r.inputs))bad();
  }
 }
 for(const row of receipts){const m=manifestValue({text:row.manifest}),t=targets.find(t=>t.object_id===row.object_id),d=rows.execution_dispatches.find(d=>d.attempt_id===row.attempt_id),event=rows.execution_dispatch_events.find(e=>e.command_id===row.command_id&&e.attempt_id===row.attempt_id&&e.kind==='observeControlledResult');
  if(!t||!d||!event||row.content_hash!==m.contentHash||m.requestId!==row.attempt_id||m.requestHash!==t.request_hash||JSON.parse(d.request).binding.documentId!==t.object_id||JSON.parse(event.payload).observation.output.text!==row.manifest)bad();
  const r=JSON.parse(t.request),config=r.config,observed=JSON.parse(event.payload).observation;
  if(canonical(JSON.parse(d.request).policy.executor)!==canonical({id:config.provider,version:config.adapterVersion,model:config.model})||observed.provenance.executorId!==m.provider||observed.provenance.model!==m.model||observed.provenance.adapterVersion!==m.adapterVersion||observed.provenance.cliVersion!==m.adapterVersion||observed.provenance.sessionId!==m.remoteId||m.provider!==config.provider||m.model!==config.model||m.adapterVersion!==config.adapterVersion)bad();
  requested(m,r,m);
  if(bytesForHash){const bytes=bytesForHash(m.contentHash),actual=inspect(bytes,config);if(hash(bytes)!==m.contentHash||Object.entries(actual).some(([k,v])=>canonical(m[k])!==canonical(v)))bad();requested(m,r,actual);}
 }
 for(const t of targets){for(const r of rows.revisions.filter(r=>r.object_id===t.object_id&&r.id!==t.initial_revision_id))if(!(rows.agent_candidates??[]).some(c=>c.revision_id===r.id&&c.object_id===t.object_id))bad();
  for(const c of (rows.agent_candidates??[]).filter(c=>c.object_id===t.object_id)){const m=manifestValue(JSON.parse(c.payload).output);if(!receipts.some(r=>r.object_id===t.object_id&&r.attempt_id===m.requestId&&r.manifest===canonical(m))||!rows.execution_attempts.some(a=>a.id===m.requestId&&a.candidate_id===c.id))bad();}
 }
}
