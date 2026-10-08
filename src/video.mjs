import { inputStatus } from './revisions.mjs';
import { fail,keys,id,name,newId,canonical,hash } from './contracts.mjs';
import { readContent,readBytes,writeBytes } from './content-store.mjs';
import { inspectVideo } from './video-codec.mjs';
import { queryAV } from './audiovisual.mjs';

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
  exact(c,['provider','adapterVersion','model','strategy','parameters','maxBytes']);
  if(c.strategy!=='text-to-video')fail('UNSUPPORTED_VIDEO_STRATEGY');
  for(const k of ['provider','adapterVersion','model']){name(c[k]);if(!/^[a-zA-Z0-9._-]{1,80}$/.test(c[k]))fail('INVALID_MEDIA_REQUEST');}
  exact(c.parameters,['width','height','fps','frameCount','seed','outputFormat']);
  const p=c.parameters;
  if(p.outputFormat!=='mp4')fail('INVALID_MEDIA_REQUEST');
  for(const k of ['width','height'])if(!Number.isSafeInteger(p[k])||p[k]<2||p[k]>640||p[k]%2)fail('INVALID_MEDIA_REQUEST');
  if(!Number.isSafeInteger(p.fps)||p.fps<1||p.fps>30||!Number.isSafeInteger(p.frameCount)||p.frameCount<1||p.frameCount>300||p.frameCount/p.fps>10)fail('INVALID_MEDIA_REQUEST');
  if((p.seed!==null&&(!Number.isSafeInteger(p.seed)||p.seed<0||p.seed>2147483647))||!Number.isSafeInteger(c.maxBytes)||c.maxBytes<128||c.maxBytes>16*1024*1024)fail('INVALID_MEDIA_REQUEST');
}
export function validateVideoCommand(c){exact(c,['projectId','commandId','type','expectedVersion','payload']);id(c.projectId);id(c.commandId);if(c.expectedVersion!==null)fail('INVALID_MEDIA_REQUEST');const p=c.payload;exact(p,['branchId','planId','revisionId','requirementIds','config']);['branchId','planId','revisionId'].forEach(k=>id(p[k]));if(!Array.isArray(p.requirementIds)||!p.requirementIds.length||p.requirementIds.length>20||new Set(p.requirementIds).size!==p.requirementIds.length)fail('INVALID_MEDIA_REQUEST');p.requirementIds.forEach(x=>id(x));validateVideoConfig(p.config);return hash(canonical(c));}
export function validateVideoQuery(q){const f={videoBatches:['branchId'],videoBatch:['batchId'],videoTarget:['objectId'],videoBytes:['attemptId']}[q.type];exact(q,['projectId','type',...f]);id(q.projectId);f.forEach(k=>id(q[k]));}
function registered(db,objectId){return db.prepare("SELECT 1 FROM sqlite_master WHERE name='video_targets'").get()?db.prepare('SELECT * FROM video_targets WHERE object_id=?').get(objectId):null;}
const selection=(db,branchId,objectId)=>db.prepare('SELECT selection FROM branch_objects WHERE branch_id=? AND object_id=?').get(branchId,objectId)?.selection;
function currentInputs(db,request){for(const i of request.inputs)if(selection(db,request.branchId,i.objectId)!==i.revisionId||inputStatus(db,request.branchId,i.revisionId).length)fail('STALE_EXECUTION_INPUT',{objectId:i.objectId});}
export function executeVideo(db,c,author,save){
  const p=c.payload,plan=queryAV(db,{projectId:c.projectId,type:'avPlan',objectId:p.planId,branchId:p.branchId}),version=plan.versions.find(r=>r.revisionId===p.revisionId);
  if(!version||plan.state.selection!==p.revisionId)fail('MEDIA_ADOPTED_PLAN_REQUIRED');
  const inputs=[{objectId:p.planId,revisionId:p.revisionId,role:'video-plan'},...version.inputs.map(i=>({objectId:i.objectId,revisionId:i.revisionId,role:'video-source'}))];
  currentInputs(db,{branchId:p.branchId,inputs});
  const requirements=p.requirementIds.map(rid=>{const r=version.proposal.requirements.find(r=>r.requirementId===rid);if(!r||r.medium!=='video'||r.targetType!=='shot')fail('MEDIA_REQUIREMENT_SCOPE');return r;});
  db.prepare('INSERT INTO video_batches VALUES (?,?,?)').run(c.commandId,p.branchId,canonical(p));
  const targets=[];
  for(const requirement of requirements){
    const objectId=newId(),request={schema:'video-request/v1',projectId:c.projectId,branchId:p.branchId,planId:p.planId,planRevisionId:p.revisionId,requirement,config:p.config,inputs};
    const requestHash=hash(canonical(request));
    db.prepare("INSERT INTO objects VALUES (?,?,'Document',?,NULL,?,1)").run(objectId,c.projectId,'视频：'+requirement.description.slice(0,60),plan.episodeId);
    const r=save(db,{...c,type:'createRevision',payload:{objectId,branchId:p.branchId,expectedHead:null,parentRevisionIds:[],content:{schema:'text/v1',text:canonical(request)},inputs}},author);
    db.prepare('INSERT INTO video_targets VALUES (?,?,?,?,?)').run(objectId,c.commandId,r.revisionId,canonical(request),requestHash);
    targets.push({objectId,revisionId:r.revisionId,requirementId:requirement.requirementId,requestHash});
  }
  return {batchId:c.commandId,targets,expectedCalls:targets.length,executionPermission:'none'};
}
export function validateVideoBinding(db,b,policy,s){
  const row=registered(db,b.documentId);if(!row)return;
  const r=JSON.parse(row.request),config=r.config;
  if(!policy||policy.responsibility!=='video'||canonical(policy.executor)!==canonical({id:config.provider,version:config.adapterVersion,model:config.model}))fail('MEDIA_EXECUTOR_MISMATCH');
  if(b.branchId!==r.branchId||b.projectId!==r.projectId||b.toolId!=='video-production'||s.request.tools.text!==row.request)fail('MEDIA_INPUT_MISMATCH');
  const wanted=[{objectId:b.documentId,revisionId:b.expectedHead},...r.inputs];
  if(s.materials.length!==wanted.length||s.materials.some(m=>m.status!=='included'||m.representation.type!=='full'||!wanted.some(i=>i.objectId===m.reference.documentId&&i.revisionId===m.reference.revisionId)||m.baseline!==(m.reference.documentId===b.documentId?'exploration':'adopted')))fail('MEDIA_INPUT_MISMATCH');
  currentInputs(db,r);
}
export function videoSubmission(db,b){const r=registered(db,b.documentId);return r?{request:JSON.parse(r.request),requestHash:r.request_hash}:null;}
function manifestValue(output){let m;try{m=JSON.parse(output.text);}catch{fail('INVALID_MEDIA_MANIFEST');}exact(m,['schema','requestHash','requestId','remoteId','contentHash','mimeType','byteLength','width','height','durationMs','frameCount','fps','streams','provider','model','adapterVersion']);if(m.schema!=='video-result/v1'||m.mimeType!=='video/mp4')fail('INVALID_MEDIA_MANIFEST');id(m.requestId);if(typeof m.remoteId!=='string'||!/^[a-zA-Z0-9._-]{1,160}$/.test(m.remoteId))fail('INVALID_MEDIA_MANIFEST');digest(m.contentHash);digest(m.requestHash);return m;}
export function receiveVideo(db,c,host,request){
  const target=registered(db,request.binding.documentId);if(!target){if(host.mediaBytes!==undefined)fail('MEDIA_TARGET_REQUIRED');return;}
  const m=manifestValue(c.payload.output),r=JSON.parse(target.request),config=r.config;
  if(m.requestId!==c.payload.attemptId||m.requestHash!==target.request_hash||m.provider!==config.provider||m.model!==config.model||m.adapterVersion!==config.adapterVersion||c.payload.provenance.sessionId!==m.remoteId||c.payload.provenance.cliVersion!==config.adapterVersion||c.payload.provenance.adapterVersion!==config.adapterVersion)fail('MEDIA_PROVENANCE_MISMATCH');
  const remote=db.prepare('SELECT manifest FROM video_receipts WHERE attempt_id!=?').all(m.requestId).map(x=>JSON.parse(x.manifest));if(remote.some(x=>x.provider===m.provider&&x.remoteId===m.remoteId))fail('MEDIA_REMOTE_ID_CONFLICT');
  const reconciled=db.prepare("SELECT payload FROM execution_dispatch_events WHERE attempt_id=? AND kind='reconcileVideoSubmission' ORDER BY sequence DESC LIMIT 1").get(m.requestId);if(reconciled&&JSON.parse(reconciled.payload).remoteId!==m.remoteId)fail('MEDIA_PROVENANCE_MISMATCH');
  const old=db.prepare('SELECT * FROM video_receipts WHERE attempt_id=?').get(m.requestId);
  if(old&&old.manifest!==canonical(m))fail('EXECUTION_ARTIFACT_CONFLICT');
  const bytes=host.mediaBytes===undefined?readBytes(db,m.contentHash):Buffer.from(host.mediaBytes);
  const actual=inspectVideo(bytes,{maxBytes:config.maxBytes});
  if(hash(bytes)!==m.contentHash||Object.entries(actual).some(([k,v])=>canonical(m[k])!==canonical(v))||m.width!==config.parameters.width||m.height!==config.parameters.height||m.fps!==config.parameters.fps||m.frameCount!==config.parameters.frameCount)fail('MEDIA_CONTENT_MISMATCH');
  if(!old){if(c.type!=='observeControlledResult'||host.mediaBytes===undefined)fail('MEDIA_RECEIPT_REQUIRED');writeBytes(db,bytes);db.prepare('INSERT INTO video_receipts VALUES (?,?,?,?,?)').run(m.requestId,c.commandId,target.object_id,m.contentHash,canonical(m));}
}
export function validateVideoRevision(db,p,actor){
  const t=registered(db,p.objectId);if(!t)return;
  const m=manifestValue(p.content),receipt=db.prepare('SELECT * FROM video_receipts WHERE attempt_id=? AND object_id=?').get(m.requestId,p.objectId);
  if(actor?.kind!=='tool'||actor.toolId!=='video-production'||!receipt||receipt.manifest!==canonical(m)||!db.prepare('SELECT 1 FROM execution_deliveries WHERE attempt_id=? AND late=0').get(m.requestId))fail('MEDIA_RECEIPT_REQUIRED');
  if(JSON.parse(t.request).inputs.some(i=>!p.inputs.some(x=>x.objectId===i.objectId&&x.revisionId===i.revisionId)))fail('MEDIA_INPUT_MISMATCH');
  inspectVideo(readBytes(db,m.contentHash),{maxBytes:JSON.parse(t.request).config.maxBytes});
}
export function validateVideoReview(db,p){if(!registered(db,p.objectId))return;const candidate=db.prepare('SELECT 1 FROM agent_candidates WHERE object_id=? AND revision_id=?').get(p.objectId,p.revisionId);if(!candidate)fail('MEDIA_CANDIDATE_REQUIRED');const r=readContent(db,db.prepare('SELECT content_hash FROM revisions WHERE id=?').get(p.revisionId).content_hash),m=manifestValue(r);inspectVideo(readBytes(db,m.contentHash));}
export function queryVideo(db,q){
  if(q.type==='videoBytes'){const r=db.prepare('SELECT * FROM video_receipts WHERE attempt_id=?').get(q.attemptId);if(!r)fail('MEDIA_NOT_FOUND');const bytes=readBytes(db,r.content_hash);inspectVideo(bytes);return {manifest:JSON.parse(r.manifest),base64:bytes.toString('base64')};}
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
  for(const batch of rows.video_batches??[]){const p=JSON.parse(batch.payload);validateVideoCommand({projectId,commandId:batch.id,type:'createVideoBatch',expectedVersion:null,payload:p});const receipt=JSON.parse(rows.receipts.find(r=>r.command_id===batch.id)?.result??'null');const targets=(rows.video_targets??[]).filter(t=>t.batch_id===batch.id);if(batch.branch_id!==p.branchId||receipt?.batchId!==batch.id||targets.length!==p.requirementIds.length||receipt.targets.length!==targets.length||!rows.events.some(e=>e.type==='createVideoBatch'&&e.command_id===batch.id))bad();for(const t of targets){const r=JSON.parse(t.request),rev=rows.revisions.find(x=>x.id===t.initial_revision_id);if(hash(t.request)!==t.request_hash||r.projectId!==projectId||r.branchId!==p.branchId||r.planId!==p.planId||r.planRevisionId!==p.revisionId||canonical(r.config)!==canonical(p.config)||!p.requirementIds.includes(r.requirement.requirementId)||rev?.object_id!==t.object_id||!receipt.targets.some(x=>x.objectId===t.object_id&&x.revisionId===rev.id&&x.requestHash===t.request_hash))bad();if(bytesForHash){if(JSON.parse(bytesForHash(rev.content_hash)).text!==t.request)bad();const plan=rows.revisions.find(x=>x.id===r.planRevisionId&&x.object_id===r.planId);if(!plan)bad();const proposal=JSON.parse(JSON.parse(bytesForHash(plan.content_hash)).text);if(!proposal.requirements.some(x=>canonical(x)===canonical(r.requirement)))bad();const inputs=[{objectId:r.planId,revisionId:r.planRevisionId,role:'video-plan'},...JSON.parse(plan.inputs).map(i=>({objectId:i.objectId,revisionId:i.revisionId,role:'video-source'}))];if(canonical(inputs)!==canonical(r.inputs))bad();}}}
  for(const row of rows.video_receipts??[]){const m=manifestValue({text:row.manifest}),t=rows.video_targets.find(t=>t.object_id===row.object_id),d=rows.execution_dispatches.find(d=>d.attempt_id===row.attempt_id),event=rows.execution_dispatch_events.find(e=>e.command_id===row.command_id&&e.attempt_id===row.attempt_id&&e.kind==='observeControlledResult');if(!t||!d||!event||row.content_hash!==m.contentHash||m.requestId!==row.attempt_id||m.requestHash!==t.request_hash||JSON.parse(d.request).binding.documentId!==t.object_id||JSON.parse(event.payload).observation.output.text!==row.manifest)bad();const config=JSON.parse(t.request).config,observed=JSON.parse(event.payload).observation;
    if(canonical(JSON.parse(d.request).policy.executor)!==canonical({id:config.provider,version:config.adapterVersion,model:config.model})||observed.provenance.executorId!==m.provider||observed.provenance.model!==m.model||observed.provenance.adapterVersion!==m.adapterVersion||observed.provenance.cliVersion!==m.adapterVersion||observed.provenance.sessionId!==m.remoteId)bad();
    if(m.provider!==config.provider||m.model!==config.model||m.adapterVersion!==config.adapterVersion||m.width!==config.parameters.width||m.height!==config.parameters.height||m.fps!==config.parameters.fps||m.frameCount!==config.parameters.frameCount)bad();if(bytesForHash){const bytes=bytesForHash(m.contentHash),actual=inspectVideo(bytes,{maxBytes:config.maxBytes});if(hash(bytes)!==m.contentHash||Object.entries(actual).some(([k,v])=>canonical(m[k])!==canonical(v)))bad();}}
  for(const t of rows.video_targets??[]){if(!rows.objects.some(o=>o.id===t.object_id&&o.kind==='Document'&&o.project_id===projectId))bad();for(const r of rows.revisions.filter(r=>r.object_id===t.object_id&&r.id!==t.initial_revision_id))if(!(rows.agent_candidates??[]).some(c=>c.revision_id===r.id&&c.object_id===t.object_id))bad();}
  for(const t of rows.video_targets??[])for(const c of (rows.agent_candidates??[]).filter(c=>c.object_id===t.object_id)){const m=manifestValue(JSON.parse(c.payload).output);if(!(rows.video_receipts??[]).some(r=>r.object_id===t.object_id&&r.attempt_id===m.requestId&&r.manifest===canonical(m))||!rows.execution_attempts.some(a=>a.id===m.requestId&&a.candidate_id===c.id))bad();}
}
