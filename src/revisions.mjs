import { validateReuseRevision,validateReuseReview } from './media-reuse.mjs';
import { validateEditRevision,validateEditReview } from './edit-plan.mjs';
import { validateLocalAudioRevision,validateLocalAudioReview } from './local-audio.mjs';
import { validateLocalRevision,validateLocalReview } from './local-images.mjs';
import { validateMediaRevision,validateMediaReview } from './media.mjs';
import { validateAVRevision } from './audiovisual.mjs';
import { readContent, writeContent } from './content-store.mjs';
import { registerRevisionName } from './revision-names.mjs';
import { fail, keys, id, name, newId, canonical, hash } from './contracts.mjs';
export const reviewCommands = ['approveRevision', 'adoptRevision', 'rejectRevision', 'setLock'];
export const revisionCommands = ['createBranch', 'createRevision', 'previewRevision', ...reviewCommands];
export const revisionQueries = ['branch', 'branches', 'branchObject', 'revision', 'revisions', 'selectionHistory', 'reviewHistory', 'inspectImpact'];
export const revisionSchema = `
CREATE TABLE branches(id TEXT PRIMARY KEY, name TEXT NOT NULL, parent_id TEXT REFERENCES branches(id), baseline TEXT NOT NULL, version INTEGER NOT NULL) STRICT;
CREATE TABLE revisions(id TEXT PRIMARY KEY, object_id TEXT NOT NULL REFERENCES objects(id), branch_id TEXT NOT NULL REFERENCES branches(id), content_hash TEXT NOT NULL, parents TEXT NOT NULL, inputs TEXT NOT NULL, author TEXT NOT NULL) STRICT;
CREATE TABLE branch_objects(branch_id TEXT NOT NULL REFERENCES branches(id), object_id TEXT NOT NULL REFERENCES objects(id), head TEXT REFERENCES revisions(id), selection TEXT REFERENCES revisions(id), selection_version INTEGER NOT NULL, locked INTEGER NOT NULL, preview TEXT REFERENCES revisions(id), decision_id TEXT, PRIMARY KEY(branch_id,object_id)) STRICT;
CREATE TABLE review_members(actor_id TEXT PRIMARY KEY, member_name TEXT NOT NULL, os_uid INTEGER NOT NULL, active INTEGER NOT NULL) STRICT;
CREATE TABLE review_sessions(token_hash TEXT PRIMARY KEY, actor_id TEXT NOT NULL, member_name TEXT NOT NULL, os_uid INTEGER NOT NULL, expires_at INTEGER NOT NULL) STRICT;
CREATE TABLE approval_grants(id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, session_hash TEXT NOT NULL REFERENCES review_sessions(token_hash), intent_hash TEXT NOT NULL, view_hash TEXT NOT NULL, expires_at INTEGER NOT NULL, used_command TEXT UNIQUE) STRICT;
CREATE TABLE decisions(id TEXT PRIMARY KEY, branch_id TEXT NOT NULL REFERENCES branches(id), object_id TEXT NOT NULL REFERENCES objects(id), revision_id TEXT NOT NULL REFERENCES revisions(id), action TEXT NOT NULL, actor_id TEXT NOT NULL, grant_id TEXT NOT NULL UNIQUE REFERENCES approval_grants(id), baseline TEXT NOT NULL, reason TEXT NOT NULL, inputs TEXT NOT NULL) STRICT;
CREATE TABLE selection_history(sequence INTEGER PRIMARY KEY AUTOINCREMENT, branch_id TEXT NOT NULL REFERENCES branches(id), object_id TEXT NOT NULL REFERENCES objects(id), previous TEXT REFERENCES revisions(id), revision_id TEXT REFERENCES revisions(id), version INTEGER NOT NULL, locked INTEGER NOT NULL, decision_id TEXT NOT NULL REFERENCES decisions(id)) STRICT;
CREATE INDEX revision_object ON revisions(object_id);
CREATE INDEX history_object ON selection_history(branch_id,object_id,sequence);
CREATE TRIGGER immutable_revision_update BEFORE UPDATE ON revisions BEGIN SELECT RAISE(ABORT,'immutable revision'); END;
CREATE TRIGGER immutable_revision_delete BEFORE DELETE ON revisions BEGIN SELECT RAISE(ABORT,'immutable revision'); END;
CREATE TRIGGER immutable_decision_update BEFORE UPDATE ON decisions BEGIN SELECT RAISE(ABORT,'immutable decision'); END;
CREATE TRIGGER immutable_decision_delete BEFORE DELETE ON decisions BEGIN SELECT RAISE(ABORT,'immutable decision'); END;
CREATE TRIGGER immutable_history_update BEFORE UPDATE ON selection_history BEGIN SELECT RAISE(ABORT,'immutable history'); END;
CREATE TRIGGER immutable_history_delete BEFORE DELETE ON selection_history BEGIN SELECT RAISE(ABORT,'immutable history'); END;
PRAGMA user_version=2;`;
const fields = {
  createBranch: ['name', 'fromBranchId', 'expectedSourceVersion'],
  createRevision: ['branchId', 'objectId', 'parentRevisionIds', 'expectedHead', 'content', 'inputs'],
  previewRevision: ['branchId', 'objectId', 'revisionId'],
  rejectRevision: ['branchId', 'objectId', 'revisionId', 'expectedSelection', 'baseline', 'reason'],
  approveRevision: ['branchId', 'objectId', 'revisionId', 'expectedSelection', 'baseline', 'reason'],
  adoptRevision: ['branchId', 'objectId', 'revisionId', 'expectedSelection', 'baseline', 'reason'],
  setLock: ['branchId', 'objectId', 'revisionId', 'expectedSelection', 'locked', 'reason']
};
export function validateRevisionCommand(c) {
  keys(c, ['projectId','commandId','type','expectedVersion','payload', ...(reviewCommands.includes(c.type) ? ['approvalToken'] : [])], ['projectId','commandId','type','expectedVersion','payload']);
  id(c.projectId); id(c.commandId);
  if (c.expectedVersion !== null) fail('INVALID_COMMAND');
  if (Object.hasOwn(c, 'approvalToken') && (typeof c.approvalToken !== 'string' || !/^[a-f0-9]{64}$/.test(c.approvalToken))) fail('INVALID_COMMAND');
  const p = c.payload, f = fields[c.type]; keys(p, f, f);
  for (const key of ['branchId','objectId','revisionId']) if (Object.hasOwn(p,key)) id(p[key]);
  if (c.type === 'createBranch') {
    name(p.name);
    if (p.fromBranchId === null) { if (p.expectedSourceVersion !== null) fail('INVALID_COMMAND'); }
    else { id(p.fromBranchId); if (!Number.isSafeInteger(p.expectedSourceVersion) || p.expectedSourceVersion < 1) fail('INVALID_COMMAND'); }
  }
  if (c.type === 'createRevision') {
    if (p.expectedHead !== null) id(p.expectedHead);
    if (!Array.isArray(p.parentRevisionIds) || p.parentRevisionIds.length > 16 || new Set(p.parentRevisionIds).size !== p.parentRevisionIds.length) fail('INVALID_COMMAND');
    p.parentRevisionIds.forEach(x => id(x));
    keys(p.content, ['schema','text'], ['schema','text'], 'INVALID_CONTENT');
    if (p.content.schema !== 'text/v1' || typeof p.content.text !== 'string' || !p.content.text.trim() || Buffer.byteLength(p.content.text) > 512 * 1024) fail('INVALID_CONTENT');
    if (!Array.isArray(p.inputs) || p.inputs.length > 200) fail('INVALID_COMMAND');
    const seen = new Set();
    for (const input of p.inputs) {
      keys(input, ['objectId','revisionId','role'], ['objectId','revisionId','role']); id(input.objectId); id(input.revisionId); name(input.role);
      if (seen.has(input.objectId)) fail('DUPLICATE_INPUT'); seen.add(input.objectId);
    }
  }
  if (reviewCommands.includes(c.type)) {
    if (!Number.isSafeInteger(p.expectedSelection) || p.expectedSelection < 0) fail('INVALID_COMMAND');
    name(p.reason);
    if (c.type === 'setLock') { if (typeof p.locked !== 'boolean') fail('INVALID_COMMAND'); }
    else if (!['current','retain'].includes(p.baseline)) fail('INVALID_COMMAND');
  }
  return hash(canonical({ ...c, ...(c.approvalToken ? { approvalToken: hash(c.approvalToken) } : {}) }));
}
export function validateRevisionQuery(q) {
  const f = { branch:['branchId'], branches:[], branchObject:['branchId','objectId'], revision:['revisionId'], revisions:['objectId'], selectionHistory:['branchId','objectId'], reviewHistory:['branchId','objectId'], inspectImpact:['revisionId'] }[q.type];
  keys(q, ['projectId','type',...f], ['projectId','type',...f], 'INVALID_QUERY'); id(q.projectId,'INVALID_QUERY'); f.forEach(k => id(q[k],'INVALID_QUERY'));
}
export function branch(db, branchId) {
  const row = db.prepare('SELECT id AS branchId,name,parent_id AS parentId,baseline,version FROM branches WHERE id=?').get(branchId);
  if (!row) fail('BRANCH_NOT_FOUND'); return { ...row, baseline: JSON.parse(row.baseline) };
}
export function objectExists(db, objectId) {
  const row = db.prepare('SELECT id,kind FROM objects WHERE id=?').get(objectId);
  if (!row) fail('OBJECT_NOT_FOUND'); return row;
}
function revisionMetadata(db, revisionId, objectId) {
  const row = db.prepare('SELECT id AS revisionId,object_id AS objectId,branch_id AS branchId,content_hash AS contentHash,parents,inputs,author FROM revisions WHERE id=?').get(revisionId);
  if (!row) fail('REVISION_NOT_FOUND');
  if (objectId && row.objectId !== objectId) fail('REVISION_OBJECT_MISMATCH');
  const { parents, ...fields } = row;
  return { ...fields, parentRevisionIds:JSON.parse(parents), inputs:JSON.parse(row.inputs), author:JSON.parse(row.author) };
}
export function revision(db, revisionId, objectId) {
  const row = revisionMetadata(db,revisionId,objectId);
  return { ...row, content:readContent(db,row.contentHash) };
}
export function state(db, branchId, objectId) {
  branch(db,branchId); objectExists(db,objectId);
  const row = db.prepare('SELECT head,selection,selection_version AS selectionVersion,locked,preview,decision_id AS decisionId FROM branch_objects WHERE branch_id=? AND object_id=?').get(branchId,objectId);
  return { branchId,objectId,...(row ? { ...row, locked:!!row.locked } : { head:null,selection:null,selectionVersion:0,locked:false,preview:null,decisionId:null }) };
}
function ensureState(db, p) {
  db.prepare('INSERT OR IGNORE INTO branch_objects VALUES (?,?,NULL,NULL,0,0,NULL,NULL)').run(p.branchId,p.objectId);
}
function bump(db, branchId) { db.prepare('UPDATE branches SET version=version+1 WHERE id=?').run(branchId); }
// Include transitive pinned inputs: never silently retarget a dependency to the latest content.
export function inputStatus(db, branchId, revisionId) {
  const problems = [], seen = new Set();
  function visit(rev) {
    if (seen.has(rev.revisionId)) return; seen.add(rev.revisionId);
    for (const input of rev.inputs) {
      const current = state(db,branchId,input.objectId).selection;
      if (current !== input.revisionId) problems.push({ ...input, viaRevisionId:rev.revisionId, currentSelection:current });
      visit(revision(db,input.revisionId,input.objectId));
    }
  }
  visit(revision(db,revisionId)); return problems;
}
export function reviewView(db,c) {
  validateReuseReview(db,c.payload);
  validateEditReview(db,c.payload);
  validateMediaReview(db,c.payload);
  validateLocalReview(db,c.payload);
  validateLocalAudioReview(db,c.payload);
  const p=c.payload, current=state(db,p.branchId,p.objectId), target=revision(db,p.revisionId,p.objectId);
  if (current.selectionVersion !== p.expectedSelection) fail('SELECTION_CONFLICT', { current });
  if (c.type === 'adoptRevision' && current.locked && current.selection !== p.revisionId) fail('SELECTION_LOCKED', { current });
  if (c.type === 'setLock' && current.selection !== p.revisionId) fail('SELECTION_CONFLICT', { current });
  const staleInputs=inputStatus(db,p.branchId,p.revisionId);
  if (c.type !== 'setLock' && staleInputs.length && p.baseline !== 'retain') fail('STALE_INPUTS', { staleInputs });
  if (c.type === 'adoptRevision') {
    // A later rejection requires a new explicit approval. It never moves Selection.
    const latest=db.prepare("SELECT d.action FROM decisions d JOIN approval_grants g ON g.id=d.grant_id JOIN events e ON e.command_id=g.used_command WHERE d.branch_id=? AND d.object_id=? AND d.revision_id=? AND d.action IN ('approveRevision','rejectRevision') ORDER BY e.sequence DESC LIMIT 1").get(p.branchId,p.objectId,p.revisionId);
    if(latest?.action!=='approveRevision')fail('REVISION_NOT_APPROVED');
  }
  return { projectId:c.projectId, commandId:c.commandId, action:c.type, object:objectExists(db,p.objectId), branch: { branchId:p.branchId,name:branch(db,p.branchId).name }, current, target, staleInputs, baseline:p.baseline ?? null, reason:p.reason, locked:p.locked ?? null };
}
export function executeRevision(db,c,actor) {
  const p=c.payload;
  if (c.type === 'createBranch') {
    let baseline=[];
    if (p.fromBranchId) {
      const source=branch(db,p.fromBranchId);
      if (source.version !== p.expectedSourceVersion) fail('BRANCH_CONFLICT', { currentVersion:source.version });
      baseline=db.prepare('SELECT * FROM branch_objects WHERE branch_id=? ORDER BY object_id').all(p.fromBranchId).map(x=>({...x}));
    }
    const branchId=newId();
    db.prepare('INSERT INTO branches VALUES (?,?,?,?,1)').run(branchId,p.name,p.fromBranchId,JSON.stringify(baseline));
    for (const b of baseline) db.prepare('INSERT INTO branch_objects VALUES (?,?,?,?,?,?,?,?)').run(branchId,b.object_id,b.head,b.selection,b.selection_version,b.locked,b.preview,b.decision_id);
    return branch(db,branchId);
  }
  const current=state(db,p.branchId,p.objectId);
  if (c.type === 'createRevision') {
    validateReuseRevision(db,p);
    validateEditRevision(db,p);
    validateAVRevision(db,p);
    validateMediaRevision(db,p,actor);
    validateLocalRevision(db,p);
    validateLocalAudioRevision(db,p);
    if (current.head !== p.expectedHead) fail('HEAD_CONFLICT', { currentHead:current.head });
    for (const parent of p.parentRevisionIds) revision(db,parent,p.objectId);
    if (current.head && !p.parentRevisionIds.includes(current.head)) fail('HEAD_PARENT_REQUIRED');
    const inputs=p.inputs.map(input => ({ ...input, contentHash:revision(db,input.revisionId,input.objectId).contentHash }));
    const revisionId=newId(), content=canonical(p.content);
    db.prepare('INSERT INTO revisions VALUES (?,?,?,?,?,?,?)').run(revisionId,p.objectId,p.branchId,writeContent(db,content),JSON.stringify(p.parentRevisionIds),JSON.stringify(inputs),JSON.stringify(actor ?? { kind:'tool' }));
    registerRevisionName(db,c.projectId,p.objectId,revisionId);
    ensureState(db,p);
    db.prepare('UPDATE branch_objects SET head=? WHERE branch_id=? AND object_id=?').run(revisionId,p.branchId,p.objectId);
    bump(db,p.branchId); return revision(db,revisionId);
  }
  if (c.type === 'previewRevision') {
    revision(db,p.revisionId,p.objectId);
    if (current.locked && current.preview !== p.revisionId) fail('SELECTION_LOCKED', { current });
    ensureState(db,p); db.prepare('UPDATE branch_objects SET preview=? WHERE branch_id=? AND object_id=?').run(p.revisionId,p.branchId,p.objectId);
    bump(db,p.branchId); return state(db,p.branchId,p.objectId);
  }
  const view=reviewView(db,c);
  const decisionId=newId();
  db.prepare('INSERT INTO decisions VALUES (?,?,?,?,?,?,?,?,?,?)').run(decisionId,p.branchId,p.objectId,p.revisionId,c.type,actor.actorId,actor.grantId,p.baseline ?? 'current',p.reason,JSON.stringify(view.target.inputs));
  if (['approveRevision','rejectRevision'].includes(c.type)) return { decisionId,actorId:actor.actorId,grantId:actor.grantId,action:c.type,revisionId:p.revisionId,objectId:p.objectId,branchId:p.branchId };
  ensureState(db,p);
  const selected=c.type === 'adoptRevision' ? p.revisionId : current.selection;
  const locked=c.type === 'setLock' ? p.locked : current.locked;
  db.prepare('UPDATE branch_objects SET selection=?,selection_version=selection_version+1,locked=?,decision_id=? WHERE branch_id=? AND object_id=?').run(selected,Number(locked),decisionId,p.branchId,p.objectId);
  db.prepare('INSERT INTO selection_history(branch_id,object_id,previous,revision_id,version,locked,decision_id) VALUES (?,?,?,?,?,?,?)').run(p.branchId,p.objectId,current.selection,selected,current.selectionVersion+1,Number(locked),decisionId);
  bump(db,p.branchId);
  return { ...state(db,p.branchId,p.objectId),decisionId,actorId:actor.actorId,grantId:actor.grantId,
    affected: c.type === 'adoptRevision' && current.selection ? impact(db,current.selection) : [] };
}
function impact(db,revisionId) {
  revisionMetadata(db,revisionId);
  const all=db.prepare('SELECT id FROM revisions ORDER BY id').all().map(x=>revisionMetadata(db,x.id));
  const affected=new Set([revisionId]); let changed=true;
  while(changed) { changed=false; for(const r of all) if(!affected.has(r.revisionId) && r.inputs.some(i=>affected.has(i.revisionId))) { affected.add(r.revisionId); changed=true; } }
  affected.delete(revisionId);
  return all.filter(r=>affected.has(r.revisionId)).map(r=>({ objectId:r.objectId,revisionId:r.revisionId,
    selections:db.prepare('SELECT branch_id AS branchId FROM branch_objects WHERE selection=? ORDER BY branch_id').all(r.revisionId).map(b=>({ branchId:b.branchId,status:inputStatus(db,b.branchId,r.revisionId).length ? 'stale':'current' })) }));
}
export function queryRevision(db,q) {
  if(q.type==='branch') return branch(db,q.branchId);
  if(q.type==='branches') return db.prepare('SELECT id FROM branches ORDER BY id').all().map(x=>branch(db,x.id));
  if(q.type==='revision') return revision(db,q.revisionId);
  if(q.type==='inspectImpact') return impact(db,q.revisionId);
  if(q.type==='revisions') { objectExists(db,q.objectId); return db.prepare('SELECT id FROM revisions WHERE object_id=? ORDER BY id').all(q.objectId).map(x=>revision(db,x.id)); }
  const current=state(db,q.branchId,q.objectId);
  if(q.type==='branchObject') return { ...current,status:current.selection ? (inputStatus(db,q.branchId,current.selection).length ? 'stale':'current') : 'unselected' };
  if(q.type==='selectionHistory') return db.prepare('SELECT sequence,previous,revision_id AS revisionId,version,locked,decision_id AS decisionId FROM selection_history WHERE branch_id=? AND object_id=? ORDER BY sequence').all(q.branchId,q.objectId).map(x=>({...x,locked:!!x.locked}));
  // Event sequence survives logical backup; SQLite's implicit rowid does not.
  return db.prepare(`SELECT d.id AS decisionId,d.revision_id AS revisionId,d.action,d.actor_id AS actorId,d.grant_id AS grantId,d.baseline,d.reason,d.inputs
    FROM decisions d JOIN approval_grants g ON g.id=d.grant_id JOIN events e ON e.command_id=g.used_command
    WHERE d.branch_id=? AND d.object_id=? ORDER BY e.sequence`).all(q.branchId,q.objectId).map(x=>({...x,inputs:JSON.parse(x.inputs)}));
}
