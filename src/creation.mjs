import { fail, keys, id, name, number, newId, hash, canonical } from './contracts.mjs';

export const documentPurposes = ['reference','intent','setting','outline','script'];
export const creationCommands = ['createDocument','organizeDocument','createEpisode','orderEpisode'];
export const creationQueries = ['document','documents','episode','episodes'];
// Add facts without assigning new meanings to existing objects, numbers or authors.
export const creationSchema = `
CREATE TABLE document_purposes(object_id TEXT PRIMARY KEY REFERENCES objects(id), purpose TEXT NOT NULL CHECK(purpose IN ('reference','intent','setting','outline','script'))) STRICT;
CREATE TABLE episode_positions(object_id TEXT PRIMARY KEY REFERENCES objects(id), position INTEGER NOT NULL UNIQUE CHECK(position > 0)) STRICT;
PRAGMA user_version=4;`;

export function validateCreationCommand(c) {
  keys(c,['projectId','commandId','type','expectedVersion','payload'],['projectId','commandId','type','expectedVersion','payload']);
  id(c.projectId); id(c.commandId);
  if(c.type.startsWith('create')) {if(c.expectedVersion!==null) fail('INVALID_COMMAND');}
  else {number(c.expectedVersion,'INVALID_COMMAND');if(c.expectedVersion===null) fail('INVALID_COMMAND');}
  const fields={createDocument:['name','purpose','episodeId'],organizeDocument:['objectId','purpose','episodeId'],createEpisode:['name','position'],orderEpisode:['objectId','position']}[c.type];
  keys(c.payload,fields,fields);
  const p=c.payload;
  if('name' in p) name(p.name);
  if('objectId' in p) id(p.objectId);
  if('purpose' in p && !documentPurposes.includes(p.purpose)) fail('INVALID_DOCUMENT_PURPOSE');
  if('episodeId' in p && p.episodeId!==null) id(p.episodeId);
  if('position' in p) {number(p.position,'INVALID_COMMAND');if(p.position===null) fail('INVALID_COMMAND');}
  return hash(canonical(c));
}
export function validateCreationQuery(q) {
  const fields={document:['objectId'],documents:['purpose','episodeId'],episode:['objectId'],episodes:[]}[q.type];
  keys(q,['projectId','type',...fields],['projectId','type',...(['document','episode'].includes(q.type)?['objectId']:[])],'INVALID_QUERY');
  id(q.projectId,'INVALID_QUERY');
  if('objectId' in q) id(q.objectId,'INVALID_QUERY');
  if('episodeId' in q && q.episodeId!==null) id(q.episodeId,'INVALID_QUERY');
  if('purpose' in q && ![...documentPurposes,'unspecified'].includes(q.purpose)) fail('INVALID_QUERY');
}
function object(db,objectId,kind) {
  const row=db.prepare('SELECT id AS objectId,project_id AS projectId,kind,name,display_number AS displayNumber,parent_id AS parentId,version FROM objects WHERE id=?').get(objectId);
  if(!row) fail('OBJECT_NOT_FOUND');
  if(row.kind!==kind) fail('OBJECT_KIND_MISMATCH');
  return {...row};
}
function document(db,objectId) {
  const row=object(db,objectId,'Document');
  const purpose=db.prepare('SELECT purpose FROM document_purposes WHERE object_id=?').get(objectId)?.purpose ?? 'unspecified';
  return {...row,purpose,episodeId:row.parentId};
}
function episode(db,objectId) {
  return {...object(db,objectId,'Episode'),position:db.prepare('SELECT position FROM episode_positions WHERE object_id=?').get(objectId)?.position ?? null};
}
export function executeCreation(db,c) {
  const p=c.payload, isDocument=c.type.endsWith('Document'), kind=isDocument?'Document':'Episode';
  if(isDocument && p.episodeId!==null) object(db,p.episodeId,'Episode');
  const objectId=p.objectId ?? newId();
  if(p.objectId) {
    const current=object(db,objectId,kind);
    if(isDocument&&db.prepare("SELECT 1 FROM sqlite_master WHERE name='local_image_targets'").get()&&db.prepare('SELECT 1 FROM local_image_targets WHERE object_id=?').get(objectId))fail('MEDIA_SCOPE_IMMUTABLE');
    if(isDocument&&db.prepare("SELECT 1 FROM sqlite_master WHERE name='video_targets'").get()&&db.prepare('SELECT 1 FROM video_targets WHERE object_id=?').get(objectId))fail('MEDIA_SCOPE_IMMUTABLE');
    for(const table of ['audio_targets','local_audio_targets'])if(isDocument&&db.prepare('SELECT 1 FROM sqlite_master WHERE name=?').get(table)&&db.prepare(`SELECT 1 FROM ${table} WHERE object_id=?`).get(objectId))fail('MEDIA_SCOPE_IMMUTABLE');
    if(isDocument&&db.prepare("SELECT 1 FROM sqlite_master WHERE name='image_targets'").get()&&db.prepare('SELECT 1 FROM image_targets WHERE object_id=?').get(objectId))fail('MEDIA_SCOPE_IMMUTABLE');
    if(isDocument&&db.prepare("SELECT 1 FROM sqlite_master WHERE name='av_documents'").get()){const av=db.prepare('SELECT episode_id FROM av_documents WHERE object_id=?').get(objectId);if(av&&av.episode_id!==p.episodeId)fail('AV_SCOPE_IMMUTABLE');}
    if(isDocument&&db.prepare("SELECT 1 FROM sqlite_master WHERE name='edit_documents'").get()){const edit=db.prepare('SELECT episode_id FROM edit_documents WHERE object_id=?').get(objectId);if(edit&&edit.episode_id!==p.episodeId)fail('EDIT_SCOPE_IMMUTABLE');}
    if(current.version!==c.expectedVersion) fail('VERSION_CONFLICT',{currentVersion:current.version});
  }
  if(!isDocument && db.prepare('SELECT object_id FROM episode_positions WHERE position=? AND object_id<>?').get(p.position,objectId)) fail('EPISODE_POSITION_CONFLICT');
  if(!p.objectId) db.prepare('INSERT INTO objects VALUES (?,?,?,?,NULL,?,1)').run(objectId,c.projectId,kind,p.name,isDocument?p.episodeId:null);
  else if(isDocument) db.prepare('UPDATE objects SET parent_id=?,version=version+1 WHERE id=?').run(p.episodeId,objectId);
  else db.prepare('UPDATE objects SET version=version+1 WHERE id=?').run(objectId);
  if(isDocument) {
    db.prepare('INSERT INTO document_purposes VALUES (?,?) ON CONFLICT(object_id) DO UPDATE SET purpose=excluded.purpose').run(objectId,p.purpose);
    return document(db,objectId);
  }
  db.prepare('INSERT INTO episode_positions VALUES (?,?) ON CONFLICT(object_id) DO UPDATE SET position=excluded.position').run(objectId,p.position);
  return episode(db,objectId);
}
export function queryCreation(db,q) {
  if(q.type==='document') return document(db,q.objectId);
  if(q.type==='episode') return episode(db,q.objectId);
  if(q.type==='episodes') return db.prepare('SELECT o.id FROM objects o LEFT JOIN episode_positions e ON e.object_id=o.id WHERE o.kind=\'Episode\' ORDER BY e.position IS NULL,e.position,o.id').all().map(r=>episode(db,r.id));
  if(q.episodeId) object(db,q.episodeId,'Episode');
  return db.prepare("SELECT id FROM objects WHERE kind='Document' ORDER BY id").all().map(r=>document(db,r.id))
    .filter(d=>(!q.purpose||d.purpose===q.purpose)&&(!Object.hasOwn(q,'episodeId')||d.episodeId===q.episodeId));
}
