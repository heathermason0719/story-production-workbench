import {assertDocumentWritable} from './document-trash.mjs';
import {validateSourceInputs,resolveSourceInputs,rawSourceInputs} from './writing-sources.mjs';
import { fail, keys, id, name, newId, hash, canonical } from './contracts.mjs';
import { branch, state, revision, objectExists, executeRevision } from './revisions.mjs';
import { validateVersionName, revisionName, renameRevisionName } from './revision-names.mjs';

export const draftCommands=['saveDraft','saveDraftVersion','createDirection'];
export const draftSchema=`
CREATE TABLE creative_directions(branch_id TEXT PRIMARY KEY REFERENCES branches(id), home_branch_id TEXT NOT NULL REFERENCES branches(id), object_id TEXT NOT NULL REFERENCES objects(id), source_revision_id TEXT NOT NULL REFERENCES revisions(id), author TEXT NOT NULL) STRICT;
CREATE TABLE working_drafts(branch_id TEXT NOT NULL REFERENCES branches(id), object_id TEXT NOT NULL REFERENCES objects(id), base_revision_id TEXT REFERENCES revisions(id), text TEXT NOT NULL, version INTEGER NOT NULL CHECK(version>0), author TEXT NOT NULL, PRIMARY KEY(branch_id,object_id)) STRICT;
PRAGMA user_version=5;`;
export function validateDraftCommand(c) {
  keys(c,['projectId','commandId','type','expectedVersion','payload'],['projectId','commandId','type','expectedVersion','payload']);
  id(c.projectId);id(c.commandId);if(c.expectedVersion!==null)fail('INVALID_COMMAND');
  const fields={saveDraft:['homeBranchId','branchId','objectId','baseRevisionId','expectedDraftVersion','text'],saveDraftVersion:['homeBranchId','branchId','objectId','expectedDraftVersion'],createDirection:['homeBranchId','objectId','sourceRevisionId','name']}[c.type];
  keys(c.payload,[...fields,...(c.type==='saveDraftVersion'?['versionName']:[]),...(c.type==='saveDraft'?['inputs']:[])],fields);const p=c.payload;
  for(const f of ['homeBranchId','branchId','objectId','sourceRevisionId'])if(f in p)id(p[f]);
  if('baseRevisionId' in p&&p.baseRevisionId!==null)id(p.baseRevisionId);
  if('expectedDraftVersion' in p&&(!Number.isSafeInteger(p.expectedDraftVersion)||p.expectedDraftVersion<0))fail('INVALID_COMMAND');
  if('text' in p&&(typeof p.text!=='string'||Buffer.byteLength(p.text)>512*1024))fail('INVALID_DRAFT');
  if('name' in p)name(p.name);
  if('versionName' in p)validateVersionName(p.versionName);
  if('inputs' in p)validateSourceInputs(p.inputs);
  return hash(canonical(c));
}
export function directionScope(db,homeBranchId,branchId,objectId) {
  branch(db,homeBranchId);
  if(objectExists(db,objectId).kind!=='Document')fail('OBJECT_KIND_MISMATCH');
  if(branchId!==homeBranchId&&!db.prepare('SELECT 1 FROM creative_directions WHERE branch_id=? AND home_branch_id=? AND object_id=?').get(branchId,homeBranchId,objectId)&&!db.prepare('SELECT 1 FROM story_route_directions d JOIN story_routes r ON r.id=d.route_id WHERE d.branch_id=? AND r.home_branch_id=? AND d.object_id=?').get(branchId,homeBranchId,objectId))fail('DIRECTION_NOT_FOUND');
}
function draft(db,branchId,objectId,actorId) {
  const r=db.prepare('SELECT branch_id AS branchId,object_id AS objectId,base_revision_id AS baseRevisionId,text,version,author,source_inputs FROM working_drafts WHERE branch_id=? AND object_id=? AND actor_id=?').get(branchId,objectId,actorId);
  if(!r)return null;const {source_inputs,...fields}=r;
  return {...fields,author:JSON.parse(r.author),inputs:source_inputs===null?(r.baseRevisionId?revision(db,r.baseRevisionId,objectId).inputs:[]):JSON.parse(source_inputs),sourcesDeclared:source_inputs!==null};
}
export function queryDirections(db,homeBranchId,objectId,actorId,{bodyBranchId}={}) {
  directionScope(db,homeBranchId,homeBranchId,objectId);
  const all=[{branchId:homeBranchId,name:'原写法',sourceRevisionId:null,author:null},...db.prepare('SELECT d.branch_id AS branchId,b.name,d.source_revision_id AS sourceRevisionId,d.author FROM creative_directions d JOIN branches b ON b.id=d.branch_id WHERE d.home_branch_id=? AND d.object_id=? ORDER BY d.branch_id').all(homeBranchId,objectId).map(r=>({...r,author:JSON.parse(r.author)}))];
  const known=new Set(all.map(d=>d.branchId));
  for(const d of db.prepare('SELECT d.branch_id AS branchId,b.name,d.source_revision_id AS sourceRevisionId FROM story_route_directions d JOIN story_routes r ON r.id=d.route_id JOIN branches b ON b.id=d.branch_id WHERE r.home_branch_id=? AND d.object_id=? ORDER BY d.rowid').all(homeBranchId,objectId))if(!known.has(d.branchId))all.push({...d,author:null});
  return all.map(d=>{
    const actors=db.prepare('SELECT actor_id FROM working_drafts WHERE branch_id=? AND object_id=? ORDER BY actor_id').all(d.branchId,objectId);
    const drafts=actors.filter(a=>(!actorId||a.actor_id===actorId)&&(bodyBranchId===undefined||bodyBranchId===d.branchId)).map(a=>draft(db,d.branchId,objectId,a.actor_id));
    return {...d,head:state(db,d.branchId,objectId).head,draft:drafts.length===1?drafts[0]:null,drafts};
  });
}
export function executeDraft(db,c,author) {
 assertDocumentWritable(db,c.payload.objectId);
  if(!author)fail('TRUSTED_HUMAN_EDIT_REQUIRED');
  const p=c.payload;
  directionScope(db,p.homeBranchId,p.branchId??p.homeBranchId,p.objectId);
  if(c.type==='createDirection') {
    const source=revision(db,p.sourceRevisionId,p.objectId),branchId=newId();
    db.prepare('INSERT INTO branches VALUES (?,?,?,\'[]\',1)').run(branchId,p.name,p.homeBranchId);
    db.prepare('INSERT INTO creative_directions VALUES (?,?,?,?,?)').run(branchId,p.homeBranchId,p.objectId,source.revisionId,JSON.stringify(author));
    db.prepare('INSERT INTO branch_objects VALUES (?,?,?,NULL,0,0,NULL,NULL)').run(branchId,p.objectId,source.revisionId);
    db.prepare('INSERT INTO working_drafts(branch_id,object_id,base_revision_id,text,version,author,actor_id) VALUES (?,?,?,?,1,?,?)').run(branchId,p.objectId,source.revisionId,source.content.text,JSON.stringify(author),author.actorId);
    return {objectId:p.objectId,branchId,sourceRevisionId:source.revisionId,author};
  }
  const supplied=Object.hasOwn(p,'inputs')?resolveSourceInputs(db,p.objectId,p.inputs):null;
  const current=draft(db,p.branchId,p.objectId,author.actorId);
  if((current?.version??0)!==p.expectedDraftVersion)fail('DRAFT_CONFLICT');
  if(current&&current.author.actorId!==author.actorId)fail('DRAFT_OWNER_MISMATCH');
  const head=state(db,p.branchId,p.objectId).head;
  if(c.type==='saveDraft') {
    if((current?current.baseRevisionId:head)!==p.baseRevisionId)fail('DRAFT_BASE_CONFLICT');
    if(p.baseRevisionId)revision(db,p.baseRevisionId,p.objectId);
    const version=(current?.version??0)+1;
    db.prepare('INSERT INTO working_drafts(branch_id,object_id,base_revision_id,text,version,author,actor_id,source_inputs) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(branch_id,object_id,actor_id) DO UPDATE SET text=excluded.text,version=excluded.version,author=excluded.author,source_inputs=excluded.source_inputs').run(p.branchId,p.objectId,p.baseRevisionId,p.text,version,JSON.stringify(author),author.actorId,supplied!==null?canonical(supplied):current?.sourcesDeclared?canonical(current.inputs):null);
    // Acknowledgements contain no body: autosave does not accumulate historical text.
    return {objectId:p.objectId,branchId:p.branchId,version,baseRevisionId:p.baseRevisionId,author,...(supplied!==null||current?.sourcesDeclared?{sourceInputsHash:hash(canonical(supplied??current.inputs))}:{})};
  }
  if(!current)fail('DRAFT_NOT_FOUND');
  if(head!==current.baseRevisionId)fail('HEAD_CONFLICT');
  if(!current.text.trim())fail('INVALID_CONTENT');
  const base=current.baseRevisionId?revision(db,current.baseRevisionId,p.objectId):null;
  if(base?.content.text===current.text&&canonical(base.inputs)===canonical(current.inputs))fail('DRAFT_UNCHANGED');
  const result=executeRevision(db,{...c,type:'createRevision',payload:{branchId:p.branchId,objectId:p.objectId,expectedHead:current.baseRevisionId,parentRevisionIds:base?[base.revisionId]:[],content:{schema:'text/v1',text:current.text},inputs:rawSourceInputs(current.inputs)}},author);
  db.prepare('UPDATE working_drafts SET base_revision_id=?,version=version+1 WHERE branch_id=? AND object_id=? AND actor_id=?').run(result.revisionId,p.branchId,p.objectId,author.actorId);
  const named=Object.hasOwn(p,'versionName')?renameRevisionName(db,c.projectId,{objectId:p.objectId,revisionId:result.revisionId,expectedNameVersion:0,versionName:p.versionName},author):revisionName(db,c.projectId,p.objectId,result.revisionId);
  return {...result,...named,...(current.sourcesDeclared?{sourceInputsHash:hash(canonical(current.inputs)),draftVersion:current.version+1}:{})};
}
