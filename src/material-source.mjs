import {canonical,fail,keys,id,hash} from './contracts.mjs';
import {readBytes} from './content-store.mjs';

// Shared mechanics only. Each domain declares its schemas, receipts, scope and
// byte validation in its own port; this helper never knows a media source type.
export function materialSourcePort(config){
 const {id,source,schemas,tables,targets,receipts,receiptMode,medium,list,read,inspect,validateBytes,validateMaterial}=config;
 const parse=(text,code='EDIT_MEDIA_RECEIPT_REQUIRED')=>{try{return JSON.parse(text);}catch{fail(code);}};
 const port={id,source,taskUse:config.taskUse===true,schemas:[...schemas],tables:[...tables],
  list(q,branchId){return list(q,branchId).map(t=>({objectId:t.objectId,batchId:t.batchId??null,initialRevisionId:t.initialRevisionId??null,basis:t.request??t.basis,state:t.state,candidates:t.candidates,target:t}));},
  medium:basis=>typeof medium==='function'?medium(basis):medium,
  manifest(t,c,revision){
   const manifest=c.manifest??parse(c.output?.text??revision.content.text);
   if(!schemas.includes(manifest.schema))fail('EDIT_MEDIA_RECEIPT_REQUIRED');
   const accepted=receiptMode==='attempt'?(t.target.receipts??[]).some(m=>canonical(m)===canonical(manifest)):(t.target.candidates??[]).some(x=>x.revisionId===revision.revisionId&&canonical(x.manifest)===canonical(manifest));
   validateMaterial?.(manifest,t.basis);
   if(!accepted||revision.content.schema!=='text/v1'||canonical(parse(revision.content.text))!==canonical(manifest))fail('EDIT_MEDIA_RECEIPT_REQUIRED');return manifest;
  },
  resolve(a,reference,manifest){
   const t=(a.rows[targets]??[]).find(t=>t.object_id===reference.objectId),receipt=(a.rows[receipts]??[]).find(x=>x.object_id===reference.objectId&&(receiptMode==='attempt'?x.attempt_id===manifest.requestId:x.revision_id===reference.revisionId)&&x.manifest===canonical(manifest));
   if(!t||!receipt||receipt.content_hash!==manifest.contentHash||(receiptMode==='attempt'&&!(a.rows.agent_candidates??[]).some(c=>c.object_id===reference.objectId&&c.revision_id===reference.revisionId)))fail('EDIT_MEDIA_RECEIPT_REQUIRED');
   const basis=parse(t.request??t.basis);validateMaterial?.(manifest,basis);if(!['image','video','audio'].includes(port.medium(basis)))fail('MATERIAL_MEDIUM_UNSUPPORTED');const kind=port.medium(basis)==='image'?'still':port.medium(basis);
   return {kind,reference,manifest,basis,revisionId:reference.revisionId,sourceId:id,source,sourceTimeBase:kind==='video'?{numerator:1,denominator:manifest.fps}:kind==='audio'?manifest.timeBase:null,sourceLength:kind==='video'?manifest.frameCount:kind==='audio'?manifest.sampleFrames:1};
  },
  bytes(q,material){const value=read(q,material),bytes=Buffer.from(value.base64,'base64');if(canonical(value.manifest)!==canonical(material.manifest))fail('MEDIA_CONTENT_MISMATCH');port.inspect(material,bytes);return value;},
  inspect(material,bytes){if(hash(bytes)!==material.manifest.contentHash)fail('MEDIA_CONTENT_MISMATCH');const actual=inspect(port.medium(material.basis),bytes,material);if(Object.entries(actual).some(([k,v])=>canonical(v)!==canonical(material.manifest[k])))fail('MEDIA_CONTENT_MISMATCH');return bytes;},
  read(db,material){const bytesForHash=h=>readBytes(db,h);validateBytes?.(material,bytesForHash);if(material.manifest.packaging?.originalContentHash)bytesForHash(material.manifest.packaging.originalContentHash);return port.inspect(material,bytesForHash(material.manifest.contentHash));}
 };return Object.freeze(port);
}

// Read-time status is shared by the application catalog and EditPlan's catalog.
// It expresses observation, never permission or an alternative Selection.
export function materialStatus(material,{state,revision,bytes}){
 const current=state(material.reference.objectId),issues=[];
 if(current.selection!==material.reference.revisionId)issues.push({code:current.selection?'EDIT_MATERIAL_NOT_CURRENT':'EDIT_MATERIAL_UNADOPTED',currentSelection:current.selection});
 try{const visited=new Set();function visit(rid){if(visited.has(rid))return false;visited.add(rid);return revision(rid).inputs.some(i=>state(i.objectId).selection!==i.revisionId||visit(i.revisionId));}if(visit(material.reference.revisionId))issues.push({code:'EDIT_STALE_INPUTS'});}catch(e){issues.push({code:e.code??'EDIT_UNREADABLE'});}
 try{bytes();}catch(e){issues.push({code:e.code??'EDIT_UNREADABLE'});}
 return {issues,readable:!issues.some(i=>!['EDIT_MATERIAL_NOT_CURRENT','EDIT_MATERIAL_UNADOPTED','EDIT_STALE_INPUTS'].includes(i.code)),adopted:current.selection===material.reference.revisionId};
}
export function sameMaterialRequirement(basis,scope){const a=basis.requirement,b=scope.requirement;return basis.planId===scope.planId&&a.requirementId===b.requirementId&&a.targetId===b.targetId&&a.targetType===b.targetType&&a.medium===b.medium;}

export function validateMaterialReference(r){keys(r,['objectId','revisionId','contentHash'],['objectId','revisionId','contentHash'],'INVALID_EDIT_REFERENCE');id(r.objectId);id(r.revisionId);if(!/^[a-f0-9]{64}$/.test(r.contentHash))fail('INVALID_EDIT_REFERENCE');}
