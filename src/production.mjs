import {canonical,hash,keys,id,name,fail} from './contracts.mjs';
import {readContent} from './content-store.mjs';
import {validateProductionDraft} from './production-draft.mjs';
import {creatorCommandId} from './controlled-creator.mjs';
import {validateProductionOperation,combineProductionDrafts} from './production-model.mjs';
import {assertDocumentWritable} from './document-trash.mjs';

// Typed records in the existing immutable request journal. Descriptions and
// sound instructions remain in AV Revisions; this relation only closes their
// exact source, scene and local-key identities. No second body/version store.
export const productionCommands=['recordProductionRequest','recordProductionHandoff','recordProductionCancellation','recordProductionGeneration','recordProductionGenerationStop'];
export const productionQueries=['productionRecords'];
const requestSchema='production-request/v1',generatedRequestSchema='production-request/v2',currentRequestSchema='production-request/v3',manualRequestSchema='production-request/v4',generationSchema='production-generation/v1',currentGenerationSchema='production-generation/v2',generationStopSchema='production-generation-stop/v1',handoffSchema='production-handoff/v1',cancellationSchema='production-cancellation/v1';
export const productionRequestSchemas=Object.freeze([requestSchema,generatedRequestSchema,currentRequestSchema,manualRequestSchema]);
export const isProductionRequestIntent=p=>productionRequestSchemas.includes(p?.schema);
// Syntax is frozen by trusted acceptance, never selected by a client payload.
export const productionValidationOptions=(request={schema:manualRequestSchema})=>({
 legacyEpisodeHeadings:[requestSchema,generatedRequestSchema].includes(request.schema),
 allowCameraDirections:request.schema===manualRequestSchema
});
export const isProductionGenerationIntent=p=>[generationSchema,currentGenerationSchema].includes(p?.schema);
export const productionConversionSchema=p=>p.schema===generationSchema?'production-conversion/v1':'production-conversion/v2';
export const productionGenerationPlanId=id=>creatorCommandId(id,'generation-plan');
export const productionGenerationSaveId=id=>creatorCommandId(id,'generation-save');
export function productionObjectName(value,limit=500){let out='';for(const point of value){if(out.length+point.length>limit)break;out+=point;}return out;}
export const productionGenerationPlanTitle=title=>productionObjectName(title,480)+' · 镜头与声音';
const bad=()=>fail('PRODUCTION_RELATION_MISMATCH');
const list=x=>{if(!Array.isArray(x)||x.length>10000)bad();};
const exact=(x,f)=>keys(x,f,f,'PRODUCTION_RELATION_MISMATCH');
export const productionPreviewHash=(projectId,branchId,sources)=>hash(canonical({schema:'production-preview/v1',projectId,branchId,sources}));
function draftEnvelope(d){
 exact(d,['schema','title','sources','entities','scenes','shots','adaptations','diagnostics']);if(d.schema!=='production-draft/v1')bad();name(d.title);for(const k of ['sources','entities','scenes','shots','adaptations','diagnostics'])list(d[k]);
 for(const s of d.sources){keys(s,['key','documentId','documentVersion','revisionId','contentHash','episodeId','name','start','end','branchId','episodeNumber','episodeName','selection'],['key','documentId','documentVersion','revisionId','contentHash','episodeId','name','start','end','branchId'],'PRODUCTION_RELATION_MISMATCH');for(const k of ['documentId','revisionId','branchId'])id(s[k]);if(s.episodeId!==null)id(s.episodeId);if(s.selection){exact(s.selection,['planId','bindingId','origin']);id(s.selection.planId);id(s.selection.bindingId);}}
 for(const e of d.entities){exact(e,['key','kind','name','aliases','parentKey','sourceKey','start','end','reference']);name(e.name);if(e.reference){exact(e.reference,['objectId','revisionId','contentHash']);id(e.reference.objectId);id(e.reference.revisionId);}}
 for(const s of d.scenes)exact(s,['key','sourceKey','title','start','end']);
 for(const s of d.shots){exact(s,['key','sourceKey','sceneKey','start','end','description','entityKeys','cues','requirements']);list(s.cues);list(s.requirements);for(const c of s.cues)exact(c,['key','kind','start','end','text','speakerKey','voiceKey','instruction']);for(const r of s.requirements)exact(r,['key','medium','description','cueKey']);}
 for(const a of d.adaptations)exact(a,['sourceKey','start','end','reason']);
}
export function validateProductionCommand(c){
 exact(c,['projectId','commandId','type','expectedVersion','payload']);id(c.projectId);id(c.commandId);if(c.expectedVersion!==null)fail('INVALID_COMMAND');
 if(c.type==='recordProductionRequest'){
  const p=c.payload;keys(p,['branchId','handoffId','expectedVersion','previewHash','draft','reason','generationId'],['branchId','handoffId','expectedVersion','previewHash','draft','reason'],'PRODUCTION_RELATION_MISMATCH');if(p.generationId!==undefined)id(p.generationId);id(p.branchId);id(p.handoffId);if(!Number.isSafeInteger(p.expectedVersion)||p.expectedVersion<0)fail('INVALID_COMMAND');name(p.reason);draftEnvelope(p.draft);if(typeof p.previewHash!=='string'||! /^[a-f0-9]{64}$/.test(p.previewHash))fail('INVALID_COMMAND');
 }else if(c.type==='recordProductionGeneration'){validateGenerationRequest(c.payload,c.projectId,c.commandId);
 }else if(c.type==='recordProductionGenerationStop'){exact(c.payload,['branchId','generationId','reason']);id(c.payload.branchId);id(c.payload.generationId);name(c.payload.reason);
 }else if(c.type==='recordProductionCancellation'){exact(c.payload,['branchId','requestId','reason']);id(c.payload.branchId);id(c.payload.requestId);name(c.payload.reason);
 }else{exact(c.payload,['branchId','metadata']);id(c.payload.branchId);validateMetadata(c.payload.metadata);}
 if(Buffer.byteLength(canonical(c.payload))>4*1024*1024)fail('PRODUCTION_REQUEST_TOO_LARGE');return hash(canonical(c));
}
export function validateProductionQuery(q){exact(q,['projectId','type','branchId']);id(q.projectId);id(q.branchId);}
export function queryProduction(db,q){return db.prepare('SELECT r.*, e.sequence FROM creation_requests r JOIN events e ON e.command_id=r.id WHERE r.branch_id=? ORDER BY e.sequence').all(q.branchId).flatMap(r=>{const intent=JSON.parse(r.intent);return [...productionRequestSchemas,handoffSchema,cancellationSchema,generationSchema,currentGenerationSchema,generationStopSchema,'production-generation-block/v1'].includes(intent.schema)?[{requestId:r.id,branchId:r.branch_id,actorId:r.actor_id,intent}]:[];});}
function records(db,branchId){return queryProduction(db,{branchId});}
const cancellation=(rows,requestId)=>{const generationId=rows.find(r=>r.requestId===requestId)?.intent.generationId;return rows.find(r=>r.intent.schema===cancellationSchema&&r.intent.requestId===requestId||generationId&&r.intent.schema===generationStopSchema&&r.intent.generationId===generationId);};
const versions=(rows,handoffId)=>rows.filter(r=>r.intent.schema===handoffSchema&&r.intent.handoffId===handoffId).map(r=>r.intent);
function dbAccess(db){return {
 object:x=>db.prepare('SELECT * FROM objects WHERE id=?').get(x),revision:x=>db.prepare('SELECT * FROM revisions WHERE id=?').get(x),content:h=>readContent(db,h),direction:s=>db.prepare('SELECT 1 FROM creative_directions WHERE branch_id=? AND object_id=? AND source_revision_id=?').get(s.branchId,s.documentId,s.revisionId),shot:x=>{const row=db.prepare('SELECT payload FROM shot_sources WHERE object_id=?').get(x);return row&&JSON.parse(row.payload);},plan:x=>db.prepare('SELECT * FROM av_documents WHERE object_id=?').get(x),binding:x=>{const row=db.prepare('SELECT * FROM creation_plan_bindings WHERE id=?').get(x);return row&&{bindingId:row.id,...JSON.parse(row.payload)};}
 };}
function sourceTexts(a,sources,projectId){return sources.map(s=>{const r=a.revision(s.revisionId),o=a.object(s.documentId);if(!r||r.object_id!==s.documentId||r.content_hash!==s.contentHash||o?.kind!=='Document'||o.project_id!==projectId)bad();if(s.episodeId!==null&&a.object(s.episodeId)?.kind!=='Episode')bad();if(r.branch_id!==s.branchId&&!a.direction?.(s))bad();if(s.selection){const b=a.binding(s.selection.bindingId);if(!b||b.planId!==s.selection.planId||b.origin!==s.selection.origin||b.objectId!==s.documentId||b.revisionId!==s.revisionId||b.contentHash!==s.contentHash||b.branchId!==s.branchId||b.episodeId!==s.episodeId)bad();}const content=a.content?.(r.content_hash);if(content&&(content.schema!=='text/v1'||hash(canonical(content))!==s.contentHash))bad();return {...s,...(content?{text:content.text}:{})};});}
function assertCurrent(db,sources){for(const s of sources){
 const d=db.prepare('SELECT version,parent_id,name FROM objects WHERE id=?').get(s.documentId),purpose=db.prepare('SELECT purpose FROM document_purposes WHERE object_id=?').get(s.documentId)?.purpose;assertDocumentWritable(db,s.documentId);
 if(d?.version!==s.documentVersion||d.parent_id!==s.episodeId||d.name!==s.name||purpose!=='script')fail('PRODUCTION_SOURCE_CHANGED');
 if(s.episodeId){const episode=db.prepare('SELECT o.name,o.display_number,p.position FROM objects o LEFT JOIN episode_positions p ON p.object_id=o.id WHERE o.id=?').get(s.episodeId);if(s.episodeName!==episode.name||s.episodeNumber!==(episode.display_number??episode.position))fail('PRODUCTION_SOURCE_CHANGED');}
 if(s.selection){const binding=dbAccess(db).binding(s.selection.bindingId),row=db.prepare('SELECT payload FROM creation_plan_versions WHERE plan_id=? ORDER BY version DESC LIMIT 1').get(s.selection.planId),plan=row&&JSON.parse(row.payload),target=plan?.targets.find(t=>t.id===binding?.targetId),latest=db.prepare('SELECT b.id FROM creation_plan_bindings b JOIN events e ON e.command_id=b.id WHERE b.plan_id=? AND b.target_id=? ORDER BY e.sequence DESC LIMIT 1').get(s.selection.planId,binding?.targetId??'');
 if(!target||target.role!=='script'||!target.output||target.objectId!==s.documentId||target.branchId!==s.branchId||target.episodeId!==s.episodeId||latest?.id!==s.selection.bindingId)fail('PRODUCTION_SELECTION_CHANGED');}
 }}
function captureFor(previous,headFor){return {schema:'production-heads/v1',plans:(previous?.plans??[]).map(p=>({sourceKey:p.sourceKey,objectId:p.objectId,revisionId:p.revisionId,head:headFor(p.objectId)}))};}
function validateCapture(request,previous,headFor){
 exact(request.capture,['schema','plans']);if(request.capture.schema!=='production-heads/v1')bad();list(request.capture.plans);
 for(const p of request.capture.plans){exact(p,['sourceKey','objectId','revisionId','head']);id(p.objectId);id(p.revisionId);if(p.head!==null)id(p.head);}
 if(canonical(request.capture)!==canonical(captureFor(previous,headFor)))bad();
}
function validateMetadata(m){
 exact(m,['schema','handoffId','version','branchId','title','sources','entities','scenes','shots','adaptations','plans','requestId','reason']);if(m.schema!==handoffSchema)bad();for(const k of ['handoffId','branchId','requestId'])id(m[k]);name(m.title);name(m.reason);if(!Number.isSafeInteger(m.version)||m.version<1)bad();for(const k of ['sources','entities','scenes','shots','adaptations','plans'])list(m[k]);
 for(const e of m.entities){exact(e,['key','kind','name','aliases','parentKey','sourceKey','start','end','reference']);exact(e.reference,['objectId','revisionId','contentHash']);id(e.reference.objectId);id(e.reference.revisionId);}
 for(const s of m.shots){exact(s,['key','sourceKey','sceneKey','start','end','entityKeys','shotId','cues','requirements']);id(s.shotId);list(s.cues);list(s.requirements);for(const c of s.cues){exact(c,['key','kind','start','end','speakerKey','voiceKey','cueId']);id(c.cueId);}for(const r of s.requirements){exact(r,['key','medium','cueKey','requirementId']);id(r.requirementId);}}
 for(const p of m.plans){exact(p,['sourceKey','objectId','revisionId','contentHash']);id(p.objectId);id(p.revisionId);}
}
// Decode body fields solely from the accurately referenced existing AV Revision.
export function productionDraftFromMetadata(m,proposalFor){
 return {schema:'production-draft/v1',title:m.title,sources:structuredClone(m.sources),entities:structuredClone(m.entities),scenes:structuredClone(m.scenes),adaptations:structuredClone(m.adaptations),diagnostics:[],shots:m.shots.map(s=>{
  const p=m.plans.find(p=>p.sourceKey===s.sourceKey),av=p&&proposalFor(p),shot=av?.shots.find(x=>x.shotId===s.shotId);if(!shot)bad();
  const {shotId,...rest}=s;return {...rest,description:shot.description,cues:s.cues.map(c=>{const value=av.cues.find(x=>x.cueId===c.cueId);if(!value)bad();const {cueId,...x}=c;return {...x,text:value.source?.text??null,instruction:value.instruction};}),requirements:s.requirements.map(r=>{const value=av.requirements.find(x=>x.requirementId===r.requirementId);if(!value)bad();const {requirementId,...x}=r;return {...x,description:value.description};})};
 })};
}
function validateClosure(a,m,projectId,request){
 validateMetadata(m);if(!request||!isProductionRequestIntent(request)||request.branchId!==m.branchId||request.handoffId!==m.handoffId||request.expectedVersion+1!==m.version||request.reason!==m.reason)bad();
 if(canonical(request.draft.sources)!==canonical(m.sources)||request.draft.title!==m.title||canonical(request.draft.scenes)!==canonical(m.scenes)||canonical(request.draft.adaptations)!==canonical(m.adaptations))bad();
 draftEnvelope(request.draft);const sources=sourceTexts(a,m.sources,projectId),refs=new Map();
 for(const e of m.entities){const o=a.object(e.reference.objectId),r=a.revision(e.reference.revisionId),requested=request.draft.entities.find(x=>x.key===e.key);if(!requested||o?.kind!==e.kind||o.project_id!==projectId||r?.object_id!==o.id||r.content_hash!==e.reference.contentHash)bad();const {reference,...rest}=e,{reference:chosen,...old}=requested;if(canonical(rest)!==canonical(old)||chosen&&canonical(chosen)!==canonical(reference))bad();if(e.kind==='VoiceProfile'&&e.parentKey!==null&&o.parent_id!==m.entities.find(x=>x.key===e.parentKey)?.reference.objectId)bad();refs.set(e.key,e.reference);}
 if(m.entities.length!==request.draft.entities.length||m.plans.length!==m.sources.length||new Set(m.plans.map(p=>p.sourceKey)).size!==m.plans.length)bad();
 const plans=new Map();for(const p of m.plans){const source=m.sources.find(s=>s.key===p.sourceKey),reg=a.plan(p.objectId),r=a.revision(p.revisionId);if(!source||!reg||reg.episode_id!==source.episodeId||r?.object_id!==p.objectId||r.content_hash!==p.contentHash)bad();const shots=m.shots.filter(s=>s.sourceKey===p.sourceKey);if(canonical(JSON.parse(reg.shot_ids))!==canonical(shots.map(s=>s.shotId)))bad();if(a.content){const body=JSON.parse(a.content(r.content_hash).text);if(body.shots.length!==shots.length||body.cues.length!==shots.flatMap(s=>s.cues).length||body.requirements.length!==shots.flatMap(s=>s.requirements).length)bad();plans.set(p.sourceKey,body);}}
 const role={Character:'character',Location:'location',VoiceProfile:'voice'};
 for(const s of m.shots){const source=m.sources.find(x=>x.key===s.sourceKey),bound=a.shot(s.shotId);if(!source||!bound||bound.documentId!==source.documentId||bound.documentVersion!==source.documentVersion||bound.revisionId!==source.revisionId||bound.contentHash!==source.contentHash||bound.episodeId!==source.episodeId||bound.start!==s.start||bound.end!==s.end)bad();const av=plans.get(s.sourceKey);if(!av)continue;const shot=av.shots.find(x=>x.shotId===s.shotId),wanted=s.entityKeys.map(k=>{const entity=m.entities.find(e=>e.key===k);if(!entity)bad();return {role:role[entity.kind],...refs.get(k)};});if(!shot||canonical(shot.references)!==canonical(wanted))bad();
  for(const c of s.cues){const cue=av.cues.find(x=>x.cueId===c.cueId);if(!cue||cue.kind!==c.kind||canonical(cue.shotIds)!==canonical([s.shotId])||canonical(cue.voice)!==canonical(c.voiceKey?refs.get(c.voiceKey):null))bad();if(c.start===null){if(cue.source!==null)bad();}else if(cue.source?.shotId!==s.shotId||cue.source.start!==c.start||cue.source.end!==c.end)bad();}
  for(const r of s.requirements){const req=av.requirements.find(x=>x.requirementId===r.requirementId),cue=r.cueKey===null?null:s.cues.find(c=>r.cueKey===c.key);if(!req||req.medium!==r.medium||req.targetType!==(cue?'cue':'shot')||req.targetId!==(cue?cue.cueId:s.shotId)||canonical(req.references)!==canonical(wanted))bad();}
 }
 if(a.content){const draft=productionDraftFromMetadata(m,p=>plans.get(p.sourceKey));validateProductionDraft(sources,draft,productionValidationOptions(request));const submitted=structuredClone(request.draft);submitted.entities=submitted.entities.map(e=>({...e,reference:refs.get(e.key)}));submitted.diagnostics=[];if(canonical(submitted)!==canonical(draft))bad();}
}
export function executeProduction(db,c,author){
 if(!author)fail('TRUSTED_HUMAN_EDIT_REQUIRED');const p=c.payload,a=dbAccess(db),all=records(db,p.branchId);
 if(!db.prepare('SELECT id FROM branches WHERE id=?').get(p.branchId))fail('BRANCH_NOT_FOUND');
 if(c.type==='recordProductionGeneration')return recordGeneration(db,c,author,all,a);
 if(c.type==='recordProductionGenerationStop'){const g=all.find(r=>r.requestId===p.generationId&&isProductionGenerationIntent(r.intent));if(!g)fail('PRODUCTION_GENERATION_NOT_FOUND');if(g.actorId!==author.actorId)fail('ACTION_NOT_ALLOWED');if(all.some(r=>r.intent.schema===handoffSchema&&r.intent.requestId===productionGenerationSaveId(p.generationId)))fail('PRODUCTION_OPERATION_COMPLETE');const intent={schema:generationStopSchema,...p};db.prepare('INSERT INTO creation_requests VALUES (?,?,?,?)').run(c.commandId,p.branchId,author.actorId,canonical(intent));return {requestId:c.commandId,generationId:p.generationId,status:'stopped'};}
 if(c.type==='recordProductionRequest'){
  const history=versions(all,p.handoffId),previous=history.at(-1);if((previous?.version??0)!==p.expectedVersion)fail('PRODUCTION_VERSION_CONFLICT');
  const outstanding=all.find(r=>isProductionRequestIntent(r.intent)&&r.intent.handoffId===p.handoffId&&!cancellation(all,r.requestId)&&!all.some(x=>x.intent.schema===handoffSchema&&x.intent.requestId===r.requestId));if(outstanding)fail('PRODUCTION_OPERATION_PENDING',{commandId:outstanding.requestId});
  if(productionPreviewHash(c.projectId,p.branchId,p.draft.sources)!==p.previewHash)fail('PRODUCTION_PREVIEW_CHANGED');
  const generation=p.generationId?all.find(r=>r.requestId===p.generationId&&isProductionGenerationIntent(r.intent)):null,acceptedSchema=!p.generationId?manualRequestSchema:generation?.intent.schema===generationSchema?generatedRequestSchema:currentRequestSchema;
  if(p.generationId){const generated=productionGenerationAuthority(db,p.generationId,author.actorId);if(c.commandId!==productionGenerationSaveId(p.generationId)||canonical(generated.draft)!==canonical(p.draft))fail('PRODUCTION_GENERATION_RESULT_MISMATCH');}
  const sources=sourceTexts(a,p.draft.sources,c.projectId);validateProductionDraft(sources,p.draft,productionValidationOptions({schema:acceptedSchema}));
  if(previous){if(canonical(previous.sources)!==canonical(p.draft.sources))fail('PRODUCTION_SOURCE_CHANGED');}else if(!p.generationId)assertCurrent(db,p.draft.sources);
  // Resolve supplied mappings before any child writes. Matching a name is never
  // authority to reuse an existing character/location/voice.
  for(const e of p.draft.entities)if(e.reference){const o=a.object(e.reference.objectId),r=a.revision(e.reference.revisionId);if(o?.kind!==e.kind||o.project_id!==c.projectId||r?.object_id!==o.id||r.content_hash!==e.reference.contentHash)fail('PRODUCTION_REFERENCE_MISMATCH');if(e.kind==='VoiceProfile'&&e.parentKey&&o.parent_id!==p.draft.entities.find(x=>x.key===e.parentKey)?.reference?.objectId)fail('PRODUCTION_REFERENCE_PARENT_MISMATCH');}
  const capture=captureFor(previous,objectId=>db.prepare('SELECT head FROM branch_objects WHERE branch_id=? AND object_id=?').get(p.branchId,objectId)?.head??null);
  const intent=canonical({schema:acceptedSchema,...p,capture});db.prepare('INSERT INTO creation_requests VALUES (?,?,?,?)').run(c.commandId,p.branchId,author.actorId,intent);return {requestId:c.commandId,handoffId:p.handoffId,version:p.expectedVersion+1};
 }
 if(c.type==='recordProductionCancellation'){
  const request=all.find(r=>r.requestId===p.requestId&&isProductionRequestIntent(r.intent));if(!request)fail('PRODUCTION_REQUEST_NOT_FOUND');if(request.actorId!==author.actorId)fail('ACTION_NOT_ALLOWED');
  if(all.some(r=>r.intent.schema===handoffSchema&&r.intent.requestId===p.requestId))fail('PRODUCTION_OPERATION_COMPLETE');if(cancellation(all,p.requestId))fail('PRODUCTION_OPERATION_CANCELLED');
  const latest=versions(all,request.intent.handoffId).at(-1);if((latest?.version??0)!==request.intent.expectedVersion)fail('PRODUCTION_VERSION_CONFLICT');
  const intent={schema:cancellationSchema,...p,handoffId:request.intent.handoffId,expectedVersion:request.intent.expectedVersion};db.prepare('INSERT INTO creation_requests VALUES (?,?,?,?)').run(c.commandId,p.branchId,author.actorId,canonical(intent));return {requestId:c.commandId,cancelledRequestId:p.requestId,handoffId:intent.handoffId,version:intent.expectedVersion,status:'cancelled'};
 }
 const m=p.metadata,r=all.find(r=>r.requestId===m.requestId&&isProductionRequestIntent(r.intent));if(!r||r.actorId!==author.actorId)fail('PRODUCTION_REQUEST_NOT_FOUND');if(cancellation(all,m.requestId))fail('PRODUCTION_OPERATION_CANCELLED');if(m.branchId!==p.branchId)bad();
 const current=versions(all,m.handoffId).at(-1);if((current?.version??0)!==m.version-1)fail('PRODUCTION_VERSION_CONFLICT');validateClosure(a,m,c.projectId,r.intent);
 db.prepare('INSERT INTO creation_requests VALUES (?,?,?,?)').run(c.commandId,p.branchId,author.actorId,canonical(m));return {requestId:c.commandId,handoffId:m.handoffId,version:m.version};
}
export function validateProductionFacts(rows,projectId,content){
 const requests=(rows.creation_requests??[]).map(r=>({...r,intent:JSON.parse(r.intent)})),typed=requests.filter(r=>[...productionRequestSchemas,handoffSchema,cancellationSchema,generationSchema,currentGenerationSchema,generationStopSchema].includes(r.intent.schema)),a={object:x=>rows.objects.find(o=>o.id===x),revision:x=>rows.revisions.find(r=>r.id===x),content,direction:s=>(rows.creative_directions??[]).some(d=>d.branch_id===s.branchId&&d.object_id===s.documentId&&d.source_revision_id===s.revisionId),shot:x=>{const r=rows.shot_sources?.find(s=>s.object_id===x);return r&&JSON.parse(r.payload);},plan:x=>rows.av_documents?.find(p=>p.object_id===x),binding:x=>{const r=rows.creation_plan_bindings?.find(b=>b.id===x);return r&&{bindingId:r.id,...JSON.parse(r.payload)};}};
 const order=id=>rows.events.find(e=>e.command_id===id)?.sequence,earlier=(r,boundary)=>order(r.id)<boundary,stopped=(requestId,boundary=Infinity)=>{const generationId=typed.find(r=>r.id===requestId)?.intent.generationId;return typed.some(r=>earlier(r,boundary)&&(r.intent.schema===cancellationSchema&&r.intent.requestId===requestId||generationId&&r.intent.schema===generationStopSchema&&r.intent.generationId===generationId));};
 const priorVersion=(handoffId,boundary)=>typed.filter(v=>v.intent.schema===handoffSchema&&v.intent.handoffId===handoffId&&earlier(v,boundary)).sort((a,b)=>order(a.id)-order(b.id)).at(-1)?.intent;
 const headBefore=(objectId,branchId,boundary)=>{
  const writers=new Set(['createRevision','saveDraftVersion','saveAVRevision','submitAgentCandidate']);let head=null;
  for(const event of [...rows.events].filter(e=>e.sequence<boundary&&writers.has(e.type)).sort((a,b)=>a.sequence-b.sequence)){const result=JSON.parse(event.result),r=a.revision(result.revisionId);if(r?.object_id===objectId&&r.branch_id===branchId)head=r.id;}
  return head;
 };
 for(const r of typed){const p=r.intent,type=isProductionRequestIntent(p)?'recordProductionRequest':p.schema===handoffSchema?'recordProductionHandoff':isProductionGenerationIntent(p)?'recordProductionGeneration':p.schema===generationStopSchema?'recordProductionGenerationStop':'recordProductionCancellation',event=rows.events.find(e=>e.command_id===r.id&&e.type===type),boundary=order(r.id);if(!event||p.branchId!==r.branch_id||JSON.parse(event.result).requestId!==r.id||!rows.review_members.some(m=>m.actor_id===r.actor_id))bad();
  if(isProductionGenerationIntent(p)){validateGenerationRequest(p,projectId,r.id,true);sourceTexts(a,p.sources,projectId);continue;}
  if(p.schema===generationStopSchema){exact(p,['schema','branchId','generationId','reason']);name(p.reason);const g=typed.find(x=>x.id===p.generationId&&isProductionGenerationIntent(x.intent));if(!g||g.actor_id!==r.actor_id||order(g.id)>=boundary||g.branch_id!==r.branch_id||typed.some(x=>x.intent.schema===handoffSchema&&x.intent.requestId===productionGenerationSaveId(g.id)&&earlier(x,boundary)))bad();continue;}
  if(isProductionRequestIntent(p)){const {schema,capture,...payload}=p;validateProductionCommand({projectId,commandId:r.id,type,expectedVersion:null,payload});sourceTexts(a,p.draft.sources,projectId);if(content)validateProductionDraft(sourceTexts(a,p.draft.sources,projectId),p.draft,productionValidationOptions(p));if(p.previewHash!==productionPreviewHash(projectId,p.branchId,p.draft.sources))bad();const before=priorVersion(p.handoffId,boundary);if((before?.version??0)!==p.expectedVersion)bad();validateCapture(p,before,objectId=>headBefore(objectId,p.branchId,boundary));
   if(p.schema===generatedRequestSchema&&!p.generationId||[requestSchema,manualRequestSchema].includes(p.schema)&&p.generationId)bad();
   if(p.generationId){const g=typed.find(x=>x.id===p.generationId&&isProductionGenerationIntent(x.intent));if(!g||g.actor_id!==r.actor_id||order(g.id)>=boundary||typed.some(x=>x.intent.schema===generationStopSchema&&x.intent.generationId===g.id&&earlier(x,boundary)))bad();if((g.intent.schema===generationSchema)!==(p.schema===generatedRequestSchema))bad();validateGenerationOutputFacts(rows,g,projectId,content,p.draft,boundary);}
   const active=typed.some(x=>isProductionRequestIntent(x.intent)&&x.intent.handoffId===p.handoffId&&earlier(x,boundary)&&!stopped(x.id,boundary)&&!typed.some(done=>done.intent.schema===handoffSchema&&done.intent.requestId===x.id&&earlier(done,boundary)));if(active)bad();continue;
  }
  const prepared=typed.find(x=>x.id===p.requestId&&isProductionRequestIntent(x.intent));if(!prepared||prepared.actor_id!==r.actor_id||order(prepared.id)>=boundary||prepared.branch_id!==r.branch_id)bad();
  if(p.schema===cancellationSchema){exact(p,['schema','branchId','requestId','handoffId','expectedVersion','reason']);validateProductionCommand({projectId,commandId:r.id,type,expectedVersion:null,payload:{branchId:p.branchId,requestId:p.requestId,reason:p.reason}});if(p.handoffId!==prepared.intent.handoffId||p.expectedVersion!==prepared.intent.expectedVersion||JSON.parse(event.result).cancelledRequestId!==p.requestId||JSON.parse(event.result).status!=='cancelled'||stopped(p.requestId,boundary)||typed.some(x=>x.intent.schema===handoffSchema&&x.intent.requestId===p.requestId)||((priorVersion(p.handoffId,boundary)?.version??0)!==p.expectedVersion))bad();continue;}
  if(stopped(p.requestId))bad();validateClosure(a,p,projectId,prepared.intent);const prior=priorVersion(p.handoffId,boundary);if((prior?.version??0)!==p.version-1)bad();
 }
 validateGenerationClosures(rows,projectId,content);
 for(const e of rows.events)if(productionCommands.includes(e.type)&&!typed.some(r=>r.id===e.command_id))bad();
}

function validateGenerationRequest(p,projectId,commandId,record=false){
 exact(p,[...(record?['schema']:[]),'branchId','request','sources','pieces','previous']);if(record&&!isProductionGenerationIntent(p))bad();id(p.branchId);
 const r=p.request;keys(r,['projectId','commandId','title','instruction','sources','selection','maxCalls','expiresAt','repair'],['projectId','commandId','title','instruction','selection','maxCalls','expiresAt'],'INVALID_PRODUCTION_GENERATION');
 if(r.projectId!==projectId||r.commandId!==commandId||typeof r.instruction!=='string'||!r.instruction.trim()||Buffer.byteLength(r.instruction)>8192||!Number.isSafeInteger(r.maxCalls)||r.maxCalls<1||r.maxCalls>1000||r.expiresAt!==null&&(!Number.isSafeInteger(r.expiresAt)||r.expiresAt<1))bad();name(r.title);
 if(!Array.isArray(p.sources)||!p.sources.length||p.sources.length>30||new Set(p.sources.map(s=>s.documentId)).size!==p.sources.length||!Array.isArray(p.pieces)||!p.pieces.length||p.sources.length+p.pieces.length>100||new Set(p.pieces.map(p=>p.id)).size!==p.pieces.length)bad();
 for(const piece of p.pieces){exact(piece,['id','sourceId','source','shotKey']);name(piece.id);name(piece.sourceId);if(piece.shotKey!==null)name(piece.shotKey);validateProductionOperation({schema:'production-conversion/v1',kind:'production',sourceId:piece.sourceId,title:r.title,source:piece.source});const original=p.sources.find(s=>s.key===piece.source.key);if(!original||piece.sourceId!=='basis-'+original.key||piece.source.start<original.start||piece.source.end>original.end||canonical({...piece.source,start:original.start,end:original.end})!==canonical(original))bad();}
 if(p.previous===null){if(r.repair!==undefined||p.pieces.length!==p.sources.length||p.pieces.some(p=>p.shotKey!==null)||!Array.isArray(r.sources))bad();}
 else{exact(p.previous,['handoffId','version']);id(p.previous.handoffId);if(!Number.isSafeInteger(p.previous.version)||p.previous.version<1)bad();exact(r.repair,['handoffId','expectedVersion','shotKeys']);if(r.repair.handoffId!==p.previous.handoffId||r.repair.expectedVersion!==p.previous.version||canonical(r.repair.shotKeys)!==canonical(p.pieces.map(p=>p.shotKey))||new Set(r.repair.shotKeys).size!==r.repair.shotKeys.length)bad();}
}
function recordGeneration(db,c,author,all,a){
 const p=c.payload;sourceTexts(a,p.sources,c.projectId);
 if(p.previous){const previous=versions(all,p.previous.handoffId).at(-1);if(previous?.version!==p.previous.version||canonical(previous.sources)!==canonical(p.sources))fail('PRODUCTION_VERSION_CONFLICT');for(const piece of p.pieces){const shot=previous.shots.find(s=>s.key===piece.shotKey);if(!shot||shot.sourceKey!==piece.source.key||shot.start!==piece.source.start||shot.end!==piece.source.end)fail('PRODUCTION_REPAIR_SCOPE');}}
 else assertCurrent(db,p.sources);
 const intent={schema:currentGenerationSchema,...p};db.prepare('INSERT INTO creation_requests VALUES (?,?,?,?)').run(c.commandId,p.branchId,author.actorId,canonical(intent));return {requestId:c.commandId,planId:productionGenerationPlanId(c.commandId)};
}
function generationRows(db){const names=['creation_requests','creation_plan_versions','creation_plan_bindings','creation_plan_executions','agent_candidates','production_authorizations','execution_runs','revisions','av_documents','objects','branches','events'];return Object.fromEntries(names.map(t=>[t,db.prepare('SELECT * FROM '+t).all()]));}
function generationOutput(rows,g,projectId,content,{required=true,live=false,before=Infinity}={}){
 // A completed handoff is grounded in the original immutable plan and receipt
 // identities. Later human selections/directions are legitimate new facts and
 // must never reinterpret which automatic result produced this old handoff.
 const intent=typeof g.intent==='string'?JSON.parse(g.intent):g.intent,planId=productionGenerationPlanId(g.id),versions=rows.creation_plan_versions.filter(v=>v.plan_id===planId),v=versions.find(v=>v.version===1&&v.id===planId),order=id=>rows.events.find(e=>e.command_id===id)?.sequence;
 if(!v){if(versions.length)bad();if(required)fail('PRODUCTION_GENERATION_INCOMPLETE');return null;}if(v.actor_id!==g.actor_id||!(order(v.id)>order(g.id)&&order(v.id)<before))bad();if(live&&versions.some(version=>version.version>v.version))fail('CONTROL_NOT_CURRENT');
 const definition=JSON.parse(v.payload),startId=creatorCommandId(g.id,'generation-start'),authorizationId=creatorCommandId(startId,'authorization'),start=rows.creation_requests.find(r=>r.id===startId),startIntent=start&&JSON.parse(start.intent),expectedStart={projectId,commandId:startId,planId,expectedPlanVersion:1,selection:intent.request.selection,maxCalls:intent.request.maxCalls,expiresAt:intent.request.expiresAt};
 if(start&&(start.actor_id!==g.actor_id||canonical(startIntent.request)!==canonical(expectedStart)))bad();if(definition.title!==productionGenerationPlanTitle(intent.request.title)||definition.instruction!==intent.request.instruction)bad();
 const targets=definition.targets.filter(t=>t.role==='production');if(targets.length!==intent.pieces.length||definition.targets.length!==intent.sources.length+intent.pieces.length||definition.branchId!==intent.branchId)bad();
 const currentBinding=targetId=>rows.creation_plan_bindings.filter(b=>b.plan_id===planId&&b.target_id===targetId).sort((a,b)=>(order(a.id)??0)-(order(b.id)??0)).at(-1);
 for(const s of intent.sources){const t=definition.targets.find(t=>t.id==='basis-'+s.key);if(!t||t.role!=='basis'||t.objectId!==s.documentId||t.branchId!==s.branchId||t.episodeId!==s.episodeId||t.output)bad();const b=rows.creation_plan_bindings.find(b=>b.id===creatorCommandId(g.id,'basis-'+s.key)),p=b&&JSON.parse(b.payload);if(p&&(b.plan_id!==planId||b.plan_version_id!==v.id||b.target_id!==t.id||p.actorId!==g.actor_id||p.origin!=='human'||p.objectId!==s.documentId||p.revisionId!==s.revisionId||p.contentHash!==s.contentHash||!(order(b.id)>order(v.id)&&order(b.id)<before)))bad();if((required||start)&&!p)fail('PRODUCTION_GENERATION_INCOMPLETE');if(live&&b&&currentBinding(t.id)?.id!==b.id)fail('CONTROL_NOT_CURRENT');}
 const pieces=[],authorities=[];
 for(const piece of intent.pieces){const t=targets.find(t=>t.id===piece.id),op={schema:productionConversionSchema(intent),kind:'production',sourceId:piece.sourceId,title:intent.request.title,source:piece.source};if(!t||canonical(t.operation)!==canonical(op)||canonical(t.dependsOn)!==canonical([piece.sourceId])||canonical(t.context)!==canonical([{targetId:piece.sourceId,kind:'range',start:piece.source.start,length:piece.source.end-piece.source.start}]))bad();
  const b=rows.creation_plan_bindings.find(b=>b.id===creatorCommandId(authorizationId,'bind-'+t.id)),binding=b&&JSON.parse(b.payload);if(!binding){if(required)fail('PRODUCTION_GENERATION_INCOMPLETE');continue;}
  if(b.plan_id!==planId||b.plan_version_id!==v.id||b.target_id!==t.id||binding.actorId!==g.actor_id||!(order(b.id)>order(v.id)&&order(b.id)<before))bad();if(live&&currentBinding(t.id)?.id!==b.id)fail('CONTROL_NOT_CURRENT');
  const candidateRow=rows.agent_candidates.find(c=>c.id===binding.candidateId),candidate=candidateRow&&JSON.parse(candidateRow.payload),a=rows.production_authorizations.find(a=>a.id===binding.authorizationId),authorization=a&&JSON.parse(a.payload);
  if(!start||binding.authorizationId!==authorizationId||authorization?.limits.maxCalls!==intent.request.maxCalls||authorization.expiresAt!==intent.request.expiresAt||binding.origin!=='automatic'||candidate?.status!=='accepted'||candidate.revisionId!==binding.revisionId||candidate.creationResult?.schema!=='production-model-result/v1'||candidate.basis?.policy?.authorizationId!==binding.authorizationId||authorization?.creation?.planVersionId!==v.id||!authorization.creation.targetIds.includes(t.id)||candidate.binding.documentId!==t.objectId||candidate.binding.branchId!==t.branchId||canonical(candidate.creationResult.draft.sources)!==canonical([piece.source]))bad();
  pieces.push({id:g.id+'/'+piece.id,draft:candidate.creationResult.draft});authorities.push({binding:candidate.binding,policy:candidate.basis.policy});
 }
 if(pieces.length!==intent.pieces.length){if(required)fail('PRODUCTION_GENERATION_INCOMPLETE');return null;}
 let previous=null;if(intent.previous){const m=rows.creation_requests.map(r=>JSON.parse(r.intent)).find(m=>m.schema===handoffSchema&&m.handoffId===intent.previous.handoffId&&m.version===intent.previous.version);if(!m)bad();if(content)previous=productionDraftFromMetadata(m,p=>JSON.parse(content(p.contentHash).text));else return {draft:null,authorities};}
 const draft=combineProductionDrafts({title:intent.request.title,sources:intent.sources,pieces,previous,shotKeys:intent.request.repair?.shotKeys??[]});return {draft,authorities};
}
export function productionGenerationAuthority(db,generationId,actorId){
 const rows=generationRows(db),g=rows.creation_requests.find(r=>r.id===generationId&&isProductionGenerationIntent(JSON.parse(r.intent)));if(!g)fail('PRODUCTION_GENERATION_NOT_FOUND');if(g.actor_id!==actorId)fail('ACTION_NOT_ALLOWED');
 if(rows.creation_requests.some(r=>{const p=JSON.parse(r.intent);return p.schema===generationStopSchema&&p.generationId===generationId;}))fail('PRODUCTION_GENERATION_STOPPED');return generationOutput(rows,g,db.prepare('SELECT id FROM projects').get().id,h=>readContent(db,h),{live:true});
}
function validateGenerationOutputFacts(rows,g,projectId,content,draft,before){const value=generationOutput(rows,g,projectId,content,{before});if(value.draft&&canonical(value.draft)!==canonical(draft))bad();}
function validateGenerationClosures(rows,projectId,content){
 const records=(rows.creation_requests??[]).map(r=>({...r,intent:JSON.parse(r.intent)})),sequence=id=>rows.events.find(e=>e.command_id===id)?.sequence;
 for(const g of records.filter(r=>isProductionGenerationIntent(r.intent))){
  const p=g.intent;validateGenerationRequest(p,projectId,g.id,true);if(p.previous){const m=records.find(r=>r.intent.schema===handoffSchema&&r.intent.handoffId===p.previous.handoffId&&r.intent.version===p.previous.version);if(!m||sequence(m.id)>=sequence(g.id)||canonical(m.intent.sources)!==canonical(p.sources))bad();for(const piece of p.pieces){const shot=m.intent.shots.find(s=>s.key===piece.shotKey);if(!shot||piece.source.key!==shot.sourceKey||piece.source.start!==shot.start||piece.source.end!==shot.end)bad();}}
  generationOutput(rows,g,projectId,content,{required:false});
 }
}

// The typed stop is an immediate transaction fence, including when a delayed
// runtime resolution has not yet issued the original production allowance.
export function assertProductionGenerationActive(db,planVersionId){
 const v=db.prepare('SELECT plan_id FROM creation_plan_versions WHERE id=?').get(planVersionId);if(!v)return;
 const rs=db.prepare('SELECT id,intent FROM creation_requests').all().map(r=>({...r,intent:JSON.parse(r.intent)})),g=rs.find(r=>isProductionGenerationIntent(r.intent)&&productionGenerationPlanId(r.id)===v.plan_id);
 if(g&&rs.some(r=>r.intent.schema===generationStopSchema&&r.intent.generationId===g.id))fail('PRODUCTION_GENERATION_STOPPED');
}
