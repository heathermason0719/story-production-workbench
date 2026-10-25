import { canonical, fail, hash, id, keys } from './contracts.mjs';

export const revisionNameCommands=['renameRevision'];
export const revisionNameSchema=`
CREATE TABLE revision_names(
  revision_id TEXT PRIMARY KEY REFERENCES revisions(id),
  project_id TEXT NOT NULL REFERENCES projects(id),
  object_id TEXT NOT NULL REFERENCES objects(id),
  version_number INTEGER NOT NULL CHECK(version_number>0),
  version_name TEXT NOT NULL CHECK(instr(version_name,char(0))=0),
  name_version INTEGER NOT NULL CHECK(name_version>=0),
  UNIQUE(object_id,version_number),
  FOREIGN KEY(project_id,object_id) REFERENCES objects(project_id,id)
) STRICT;
CREATE TRIGGER immutable_revision_name_identity BEFORE UPDATE OF revision_id,project_id,object_id,version_number ON revision_names
BEGIN SELECT RAISE(ABORT,'immutable revision name identity'); END;
CREATE TRIGGER immutable_revision_name_delete BEFORE DELETE ON revision_names
BEGIN SELECT RAISE(ABORT,'immutable revision name identity'); END;
PRAGMA user_version=20;`;

export function validateVersionName(value,error='INVALID_REVISION_NAME') {
  if(typeof value!=='string'||/\p{Cc}/u.test(value))fail(error);
  const trimmed=value.trim(),length=[...trimmed].length;
  if(length<1||length>120||!trimmed.isWellFormed())fail(error);
  return trimmed;
}
export function validateRevisionNameCommand(c) {
  keys(c,['projectId','commandId','type','expectedVersion','payload'],['projectId','commandId','type','expectedVersion','payload']);
  id(c.projectId);id(c.commandId);if(c.expectedVersion!==null)fail('INVALID_COMMAND');
  keys(c.payload,['objectId','revisionId','expectedNameVersion','versionName'],['objectId','revisionId','expectedNameVersion','versionName']);
  id(c.payload.objectId);id(c.payload.revisionId);
  if(!Number.isSafeInteger(c.payload.expectedNameVersion)||c.payload.expectedNameVersion<0)fail('INVALID_COMMAND');
  validateVersionName(c.payload.versionName);
  // Preserve the exact caller request in the existing command receipt identity.
  return hash(canonical(c));
}
function checkedName(db,projectId,objectId,revisionId) {
  const revision=db.prepare('SELECT object_id FROM revisions WHERE id=?').get(revisionId);
  if(!revision)fail('REVISION_NOT_FOUND');
  if(revision.object_id!==objectId)fail('REVISION_OBJECT_MISMATCH');
  const row=db.prepare('SELECT project_id,object_id,revision_id AS revisionId,version_name AS versionName,name_version AS nameVersion,version_number AS versionNumber FROM revision_names WHERE revision_id=?').get(revisionId);
  if(!row)fail('REVISION_NAME_MISSING');
  if(row.project_id!==projectId||row.object_id!==objectId)fail('REVISION_NAME_MISMATCH');
  const {project_id,object_id,...metadata}=row;return metadata;
}
export function revisionName(db,projectId,objectId,revisionId) {
  return checkedName(db,projectId,objectId,revisionId);
}
// Called inside the transaction that inserts the immutable Revision.
export function registerRevisionName(db,projectId,objectId,revisionId) {
  const versionNumber=db.prepare('SELECT COALESCE(MAX(version_number),0)+1 AS number FROM revision_names WHERE object_id=?').get(objectId).number;
  if(!Number.isSafeInteger(versionNumber)||versionNumber<1)fail('REVISION_NAME_NUMBER_EXHAUSTED');
  db.prepare('INSERT INTO revision_names VALUES (?,?,?,?,?,0)').run(revisionId,projectId,objectId,versionNumber,`版本 ${versionNumber}`);
  return checkedName(db,projectId,objectId,revisionId);
}
export function renameRevisionName(db,projectId,p,author) {
  if(!author||author.kind!=='human')fail('TRUSTED_HUMAN_EDIT_REQUIRED');
  if(db.prepare('SELECT kind FROM objects WHERE id=?').get(p.objectId)?.kind!=='Document')fail('OBJECT_KIND_MISMATCH');
  const current=checkedName(db,projectId,p.objectId,p.revisionId);
  if(current.nameVersion!==p.expectedNameVersion)fail('REVISION_NAME_CONFLICT',{current});
  if(!Number.isSafeInteger(current.nameVersion+1))fail('REVISION_NAME_NUMBER_EXHAUSTED');
  const versionName=validateVersionName(p.versionName);
  db.prepare('UPDATE revision_names SET version_name=?,name_version=name_version+1 WHERE revision_id=?').run(versionName,p.revisionId);
  return checkedName(db,projectId,p.objectId,p.revisionId);
}

// Migration runs under the same immediate lock as the additive v20 DDL.
// Parent order takes precedence; creation events and stable UUIDs break ties.
// Numbers are labels and never claim a wall-clock creation time.
export function migrateRevisionNames(db,projectId) {
  const rows=db.prepare('SELECT id,object_id,parents FROM revisions ORDER BY id').all(),revisions=new Map(rows.map(r=>[r.id,{...r,parents:JSON.parse(r.parents),children:[],remaining:0,order:Infinity}]));
  const objects=new Map(db.prepare('SELECT id,project_id FROM objects').all().map(r=>[r.id,r.project_id]));
  function mark(value,sequence) {
    if(!value||typeof value!=='object')return;
    if(revisions.has(value.revisionId))revisions.get(value.revisionId).order=Math.min(revisions.get(value.revisionId).order,sequence);
    for(const child of Object.values(value))if(child&&typeof child==='object')mark(child,sequence);
  }
  for(const event of db.prepare('SELECT sequence,result FROM events ORDER BY sequence').all())mark(JSON.parse(event.result),event.sequence);
  for(const r of revisions.values()) {
    if(objects.get(r.object_id)!==projectId||!Array.isArray(r.parents)||new Set(r.parents).size!==r.parents.length)fail('REVISION_NAME_MIGRATION_INVALID');
    for(const parentId of r.parents) {
      const parent=revisions.get(parentId);if(!parent||parent.object_id!==r.object_id)fail('REVISION_NAME_MIGRATION_INVALID');
      parent.children.push(r);r.remaining++;
    }
  }
  const compare=(a,b)=>a.order-b.order||(a.id<b.id?-1:a.id>b.id?1:0),ready=[...revisions.values()].filter(r=>r.remaining===0).sort(compare);
  let registered=0;
  while(ready.length) {
    const r=ready.shift();registerRevisionName(db,projectId,r.object_id,r.id);registered++;
    for(const child of r.children)if(--child.remaining===0)ready.push(child);
    ready.sort(compare);
  }
  if(registered!==revisions.size)fail('REVISION_NAME_MIGRATION_INVALID');
}

export function validateRevisionNameFacts(rows,projectId) {
  if(!Object.hasOwn(rows,'revision_names'))return; // Versions 1..19 retain their original backup schema.
  const error='BACKUP_REVISION_NAME_MISMATCH',revisions=new Map((rows.revisions??[]).map(r=>[r.id,r])),objects=new Map(rows.objects.map(r=>[r.id,r])),seen=new Set(),numbers=new Set();
  if(rows.revision_names.length!==revisions.size)fail(error);
  for(const row of rows.revision_names) {
    const revision=revisions.get(row.revision_id),object=objects.get(row.object_id),key=`${row.object_id}:${row.version_number}`;
    if(!revision||revision.object_id!==row.object_id||object?.project_id!==projectId||row.project_id!==projectId||seen.has(row.revision_id)||numbers.has(key))fail(error);
    if(!Number.isSafeInteger(row.version_number)||row.version_number<1||!Number.isSafeInteger(row.name_version)||row.name_version<0)fail(error);
    if(validateVersionName(row.version_name,error)!==row.version_name||row.name_version===0&&row.version_name!==`版本 ${row.version_number}`)fail(error);
    seen.add(row.revision_id);numbers.add(key);
  }
}

export function validateRevisionNameDatabase(db) {
  // node:sqlite text reads stop at NUL, and a read-only integrity_check does
  // not check CHECK constraints. Validate the stored bytes before export/restore.
  const error='BACKUP_REVISION_NAME_MISMATCH',decoder=new TextDecoder('utf-8',{fatal:true});
  for(const row of db.prepare('SELECT CAST(version_name AS BLOB) AS bytes FROM revision_names').all()) {
    let value;try{value=decoder.decode(row.bytes);}catch{fail(error);}
    if(validateVersionName(value,error)!==value)fail(error);
  }
}
