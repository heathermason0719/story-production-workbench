import {resolveSourceInputs} from './writing-sources.mjs';
import {canonical,hash} from './contracts.mjs';
import { fail, newId } from './contracts.mjs';
import { state, revision, objectExists } from './revisions.mjs';

// v5 rows keep their exact content, counter, base and author. The member key is
// derived from that persisted author, never from a browser field.
export const collaborationSchema=`
ALTER TABLE working_drafts RENAME TO legacy_working_drafts;
CREATE TABLE working_drafts(branch_id TEXT NOT NULL REFERENCES branches(id), object_id TEXT NOT NULL REFERENCES objects(id), base_revision_id TEXT REFERENCES revisions(id), text TEXT NOT NULL, version INTEGER NOT NULL CHECK(version>0), author TEXT NOT NULL, actor_id TEXT NOT NULL REFERENCES review_members(actor_id), PRIMARY KEY(branch_id,object_id,actor_id)) STRICT;
INSERT INTO working_drafts SELECT *,json_extract(author,'$.actorId') FROM legacy_working_drafts;
DROP TABLE legacy_working_drafts;
CREATE TABLE edit_conflicts(id TEXT PRIMARY KEY, command_id TEXT NOT NULL UNIQUE, branch_id TEXT NOT NULL REFERENCES branches(id), object_id TEXT NOT NULL REFERENCES objects(id), actor_id TEXT NOT NULL REFERENCES review_members(actor_id), author TEXT NOT NULL, base_revision_id TEXT REFERENCES revisions(id), observed_head TEXT REFERENCES revisions(id), expected_draft_version INTEGER, observed_draft_version INTEGER, code TEXT NOT NULL, text TEXT NOT NULL) STRICT;
CREATE TRIGGER immutable_edit_conflict_update BEFORE UPDATE ON edit_conflicts BEGIN SELECT RAISE(ABORT,'immutable edit conflict'); END;
CREATE TRIGGER immutable_edit_conflict_delete BEFORE DELETE ON edit_conflicts BEGIN SELECT RAISE(ABORT,'immutable edit conflict'); END;
PRAGMA user_version=6;`;

export function preserveConflict(db,c,author,error) {
  if(!author||!['saveDraft','saveDraftVersion','createRevision'].includes(c.type)||!['HEAD_CONFLICT','DRAFT_CONFLICT','DRAFT_BASE_CONFLICT'].includes(error.code))throw error;
  const p=c.payload;
  if(objectExists(db,p.objectId).kind!=='Document')throw error;
  const draft=db.prepare('SELECT * FROM working_drafts WHERE branch_id=? AND object_id=? AND actor_id=?').get(p.branchId,p.objectId,author.actorId);
  // A stale save-version request has no body. Its previously acknowledged text
  // is either still the member draft or already retained by the earlier write.
  const text=c.type==='saveDraft'?p.text:c.type==='createRevision'?p.content.text:draft?.text;
  if(typeof text!=='string')throw error;
  const base=c.type==='saveDraft'?p.baseRevisionId:c.type==='createRevision'?p.expectedHead:draft.base_revision_id;
  if(base)revision(db,base,p.objectId);
  const recoveryId=newId(),head=state(db,p.branchId,p.objectId).head;
  db.prepare('INSERT INTO edit_conflicts(id,command_id,branch_id,object_id,actor_id,author,base_revision_id,observed_head,expected_draft_version,observed_draft_version,code,text,source_inputs) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)').run(recoveryId,c.commandId,p.branchId,p.objectId,author.actorId,JSON.stringify(author),base,head,p.expectedDraftVersion??null,draft?.version??null,error.code,text,c.type==='saveDraft'&&Object.hasOwn(p,'inputs')?canonical(resolveSourceInputs(db,p.objectId,p.inputs)):c.type==='createRevision'?canonical(resolveSourceInputs(db,p.objectId,p.inputs)):draft?.source_inputs??null);
  const retained=db.prepare('SELECT source_inputs FROM edit_conflicts WHERE id=?').get(recoveryId).source_inputs;
  return {objectId:p.objectId,branchId:p.branchId,conflict:{code:error.code,recoveryId},author,...(retained!==null?{sourceInputsHash:hash(retained)}:{})};
}
export function conflictResult(result) {
  if(result.conflict)fail(result.conflict.code,{recoveryId:result.conflict.recoveryId});
  return result;
}
export function queryConflicts(db,objectId,actorId) {
  return db.prepare('SELECT id AS recoveryId,command_id AS commandId,branch_id AS branchId,object_id AS objectId,actor_id AS actorId,author,base_revision_id AS baseRevisionId,observed_head AS observedHead,expected_draft_version AS expectedDraftVersion,observed_draft_version AS observedDraftVersion,code,text,source_inputs FROM edit_conflicts WHERE object_id=? AND (? IS NULL OR actor_id=?) ORDER BY id').all(objectId,actorId??null,actorId??null).map(({source_inputs,...r})=>({...r,author:JSON.parse(r.author),inputs:source_inputs===null?(r.baseRevisionId?revision(db,r.baseRevisionId,r.objectId).inputs:[]):JSON.parse(source_inputs)}));
}
