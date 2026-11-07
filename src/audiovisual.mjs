import { fail,keys,id,name,newId,canonical,hash } from './contracts.mjs';
import { readContent } from './content-store.mjs';
export const avSchema=`
CREATE TABLE av_documents(object_id TEXT PRIMARY KEY REFERENCES objects(id), episode_id TEXT REFERENCES objects(id), shot_ids TEXT NOT NULL, command_id TEXT NOT NULL UNIQUE REFERENCES receipts(command_id) DEFERRABLE INITIALLY DEFERRED) STRICT;
CREATE TRIGGER immutable_av_document_update BEFORE UPDATE ON av_documents BEGIN SELECT RAISE(ABORT,'immutable av document'); END;
CREATE TRIGGER immutable_av_document_delete BEFORE DELETE ON av_documents BEGIN SELECT RAISE(ABORT,'immutable av document'); END;
PRAGMA user_version=12;`;
export const avCommands=['createAVPlan','saveAVRevision','createAVReference'];
export const avQueries=['avPlan','avPlans','avMaterials','avImpact'];
const exact=(x,f)=>keys(x,f,f,'INVALID_AV_PROPOSAL');
const list=(x,min=0)=>{if(!Array.isArray(x)||x.length<min||x.length>100)fail('INVALID_AV_PROPOSAL');};
const text=x=>{if(typeof x!=='string'||!x.trim()||Buffer.byteLength(x)>16384)fail('INVALID_AV_PROPOSAL');};
const unique=x=>{if(new Set(x).size!==x.length)fail('DUPLICATE_AV_ID');};
export function validateAVCommand(c){exact(c,['projectId','commandId','type','expectedVersion','payload']);id(c.projectId);id(c.commandId);if(c.expectedVersion!==null)fail('INVALID_COMMAND');if(c.type==='saveAVRevision'){keys(c.payload,['objectId','branchId','expectedHead','proposal','sourceRevisionId'],['objectId','branchId','expectedHead','proposal']);if(c.payload.sourceRevisionId!==undefined&&c.payload.sourceRevisionId!==null)id(c.payload.sourceRevisionId);id(c.payload.objectId);id(c.payload.branchId);if(c.payload.expectedHead!==null)id(c.payload.expectedHead);return hash(canonical(c));}
 if(c.type==='createAVReference'){exact(c.payload,['kind','name','parentId','text','branchId']);if(!['Character','Location','Variant','VoiceProfile'].includes(c.payload.kind))fail('AV_REFERENCE_ROLE');name(c.payload.name);text(c.payload.text);id(c.payload.branchId);if(c.payload.parentId!==null)id(c.payload.parentId);return hash(canonical(c));}
 exact(c.payload,['name','branchId','episodeId','shotIds']);name(c.payload.name);id(c.payload.branchId);if(c.payload.episodeId!==null)id(c.payload.episodeId);list(c.payload.shotIds,1);c.payload.shotIds.forEach(x=>id(x));unique(c.payload.shotIds);return hash(canonical(c));}
export function validateAVQuery(q){const f={avPlan:['objectId','branchId'],avPlans:['branchId'],avMaterials:['branchId'],avImpact:['revisionId']}[q.type];keys(q,['projectId','type',...f,...(q.type==='avPlans'?['metadataOnly']:[])],['projectId','type',...f],'INVALID_QUERY');id(q.projectId);f.forEach(k=>id(q[k]));if(q.metadataOnly!==undefined&&typeof q.metadataOnly!=='boolean')fail('INVALID_QUERY');}
function access(db){return {object:x=>db.prepare('SELECT * FROM objects WHERE id=?').get(x),revision:x=>db.prepare('SELECT * FROM revisions WHERE id=?').get(x),shot:x=>{const r=db.prepare('SELECT payload FROM shot_sources WHERE object_id=?').get(x);return r?JSON.parse(r.payload):null;},content:h=>readContent(db,h)};}
function registry(db,objectId){return db.prepare("SELECT 1 FROM sqlite_master WHERE name='av_documents'").get()?db.prepare('SELECT * FROM av_documents WHERE object_id=?').get(objectId):null;}
export function validateProposal(a,reg,projectId,body){
 exact(body,['schema','projectId','episodeId','shots','cues','requirements']);
 if(body.schema!=='av-plan/v1'||body.projectId!==projectId||body.episodeId!==reg.episode_id)fail('AV_SCOPE_MISMATCH');
 list(body.shots,1);list(body.cues);list(body.requirements);
 const scope=JSON.parse(reg.shot_ids),deps=new Map(),uses=[];
 const add=(r,targetType,targetId,role,kind)=>{
  exact(r,['objectId','revisionId','contentHash']);id(r.objectId);id(r.revisionId);
  const o=a.object(r.objectId),rev=a.revision(r.revisionId);
  if(!o||o.project_id!==projectId||!rev||rev.object_id!==o.id||rev.content_hash!==r.contentHash||(kind&&!kind.includes(o.kind)))fail('AV_REFERENCE_MISMATCH');
  const old=deps.get(o.id);if(old&&old.revisionId!==r.revisionId)fail('AV_AMBIGUOUS_REFERENCE');
  deps.set(o.id,{objectId:o.id,revisionId:r.revisionId,role:'av-source'});
  uses.push({targetType,targetId,role,...r});
 };
 const refs=(refs,type,target)=>{list(refs);for(const ref of refs){exact(ref,['role','objectId','revisionId','contentHash']);const kinds={character:['Character'],location:['Location'],appearance:['Variant'],voice:['VoiceProfile']}[ref.role];if(!kinds)fail('AV_REFERENCE_ROLE');const {role,...r}=ref;add(r,type,target,role,kinds);}};
 const shotMap=new Map();unique(body.shots.map(s=>{exact(s,['shotId','description','references']);return s.shotId;}));
 for(const s of body.shots){exact(s,['shotId','description','references']);id(s.shotId);text(s.description);if(!scope.includes(s.shotId))fail('AV_SHOT_SCOPE');const src=a.shot(s.shotId),o=a.object(s.shotId);if(!src||o?.project_id!==projectId||src.episodeId!==body.episodeId)fail('AV_SHOT_SOURCE_REQUIRED');shotMap.set(s.shotId,src);add({objectId:src.documentId,revisionId:src.revisionId,contentHash:src.contentHash},'shot',s.shotId,'script',['Document']);refs(s.references,'shot',s.shotId);}
 unique(body.cues.map(c=>{exact(c,['cueId','kind','shotIds','source','voice','instruction']);return c.cueId;}));
 for(const c of body.cues){exact(c,['cueId','kind','shotIds','source','voice','instruction']);id(c.cueId);text(c.instruction);list(c.shotIds);unique(c.shotIds);if(c.shotIds.some(x=>!shotMap.has(x)))fail('AV_CUE_SHOT_MISMATCH');if(!['dialogue','narration','music','effect','ambience'].includes(c.kind))fail('INVALID_AV_CUE');
  if(c.source!==null){exact(c.source,['shotId','start','end','text']);const src=shotMap.get(c.source.shotId);if(!src||!c.shotIds.includes(c.source.shotId)||!Number.isSafeInteger(c.source.start)||!Number.isSafeInteger(c.source.end)||c.source.start<src.start||c.source.end>src.end||c.source.end<=c.source.start||Array.from(a.content(src.contentHash).text).slice(c.source.start,c.source.end).join('')!==c.source.text)fail('AV_CUE_SOURCE_MISMATCH');add({objectId:src.documentId,revisionId:src.revisionId,contentHash:src.contentHash},'cue',c.cueId,'script',['Document']);}
  if(c.kind==='dialogue'&&c.source===null)fail('AV_CUE_SOURCE_REQUIRED');
  if(['dialogue','narration'].includes(c.kind)&&c.voice===null)fail('AV_VOICE_REQUIRED');
  if(c.voice!==null)add(c.voice,'cue',c.cueId,'voice',['VoiceProfile']);
 }
 unique(body.requirements.map(r=>{exact(r,['requirementId','targetType','targetId','medium','description','references']);return r.requirementId;}));
 for(const r of body.requirements){exact(r,['requirementId','targetType','targetId','medium','description','references']);id(r.requirementId);text(r.description);if(!['image','video','audio'].includes(r.medium)||!(r.targetType==='shot'?shotMap.has(r.targetId):r.targetType==='cue'&&body.cues.some(c=>c.cueId===r.targetId)))fail('AV_REQUIREMENT_TARGET');refs(r.references,'requirement',r.requirementId);for(const use of uses.filter(u=>u.targetType===r.targetType&&u.targetId===r.targetId))uses.push({...use,targetType:'requirement',targetId:r.requirementId});}
 return {inputs:[...deps.values()],uses};
}
export function avInputs(db,objectId,content){const reg=registry(db,objectId);if(!reg)return null;let body;try{body=JSON.parse(content.text);}catch{fail('INVALID_AV_PROPOSAL');}return validateProposal(access(db),reg,access(db).object(objectId).project_id,body);}
export function validateAVRevision(db,p){const v=avInputs(db,p.objectId,p.content);if(v){for(const r of v.inputs)if(!p.inputs.some(i=>i.objectId===r.objectId&&i.revisionId===r.revisionId))fail('AV_INPUT_REQUIRED');}return v;}
export function createAV(db,c){const p=c.payload,a=access(db);if(!db.prepare('SELECT 1 FROM branches WHERE id=?').get(p.branchId))fail('BRANCH_NOT_FOUND');for(const shotId of p.shotIds){const s=a.shot(shotId);if(a.object(shotId)?.project_id!==c.projectId||!s||s.episodeId!==p.episodeId)fail('AV_SHOT_SOURCE_REQUIRED');}const objectId=newId();db.prepare("INSERT INTO objects VALUES (?,?,'Document',?,NULL,?,1)").run(objectId,c.projectId,p.name,p.episodeId);db.prepare('INSERT INTO av_documents VALUES (?,?,?,?)').run(objectId,p.episodeId,canonical(p.shotIds),c.commandId);return {objectId,projectId:c.projectId,episodeId:p.episodeId,shotIds:p.shotIds};}
export function queryAV(db,q){const a=access(db),ids=db.prepare('SELECT * FROM av_documents ORDER BY object_id').all();
 if(q.type==='avPlans'&&q.metadataOnly)return ids.map(reg=>({objectId:reg.object_id,name:a.object(reg.object_id).name,episodeId:reg.episode_id}));
 if(q.type==='avMaterials'){return db.prepare("SELECT * FROM objects WHERE kind IN ('Document','Character','Location','Variant','VoiceProfile','Shot') ORDER BY id").all().map(o=>({objectId:o.id,name:o.name,kind:o.kind,parentId:o.parent_id,version:o.version,source:o.kind==='Shot'?a.shot(o.id):null,revisions:db.prepare('SELECT * FROM revisions WHERE object_id=? ORDER BY id').all(o.id).map(r=>({revisionId:r.id,contentHash:r.content_hash,content:a.content(r.content_hash)})),state:db.prepare('SELECT head,selection FROM branch_objects WHERE object_id=? AND branch_id=?').get(o.id,q.branchId)??{head:null,selection:null}}));}
 if(q.type==='avImpact'){if(!a.revision(q.revisionId))fail('REVISION_NOT_FOUND');const out=[];for(const reg of ids)for(const r of db.prepare('SELECT * FROM revisions WHERE object_id=? ORDER BY id').all(reg.object_id)){const v=validateProposal(a,reg,q.projectId,JSON.parse(a.content(r.content_hash).text));for(const use of v.uses.filter(u=>u.revisionId===q.revisionId))out.push({planId:reg.object_id,planRevisionId:r.id,...use});}return out;}
 const detail=reg=>{const o=a.object(reg.object_id);const versions=db.prepare('SELECT * FROM revisions WHERE object_id=? ORDER BY id').all(o.id).map(r=>{const content=a.content(r.content_hash),proposal=JSON.parse(content.text),v=validateProposal(a,reg,q.projectId,proposal);return {revisionId:r.id,proposal,inputs:JSON.parse(r.inputs),author:JSON.parse(r.author),affected:v.uses.filter(u=>db.prepare('SELECT selection FROM branch_objects WHERE branch_id=? AND object_id=?').get(q.branchId,u.objectId)?.selection!==u.revisionId)};});return {objectId:o.id,name:o.name,episodeId:reg.episode_id,shotIds:JSON.parse(reg.shot_ids),sources:JSON.parse(reg.shot_ids).map(shotId=>({shotId,...a.shot(shotId)})),versions,state:db.prepare('SELECT head,selection,selection_version AS selectionVersion FROM branch_objects WHERE branch_id=? AND object_id=?').get(q.branchId,o.id)??{head:null,selection:null,selectionVersion:0}};};
 if(q.type==='avPlans')return ids.map(detail);const reg=ids.find(x=>x.object_id===q.objectId);if(!reg)fail('AV_PLAN_NOT_FOUND');return detail(reg);
}
export function validateAVFacts(rows,projectId,content){const a={object:id=>rows.objects.find(o=>o.id===id),revision:id=>rows.revisions.find(r=>r.id===id),shot:id=>{const row=rows.shot_sources?.find(s=>s.object_id===id);return row?JSON.parse(row.payload):null;},content};for(const reg of rows.av_documents??[]){const o=a.object(reg.object_id),receipt=rows.receipts.find(r=>r.command_id===reg.command_id);if(o?.kind!=='Document'||o.project_id!==projectId||o.parent_id!==reg.episode_id||JSON.parse(receipt?.result??'null')?.objectId!==o.id)fail('AV_RELATION_MISMATCH');const shots=JSON.parse(reg.shot_ids);list(shots,1);unique(shots);if(canonical(JSON.parse(receipt.result).shotIds)!==canonical(shots)||JSON.parse(receipt.result).episodeId!==reg.episode_id)fail('AV_RELATION_MISMATCH');for(const sid of shots)if(a.shot(sid)?.episodeId!==reg.episode_id)fail('AV_RELATION_MISMATCH');if(content){for(const r of rows.revisions.filter(r=>r.object_id===o.id)){const v=validateProposal(a,reg,projectId,JSON.parse(content(r.content_hash).text));for(const ref of v.inputs)if(!JSON.parse(r.inputs).some(i=>i.objectId===ref.objectId&&i.revisionId===ref.revisionId))fail('AV_INPUT_REQUIRED');}for(const row of rows.agent_candidates??[]){const p=JSON.parse(row.payload);if(p.binding.documentId===o.id)validateProposal(a,reg,projectId,JSON.parse(p.output.text));}}}for(const e of rows.events)if(e.type==='createAVPlan'&&!(rows.av_documents??[]).some(r=>r.command_id===e.command_id))fail('AV_RELATION_MISMATCH');}

export function executeAV(db,c,author,save){
 const p=c.payload;if(c.type==='createAVPlan')return createAV(db,c);
 if(c.type==='createAVReference'){
  if(p.kind==='Variant'&&p.parentId===null)fail('INVALID_PARENT');
  if(p.parentId!==null){const parent=access(db).object(p.parentId);if(!parent||parent.project_id!==c.projectId||!(p.kind==='Variant'?['Character','Location','Prop']:p.kind==='VoiceProfile'?['Character']:[]).includes(parent.kind))fail('INVALID_PARENT');}
  const objectId=newId();db.prepare('INSERT INTO objects VALUES (?,?,?,?,NULL,?,1)').run(objectId,c.projectId,p.kind,p.name,p.parentId);
  return save(db,{...c,type:'createRevision',payload:{objectId,branchId:p.branchId,expectedHead:null,parentRevisionIds:[],content:{schema:'text/v1',text:p.text},inputs:[]}},author);
 }
 if(!registry(db,p.objectId))fail('AV_PLAN_NOT_FOUND');
 const content={schema:'text/v1',text:canonical(p.proposal)};
 if(Buffer.byteLength(content.text)>512*1024)fail('INVALID_CONTENT');
 const {inputs}=avInputs(db,p.objectId,content);
 const source=p.sourceRevisionId??p.expectedHead;if(source!==null&&access(db).revision(source)?.object_id!==p.objectId)fail('AV_REFERENCE_MISMATCH');
 return save(db,{...c,type:'createRevision',payload:{objectId:p.objectId,branchId:p.branchId,expectedHead:p.expectedHead,parentRevisionIds:[...new Set([p.expectedHead,source].filter(Boolean))],content,inputs}},author);
}

export function avRevisionPort(){return {id:'av',revision:validateAVRevision,review:null};}
