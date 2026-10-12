import { parseLegacy } from './legacy-parser.mjs';
import { fail, keys, id, newId, canonical, hash, name } from './contracts.mjs';
import { readBytes, writeBytes, readContent } from './content-store.mjs';
import { executeRevision, validateRevisionCommand } from './revisions.mjs';

export const importerVersion='p0c/1';
export const importQueries=['dryRunImport','importReceipt','importMappings','sourceArtifact'];
export const importSchema=`
CREATE TABLE import_namespaces(namespace TEXT PRIMARY KEY, branch_id TEXT NOT NULL REFERENCES branches(id), format TEXT NOT NULL, source_project TEXT NOT NULL) STRICT;
CREATE TABLE source_artifacts(id TEXT PRIMARY KEY, namespace TEXT NOT NULL REFERENCES import_namespaces(namespace), source_key TEXT NOT NULL, path TEXT NOT NULL, format TEXT NOT NULL, content_hash TEXT NOT NULL, source_snapshot TEXT NOT NULL, UNIQUE(namespace,source_snapshot,source_key,content_hash,path)) STRICT;
CREATE TABLE import_receipts(id TEXT PRIMARY KEY, namespace TEXT NOT NULL REFERENCES import_namespaces(namespace), fingerprint TEXT NOT NULL, result TEXT NOT NULL, UNIQUE(namespace,fingerprint)) STRICT;
CREATE TABLE import_entities(namespace TEXT NOT NULL REFERENCES import_namespaces(namespace), entity_key TEXT NOT NULL, object_id TEXT NOT NULL REFERENCES objects(id), revision_id TEXT NOT NULL REFERENCES revisions(id), entity_hash TEXT NOT NULL, source_key TEXT NOT NULL, source_version INTEGER, PRIMARY KEY(namespace,entity_key)) STRICT;
CREATE TABLE import_mappings(receipt_id TEXT NOT NULL REFERENCES import_receipts(id), entity_key TEXT NOT NULL, object_id TEXT NOT NULL REFERENCES objects(id), revision_id TEXT NOT NULL REFERENCES revisions(id), artifact_id TEXT NOT NULL REFERENCES source_artifacts(id), semantic_type TEXT NOT NULL, locator TEXT NOT NULL, PRIMARY KEY(receipt_id,entity_key)) STRICT;
CREATE INDEX import_mapping_object ON import_mappings(object_id);
${['source_artifacts','import_receipts','import_mappings'].flatMap(table=>['UPDATE','DELETE'].map(action=>`CREATE TRIGGER immutable_${table}_${action.toLowerCase()} BEFORE ${action} ON ${table} BEGIN SELECT RAISE(ABORT,'immutable import record'); END;`)).join('\n')}
PRAGMA user_version=3;`;
const available=db=>!!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='import_receipts'").get();
function sourceEnvelope(source) {
  keys(source,['namespace','sourceProject','sourceSnapshot','format','files'],['namespace','sourceProject','sourceSnapshot','format','files'],'INVALID_IMPORT_SOURCE');
  name(source.sourceProject,'INVALID_IMPORT_SOURCE'); name(source.sourceSnapshot,'INVALID_IMPORT_SOURCE');
  id(source.namespace,'INVALID_IMPORT_SOURCE');
  // Parser owns format-specific validation and returns source-local diagnostics.
  if(!Array.isArray(source.files)||!source.files.length||source.files.length>100) fail('INVALID_IMPORT_SOURCE');
  if(Buffer.byteLength(JSON.stringify(source))>768*1024) fail('IMPORT_TOO_LARGE');
}
export function validateImportCommand(c) {
  keys(c,['projectId','commandId','type','expectedVersion','payload'],['projectId','commandId','type','expectedVersion','payload']);
  id(c.projectId); id(c.commandId);
  if(c.type!=='importLegacy'||c.expectedVersion!==null) fail('INVALID_COMMAND');
  keys(c.payload,['branchId','source','expectedPlanHash'],['branchId','source','expectedPlanHash']);
  id(c.payload.branchId); sourceEnvelope(c.payload.source);
  if(typeof c.payload.expectedPlanHash!=='string'||! /^[a-f0-9]{64}$/.test(c.payload.expectedPlanHash)) fail('INVALID_COMMAND');
  return hash(canonical(c));
}
export function validateImportQuery(q) {
  const fields={dryRunImport:['branchId','source'],importReceipt:['receiptId'],sourceArtifact:['artifactId'],importMappings:['namespace','objectId','sourceKey']};
  keys(q,['projectId','type',...fields[q.type]],['projectId','type',...(q.type==='importMappings'?['namespace']:fields[q.type])],'INVALID_QUERY');
  id(q.projectId,'INVALID_QUERY');
  for(const key of ['branchId','receiptId','artifactId','namespace','objectId']) if(Object.hasOwn(q,key)) id(q[key],'INVALID_QUERY');
  if(q.type==='dryRunImport') sourceEnvelope(q.source);
  if(Object.hasOwn(q,'sourceKey')&&(typeof q.sourceKey!=='string'||!q.sourceKey.trim())) fail('INVALID_QUERY');
}
function fingerprint(branchId,source) { return hash(canonical({importerVersion,branchId,source})); }
function cached(db,branchId,source) {
  if(!available(db)) return null;
  const row=db.prepare('SELECT result FROM import_receipts WHERE namespace=? AND fingerprint=?').get(source.namespace,fingerprint(branchId,source));
  return row?JSON.parse(row.result):null;
}
function verifyReceipt(db,receipt) {
  for(const a of receipt.artifacts) readBytes(db,a.contentHash);
  for(const m of receipt.mappings) {
    const r=db.prepare('SELECT content_hash FROM revisions WHERE id=? AND object_id=?').get(m.revisionId,m.objectId);
    if(!r) fail('CORRUPT_IMPORT');
    readContent(db,r.content_hash);
  }
}
const entityHash=e=>hash(canonical({kind:e.kind,name:e.name,parentKey:e.parentKey,displayNumber:e.displayNumber,content:e.content,refs:e.refs,semanticType:e.semanticType}));
function ordered(entities) {
  const result=[],pending=new Map(entities.map(e=>[e.key,e])),done=new Set();
  while(pending.size) {
    const ready=[...pending.values()].filter(e=>[e.parentKey,...e.refs.map(r=>r.key)].filter(Boolean).every(key=>done.has(key)));
    if(!ready.length) fail('INVALID_IMPORT_GRAPH');
    for(const e of ready) {result.push(e);done.add(e.key);pending.delete(e.key);}
  }
  return result;
}
export function planImport(db,{projectId,branchId,source}) {
  if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='branches'").get()) fail('BRANCH_NOT_FOUND');
  const branch=db.prepare('SELECT version FROM branches WHERE id=?').get(branchId);
  if(!branch) fail('BRANCH_NOT_FOUND');
  const parsed=parseLegacy(source),diagnostics=[...parsed.diagnostics];
  const prior=cached(db,branchId,source);
  if(prior) verifyReceipt(db,prior);
  const ns=available(db)?db.prepare('SELECT * FROM import_namespaces WHERE namespace=?').get(source.namespace):null;
  const rows=available(db)?db.prepare('SELECT * FROM import_entities WHERE namespace=?').all(source.namespace):[];
  const byKey=new Map(rows.map(r=>[r.entity_key,r]));
  const objects=db.prepare('SELECT * FROM objects ORDER BY id').all();
  const states=db.prepare('SELECT object_id,head FROM branch_objects WHERE branch_id=? ORDER BY object_id').all(branchId);
  const heads=new Map(states.map(s=>[s.object_id,s.head]));
  const items=parsed.entities.map(e=>{
    const old=byKey.get(e.key),oldReceipt=prior?.mappings.find(m=>m.key===e.key);
    let action='create',reason='NEW_OBJECT',objectId=old?.object_id??null,revisionId=old?.revision_id??null;
    const digest=entityHash(e);
    if(oldReceipt) { action='reuse';reason='EXACT_RECEIPT';objectId=oldReceipt.objectId;revisionId=oldReceipt.revisionId; }
    else if(ns&&(ns.branch_id!==branchId||ns.format!==source.format||ns.source_project!==source.sourceProject)) {action='conflict';reason='NAMESPACE_BINDING_CONFLICT';}
    else if(old) {
      const target=objects.find(o=>o.id===old.object_id);
      const desiredParent=e.parentKey?byKey.get(e.parentKey)?.object_id:null;
      if(!target||target.kind!==e.kind||(target.parent_id??null)!==desiredParent) {
        action='conflict';reason='OBJECT_RELATION_CONFLICT';
      } else if(source.format==='writer-text'&&e.sourceVersion!==undefined&&
        (e.sourceVersion<old.source_version || (e.sourceVersion===old.source_version&&(e.locator.sourceKey!==old.source_key||digest!==old.entity_hash)))) {
        action='conflict';reason='SOURCE_VERSION_CONFLICT';
      } else if(digest===old.entity_hash && (!e.sourceVersion||e.sourceVersion===old.source_version)) {action='reuse';reason='SAME_ENTITY';}
      else if(source.format!=='writer-text') {action='conflict';reason='MAPPING_REVIEW_REQUIRED';}
      else if(heads.get(objectId)!==revisionId) {action='conflict';reason='IMPORTED_HEAD_CHANGED';}
      else {reason='NEW_REVISION';}
    } else {
      const parentId=e.parentKey?byKey.get(e.parentKey)?.object_id:null;
      const clash=(!e.parentKey||parentId)&&objects.find(o=>o.kind===e.kind&&(o.name===e.name||(e.kind==='Episode'&&o.display_number===e.displayNumber))&&(o.parent_id??null)===(parentId??null));
      if(clash) {action='conflict';reason='UNMAPPED_TARGET_COLLISION';objectId=clash.id;}
    }
    return {key:e.key,semanticType:e.semanticType,kind:e.kind,name:e.name,parentKey:e.parentKey,displayNumber:e.displayNumber,action,reason,objectId,revisionId,content:e.content,refs:e.refs,locator:e.locator,sourceVersion:e.sourceVersion??null,entityHash:digest};
  });
  // Preview must also catch limits imposed by the existing revision command boundary.
  for(const e of parsed.entities) {
    if(Buffer.byteLength(e.content.text)>512*1024||e.refs.length>200||new Set(e.refs.map(r=>r.key)).size!==e.refs.length) {
      diagnostics.push({severity:'error',code:'IMPORT_REVISION_LIMIT',...e.locator,message:'候选超出正文/准确输入数量限制，或重复引用同一对象。'});
    }
  }
  if(!prior && source.format!=='writer-text' && rows.length) {
    const added=items.some(i=>!byKey.has(i.key)),removed=rows.some(r=>!items.some(i=>i.key===r.entity_key));
    if(added||removed) {
      diagnostics.push({severity:'error',code:'MAPPING_REVIEW_REQUIRED',path:source.files[0]?.path,sourceKey:source.files[0]?.sourceKey,message:'已导入结构的实体集合改变；需要显式映射决定，不能按位置猜测。'});
      for(const i of items) {i.action='conflict';i.reason='MAPPING_REVIEW_REQUIRED';}
    }
  }
  const errors=diagnostics.filter(d=>d.severity==='error');
  if(errors.length) for(const i of items) if(i.action!=='conflict') {i.action='reject';i.reason='INVALID_SOURCE';}
  if(errors.length&&!items.length) for(const file of source.files) items.push({key:null,action:'reject',reason:'INVALID_SOURCE',locator:{sourceKey:file.sourceKey,path:file.path}});
  const canImport=items.length>0&&!errors.length&&!items.some(i=>['reject','conflict'].includes(i.action));
  const plan={projectId,branchId,namespace:source.namespace,sourceProject:source.sourceProject,sourceSnapshot:source.sourceSnapshot,importerVersion,canImport,items,diagnostics,
    artifacts:parsed.files.map(f=>({sourceKey:f.sourceKey,path:f.path,contentHash:f.hash})),receiptId:prior?.receiptId??null};
  // Capture the complete target metadata and branch state that can affect the preview.
  plan.planHash=hash(canonical({plan,request:fingerprint(branchId,source),objects,states,branch,rows}));
  return plan;
}
export function executeImport(db,c) {
  const {branchId,source,expectedPlanHash}=c.payload;
  const plan=planImport(db,{projectId:c.projectId,branchId,source});
  const prior=cached(db,branchId,source);
  if(prior) {
    if(expectedPlanHash!==prior.planHash&&expectedPlanHash!==plan.planHash) fail('IMPORT_PLAN_STALE',{plan});
    return prior;
  }
  if(expectedPlanHash!==plan.planHash) fail('IMPORT_PLAN_STALE',{plan});
  if(!plan.canImport) fail('IMPORT_BLOCKED',{plan});
  const parsed=parseLegacy(source),namespace=source.namespace;
  db.prepare('INSERT OR IGNORE INTO import_namespaces VALUES (?,?,?,?)').run(namespace,branchId,source.format,source.sourceProject);
  const artifacts=parsed.files.map(f=>{
    let row=db.prepare('SELECT id FROM source_artifacts WHERE namespace=? AND source_key=? AND content_hash=? AND path=? AND source_snapshot=?').get(namespace,f.sourceKey,f.hash,f.path,source.sourceSnapshot);
    const contentHash=writeBytes(db,Buffer.from(f.content,'utf8'));
    if(!row) {row={id:newId()};db.prepare('INSERT INTO source_artifacts VALUES (?,?,?,?,?,?,?)').run(row.id,namespace,f.sourceKey,f.path,source.format,contentHash,source.sourceSnapshot);}
    return {artifactId:row.id,sourceKey:f.sourceKey,path:f.path,contentHash,sourceProject:source.sourceProject,sourceSnapshot:source.sourceSnapshot};
  });
  const items=new Map(plan.items.map(i=>[i.key,i])),mapped=new Map(),mappings=[];
  for(const e of ordered(parsed.entities)) {
    const item=items.get(e.key);
    let {objectId,revisionId}=item;
    if(item.action==='create') {
      if(!objectId) {
        objectId=newId();
        db.prepare('INSERT INTO objects VALUES (?,?,?,?,?,?,1)').run(objectId,c.projectId,e.kind,e.name,e.displayNumber,e.parentKey?mapped.get(e.parentKey).objectId:null);
      }
      const revisionCommand={projectId:c.projectId,commandId:c.commandId,type:'createRevision',expectedVersion:null,payload:{branchId,objectId,
        parentRevisionIds:revisionId?[revisionId]:[],expectedHead:revisionId,
        content:e.content,inputs:e.refs.map(r=>({objectId:mapped.get(r.key).objectId,revisionId:mapped.get(r.key).revisionId,role:r.role}))}};
      validateRevisionCommand(revisionCommand);
      revisionId=executeRevision(db,revisionCommand,null).revisionId;
      db.prepare(`INSERT INTO import_entities VALUES (?,?,?,?,?,?,?) ON CONFLICT(namespace,entity_key) DO UPDATE SET
        revision_id=excluded.revision_id,entity_hash=excluded.entity_hash,source_key=excluded.source_key,source_version=excluded.source_version`).run(namespace,e.key,objectId,revisionId,item.entityHash,e.locator.sourceKey,e.sourceVersion??null);
    } else {
      const r=db.prepare('SELECT content_hash FROM revisions WHERE id=?').get(revisionId);
      readContent(db,r.content_hash);
    }
    const mapping={key:e.key,semanticType:e.semanticType,objectId,revisionId,artifactId:artifacts.find(a=>a.sourceKey===e.locator.sourceKey).artifactId,locator:e.locator};
    mappings.push(mapping);mapped.set(e.key,mapping);
  }
  const receiptId=newId(),result={receiptId,namespace,sourceProject:source.sourceProject,sourceSnapshot:source.sourceSnapshot,sourceKind:source.format,branchId,importerVersion,planHash:plan.planHash,artifacts,mappings,diagnostics:plan.diagnostics};
  db.prepare('INSERT INTO import_receipts VALUES (?,?,?,?)').run(receiptId,namespace,fingerprint(branchId,source),JSON.stringify(result));
  for(const m of mappings) db.prepare('INSERT INTO import_mappings VALUES (?,?,?,?,?,?,?)').run(receiptId,m.key,m.objectId,m.revisionId,m.artifactId,m.semanticType,JSON.stringify(m.locator));
  return result;
}
export function queryImport(db,q) {
  if(q.type==='dryRunImport') return planImport(db,q);
  if(!available(db)) fail('IMPORT_NOT_FOUND');
  if(q.type==='importReceipt') {
    const row=db.prepare('SELECT result FROM import_receipts WHERE id=?').get(q.receiptId);
    if(!row) fail('IMPORT_NOT_FOUND');
    const result=JSON.parse(row.result);verifyReceipt(db,result);return result;
  }
  if(q.type==='sourceArtifact') {
    const row=db.prepare('SELECT a.id AS artifactId,a.namespace,a.source_key AS sourceKey,a.path,a.format,a.content_hash AS contentHash,a.source_snapshot AS sourceSnapshot,n.source_project AS sourceProject FROM source_artifacts a JOIN import_namespaces n ON n.namespace=a.namespace WHERE a.id=?').get(q.artifactId);
    if(!row) fail('IMPORT_NOT_FOUND');
    return {...row,content:readBytes(db,row.contentHash).toString('utf8')};
  }
  return db.prepare(`SELECT m.receipt_id AS receiptId,m.entity_key AS key,m.object_id AS objectId,m.revision_id AS revisionId,m.artifact_id AS artifactId,m.semantic_type AS semanticType,a.source_snapshot AS sourceSnapshot,m.locator
    FROM import_mappings m JOIN source_artifacts a ON a.id=m.artifact_id WHERE a.namespace=? AND (? IS NULL OR m.object_id=?) AND (? IS NULL OR a.source_key=?) ORDER BY m.receipt_id,m.entity_key`)
    .all(q.namespace,q.objectId??null,q.objectId??null,q.sourceKey??null,q.sourceKey??null).map(r=>({...r,locator:JSON.parse(r.locator)}));
}
