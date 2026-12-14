import {shotSubmission} from './shot-visual.mjs';
import {validateMediaInputMode,mediaInputFor,requireMediaInputs,mediaReviewInputStatus} from './media-input.mjs';
import {materialSourcePort} from './material-source.mjs';
import { validateGeneratedBinding,receiveGeneratedMedia,validateGeneratedRevision,validateGeneratedReview } from './media-reception.mjs';
import { inputStatus } from './revisions.mjs';
import { fail,keys,id,name,newId,canonical,hash } from './contracts.mjs';
import { readContent,readBytes,writeBytes } from './content-store.mjs';
import { inspectConfiguredVideo } from './video-codec.mjs';
import { queryAV } from './audiovisual.mjs';
import { wanProvider,validateBailianConfig } from './bailian-contract.mjs';

export const videoSchema=`
CREATE TABLE video_batches(id TEXT PRIMARY KEY REFERENCES receipts(command_id) DEFERRABLE INITIALLY DEFERRED,branch_id TEXT NOT NULL REFERENCES branches(id),payload TEXT NOT NULL) STRICT;
CREATE TABLE video_targets(object_id TEXT PRIMARY KEY REFERENCES objects(id),batch_id TEXT NOT NULL REFERENCES video_batches(id),initial_revision_id TEXT NOT NULL REFERENCES revisions(id),request TEXT NOT NULL,request_hash TEXT NOT NULL) STRICT;
CREATE TABLE video_receipts(attempt_id TEXT PRIMARY KEY REFERENCES execution_dispatches(attempt_id),command_id TEXT NOT NULL REFERENCES receipts(command_id) DEFERRABLE INITIALLY DEFERRED,object_id TEXT NOT NULL REFERENCES video_targets(object_id),content_hash TEXT NOT NULL,manifest TEXT NOT NULL) STRICT;
${['video_batches','video_targets','video_receipts'].flatMap(t=>['UPDATE','DELETE'].map(op=>`CREATE TRIGGER immutable_${t}_${op.toLowerCase()} BEFORE ${op} ON ${t} BEGIN SELECT RAISE(ABORT,'immutable media fact'); END;`)).join('\n')}
PRAGMA user_version=15;`;
export const videoCommands=['createVideoBatch'];
export const videoQueries=['videoBatches','videoBatch','videoTarget','videoBytes'];
const exact=(x,f)=>keys(x,f,f,'INVALID_MEDIA_REQUEST');
const digest=x=>{if(typeof x!=='string'||!/^[a-f0-9]{64}$/.test(x))fail('INVALID_MEDIA_REQUEST');};
export function validateVideoConfig(c){
  exact(c,['provider','adapterVersion','model','strategy','parameters','maxBytes',...(c.provider===wanProvider?['service']:[])]);
  if(c.provider===wanProvider){validateBailianConfig(c,'video');return;}
  if(c.strategy!=='text-to-video')fail('UNSUPPORTED_VIDEO_STRATEGY');
  for(const k of ['provider','adapterVersion','model']){name(c[k]);if(!/^[a-zA-Z0-9._-]{1,80}$/.test(c[k]))fail('INVALID_MEDIA_REQUEST');}
  exact(c.parameters,['width','height','fps','frameCount','seed','outputFormat']);
  const p=c.parameters;
  if(p.outputFormat!=='mp4')fail('INVALID_MEDIA_REQUEST');
  for(const k of ['width','height'])if(!Number.isSafeInteger(p[k])||p[k]<2||p[k]>640||p[k]%2)fail('INVALID_MEDIA_REQUEST');
  if(!Number.isSafeInteger(p.fps)||p.fps<1||p.fps>30||!Number.isSafeInteger(p.frameCount)||p.frameCount<1||p.frameCount>300||p.frameCount/p.fps>10)fail('INVALID_MEDIA_REQUEST');
  if((p.seed!==null&&(!Number.isSafeInteger(p.seed)||p.seed<0||p.seed>2147483647))||!Number.isSafeInteger(c.maxBytes)||c.maxBytes<128||c.maxBytes>16*1024*1024)fail('INVALID_MEDIA_REQUEST');
}
export function validateVideoCommand(c){exact(c,['projectId','commandId','type','expectedVersion','payload']);id(c.projectId);id(c.commandId);if(c.expectedVersion!==null)fail('INVALID_MEDIA_REQUEST');const p=c.payload;exact(p,['branchId','planId','revisionId','requirementIds','config',...(p.inputMode?['inputMode']:[])]);if(p.inputMode)validateMediaInputMode(p.inputMode);['branchId','planId','revisionId'].forEach(k=>id(p[k]));if(!Array.isArray(p.requirementIds)||!p.requirementIds.length||p.requirementIds.length>20||new Set(p.requirementIds).size!==p.requirementIds.length)fail('INVALID_MEDIA_REQUEST');p.requirementIds.forEach(x=>id(x));validateVideoConfig(p.config);return hash(canonical(c));}
export function validateVideoQuery(q){const f={videoBatches:['branchId'],videoBatch:['batchId'],videoTarget:['objectId'],videoBytes:['attemptId']}[q.type];keys(q,['projectId','type',...f,...(q.type==='videoBatches'?['metadataOnly']:[])],['projectId','type',...f],'INVALID_MEDIA_REQUEST');if(q.metadataOnly!==undefined&&typeof q.metadataOnly!=='boolean')fail('INVALID_MEDIA_REQUEST');id(q.projectId);f.forEach(k=>id(q[k]));}
function registered(db,objectId){return db.prepare("SELECT 1 FROM sqlite_master WHERE name='video_targets'").get()?db.prepare('SELECT * FROM video_targets WHERE object_id=?').get(objectId):null;}
const selection=(db,branchId,objectId)=>db.prepare('SELECT selection FROM branch_objects WHERE branch_id=? AND object_id=?').get(branchId,objectId)?.selection;
function currentInputs(db,request){for(const i of request.inputs)if(selection(db,request.branchId,i.objectId)!==i.revisionId||inputStatus(db,request.branchId,i.revisionId).length)fail('STALE_EXECUTION_INPUT',{objectId:i.objectId});}
export function executeVideo(db,c,author,save){
  const p=c.payload,plan=queryAV(db,{projectId:c.projectId,type:'avPlan',objectId:p.planId,branchId:p.branchId}),version=plan.versions.find(r=>r.revisionId===p.revisionId);
  if(!version||!p.inputMode&&plan.state.selection!==p.revisionId)fail('MEDIA_ADOPTED_PLAN_REQUIRED');
  const inputs=[{objectId:p.planId,revisionId:p.revisionId,role:'video-plan'},...version.inputs.map(i=>({objectId:i.objectId,revisionId:i.revisionId,role:'video-source'}))];
  if(!p.inputMode)currentInputs(db,{branchId:p.branchId,inputs});
  const requirements=p.requirementIds.map(rid=>{const r=version.proposal.requirements.find(r=>r.requirementId===rid);if(!r||r.medium!=='video'||r.targetType!=='shot')fail('MEDIA_REQUIREMENT_SCOPE');return r;});
  db.prepare('INSERT INTO video_batches VALUES (?,?,?)').run(c.commandId,p.branchId,canonical(p));
  const targets=[];
  for(const requirement of requirements){
    const objectId=newId(),request={schema:'video-request/v1',projectId:c.projectId,branchId:p.branchId,planId:p.planId,planRevisionId:p.revisionId,requirement,config:p.config,inputs,...mediaInputFor(db,p,'video',requirement,inputs,author?.actorId)};
    const requestHash=hash(canonical(request));
    db.prepare("INSERT INTO objects VALUES (?,?,'Document',?,NULL,?,1)").run(objectId,c.projectId,'视频：'+requirement.description.slice(0,60),plan.episodeId);
    const r=save(db,{...c,type:'createRevision',payload:{objectId,branchId:p.branchId,expectedHead:null,parentRevisionIds:[],content:{schema:'text/v1',text:canonical(request)},inputs}},author);
    db.prepare('INSERT INTO video_targets VALUES (?,?,?,?,?)').run(objectId,c.commandId,r.revisionId,canonical(request),requestHash);
    targets.push({objectId,revisionId:r.revisionId,requirementId:requirement.requirementId,requestHash});
  }
  return {batchId:c.commandId,targets,expectedCalls:targets.length,executionPermission:'none'};
}
export function validateVideoBinding(db,b,policy,s){const row=registered(db,b.documentId);if(!row){return;}return validateGeneratedBinding(db,b,policy,s,{row,responsibility:'video',currentInputs});}
export function videoSubmission(db,b){const r=registered(db,b.documentId);return shotSubmission(db,r);}
function manifestValue(output){let m;try{m=JSON.parse(output.text);}catch{fail('INVALID_MEDIA_MANIFEST');}exact(m,['schema','requestHash','requestId','remoteId','contentHash','mimeType','byteLength','width','height','durationMs','frameCount','fps','streams','provider','model','adapterVersion']);if(m.schema!=='video-result/v1'||m.mimeType!=='video/mp4')fail('INVALID_MEDIA_MANIFEST');id(m.requestId);if(typeof m.remoteId!=='string'||!/^[a-zA-Z0-9._-]{1,160}$/.test(m.remoteId))fail('INVALID_MEDIA_MANIFEST');digest(m.contentHash);digest(m.requestHash);return m;}
function requested(m,{config}){
  const p=config.parameters;
  if(config.provider!==wanProvider){
    if(m.width!==p.width||m.height!==p.height||m.fps!==p.fps||m.frameCount!==p.frameCount)fail('MEDIA_CONTENT_MISMATCH');
    return;
  }
  if(config.adapterVersion==='1'){
    if((p.ratio==='adaptive'?Math.min(m.width,m.height)<240:m.width!==m.height||m.width<480)||m.fps!==30||m.frameCount!==150||m.durationMs!==5000)fail('MEDIA_CONTENT_MISMATCH');
    return;
  }
  // Encoders round pixel dimensions to block boundaries. Reject a different
  // canvas, missing seconds or a low-resolution substitute.
  const edge=parseInt(p.resolution),area=m.width*m.height;
  if(Math.min(m.width,m.height)<240||area<edge**2*.9||area>edge**2*2.85||
      ![24,25,30].includes(m.fps)||m.frameCount!==p.duration*m.fps||m.durationMs!==p.duration*1000)fail('MEDIA_CONTENT_MISMATCH');
  if(p.ratio!=='adaptive'){
    const [w,h]=p.ratio.split(':').map(Number);
    if(Math.abs(m.width*h/(m.height*w)-1)>.05)fail('MEDIA_CONTENT_MISMATCH');
  }
}
export function receiveVideo(db,c,host,request){const target=registered(db,request.binding.documentId);if(!target){if(host.mediaBytes!==undefined)fail('MEDIA_TARGET_REQUIRED');return;}return receiveGeneratedMedia(db,c,host,{target,receiptTable:'video_receipts',reconcileCommand:'reconcileVideoSubmission',manifestValue,inspect:(bytes,config)=>inspectConfiguredVideo(bytes,config),validateRequested:requested});}
export function validateVideoRevision(db,p,actor){const target=registered(db,p.objectId);if(!target){return;}return validateGeneratedRevision(db,p,actor,{target,receiptTable:'video_receipts',toolId:'video-production',manifestValue,inspect:(bytes,config)=>inspectConfiguredVideo(bytes,config)});}
export function validateVideoReview(db,p){const t=registered(db,p.objectId);if(!t)return;const config=JSON.parse(t.request).config;return validateGeneratedReview(db,p,{manifestValue,inspect:bytes=>inspectConfiguredVideo(bytes,config)});}
export function queryVideo(db,q){
 if(q.type==='videoBatches'&&q.metadataOnly)return db.prepare('SELECT id FROM video_batches WHERE branch_id=? ORDER BY id').all(q.branchId).map(b=>({batchId:b.id,targets:db.prepare('SELECT object_id,batch_id,initial_revision_id,request FROM video_targets WHERE batch_id=? ORDER BY object_id').all(b.id).map(t=>({objectId:t.object_id,batchId:t.batch_id,initialRevisionId:t.initial_revision_id,request:JSON.parse(t.request),candidates:[]}))}));
  if(q.type==='videoBytes'){const r=db.prepare('SELECT * FROM video_receipts WHERE attempt_id=?').get(q.attemptId);if(!r)fail('MEDIA_NOT_FOUND');const bytes=readBytes(db,r.content_hash);inspectConfiguredVideo(bytes,JSON.parse(registered(db,r.object_id).request).config);return {manifest:JSON.parse(r.manifest),base64:bytes.toString('base64')};}
  if(q.type==='videoTarget'){
    const t=registered(db,q.objectId);if(!t)fail('MEDIA_NOT_FOUND');const r=JSON.parse(t.request),state=db.prepare('SELECT head,selection,preview,selection_version AS selectionVersion FROM branch_objects WHERE object_id=? AND branch_id=?').get(q.objectId,r.branchId);
    const candidates=db.prepare('SELECT payload FROM agent_candidates WHERE object_id=? ORDER BY id').all(q.objectId).map(c=>JSON.parse(c.payload));
    return {objectId:q.objectId,batchId:t.batch_id,initialRevisionId:t.initial_revision_id,request:r,requestHash:t.request_hash,state,candidates,reviews:db.prepare('SELECT d.id,d.revision_id AS revisionId,d.action,d.reason,d.actor_id AS actorId FROM decisions d JOIN approval_grants g ON g.id=d.grant_id JOIN events e ON e.command_id=g.used_command WHERE d.object_id=? AND d.branch_id=? ORDER BY e.sequence').all(q.objectId,r.branchId),receipts:db.prepare('SELECT manifest FROM video_receipts WHERE object_id=? ORDER BY attempt_id').all(q.objectId).map(x=>JSON.parse(x.manifest))};
  }
  const batch=row=>{if(!row)fail('MEDIA_NOT_FOUND');const p=JSON.parse(row.payload),targets=db.prepare('SELECT object_id FROM video_targets WHERE batch_id=? ORDER BY object_id').all(row.id).map(t=>queryVideo(db,{...q,type:'videoTarget',objectId:t.object_id}));return {batchId:row.id,...p,targets,expectedCalls:targets.length,authorizationStatus:targets.map(t=>({objectId:t.objectId,authorizationIds:db.prepare('SELECT id,payload FROM production_authorizations ORDER BY id').all().filter(a=>JSON.parse(a.payload).scope.documentIds.includes(t.objectId)).map(a=>a.id)})),executionPermission:'none'};};
  return q.type==='videoBatch'?batch(db.prepare('SELECT * FROM video_batches WHERE id=?').get(q.batchId)):db.prepare('SELECT * FROM video_batches WHERE branch_id=? ORDER BY id').all(q.branchId).map(batch);
}
export function validateVideoFacts(rows,projectId,bytesForHash){
  const bad=()=>fail('MEDIA_RELATION_MISMATCH');
  for(const e of rows.events.filter(e=>e.type==='createVideoBatch'))if(!(rows.video_batches??[]).some(b=>b.id===e.command_id))bad();
  for(const t of rows.video_targets??[])if(!(rows.video_batches??[]).some(b=>b.id===t.batch_id))bad();
  for(const batch of rows.video_batches??[]){const p=JSON.parse(batch.payload);validateVideoCommand({projectId,commandId:batch.id,type:'createVideoBatch',expectedVersion:null,payload:p});const receipt=JSON.parse(rows.receipts.find(r=>r.command_id===batch.id)?.result??'null');const targets=(rows.video_targets??[]).filter(t=>t.batch_id===batch.id);if(batch.branch_id!==p.branchId||receipt?.batchId!==batch.id||targets.length!==p.requirementIds.length||receipt.targets.length!==targets.length||!rows.events.some(e=>e.type==='createVideoBatch'&&e.command_id===batch.id))bad();for(const t of targets){const r=JSON.parse(t.request),rev=rows.revisions.find(x=>x.id===t.initial_revision_id);if(hash(t.request)!==t.request_hash||r.projectId!==projectId||r.branchId!==p.branchId||r.planId!==p.planId||r.planRevisionId!==p.revisionId||canonical(r.config)!==canonical(p.config)||canonical(r.inputMode??null)!==canonical(p.inputMode??null)||!p.requirementIds.includes(r.requirement.requirementId)||rev?.object_id!==t.object_id||!receipt.targets.some(x=>x.objectId===t.object_id&&x.revisionId===rev.id&&x.requestHash===t.request_hash))bad();if(bytesForHash){if(JSON.parse(bytesForHash(rev.content_hash)).text!==t.request)bad();const plan=rows.revisions.find(x=>x.id===r.planRevisionId&&x.object_id===r.planId);if(!plan)bad();const proposal=JSON.parse(JSON.parse(bytesForHash(plan.content_hash)).text);if(!proposal.requirements.some(x=>canonical(x)===canonical(r.requirement)))bad();const inputs=[{objectId:r.planId,revisionId:r.planRevisionId,role:'video-plan'},...JSON.parse(plan.inputs).map(i=>({objectId:i.objectId,revisionId:i.revisionId,role:'video-source'}))];if(canonical(inputs)!==canonical(r.inputs))bad();}}}
  for(const row of rows.video_receipts??[]){const m=manifestValue({text:row.manifest}),t=rows.video_targets.find(t=>t.object_id===row.object_id),d=rows.execution_dispatches.find(d=>d.attempt_id===row.attempt_id),event=rows.execution_dispatch_events.find(e=>e.command_id===row.command_id&&e.attempt_id===row.attempt_id&&e.kind==='observeControlledResult');if(!t||!d||!event||row.content_hash!==m.contentHash||m.requestId!==row.attempt_id||m.requestHash!==t.request_hash||JSON.parse(d.request).binding.documentId!==t.object_id||JSON.parse(event.payload).observation.output.text!==row.manifest)bad();const config=JSON.parse(t.request).config,observed=JSON.parse(event.payload).observation;
    if(canonical(JSON.parse(d.request).policy.executor)!==canonical({id:config.provider,version:config.adapterVersion,model:config.model})||observed.provenance.executorId!==m.provider||observed.provenance.model!==m.model||observed.provenance.adapterVersion!==m.adapterVersion||observed.provenance.cliVersion!==m.adapterVersion||observed.provenance.sessionId!==m.remoteId)bad();
    if(m.provider!==config.provider||m.model!==config.model||m.adapterVersion!==config.adapterVersion)bad();requested(m,{config});if(bytesForHash){const bytes=bytesForHash(m.contentHash),actual=inspectConfiguredVideo(bytes,config,{cache:false});if(hash(bytes)!==m.contentHash||Object.entries(actual).some(([k,v])=>canonical(m[k])!==canonical(v)))bad();}}
  for(const t of rows.video_targets??[]){if(!rows.objects.some(o=>o.id===t.object_id&&o.kind==='Document'&&o.project_id===projectId))bad();for(const r of rows.revisions.filter(r=>r.object_id===t.object_id&&r.id!==t.initial_revision_id))if(!(rows.agent_candidates??[]).some(c=>c.revision_id===r.id&&c.object_id===t.object_id))bad();}
  for(const t of rows.video_targets??[])for(const c of (rows.agent_candidates??[]).filter(c=>c.object_id===t.object_id)){const m=manifestValue(JSON.parse(c.payload).output);if(!(rows.video_receipts??[]).some(r=>r.object_id===t.object_id&&r.attempt_id===m.requestId&&r.manifest===canonical(m))||!rows.execution_attempts.some(a=>a.id===m.requestId&&a.candidate_id===c.id))bad();}
}

// This domain owns its registration/receipt interpretation and byte reader.
export function videoMaterialSource(){return materialSourcePort({taskUse:true,id:'generated-video',source:'generated',schemas:['video-result/v1'],tables:['video_targets','video_receipts'],targets:'video_targets',receipts:'video_receipts',receiptMode:'attempt',medium:'video',list:(q,branchId)=>q('videoBatches',{branchId}).flatMap(b=>b.targets),read:(q,m)=>q('videoBytes',{attemptId:m.manifest.requestId}),inspect:(_kind,bytes,material)=>inspectConfiguredVideo(bytes,material?.basis.config)});}

export function videoProductionPort(){return {id:'video',owns:(db,objectId)=>!!registered(db,objectId),binding:validateVideoBinding,submission:videoSubmission,receive:receiveVideo,revision:validateVideoRevision,review:validateVideoReview,reviewInputs:mediaReviewInputStatus};}
