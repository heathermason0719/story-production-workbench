import {shotSubmission} from './shot-visual.mjs';
import {validateOpenAIImageConfig} from './openai-image-config.mjs';
import {validateImageProviderConfig,validateImageDimensions} from './image-provider-config.mjs';
import {validateMediaInputMode,mediaInputFor,requireMediaInputs,mediaReviewInputStatus} from './media-input.mjs';
import {materialSourcePort} from './material-source.mjs';
import { validateGeneratedBinding,receiveGeneratedMedia,validateGeneratedRevision,validateGeneratedReview } from './media-reception.mjs';
import { inputStatus } from './revisions.mjs';
import { fail,keys,id,name,newId,canonical,hash } from './contracts.mjs';
import { readContent,readBytes,writeBytes } from './content-store.mjs';
import { inspectPNG } from './image-codec.mjs';
import { queryAV } from './audiovisual.mjs';

export const mediaSchema=`
CREATE TABLE image_batches(id TEXT PRIMARY KEY REFERENCES receipts(command_id) DEFERRABLE INITIALLY DEFERRED,branch_id TEXT NOT NULL REFERENCES branches(id),payload TEXT NOT NULL) STRICT;
CREATE TABLE image_targets(object_id TEXT PRIMARY KEY REFERENCES objects(id),batch_id TEXT NOT NULL REFERENCES image_batches(id),initial_revision_id TEXT NOT NULL REFERENCES revisions(id),request TEXT NOT NULL,request_hash TEXT NOT NULL) STRICT;
CREATE TABLE media_receipts(attempt_id TEXT PRIMARY KEY REFERENCES execution_dispatches(attempt_id),command_id TEXT NOT NULL REFERENCES receipts(command_id) DEFERRABLE INITIALLY DEFERRED,object_id TEXT NOT NULL REFERENCES image_targets(object_id),content_hash TEXT NOT NULL,manifest TEXT NOT NULL) STRICT;
${['image_batches','image_targets','media_receipts'].flatMap(t=>['UPDATE','DELETE'].map(op=>`CREATE TRIGGER immutable_${t}_${op.toLowerCase()} BEFORE ${op} ON ${t} BEGIN SELECT RAISE(ABORT,'immutable media fact'); END;`)).join('\n')}
PRAGMA user_version=13;`;
export const mediaCommands=['createImageBatch'];
export const mediaQueries=['imageBatches','imageBatch','imageTarget','imageBytes'];
const exact=(x,f)=>keys(x,f,f,'INVALID_MEDIA_REQUEST');
const digest=x=>{if(typeof x!=='string'||!/^[a-f0-9]{64}$/.test(x))fail('INVALID_MEDIA_REQUEST');};
export function validateImageConfig(c){
  if(c?.provider==='bailian-image'||c?.provider==='openai-images'&&c.adapterVersion==='3')return validateImageProviderConfig(c);
  if(c?.provider==='openai-images'&&c.adapterVersion==='2')return validateOpenAIImageConfig(c);
  exact(c,['provider','adapterVersion','model','parameters','maxBytes']);
  for(const k of ['provider','adapterVersion','model']){name(c[k]);if(!/^[a-zA-Z0-9._-]{1,80}$/.test(c[k]))fail('INVALID_MEDIA_REQUEST');}
  exact(c.parameters,['width','height','seed','quality','background','outputFormat']);
  if(!['low','medium','high'].includes(c.parameters.quality)||!['opaque','transparent'].includes(c.parameters.background)||c.parameters.outputFormat!=='png')fail('INVALID_MEDIA_REQUEST');
  for(const k of ['width','height'])if(!Number.isSafeInteger(c.parameters[k])||c.parameters[k]<1||c.parameters[k]>4096)fail('INVALID_MEDIA_REQUEST');
  if((c.parameters.seed!==null&&(!Number.isSafeInteger(c.parameters.seed)||c.parameters.seed<0||c.parameters.seed>2147483647))||!Number.isSafeInteger(c.maxBytes)||c.maxBytes<128||c.maxBytes>16*1024*1024)fail('INVALID_MEDIA_REQUEST');
}
export function validateMediaCommand(c){exact(c,['projectId','commandId','type','expectedVersion','payload']);id(c.projectId);id(c.commandId);if(c.expectedVersion!==null)fail('INVALID_MEDIA_REQUEST');const p=c.payload;exact(p,['branchId','planId','revisionId','requirementIds','config',...(p.inputMode?['inputMode']:[])]);if(p.inputMode)validateMediaInputMode(p.inputMode);['branchId','planId','revisionId'].forEach(k=>id(p[k]));if(!Array.isArray(p.requirementIds)||!p.requirementIds.length||p.requirementIds.length>20||new Set(p.requirementIds).size!==p.requirementIds.length)fail('INVALID_MEDIA_REQUEST');p.requirementIds.forEach(x=>id(x));validateImageConfig(p.config);return hash(canonical(c));}
export function validateMediaQuery(q){const f={imageBatches:['branchId'],imageBatch:['batchId'],imageTarget:['objectId'],imageBytes:['attemptId']}[q.type];keys(q,['projectId','type',...f,...(q.type==='imageBatches'?['metadataOnly']:[])],['projectId','type',...f],'INVALID_MEDIA_REQUEST');if(q.metadataOnly!==undefined&&typeof q.metadataOnly!=='boolean')fail('INVALID_MEDIA_REQUEST');id(q.projectId);f.forEach(k=>id(q[k]));}
function registered(db,objectId){return db.prepare("SELECT 1 FROM sqlite_master WHERE name='image_targets'").get()?db.prepare('SELECT * FROM image_targets WHERE object_id=?').get(objectId):null;}
const selection=(db,branchId,objectId)=>db.prepare('SELECT selection FROM branch_objects WHERE branch_id=? AND object_id=?').get(branchId,objectId)?.selection;
function currentInputs(db,request){for(const i of request.inputs)if(selection(db,request.branchId,i.objectId)!==i.revisionId||inputStatus(db,request.branchId,i.revisionId).length)fail('STALE_EXECUTION_INPUT',{objectId:i.objectId});}
export function executeMedia(db,c,author,save){
  const p=c.payload,plan=queryAV(db,{projectId:c.projectId,type:'avPlan',objectId:p.planId,branchId:p.branchId}),version=plan.versions.find(r=>r.revisionId===p.revisionId);
  if(!version||!p.inputMode&&plan.state.selection!==p.revisionId)fail('MEDIA_ADOPTED_PLAN_REQUIRED');
  const inputs=[{objectId:p.planId,revisionId:p.revisionId,role:'image-plan'},...version.inputs.map(i=>({objectId:i.objectId,revisionId:i.revisionId,role:'image-source'}))];
  if(!p.inputMode)currentInputs(db,{branchId:p.branchId,inputs});
  const requirements=p.requirementIds.map(rid=>{const r=version.proposal.requirements.find(r=>r.requirementId===rid);if(!r||r.medium!=='image'||r.targetType!=='shot')fail('MEDIA_REQUIREMENT_SCOPE');return r;});
  db.prepare('INSERT INTO image_batches VALUES (?,?,?)').run(c.commandId,p.branchId,canonical(p));
  const targets=[];
  for(const requirement of requirements){
    const objectId=newId(),request={schema:'image-request/v1',projectId:c.projectId,branchId:p.branchId,planId:p.planId,planRevisionId:p.revisionId,requirement,config:p.config,inputs,...mediaInputFor(db,p,'image',requirement,inputs,author?.actorId)};
    const requestHash=hash(canonical(request));
    db.prepare("INSERT INTO objects VALUES (?,?,'Document',?,NULL,?,1)").run(objectId,c.projectId,'图像：'+requirement.description.slice(0,60),plan.episodeId);
    const r=save(db,{...c,type:'createRevision',payload:{objectId,branchId:p.branchId,expectedHead:null,parentRevisionIds:[],content:{schema:'text/v1',text:canonical(request)},inputs}},author);
    db.prepare('INSERT INTO image_targets VALUES (?,?,?,?,?)').run(objectId,c.commandId,r.revisionId,canonical(request),requestHash);
    targets.push({objectId,revisionId:r.revisionId,requirementId:requirement.requirementId,requestHash});
  }
  return {batchId:c.commandId,targets,expectedCalls:targets.length,executionPermission:'none'};
}
export function validateImageBinding(db,b,policy,s){const row=registered(db,b.documentId);if(!row)return;return validateGeneratedBinding(db,b,policy,s,{row,responsibility:'image',currentInputs});}
export function imageSubmission(db,b){const r=registered(db,b.documentId);return shotSubmission(db,r);}
function manifestValue(output){let m;try{m=JSON.parse(output.text);}catch{fail('INVALID_MEDIA_MANIFEST');}exact(m,['schema','requestHash','requestId','remoteId','contentHash','mimeType','byteLength','width','height','provider','model','adapterVersion']);if(m.schema!=='image-result/v1'||m.mimeType!=='image/png')fail('INVALID_MEDIA_MANIFEST');id(m.requestId);if(typeof m.remoteId!=='string'||!/^[a-zA-Z0-9._-]{1,160}$/.test(m.remoteId))fail('INVALID_MEDIA_MANIFEST');digest(m.contentHash);digest(m.requestHash);return m;}
export function receiveImage(db,c,host,request){const target=registered(db,request.binding.documentId);if(!target)fail('MEDIA_NOT_FOUND');return receiveGeneratedMedia(db,c,host,{target,receiptTable:'media_receipts',reconcileCommand:'reconcileImageSubmission',manifestValue,inspect:(bytes,config)=>inspectPNG(bytes,{maxBytes:config.maxBytes}),validateRequested:(m,r)=>validateImageDimensions(m,r.config)});}
export function validateImageRevision(db,p,actor){const target=registered(db,p.objectId);if(!target)return;return validateGeneratedRevision(db,p,actor,{target,receiptTable:'media_receipts',toolId:'image-production',manifestValue,inspect:(bytes,config)=>inspectPNG(bytes,{maxBytes:config.maxBytes})});}
export function validateImageReview(db,p){if(!registered(db,p.objectId))return;return validateGeneratedReview(db,p,{manifestValue,inspect:inspectPNG});}
export function queryMedia(db,q){
 if(q.type==='imageBatches'&&q.metadataOnly)return db.prepare('SELECT id FROM image_batches WHERE branch_id=? ORDER BY id').all(q.branchId).map(b=>({batchId:b.id,targets:db.prepare('SELECT object_id,batch_id,initial_revision_id,request FROM image_targets WHERE batch_id=? ORDER BY object_id').all(b.id).map(t=>({objectId:t.object_id,batchId:t.batch_id,initialRevisionId:t.initial_revision_id,request:JSON.parse(t.request),candidates:[]}))}));
  if(q.type==='imageBytes'){const r=db.prepare('SELECT * FROM media_receipts WHERE attempt_id=?').get(q.attemptId);if(!r)fail('MEDIA_NOT_FOUND');const bytes=readBytes(db,r.content_hash);inspectPNG(bytes);return {manifest:JSON.parse(r.manifest),base64:bytes.toString('base64')};}
  if(q.type==='imageTarget'){
    const t=registered(db,q.objectId);if(!t)fail('MEDIA_NOT_FOUND');const r=JSON.parse(t.request),state=db.prepare('SELECT head,selection,preview,selection_version AS selectionVersion FROM branch_objects WHERE object_id=? AND branch_id=?').get(q.objectId,r.branchId);
    const candidates=db.prepare('SELECT payload FROM agent_candidates WHERE object_id=? ORDER BY id').all(q.objectId).map(c=>JSON.parse(c.payload));
    return {objectId:q.objectId,batchId:t.batch_id,initialRevisionId:t.initial_revision_id,request:r,requestHash:t.request_hash,state,candidates,receipts:db.prepare('SELECT manifest FROM media_receipts WHERE object_id=? ORDER BY attempt_id').all(q.objectId).map(x=>JSON.parse(x.manifest))};
  }
  const batch=row=>{if(!row)fail('MEDIA_NOT_FOUND');const p=JSON.parse(row.payload),targets=db.prepare('SELECT object_id FROM image_targets WHERE batch_id=? ORDER BY object_id').all(row.id).map(t=>queryMedia(db,{...q,type:'imageTarget',objectId:t.object_id}));return {batchId:row.id,...p,targets,expectedCalls:targets.length,authorizationStatus:targets.map(t=>({objectId:t.objectId,authorizationIds:db.prepare('SELECT id,payload FROM production_authorizations ORDER BY id').all().filter(a=>JSON.parse(a.payload).scope.documentIds.includes(t.objectId)).map(a=>a.id)})),executionPermission:'none'};};
  return q.type==='imageBatch'?batch(db.prepare('SELECT * FROM image_batches WHERE id=?').get(q.batchId)):db.prepare('SELECT * FROM image_batches WHERE branch_id=? ORDER BY id').all(q.branchId).map(batch);
}
export function validateMediaFacts(rows,projectId,bytesForHash){
  const bad=()=>fail('MEDIA_RELATION_MISMATCH');
  for(const e of rows.events.filter(e=>e.type==='createImageBatch'))if(!(rows.image_batches??[]).some(b=>b.id===e.command_id))bad();
  for(const t of rows.image_targets??[])if(!(rows.image_batches??[]).some(b=>b.id===t.batch_id))bad();
  for(const batch of rows.image_batches??[]){const p=JSON.parse(batch.payload);validateMediaCommand({projectId,commandId:batch.id,type:'createImageBatch',expectedVersion:null,payload:p});const receipt=JSON.parse(rows.receipts.find(r=>r.command_id===batch.id)?.result??'null');const targets=(rows.image_targets??[]).filter(t=>t.batch_id===batch.id);if(batch.branch_id!==p.branchId||receipt?.batchId!==batch.id||targets.length!==p.requirementIds.length||receipt.targets.length!==targets.length||!rows.events.some(e=>e.type==='createImageBatch'&&e.command_id===batch.id))bad();for(const t of targets){const r=JSON.parse(t.request),rev=rows.revisions.find(x=>x.id===t.initial_revision_id);if(hash(t.request)!==t.request_hash||r.projectId!==projectId||r.branchId!==p.branchId||r.planId!==p.planId||r.planRevisionId!==p.revisionId||canonical(r.config)!==canonical(p.config)||canonical(r.inputMode??null)!==canonical(p.inputMode??null)||!p.requirementIds.includes(r.requirement.requirementId)||rev?.object_id!==t.object_id||!receipt.targets.some(x=>x.objectId===t.object_id&&x.revisionId===rev.id&&x.requestHash===t.request_hash))bad();if(bytesForHash){if(JSON.parse(bytesForHash(rev.content_hash)).text!==t.request)bad();const plan=rows.revisions.find(x=>x.id===r.planRevisionId&&x.object_id===r.planId);if(!plan)bad();const proposal=JSON.parse(JSON.parse(bytesForHash(plan.content_hash)).text);if(!proposal.requirements.some(x=>canonical(x)===canonical(r.requirement)))bad();const inputs=[{objectId:r.planId,revisionId:r.planRevisionId,role:'image-plan'},...JSON.parse(plan.inputs).map(i=>({objectId:i.objectId,revisionId:i.revisionId,role:'image-source'}))];if(canonical(inputs)!==canonical(r.inputs))bad();}}}
  for(const row of rows.media_receipts??[]){const m=manifestValue({text:row.manifest}),t=rows.image_targets.find(t=>t.object_id===row.object_id),d=rows.execution_dispatches.find(d=>d.attempt_id===row.attempt_id),event=rows.execution_dispatch_events.find(e=>e.command_id===row.command_id&&e.attempt_id===row.attempt_id&&e.kind==='observeControlledResult');if(!t||!d||!event||row.content_hash!==m.contentHash||m.requestId!==row.attempt_id||m.requestHash!==t.request_hash||JSON.parse(d.request).binding.documentId!==t.object_id||JSON.parse(event.payload).observation.output.text!==row.manifest)bad();const config=JSON.parse(t.request).config,observed=JSON.parse(event.payload).observation;
    if(canonical(JSON.parse(d.request).policy.executor)!==canonical({id:config.provider,version:config.adapterVersion,model:config.model})||observed.provenance.executorId!==m.provider||observed.provenance.model!==m.model||observed.provenance.adapterVersion!==m.adapterVersion||observed.provenance.cliVersion!==m.adapterVersion||observed.provenance.sessionId!==m.remoteId)bad();
    if(m.provider!==config.provider||m.model!==config.model||m.adapterVersion!==config.adapterVersion)bad();try{validateImageDimensions(m,config);}catch{bad();}if(bytesForHash){const bytes=bytesForHash(m.contentHash),actual=inspectPNG(bytes,{maxBytes:config.maxBytes});if(hash(bytes)!==m.contentHash||Object.entries(actual).some(([k,v])=>m[k]!==v))bad();}}
  for(const t of rows.image_targets??[]){if(!rows.objects.some(o=>o.id===t.object_id&&o.kind==='Document'&&o.project_id===projectId))bad();for(const r of rows.revisions.filter(r=>r.object_id===t.object_id&&r.id!==t.initial_revision_id))if(!(rows.agent_candidates??[]).some(c=>c.revision_id===r.id&&c.object_id===t.object_id))bad();}
  for(const t of rows.image_targets??[])for(const c of (rows.agent_candidates??[]).filter(c=>c.object_id===t.object_id)){const m=manifestValue(JSON.parse(c.payload).output);if(!(rows.media_receipts??[]).some(r=>r.object_id===t.object_id&&r.attempt_id===m.requestId&&r.manifest===canonical(m))||!rows.execution_attempts.some(a=>a.id===m.requestId&&a.candidate_id===c.id))bad();}
}

// This domain owns its registration/receipt interpretation and byte reader.
export function imageMaterialSource(){return materialSourcePort({taskUse:true,id:'generated-image',source:'generated',schemas:['image-result/v1'],tables:['image_targets','media_receipts'],targets:'image_targets',receipts:'media_receipts',receiptMode:'attempt',medium:'image',list:(q,branchId)=>q('imageBatches',{branchId}).flatMap(b=>b.targets),read:(q,m)=>q('imageBytes',{attemptId:m.manifest.requestId}),inspect:(_kind,bytes)=>inspectPNG(bytes)});}

// Compatibility names remain available to historical callers; dispatch belongs
// to the trusted assembly, so this image domain never knows another medium.
export {validateMediaBinding,mediaSubmission,receiveMedia,validateMediaRevision,validateMediaReview} from './media-dispatch.mjs';
export function imageProductionPort(){return {id:'image',owns:(db,objectId)=>!!registered(db,objectId),binding:validateImageBinding,submission:imageSubmission,receive:receiveImage,revision:validateImageRevision,review:validateImageReview,reviewInputs:mediaReviewInputStatus};}
