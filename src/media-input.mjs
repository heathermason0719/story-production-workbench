import {validateVisual} from './shot-visual.mjs';
import {pickId,stopId} from './shot-take-plan.mjs';
import {takeSchemas,validateTakeCommand,executeTakeCommand,checkPhoto,checkTakeActive,checkTakeSources,assertStep,validateStep,validateTakePick,takeProgress} from './shot-take-records.mjs';
import {canonical,hash,keys,id,name,fail} from './contracts.mjs';
import {readContent,readBytes} from './content-store.mjs';
import {assertDocumentWritable} from './document-trash.mjs';
import {authorizeMemberAction} from './review.mjs';
import {authorizePersistentAgent} from './control.mjs';
import {materialSources} from './material-sources.mjs';
import {validateImageConfig} from './media.mjs';
import {validateVideoConfig} from './video.mjs';
import {validateAudioConfig} from './audio.mjs';

// These are typed relationships in the original immutable request journal.
// They do not own a task queue, a body, a global current pointer or human review.
export const mediaInputCommands=[...Object.values(takeSchemas),'recordMediaRequest','recordMediaUse','recordMediaStop','recordMediaGroup','recordMediaGroupStop'];
export const mediaInputQueries=['shotTakes','shotTake','mediaRequests','mediaRequest','mediaUses','mediaGroups','mediaGroup'];
export const mediaInputSchemas=[...Object.keys(takeSchemas),'media-work/v1','media-use/v1','media-stop/v1','media-operation-group/v1','media-operation-group-stop/v1'];
export const mediaInputEventType=s=>({...takeSchemas,'media-work/v1':'recordMediaRequest','media-use/v1':'recordMediaUse','media-stop/v1':'recordMediaStop','media-operation-group/v1':'recordMediaGroup','media-operation-group-stop/v1':'recordMediaGroupStop'}[s]);
const exact=(x,f)=>keys(x,f,f,'INVALID_MEDIA_INPUT');
const bad=()=>fail('MEDIA_INPUT_RELATION_MISMATCH');
const digest=h=>{if(typeof h!=='string'||! /^[a-f0-9]{64}$/.test(h))bad();};
export function validateMediaInputMode(m){exact(m,['schema','requestId']);if(m.schema!=='media-input/v1')bad();id(m.requestId);}
export function validateMediaAllowance(m){exact(m,['schema','requestId']);if(m.schema!=='media-authorization/v1')bad();id(m.requestId);}
function list(a,max=20){if(!Array.isArray(a)||!a.length||a.length>max||new Set(a).size!==a.length)fail('INVALID_MEDIA_INPUT');a.forEach(x=>id(x));}
function requestPayload(p){
 keys(p,['branchId','planId','planRevisionId','requirementIds','medium','selectionMode','reason','intent','config','limits','externalMaterialsAllowed','voiceAssignments','groupId'],['branchId','planId','planRevisionId','requirementIds','medium','selectionMode','reason','intent','config','limits','externalMaterialsAllowed'],'INVALID_MEDIA_INPUT');
 for(const k of ['branchId','planId','planRevisionId'])id(p[k]);list(p.requirementIds);if(!['image','video','audio'].includes(p.medium)||!['manual','automatic'].includes(p.selectionMode))bad();name(p.reason);
 if(typeof p.intent!=='string'||Buffer.byteLength(p.intent)>131072||canonical(JSON.parse(p.intent))!==p.intent||typeof p.externalMaterialsAllowed!=='boolean')bad();
 if(p.config===null){if(p.limits!==null)bad();}else{
  ({image:validateImageConfig,video:validateVideoConfig,audio:validateAudioConfig}[p.medium])(p.config);
  exact(p.limits,['maxCalls','maxConcurrent','maxInputBytes','maxOutputBytes','maxAmount']);const l=p.limits;
  if(!Number.isSafeInteger(l.maxCalls)||l.maxCalls<1||l.maxCalls>1000||!Number.isSafeInteger(l.maxConcurrent)||l.maxConcurrent<1||l.maxConcurrent>l.maxCalls||!Number.isSafeInteger(l.maxInputBytes)||l.maxInputBytes<1024||l.maxInputBytes>2097152||!Number.isSafeInteger(l.maxOutputBytes)||l.maxOutputBytes<1||l.maxOutputBytes>524288||l.maxAmount!==null)bad();
 }
 if(p.voiceAssignments!==undefined){if(p.medium!=='audio'||!Array.isArray(p.voiceAssignments)||p.voiceAssignments.length>p.requirementIds.length||new Set(p.voiceAssignments.map(v=>v.requirementId)).size!==p.voiceAssignments.length)bad();for(const v of p.voiceAssignments){exact(v,['requirementId','provider','model','voice']);id(v.requirementId);for(const k of ['provider','model','voice'])name(v[k]);if(!p.requirementIds.includes(v.requirementId)||!p.config||v.provider!==p.config.provider||v.model!==p.config.model||v.voice!==p.config.parameters.voice)bad();}}
 if(p.groupId!==undefined)id(p.groupId);
 const operation=JSON.parse(p.intent);if(operation.request){validateOperation(operation.request);checkOperationChild(operation.request,p,p.groupId??null);if(operation.groupId!==(p.groupId??null))bad();}else if(p.groupId)bad();
}
function validateOperation(r){
 const fields=['schema','medium','scopes','configuration','config','profileId','external','selectionMode','maxCalls','maxConcurrent','externalMaterialsAllowed','voiceAssignments','summary'];
 keys(r,[...fields,'visual','take'],fields,'INVALID_MEDIA_INPUT');
 if('take' in r){exact(r.take,['id','slot']);id(r.take.id);if(!Number.isSafeInteger(r.take.slot)||r.take.slot<0)bad();}
 if('visual' in r){if(!r.take)bad();validateVisual(r.visual,r.medium,r.config);}
 if(r.config?.provider==='bailian-wan'&&r.config.strategy!=='text-to-video'&&!r.visual)bad();
 if(r.schema!=='media-operation/v1'||!['image','video','audio'].includes(r.medium)||!['manual','automatic'].includes(r.selectionMode)||typeof r.external!=='boolean'||typeof r.externalMaterialsAllowed!=='boolean')bad();
 name(r.profileId);exact(r.configuration,['profileId','options']);if(r.configuration.profileId!==r.profileId||!r.configuration.options||typeof r.configuration.options!=='object'||Array.isArray(r.configuration.options))bad();
 ({image:validateImageConfig,video:validateVideoConfig,audio:validateAudioConfig}[r.medium])(r.config);
 if(!Array.isArray(r.scopes)||!r.scopes.length||r.scopes.length>20||new Set(r.scopes.map(s=>s.planId)).size!==r.scopes.length)bad();
 let count=0;for(const s of r.scopes){exact(s,['planId','planRevisionId','requirementIds','contentHash']);id(s.planId);id(s.planRevisionId);list(s.requirementIds);digest(s.contentHash);count+=s.requirementIds.length;}
 if(count>20||!Number.isSafeInteger(r.maxCalls)||r.maxCalls<count||r.maxCalls>20||!Number.isSafeInteger(r.maxConcurrent)||r.maxConcurrent<1||r.maxConcurrent>Math.min(4,r.maxCalls))bad();
 if(!Array.isArray(r.voiceAssignments)||new Set(r.voiceAssignments.map(v=>v.requirementId)).size!==r.voiceAssignments.length)bad();for(const v of r.voiceAssignments){exact(v,['requirementId','voice']);id(v.requirementId);name(v.voice);if(r.medium!=='audio'||!r.scopes.some(s=>s.requirementIds.includes(v.requirementId))||v.voice!==r.config.parameters.voice)bad();}
 if(Buffer.byteLength(canonical(r))>131072)bad();
}
function checkOperationChild(r,p,groupId){
 const scope=r.scopes.find(s=>s.planId===p.planId&&s.planRevisionId===p.planRevisionId);if(!scope||canonical(scope.requirementIds)!==canonical(p.requirementIds)||r.medium!==p.medium||r.selectionMode!==p.selectionMode||r.externalMaterialsAllowed!==p.externalMaterialsAllowed||canonical(r.config)!==canonical(p.config))bad();
 if((r.scopes.length>1)!==!!groupId||canonical(p.limits)!==canonical({maxCalls:groupId?p.requirementIds.length:r.maxCalls,maxConcurrent:Math.min(r.maxConcurrent,groupId?p.requirementIds.length:r.maxCalls),maxInputBytes:2097152,maxOutputBytes:16384,maxAmount:null}))bad();
 const voices=r.voiceAssignments.filter(v=>p.requirementIds.includes(v.requirementId)).map(v=>({...v,provider:r.config.provider,model:r.config.model}));if(canonical(p.voiceAssignments??[])!==canonical(voices))bad();
}
function groupPayload(p){exact(p,['branchId','request','children']);id(p.branchId);validateOperation(p.request);if(p.request.scopes.length<2||!Array.isArray(p.children)||p.children.length!==p.request.scopes.length||new Set(p.children.map(c=>c.requestId)).size!==p.children.length)bad();for(const [i,c]of p.children.entries()){exact(c,['requestId','scope']);id(c.requestId);if(canonical(c.scope)!==canonical(p.request.scopes[i]))bad();}}
export function validateMediaInputCommand(c){
 exact(c,['projectId','commandId','type','expectedVersion','payload']);id(c.projectId);id(c.commandId);if(c.expectedVersion!==null)bad();const p=c.payload;
 if(Object.values(takeSchemas).includes(c.type))validateTakeCommand(c,(medium,config)=>({image:validateImageConfig,video:validateVideoConfig,audio:validateAudioConfig}[medium])(config));
 else if(c.type==='recordMediaRequest')requestPayload(p);
 else if(c.type==='recordMediaGroup')groupPayload(p);
 else if(c.type==='recordMediaGroupStop'){keys(p,['branchId','requestId','reason','mode','objectIds'],['branchId','requestId','reason','mode'],'INVALID_MEDIA_INPUT');id(p.branchId);id(p.requestId);name(p.reason);if(!['stop','takeover'].includes(p.mode))bad();if(p.objectIds!=null)list(p.objectIds);}
 else if(c.type==='recordMediaStop'){keys(p,['branchId','requestId','objectIds','reason','mode'],['branchId','requestId','objectIds','reason'],'INVALID_MEDIA_INPUT');id(p.branchId);id(p.requestId);name(p.reason);if(p.objectIds!==null)list(p.objectIds);if(p.mode!==undefined&&!['stop','takeover'].includes(p.mode))bad();}
 else if(c.type==='recordMediaUse'){exact(p,['branchId','requestId','objectId','revisionId','expectedUseId','origin','reason','candidateId','authorizationId']);for(const k of ['branchId','requestId','objectId','revisionId'])id(p[k]);for(const k of ['expectedUseId','candidateId','authorizationId'])if(p[k]!==null)id(p[k]);name(p.reason);if(!['human','automatic'].includes(p.origin)||(p.origin==='human'?(p.candidateId!==null||p.authorizationId!==null):(!p.candidateId||!p.authorizationId)))bad();}
 else bad();return hash(canonical(c));
}
export function validateMediaInputQuery(q){const f=['mediaRequest','mediaGroup','shotTake'].includes(q.type)?['requestId']:['branchId'];exact(q,['projectId','type',...f]);id(q.projectId);f.forEach(k=>id(q[k]));}
function records(db){return db.prepare('SELECT r.*,e.sequence FROM creation_requests r JOIN events e ON e.command_id=r.id ORDER BY e.sequence').all().flatMap(r=>{const intent=JSON.parse(r.intent);return mediaInputSchemas.includes(intent.schema)?[{requestId:r.id,branchId:r.branch_id,actorId:r.actor_id,intent}]:[];});}
function work(db,requestId,schema='media-work/v1'){const row=db.prepare('SELECT * FROM creation_requests WHERE id=?').get(requestId),intent=row&&JSON.parse(row.intent);if(intent?.schema!==schema)fail('MEDIA_REQUEST_NOT_FOUND');return {requestId:row.id,branchId:row.branch_id,actorId:row.actor_id,intent};}
export function queryMediaInput(db,q){
 if(q.type==='shotTake')return takeProgress(db,q.requestId);
 if(q.type==='shotTakes')return db.prepare(`SELECT r.* FROM creation_requests r JOIN events e ON e.command_id=r.id
   WHERE r.branch_id=? AND e.type='recordShotTake' ORDER BY e.sequence`).all(q.branchId)
   .map(r=>({requestId:r.id,branchId:r.branch_id,actorId:r.actor_id,intent:JSON.parse(r.intent)}));
 const all=records(db);
 if(q.type==='mediaRequests')return all.filter(r=>r.branchId===q.branchId&&r.intent.schema==='media-work/v1');if(q.type==='mediaUses')return all.filter(r=>r.branchId===q.branchId&&r.intent.schema==='media-use/v1');if(q.type==='mediaGroups')return all.filter(r=>r.branchId===q.branchId&&r.intent.schema==='media-operation-group/v1');const group=q.type==='mediaGroup',r=work(db,q.requestId,group?'media-operation-group/v1':'media-work/v1');return {...r,...(!group?{uses:all.filter(x=>x.intent.schema==='media-use/v1'&&x.intent.requestId===r.requestId)}:{}),stops:all.filter(x=>x.intent.schema===(group?'media-operation-group-stop/v1':'media-stop/v1')&&x.intent.requestId===r.requestId)};}
function closure(revisionFor,contentFor,planId,planRevisionId,projectId,objectFor){
 const found=new Map(),visit=(objectId,revisionId)=>{const previous=found.get(objectId);if(previous){if(previous.revisionId!==revisionId)fail('MEDIA_INPUT_AMBIGUOUS');return;}const r=revisionFor(revisionId),o=objectFor(objectId);if(!r||r.object_id!==objectId||o?.project_id!==projectId)bad();const entry={objectId,revisionId,contentHash:r.content_hash};found.set(objectId,entry);if(contentFor){const bytes=contentFor(r.content_hash);if(hash(bytes)!==r.content_hash)bad();const c=JSON.parse(bytes);if(c.schema!=='text/v1'||typeof c.text!=='string')bad();}for(const i of JSON.parse(r.inputs))visit(i.objectId,i.revisionId);};visit(planId,planRevisionId);return [...found.values()];
}
function capture(db,p,projectId){const plan=db.prepare('SELECT * FROM revisions WHERE id=? AND object_id=?').get(p.planRevisionId,p.planId);if(!plan||!db.prepare('SELECT 1 FROM av_documents WHERE object_id=?').get(p.planId))fail('MEDIA_REQUIREMENT_SCOPE');const proposal=JSON.parse(readContent(db,plan.content_hash).text),requirements=p.requirementIds.map(rid=>{const r=proposal.requirements.find(r=>r.requirementId===rid&&r.medium===p.medium);if(!r)fail('MEDIA_REQUIREMENT_SCOPE');return r;});for(const v of p.voiceAssignments??[]){const req=requirements.find(r=>r.requirementId===v.requirementId),cue=proposal.cues.find(c=>c.cueId===req?.targetId);if(req?.targetType!=='cue'||!cue?.voice||!['dialogue','narration'].includes(cue.kind))fail('AUDIO_CUE_SCOPE');}
 return {inputs:closure(id=>db.prepare('SELECT * FROM revisions WHERE id=?').get(id),h=>readBytes(db,h),p.planId,p.planRevisionId,projectId,id=>db.prepare('SELECT * FROM objects WHERE id=?').get(id)),requirements};}
function stopped(db,requestId,objectId){const groupId=work(db,requestId).intent.groupId;return records(db).some(r=>(r.intent.schema==='media-stop/v1'&&r.intent.requestId===requestId||groupId&&r.intent.schema==='media-operation-group-stop/v1'&&r.intent.requestId===groupId)&&(r.intent.objectIds==null||objectId&&r.intent.objectIds.includes(objectId)));}
function sameScope(b,p){return !!b&&b.branchId===p.branchId&&b.planId===p.planId&&b.planRevisionId===p.planRevisionId&&p.requirements.some(r=>canonical(r)===canonical(b.requirement));}
function groupTarget(g,b){return !!b&&b.branchId===g.branchId&&b.requirement.medium===g.request.medium&&g.request.scopes.some(s=>s.planId===b.planId&&s.planRevisionId===b.planRevisionId&&s.requirementIds.includes(b.requirement.requirementId));}
function liveReference(db,branchId,ref){assertDocumentWritable(db,ref.objectId);const state=db.prepare('SELECT selection,locked FROM branch_objects WHERE branch_id=? AND object_id=?').get(branchId,ref.objectId);if(state?.locked&&state.selection!==ref.revisionId)fail('SELECTION_LOCKED');const decision=db.prepare("SELECT d.action FROM decisions d JOIN approval_grants g ON g.id=d.grant_id JOIN events e ON e.command_id=g.used_command WHERE d.branch_id=? AND d.object_id=? AND d.revision_id=? AND d.action IN ('approveRevision','rejectRevision') ORDER BY e.sequence DESC LIMIT 1").get(branchId,ref.objectId,ref.revisionId);if(decision?.action==='rejectRevision')fail('MEDIA_INPUT_REJECTED');}
function checkImage(db,branchId,ref,config,active=true){
 checkPhoto(ref,branchId,config,{
  photo:imageId=>db.prepare('SELECT * FROM visual_prep_records WHERE id=?').get(imageId),
  candidate:ref=>{if(active)liveReference(db,branchId,ref);return material(db,ref.objectId,ref.revisionId);}
 });
}
export function requireMediaInputs(db,b,{objectId=null,active=true,authorId=null}={}){
 if(!b.inputMode)return null;validateMediaInputMode(b.inputMode);const r=work(db,b.inputMode.requestId),p=r.intent;if(p.branchId!==b.branchId||p.planId!==b.planId||p.planRevisionId!==b.planRevisionId||p.medium!==b.requirement.medium||!p.requirements.some(x=>canonical(x)===canonical(b.requirement)))fail('MEDIA_REQUIREMENT_SCOPE');if(authorId&&authorId!==r.actorId)fail('ACTION_NOT_ALLOWED');
 if(active){authorizeMemberAction(db,r.actorId,'edit');if(stopped(db,r.requestId,objectId))fail('MEDIA_REQUEST_STOPPED');}
 for(const i of b.inputs){const fixed=p.inputs.find(x=>x.objectId===i.objectId&&x.revisionId===i.revisionId);if(!fixed)fail('MEDIA_INPUT_MISMATCH');const row=db.prepare('SELECT * FROM revisions WHERE id=? AND object_id=?').get(i.revisionId,i.objectId);if(row?.content_hash!==fixed.contentHash||hash(readBytes(db,fixed.contentHash))!==fixed.contentHash)bad();}
 for(const i of p.inputs){if(db.prepare('SELECT content_hash FROM revisions WHERE id=? AND object_id=?').get(i.revisionId,i.objectId)?.content_hash!==i.contentHash)bad();if(hash(readBytes(db,i.contentHash))!==i.contentHash)bad();if(active)liveReference(db,b.branchId,i);}
 const operation=JSON.parse(p.intent).request;
 if(active&&operation?.take)checkTakeActive(db,operation.take.id,p.branchId,r.actorId);
 if(operation?.visual){
  if(b.visual&&b.config&&canonical(operation.visual)!==canonical(b.visual))bad();
  for(const item of operation.visual.images)checkImage(db,p.branchId,item.ref,p.config,active);
 }
 if(b.config&&canonical(p.config)!==canonical(b.config))fail('MEDIA_EXECUTOR_MISMATCH');return r;
}
export function mediaInputFor(db,p,medium,requirement,inputs,authorId){if(!p.inputMode)return {};if(!authorId)fail('TRUSTED_HUMAN_EDIT_REQUIRED');const b={projectId:p.projectId,branchId:p.branchId,planId:p.planId,planRevisionId:p.revisionId??p.planRevisionId,requirement,inputs,inputMode:p.inputMode,...(p.config?{config:p.config}:{})};const r=requireMediaInputs(db,b,{authorId});if(r.intent.medium!==medium)fail('MEDIA_REQUIREMENT_SCOPE');const assignment=r.intent.voiceAssignments?.find(v=>v.requirementId===requirement.requirementId);const visual=JSON.parse(r.intent.intent).request?.visual;return {inputMode:p.inputMode,...(visual?{visual}:{}),...(assignment?{voiceAssignment:assignment}: {})};}
function material(db,objectId,revisionId){const sources=materialSources(),rows=Object.fromEntries([...sources.tables,'agent_candidates'].map(t=>[t,db.prepare('SELECT * FROM '+t).all()])),revision=db.prepare('SELECT * FROM revisions WHERE id=? AND object_id=?').get(revisionId,objectId);if(!revision)fail('REVISION_NOT_FOUND');const reference={objectId,revisionId,contentHash:revision.content_hash},a={rows,revision:id=>db.prepare('SELECT * FROM revisions WHERE id=?').get(id),object:id=>db.prepare('SELECT * FROM objects WHERE id=?').get(id),content:h=>readContent(db,h)},m=sources.resolve(a,reference,db.prepare('SELECT id FROM projects').get().id);sources.read(db,m);return m;}
function registeredTarget(db,objectId){for(const table of ['image_targets','video_targets','audio_targets','local_image_targets','local_audio_targets','reused_media_targets']){const t=db.prepare('SELECT * FROM '+table+' WHERE object_id=?').get(objectId);if(t)return {...t,basis:JSON.parse(t.request??t.basis)};}return null;}
export function checkMediaAllowance(db,p,actorId){if(!p.media){for(const objectId of p.scope.documentIds)if(registeredTarget(db,objectId)?.basis.inputMode)fail('MEDIA_AUTHORIZATION_REQUIRED');return;}
 validateMediaAllowance(p.media);const r=work(db,p.media.requestId),f=r.intent;if(db.prepare('SELECT payload FROM production_authorizations').all().some(a=>JSON.parse(a.payload).media?.requestId===r.requestId))fail('MEDIA_AUTHORIZATION_EXISTS');if(f.config&&!['fake-image','fake-video','fake-audio'].includes(f.config.provider)&&!f.externalMaterialsAllowed)fail('MEDIA_EXTERNAL_MATERIALS_NOT_ALLOWED');if(actorId&&r.actorId!==actorId)fail('ACTION_NOT_ALLOWED');if(!f.config||p.scope.branchId!==f.branchId||p.scope.responsibility!==f.medium||canonical(p.executor)!==canonical({id:f.config.provider,version:f.config.adapterVersion,model:f.config.model})||canonical(p.limits)!==canonical(f.limits)||p.derivation!=='none'||p.creation)fail('MEDIA_AUTHORIZATION_MISMATCH');
 const wanted=new Map();for(const objectId of p.scope.documentIds){const t=registeredTarget(db,objectId);if(!t||t.basis.inputMode?.requestId!==r.requestId)fail('MEDIA_AUTHORIZATION_MISMATCH');requireMediaInputs(db,t.basis,{objectId});const head=db.prepare('SELECT head FROM branch_objects WHERE branch_id=? AND object_id=?').get(f.branchId,objectId)?.head;wanted.set(objectId,head);for(const i of t.basis.inputs)wanted.set(i.objectId,i.revisionId);}
 if(p.materials.length!==wanted.size||p.materials.some(m=>m.descendants!==false||wanted.get(m.documentId)!==m.revisionId))fail('AUTHORIZATION_MATERIAL_SCOPE');
}
export function checkMediaExecution(db,authorization,b){const t=registeredTarget(db,b.documentId);if(!t?.basis.inputMode){if(authorization.media)fail('MEDIA_AUTHORIZATION_MISMATCH');return;}if(authorization.media?.requestId!==t.basis.inputMode.requestId)fail('MEDIA_AUTHORIZATION_REQUIRED');requireMediaInputs(db,t.basis,{objectId:b.documentId});}
// Called inside the original reservation transaction. Several child requests
// consume one frozen operation allowance even across hosts or processes.
export function checkMediaGroupReservation(db,authorization){
 if(!authorization.media)return;const r=work(db,authorization.media.requestId);if(!r.intent.groupId)return;
 const g=work(db,r.intent.groupId,'media-operation-group/v1');if(stopped(db,r.requestId))fail('MEDIA_REQUEST_STOPPED');
 const ids=new Set(g.intent.children.map(c=>c.requestId)),dispatches=db.prepare('SELECT d.status,a.payload FROM execution_dispatches d JOIN production_authorizations a ON a.id=d.authorization_id').all().filter(d=>ids.has(JSON.parse(d.payload).media?.requestId));
 if(dispatches.length>=g.intent.request.maxCalls)fail('CALL_CAP_EXHAUSTED');if(dispatches.filter(d=>['reserved','submitted','unknown','cancel_requested'].includes(d.status)).length>=g.intent.request.maxConcurrent)fail('CONCURRENCY_CAP_EXHAUSTED');
}
// Appending a receipt can change this operation's request, never the original
// target's exact plan, requirement, voice, placement or inputs.
export function retainMediaTargetBasis(original,next){
 if(!original)fail('MEDIA_REQUIREMENT_SCOPE');const before=JSON.parse(original),strip=b=>{const {inputMode,...rest}=b;return rest;};
 if(canonical(before)===canonical(next))return before;
 if(!next.inputMode||canonical(strip(before))!==canonical(strip(next)))fail('MEDIA_REQUIREMENT_SCOPE');return before;
}
const receiptBasis=m=>({...m.basis,...(m.manifest.inputMode?{inputMode:m.manifest.inputMode}:{})});
export function mediaReviewInputStatus(db,p){
 const t=registeredTarget(db,p.objectId);if(!t)return null;const m=material(db,p.objectId,p.revisionId),basis=receiptBasis(m);if(!basis.inputMode)return null;
 const r=requireMediaInputs(db,basis,{active:false});return r.intent.inputs.flatMap(ref=>{try{liveReference(db,p.branchId,ref);return [];}catch(error){if(!['DOCUMENT_TRASHED','SELECTION_LOCKED','MEDIA_INPUT_REJECTED'].includes(error.code))throw error;return [{objectId:ref.objectId,revisionId:ref.revisionId,reason:error.code}];}});
}
export function executeMediaInput(db,c,author){
 if(author?.kind!=='human')fail('TRUSTED_HUMAN_EDIT_REQUIRED');const p=c.payload;let intent,result;
 if(Object.values(takeSchemas).includes(c.type)){
  intent=executeTakeCommand(db,c,author,shot=>{
   const medium=shot.imageId?'image':'video';
   const frozen=capture(db,{...shot,requirementIds:[shot.imageId??shot.videoId],medium},c.projectId);
   if(frozen.inputs[0].contentHash!==shot.contentHash)bad();
   for(const input of frozen.inputs)liveReference(db,p.branchId,input);
  },(ref,config)=>checkImage(db,p.branchId,ref,config));
  result={requestId:c.commandId};
 }else if(c.type==='recordMediaGroup'){
  const claimed=new Set(records(db).filter(r=>r.intent.schema==='media-operation-group/v1').flatMap(r=>r.intent.children.map(c=>c.requestId)));
  if(p.children.some(child=>child.requestId===c.commandId||claimed.has(child.requestId)||db.prepare('SELECT 1 FROM creation_requests WHERE id=?').get(child.requestId)))bad();
  for(const scope of p.request.scopes){const captured=capture(db,{...scope,branchId:p.branchId,medium:p.request.medium},c.projectId);if(captured.inputs[0].contentHash!==scope.contentHash)bad();for(const i of captured.inputs)liveReference(db,p.branchId,i);}
  intent={schema:'media-operation-group/v1',...p};result={requestId:c.commandId};
 }else if(c.type==='recordMediaGroupStop'){
  const g=work(db,p.requestId,'media-operation-group/v1');if(g.actorId!==author.actorId||g.branchId!==p.branchId)fail('ACTION_NOT_ALLOWED');if(p.objectIds?.some(id=>!groupTarget(g.intent,registeredTarget(db,id)?.basis)))fail('MEDIA_REQUIREMENT_SCOPE');intent={schema:'media-operation-group-stop/v1',...p};result={requestId:c.commandId,mediaRequestId:p.requestId,status:'stopped'};
 }else if(c.type==='recordMediaRequest'){
  const operation=JSON.parse(p.intent);
  if(operation.request?.take)validateStep(db,operation.request,c,author.actorId);
  for(const item of operation.request?.visual?.images??[])checkImage(db,p.branchId,item.ref,p.config);
  if(p.groupId){const g=work(db,p.groupId,'media-operation-group/v1');if(g.actorId!==author.actorId||g.branchId!==p.branchId)fail('ACTION_NOT_ALLOWED');if(!g.intent.children.some(child=>child.requestId===c.commandId&&child.scope.planId===p.planId&&child.scope.planRevisionId===p.planRevisionId&&canonical(child.scope.requirementIds)===canonical(p.requirementIds))||canonical(operation.request)!==canonical(g.intent.request))bad();if(queryMediaInput(db,{type:'mediaGroup',requestId:p.groupId}).stops.some(s=>s.intent.objectIds==null))fail('MEDIA_REQUEST_STOPPED');}
  const captured=capture(db,p,c.projectId);if(operation.request&&captured.inputs[0].contentHash!==operation.request.scopes.find(s=>s.planId===p.planId).contentHash)bad();for(const i of captured.inputs)liveReference(db,p.branchId,i);intent={schema:'media-work/v1',...p,...captured};result={requestId:c.commandId,inputMode:{schema:'media-input/v1',requestId:c.commandId}};
 }
 else{const r=work(db,p.requestId);if(r.actorId!==author.actorId||r.branchId!==p.branchId)fail('ACTION_NOT_ALLOWED');
  if(c.type==='recordMediaStop'){if(p.objectIds)for(const objectId of p.objectIds)if(!sameScope(registeredTarget(db,objectId)?.basis,r.intent))fail('MEDIA_REQUIREMENT_SCOPE');intent={schema:'media-stop/v1',...p};result={requestId:c.commandId,mediaRequestId:p.requestId,status:'stopped'};}
  else{const usedAt=Date.now(),m=material(db,p.objectId,p.revisionId),basis=receiptBasis(m);requireMediaInputs(db,basis,{active:false});
   const op=JSON.parse(r.intent.intent).request;
   if(op?.take)validateTakePick(db,op,c,author.actorId,basis);
   if(p.origin==='automatic'&&basis.inputMode?.requestId!==r.requestId)fail('MEDIA_CANDIDATE_MISMATCH');
   // A human can choose an older readable candidate for exactly this scope.
   // Its producer/configuration remains the origin, while this request supplies
   // the current use permission and stop state.
   const {config:originConfig,...useBasis}=basis;requireMediaInputs(db,{...useBasis,inputMode:{schema:'media-input/v1',requestId:r.requestId}},{objectId:p.objectId,authorId:author.actorId});liveReference(db,p.branchId,m.reference);
   const previous=records(db).filter(x=>x.intent.schema==='media-use/v1'&&x.intent.requestId===p.requestId&&x.intent.requirementId===m.basis.requirement.requirementId).at(-1);if((previous?.requestId??null)!==p.expectedUseId)fail('MEDIA_USE_CONFLICT');
   if(p.origin==='automatic'){const candidateRow=db.prepare('SELECT payload FROM agent_candidates WHERE id=?').get(p.candidateId),candidate=candidateRow&&JSON.parse(candidateRow.payload),a=db.prepare('SELECT payload FROM production_authorizations WHERE id=?').get(p.authorizationId),authorization=a&&JSON.parse(a.payload);if(r.intent.selectionMode!=='automatic'||candidate?.status!=='accepted'||candidate.revisionId!==p.revisionId||candidate.binding.documentId!==p.objectId||candidate.basis.policy?.authorizationId!==p.authorizationId||authorization?.media?.requestId!==p.requestId)fail('MEDIA_CANDIDATE_MISMATCH');if(db.prepare('SELECT head FROM branch_objects WHERE branch_id=? AND object_id=?').get(p.branchId,p.objectId)?.head!==p.revisionId)fail('MEDIA_USE_CONFLICT');const snapshot=JSON.parse(db.prepare('SELECT payload FROM context_snapshots WHERE id=?').get(candidate.binding.snapshotId).payload);authorizePersistentAgent(db,candidate.basis.policy,candidate.binding,snapshot,'readContext');}
   intent={schema:'media-use/v1',...p,usedAt,requirementId:m.basis.requirement.requirementId,medium:m.basis.requirement.medium,contentHash:m.reference.contentHash,source:{sourceId:m.sourceId,requestId:basis.inputMode?.requestId??null,receiptId:m.manifest.receiptId??m.manifest.requestId,contentHash:m.manifest.contentHash}};result={requestId:c.commandId,useId:c.commandId,mediaRequestId:p.requestId,objectId:p.objectId,revisionId:p.revisionId};
  }
 }
 db.prepare('INSERT INTO creation_requests VALUES (?,?,?,?)').run(c.commandId,p.branchId,author.actorId,canonical(intent));return result;
}

// Independent historical verifier: rebuild closure from immutable revisions and
// original receipts/events, never from current heads or current selections.
export function validateMediaInputFacts(rows,projectId,bytesForHash){
 const all=(rows.creation_requests??[]).map(r=>({...r,intent:JSON.parse(r.intent)})),typed=all.filter(r=>mediaInputSchemas.includes(r.intent.schema));
 const seq=id=>rows.events.find(e=>e.command_id===id)?.sequence,rev=id=>rows.revisions.find(r=>r.id===id),object=id=>rows.objects.find(o=>o.id===id),sources=materialSources();
 const works=new Map(typed.filter(r=>r.intent.schema==='media-work/v1').map(r=>[r.id,r])),groups=new Map(typed.filter(r=>r.intent.schema==='media-operation-group/v1').map(r=>[r.id,r]));
 const targets=['image_targets','video_targets','audio_targets','local_image_targets','local_audio_targets','reused_media_targets'].flatMap(table=>(rows[table]??[]).map(t=>({...t,table,basis:JSON.parse(t.request??t.basis)})));
 const target=id=>targets.find(t=>t.object_id===id),controls=(rows.control_records??[]).map(r=>({...r,p:JSON.parse(r.payload),actor:JSON.parse(r.actor)}));
 const order=d=>seq(rows.approval_grants.find(g=>g.id===d.grant_id)?.used_command);
 const beforeStop=(w,objectId,boundary)=>typed.some(r=>seq(r.id)<boundary&&(r.intent.schema==='media-stop/v1'&&r.intent.requestId===w.id||w.intent.groupId&&r.intent.schema==='media-operation-group-stop/v1'&&r.intent.requestId===w.intent.groupId)&&(r.intent.objectIds==null||objectId&&r.intent.objectIds.includes(objectId)));
 function referenceAt(branchId,ref,boundary){
  const decisions=(rows.decisions??[]).filter(d=>d.branch_id===branchId&&d.object_id===ref.objectId&&d.revision_id===ref.revisionId&&['approveRevision','rejectRevision'].includes(d.action)&&order(d)<boundary).sort((a,b)=>order(a)-order(b));
  if(decisions.at(-1)?.action==='rejectRevision')bad();
  const selected=(rows.selection_history??[]).filter(h=>h.branch_id===branchId&&h.object_id===ref.objectId&&order(rows.decisions.find(d=>d.id===h.decision_id))<boundary).sort((a,b)=>a.version-b.version).at(-1);
  const inherited=JSON.parse(rows.branches.find(b=>b.id===branchId)?.baseline??'[]').find(x=>x.object_id===ref.objectId),locked=selected?.locked??inherited?.locked,selection=selected?selected.revision_id:inherited?.selection;
  if(locked&&selection!==ref.revisionId)bad();
  if(rows.events.filter(e=>e.subject_id===ref.objectId&&['trashDocument','restoreDocument'].includes(e.type)&&e.sequence<boundary).sort((a,b)=>a.sequence-b.sequence).at(-1)?.type==='trashDocument')bad();
 }
 function editAt(actorId,boundary){const p=controls.filter(c=>c.kind==='setMemberPermissions'&&c.p.actorId===actorId&&seq(c.id)<boundary).sort((a,b)=>a.sequence-b.sequence).at(-1);if(p&&!p.p.actions.includes('edit'))bad();}
 function basisWork(b,w,{configuration=true}={}){
  const p=w?.intent;if(!p||!sameScope(b,p)||p.medium!==b.requirement.medium||b.inputs.some(i=>!p.inputs.some(x=>x.objectId===i.objectId&&x.revisionId===i.revisionId)))bad();
  if(configuration&&canonical(b.visual??null)!==canonical(JSON.parse(p.intent).request?.visual??null))bad();
  if(configuration&&(b.config&&canonical(b.config)!==canonical(p.config)||canonical(b.voiceAssignment??null)!==canonical(p.voiceAssignments?.find(v=>v.requirementId===b.requirement.requirementId)??null)))bad();
 }
 function verifyJournal(r,payload,result){
  const type=mediaInputEventType(r.intent.schema),command={projectId,commandId:r.id,type,expectedVersion:null,payload},fingerprint=validateMediaInputCommand(command),event=rows.events.find(e=>e.command_id===r.id&&e.type===type),receipt=rows.receipts.find(x=>x.command_id===r.id);
  if(!event||!receipt||r.intent.branchId!==r.branch_id||!rows.review_members.some(m=>m.actor_id===r.actor_id)||!rows.branches.some(b=>b.id===r.branch_id)||event.result!==receipt.result||canonical(result)!==canonical(JSON.parse(event.result))||receipt.fingerprint!==hash(canonical({fingerprint,actorId:r.actor_id,mode:'human-edit'})))bad();
  editAt(r.actor_id,event.sequence);
 }
 function checkAutomatic(r,w,c){
  const p=r.intent,boundary=seq(r.id),auth=controls.find(a=>a.id===p.authorizationId&&a.kind==='authorizeProduction'),allowance=auth?.p;
  if(!auth||allowance.media?.requestId!==w.id||auth.actor.actorId!==r.actor_id||seq(auth.id)>=boundary||allowance.expiresAt!==null&&allowance.expiresAt<=p.usedAt)bad();
  const history=controls.filter(c=>seq(c.id)<boundary).sort((a,b)=>a.sequence-b.sequence);
  if(history.some(x=>x.kind==='revokeProductionAuthorization'&&x.p.authorizationId===auth.id))bad();
  const permissionHistory=history.filter(x=>x.kind==='setMemberPermissions'&&x.p.actorId===auth.actor.actorId),denied=x=>['controlAgent','executeAgent'].some(a=>!x.p.actions.includes(a));
  if(permissionHistory.at(-1)&&denied(permissionHistory.at(-1))||permissionHistory.some(x=>x.sequence>auth.sequence&&denied(x)))bad();
  const applies=s=>s.branchId===p.branchId&&s.responsibility===p.medium&&s.documentIds.includes(p.objectId),contract=history.filter(x=>x.kind==='setCreationContract').at(-1),base=contract?.p.rules.find(applies)??null,relevant=history.filter(x=>x.kind==='setUserOverride'&&applies(x.p.scope)),live=relevant.filter(x=>x.p.expiresAt===null||x.p.expiresAt>p.usedAt),superseded=new Set(relevant.flatMap(x=>x.p.supersedes)),override=live.filter(x=>!superseded.has(x.id)).at(-1),mode=override?.p.mode??(base?'delegate':'unassigned'),rule=override?override.p.rule:base;
  const basis={schema:'project-control/v1',projectId,branchId:p.branchId,documentId:p.objectId,responsibility:p.medium,contractId:contract?.id??null,overrideIds:relevant.map(x=>x.id)},controlHash=hash(canonical({basis,mode,rule,live:live.map(x=>x.id)}));
  if(!['delegate','narrow','delegate-empty/v1','resume-plan-empty/v1','delegate-story-empty/v1'].includes(mode)||!rule?.actions.includes('readContext')||controlHash!==c.basis.controlHash||allowance.controlHashes.find(h=>h.documentId===p.objectId)?.controlHash!==controlHash)bad();
  const accepted=rows.agent_candidates.filter(x=>x.object_id===p.objectId&&x.branch_id===p.branchId&&x.revision_id&&seq(x.command_id)<boundary).sort((a,b)=>seq(a.command_id)-seq(b.command_id)).at(-1);
  if(accepted?.id!==p.candidateId)bad();
 }
 function checkHistoricalPhoto(r,ref,config){
  const boundary=seq(r.id);
  if(ref.imageId&&!(seq(ref.imageId)<boundary))bad();
  if(!ref.imageId){
   if(rev(ref.revisionId)?.object_id!==ref.objectId)bad();
   referenceAt(r.branch_id,ref,boundary);
  }
  if(!bytesForHash)return;
  checkPhoto(ref,r.branch_id,config,{
   photo:key=>(rows.visual_prep_records??[]).find(x=>x.id===key),
   candidate:ref=>sources.resolve({rows,revision:rev,object,content:h=>JSON.parse(bytesForHash(h))},
    {...ref,contentHash:rev(ref.revisionId).content_hash},projectId)
  });
 }
 for(const r of typed){
  const p=r.intent,boundary=seq(r.id);
  if(p.schema==='shot-take/v1'||p.schema==='shot-take-stop/v1'){
   const {schema,...payload}=p;verifyJournal(r,payload,{requestId:r.id});
   if(schema==='shot-take-stop/v1'){
    const parent=typed.find(x=>x.id===p.requestId);
    if(parent?.intent.schema!=='shot-take/v1'||parent.actor_id!==r.actor_id||parent.branch_id!==r.branch_id||seq(parent.id)>=boundary)bad();
   }else if(bytesForHash)checkTakeSources(p.request,shot=>{
    const inputs=closure(rev,bytesForHash,shot.planId,shot.planRevisionId,projectId,object);
    for(const i of inputs)referenceAt(r.branch_id,i,boundary);
    return {body:JSON.parse(JSON.parse(bytesForHash(inputs[0].contentHash)).text),contentHash:inputs[0].contentHash};
   },(ref,config)=>checkHistoricalPhoto(r,ref,config));
   continue;
  }
  if(p.schema==='media-operation-group/v1'){
   const {schema,...payload}=p;verifyJournal(r,payload,{requestId:r.id});if(p.children.some(c=>c.requestId===r.id))bad();
   for(const scope of p.request.scopes){if(!rows.av_documents.some(a=>a.object_id===scope.planId)||rev(scope.planRevisionId)?.object_id!==scope.planId||rev(scope.planRevisionId)?.content_hash!==scope.contentHash)bad();const inputs=closure(rev,bytesForHash,scope.planId,scope.planRevisionId,projectId,object);for(const i of inputs)referenceAt(r.branch_id,i,boundary);if(bytesForHash){const proposal=JSON.parse(JSON.parse(bytesForHash(scope.contentHash)).text);if(scope.requirementIds.some(id=>!proposal.requirements.some(q=>q.requirementId===id&&q.medium===p.request.medium)))bad();}}
   continue;
  }
  if(p.schema==='media-operation-group-stop/v1'){
   const {schema,...payload}=p;verifyJournal(r,payload,{requestId:r.id,mediaRequestId:p.requestId,status:'stopped'});const g=groups.get(p.requestId);if(!g||g.actor_id!==r.actor_id||g.branch_id!==r.branch_id||seq(g.id)>=boundary||p.objectIds?.some(id=>!groupTarget(g.intent,target(id)?.basis)))bad();continue;
  }
  if(p.schema==='media-work/v1'){
   const {schema,inputs,requirements,...payload}=p;verifyJournal(r,payload,{requestId:r.id,inputMode:{schema:'media-input/v1',requestId:r.id}});
   if(!rows.av_documents.some(v=>v.object_id===p.planId))bad();const expected=closure(rev,bytesForHash,p.planId,p.planRevisionId,projectId,object);if(canonical(expected)!==canonical(inputs))bad();
   if(!Array.isArray(requirements)||requirements.length!==p.requirementIds.length||requirements.some(x=>x.medium!==p.medium||!p.requirementIds.includes(x.requirementId)))bad();for(const i of inputs)referenceAt(p.branchId,i,boundary);
   const operation=JSON.parse(p.intent);
   if(operation.request?.take){
    const op=operation.request,requestId=op.take.id,parent=typed.find(x=>x.id===requestId);
    if(parent?.intent.schema!=='shot-take/v1'||parent.actor_id!==r.actor_id||parent.branch_id!==r.branch_id||seq(requestId)>=boundary||seq(stopId(requestId))<boundary)bad();
    const picked=typed.find(x=>x.id===pickId(requestId,p.requirements[0].targetId)&&seq(x.id)<boundary);
    assertStep(parent.intent.request,requestId,r.id,op,picked?.intent);
    for(const item of op.visual?.images??[])checkHistoricalPhoto(r,item.ref,p.config);
   }
   if(operation.request&&operation.request.scopes.find(s=>s.planId===p.planId)?.contentHash!==rev(p.planRevisionId)?.content_hash)bad();
   if(p.groupId){const g=groups.get(p.groupId);if(!g||g.branch_id!==r.branch_id||g.actor_id!==r.actor_id||seq(g.id)>=boundary||!g.intent.children.some(c=>c.requestId===r.id&&c.scope.planId===p.planId&&c.scope.planRevisionId===p.planRevisionId&&canonical(c.scope.requirementIds)===canonical(p.requirementIds))||canonical(g.intent.request)!==canonical(operation.request)||beforeStop(r,null,boundary))bad();}
   if(bytesForHash){const proposal=JSON.parse(JSON.parse(bytesForHash(rev(p.planRevisionId).content_hash)).text);if(canonical(p.requirementIds.map(id=>proposal.requirements.find(x=>x.requirementId===id)))!==canonical(requirements))bad();for(const v of p.voiceAssignments??[]){const req=requirements.find(q=>q.requirementId===v.requirementId),cue=proposal.cues.find(q=>q.cueId===req.targetId);if(!cue?.voice||!['dialogue','narration'].includes(cue.kind))bad();}}
   continue;
  }
  const w=works.get(p.requestId);if(!w||w.branch_id!==r.branch_id||w.actor_id!==r.actor_id||seq(w.id)>=boundary)bad();
  if(p.schema==='media-stop/v1'){const {schema,...payload}=p;verifyJournal(r,payload,{requestId:r.id,mediaRequestId:p.requestId,status:'stopped'});if(p.objectIds?.some(id=>!sameScope(target(id)?.basis,w.intent)))bad();continue;}
  const {schema,usedAt,requirementId,medium,contentHash,source,...payload}=p;verifyJournal(r,payload,{requestId:r.id,useId:r.id,mediaRequestId:p.requestId,objectId:p.objectId,revisionId:p.revisionId});
  if(!Number.isSafeInteger(usedAt)||usedAt<1)bad();digest(contentHash);exact(source,['sourceId','requestId','receiptId','contentHash']);id(source.receiptId);if(source.requestId!==null)id(source.requestId);digest(source.contentHash);
  const t=target(p.objectId),v=rev(p.revisionId);if(!t||v?.object_id!==p.objectId||v.content_hash!==contentHash||t.basis.requirement.requirementId!==requirementId||medium!==w.intent.medium)bad();basisWork(t.basis,w,{configuration:false});
  const previous=typed.filter(x=>x.intent.schema==='media-use/v1'&&x.intent.requestId===w.id&&x.intent.requirementId===requirementId&&seq(x.id)<boundary).sort((x,y)=>seq(x.id)-seq(y.id)).at(-1);
  if((previous?.id??null)!==p.expectedUseId||beforeStop(w,p.objectId,boundary))bad();for(const ref of [...w.intent.inputs,{objectId:p.objectId,revisionId:p.revisionId}])referenceAt(p.branchId,ref,boundary);
  if(p.origin==='automatic'){const row=rows.agent_candidates.find(c=>c.id===p.candidateId),c=row&&JSON.parse(row.payload);if(w.intent.selectionMode!=='automatic'||source.requestId!==w.id||c?.status!=='accepted'||c.revisionId!==p.revisionId||c.binding.documentId!==p.objectId||c.basis.policy?.authorizationId!==p.authorizationId||seq(row.command_id)>=boundary)bad();checkAutomatic(r,w,c);}
  if(bytesForHash){const m=sources.resolve({rows,revision:rev,object,content:h=>JSON.parse(bytesForHash(h))},{objectId:p.objectId,revisionId:p.revisionId,contentHash},projectId);if(canonical(source)!==canonical({sourceId:m.sourceId,requestId:receiptBasis(m).inputMode?.requestId??null,receiptId:m.manifest.receiptId??m.manifest.requestId,contentHash:m.manifest.contentHash}))bad();sources.owner(m.manifest.schema).inspect(m,bytesForHash(m.manifest.contentHash));}
 }
 const claimedChildren=new Set();for(const g of groups.values())for(const c of g.intent.children){if(claimedChildren.has(c.requestId))bad();claimedChildren.add(c.requestId);const child=all.find(r=>r.id===c.requestId);if(child&&child.intent.groupId!==g.id)bad();}
 for(const t of targets){const b=t.basis;if(!b.inputMode)continue;validateMediaInputMode(b.inputMode);const w=works.get(b.inputMode.requestId);basisWork(b,w);const created=t.batch_id?seq(t.batch_id):Math.min(...['local_image_receipts','local_audio_receipts','reused_media_receipts'].flatMap(table=>(rows[table]??[]).filter(r=>r.object_id===t.object_id).map(r=>seq(r.id))));if(seq(w.id)>=created||beforeStop(w,t.object_id,created))bad();}
 const authByWork=new Map();
 for(const r of rows.production_authorizations??[]){
  const p=JSON.parse(r.payload);if(!p.media){if(p.scope.documentIds.some(id=>target(id)?.basis.inputMode))bad();continue;}validateMediaAllowance(p.media);const w=works.get(p.media.requestId),f=w?.intent,owner=controls.find(c=>c.id===r.id);
  if(!f?.config||owner?.actor.actorId!==w.actor_id||seq(w.id)>=seq(r.id)||p.scope.branchId!==f.branchId||p.scope.responsibility!==f.medium||canonical(p.executor)!==canonical({id:f.config.provider,version:f.config.adapterVersion,model:f.config.model})||canonical(p.limits)!==canonical(f.limits)||p.derivation!=='none'||p.creation||!['fake-image','fake-video','fake-audio'].includes(f.config.provider)&&!f.externalMaterialsAllowed||authByWork.has(w.id))bad();authByWork.set(w.id,r.id);
  const wanted=new Map();for(const id of p.scope.documentIds){const t=target(id);if(t?.basis.inputMode?.requestId!==w.id||beforeStop(w,id,seq(r.id)))bad();wanted.set(id,t.initial_revision_id);for(const i of t.basis.inputs)wanted.set(i.objectId,i.revisionId);}
  // A single allowance is issued before any candidate; target initial revisions
  // and exact upstream inputs are therefore independently reconstructable.
  if(p.materials.length!==wanted.size||p.materials.some(m=>m.descendants!==false||wanted.get(m.documentId)!==m.revisionId))bad();
 }
 for(const table of ['local_image_receipts','local_audio_receipts','reused_media_receipts'])for(const r of rows[table]??[]){
  const m=JSON.parse(r.manifest),b=target(r.object_id)?.basis;if(b?.inputMode&&!m.inputMode)bad();if(!m.inputMode)continue;validateMediaInputMode(m.inputMode);const w=works.get(m.inputMode.requestId);if(!w||seq(w.id)>=seq(r.id)||m.receiver.actorId!==w.actor_id||beforeStop(w,r.object_id,seq(r.id)))bad();basisWork(b,w,{configuration:false});for(const i of w.intent.inputs)referenceAt(w.branch_id,i,seq(r.id));
 }
 for(const g of groups.values()){
  const authIds=new Set(g.intent.children.map(c=>authByWork.get(c.requestId)).filter(Boolean)),dispatches=(rows.execution_dispatches??[]).filter(d=>authIds.has(d.authorization_id));if(dispatches.length>g.intent.request.maxCalls)bad();
  const states=new Map(),events=(rows.execution_dispatch_events??[]).filter(e=>dispatches.some(d=>d.attempt_id===e.attempt_id)).sort((a,b)=>a.sequence-b.sequence);
  for(const e of events){const p=JSON.parse(e.payload);if(e.kind==='reserved'){const d=dispatches.find(d=>d.attempt_id===e.attempt_id),auth=JSON.parse(rows.production_authorizations.find(a=>a.id===d.authorization_id).payload),w=works.get(auth.media.requestId),binding=JSON.parse(d.request).binding;if(states.has(e.attempt_id)||beforeStop(w,binding.documentId,seq(e.command_id))||[...states.values()].filter(s=>['reserved','submitted','unknown','cancel_requested'].includes(s)).length>=g.intent.request.maxConcurrent)bad();}if(typeof p.status==='string')states.set(e.attempt_id,p.status);}
 }
 for(const e of rows.events)if(mediaInputCommands.includes(e.type)&&!typed.some(r=>r.id===e.command_id))bad();
}
