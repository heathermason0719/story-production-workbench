import {visualPrepSchema,validateVisualPrepFacts} from './visual-prep.mjs';
import {storyRouteSchema,validateStoryRouteFacts} from './story-routes.mjs';
import {validateCreationAuthorizationFacts} from './creation-authorization.mjs';
import {validateMediaInputFacts} from './media-input.mjs';
import {validateProductionFacts} from './production.mjs';
import {validateDocumentTrashFacts} from './document-trash.mjs';
import {creationPlanSchema,validateCreationPlanFacts} from './creation-plan.mjs';
import {writingSourceSchema,validateWritingSourceFacts} from './writing-sources.mjs';
import { discussionSchema,validateDiscussionFacts } from './discussion.mjs';
import { revisionNameSchema,validateRevisionNameFacts,validateRevisionNameDatabase } from './revision-names.mjs';
import { reuseSchema,validateReuseFacts } from './media-reuse.mjs';
import { editSchema,validateEditFacts } from './edit-plan.mjs';
import { audioSchema,validateAudioFacts } from './audio.mjs';
import { localAudioSchema,validateLocalAudioFacts } from './local-audio.mjs';
import { videoSchema,validateVideoFacts } from './video.mjs';
import { localImageSchema,validateLocalImageFacts } from './local-images.mjs';
import { mediaSchema,validateMediaFacts } from './media.mjs';
import { avSchema,validateAVFacts } from './audiovisual.mjs';
import { shotSchema, validateShotFacts } from './shots.mjs';
import { controlSchema, validateControlFacts } from './control.mjs';
import { validateControlledFacts, validateControlledContents } from './execution-control.mjs';
import { executionSchema, validateExecutionFacts, validateExecutionContents } from './execution.mjs';
import { candidateSchema, validateCandidateFacts } from './candidates.mjs';
import { contextSchema, validateContextFacts, validateContextContents } from './context.mjs';
import { collaborationSchema } from './collaboration.mjs';
import { draftSchema } from './drafts.mjs';
import { mkdirSync, lstatSync, readdirSync, readFileSync, writeFileSync, rmSync, realpathSync, openSync, closeSync, fsyncSync, chmodSync } from 'node:fs';
import { resolve, join, dirname, basename, relative, isAbsolute } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { schema } from './core.mjs';
import { revisionSchema } from './revisions.mjs';
import { importSchema } from './imports.mjs';
import { creationSchema, documentPurposes } from './creation.mjs';
import { fail, hash, canonical, id, keys } from './contracts.mjs';

const FORMAT='workbench-backup/1';
const digestPattern=/^[a-f0-9]{64}$/;
const pendingPattern=/^\.pending-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const disabled='backup-disabled:';
const credentialPolicy=version=>version>=9?'disabled-session-approval-and-execution-key-hashes/v2':'disabled-session-and-approval-token-hashes/v1';
const sqlFor=v=>schema+(v>=2?revisionSchema:'')+(v>=3?importSchema:'')+(v>=4?creationSchema:'')+(v>=5?draftSchema:'')+(v>=6?collaborationSchema:'')+(v>=7?contextSchema:'')+(v>=8?candidateSchema:'')+(v>=9?executionSchema:'')+(v>=10?controlSchema:'')+(v>=11?shotSchema:'')+(v>=12?avSchema:'')+(v>=13?mediaSchema:'')+(v>=14?localImageSchema:'')+(v>=15?videoSchema:'')+(v>=16?audioSchema+localAudioSchema:'')+(v>=17?editSchema:'')+(v>=18?reuseSchema:'')+(v>=19?discussionSchema:'')+(v>=20?revisionNameSchema:'')+(v>=21?writingSourceSchema:'')+(v>=22?creationPlanSchema:'')+(v>=23?storyRouteSchema:'')+(v>=24?visualPrepSchema:'');
const quote=s=>'"'+s.replaceAll('"','""')+'"';
const stableRows=rows=>rows.map(r=>({...r})).sort((a,b)=>canonical(a).localeCompare(canonical(b),'en'));
function exists(path) { try { lstatSync(path); return true; } catch(e) { if(e.code==='ENOENT') return false; throw e; } }
function safe(path,directory=false,optional=false) {
  let s;
  try {s=lstatSync(path);}
  catch(e) {if(optional&&e.code==='ENOENT') return;throw e;}
  if(s.isSymbolicLink() || (directory?!s.isDirectory():!s.isFile())) fail('UNSAFE_BACKUP_PATH');
}
function rootPath(path) {
  if(typeof path!=='string'||!path.trim()) fail('INVALID_BACKUP_PATH');
  const p=resolve(path); safe(p,true);
  // Canonicalize OS aliases such as macOS /var; the supplied root itself is not a link.
  return realpathSync(p);
}
function within(path,root) { const r=relative(root,path); return !r||(!r.startsWith('..'+ '/')&&r!=='..'&&!isAbsolute(r)); }
function newDirectory(path,forbidden) {
  if(typeof path!=='string'||!path.trim()) fail('INVALID_BACKUP_PATH');
  const parent=rootPath(dirname(resolve(path))), p=join(parent,basename(resolve(path)));
  if(forbidden.some(f=>within(p,f))) fail('UNSAFE_BACKUP_DESTINATION');
  if(exists(p)) fail('DESTINATION_EXISTS');
  mkdirSync(join(parent,relative(parent,p)),{mode:0o700}); return p;
}
function syncPath(path) { const fd=openSync(path,'r'); try {fsyncSync(fd);} finally {closeSync(fd);} }
function write(path,bytes) { writeFileSync(path,bytes,{flag:'wx',mode:0o600}); syncPath(path); }
function schemaInfo(db) {
  return {version:db.prepare('PRAGMA user_version').get().user_version,
    objects:db.prepare("SELECT type,name,tbl_name,sql FROM sqlite_master WHERE sql IS NOT NULL ORDER BY type,name").all().map(r=>({...r}))};
}
function expectedSchema(version) {
  if(![1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24].includes(version)) fail('UNSUPPORTED_BACKUP_SCHEMA');
  const db=new DatabaseSync(':memory:');
  try {db.exec(sqlFor(version));return schemaInfo(db);} finally {db.close();}
}
function rowsOf(db) {
  return Object.fromEntries(db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map(({name})=>[name,stableRows(db.prepare(`SELECT * FROM ${quote(name)}`).all())]));
}
function checkSchema(db) {
  const info=schemaInfo(db);
  if(canonical(info)!==canonical(expectedSchema(info.version))) fail('UNSUPPORTED_BACKUP_SCHEMA');
  if(db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok'||db.prepare('PRAGMA foreign_key_check').all().length) fail('BACKUP_DATABASE_INCONSISTENT');
  if(info.version>=20)validateRevisionNameDatabase(db);
  return info;
}
function sanitize(rows) {
  const output=structuredClone(rows), sessions=new Map();
  for(const [i,s] of (output.review_sessions??[]).entries()) {
    const replacement=disabled+'session-'+i;
    sessions.set(s.token_hash,replacement); s.token_hash=replacement;
  }
  for(const g of output.approval_grants??[]) {
    g.token_hash=disabled+g.id;
    g.session_hash=sessions.get(g.session_hash);
    if(!g.session_hash) fail('BACKUP_DATABASE_INCONSISTENT');
  }
  for(const a of output.execution_attempts??[])a.lease_key_hash=disabled+'attempt-'+a.id;
  for(const key of Object.keys(output)) output[key]=stableRows(output[key]);
  return output;
}
// No environment, host configuration, WAL pages, free-list pages or unrelated files are exported.
// Recognizable secrets embedded in creative data block the package; never redact creative bytes.
function noSecrets(value) {
  const s=typeof value==='string'?value:JSON.stringify(value);
  if(/\bxox[baprs]-[A-Za-z0-9-]{10,}\b/.test(s)) fail('SENSITIVE_BACKUP_CONTENT');
  if(/-----BEGIN (?:[A-Z ]*PRIVATE KEY)-----|\b(?:sk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[A-Z0-9]{16})\b|\bBearer\s+[A-Za-z0-9._~-]+|\b[a-z][a-z0-9+.-]*:\/\/[^\s/:]+:[^\s/@]+@/i.test(s) ||
    /["']?(?:api[_ -]?key|access[_ -]?token|refresh[_ -]?token|session[_ -]?token|approval[_ -]?token|password|client[_ -]?secret|secret[_ -]?key|token)["']?\s*[:=]\s*["']?[^\s"',}]+/i.test(s)) fail('SENSITIVE_BACKUP_CONTENT');
  if(typeof value==='string') {
    try { const parsed=JSON.parse(value); if(typeof parsed==='object'&&parsed!==null) noSecrets(parsed); } catch(e) {if(e.code) throw e;}
  } else if(value && typeof value==='object') for(const child of Object.values(value)) {
    if(child && typeof child==='object') noSecrets(child);
    else if(typeof child==='string') noSecrets(child);
  }
}
function noExternalResources(bytes) {
  // Structured resource locators are not a supported content type in P0d.
  // Ordinary URLs in prose remain text; no heuristic downloads or rewrites it.
  function visit(value) {
    if(!value||typeof value!=='object') return;
    for(const [key,child] of Object.entries(value)) {
      if(/^(?:(?:image|video|audio|media|asset|file|external|resource)[_-]?)?(?:url|uri|path)$/i.test(key)&&typeof child==='string'&&child.trim()) fail('INCOMPLETE_EXTERNAL_REFERENCE');
      visit(child);
    }
  }
  const text=bytes.toString('utf8');
  const candidates=[text,...[...text.matchAll(/```json\s*\n([\s\S]*?)\n```/gi)].map(m=>m[1])];
  for(const candidate of candidates) {try {visit(JSON.parse(candidate));} catch(e) {if(e.code) throw e;}}
}
function sourceLayout(directory) {
  for(const name of readdirSync(directory)) {
    if(['metadata.sqlite','metadata.sqlite-wal','metadata.sqlite-shm','metadata.sqlite-journal','blobs'].includes(name)) continue;
    // Explicit local credential/config exclusions, never read or recursively copied.
    if(/^\.env(?:\..*)?$/.test(name)||['credentials.json','members.json','review-host.json'].includes(name)) continue;
    fail('UNSUPPORTED_PROJECT_RESOURCE');
  }
}
function validateFacts(rows,projectId) {
  if(rows.projects.length!==1||rows.projects[0].id!==projectId) fail('PROJECT_MISMATCH');
  id(projectId,'PROJECT_MISMATCH');
  validateRevisionNameFacts(rows,projectId);
  validateDiscussionFacts(rows,projectId);
  validateReuseFacts(rows,projectId);
  validateEditFacts(rows,projectId);
  validateMediaFacts(rows,projectId);
  validateVideoFacts(rows,projectId);
  validateAudioFacts(rows,projectId);
  validateLocalAudioFacts(rows,projectId);
  validateLocalImageFacts(rows,projectId);
  validateVisualPrepFacts(rows);
  validateAVFacts(rows,projectId);
  validateShotFacts(rows,projectId);
  validateContextFacts(rows,projectId);
  validateCreationPlanFacts(rows,projectId);
  validateCreationAuthorizationFacts(rows);
  validateProductionFacts(rows,projectId);
  validateMediaInputFacts(rows,projectId);
  validateDocumentTrashFacts(rows);
  validateCandidateFacts(rows,projectId);
  validateExecutionFacts(rows,projectId);
  validateControlFacts(rows,projectId);
  validateControlledFacts(rows,projectId);
  validateStoryRouteFacts(rows,projectId);
  for(const row of rows.agent_candidates??[])noExternalResources(Buffer.from(JSON.parse(row.payload).output.text));
  for (const row of rows.context_snapshots ?? []) {
    const s=JSON.parse(row.payload);
    const delegationText=s.request.delegation.schema==='synthetic-delegation/v1'?[s.request.delegation.contract.text,...s.request.delegation.overrides.map(o=>o.text)]:[];
    for (const value of [s.request.prompt.text,s.request.tools.text,...delegationText,...s.materials.filter(m=>m.status==='included').map(m=>m.text)]) noExternalResources(Buffer.from(value));
  }
  const objects=new Map(rows.objects.map(r=>[r.id,r])), revisions=new Map((rows.revisions??[]).map(r=>[r.id,r]));
  const branches=new Map((rows.branches??[]).map(r=>[r.id,r])), decisions=new Map((rows.decisions??[]).map(r=>[r.id,r]));
  const revisionRef=(rid,oid)=>{
    const r=revisions.get(rid); if(!r||(oid&&r.object_id!==oid)) fail('BACKUP_RELATION_MISMATCH'); return r;
  };
  const inputs=list=>{for(const i of list) if(revisionRef(i.revisionId,i.objectId).content_hash!==i.contentHash) fail('BACKUP_RELATION_MISMATCH');};
  const state=s=>{
    if(!objects.has(s.object_id)||!branches.has(s.branch_id)) fail('BACKUP_RELATION_MISMATCH');
    for(const f of ['head','selection','preview']) if(s[f]) revisionRef(s[f],s.object_id);
    if(s.decision_id&&!decisions.has(s.decision_id)) fail('BACKUP_RELATION_MISMATCH');
  };
  try {
    for(const o of objects.values()) if(o.project_id!==projectId) fail('PROJECT_MISMATCH');
    for(const d of rows.document_purposes??[]) {
      const o=objects.get(d.object_id);
      if(o?.kind!=='Document'||!documentPurposes.includes(d.purpose)||(o.parent_id!==null&&objects.get(o.parent_id)?.kind!=='Episode')) fail('BACKUP_RELATION_MISMATCH');
    }
    for(const e of rows.episode_positions??[]) if(objects.get(e.object_id)?.kind!=='Episode'||!Number.isSafeInteger(e.position)||e.position<1) fail('BACKUP_RELATION_MISMATCH');
    for(const r of revisions.values()) {
      const a=JSON.parse(r.author);
      if(a.kind==='human') {
        keys(a,['kind','actorId','name','osUid'],['kind','actorId','name','osUid'],'BACKUP_RELATION_MISMATCH');
        if(!(rows.review_members??[]).some(m=>m.actor_id===a.actorId)||typeof a.name!=='string'||!a.name.trim()||!Number.isSafeInteger(a.osUid)||a.osUid<0) fail('BACKUP_RELATION_MISMATCH');
      }
    }
    for(const d of rows.creative_directions??[]) {
      if(objects.get(d.object_id)?.kind!=='Document'||!branches.has(d.home_branch_id))fail('BACKUP_RELATION_MISMATCH');
      revisionRef(d.source_revision_id,d.object_id);
    }
    validateWritingSourceFacts(rows);
    for(const d of [...(rows.working_drafts??[]),...(rows.edit_conflicts??[])]) {
      if(objects.get(d.object_id)?.kind!=='Document'||typeof d.text!=='string'||Buffer.byteLength(d.text)>512*1024)fail('BACKUP_RELATION_MISMATCH');
      if(d.base_revision_id)revisionRef(d.base_revision_id,d.object_id);
      if(d.observed_head)revisionRef(d.observed_head,d.object_id);
      if(d.actor_id && d.actor_id!==JSON.parse(d.author).actorId)fail('BACKUP_RELATION_MISMATCH');
      noExternalResources(Buffer.from(d.text));
    }
    for(const d of [...(rows.working_drafts??[]),...(rows.creative_directions??[]),...(rows.edit_conflicts??[])]) {
      const a=JSON.parse(d.author);
      keys(a,['kind','actorId','name','osUid'],['kind','actorId','name','osUid'],'BACKUP_RELATION_MISMATCH');
      if(a.kind!=='human'||!(rows.review_members??[]).some(m=>m.actor_id===a.actorId)||typeof a.name!=='string'||!a.name.trim()||!Number.isSafeInteger(a.osUid)||a.osUid<0)fail('BACKUP_RELATION_MISMATCH');
    }
    for(const r of revisions.values()) { for(const p of JSON.parse(r.parents)) revisionRef(p,r.object_id); inputs(JSON.parse(r.inputs)); }
    for(const b of branches.values()) for(const s of JSON.parse(b.baseline)) state(s);
    for(const s of rows.branch_objects??[]) state(s);
    for(const d of decisions.values()) {revisionRef(d.revision_id,d.object_id);inputs(JSON.parse(d.inputs));}
    for(const h of rows.selection_history??[]) { if(h.previous) revisionRef(h.previous,h.object_id); if(h.revision_id) revisionRef(h.revision_id,h.object_id); }
    const receipts=new Map(rows.receipts.map(r=>[r.command_id,r]));
    for(const c of rows.edit_conflicts??[]) {
      id(c.id,'BACKUP_RELATION_MISMATCH');
      if(!['HEAD_CONFLICT','DRAFT_CONFLICT','DRAFT_BASE_CONFLICT'].includes(c.code)||!branches.has(c.branch_id))fail('BACKUP_RELATION_MISMATCH');
      const r=JSON.parse(receipts.get(c.command_id)?.result??'null');
      if(r?.conflict?.recoveryId!==c.id||r.conflict.code!==c.code||r.objectId!==c.object_id||r.branchId!==c.branch_id||r.author.actorId!==c.actor_id)fail('BACKUP_RELATION_MISMATCH');
    }
    if(rows.events.length!==receipts.size) fail('BACKUP_RELATION_MISMATCH');
    for(const e of rows.events) if(e.result!==receipts.get(e.command_id)?.result) fail('BACKUP_RELATION_MISMATCH');
    const artifacts=new Map((rows.source_artifacts??[]).map(r=>[r.id,r]));
    for(const r of rows.import_receipts??[]) {
      const result=JSON.parse(r.result);
      if(result.receiptId!==r.id||result.namespace!==r.namespace) fail('BACKUP_RELATION_MISMATCH');
      const mappings=(rows.import_mappings??[]).filter(m=>m.receipt_id===r.id);
      if(mappings.length!==result.mappings.length) fail('BACKUP_RELATION_MISMATCH');
      for(const a of result.artifacts) if(artifacts.get(a.artifactId)?.content_hash!==a.contentHash) fail('BACKUP_RELATION_MISMATCH');
      for(const m of result.mappings) if(!mappings.some(x=>x.entity_key===m.key&&x.object_id===m.objectId&&x.revision_id===m.revisionId&&x.artifact_id===m.artifactId&&x.semantic_type===m.semanticType&&canonical(JSON.parse(x.locator))===canonical(m.locator))) fail('BACKUP_RELATION_MISMATCH');
    }
    for(const m of [...(rows.import_entities??[]),...(rows.import_mappings??[])]) revisionRef(m.revision_id,m.object_id);
  } catch(e) {if(e.code) throw e;fail('BACKUP_RELATION_MISMATCH');}
}
function contentReferences(rows) {
  const refs=new Map();
  for(const [table,column] of [['revisions','content_hash'],['source_artifacts','content_hash'],['execution_artifacts','content_hash'],['execution_deliveries','content_hash'],['audio_receipts','content_hash'],['local_audio_receipts','content_hash'],['video_receipts','content_hash'],['media_receipts','content_hash'],['local_image_receipts','content_hash'],['visual_prep_records','content_hash']]) for(const row of rows[table]??[]) {
    const h=row[column]; if(table==='visual_prep_records'&&row.kind!=='image')continue; if(!digestPattern.test(h)) fail('INCOMPLETE_CONTENT_REFERENCE');
    if(!refs.has(h)) refs.set(h,[]); refs.get(h).push({table,id:row.id??row.attempt_id});
  }
  for(const row of rows.audio_receipts??[]){
    const h=JSON.parse(row.manifest).packaging?.originalContentHash;if(h===undefined)continue;
    if(!digestPattern.test(h))fail('INCOMPLETE_CONTENT_REFERENCE');
    if(!refs.has(h))refs.set(h,[]);refs.get(h).push({table:'audio_receipts',id:row.attempt_id,role:'original-stream'});
  }
  for(const r of rows.reused_media_receipts??[])for(const h of JSON.parse(r.retained_hashes)){if(!digestPattern.test(h))fail('INCOMPLETE_CONTENT_REFERENCE');if(!refs.has(h))refs.set(h,[]);refs.get(h).push({table:'reused_media_receipts',id:r.id});}
  for(const value of refs.values()) value.sort((a,b)=>canonical(a).localeCompare(canonical(b),'en'));
  return refs;
}
function contentInventory(directory,rows) {
  const references=contentReferences(rows), found=new Set(), inventory=[];
  if(exists(directory)) {
    safe(directory,true);
    for(const file of readdirSync(directory).sort()) {
      if(!digestPattern.test(file)&&!pendingPattern.test(file)) fail('INCOMPLETE_CONTENT_REFERENCE');
      const path=join(directory,file); safe(path);
      const bytes=readFileSync(path), sha256=hash(bytes);
      if(digestPattern.test(file)&&file!==sha256) fail('CORRUPT_BACKUP_CONTENT',{contentHash:file});
      noSecrets(bytes.toString('utf8'));
      noExternalResources(bytes);
      if(digestPattern.test(file)) found.add(file);
      const refs=references.get(file)??[];
      if(refs.some(r=>r.table==='revisions')) {
        try { const content=JSON.parse(bytes.toString('utf8')); keys(content,['schema','text'],['schema','text'],'UNSUPPORTED_BACKUP_CONTENT'); if(content.schema!=='text/v1'||typeof content.text!=='string'||!content.text.trim()) fail('UNSUPPORTED_BACKUP_CONTENT'); }
        catch(e) {if(e.code) throw e;fail('UNSUPPORTED_BACKUP_CONTENT');}
      }
      inventory.push({path:'blobs/'+file,size:bytes.length,sha256,kind:pendingPattern.test(file)?'pending':refs.length?'referenced':'unreferenced',references:refs});
    }
  }
  for(const h of references.keys()) if(!found.has(h)) fail('MISSING_BACKUP_CONTENT',{contentHash:h});
  validateReuseFacts(rows,rows.projects[0].id,digest=>readFileSync(join(directory,digest)));
  validateEditFacts(rows,rows.projects[0].id,digest=>readFileSync(join(directory,digest)));
  validateMediaFacts(rows,rows.projects[0].id,digest=>readFileSync(join(directory,digest)));
  validateVideoFacts(rows,rows.projects[0].id,digest=>readFileSync(join(directory,digest)));
  validateAudioFacts(rows,rows.projects[0].id,digest=>readFileSync(join(directory,digest)));
  validateLocalAudioFacts(rows,rows.projects[0].id,digest=>readFileSync(join(directory,digest)));
  validateLocalImageFacts(rows,rows.projects[0].id,digest=>readFileSync(join(directory,digest)));
  validateVisualPrepFacts(rows,digest=>readFileSync(join(directory,digest)));
  validateShotFacts(rows, rows.projects[0].id, digest => JSON.parse(readFileSync(join(directory,digest),'utf8')));
  validateAVFacts(rows,rows.projects[0].id,digest=>JSON.parse(readFileSync(join(directory,digest),'utf8')));
  validateProductionFacts(rows,rows.projects[0].id,digest=>JSON.parse(readFileSync(join(directory,digest),'utf8')));
  validateMediaInputFacts(rows,rows.projects[0].id,digest=>readFileSync(join(directory,digest)));
  validateCreationPlanFacts(rows,rows.projects[0].id,digest=>JSON.parse(readFileSync(join(directory,digest),'utf8')));
  validateContextContents(rows, digest => JSON.parse(readFileSync(join(directory,digest),'utf8')));
  validateDiscussionFacts(rows,rows.projects[0].id,digest=>JSON.parse(readFileSync(join(directory,digest),'utf8')));
  validateExecutionContents(rows, digest => JSON.parse(readFileSync(join(directory,digest),'utf8')));
  validateControlledContents(rows, digest => JSON.parse(readFileSync(join(directory,digest),'utf8')));
  return inventory;
}
const tableManifest=rows=>Object.fromEntries(Object.entries(rows).map(([table,rs])=>[table,{count:rs.length,sha256:hash(canonical(rs))}]));
function buildDatabase(path,version,rows) {
  const db=new DatabaseSync(path);
  try {
    chmodSync(path,0o600);
    db.exec('PRAGMA foreign_keys=OFF; PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL; BEGIN IMMEDIATE;');
    db.exec(sqlFor(version));
    for(const [table,rs] of Object.entries(rows)) {
      if(table==='sqlite_sequence') db.exec('DELETE FROM sqlite_sequence');
      if(!rs.length) continue;
      const cols=Object.keys(rs[0]), stmt=db.prepare(`INSERT INTO ${quote(table)} (${cols.map(quote)}) VALUES (${cols.map(()=>'?')})`);
      for(const row of rs) stmt.run(...cols.map(c=>row[c]));
    }
    checkSchema(db); db.exec('COMMIT');
  } finally {db.close();}
  syncPath(path);
}
function inspectDatabase(path,projectId,requireDisabled=false) {
  safe(path);
  // A completed package is self-contained; no SQLite sidecar is accepted.
  for(const suffix of ['-wal','-shm','-journal']) if(exists(path+suffix)) fail('INCOMPLETE_BACKUP');
  const db=new DatabaseSync(path,{readOnly:true});
  try {
    const info=checkSchema(db), rows=rowsOf(db); validateFacts(rows,projectId); noSecrets(rows);
    if(requireDisabled) {
      for(const s of rows.review_sessions??[]) if(!s.token_hash.startsWith(disabled)) fail('SENSITIVE_BACKUP_CONTENT');
      for(const g of rows.approval_grants??[]) if(g.token_hash!==disabled+g.id||!g.session_hash.startsWith(disabled)) fail('SENSITIVE_BACKUP_CONTENT');
      for(const a of rows.execution_attempts??[])if(a.lease_key_hash!==disabled+'attempt-'+a.id)fail('SENSITIVE_BACKUP_CONTENT');
    }
    return {info,rows};
  } finally {db.close();}
}
function descriptor(directory,file) {const bytes=readFileSync(join(directory,file));return {path:file,size:bytes.length,sha256:hash(bytes)};}
function completeFiles(directory) {
  const files=[];
  for(const name of readdirSync(directory).sort()) {
    if(name==='blobs') {safe(join(directory,name),true); for(const child of readdirSync(join(directory,name)).sort()) {safe(join(directory,name,child)); files.push('blobs/'+child);} }
    else {safe(join(directory,name));files.push(name);}
  }
  return files.sort();
}
export function createBackup({root,projectId,destination}) {
  id(projectId,'INVALID_BACKUP_PROJECT');
  const source=join(rootPath(root),projectId);safe(source,true);
  sourceLayout(source);
  const database=join(source,'metadata.sqlite');safe(database);
  // Sidecars can disappear at last-connection close; validate in one observation.
  for(const suffix of ['-wal','-shm','-journal']) safe(database+suffix,false,true);
  const db=new DatabaseSync(database);
  let output;
  try {
    db.exec('PRAGMA busy_timeout=5000; BEGIN IMMEDIATE;');
    const info=checkSchema(db), original=rowsOf(db);validateFacts(original,projectId);
    const rows=sanitize(original);noSecrets(rows);
    const blobs=contentInventory(join(source,'blobs'),rows);
    output=newDirectory(destination,[source]);
    mkdirSync(join(output,'blobs'),{mode:0o700});
    for(const item of blobs) {
      const bytes=readFileSync(join(source,item.path));
      if(bytes.length!==item.size||hash(bytes)!==item.sha256) fail('BACKUP_SOURCE_CHANGED');
      write(join(output,item.path),bytes);
    }
    buildDatabase(join(output,'metadata.sqlite'),info.version,rows);
    write(join(output,'schema.json'),canonical(info));
    const manifest={format:FORMAT,complete:true,projectId,schemaVersion:info.version,
      credentialPolicy:credentialPolicy(info.version),tables:tableManifest(rows),
      files:[descriptor(output,'metadata.sqlite'),descriptor(output,'schema.json')],blobs};
    write(join(output,'manifest.json'),canonical(manifest));
    write(join(output,'COMPLETE'),hash(canonical(manifest))+'\n');
    syncPath(join(output,'blobs'));syncPath(output);syncPath(dirname(output));
    verifyBackup(output);
    db.exec('ROLLBACK');return manifest;
  } catch(e) {if(output) rmSync(output,{recursive:true,force:true});throw e;}
  finally {db.close();}
}
export function verifyBackup(backup) {
  const directory=rootPath(backup);
  try {
    for(const f of ['manifest.json','COMPLETE','metadata.sqlite','schema.json']) safe(join(directory,f));
    const raw=readFileSync(join(directory,'manifest.json'));
    if(readFileSync(join(directory,'COMPLETE'),'utf8')!==hash(raw)+'\n') fail('BACKUP_CHECKSUM_MISMATCH');
    const m=JSON.parse(raw);
    keys(m,['format','complete','projectId','schemaVersion','credentialPolicy','tables','files','blobs'],['format','complete','projectId','schemaVersion','credentialPolicy','tables','files','blobs'],'INVALID_BACKUP_MANIFEST');
    if(m.format!==FORMAT||m.complete!==true||m.credentialPolicy!==credentialPolicy(m.schemaVersion)) fail('INVALID_BACKUP_MANIFEST');
    id(m.projectId,'INVALID_BACKUP_MANIFEST');noSecrets(m);
    if(!Array.isArray(m.files)||!Array.isArray(m.blobs)||canonical(m.files.map(f=>f.path))!==canonical(['metadata.sqlite','schema.json'])) fail('INVALID_BACKUP_MANIFEST');
    for(const f of [...m.files,...m.blobs]) {
      if(typeof f.path!=='string'||(!['metadata.sqlite','schema.json'].includes(f.path)&&!/^blobs\/(?:[a-f0-9]{64}|\.pending-[0-9a-f-]{36})$/.test(f.path))||!digestPattern.test(f.sha256)||!Number.isSafeInteger(f.size)||f.size<0) fail('INVALID_BACKUP_MANIFEST');
    }
    const expected=['COMPLETE','manifest.json',...m.files.map(f=>f.path),...m.blobs.map(f=>f.path)].sort();
    if(new Set(expected).size!==expected.length||canonical(completeFiles(directory))!==canonical(expected)) fail('INCOMPLETE_BACKUP');
    for(const f of [...m.files,...m.blobs]) if(canonical(descriptor(directory,f.path))!==canonical({path:f.path,size:f.size,sha256:f.sha256})) fail('BACKUP_CHECKSUM_MISMATCH',{path:f.path});
    const {info,rows}=inspectDatabase(join(directory,'metadata.sqlite'),m.projectId,true);
    if(m.schemaVersion!==info.version||canonical(JSON.parse(readFileSync(join(directory,'schema.json'),'utf8')))!==canonical(info)||canonical(m.tables)!==canonical(tableManifest(rows))) fail('BACKUP_DATABASE_MISMATCH');
    if(canonical(contentInventory(join(directory,'blobs'),rows))!==canonical(m.blobs)) fail('BACKUP_CONTENT_MANIFEST_MISMATCH');
    return m;
  } catch(e) {if(e.code) throw e;fail('INVALID_BACKUP_MANIFEST');}
}
export function restoreBackup({backup,destination}) {
  const directory=rootPath(backup), manifest=verifyBackup(directory);
  const output=newDirectory(destination,[directory]);
  try {
    const project=join(output,manifest.projectId);mkdirSync(project,{mode:0o700});mkdirSync(join(project,'blobs'),{mode:0o700});
    for(const f of [manifest.files[0],...manifest.blobs]) {
      const bytes=readFileSync(join(directory,f.path));
      if(bytes.length!==f.size||hash(bytes)!==f.sha256) fail('BACKUP_CHECKSUM_MISMATCH');
      write(join(project,f.path),bytes);
    }
    const {info,rows}=inspectDatabase(join(project,'metadata.sqlite'),manifest.projectId,true);
    if(info.version!==manifest.schemaVersion||canonical(tableManifest(rows))!==canonical(manifest.tables)||canonical(contentInventory(join(project,'blobs'),rows))!==canonical(manifest.blobs)) fail('RESTORE_VERIFICATION_FAILED');
    syncPath(join(project,'blobs'));syncPath(project);syncPath(output);syncPath(dirname(output));
    return {complete:true,projectId:manifest.projectId,projectDirectory:project,tables:manifest.tables,blobs:manifest.blobs};
  } catch(e) {rmSync(output,{recursive:true,force:true});throw e;}
}
