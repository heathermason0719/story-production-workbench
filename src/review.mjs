import { randomBytes } from 'node:crypto';
import { fail, keys, id, name, hash, canonical, newId } from './contracts.mjs';
import { reviewCommands, reviewView, validateRevisionCommand } from './revisions.mjs';
export const token = () => randomBytes(32).toString('hex');
export function validateReviewHost(host) {
  if (host === undefined) return;
  keys(host,['members','confirm'],['members','confirm'],'INVALID_REVIEW_HOST');
  if (!Array.isArray(host.members) || !host.members.length || typeof host.confirm !== 'function' || typeof process.getuid !== 'function') fail('INVALID_REVIEW_HOST');
  const seen=new Set();
  for(const member of host.members) {
    keys(member,['actorId','name','uid'],['actorId','name','uid'],'INVALID_REVIEW_HOST');
    id(member.actorId,'INVALID_REVIEW_HOST'); name(member.name,'INVALID_REVIEW_HOST');
    if(!Number.isSafeInteger(member.uid)||member.uid<0||seen.has(member.actorId)) fail('INVALID_REVIEW_HOST');
    seen.add(member.actorId);
  }
}
export function openSession(db,host,actorId) {
  if(!host) fail('TRUSTED_REVIEW_ONLY');
  const member=host.members.find(m=>m.actorId===actorId && m.uid===process.getuid());
  if(!member) fail('NOT_PROJECT_MEMBER');
  db.prepare('UPDATE review_members SET active=0').run();
  for(const m of host.members) db.prepare('INSERT INTO review_members VALUES (?,?,?,1) ON CONFLICT(actor_id) DO UPDATE SET member_name=excluded.member_name,os_uid=excluded.os_uid,active=1').run(m.actorId,m.name,m.uid);
  return insertSession(db,host,member);
}
function insertSession(db,host,member){
  const sessionToken=token();
  // Zero explicitly denotes a local session with no time deadline. Old finite
  // deadlines are historical metadata and no longer terminate local membership.
  db.prepare('INSERT INTO review_sessions VALUES (?,?,?,?,?)').run(hash(sessionToken),member.actorId,member.name,member.uid,0);
  return sessionToken;
}
// Re-entry is a trusted host capability. It must not re-activate membership.
export function reenterSession(db,host,actorId){
  if(!host)fail('TRUSTED_REVIEW_ONLY');
  const member=host.members.find(m=>m.actorId===actorId&&m.uid===process.getuid());
  const active=db.prepare('SELECT * FROM review_members WHERE actor_id=? AND active=1').get(actorId);
  if(!member||!active||active.os_uid!==member.uid)fail('NOT_PROJECT_MEMBER');
  return insertSession(db,host,{...member,name:active.member_name});
}
export function inspectSession(db,host,sessionToken){
  if(!host)fail('TRUSTED_REVIEW_ONLY');
  const s=db.prepare('SELECT s.* FROM review_sessions s JOIN review_members m ON m.actor_id=s.actor_id AND m.os_uid=s.os_uid WHERE s.token_hash=? AND m.active=1').get(hash(sessionToken));
  if(!s||!host.members.some(m=>m.actorId===s.actor_id&&m.uid===s.os_uid&&m.uid===process.getuid()))fail('INVALID_MEMBER_SESSION');
  return {actorId:s.actor_id,name:s.member_name,expiresAt:null,expired:false};
}
function session(db,sessionHash) {
  const s=db.prepare('SELECT s.* FROM review_sessions s JOIN review_members m ON m.actor_id=s.actor_id AND m.os_uid=s.os_uid WHERE s.token_hash=? AND m.active=1').get(sessionHash);
  if(!s) fail('INVALID_MEMBER_SESSION');
  return s;
}
export function authorizeHumanReview(db,c,host) {
  const actor=memberAuthor(db,host.sessionToken),p=host.permissions;
  const action=c.type==='rejectRevision'?'approveRevision':c.type;
  if(actor.actorId!==p.actorId||c.projectId!==p.projectId||c.payload.branchId!==p.branchId||!p.actions.includes(action))fail('ACTION_NOT_ALLOWED');
  authorizeMemberAction(db,actor.actorId,action);
  if(c.approvalToken!==undefined)fail('INVALID_REVIEW_ACTION');
  return actor;
}
export function authorizeMemberAction(db,actorId,action) {
  const row=db.prepare("SELECT payload FROM control_records WHERE kind='setMemberPermissions' AND json_extract(payload,'$.actorId')=? ORDER BY sequence DESC LIMIT 1").get(actorId);
  if(row&&!JSON.parse(row.payload).actions.includes(action))fail('ACTION_NOT_ALLOWED');
}
export function recordHumanReview(db,c,host,actor) {
  const view=prepareReview(db,c,host.sessionToken);
  if(host.viewHash!==undefined&&hash(canonical(view))!==host.viewHash)fail('REVIEW_CHANGED');
  const grantId=newId();
  // Preserve the existing historical FK and event ordering without minting a
  // bearer credential. This audit row is born consumed in the decision's own
  // transaction; its marker cannot match any valid approval token hash.
  db.prepare('INSERT INTO approval_grants VALUES (?,?,?,?,?,?,?)').run(grantId,'direct-operation:'+c.commandId,hash(host.sessionToken),hash(canonical(c)),hash(canonical(reviewView(db,c))),0,c.commandId);
  return {actorId:actor.actorId,grantId};
}
export function memberAuthor(db,sessionToken) {
  const s=session(db,hash(sessionToken));
  return {kind:'human',actorId:s.actor_id,name:s.member_name,osUid:s.os_uid};
}
export function prepareReview(db,c,sessionToken) {
  validateRevisionCommand(c);
  if(!reviewCommands.includes(c.type) || c.approvalToken) fail('INVALID_REVIEW_ACTION');
  const s=session(db,hash(sessionToken));
  const view=reviewView(db,c);
  return { ...view,member:{actorId:s.actor_id,name:s.member_name,osUid:s.os_uid} };
}
export function grantReview(db,c,sessionToken,expectedViewHash) {
  const view=prepareReview(db,c,sessionToken);
  if(hash(canonical(view))!==expectedViewHash) fail('REVIEW_CHANGED');
  const approvalToken=token(), grantId=newId();
  db.prepare('INSERT INTO approval_grants VALUES (?,?,?,?,?,?,NULL)').run(grantId,hash(approvalToken),hash(sessionToken),hash(canonical(c)),hash(canonical(reviewView(db,c))),Date.now()+5*60*1000);
  return approvalToken;
}
export function consumeGrant(db,c) {
  if(!c.approvalToken) fail('APPROVAL_REQUIRED');
  const grant=db.prepare('SELECT * FROM approval_grants WHERE token_hash=?').get(hash(c.approvalToken));
  if(!grant) fail('INVALID_APPROVAL');
  if(grant.used_command) fail('APPROVAL_USED');
  if(grant.expires_at<=Date.now()) fail('APPROVAL_EXPIRED');
  const s=session(db,grant.session_hash);
  authorizeMemberAction(db,s.actor_id,c.type==='rejectRevision'?'approveRevision':c.type);
  const {approvalToken:_,...intent}=c;
  if(grant.intent_hash!==hash(canonical(intent))) fail('APPROVAL_SCOPE_MISMATCH');
  const view=reviewView(db,c);
  if(grant.view_hash!==hash(canonical(view))) fail('REVIEW_CHANGED');
  db.prepare('UPDATE approval_grants SET used_command=? WHERE id=?').run(c.commandId,grant.id);
  return {actorId:s.actor_id,grantId:grant.id};
}
