import {validateMediaInputMode,mediaInputFor,requireMediaInputs,mediaReviewInputStatus,retainMediaTargetBasis} from './media-input.mjs';
import {materialSourcePort} from './material-source.mjs';
import { fail,keys,id,name,newId,canonical,hash } from './contracts.mjs';
import { inspectAudio } from './audio-codec.mjs';
import { audioBasis,requireCurrentAudioBasis,audioBasisStatus,audioPlacement,verifyAudioBasis,validateAudioTiming } from './audio-basis.mjs';
import { readBytes,writeBytes } from './content-store.mjs';
import { inputStatus,state } from './revisions.mjs';
import { queryAV } from './audiovisual.mjs';

export const localAudioSchema=`
CREATE TABLE local_audio_targets(object_id TEXT PRIMARY KEY REFERENCES objects(id),branch_id TEXT NOT NULL REFERENCES branches(id),plan_id TEXT NOT NULL REFERENCES objects(id),plan_revision_id TEXT NOT NULL REFERENCES revisions(id),requirement_id TEXT NOT NULL,basis TEXT NOT NULL,UNIQUE(branch_id,plan_id,plan_revision_id,requirement_id)) STRICT;
CREATE TABLE local_audio_receipts(id TEXT PRIMARY KEY REFERENCES receipts(command_id) DEFERRABLE INITIALLY DEFERRED,object_id TEXT NOT NULL REFERENCES local_audio_targets(object_id),revision_id TEXT NOT NULL UNIQUE REFERENCES revisions(id),content_hash TEXT NOT NULL,manifest TEXT NOT NULL) STRICT;
${['local_audio_targets','local_audio_receipts'].flatMap(t=>['UPDATE','DELETE'].map(op=>`CREATE TRIGGER immutable_${t}_${op.toLowerCase()} BEFORE ${op} ON ${t} BEGIN SELECT RAISE(ABORT,'immutable local audio'); END;`)).join('\n')}
PRAGMA user_version=16;`;
export const localAudioQueries=['localAudioTargets','localAudioTarget','localAudioBytes'];
const exact=(x,f)=>keys(x,f,f,'INVALID_LOCAL_AUDIO');
const digest=h=>{if(typeof h!=='string'||!/^[a-f0-9]{64}$/.test(h))fail('INVALID_LOCAL_AUDIO');};
function source(s){exact(s,['description','creator','origin','permission']);name(s.description);name(s.permission);for(const k of ['creator','origin'])if(s[k]!==null)name(s[k]);}
export function validateLocalAudioCommand(c){
 exact(c,['projectId','commandId','type','expectedVersion','payload']);id(c.projectId);id(c.commandId);if(c.type!=='receiveLocalAudio'||c.expectedVersion!==null)fail('INVALID_LOCAL_AUDIO');
 const p=c.payload;exact(p,['branchId','planId','planRevisionId','requirementId','objectId','expectedHead','contentHash','source','timing',...(p.inputMode?['inputMode']:[])]);if(p.inputMode)validateMediaInputMode(p.inputMode);
 for(const k of ['branchId','planId','planRevisionId','requirementId'])id(p[k]);for(const k of ['objectId','expectedHead'])if(p[k]!==null)id(p[k]);digest(p.contentHash);source(p.source);validateAudioTiming(p.timing);return hash(canonical(c));
}
export function checkLocalAudioBytes(c,bytes){if(!Buffer.isBuffer(bytes))fail('LOCAL_AUDIO_BYTES_REQUIRED');inspectAudio(bytes);if(hash(bytes)!==c.payload.contentHash)fail('MEDIA_CONTENT_MISMATCH');}
function target(db,objectId){return db.prepare("SELECT 1 FROM sqlite_master WHERE name='local_audio_targets'").get()?db.prepare('SELECT * FROM local_audio_targets WHERE object_id=?').get(objectId):null;}
// Only the trusted receiver may create a local image Revision, within this transaction.
const receiving=new WeakMap();
export function validateLocalAudioRevision(db,p){const t=target(db,p.objectId);if(t&&receiving.get(db)!==p)fail('LOCAL_AUDIO_RECEIPT_REQUIRED');}
export function validateLocalAudioReview(db,p){const t=target(db,p.objectId);if(!t)return;const r=db.prepare('SELECT * FROM local_audio_receipts WHERE object_id=? AND revision_id=?').get(p.objectId,p.revisionId);if(!r)fail('LOCAL_AUDIO_RECEIPT_REQUIRED');inspectAudio(readBytes(db,r.content_hash));}
export function executeLocalAudio(db,c,author,bytes,save){
 if(author?.kind!=='human')fail('INVALID_MEMBER_SESSION');checkLocalAudioBytes(c,bytes);
 const p=c.payload,plan=queryAV(db,{projectId:c.projectId,type:'avPlan',objectId:p.planId,branchId:p.branchId}),v=plan.versions.find(v=>v.revisionId===p.planRevisionId);
 if(!v||!p.inputMode&&plan.state.selection!==p.planRevisionId)fail('MEDIA_ADOPTED_PLAN_REQUIRED');
 let basis={schema:'local-audio-basis/v1',...audioBasis({projectId:c.projectId,branchId:p.branchId,planId:p.planId,planRevisionId:p.planRevisionId},plan,v,p.requirementId,p.timing,'nonvoice')};
 Object.assign(basis,mediaInputFor(db,p,'audio',basis.requirement,basis.inputs,author.actorId));requireCurrentAudioBasis(db,basis);const {requirement,inputs}=basis;
 let objectId=p.objectId;
 if(objectId){basis=retainMediaTargetBasis(target(db,objectId)?.basis,basis);if(p.inputMode)requireMediaInputs(db,{...basis,inputMode:p.inputMode},{objectId,authorId:author.actorId});}
 else{if(p.expectedHead!==null)fail('HEAD_CONFLICT');if(db.prepare('SELECT 1 FROM local_audio_targets WHERE branch_id=? AND plan_id=? AND plan_revision_id=? AND requirement_id=?').get(p.branchId,p.planId,p.planRevisionId,p.requirementId))fail('LOCAL_AUDIO_TARGET_EXISTS');objectId=newId();db.prepare("INSERT INTO objects VALUES (?,?,'Document',?,NULL,?,1)").run(objectId,c.projectId,'本地声音：'+requirement.description.slice(0,60),plan.episodeId);db.prepare('INSERT INTO local_audio_targets VALUES (?,?,?,?,?,?)').run(objectId,p.branchId,p.planId,p.planRevisionId,p.requirementId,canonical(basis));}
 const actual=inspectAudio(bytes),manifest={schema:'local-audio/v1',receiptId:c.commandId,basisHash:hash(canonical(basis)),contentHash:p.contentHash,...actual,placement:audioPlacement(basis,actual),receiver:author,source:p.source,...(p.inputMode?{inputMode:p.inputMode}:{})};
 writeBytes(db,bytes);
 const payload={objectId,branchId:p.branchId,expectedHead:p.expectedHead,parentRevisionIds:p.expectedHead?[p.expectedHead]:[],content:{schema:'text/v1',text:canonical(manifest)},inputs};
 let r;receiving.set(db,payload);try{r=save(db,{...c,type:'createRevision',payload},author);}finally{receiving.delete(db);}
 db.prepare('INSERT INTO local_audio_receipts VALUES (?,?,?,?,?)').run(c.commandId,objectId,r.revisionId,p.contentHash,canonical(manifest));
 return {receiptId:c.commandId,objectId,revisionId:r.revisionId,manifest};
}
export function validateLocalAudioQuery(q){const f={localAudioTargets:['branchId'],localAudioTarget:['objectId'],localAudioBytes:['objectId','revisionId']}[q.type];keys(q,['projectId','type',...f,...(q.type==='localAudioTargets'?['metadataOnly']:[])],['projectId','type',...f],'INVALID_LOCAL_AUDIO');if(q.metadataOnly!==undefined&&typeof q.metadataOnly!=='boolean')fail('INVALID_LOCAL_AUDIO');id(q.projectId);f.forEach(k=>id(q[k]));}
export function queryLocalAudio(db,q){
 if(q.type==='localAudioTargets'&&q.metadataOnly)return db.prepare('SELECT object_id,basis FROM local_audio_targets WHERE branch_id=? ORDER BY object_id').all(q.branchId).map(t=>({objectId:t.object_id,basis:JSON.parse(t.basis),candidates:[]}));
 if(q.type==='localAudioTargets')return db.prepare('SELECT object_id FROM local_audio_targets WHERE branch_id=? ORDER BY object_id').all(q.branchId).map(t=>queryLocalAudio(db,{...q,type:'localAudioTarget',objectId:t.object_id}));
 const t=target(db,q.objectId);if(!t)fail('MEDIA_NOT_FOUND');
 if(q.type==='localAudioBytes'){const r=db.prepare('SELECT * FROM local_audio_receipts WHERE object_id=? AND revision_id=?').get(q.objectId,q.revisionId);if(!r)fail('MEDIA_NOT_FOUND');const bytes=readBytes(db,r.content_hash);inspectAudio(bytes);return {manifest:JSON.parse(r.manifest),base64:bytes.toString('base64')};}
 return {objectId:q.objectId,basis:JSON.parse(t.basis),state:state(db,t.branch_id,q.objectId),...audioBasisStatus(db,JSON.parse(t.basis)),candidates:db.prepare('SELECT r.* FROM local_audio_receipts r JOIN events e ON e.command_id=r.id WHERE r.object_id=? ORDER BY e.sequence').all(q.objectId).map(r=>({receiptId:r.id,revisionId:r.revision_id,manifest:JSON.parse(r.manifest)})),reviews:db.prepare('SELECT d.revision_id AS revisionId,d.action,d.reason,d.actor_id AS actorId FROM decisions d JOIN approval_grants g ON g.id=d.grant_id JOIN events e ON e.command_id=g.used_command WHERE d.object_id=? ORDER BY e.sequence').all(q.objectId)};
}
export function validateLocalAudioFacts(rows,projectId,bytesForHash){
 const targets=rows.local_audio_targets??[],receipts=rows.local_audio_receipts??[],bad=()=>fail('LOCAL_AUDIO_RELATION_MISMATCH');
 for(const e of rows.events.filter(e=>e.type==='receiveLocalAudio'))if(!receipts.some(r=>r.id===e.command_id))bad();
 for(const t of targets){
  const b=JSON.parse(t.basis),o=rows.objects.find(o=>o.id===t.object_id);
  if(b.schema!=='local-audio-basis/v1'||b.projectId!==projectId||b.branchId!==t.branch_id||b.planId!==t.plan_id||b.planRevisionId!==t.plan_revision_id||b.requirement.requirementId!==t.requirement_id||b.requirement.medium!=='audio'||b.requirement.targetType!=='cue'||!['music','effect','ambience'].includes(b.cue.kind)||o?.kind!=='Document'||o.project_id!==projectId||!receipts.some(r=>r.object_id===t.object_id))bad();
  const {reg}=verifyAudioBasis(rows,b,bytesForHash,'nonvoice');if(o.parent_id!==reg.episode_id)bad();
  for(const r of rows.revisions.filter(r=>r.object_id===t.object_id))if(!receipts.some(x=>x.revision_id===r.id))bad();
 }
 for(const r of receipts){
  const t=targets.find(t=>t.object_id===r.object_id),v=rows.revisions.find(v=>v.id===r.revision_id&&v.object_id===r.object_id),m=JSON.parse(r.manifest),e=rows.events.find(e=>e.command_id===r.id&&e.type==='receiveLocalAudio'),receipt=rows.receipts.find(x=>x.command_id===r.id);if(!t||!v||!e||!receipt)bad();
  exact(m,['schema','receiptId','basisHash','contentHash','mimeType','byteLength','codec','sampleRate','channels','bitsPerSample','sampleFrames','durationMs','timeBase','nonSilentFrames','placement','receiver','source',...(m.inputMode?['inputMode']:[])]);if(m.inputMode)validateMediaInputMode(m.inputMode);source(m.source);digest(m.contentHash);
  const b=JSON.parse(t.basis);
  if(m.schema!=='local-audio/v1'||m.receiptId!==r.id||m.contentHash!==r.content_hash||m.basisHash!==hash(t.basis)||m.mimeType!=='audio/wav'||m.receiver.kind!=='human'||canonical(m.receiver)!==canonical(JSON.parse(v.author))||v.branch_id!==t.branch_id||canonical(JSON.parse(v.inputs).map(({objectId,revisionId,role})=>({objectId,revisionId,role})))!==canonical(b.inputs)||canonical(m.placement)!==canonical(audioPlacement(b,m)))bad();
  const result={receiptId:r.id,objectId:r.object_id,revisionId:r.revision_id,manifest:m};if(canonical(JSON.parse(receipt.result))!==canonical(result))bad();
  if(bytesForHash){if(JSON.parse(bytesForHash(v.content_hash)).text!==r.manifest)bad();const bytes=bytesForHash(r.content_hash),actual=inspectAudio(bytes);if(hash(bytes)!==m.contentHash||Object.entries(actual).some(([k,v])=>canonical(m[k])!==canonical(v))||canonical(m.placement)!==canonical(audioPlacement(b,actual)))bad();}
 }
}

// This domain owns its registration/receipt interpretation and byte reader.
export function localAudioMaterialSource(){return materialSourcePort({taskUse:true,id:'local-audio',source:'local',schemas:['local-audio/v1'],tables:['local_audio_targets','local_audio_receipts'],targets:'local_audio_targets',receipts:'local_audio_receipts',receiptMode:'revision',medium:'audio',list:(q,branchId)=>q('localAudioTargets',{branchId}),read:(q,m)=>q('localAudioBytes',{objectId:m.reference.objectId,revisionId:m.reference.revisionId}),inspect:(_kind,bytes)=>inspectAudio(bytes)});}

export function localAudioRevisionPort(){return {id:'local-audio',revision:validateLocalAudioRevision,review:validateLocalAudioReview,reviewInputs:(db,p)=>target(db,p.objectId)?mediaReviewInputStatus(db,p):null};}
