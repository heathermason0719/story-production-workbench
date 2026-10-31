import {creatorCommandId} from './controlled-creator.mjs';
import { fail, keys, id, name, number, newId, canonical, hash } from './contracts.mjs';
import { revision } from './revisions.mjs';

export const shotCommands = ['createShot', 'bindShotSource', 'orderShot'];
export const shotQueries = ['shot', 'shots', 'inspectShotImpact'];
export const shotSchema = `
CREATE TABLE shot_sources(object_id TEXT PRIMARY KEY REFERENCES objects(id), revision_id TEXT NOT NULL REFERENCES revisions(id), command_id TEXT NOT NULL UNIQUE REFERENCES receipts(command_id) DEFERRABLE INITIALLY DEFERRED, payload TEXT NOT NULL) STRICT;
CREATE INDEX shot_source_revision ON shot_sources(revision_id);
CREATE TABLE shot_positions(object_id TEXT PRIMARY KEY REFERENCES objects(id), position INTEGER NOT NULL CHECK(position > 0)) STRICT;
CREATE TRIGGER immutable_shot_source_update BEFORE UPDATE ON shot_sources BEGIN SELECT RAISE(ABORT,'immutable shot source'); END;
CREATE TRIGGER immutable_shot_source_delete BEFORE DELETE ON shot_sources BEGIN SELECT RAISE(ABORT,'immutable shot source'); END;
PRAGMA user_version=11;`;

function positive(v) { number(v,'INVALID_SHOT'); if(v===null) fail('INVALID_SHOT'); }
function range(s) {
  if(!Number.isSafeInteger(s.start)||!Number.isSafeInteger(s.end)||s.start<0||s.end<=s.start) fail('INVALID_SOURCE_RANGE');
}
function sourceShape(s) {
  keys(s,['documentId','documentVersion','revisionId','contentHash','start','end','text'],['documentId','documentVersion','revisionId','contentHash','start','end','text'],'INVALID_SHOT_SOURCE');
  id(s.documentId); id(s.revisionId); positive(s.documentVersion); range(s);
  if(typeof s.contentHash!=='string'||!/^[a-f0-9]{64}$/.test(s.contentHash)||typeof s.text!=='string'||Buffer.byteLength(s.text)>512*1024) fail('INVALID_SHOT_SOURCE');
}
export function validateShotCommand(c) {
  keys(c,['projectId','commandId','type','expectedVersion','payload'],['projectId','commandId','type','expectedVersion','payload']);
  id(c.projectId); id(c.commandId);
  if(c.type==='createShot') { if(c.expectedVersion!==null) fail('INVALID_COMMAND'); } else positive(c.expectedVersion);
  const f={createShot:['name','displayNumber','episodeId','position','source'],bindShotSource:['objectId','source'],orderShot:['objectId','position']}[c.type];
  keys(c.payload,[...f,...(c.type==='createShot'?['productionOrigin']:[])],f); const p=c.payload;
  if(p.productionOrigin!==undefined){keys(p.productionOrigin,['requestId','shotKey'],['requestId','shotKey'],'INVALID_SHOT_SOURCE');id(p.productionOrigin.requestId);if(typeof p.productionOrigin.shotKey!=='string'||!p.productionOrigin.shotKey||p.productionOrigin.shotKey.length>500)fail('INVALID_SHOT_SOURCE');}
  if('objectId' in p) id(p.objectId);
  if('name' in p) name(p.name);
  if('displayNumber' in p) number(p.displayNumber,'INVALID_SHOT');
  if('episodeId' in p && p.episodeId!==null) id(p.episodeId);
  if('position' in p) positive(p.position);
  if('source' in p) sourceShape(p.source);
  return hash(canonical(c));
}
export function validateShotQuery(q) {
  const f={shot:['objectId'],shots:['episodeId'],inspectShotImpact:['revisionId','range']}[q.type];
  keys(q,['projectId','type',...f],['projectId','type',...(q.type==='inspectShotImpact'?['revisionId']:f)],'INVALID_QUERY');
  id(q.projectId); if(q.objectId!==undefined) id(q.objectId);
  if(q.episodeId!==undefined&&q.episodeId!==null) id(q.episodeId);
  if(q.revisionId!==undefined) id(q.revisionId);
  if(q.range!==undefined) { keys(q.range,['start','end'],['start','end'],'INVALID_QUERY'); range(q.range); }
}
function object(db,projectId,objectId,kind) {
  const o=db.prepare('SELECT id AS objectId,project_id AS projectId,kind,name,display_number AS displayNumber,parent_id AS parentId,version FROM objects WHERE id=? AND project_id=?').get(objectId,projectId);
  if(!o) fail('OBJECT_NOT_FOUND'); if(o.kind!==kind) fail('OBJECT_KIND_MISMATCH'); return {...o};
}
function checkContent(s,r) {
  if(r.contentHash!==s.contentHash) fail('SHOT_SOURCE_HASH_MISMATCH');
  const text=Array.from(r.content.text);
  if(s.end>text.length) fail('INVALID_SOURCE_RANGE');
  if(text.slice(s.start,s.end).join('')!==s.text) fail('SHOT_SOURCE_TEXT_MISMATCH');
}
function resolveSource(db,c,episodeId,author) {
  const s=c.payload.source,d=object(db,c.projectId,s.documentId,'Document');
  if(c.payload.productionOrigin){
    const row=db.prepare('SELECT * FROM creation_requests WHERE id=?').get(c.payload.productionOrigin.requestId),request=row&&JSON.parse(row.intent);if(!author||row?.actor_id!==author.actorId||request?.branchId!==row.branch_id)fail('TRUSTED_PRODUCTION_ORIGIN_REQUIRED');
    if(db.prepare("SELECT 1 FROM creation_requests WHERE json_extract(intent,'$.schema')='production-cancellation/v1' AND json_extract(intent,'$.requestId')=?").get(c.payload.productionOrigin.requestId))fail('PRODUCTION_OPERATION_CANCELLED');
    validateProductionShotOrigin(c.payload.productionOrigin,s,episodeId,c.commandId,request);
  }else{
    if(d.version!==s.documentVersion) fail('VERSION_CONFLICT',{currentVersion:d.version});
    if(d.parentId!==episodeId) fail('SHOT_SOURCE_SCOPE_MISMATCH');
    if(db.prepare('SELECT purpose FROM document_purposes WHERE object_id=?').get(s.documentId)?.purpose!=='script') fail('SHOT_SCRIPT_REQUIRED');
  }
  const r=revision(db,s.revisionId,s.documentId); checkContent(s,r);
  return {schema:'shot-source/v1',projectId:c.projectId,episodeId,...s};
}
export function queryShot(db,q) {
  if(q.type==='shot') {
    const o=object(db,q.projectId,q.objectId,'Shot');
    const row=db.prepare('SELECT payload FROM shot_sources WHERE object_id=?').get(o.objectId);
    return {...o,episodeId:o.parentId,position:db.prepare('SELECT position FROM shot_positions WHERE object_id=?').get(o.objectId)?.position??null,
      sourceStatus:row?'bound':'legacy-unbound',source:row?JSON.parse(row.payload):null};
  }
  if(q.type==='shots') {
    if(q.episodeId!==null) object(db,q.projectId,q.episodeId,'Episode');
    return db.prepare("SELECT o.id FROM objects o LEFT JOIN shot_positions p ON p.object_id=o.id WHERE o.project_id=? AND o.kind='Shot' AND o.parent_id IS ? ORDER BY p.position IS NULL,p.position,o.id")
      .all(q.projectId,q.episodeId).map(o=>queryShot(db,{projectId:q.projectId,type:'shot',objectId:o.id}));
  }
  const r=revision(db,q.revisionId);
  if(q.range && q.range.end>Array.from(r.content.text).length) fail('INVALID_SOURCE_RANGE');
  return db.prepare('SELECT object_id,payload FROM shot_sources WHERE revision_id=? ORDER BY object_id').all(q.revisionId)
    .filter(row=>{const s=JSON.parse(row.payload);return !q.range||(s.start<q.range.end&&q.range.start<s.end);})
    .map(row=>({objectId:row.object_id,source:JSON.parse(row.payload)}));
}
export function executeShot(db,c,author) {
  const p=c.payload; let objectId=p.objectId,episodeId;
  if(c.type==='createShot') {
    episodeId=p.episodeId;
    if(episodeId!==null) object(db,c.projectId,episodeId,'Episode');
    objectId=newId();
  } else {
    const o=object(db,c.projectId,objectId,'Shot'); episodeId=o.parentId;
    if(o.version!==c.expectedVersion) fail('VERSION_CONFLICT',{currentVersion:o.version});
  }
  if(c.type!=='orderShot') {
    if(db.prepare('SELECT 1 FROM shot_sources WHERE object_id=?').get(objectId)) fail('SHOT_SOURCE_ALREADY_BOUND');
    const source=resolveSource(db,c,episodeId,author);
    if(c.type==='createShot') db.prepare("INSERT INTO objects VALUES (?,?,'Shot',?,?,?,1)").run(objectId,c.projectId,p.name,p.displayNumber,episodeId);
    db.prepare('INSERT INTO shot_sources VALUES (?,?,?,?)').run(objectId,source.revisionId,c.commandId,canonical(source));
  }
  if(c.type!=='createShot') db.prepare('UPDATE objects SET version=version+1 WHERE id=?').run(objectId);
  if('position' in p) db.prepare('INSERT INTO shot_positions VALUES (?,?) ON CONFLICT(object_id) DO UPDATE SET position=excluded.position').run(objectId,p.position);
  return {...queryShot(db,{projectId:c.projectId,type:'shot',objectId}),...(p.productionOrigin?{productionOrigin:p.productionOrigin}:{})};
}

// Only the exact prepared member request can continue across later organization.
// The receipt key pins the one source shot; ordinary/historical Shot writes keep
// their existing current-scope checks.
function validateProductionShotOrigin(origin,source,episodeId,commandId,request){
  const shot=request?.draft?.shots?.find(s=>s.key===origin.shotKey),scope=request?.draft?.sources?.find(s=>s.key===shot?.sourceKey);
  if(!['production-request/v1','production-request/v2','production-request/v3'].includes(request?.schema)||!shot||!scope||commandId!==creatorCommandId(origin.requestId,`production:shot:${origin.shotKey}`)||scope.episodeId!==episodeId||['documentId','documentVersion','revisionId','contentHash'].some(k=>scope[k]!==source[k])||shot.start!==source.start||shot.end!==source.end)fail('PRODUCTION_SHOT_ORIGIN_MISMATCH');
}

// Historical source scope is frozen at binding time. Later document organization
// must neither reparent the Shot nor make an otherwise valid backup unrestorable.
export function validateShotFacts(rows,projectId,readContent) {
  const objects=new Map(rows.objects.map(o=>[o.id,o]));
  // Check both directions: losing an entire source row must not turn a new
  // source-bound Shot into an apparently legitimate legacy-unbound object.
  for(const e of rows.events??[]) if(['createShot','bindShotSource','orderShot'].includes(e.type)) {
    const result=JSON.parse(e.result);
    if(objects.get(result.objectId)?.kind!=='Shot') fail('BACKUP_RELATION_MISMATCH');
    if(e.type!=='orderShot' && !(rows.shot_sources??[]).some(s=>s.object_id===result.objectId&&s.command_id===e.command_id)) fail('BACKUP_RELATION_MISMATCH');
    if(e.type!=='bindShotSource' && !(rows.shot_positions??[]).some(s=>s.object_id===result.objectId)) fail('BACKUP_RELATION_MISMATCH');
  }
  for(const p of rows.shot_positions??[]) {
    if(objects.get(p.object_id)?.kind!=='Shot') fail('BACKUP_RELATION_MISMATCH'); positive(p.position);
  }
  for(const row of rows.shot_sources??[]) {
    const s=JSON.parse(row.payload),o=objects.get(row.object_id),d=objects.get(s.documentId);
    keys(s,['schema','projectId','episodeId','documentId','documentVersion','revisionId','contentHash','start','end','text'],['schema','projectId','episodeId','documentId','documentVersion','revisionId','contentHash','start','end','text'],'BACKUP_RELATION_MISMATCH');
    const {schema,projectId:sourceProject,episodeId,...source}=s; sourceShape(source);
    const r=(rows.revisions??[]).find(r=>r.id===row.revision_id);
    const receipt=(rows.receipts??[]).find(r=>r.command_id===row.command_id);
    const event=(rows.events??[]).find(e=>e.command_id===row.command_id);
    const result=receipt?JSON.parse(receipt.result):null;
    if(schema!=='shot-source/v1'||sourceProject!==projectId||o?.kind!=='Shot'||o.project_id!==projectId||d?.kind!=='Document'||d.project_id!==projectId||o.parent_id!==episodeId||
      (episodeId!==null&&objects.get(episodeId)?.kind!=='Episode')||r?.object_id!==d.id||r.id!==s.revisionId||r.content_hash!==s.contentHash||
      result?.objectId!==o.id||canonical(result.source)!==canonical(s)||!['createShot','bindShotSource'].includes(event?.type)||event?.result!==receipt.result) fail('BACKUP_RELATION_MISMATCH');
    if(result?.productionOrigin){const request=rows.creation_requests?.find(r=>r.id===result.productionOrigin.requestId);if(!request)fail('PRODUCTION_SHOT_ORIGIN_MISMATCH');validateProductionShotOrigin(result.productionOrigin,s,episodeId,row.command_id,JSON.parse(request.intent));if((rows.events.find(e=>e.command_id===request.id)?.sequence??Infinity)>=event.sequence||(rows.creation_requests??[]).some(r=>{const intent=JSON.parse(r.intent);return intent.schema==='production-cancellation/v1'&&intent.requestId===request.id&&(rows.events.find(e=>e.command_id===r.id)?.sequence??Infinity)<event.sequence;}))fail('PRODUCTION_SHOT_ORIGIN_MISMATCH');}
    if(readContent) checkContent(s,{contentHash:r.content_hash,content:readContent(r.content_hash)});
  }
}
