import {validateMediaInputMode,mediaInputFor,requireMediaInputs,mediaReviewInputStatus,retainMediaTargetBasis} from './media-input.mjs';
import {materialSourcePort} from './material-source.mjs';
import { keys,id,name,newId,canonical,hash,fail } from './contracts.mjs';
import { readBytes,writeBytes } from './content-store.mjs';
import { state,inputStatus } from './revisions.mjs';
import { queryAV } from './audiovisual.mjs';
import { audioBasis,requireCurrentAudioBasis,verifyAudioBasis } from './audio-basis.mjs';
import { inspectVideo } from './video-codec.mjs';
import { inspectAudio } from './audio-codec.mjs';

// A reuse is a new purpose mapping. It is never a new supplier Attempt or an
// adoption copied from another project. The archived origin is evidence only.
export const reuseSchema=`
CREATE TABLE reused_media_targets(object_id TEXT PRIMARY KEY REFERENCES objects(id),branch_id TEXT NOT NULL REFERENCES branches(id),plan_id TEXT NOT NULL REFERENCES av_documents(object_id),plan_revision_id TEXT NOT NULL REFERENCES revisions(id),requirement_id TEXT NOT NULL,basis TEXT NOT NULL,UNIQUE(branch_id,plan_id,plan_revision_id,requirement_id)) STRICT;
CREATE TABLE reused_media_receipts(id TEXT PRIMARY KEY REFERENCES receipts(command_id) DEFERRABLE INITIALLY DEFERRED,object_id TEXT NOT NULL REFERENCES reused_media_targets(object_id),revision_id TEXT NOT NULL UNIQUE REFERENCES revisions(id),content_hash TEXT NOT NULL,origin_hash TEXT NOT NULL,retained_hashes TEXT NOT NULL,manifest TEXT NOT NULL) STRICT;
${['reused_media_targets','reused_media_receipts'].flatMap(t=>['UPDATE','DELETE'].map(op=>`CREATE TRIGGER immutable_${t}_${op.toLowerCase()} BEFORE ${op} ON ${t} BEGIN SELECT RAISE(ABORT,'immutable media reuse'); END;`)).join('\n')}
PRAGMA user_version=18;`;
export const reuseQueries=['reusedMediaTargets','reusedMediaTarget','reusedMediaBytes'];
const exact=(v,f)=>keys(v,f,f,'INVALID_MEDIA_REUSE');
const digest=v=>{if(typeof v!=='string'||!/^[a-f0-9]{64}$/.test(v))fail('INVALID_MEDIA_REUSE');};
const capabilities=new WeakMap(),receiving=new WeakMap();
const inspected=new Map();
export function inspectReusedMedia(kind,bytes){const key=kind+':'+hash(bytes);if(inspected.has(key))return structuredClone(inspected.get(key));const actual=(kind==='video'?inspectVideo:inspectAudio)(bytes);if(inspected.size>=16)inspected.delete(inspected.keys().next().value);inspected.set(key,structuredClone(actual));return actual;}
const inspect=inspectReusedMedia;
export function validateOrigin(o,bytesForHash){
 exact(o,['schema','kind','sourceProjectId','sourceRevisionId','sourceManifest','sourceRowsHash','archiveHashes','qualificationHash','backupManifestHash','permission']);
 if(o.schema!=='media-reuse-origin/v1'||!['video','audio'].includes(o.kind))fail('INVALID_REUSE_ORIGIN');
 id(o.sourceProjectId);id(o.sourceRevisionId);name(o.permission);[o.sourceRowsHash,o.qualificationHash,o.backupManifestHash,...o.archiveHashes].forEach(digest);
 const m=o.sourceManifest;if(m.schema!== (o.kind==='video'?'video-result/v1':'audio-result/v1'))fail('INVALID_REUSE_ORIGIN');
 if(!bytesForHash)return;
 let backupManifest=null,qualificationFound=false;for(const h of o.archiveHashes){const raw=bytesForHash(h);let wrapped;try{wrapped=JSON.parse(raw);}catch{}if(wrapped?.schema==='text/v1'&&typeof wrapped.text==='string'){if(hash(wrapped.text)===o.backupManifestHash)backupManifest=JSON.parse(wrapped.text);if(hash(wrapped.text)===o.qualificationHash)qualificationFound=true;}}
 if(!backupManifest||!qualificationFound||backupManifest.projectId!==o.sourceProjectId)fail('REUSE_ORIGIN_PIN_MISMATCH');
 const archivedRows=JSON.parse(JSON.parse(bytesForHash(o.sourceRowsHash)).text);for(const [table,proof] of Object.entries(backupManifest.tables)){const rows=archivedRows[table];if(!rows||rows.length!==proof.count||hash(canonical([...rows].sort((a,b)=>canonical(a).localeCompare(canonical(b),'en'))))!==proof.sha256)fail('REUSE_ORIGIN_TABLE_MISMATCH');}
 if(Object.keys(archivedRows).length!==Object.keys(backupManifest.tables).length)fail('REUSE_ORIGIN_TABLE_MISMATCH');for(const f of [...backupManifest.files,...backupManifest.blobs])if(!o.archiveHashes.includes(f.sha256)||hash(bytesForHash(f.sha256))!==f.sha256||bytesForHash(f.sha256).length!==f.size)fail('REUSE_ORIGIN_CONTENT_MISMATCH');
 const rows=JSON.parse(JSON.parse(bytesForHash(o.sourceRowsHash)).text),r=rows.revisions.find(r=>r.id===o.sourceRevisionId),receipt=rows[o.kind==='video'?'video_receipts':'audio_receipts'].find(r=>r.attempt_id===m.requestId&&r.manifest===canonical(m));
 if(rows.projects[0].id!==o.sourceProjectId||!r||!receipt||receipt.content_hash!==m.contentHash||JSON.parse(bytesForHash(r.content_hash)).text!==canonical(m)||!rows.agent_candidates.some(c=>c.revision_id===r.id)||!rows.selection_history.some(h=>h.revision_id===r.id)||!rows.decisions.some(d=>d.revision_id===r.id&&d.action==='approveRevision')||!rows.decisions.some(d=>d.revision_id===r.id&&d.action==='adoptRevision'))fail('REUSE_ORIGIN_RELATION_MISMATCH');
 const attempt=rows.execution_attempts.find(a=>a.id===m.requestId);if(!attempt||attempt.status!=='succeeded')fail('REUSE_ORIGIN_NOT_SUCCEEDED');
 const actual=inspect(o.kind,bytesForHash(m.contentHash));if(Object.entries(actual).some(([k,v])=>canonical(v)!==canonical(m[k])))fail('MEDIA_CONTENT_MISMATCH');
 if(m.packaging?.originalContentHash){const original=bytesForHash(m.packaging.originalContentHash);if(hash(original)!==m.packaging.originalContentHash)fail('MEDIA_CONTENT_MISMATCH');}
 for(const h of o.archiveHashes)if(hash(bytesForHash(h))!==h)fail('REUSE_ORIGIN_CONTENT_MISMATCH');
}
// Called only by the trusted source loader after verifying a pinned backup.
// This module capability carries bytes; it cannot be reconstructed by JSON.
export function sealReuseSource(origin,blobs){
 const copy=new Map([...blobs].map(([h,b])=>[h,Buffer.from(b)]));validateOrigin(origin,h=>{const b=copy.get(h);if(!b||hash(b)!==h)fail('MISSING_REUSE_ORIGIN');return b;});
 const raw=Buffer.from(canonical({schema:'text/v1',text:canonical(origin)})),originHash=hash(raw);copy.set(originHash,raw);
 let spokenText=null,voiceText=null;if(origin.kind==='audio'){const rows=JSON.parse(JSON.parse(copy.get(origin.sourceRowsHash)).text),r=rows.revisions.find(r=>r.id===origin.sourceRevisionId),basis=JSON.parse(rows.audio_targets.find(t=>t.object_id===r.object_id).request);spokenText=basis.cue.source.text;voiceText=JSON.parse(copy.get(basis.cue.voice.contentHash)).text;}
 const source=Object.freeze({spokenText,voiceText,originHash,kind:origin.kind,contentHash:origin.sourceManifest.contentHash,provider:origin.sourceManifest.provider,model:origin.sourceManifest.model,permission:origin.permission});capabilities.set(source,{origin:structuredClone(origin),blobs:copy});return source;
}
export function checkReuseSource(c,source){const cap=capabilities.get(source);if(!cap||source.originHash!==c.payload.originHash)fail('TRUSTED_REUSE_SOURCE_REQUIRED');return cap;}
export function validateReuseCommand(c){exact(c,['projectId','commandId','type','expectedVersion','payload']);id(c.projectId);id(c.commandId);if(c.type!=='receiveReusedMedia'||c.expectedVersion!==null)fail('INVALID_MEDIA_REUSE');const p=c.payload;exact(p,['branchId','planId','planRevisionId','requirementId','objectId','expectedHead','originHash','usage','timing',...(p.inputMode?['inputMode']:[])]);if(p.inputMode)validateMediaInputMode(p.inputMode);for(const k of ['branchId','planId','planRevisionId','requirementId'])id(p[k]);for(const k of ['objectId','expectedHead'])if(p[k]!==null)id(p[k]);digest(p.originHash);name(p.usage);return hash(canonical(c));}
const target=(db,x)=>db.prepare("SELECT 1 FROM sqlite_master WHERE name='reused_media_targets'").get()?db.prepare('SELECT * FROM reused_media_targets WHERE object_id=?').get(x):null;
export function validateReuseRevision(db,p){if(target(db,p.objectId)&&receiving.get(db)!==p)fail('REUSE_RECEIPT_REQUIRED');}
export function validateReuseReview(db,p){if(!target(db,p.objectId))return;queryReuse(db,{type:'reusedMediaBytes',objectId:p.objectId,revisionId:p.revisionId});}
export function executeReuse(db,c,author,source,save){
 if(author?.kind!=='human')fail('INVALID_MEMBER_SESSION');const cap=checkReuseSource(c,source),p=c.payload,o=cap.origin,plan=queryAV(db,{projectId:c.projectId,type:'avPlan',objectId:p.planId,branchId:p.branchId}),version=plan.versions.find(v=>v.revisionId===p.planRevisionId);
 if(!version||!p.inputMode&&plan.state.selection!==p.planRevisionId)fail('MEDIA_ADOPTED_PLAN_REQUIRED');
 const requirement=version.proposal.requirements.find(r=>r.requirementId===p.requirementId);if(!requirement||requirement.medium!==o.kind)fail('MEDIA_REQUIREMENT_SCOPE');
 let basis;if(o.kind==='audio'){
  basis=audioBasis({projectId:c.projectId,branchId:p.branchId,planId:p.planId,planRevisionId:p.planRevisionId},plan,version,p.requirementId,p.timing,'speech');Object.assign(basis,mediaInputFor(db,p,'audio',basis.requirement,basis.inputs,author.actorId));requireCurrentAudioBasis(db,basis);
  const originalRows=JSON.parse(JSON.parse(cap.blobs.get(o.sourceRowsHash)).text),originalTarget=originalRows.audio_targets.find(t=>t.object_id===originalRows.revisions.find(r=>r.id===o.sourceRevisionId).object_id),original=JSON.parse(originalTarget.request);
  if(basis.cue.source.text!==original.cue.source.text)fail('REUSE_SPEECH_TEXT_MISMATCH');
  if(JSON.parse(readBytes(db,basis.cue.voice.contentHash)).text!==JSON.parse(cap.blobs.get(original.cue.voice.contentHash)).text)fail('REUSE_VOICE_PROFILE_MISMATCH');
 }else{if(requirement.targetType!=='shot'||p.timing!==null)fail('MEDIA_REQUIREMENT_SCOPE');basis={projectId:c.projectId,branchId:p.branchId,planId:p.planId,planRevisionId:p.planRevisionId,requirement,inputs:[{objectId:p.planId,revisionId:p.planRevisionId,role:'reuse-plan'},...version.inputs.map(i=>({objectId:i.objectId,revisionId:i.revisionId,role:'reuse-source'}))]};Object.assign(basis,mediaInputFor(db,p,'video',basis.requirement,basis.inputs,author.actorId));if(!p.inputMode)for(const i of basis.inputs)if(state(db,p.branchId,i.objectId).selection!==i.revisionId||inputStatus(db,p.branchId,i.revisionId).length)fail('STALE_EXECUTION_INPUT');}
 let objectId=p.objectId;if(objectId){basis=retainMediaTargetBasis(target(db,objectId)?.basis,basis);if(p.inputMode)requireMediaInputs(db,{...basis,inputMode:p.inputMode},{objectId,authorId:author.actorId});}else{if(p.expectedHead!==null)fail('HEAD_CONFLICT');if(db.prepare('SELECT 1 FROM reused_media_targets WHERE branch_id=? AND plan_revision_id=? AND requirement_id=?').get(p.branchId,p.planRevisionId,p.requirementId))fail('REUSE_TARGET_EXISTS');objectId=newId();db.prepare("INSERT INTO objects VALUES (?,?,'Document',?,NULL,?,1)").run(objectId,c.projectId,'明确复用：'+requirement.description.slice(0,50),plan.episodeId);db.prepare('INSERT INTO reused_media_targets VALUES (?,?,?,?,?,?)').run(objectId,p.branchId,p.planId,p.planRevisionId,p.requirementId,canonical(basis));}
 for(const bytes of cap.blobs.values())writeBytes(db,bytes);
 const actual=inspect(o.kind,cap.blobs.get(source.contentHash)),manifest={schema:'reused-media/v1',kind:o.kind,receiptId:c.commandId,basisHash:hash(canonical(basis)),originHash:p.originHash,contentHash:source.contentHash,...actual,receiver:author,usage:p.usage,externalCallMade:false,...(p.inputMode?{inputMode:p.inputMode}:{})};
 const payload={objectId,branchId:p.branchId,expectedHead:p.expectedHead,parentRevisionIds:p.expectedHead?[p.expectedHead]:[],content:{schema:'text/v1',text:canonical(manifest)},inputs:basis.inputs};let r;receiving.set(db,payload);try{r=save(db,{...c,type:'createRevision',payload},author);}finally{receiving.delete(db);}
 db.prepare('INSERT INTO reused_media_receipts VALUES (?,?,?,?,?,?,?)').run(c.commandId,objectId,r.revisionId,source.contentHash,p.originHash,canonical([...cap.blobs.keys()].sort()),canonical(manifest));return {receiptId:c.commandId,objectId,revisionId:r.revisionId,manifest};
}
export function validateReuseQuery(q){const f={reusedMediaTargets:['branchId'],reusedMediaTarget:['objectId'],reusedMediaBytes:['objectId','revisionId']}[q.type];keys(q,['projectId','type',...f,...(q.type==='reusedMediaTargets'?['metadataOnly']:[])],['projectId','type',...f],'INVALID_MEDIA_REUSE');if(q.metadataOnly!==undefined&&typeof q.metadataOnly!=='boolean')fail('INVALID_MEDIA_REUSE');id(q.projectId);f.forEach(k=>id(q[k]));}
export function queryReuse(db,q){
 if(q.type==='reusedMediaTargets'&&q.metadataOnly)return db.prepare('SELECT object_id,basis FROM reused_media_targets WHERE branch_id=? ORDER BY object_id').all(q.branchId).map(t=>({objectId:t.object_id,basis:JSON.parse(t.basis),candidates:[]}));
 if(q.type==='reusedMediaTargets')return db.prepare('SELECT object_id FROM reused_media_targets WHERE branch_id=? ORDER BY object_id').all(q.branchId).map(t=>queryReuse(db,{...q,type:'reusedMediaTarget',objectId:t.object_id}));const t=target(db,q.objectId);if(!t)fail('MEDIA_NOT_FOUND');
 const candidates=db.prepare('SELECT r.* FROM reused_media_receipts r JOIN events e ON e.command_id=r.id WHERE r.object_id=? ORDER BY e.sequence').all(q.objectId).map(r=>({revisionId:r.revision_id,manifest:JSON.parse(r.manifest),origin:JSON.parse(JSON.parse(readBytes(db,r.origin_hash)).text)}));
 if(q.type==='reusedMediaBytes'){const r=candidates.find(r=>r.revisionId===q.revisionId);if(!r)fail('MEDIA_NOT_FOUND');validateOrigin(r.origin,h=>readBytes(db,h));return {...r,base64:readBytes(db,r.manifest.contentHash).toString('base64')};}
 return {objectId:q.objectId,basis:JSON.parse(t.basis),state:state(db,t.branch_id,q.objectId),candidates};
}
export function restoredReuseSources(db){return db.prepare('SELECT DISTINCT origin_hash,retained_hashes FROM reused_media_receipts').all().map(r=>sealReuseSource(JSON.parse(JSON.parse(readBytes(db,r.origin_hash)).text),new Map(JSON.parse(r.retained_hashes).map(h=>[h,readBytes(db,h)]))));}
export function validateReuseFacts(rows,projectId,bytesForHash){
 const bad=()=>fail('REUSE_RELATION_MISMATCH'),targets=rows.reused_media_targets??[],receipts=rows.reused_media_receipts??[];
 for(const e of rows.events.filter(e=>e.type==='receiveReusedMedia'))if(!receipts.some(r=>r.id===e.command_id))bad();
 for(const t of targets){const b=JSON.parse(t.basis),obj=rows.objects.find(o=>o.id===t.object_id),plan=rows.revisions.find(r=>r.id===t.plan_revision_id&&r.object_id===t.plan_id);if(obj?.project_id!==projectId||obj.kind!=='Document'||!plan||b.projectId!==projectId||b.branchId!==t.branch_id||b.planId!==t.plan_id||b.planRevisionId!==t.plan_revision_id||b.requirement.requirementId!==t.requirement_id)bad();if(bytesForHash){const proposal=JSON.parse(JSON.parse(bytesForHash(plan.content_hash)).text);if(obj.parent_id!==proposal.episodeId||!proposal.requirements.some(r=>canonical(r)===canonical(b.requirement)))bad();if(b.cue)verifyAudioBasis(rows,b,bytesForHash,'speech');else if(canonical(b.inputs)!==canonical([{objectId:b.planId,revisionId:b.planRevisionId,role:'reuse-plan'},...JSON.parse(plan.inputs).map(i=>({objectId:i.objectId,revisionId:i.revisionId,role:'reuse-source'}))]))bad();}for(const v of rows.revisions.filter(v=>v.object_id===t.object_id))if(!receipts.some(r=>r.revision_id===v.id))bad();}
 for(const r of receipts){const t=targets.find(t=>t.object_id===r.object_id),v=rows.revisions.find(v=>v.id===r.revision_id&&v.object_id===r.object_id),m=JSON.parse(r.manifest),receipt=rows.receipts.find(x=>x.command_id===r.id);if(!t||!v||!receipt||!rows.events.some(e=>e.command_id===r.id&&e.type==='receiveReusedMedia')||m.schema!=='reused-media/v1'||m.receiptId!==r.id||m.externalCallMade!==false||m.basisHash!==hash(t.basis)||m.contentHash!==r.content_hash||m.originHash!==r.origin_hash||canonical(m.receiver)!==canonical(JSON.parse(v.author))||m.receiver.kind!=='human'||v.branch_id!==t.branch_id||canonical(JSON.parse(v.inputs).map(({objectId,revisionId,role})=>({objectId,revisionId,role})))!==canonical(JSON.parse(t.basis).inputs)||canonical(JSON.parse(receipt.result))!==canonical({receiptId:r.id,objectId:r.object_id,revisionId:r.revision_id,manifest:m}))bad();
  if(bytesForHash){if(JSON.parse(bytesForHash(v.content_hash)).text!==r.manifest)bad();const origin=JSON.parse(JSON.parse(bytesForHash(r.origin_hash)).text);validateOrigin(origin,bytesForHash);const basis=JSON.parse(t.basis);if(basis.requirement.medium!==m.kind)bad();if(m.kind==='audio'){const originalRows=JSON.parse(JSON.parse(bytesForHash(origin.sourceRowsHash)).text),originalRevision=originalRows.revisions.find(v=>v.id===origin.sourceRevisionId),originalBasis=JSON.parse(originalRows.audio_targets.find(t=>t.object_id===originalRevision.object_id).request);if(basis.cue.source.text!==originalBasis.cue.source.text||JSON.parse(bytesForHash(basis.cue.voice.contentHash)).text!==JSON.parse(bytesForHash(originalBasis.cue.voice.contentHash)).text)bad();}if(origin.sourceManifest.contentHash!==m.contentHash||origin.kind!==m.kind||Object.entries(inspect(m.kind,bytesForHash(m.contentHash))).some(([k,v])=>canonical(v)!==canonical(m[k])))bad();if(!JSON.parse(r.retained_hashes).includes(r.origin_hash)||[origin.sourceRowsHash,...origin.archiveHashes].some(h=>!JSON.parse(r.retained_hashes).includes(h)))bad();}
 }
}

// This domain owns its registration/receipt interpretation and byte reader.
export function reusedMaterialSource(){return materialSourcePort({taskUse:true,id:'reused-media',source:'reuse',schemas:['reused-media/v1'],tables:['reused_media_targets','reused_media_receipts'],targets:'reused_media_targets',receipts:'reused_media_receipts',receiptMode:'revision',medium:b=>b.requirement.medium,list:(q,branchId)=>q('reusedMediaTargets',{branchId}),read:(q,m)=>q('reusedMediaBytes',{objectId:m.reference.objectId,revisionId:m.reference.revisionId}),inspect:(kind,bytes)=>inspectReusedMedia(kind,bytes),validateMaterial:(m,b)=>{if(m.kind!==b.requirement.medium)fail('EDIT_MEDIA_RECEIPT_REQUIRED');},validateBytes:(m,bytes)=>validateOrigin(JSON.parse(JSON.parse(bytes(m.manifest.originHash)).text),bytes)});}

export function reuseRevisionPort(){return {id:'reuse',revision:validateReuseRevision,review:validateReuseReview,reviewInputs:(db,p)=>target(db,p.objectId)?mediaReviewInputStatus(db,p):null};}
