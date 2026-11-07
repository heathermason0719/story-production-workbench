import {validateMediaInputMode,mediaInputFor,requireMediaInputs,mediaReviewInputStatus,retainMediaTargetBasis} from './media-input.mjs';
import {materialSourcePort} from './material-source.mjs';
import { fail,keys,id,name,newId,canonical,hash } from './contracts.mjs';
import { inspectPNG } from './image-codec.mjs';
import { readBytes,writeBytes } from './content-store.mjs';
import { inputStatus,state } from './revisions.mjs';
import { queryAV } from './audiovisual.mjs';

export const localImageSchema=`
CREATE TABLE local_image_targets(object_id TEXT PRIMARY KEY REFERENCES objects(id),branch_id TEXT NOT NULL REFERENCES branches(id),plan_id TEXT NOT NULL REFERENCES objects(id),plan_revision_id TEXT NOT NULL REFERENCES revisions(id),requirement_id TEXT NOT NULL,basis TEXT NOT NULL,UNIQUE(branch_id,plan_id,plan_revision_id,requirement_id)) STRICT;
CREATE TABLE local_image_receipts(id TEXT PRIMARY KEY REFERENCES receipts(command_id) DEFERRABLE INITIALLY DEFERRED,object_id TEXT NOT NULL REFERENCES local_image_targets(object_id),revision_id TEXT NOT NULL UNIQUE REFERENCES revisions(id),content_hash TEXT NOT NULL,manifest TEXT NOT NULL) STRICT;
${['local_image_targets','local_image_receipts'].flatMap(t=>['UPDATE','DELETE'].map(op=>`CREATE TRIGGER immutable_${t}_${op.toLowerCase()} BEFORE ${op} ON ${t} BEGIN SELECT RAISE(ABORT,'immutable local image'); END;`)).join('\n')}
PRAGMA user_version=14;`;
export const localImageQueries=['localImageTargets','localImageTarget','localImageBytes'];
const exact=(x,f)=>keys(x,f,f,'INVALID_LOCAL_IMAGE');
const digest=h=>{if(typeof h!=='string'||!/^[a-f0-9]{64}$/.test(h))fail('INVALID_LOCAL_IMAGE');};
function source(s){exact(s,['description','creator','origin','permission']);name(s.description);name(s.permission);for(const k of ['creator','origin'])if(s[k]!==null)name(s[k]);}
export function validateLocalImageCommand(c){
 exact(c,['projectId','commandId','type','expectedVersion','payload']);id(c.projectId);id(c.commandId);if(c.type!=='receiveLocalImage'||c.expectedVersion!==null)fail('INVALID_LOCAL_IMAGE');
 const p=c.payload;exact(p,['branchId','planId','planRevisionId','requirementId','objectId','expectedHead','contentHash','source',...(p.inputMode?['inputMode']:[])]);if(p.inputMode)validateMediaInputMode(p.inputMode);
 for(const k of ['branchId','planId','planRevisionId','requirementId'])id(p[k]);for(const k of ['objectId','expectedHead'])if(p[k]!==null)id(p[k]);digest(p.contentHash);source(p.source);return hash(canonical(c));
}
export function checkLocalBytes(c,bytes){if(!Buffer.isBuffer(bytes))fail('LOCAL_IMAGE_BYTES_REQUIRED');inspectPNG(bytes);if(hash(bytes)!==c.payload.contentHash)fail('MEDIA_CONTENT_MISMATCH');}
function target(db,objectId){return db.prepare("SELECT 1 FROM sqlite_master WHERE name='local_image_targets'").get()?db.prepare('SELECT * FROM local_image_targets WHERE object_id=?').get(objectId):null;}
// Only the trusted receiver may create a local image Revision, within this transaction.
const receiving=new WeakMap();
export function validateLocalRevision(db,p){const t=target(db,p.objectId);if(t&&receiving.get(db)!==p)fail('LOCAL_IMAGE_RECEIPT_REQUIRED');}
export function validateLocalReview(db,p){const t=target(db,p.objectId);if(!t)return;const r=db.prepare('SELECT * FROM local_image_receipts WHERE object_id=? AND revision_id=?').get(p.objectId,p.revisionId);if(!r)fail('LOCAL_IMAGE_RECEIPT_REQUIRED');inspectPNG(readBytes(db,r.content_hash));}
export function executeLocalImage(db,c,author,bytes,save){
 if(author?.kind!=='human')fail('INVALID_MEMBER_SESSION');checkLocalBytes(c,bytes);
 const p=c.payload,plan=queryAV(db,{projectId:c.projectId,type:'avPlan',objectId:p.planId,branchId:p.branchId}),v=plan.versions.find(v=>v.revisionId===p.planRevisionId);
 if(!v||!p.inputMode&&plan.state.selection!==p.planRevisionId)fail('MEDIA_ADOPTED_PLAN_REQUIRED');
 const requirement=v.proposal.requirements.find(r=>r.requirementId===p.requirementId);
 if(!requirement||requirement.medium!=='image'||requirement.targetType!=='shot')fail('MEDIA_REQUIREMENT_SCOPE');
 const inputs=[{objectId:p.planId,revisionId:p.planRevisionId,role:'image-plan'},...v.inputs.map(i=>({objectId:i.objectId,revisionId:i.revisionId,role:'image-source'}))];
 if(!p.inputMode)for(const i of inputs)if(state(db,p.branchId,i.objectId).selection!==i.revisionId||inputStatus(db,p.branchId,i.revisionId).length)fail('STALE_EXECUTION_INPUT');
 let basis={schema:'local-image-basis/v1',projectId:c.projectId,branchId:p.branchId,planId:p.planId,planRevisionId:p.planRevisionId,requirement,inputs,...mediaInputFor(db,p,'image',requirement,inputs,author.actorId)};
 let objectId=p.objectId;
 if(objectId){basis=retainMediaTargetBasis(target(db,objectId)?.basis,basis);if(p.inputMode)requireMediaInputs(db,{...basis,inputMode:p.inputMode},{objectId,authorId:author.actorId});}
 else{if(p.expectedHead!==null)fail('HEAD_CONFLICT');if(db.prepare('SELECT 1 FROM local_image_targets WHERE branch_id=? AND plan_id=? AND plan_revision_id=? AND requirement_id=?').get(p.branchId,p.planId,p.planRevisionId,p.requirementId))fail('LOCAL_IMAGE_TARGET_EXISTS');objectId=newId();db.prepare("INSERT INTO objects VALUES (?,?,'Document',?,NULL,?,1)").run(objectId,c.projectId,'本地图片：'+requirement.description.slice(0,60),plan.episodeId);db.prepare('INSERT INTO local_image_targets VALUES (?,?,?,?,?,?)').run(objectId,p.branchId,p.planId,p.planRevisionId,p.requirementId,canonical(basis));}
 const actual=inspectPNG(bytes),manifest={schema:'local-image/v1',receiptId:c.commandId,basisHash:hash(canonical(basis)),contentHash:p.contentHash,...actual,receiver:author,source:p.source,...(p.inputMode?{inputMode:p.inputMode}:{})};
 writeBytes(db,bytes);
 const payload={objectId,branchId:p.branchId,expectedHead:p.expectedHead,parentRevisionIds:p.expectedHead?[p.expectedHead]:[],content:{schema:'text/v1',text:canonical(manifest)},inputs};
 let r;receiving.set(db,payload);try{r=save(db,{...c,type:'createRevision',payload},author);}finally{receiving.delete(db);}
 db.prepare('INSERT INTO local_image_receipts VALUES (?,?,?,?,?)').run(c.commandId,objectId,r.revisionId,p.contentHash,canonical(manifest));
 return {receiptId:c.commandId,objectId,revisionId:r.revisionId,manifest};
}
export function validateLocalImageQuery(q){const f={localImageTargets:['branchId'],localImageTarget:['objectId'],localImageBytes:['objectId','revisionId']}[q.type];keys(q,['projectId','type',...f,...(q.type==='localImageTargets'?['metadataOnly']:[])],['projectId','type',...f],'INVALID_LOCAL_IMAGE');if(q.metadataOnly!==undefined&&typeof q.metadataOnly!=='boolean')fail('INVALID_LOCAL_IMAGE');id(q.projectId);f.forEach(k=>id(q[k]));}
export function queryLocalImage(db,q){
 if(q.type==='localImageTargets'&&q.metadataOnly)return db.prepare('SELECT object_id,basis FROM local_image_targets WHERE branch_id=? ORDER BY object_id').all(q.branchId).map(t=>({objectId:t.object_id,basis:JSON.parse(t.basis),candidates:[]}));
 if(q.type==='localImageTargets')return db.prepare('SELECT object_id FROM local_image_targets WHERE branch_id=? ORDER BY object_id').all(q.branchId).map(t=>queryLocalImage(db,{...q,type:'localImageTarget',objectId:t.object_id}));
 const t=target(db,q.objectId);if(!t)fail('MEDIA_NOT_FOUND');
 if(q.type==='localImageBytes'){const r=db.prepare('SELECT * FROM local_image_receipts WHERE object_id=? AND revision_id=?').get(q.objectId,q.revisionId);if(!r)fail('MEDIA_NOT_FOUND');const bytes=readBytes(db,r.content_hash);inspectPNG(bytes);return {manifest:JSON.parse(r.manifest),base64:bytes.toString('base64')};}
 return {objectId:q.objectId,basis:JSON.parse(t.basis),state:state(db,t.branch_id,q.objectId),candidates:db.prepare('SELECT r.* FROM local_image_receipts r JOIN events e ON e.command_id=r.id WHERE r.object_id=? ORDER BY e.sequence').all(q.objectId).map(r=>({receiptId:r.id,revisionId:r.revision_id,manifest:JSON.parse(r.manifest)})),reviews:db.prepare('SELECT revision_id AS revisionId,action,reason,actor_id AS actorId FROM decisions WHERE object_id=? ORDER BY id').all(q.objectId)};
}
export function validateLocalImageFacts(rows,projectId,bytesForHash){
 const targets=rows.local_image_targets??[],receipts=rows.local_image_receipts??[],bad=()=>fail('LOCAL_IMAGE_RELATION_MISMATCH');
 for(const e of rows.events.filter(e=>e.type==='receiveLocalImage'))if(!receipts.some(r=>r.id===e.command_id))bad();
 for(const t of targets){const b=JSON.parse(t.basis),o=rows.objects.find(o=>o.id===t.object_id),plan=rows.revisions.find(r=>r.id===t.plan_revision_id&&r.object_id===t.plan_id);if(b.schema!=='local-image-basis/v1'||b.projectId!==projectId||b.branchId!==t.branch_id||b.planId!==t.plan_id||b.planRevisionId!==t.plan_revision_id||b.requirement.requirementId!==t.requirement_id||b.requirement.medium!=='image'||b.requirement.targetType!=='shot'||o?.kind!=='Document'||!plan||!receipts.some(r=>r.object_id===t.object_id))bad();
  if(bytesForHash){const proposal=JSON.parse(JSON.parse(bytesForHash(plan.content_hash)).text);if(o.parent_id!==proposal.episodeId||!proposal.requirements.some(r=>canonical(r)===canonical(b.requirement)))bad();const inputs=[{objectId:b.planId,revisionId:b.planRevisionId,role:'image-plan'},...JSON.parse(plan.inputs).map(i=>({objectId:i.objectId,revisionId:i.revisionId,role:'image-source'}))];if(canonical(inputs)!==canonical(b.inputs))bad();}
  for(const r of rows.revisions.filter(r=>r.object_id===t.object_id))if(!receipts.some(x=>x.revision_id===r.id))bad();
 }
 for(const r of receipts){const t=targets.find(t=>t.object_id===r.object_id),v=rows.revisions.find(v=>v.id===r.revision_id&&v.object_id===r.object_id),m=JSON.parse(r.manifest),e=rows.events.find(e=>e.command_id===r.id&&e.type==='receiveLocalImage'),receipt=rows.receipts.find(x=>x.command_id===r.id);if(!t||!v||!e||!receipt)bad();
  exact(m,['schema','receiptId','basisHash','contentHash','mimeType','byteLength','width','height','receiver','source',...(m.inputMode?['inputMode']:[])]);if(m.inputMode)validateMediaInputMode(m.inputMode);source(m.source);digest(m.contentHash);
  if(m.schema!=='local-image/v1'||m.receiptId!==r.id||m.contentHash!==r.content_hash||m.basisHash!==hash(t.basis)||m.mimeType!=='image/png'||m.receiver.kind!=='human'||canonical(m.receiver)!==canonical(JSON.parse(v.author))||v.branch_id!==t.branch_id||canonical(JSON.parse(v.inputs).map(({objectId,revisionId,role})=>({objectId,revisionId,role})))!==canonical(JSON.parse(t.basis).inputs))bad();
  const result={receiptId:r.id,objectId:r.object_id,revisionId:r.revision_id,manifest:m};if(canonical(JSON.parse(receipt.result))!==canonical(result))bad();
  if(bytesForHash){if(JSON.parse(bytesForHash(v.content_hash)).text!==r.manifest)bad();const bytes=bytesForHash(r.content_hash),actual=inspectPNG(bytes);if(hash(bytes)!==m.contentHash||Object.entries(actual).some(([k,v])=>m[k]!==v))bad();}
 }
}

// This domain owns its registration/receipt interpretation and byte reader.
export function localImageMaterialSource(){return materialSourcePort({taskUse:true,id:'local-image',source:'local',schemas:['local-image/v1'],tables:['local_image_targets','local_image_receipts'],targets:'local_image_targets',receipts:'local_image_receipts',receiptMode:'revision',medium:'image',list:(q,branchId)=>q('localImageTargets',{branchId}),read:(q,m)=>q('localImageBytes',{objectId:m.reference.objectId,revisionId:m.reference.revisionId}),inspect:(_kind,bytes)=>inspectPNG(bytes)});}

export function localImageRevisionPort(){return {id:'local-image',revision:validateLocalRevision,review:validateLocalReview,reviewInputs:(db,p)=>target(db,p.objectId)?mediaReviewInputStatus(db,p):null};}
