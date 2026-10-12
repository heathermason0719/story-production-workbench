import { validateOrigin,inspectReusedMedia } from './media-reuse.mjs';
import { keys,id,name,newId,canonical,hash,fail } from './contracts.mjs';
import { readContent,readBytes } from './content-store.mjs';
import { state,inputStatus } from './revisions.mjs';
import { inspectVideo } from './video-codec.mjs';
import { inspectAudio } from './audio-codec.mjs';
import { inspectPNG } from './image-codec.mjs';

export const editSchema=`
CREATE TABLE edit_documents(object_id TEXT PRIMARY KEY REFERENCES objects(id),plan_id TEXT NOT NULL REFERENCES av_documents(object_id),episode_id TEXT REFERENCES objects(id),shot_ids TEXT NOT NULL,command_id TEXT NOT NULL UNIQUE REFERENCES receipts(command_id) DEFERRABLE INITIALLY DEFERRED) STRICT;
CREATE TRIGGER immutable_edit_document_update BEFORE UPDATE ON edit_documents BEGIN SELECT RAISE(ABORT,'immutable edit document'); END;
CREATE TRIGGER immutable_edit_document_delete BEFORE DELETE ON edit_documents BEGIN SELECT RAISE(ABORT,'immutable edit document'); END;
PRAGMA user_version=17;`;
export const editCommands=['createEditPlan','saveEditRevision'];
export const editQueries=['editPlans','editPlan','editMaterials','editPlayback','editMediaBytes'];
export const editTimeBase=Object.freeze({numerator:1,denominator:1000000});
const exact=(x,f)=>keys(x,f,f,'INVALID_EDIT_PLAN');
const integer=(x,min=0,max=3600000000)=>{if(!Number.isSafeInteger(x)||x<min||x>max)fail('INVALID_EDIT_TIME');};
const list=(x,min=0)=>{if(!Array.isArray(x)||x.length<min||x.length>100)fail('INVALID_EDIT_PLAN');};
const ref=r=>{exact(r,['objectId','revisionId','contentHash']);id(r.objectId);id(r.revisionId);if(!/^[a-f0-9]{64}$/.test(r.contentHash))fail('INVALID_EDIT_REFERENCE');};
const bodyFor=(a,r)=>{try{return JSON.parse(a.content(r.content_hash).text);}catch(e){if(e.code)throw e;fail('INVALID_EDIT_PLAN');}};
const tableNames=['objects','branches','revisions','av_documents','shot_sources','edit_documents','image_targets','media_receipts','video_targets','video_receipts','audio_targets','audio_receipts','local_image_targets','local_image_receipts','local_audio_targets','local_audio_receipts','agent_candidates','reused_media_targets','reused_media_receipts'];
function rowsFor(db){return Object.fromEntries(tableNames.map(t=>[t,db.prepare("SELECT 1 FROM sqlite_master WHERE name=?").get(t)?db.prepare(t==='revisions'?`SELECT r.* FROM revisions r ORDER BY (SELECT MIN(e.sequence) FROM events e WHERE json_extract(e.result,'$.revisionId')=r.id),r.id`:`SELECT * FROM ${t}`).all():[]]));}
function access(rows,content){return {rows,content,object:x=>rows.objects.find(o=>o.id===x),revision:x=>rows.revisions.find(r=>r.id===x)};}
function exactRevision(a,r,projectId){ref(r);const v=a.revision(r.revisionId);if(!v||v.object_id!==r.objectId||v.content_hash!==r.contentHash||a.object(r.objectId)?.project_id!==projectId)fail('EDIT_REFERENCE_MISMATCH');return v;}

// Resolve only a proven P4 receipt for this exact Revision. Neither head nor
// preview is a material resolver; an initial request is never playable media.
function material(a,r,projectId){
 const revision=exactRevision(a,r,projectId),m=bodyFor(a,revision);
 const profiles={ 'video-result/v1':['video','video_targets','video_receipts'], 'image-result/v1':['still','image_targets','media_receipts'], 'audio-result/v1':['audio','audio_targets','audio_receipts'], 'local-image/v1':['still','local_image_targets','local_image_receipts'], 'local-audio/v1':['audio','local_audio_targets','local_audio_receipts'] };
 const profile=m.schema==='reused-media/v1'?[m.kind,'reused_media_targets','reused_media_receipts']:profiles[m.schema];if(!profile)fail('EDIT_MEDIA_RECEIPT_REQUIRED');
 const [kind,targets,receipts]=profile,t=a.rows[targets].find(t=>t.object_id===r.objectId);
 const local=m.schema.startsWith('local-')||m.schema==='reused-media/v1';
 const receipt=a.rows[receipts].find(x=>x.object_id===r.objectId&&(local?x.revision_id===r.revisionId:x.attempt_id===m.requestId)&&x.manifest===canonical(m));
 if(!t||!receipt||receipt.content_hash!==m.contentHash||(!local&&!a.rows.agent_candidates.some(c=>c.object_id===r.objectId&&c.revision_id===r.revisionId)))fail('EDIT_MEDIA_RECEIPT_REQUIRED');
 const basis=JSON.parse(t.request??t.basis);
 return {kind,reference:r,manifest:m,basis,revisionId:r.revisionId,sourceTimeBase:kind==='video'?{numerator:1,denominator:m.fps}:kind==='audio'?m.timeBase:null,sourceLength:kind==='video'?m.frameCount:kind==='audio'?m.sampleFrames:1};
}
function readable(db,m){if(m.manifest.originHash)validateOrigin(JSON.parse(JSON.parse(readBytes(db,m.manifest.originHash)).text),h=>readBytes(db,h));if(m.manifest.packaging?.originalContentHash)readBytes(db,m.manifest.packaging.originalContentHash);const bytes=readBytes(db,m.manifest.contentHash),actual=m.manifest.originHash?inspectReusedMedia(m.kind,bytes):({video:inspectVideo,audio:inspectAudio,still:inspectPNG})[m.kind](bytes);if(Object.entries(actual).some(([k,v])=>canonical(v)!==canonical(m.manifest[k])))fail('MEDIA_CONTENT_MISMATCH');return bytes;}
function registry(db,id){return db.prepare("SELECT 1 FROM sqlite_master WHERE name='edit_documents'").get()?db.prepare('SELECT * FROM edit_documents WHERE object_id=?').get(id):null;}
function duration(m,start,end){return Math.round((end-start)*m.sourceTimeBase.numerator*1000000/m.sourceTimeBase.denominator);}

export function validateEditProposal(a,reg,projectId,b){
 exact(b,['schema','projectId','episodeId','plan','timeBase','clips','sounds']);
 if(b.schema!=='edit-plan/v1'||b.projectId!==projectId||b.episodeId!==reg.episode_id||b.plan?.objectId!==reg.plan_id||canonical(b.timeBase)!==canonical(editTimeBase))fail('EDIT_SCOPE_MISMATCH');
 const pv=exactRevision(a,b.plan,projectId),av=a.rows.av_documents.find(r=>r.object_id===b.plan.objectId),plan=bodyFor(a,pv);
 if(!av||av.episode_id!==b.episodeId||plan.schema!=='av-plan/v1')fail('EDIT_SCOPE_MISMATCH');
 const scope=JSON.parse(reg.shot_ids),inputs=new Map(),materials=[],add=r=>{const old=inputs.get(r.objectId);if(old&&old.revisionId!==r.revisionId)fail('EDIT_AMBIGUOUS_REFERENCE');inputs.set(r.objectId,{objectId:r.objectId,revisionId:r.revisionId,role:'edit-source'});};add(b.plan);
 list(b.clips,1);list(b.sounds);if(new Set(b.clips.map(c=>c.shotId)).size!==b.clips.length||canonical([...b.clips.map(c=>c.shotId)].sort())!==canonical([...scope].sort()))fail('EDIT_SHOT_SCOPE');
 let end=0;
 for(const c of b.clips){
  exact(c,['shotId','kind','material','startTick','durationTicks','sourceIn','sourceOut']);id(c.shotId);integer(c.startTick);integer(c.durationTicks,1);integer(c.sourceIn);integer(c.sourceOut);
  const src=a.rows.shot_sources.find(r=>r.object_id===c.shotId),o=a.object(c.shotId);
  if(o?.project_id!==projectId||o.parent_id!==b.episodeId||!src||!plan.shots.some(s=>s.shotId===c.shotId)||!JSON.parse(av.shot_ids).includes(c.shotId))fail('EDIT_SHOT_SCOPE');
  if(!['video','still'].includes(c.kind)||c.startTick!==end)fail('EDIT_NONCONTIGUOUS');
  end+=c.durationTicks;integer(end,1);
  if(c.material===null){if(c.sourceIn||c.sourceOut)fail('INVALID_EDIT_TIME');continue;}
  const m=material(a,c.material,projectId);
  if(m.kind!==c.kind||m.basis.planId!==b.plan.objectId||m.basis.planRevisionId!==b.plan.revisionId||m.basis.requirement.targetType!=='shot'||m.basis.requirement.targetId!==c.shotId)fail('EDIT_MEDIA_SCOPE');
  if(c.kind==='still'?(c.sourceIn!==0||c.sourceOut!==1):(c.sourceOut>m.sourceLength||c.sourceIn>=c.sourceOut||duration(m,c.sourceIn,c.sourceOut)!==c.durationTicks))fail('INVALID_EDIT_TIME');
  add(c.material);materials.push({...m,shotId:c.shotId});
 }
 if(new Set(b.sounds.map(s=>s.cueId)).size!==b.sounds.length)fail('EDIT_CUE_SCOPE');
 const cues=plan.cues.filter(c=>c.shotIds.some(s=>scope.includes(s)));
 if(canonical(cues.map(c=>c.cueId).sort())!==canonical(b.sounds.map(s=>s.cueId).sort()))fail('EDIT_CUE_SCOPE');
 for(const s of b.sounds){
  exact(s,['cueId','anchorShotId','material','startTick','durationTicks','sourceIn','sourceOut','gain']);id(s.cueId);id(s.anchorShotId);integer(s.startTick);integer(s.durationTicks);integer(s.sourceIn);integer(s.sourceOut);
  if(typeof s.gain!=='number'||!Number.isFinite(s.gain)||s.gain<0||s.gain>2)fail('INVALID_EDIT_GAIN');
  const cue=cues.find(c=>c.cueId===s.cueId),clip=b.clips.find(c=>c.shotId===s.anchorShotId);
  if(!cue||!clip||!cue.shotIds.includes(s.anchorShotId))fail('EDIT_CUE_SCOPE');
  if(s.material===null){if(s.durationTicks||s.sourceIn||s.sourceOut)fail('INVALID_EDIT_TIME');continue;}
  const m=material(a,s.material,projectId);
  if(m.kind!=='audio'||m.basis.planId!==b.plan.objectId||m.basis.planRevisionId!==b.plan.revisionId||m.basis.cue.cueId!==s.cueId||m.basis.timing.anchorShotId!==s.anchorShotId)fail('EDIT_MEDIA_SCOPE');
  if(s.sourceIn>=s.sourceOut||s.sourceOut>m.sourceLength||duration(m,s.sourceIn,s.sourceOut)!==s.durationTicks)fail('INVALID_EDIT_TIME');
  integer(s.startTick+s.durationTicks,1);add(s.material);materials.push({...m,cueId:s.cueId});
 }
 return {inputs:[...inputs.values()],materials,durationTicks:end};
}
export function validateEditCommand(c){exact(c,['projectId','commandId','type','expectedVersion','payload']);id(c.projectId);id(c.commandId);if(c.expectedVersion!==null)fail('INVALID_EDIT_PLAN');const p=c.payload;
 if(c.type==='createEditPlan'){exact(p,['name','branchId','proposal']);name(p.name);id(p.branchId);}
 else{exact(p,['objectId','branchId','expectedHead','sourceRevisionId','proposal']);id(p.objectId);id(p.branchId);for(const f of ['expectedHead','sourceRevisionId'])if(p[f]!==null)id(p[f]);}return hash(canonical(c));}
export function validateEditQuery(q){const f={editPlans:['branchId'],editPlan:['branchId','objectId'],editMaterials:['branchId','planId','planRevisionId'],editPlayback:['branchId','objectId','revisionId','mode'],editMediaBytes:['branchId','objectId','revisionId','materialRevisionId','mode']}[q.type];exact(q,['projectId','type',...f]);id(q.projectId);for(const k of f)if(k==='mode'){if(!['formal','preview'].includes(q.mode))fail('INVALID_EDIT_MODE');}else id(q[k]);}
export function validateEditRevision(db,p){const reg=registry(db,p.objectId);if(!reg)return;let b;try{b=JSON.parse(p.content.text);}catch{fail('INVALID_EDIT_PLAN');}const v=validateEditProposal(access(rowsFor(db),h=>readContent(db,h)),reg,db.prepare('SELECT id FROM projects').get().id,b);if(canonical(p.inputs.map(({objectId,revisionId,role})=>({objectId,revisionId,role})))!==canonical(v.inputs))fail('EDIT_INPUT_REQUIRED');}
export function executeEdit(db,c,author,save){
 const p=c.payload;let objectId=p.objectId,reg;
 if(c.type==='createEditPlan'){
  objectId=newId();reg={object_id:objectId,plan_id:p.proposal.plan?.objectId,episode_id:p.proposal.episodeId,shot_ids:canonical(p.proposal.clips?.map(c=>c.shotId))};
  const a=access(rowsFor(db),h=>readContent(db,h));validateEditProposal(a,reg,c.projectId,p.proposal);
  db.prepare("INSERT INTO objects VALUES (?,?,'Document',?,NULL,?,1)").run(objectId,c.projectId,p.name,reg.episode_id);
  db.prepare('INSERT INTO edit_documents VALUES (?,?,?,?,?)').run(objectId,reg.plan_id,reg.episode_id,reg.shot_ids,c.commandId);
 }else{reg=registry(db,objectId);if(!reg)fail('EDIT_PLAN_NOT_FOUND');}
 const v=validateEditProposal(access(rowsFor(db),h=>readContent(db,h)),reg,c.projectId,p.proposal);
 if(Buffer.byteLength(canonical(p.proposal))>512*1024||v.inputs.length>200)fail('INVALID_EDIT_PLAN');
 const head=p.expectedHead??null,source=p.sourceRevisionId??head;if(source&&db.prepare('SELECT object_id FROM revisions WHERE id=?').get(source)?.object_id!==objectId)fail('EDIT_REFERENCE_MISMATCH');
 return save(db,{...c,type:'createRevision',payload:{objectId,branchId:p.branchId,expectedHead:head,parentRevisionIds:[...new Set([head,source].filter(Boolean))],content:{schema:'text/v1',text:canonical(p.proposal)},inputs:v.inputs}},author);
}
function inspectStatus(db,m,branchId){
 const current=state(db,branchId,m.reference.objectId),issues=[];
 if(current.selection!==m.reference.revisionId)issues.push({code:current.selection?'EDIT_MATERIAL_NOT_CURRENT':'EDIT_MATERIAL_UNADOPTED',currentSelection:current.selection});
 try{if(inputStatus(db,branchId,m.reference.revisionId).length)issues.push({code:'EDIT_STALE_INPUTS'});}catch(e){issues.push({code:e.code??'EDIT_UNREADABLE'});}
 try{readable(db,m);}catch(e){issues.push({code:e.code??'EDIT_UNREADABLE'});}
 return {issues,readable:!issues.some(i=>!['EDIT_MATERIAL_NOT_CURRENT','EDIT_MATERIAL_UNADOPTED','EDIT_STALE_INPUTS'].includes(i.code)),adopted:current.selection===m.reference.revisionId};
}
function playback(db,q){
 const reg=registry(db,q.objectId);if(!reg)fail('EDIT_PLAN_NOT_FOUND');const rows=rowsFor(db),a=access(rows,h=>readContent(db,h)),r=a.revision(q.revisionId);if(r?.object_id!==q.objectId)fail('EDIT_REFERENCE_MISMATCH');
 const proposal=bodyFor(a,r),v=validateEditProposal(a,reg,q.projectId,proposal),issues=[];
 const selected=state(db,q.branchId,q.objectId).selection;if(selected!==q.revisionId)issues.push({code:'EDIT_PLAN_UNADOPTED',currentSelection:selected});
 for(const i of inputStatus(db,q.branchId,q.revisionId))issues.push({code:'EDIT_STALE_INPUTS',...i});
 const annotate=(p,key)=>{if(p.material===null){const issue={code:'EDIT_MISSING_MATERIAL',[key]:p[key]};issues.push(issue);return {...p,issues:[issue],readable:false,media:null};}const m=v.materials.find(m=>m[key]===p[key]),s=inspectStatus(db,m,q.branchId);const local=s.issues.map(i=>({...i,[key]:p[key],revisionId:m.reference.revisionId}));if(key==='cueId'&&p.startTick+p.durationTicks>v.durationTicks)local.push({code:'EDIT_SOUND_OUTSIDE_RANGE',cueId:p.cueId});issues.push(...local);return {...p,...s,issues:local,media:m};};
 const clips=proposal.clips.map(c=>annotate(c,'shotId')),sounds=proposal.sounds.map(s=>annotate(s,'cueId'));
 const ready=q.mode==='formal'?issues.length===0:[...clips,...sounds].every(c=>c.readable)&&!issues.some(i=>i.code==='EDIT_SOUND_OUTSIDE_RANGE');
 return {objectId:q.objectId,revisionId:q.revisionId,mode:q.mode,proposal,clips,sounds,issues,ready,durationTicks:v.durationTicks,sources:JSON.parse(reg.shot_ids).map(shotId=>({shotId,...JSON.parse(rows.shot_sources.find(s=>s.object_id===shotId).payload)}))};
}
export function validateEditReview(db,p){if(!registry(db,p.objectId))return;const v=playback(db,{projectId:db.prepare('SELECT id FROM projects').get().id,branchId:p.branchId,objectId:p.objectId,revisionId:p.revisionId,mode:'preview'});if(!v.ready)fail('EDIT_NOT_PLAYABLE',{issues:v.issues});for(const m of [...v.clips,...v.sounds]){const s=state(db,p.branchId,m.material.objectId);if(s.selection!==m.material.revisionId&&(p.baseline!=='retain'||!db.prepare('SELECT 1 FROM selection_history WHERE branch_id=? AND object_id=? AND revision_id=?').get(p.branchId,m.material.objectId,m.material.revisionId)))fail('EDIT_MATERIAL_UNADOPTED');}}
export function queryEdit(db,q){
 if(q.type==='editPlayback')return playback(db,q);
 if(q.type==='editMediaBytes'){const p=playback(db,q);if(!p.ready)fail('EDIT_NOT_PLAYABLE',{issues:p.issues});const m=[...p.clips,...p.sounds].find(c=>c.material?.revisionId===q.materialRevisionId)?.media;if(!m)fail('EDIT_MEDIA_SCOPE');return {manifest:m.manifest,base64:readable(db,m).toString('base64')};}
 const a=access(rowsFor(db),h=>readContent(db,h));
 if(q.type==='editMaterials'){
  const r=a.revision(q.planRevisionId);if(r?.object_id!==q.planId||!a.rows.av_documents.some(p=>p.object_id===q.planId))fail('EDIT_SCOPE_MISMATCH');
  const out=[];for(const r of a.rows.revisions){try{const m=material(a,{objectId:r.object_id,revisionId:r.id,contentHash:r.content_hash},q.projectId);if(m.basis.branchId===q.branchId&&m.basis.planId===q.planId&&m.basis.planRevisionId===q.planRevisionId)out.push({...m,...inspectStatus(db,m,q.branchId)});}catch(e){if(!['EDIT_MEDIA_RECEIPT_REQUIRED','INVALID_EDIT_PLAN','MISSING_CONTENT','CORRUPT_CONTENT'].includes(e.code))throw e;}}return out;
 }
 const detail=reg=>({objectId:reg.object_id,name:a.object(reg.object_id).name,planId:reg.plan_id,episodeId:reg.episode_id,shotIds:JSON.parse(reg.shot_ids),state:state(db,q.branchId,reg.object_id),versions:a.rows.revisions.filter(r=>r.object_id===reg.object_id).map(r=>({revisionId:r.id,contentHash:r.content_hash,parents:JSON.parse(r.parents),author:JSON.parse(r.author),proposal:bodyFor(a,r)}))});
 if(q.type==='editPlans')return a.rows.edit_documents.map(detail);const reg=registry(db,q.objectId);if(!reg)fail('EDIT_PLAN_NOT_FOUND');return detail(reg);
}
export function validateEditFacts(rows,projectId,bytesForHash){
 const bad=()=>fail('EDIT_RELATION_MISMATCH'),a=access(Object.fromEntries(tableNames.map(t=>[t,rows[t]??[]])),h=>JSON.parse(bytesForHash(h)));
 for(const e of rows.events.filter(e=>e.type==='createEditPlan'))if(!(rows.edit_documents??[]).some(r=>r.command_id===e.command_id))bad();
 for(const reg of rows.edit_documents??[]){const o=a.object(reg.object_id),receipt=rows.receipts.find(r=>r.command_id===reg.command_id),created=JSON.parse(receipt?.result??'null');if(o?.kind!=='Document'||o.project_id!==projectId||o.parent_id!==reg.episode_id||created?.objectId!==o.id||!a.rows.av_documents.some(p=>p.object_id===reg.plan_id&&p.episode_id===reg.episode_id)||!rows.events.some(e=>e.type==='createEditPlan'&&e.command_id===reg.command_id)||!a.revision(created.revisionId))bad();
  if(bytesForHash)for(const r of a.rows.revisions.filter(r=>r.object_id===o.id)){const b=bodyFor(a,r),v=validateEditProposal(a,reg,projectId,b);if(canonical(JSON.parse(r.inputs).map(({objectId,revisionId,role})=>({objectId,revisionId,role})))!==canonical(v.inputs))bad();}
 }
}
