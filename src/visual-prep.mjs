import {keys,id,name,fail,canonical,hash} from './contracts.mjs';
import {inspectPNG} from './image-codec.mjs';
import {readBytes,readContent,writeBytes} from './content-store.mjs';
import {queryProduction} from './production.mjs';

export const visualPrepSchema=`
CREATE TABLE visual_prep_records(
 id TEXT PRIMARY KEY REFERENCES receipts(command_id) DEFERRABLE INITIALLY DEFERRED,
 branch_id TEXT NOT NULL REFERENCES branches(id),
 kind TEXT NOT NULL CHECK(kind IN ('image','choice','sheet')),
 entity_id TEXT REFERENCES objects(id),
 shot_id TEXT REFERENCES objects(id),
 plan_revision_id TEXT REFERENCES revisions(id),
 image_id TEXT REFERENCES visual_prep_records(id) DEFERRABLE INITIALLY DEFERRED,
 content_hash TEXT,
 payload TEXT NOT NULL
) STRICT;
CREATE INDEX visual_prep_scope ON visual_prep_records(branch_id,entity_id,shot_id,plan_revision_id);
CREATE TRIGGER immutable_visual_prep_update BEFORE UPDATE ON visual_prep_records BEGIN SELECT RAISE(ABORT,'immutable visual prep'); END;
CREATE TRIGGER immutable_visual_prep_delete BEFORE DELETE ON visual_prep_records BEGIN SELECT RAISE(ABORT,'immutable visual prep'); END;
PRAGMA user_version=24;`;
export const visualPrepQueries=['visualPrepState','visualPrepBytes'];
export const visualPrepMethods=['readVisualPrep','readVisualPrepImage','saveVisualPrepImage','chooseVisualPrepImage','saveVisualPrepSheet'];
const code='VISUAL_PREP_SCOPE';
const exact=(x,allowed,required=allowed)=>keys(x,allowed,required,code);
const digest=s=>{if(typeof s!=='string'||! /^[a-f0-9]{64}$/.test(s))fail(code);};
const checkVersion=v=>{if(!Number.isSafeInteger(v)||v<1)fail(code);};
const scopeKeys=['branchId','handoffId','version'];
const validateScope=p=>{id(p.branchId,code);id(p.handoffId,code);checkVersion(p.version);};
const changes=['receiveVisualPrepImage','chooseVisualPrepImage','saveVisualPrepSheet'];
export const visualPrepCommands=changes;

export function validateVisualPrepCommand(c){
 exact(c,['projectId','commandId','type','expectedVersion','payload']);id(c.projectId,code);id(c.commandId,code);
 if(c.expectedVersion!==null||!changes.includes(c.type))fail(code);
 const p=c.payload;
 if(c.type==='saveVisualPrepSheet'){
  exact(p,[...scopeKeys,'shotIds','expectedHash']);digest(p.expectedHash);
  if(!Array.isArray(p.shotIds)||p.shotIds.length<1||p.shotIds.length>150||new Set(p.shotIds).size!==p.shotIds.length)fail(code);
  p.shotIds.forEach(x=>id(x,code));
 }else{
  const required=[...scopeKeys,'entityId','shotId',...(c.type==='receiveVisualPrepImage'?['filename','contentHash']:['imageId'])];
  exact(p,required);id(p.entityId,code);if(p.shotId!==null)id(p.shotId,code);
  if(c.type==='receiveVisualPrepImage'){name(p.filename,code);if(p.filename.length>160||/[\\/\u0000-\u001f]/.test(p.filename))fail(code);digest(p.contentHash);}
  else if(p.imageId!==null)id(p.imageId,code);
 }
 validateScope(p);
 return hash(canonical(c));
}
export function validateVisualPrepQuery(q){
 const fields=q.type==='visualPrepBytes'?['branchId','imageId']:scopeKeys;
 exact(q,['projectId','type',...fields]);id(q.projectId,code);id(q.branchId,code);
 if(q.type==='visualPrepBytes')id(q.imageId,code);else validateScope(q);
}
function data(db,p){
 const saved=queryProduction(db,{branchId:p.branchId}).filter(r=>r.intent.schema==='production-handoff/v1'&&r.intent.handoffId===p.handoffId).map(r=>r.intent);
 const m=saved.find(x=>x.version===p.version);if(!m)fail(code);
 const entities=m.entities.filter(x=>['Character','Location'].includes(x.kind));
 const plans=new Map(m.plans.map(plan=>{const row=db.prepare('SELECT content_hash FROM revisions WHERE id=? AND object_id=?').get(plan.revisionId,plan.objectId);if(!row||plan.contentHash!==row.content_hash)fail(code);return [plan.sourceKey,{id:plan.revisionId,proposal:JSON.parse(readContent(db,row.content_hash).text)}];}));
 return {m,entities,plans,latest:m.version===saved.at(-1).version};
}
const at=(rows,id)=>rows.find(r=>r.id===id&&r.kind==='image');
const image=r=>r?{id:r.id,...JSON.parse(r.payload).image}:null;
const projectRows=(db,branchId)=>db.prepare('SELECT v.* FROM visual_prep_records v JOIN events e ON e.command_id=v.id WHERE v.branch_id=? ORDER BY e.sequence').all(branchId);
const isSelection=(r,entity,shot,plan)=>r.kind!=='sheet'&&r.entity_id===entity&&r.shot_id===shot&&r.plan_revision_id===plan;
function choices(rows,scope){
 const {m,entities,plans}=scope;
 const perEntity=entities.filter((e,i)=>entities.findIndex(x=>x.reference.objectId===e.reference.objectId)===i).map(e=>{
  const entityId=e.reference.objectId,base=rows.findLast(r=>isSelection(r,entityId,null,null));
  return {entityId,name:e.name,role:e.kind==='Character'?'character':'location',mainImage:image(at(rows,base?.image_id)),images:rows.filter(r=>r.kind==='image'&&r.entity_id===entityId).map(image).reverse()};
 });
 const byId=new Map(perEntity.map(e=>[e.entityId,e]));
 const shots=m.shots.map((s,i)=>{
  const p=plans.get(s.sourceKey),v=p?.proposal.shots.find(x=>x.shotId===s.shotId);if(!v)fail(code);
  const references=[...new Set(s.entityKeys)].flatMap(k=>{
   const e=entities.find(x=>x.key===k);if(!e)return [];
   const entityId=e.reference.objectId,base=byId.get(entityId),override=rows.findLast(r=>isSelection(r,entityId,s.shotId,p.id)),picked=image(at(rows,override?.image_id));
   return [{entityId,name:e.name,role:base.role,source:picked?'shot':base.mainImage?'prep':'missing',image:picked??base.mainImage}];
  }).filter((r,i,a)=>a.findIndex(x=>x.entityId===r.entityId)===i);
  const video=p.proposal.requirements.filter(x=>x.targetType==='shot'&&x.targetId===s.shotId&&x.medium==='video');
  return {shotId:s.shotId,shotKey:s.key,number:i+1,scene:m.scenes.find(x=>x.key===s.sceneKey)?.title??'',description:v.description,prompts:video.map(q=>q.description),references};
 });
 const sheets=rows.filter(r=>r.kind==='sheet').map(r=>JSON.parse(r.payload)).filter(x=>x.handoffId===m.handoffId).reverse();
 return {entities:perEntity,shots,sheets,latest:scope.latest,previewHash:hash(canonical(shots))};
}
export function queryVisualPrep(db,q){
 const rows=projectRows(db,q.branchId);
 if(q.type==='visualPrepBytes'){
  const r=at(rows,q.imageId);if(!r)fail(code);
  const bytes=readBytes(db,r.content_hash);inspectPNG(bytes);return {image:image(r),base64:bytes.toString('base64')};
 }
 return choices(rows,data(db,q));
}
export function executeVisualPrep(db,c,author,bytes){
 if(author?.kind!=='human')fail('INVALID_MEMBER_SESSION');
 const p=c.payload,scope=data(db,p);if(!scope.latest)fail('VISUAL_PREP_OUTDATED');
 const rows=projectRows(db,p.branchId);let kind,entityId=null,shotId=null,plan=null,imageId=null,contentHash=null,result;
 if(c.type==='saveVisualPrepSheet'){
  const state=choices(rows,scope);
  if(state.previewHash!==p.expectedHash)fail('VISUAL_PREP_CHANGED');
  const shots=state.shots.filter(x=>p.shotIds.includes(x.shotId));if(shots.length!==p.shotIds.length)fail(code);
  kind='sheet';result={id:c.commandId,handoffId:p.handoffId,version:p.version,shots};
 }else{
  const matched=scope.entities.filter(x=>x.reference.objectId===p.entityId);if(!matched.length)fail(code);
  entityId=p.entityId;shotId=p.shotId;
  if(shotId){
   const shot=scope.m.shots.find(x=>x.shotId===shotId);
   if(!shot||!matched.some(x=>shot.entityKeys.includes(x.key)))fail(code);
   plan=scope.plans.get(shot.sourceKey).id;
  }
  if(c.type==='receiveVisualPrepImage'){
   if(!Buffer.isBuffer(bytes)||hash(bytes)!==p.contentHash)fail('INVALID_VISUAL_PREP_IMAGE');
   const meta=inspectPNG(bytes,{maxBytes:8*1024*1024});
   contentHash=writeBytes(db,bytes);imageId=c.commandId;kind='image';
   result={id:imageId,image:{filename:p.filename,origin:'local-upload',contentHash,width:meta.width,height:meta.height}};
  }else{
   if(p.imageId!==null&&at(rows,p.imageId)?.entity_id!==entityId)fail(code);
   imageId=p.imageId;kind='choice';result={id:c.commandId,imageId};
  }
 }
 db.prepare('INSERT INTO visual_prep_records VALUES (?,?,?,?,?,?,?,?,?)').run(c.commandId,p.branchId,kind,entityId,shotId,plan,imageId,contentHash,canonical(result));
 return result;
}
export function validateVisualPrepFacts(rows,bytesForHash){
 const all=rows.visual_prep_records??[];
 for(const r of all){
  const result=JSON.parse(r.payload),receipt=rows.receipts.find(x=>x.command_id===r.id),event=rows.events.find(e=>e.command_id===r.id);
  if(result.id!==r.id||canonical(JSON.parse(receipt?.result??'null'))!==canonical(result)||event?.type!==({image:'receiveVisualPrepImage',choice:'chooseVisualPrepImage',sheet:'saveVisualPrepSheet'}[r.kind]))fail(code);
  if(r.entity_id&&!rows.objects.some(o=>o.id===r.entity_id&&['Character','Location'].includes(o.kind)))fail(code);
  if(r.shot_id&&!rows.objects.some(o=>o.id===r.shot_id&&o.kind==='Shot'))fail(code);
  if(r.plan_revision_id&&!rows.revisions.some(x=>x.id===r.plan_revision_id))fail(code);
  const checkImage=(id,entity)=>{const ref=at(all,id);if(!ref||ref.branch_id!==r.branch_id||ref.entity_id!==entity)fail(code);return ref;};
  if(r.image_id)checkImage(r.image_id,r.entity_id);
  if(r.kind==='image'){
   if(r.id!==r.image_id||result.image.contentHash!==r.content_hash)fail(code);
   if(bytesForHash){const bytes=bytesForHash(r.content_hash),actual=inspectPNG(bytes,{maxBytes:8*1024*1024});if(hash(bytes)!==r.content_hash||result.image.width!==actual.width||result.image.height!==actual.height)fail(code);}
  }else if(r.kind==='sheet'){
   const version=(rows.creation_requests??[]).filter(x=>x.branch_id===r.branch_id).map(x=>JSON.parse(x.intent)).find(x=>x.schema==='production-handoff/v1'&&x.handoffId===result.handoffId&&x.version===result.version);
   if(!version)fail(code);
   for(const shot of result.shots){
    if(!version.shots.some(s=>s.shotId===shot.shotId))fail(code);
    for(const ref of shot.references)if(ref.image&&canonical(image(checkImage(ref.image.id,ref.entityId)))!==canonical(ref.image))fail(code);
   }
  }
 }
}

export function invokeVisualPrep(method,p,e,core){
 const base=['projectId','handoffId','version'],branchId=e.branchId;
 if(method==='readVisualPrep'){
  exact(p,base);return core.queryForMember({...p,branchId,type:'visualPrepState'},e.session);
 }
 if(method==='readVisualPrepImage'){
  exact(p,[...base,'imageId']);
  id(p.handoffId,code);checkVersion(p.version);
  return core.queryForMember({projectId:p.projectId,type:'visualPrepBytes',branchId,imageId:p.imageId},e.session);
 }
 if(method==='saveVisualPrepImage'){
  exact(p,[...base,'commandId','entityId','filename','base64','shotId'],[...base,'commandId','entityId','filename','base64']);
  if(typeof p.base64!=='string'||p.base64.length>Math.ceil(8*1024*1024/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(p.base64))fail('INVALID_VISUAL_PREP_IMAGE');
  const bytes=Buffer.from(p.base64,'base64');
  if(bytes.toString('base64')!==p.base64)fail('INVALID_VISUAL_PREP_IMAGE');
  const {projectId,commandId,handoffId,version,entityId,shotId=null,filename}=p;
  return core.receiveVisualPrepImage({projectId,commandId,type:'receiveVisualPrepImage',expectedVersion:null,payload:{branchId,handoffId,version,entityId,shotId,filename,contentHash:hash(bytes)}},e.session,bytes);
 }
 const fields=method==='saveVisualPrepSheet'?['shotIds','expectedHash']:['entityId','shotId','imageId'];
 exact(p,[...base,'commandId',...fields],method==='saveVisualPrepSheet'?[...base,'commandId','shotIds','expectedHash']: [...base,'commandId','entityId','imageId']);
 const {projectId,commandId,handoffId,version,shotId=null,entityId,imageId,shotIds,expectedHash}=p;
 const payload={branchId,handoffId,version,...(method==='saveVisualPrepSheet'?{shotIds,expectedHash}:{shotId,entityId,imageId})};
 return core.executeHumanRevision({projectId,commandId,type:method,expectedVersion:null,payload},e.session);
}
