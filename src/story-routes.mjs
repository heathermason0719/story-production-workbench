import {canonical,hash,id,keys,name,newId,fail} from './contracts.mjs';
import {branch,revision,state,queryRevision} from './revisions.mjs';
import {executeDraft,queryDirections} from './drafts.mjs';
import {executeCreation,validateCreationCommand,queryCreation} from './creation.mjs';
import {queryConflicts} from './collaboration.mjs';
import {revisionName} from './revision-names.mjs';
import {assertDocumentWritable,documentIsTrashed,trashedDocumentIds} from './document-trash.mjs';

// Routes select existing manuscripts. Bodies, member drafts, reviews and runs
// remain in their original stores. An inherited choice is fixed until edited.
export const storyRouteSchema=`
CREATE TABLE story_routes(id TEXT PRIMARY KEY, home_branch_id TEXT NOT NULL REFERENCES branches(id), parent_route_id TEXT REFERENCES story_routes(id), name TEXT NOT NULL, version INTEGER NOT NULL CHECK(version>0), is_default INTEGER NOT NULL CHECK(is_default IN (0,1))) STRICT;
CREATE UNIQUE INDEX story_default_route ON story_routes(home_branch_id) WHERE is_default=1;
CREATE TABLE story_route_documents(route_id TEXT NOT NULL REFERENCES story_routes(id), object_id TEXT NOT NULL REFERENCES objects(id), revision_id TEXT REFERENCES revisions(id), branch_id TEXT REFERENCES branches(id), version INTEGER NOT NULL CHECK(version>0), PRIMARY KEY(route_id,object_id)) STRICT;
CREATE TABLE story_route_directions(route_id TEXT NOT NULL REFERENCES story_routes(id), object_id TEXT NOT NULL REFERENCES objects(id), branch_id TEXT NOT NULL REFERENCES branches(id), source_revision_id TEXT REFERENCES revisions(id), PRIMARY KEY(route_id,object_id,branch_id), UNIQUE(object_id,branch_id)) STRICT;
CREATE TABLE story_route_plans(plan_id TEXT PRIMARY KEY, route_id TEXT NOT NULL REFERENCES story_routes(id), kind TEXT NOT NULL CHECK(kind IN ('arrangement','single')), thread_id TEXT REFERENCES discussion_threads(id)) STRICT;
CREATE TABLE story_route_threads(thread_id TEXT PRIMARY KEY REFERENCES discussion_threads(id), route_id TEXT NOT NULL REFERENCES story_routes(id)) STRICT;
CREATE TABLE story_ai_origins(candidate_id TEXT PRIMARY KEY REFERENCES agent_candidates(id), object_id TEXT NOT NULL REFERENCES objects(id), source_revision_id TEXT REFERENCES revisions(id), revision_id TEXT REFERENCES revisions(id), ordinal INTEGER NOT NULL CHECK(ordinal>0), UNIQUE(object_id,ordinal)) STRICT;
CREATE TRIGGER immutable_story_ai_origin_update BEFORE UPDATE ON story_ai_origins BEGIN SELECT RAISE(ABORT,'immutable AI origin'); END;
CREATE TRIGGER immutable_story_ai_origin_delete BEFORE DELETE ON story_ai_origins BEGIN SELECT RAISE(ABORT,'immutable AI origin'); END;
PRAGMA user_version=23;`;
export const storyRouteCommands=['forkStoryRoute','renameStoryRoute','renameStoryDocument','ensureStoryDirection','selectStoryRevision','resumeStoryDirection','forkStoryDraft','attachStoryDocument','createStoryDocument','linkStoryPlan','linkStoryThread'];
export const storyRouteQueries=['storyRoutes','storyRoute','storyHistory','storyRevision','storyDocument','storyPlans','storyPlan','storyThreads'];
const productionTables=['av_documents','edit_documents','image_targets','video_targets','audio_targets','local_image_targets','local_audio_targets','reused_media_targets'];
const plainDocument=(db,objectId)=>{
  const d=db.prepare("SELECT o.id AS objectId,o.name,o.version,o.parent_id AS episodeId,COALESCE(p.purpose,'unspecified') AS purpose FROM objects o LEFT JOIN document_purposes p ON p.object_id=o.id WHERE o.id=? AND o.kind='Document'").get(objectId);
  if(!d||productionTables.some(t=>db.prepare(`SELECT 1 FROM ${t} WHERE object_id=?`).get(objectId)))fail('STORY_DOCUMENT_REQUIRED');return {...d};
};
const decodeRoute=r=>({routeId:r.id,homeBranchId:r.home_branch_id,parentRouteId:r.parent_route_id,name:r.name,version:r.version,isDefault:!!r.is_default});
function route(db,homeBranchId,routeId){branch(db,homeBranchId);const r=db.prepare('SELECT * FROM story_routes WHERE id=? AND home_branch_id=?').get(routeId,homeBranchId);if(!r)fail('STORY_ROUTE_NOT_FOUND');return decodeRoute(r);}
function choice(db,p){const row=db.prepare('SELECT * FROM story_route_documents WHERE route_id=? AND object_id=?').get(p.routeId,p.objectId);if(!row)fail('STORY_DOCUMENT_NOT_FOUND');return row;}
function legacyDirection(db,r,objectId,branchId){
  if(!r.isDefault)return null;
  return db.prepare('SELECT d.* FROM creative_directions d WHERE d.home_branch_id=? AND d.object_id=? AND d.branch_id=? AND NOT EXISTS (SELECT 1 FROM story_route_directions s WHERE s.branch_id=d.branch_id AND s.object_id=d.object_id)').get(r.homeBranchId,objectId,branchId)??null;
}
const routeOwnsDirection=(db,r,objectId,branchId)=>db.prepare('SELECT 1 FROM story_route_directions WHERE route_id=? AND object_id=? AND branch_id=?').get(r.routeId,objectId,branchId)||legacyDirection(db,r,objectId,branchId);
const chosenRevision=(db,d)=>d.branch_id?state(db,d.branch_id,d.object_id).head:d.revision_id;
const checkVersion=(actual,expected,error)=>{if(actual!==expected)fail(error,{currentVersion:actual});};
const bump=(db,routeId)=>db.prepare('UPDATE story_routes SET version=version+1 WHERE id=?').run(routeId);
const integer=x=>{if(!Number.isSafeInteger(x)||x<1)fail('INVALID_STORY_REQUEST');};

export function registerDefaultStoryRoutes(db){
  for(const b of db.prepare('SELECT b.id,b.name FROM branches b WHERE NOT EXISTS (SELECT 1 FROM creative_directions d WHERE d.branch_id=b.id) AND NOT EXISTS (SELECT 1 FROM story_route_directions d WHERE d.branch_id=b.id AND d.branch_id<>(SELECT home_branch_id FROM story_routes r WHERE r.id=d.route_id))').all()){
    if(db.prepare('SELECT 1 FROM story_routes WHERE home_branch_id=? AND is_default=1').get(b.id))continue;
    const routeId=newId();db.prepare('INSERT INTO story_routes VALUES (?,?,NULL,?,1,1)').run(routeId,b.id,'原故事');
    for(const {id:objectId} of db.prepare("SELECT id FROM objects WHERE kind='Document'").all())registerDefaultStoryDocument(db,objectId,routeId);
  }
}
export function migrateStoryRoutes(db){
  registerDefaultStoryRoutes(db);
  for(const row of db.prepare('SELECT c.id FROM agent_candidates c JOIN events e ON e.command_id=c.command_id ORDER BY e.sequence,c.id').all())registerStoryCandidate(db,row.id);
}
export function registerDefaultStoryDocument(db,objectId,onlyRoute=null){
  try{plainDocument(db,objectId);}catch(e){if(e.code==='STORY_DOCUMENT_REQUIRED')return;throw e;}
  for(const r of db.prepare('SELECT id,home_branch_id FROM story_routes WHERE is_default=1').all()){
    if(onlyRoute&&r.id!==onlyRoute)continue;
    db.prepare('INSERT OR IGNORE INTO story_route_documents VALUES (?,?,NULL,?,1)').run(r.id,objectId,r.home_branch_id);
    db.prepare('INSERT OR IGNORE INTO story_route_directions VALUES (?,?,?,NULL)').run(r.id,objectId,r.home_branch_id);
  }
}
export function validateStoryRouteCommand(c){
  keys(c,['projectId','commandId','type','expectedVersion','payload'],['projectId','commandId','type','expectedVersion','payload']);id(c.projectId);id(c.commandId);if(c.expectedVersion!==null)fail('INVALID_STORY_REQUEST');
  const fields={forkStoryRoute:['routeId','expectedVersion','expectedToken','name'],renameStoryRoute:['routeId','expectedVersion','name'],renameStoryDocument:['routeId','objectId','expectedObjectVersion','name'],ensureStoryDirection:['routeId','objectId','expectedDocumentVersion'],selectStoryRevision:['routeId','objectId','revisionId','expectedDocumentVersion','carryReferences'],resumeStoryDirection:['routeId','objectId','branchId','expectedDocumentVersion'],forkStoryDraft:['routeId','objectId','revisionId','expectedDocumentVersion'],attachStoryDocument:['routeId','objectId','revisionId','expectedVersion'],createStoryDocument:['routeId','name','purpose','episodeId'],linkStoryPlan:['routeId','planId','kind','threadId'],linkStoryThread:['routeId','threadId']}[c.type];
  if(!fields)fail('INVALID_STORY_REQUEST');keys(c.payload,['homeBranchId',...fields],['homeBranchId',...fields]);const p=c.payload;
  for(const key of ['homeBranchId','routeId','objectId','planId','branchId','threadId','revisionId'])if(p[key]!==undefined&&p[key]!==null)id(p[key]);
  for(const key of ['expectedVersion','expectedDocumentVersion','expectedObjectVersion'])if(key in p)integer(p[key]);
  if('name' in p)name(p.name);if('expectedToken' in p&&!/^[a-f0-9]{64}$/.test(p.expectedToken))fail('INVALID_STORY_REQUEST');
  if('carryReferences' in p&&typeof p.carryReferences!=='boolean')fail('INVALID_STORY_REQUEST');
  if(c.type==='selectStoryRevision'&&p.revisionId===null)fail('INVALID_STORY_REQUEST');
  if(c.type==='createStoryDocument')validateCreationCommand({...c,type:'createDocument',payload:{name:p.name,purpose:p.purpose,episodeId:p.episodeId}});
  if(c.type==='linkStoryPlan'&&!['arrangement','single'].includes(p.kind))fail('INVALID_STORY_REQUEST');
  return hash(canonical(c));
}
export function validateStoryRouteQuery(q){
  const fields={storyRoutes:[],storyRoute:['routeId'],storyHistory:['routeId','objectId','offset','limit'],storyRevision:['objectId','revisionId'],storyDocument:['routeId','objectId','directionId','revisionId'],storyPlans:['routeId'],storyPlan:['planId'],storyThreads:['routeId']}[q.type];
  if(!fields)fail('INVALID_QUERY');keys(q,['projectId','type','homeBranchId',...fields],['projectId','type','homeBranchId',...fields],'INVALID_QUERY');
  for(const key of ['projectId','homeBranchId','routeId','objectId','revisionId','planId','directionId'])if(key in q&&!(q.type==='storyDocument'&&['revisionId','directionId'].includes(key)&&q[key]===null))id(q[key]);
  if(q.type==='storyHistory'&&(!Number.isSafeInteger(q.offset)||q.offset<0||!Number.isSafeInteger(q.limit)||q.limit<1||q.limit>100))fail('INVALID_QUERY');
}
function newDirection(db,c,author,r,objectId,sourceRevisionId,carryReferences=true,detached=false){
  let branchId;
  if(sourceRevisionId){
    branchId=executeDraft(db,{...c,type:'createDirection',payload:{homeBranchId:r.homeBranchId,objectId,sourceRevisionId,name:r.name+' · 另写'}},author).branchId;
    if(!carryReferences)db.prepare("UPDATE working_drafts SET source_inputs='[]' WHERE branch_id=? AND object_id=? AND actor_id=?").run(branchId,objectId,author.actorId);
  }else{
    branchId=newId();db.prepare("INSERT INTO branches VALUES (?,?,?,'[]',1)").run(branchId,r.name+' · 新稿',r.homeBranchId);
    db.prepare('INSERT INTO branch_objects VALUES (?,?,NULL,NULL,0,0,NULL,NULL)').run(branchId,objectId);
    db.prepare("INSERT INTO working_drafts(branch_id,object_id,base_revision_id,text,version,author,actor_id,source_inputs) VALUES (?,?,NULL,'',1,?,?,'[]')").run(branchId,objectId,canonical(author),author.actorId);
  }
  db.prepare('INSERT INTO story_route_directions VALUES (?,?,?,?)').run(r.routeId,objectId,branchId,sourceRevisionId);
  if(detached)db.prepare('DELETE FROM working_drafts WHERE branch_id=? AND object_id=? AND actor_id=?').run(branchId,objectId,author.actorId);
  else{db.prepare('UPDATE story_route_documents SET branch_id=?,revision_id=?,version=version+1 WHERE route_id=? AND object_id=?').run(branchId,sourceRevisionId,r.routeId,objectId);bump(db,r.routeId);}
  return {routeId:r.routeId,objectId,branchId,revisionId:sourceRevisionId,documentVersion:choice(db,{routeId:r.routeId,objectId}).version};
}
export function executeStoryRoute(db,c,author){
  if(!author)fail('TRUSTED_HUMAN_EDIT_REQUIRED');const p=c.payload,r=route(db,p.homeBranchId,p.routeId);
  if(c.type==='forkStoryRoute'){
    checkVersion(r.version,p.expectedVersion,'STORY_ROUTE_CONFLICT');const source=queryStoryRoute(db,{projectId:c.projectId,type:'storyRoute',homeBranchId:p.homeBranchId,routeId:p.routeId},author.actorId);
    if(source.token!==p.expectedToken)fail('STORY_ROUTE_CONFLICT');const routeId=newId();db.prepare('INSERT INTO story_routes VALUES (?,?,?,?,1,0)').run(routeId,p.homeBranchId,p.routeId,p.name.trim());
    for(const d of source.documents)db.prepare('INSERT INTO story_route_documents VALUES (?,?,?,NULL,1)').run(routeId,d.objectId,d.revisionId);
    return {routeId,name:p.name.trim(),version:1,parentRouteId:p.routeId,choices:source.documents.map(d=>({objectId:d.objectId,revisionId:d.revisionId}))};
  }
  if(c.type==='renameStoryRoute'){checkVersion(r.version,p.expectedVersion,'STORY_ROUTE_CONFLICT');db.prepare('UPDATE story_routes SET name=?,version=version+1 WHERE id=?').run(p.name.trim(),p.routeId);return route(db,p.homeBranchId,p.routeId);}
  if(c.type==='linkStoryThread'){
    const thread=db.prepare('SELECT * FROM discussion_threads WHERE id=?').get(p.threadId);if(!thread||thread.actor_id!==author.actorId||thread.branch_id!==r.homeBranchId)fail('STORY_THREAD_MISMATCH');
    const first=db.prepare('SELECT input FROM discussion_turns WHERE thread_id=? ORDER BY sequence LIMIT 1').get(p.threadId),origin=first&&JSON.parse(first.input).routeId;
    if(origin!==r.routeId)fail('STORY_THREAD_MISMATCH');
    const old=db.prepare('SELECT route_id FROM story_route_threads WHERE thread_id=?').get(p.threadId);if(old&&old.route_id!==p.routeId)fail('STORY_THREAD_MISMATCH');db.prepare('INSERT OR IGNORE INTO story_route_threads VALUES (?,?)').run(p.threadId,p.routeId);return {routeId:p.routeId,threadId:p.threadId};
  }
  if(c.type==='linkStoryPlan'){
    // Reserve route ownership before child documents/plan writes. A partial
    // organization can then never be started as an unscoped legacy plan.
    const old=db.prepare('SELECT * FROM story_route_plans WHERE plan_id=?').get(p.planId);
    const v=db.prepare('SELECT * FROM creation_plan_versions WHERE plan_id=? ORDER BY version DESC LIMIT 1').get(p.planId);if(v&&(!old||v.branch_id!==r.homeBranchId))fail('STORY_PLAN_MISMATCH');
    const targets=v?JSON.parse(v.payload).targets:[];for(const t of targets.filter(t=>t.role!=='basis'))if(!db.prepare('SELECT 1 FROM story_route_directions WHERE route_id=? AND object_id=? AND branch_id=?').get(p.routeId,t.objectId,t.branchId))fail('STORY_PLAN_TARGET_MISMATCH');
    if(p.threadId){const thread=db.prepare('SELECT t.actor_id,l.route_id FROM discussion_threads t JOIN story_route_threads l ON l.thread_id=t.id WHERE t.id=?').get(p.threadId);if(!thread||thread.actor_id!==author.actorId||thread.route_id!==p.routeId)fail('STORY_THREAD_MISMATCH');}
    if(old&&(old.route_id!==p.routeId||old.kind!==p.kind||old.thread_id!==p.threadId))fail('STORY_PLAN_MISMATCH');db.prepare('INSERT OR IGNORE INTO story_route_plans VALUES (?,?,?,?)').run(p.planId,p.routeId,p.kind,p.threadId);return {routeId:p.routeId,planId:p.planId,kind:p.kind,threadId:p.threadId};
  }
  if(c.type==='createStoryDocument'){
    const d=executeCreation(db,{...c,type:'createDocument',payload:{name:p.name,purpose:p.purpose,episodeId:p.episodeId}});
    db.prepare('INSERT INTO story_route_documents VALUES (?,?,NULL,NULL,1)').run(p.routeId,d.objectId);bump(db,p.routeId);return {...d,routeId:p.routeId,operator:author};
  }
  plainDocument(db,p.objectId);assertDocumentWritable(db,p.objectId);
  if(c.type==='attachStoryDocument'){
    checkVersion(r.version,p.expectedVersion,'STORY_ROUTE_CONFLICT');if(p.revisionId)revision(db,p.revisionId,p.objectId);
    if(db.prepare('SELECT 1 FROM story_route_documents WHERE route_id=? AND object_id=?').get(p.routeId,p.objectId))fail('STORY_DOCUMENT_EXISTS');
    db.prepare('INSERT INTO story_route_documents VALUES (?,?,?,NULL,1)').run(p.routeId,p.objectId,p.revisionId);bump(db,p.routeId);return {routeId:p.routeId,objectId:p.objectId,revisionId:p.revisionId,documentVersion:1};
  }
  const d=choice(db,p);
  if(c.type==='renameStoryDocument'){const object=plainDocument(db,p.objectId);checkVersion(object.version,p.expectedObjectVersion,'VERSION_CONFLICT');db.prepare('UPDATE objects SET name=?,version=version+1 WHERE id=?').run(p.name.trim(),p.objectId);return plainDocument(db,p.objectId);}
  checkVersion(d.version,p.expectedDocumentVersion,'STORY_DOCUMENT_CONFLICT');
  if(c.type==='ensureStoryDirection'){
    if(d.branch_id)return {routeId:p.routeId,objectId:p.objectId,branchId:d.branch_id,revisionId:chosenRevision(db,d),documentVersion:d.version};
    return newDirection(db,c,author,r,p.objectId,d.revision_id);
  }
  if(c.type==='selectStoryRevision'){revision(db,p.revisionId,p.objectId);return newDirection(db,c,author,r,p.objectId,p.revisionId,p.carryReferences);}
  if(c.type==='forkStoryDraft'){if(p.revisionId)revision(db,p.revisionId,p.objectId);return newDirection(db,c,author,r,p.objectId,p.revisionId,true,true);}
  if(c.type==='resumeStoryDirection'){
    let owned=db.prepare('SELECT source_revision_id FROM story_route_directions WHERE route_id=? AND object_id=? AND branch_id=?').get(p.routeId,p.objectId,p.branchId);
    if(!owned){owned=legacyDirection(db,r,p.objectId,p.branchId);if(!owned)fail('STORY_DIRECTION_MISMATCH');db.prepare('INSERT INTO story_route_directions VALUES (?,?,?,?)').run(r.routeId,p.objectId,p.branchId,owned.source_revision_id);}
    db.prepare('UPDATE story_route_documents SET branch_id=?,revision_id=?,version=version+1 WHERE route_id=? AND object_id=?').run(p.branchId,owned.source_revision_id,p.routeId,p.objectId);bump(db,p.routeId);return {routeId:p.routeId,objectId:p.objectId,branchId:p.branchId,documentVersion:d.version+1};
  }
  fail('INVALID_STORY_REQUEST');
}
export function storyRevisionLabel(db,projectId,objectId,revisionId){
  const named=revisionName(db,projectId,objectId,revisionId),ai=db.prepare('SELECT * FROM story_ai_origins WHERE revision_id=?').get(revisionId);
  if(!ai)return named;const from=ai.source_revision_id&&db.prepare('SELECT ordinal FROM story_ai_origins WHERE revision_id=?').get(ai.source_revision_id);
  const origin=from?'AI-'+from.ordinal:ai.source_revision_id?'第 '+revisionName(db,projectId,objectId,ai.source_revision_id).versionNumber+' 稿':'空白文稿';
  return {...named,aiOrdinal:ai.ordinal,sourceRevisionId:ai.source_revision_id,displayName:'基于'+origin+' · AI-'+ai.ordinal};
}
function metadata(db,projectId,revisionId){
  if(!revisionId)return null;const r=db.prepare('SELECT id AS revisionId,object_id AS objectId,branch_id AS branchId,content_hash AS contentHash,parents,inputs,author FROM revisions WHERE id=?').get(revisionId);if(!r)fail('REVISION_NOT_FOUND');
  const {parents,inputs,author,...fields}=r;return {...fields,parentRevisionIds:JSON.parse(parents),inputs:JSON.parse(inputs),author:JSON.parse(author),...storyRevisionLabel(db,projectId,r.objectId,revisionId)};
}
export function queryStoryRoute(db,q,actorId){
  branch(db,q.homeBranchId);
  if(q.type==='storyRoutes')return {routes:db.prepare('SELECT * FROM story_routes WHERE home_branch_id=? ORDER BY is_default DESC,rowid').all(q.homeBranchId).map(decodeRoute)};
  if(q.type==='storyPlan'){const row=db.prepare('SELECT p.route_id AS routeId,p.plan_id AS planId,p.kind,p.thread_id AS threadId,r.home_branch_id FROM story_route_plans p JOIN story_routes r ON r.id=p.route_id WHERE p.plan_id=?').get(q.planId);if(row&&row.home_branch_id!==q.homeBranchId)fail('STORY_PLAN_MISMATCH');if(!row)return null;const {home_branch_id,...link}=row;return link;}
  if(q.type==='storyRevision'){plainDocument(db,q.objectId);return {...revision(db,q.revisionId,q.objectId),...storyRevisionLabel(db,q.projectId,q.objectId,q.revisionId)};}
  const r=route(db,q.homeBranchId,q.routeId);
  if(q.type==='storyPlans')return db.prepare('SELECT plan_id AS planId,kind,thread_id AS threadId FROM story_route_plans WHERE route_id=? ORDER BY rowid').all(q.routeId).map(x=>({...x}));
  if(q.type==='storyThreads')return db.prepare('SELECT l.thread_id AS threadId FROM story_route_threads l JOIN discussion_threads t ON t.id=l.thread_id WHERE l.route_id=? AND t.actor_id=? ORDER BY t.rowid').all(q.routeId,actorId??'').map(x=>({...x}));
  if(q.type==='storyDocument'){
    plainDocument(db,q.objectId);const selected=choice(db,q),selectedRevision=chosenRevision(db,selected),directionId=q.directionId??selected.branch_id;
    if(directionId&&!routeOwnsDirection(db,r,q.objectId,directionId))fail('STORY_DIRECTION_MISMATCH');
    const all=queryDirections(db,q.homeBranchId,q.objectId,actorId,{bodyBranchId:directionId??null}).filter(d=>routeOwnsDirection(db,r,q.objectId,d.branchId));
    const path=directionId?all.find(d=>d.branchId===directionId):{branchId:null,name:r.name,head:selectedRevision,sourceRevisionId:selectedRevision,draft:null,drafts:[]};
    if(!path)fail('STORY_DIRECTION_MISMATCH');
    const actual=q.revisionId??path.head,formal=state(db,q.homeBranchId,q.objectId),ids=[...new Set([actual,path.head,formal.selection].filter(Boolean))];
    const revisions=ids.map(id=>({...revision(db,id,q.objectId),...storyRevisionLabel(db,q.projectId,q.objectId,id)}));
    const refs=[...new Map([...revisions.flatMap(x=>x.inputs),...(path.draft?.inputs??[])].map(i=>[i.revisionId,i])).values()];
    const document=queryCreation(db,{projectId:q.projectId,type:'document',objectId:q.objectId}),project=db.prepare('SELECT id AS projectId,name,version FROM projects WHERE singleton=1').get();
    return {project:{...project},document:{...document,...(documentIsTrashed(db,q.objectId)?{trashed:true}:{})},episode:document.episodeId?queryCreation(db,{projectId:q.projectId,type:'episode',objectId:document.episodeId}):null,branch:branch(db,q.homeBranchId),state:formal,directions:directionId?all:[path,...all.map(d=>({...d,draft:null,drafts:[]}))],conflicts:queryConflicts(db,q.objectId,actorId),revisions,revisionSources:refs.map(i=>({objectId:i.objectId,...storyRevisionLabel(db,q.projectId,i.objectId,i.revisionId)})),reviews:queryRevision(db,{projectId:q.projectId,type:'reviewHistory',branchId:q.homeBranchId,objectId:q.objectId}),selections:queryRevision(db,{projectId:q.projectId,type:'selectionHistory',branchId:q.homeBranchId,objectId:q.objectId}),story:{route:r,documentVersion:selected.version,branchId:directionId,revisionId:actual,inherited:!directionId}};
  }
  if(q.type==='storyRoute'){
    const trashed=new Set(trashedDocumentIds(db)),documents=[];for(const d of db.prepare('SELECT * FROM story_route_documents WHERE route_id=? ORDER BY rowid').all(q.routeId)){
      let object;try{object=plainDocument(db,d.object_id);}catch(e){if(e.code==='STORY_DOCUMENT_REQUIRED')continue;throw e;}
      const revisionId=chosenRevision(db,d),draft=d.branch_id&&actorId&&db.prepare('SELECT version,base_revision_id FROM working_drafts WHERE branch_id=? AND object_id=? AND actor_id=?').get(d.branch_id,d.object_id,actorId);
      documents.push({...object,routeVersion:d.version,branchId:d.branch_id,revisionId,revision:revisionId?storyRevisionLabel(db,q.projectId,d.object_id,revisionId):null,hasDraft:!!draft,draftVersion:draft?.version??0,state:state(db,q.homeBranchId,d.object_id),inputs:revisionId?JSON.parse(db.prepare('SELECT inputs FROM revisions WHERE id=?').get(revisionId).inputs):[],trashed:trashed.has(d.object_id)});
    }
    return {...r,documents,token:hash(canonical(documents.map(d=>({objectId:d.objectId,branchId:d.branchId,revisionId:d.revisionId,routeVersion:d.routeVersion,trashed:d.trashed}))))};
  }
  plainDocument(db,q.objectId);choice(db,q);
  const revisions=db.prepare('SELECT revision_id FROM revision_names WHERE object_id=? ORDER BY version_number DESC LIMIT ? OFFSET ?').all(q.objectId,q.limit,q.offset).map(x=>metadata(db,q.projectId,x.revision_id));
  const directions=db.prepare('SELECT d.*,b.name FROM story_route_directions d JOIN branches b ON b.id=d.branch_id WHERE d.route_id=? AND d.object_id=? ORDER BY d.rowid DESC').all(q.routeId,q.objectId).map(d=>{const draft=actorId&&db.prepare('SELECT version,base_revision_id FROM working_drafts WHERE branch_id=? AND object_id=? AND actor_id=?').get(d.branch_id,d.object_id,actorId);return {branchId:d.branch_id,name:d.name,sourceRevisionId:d.source_revision_id,head:state(db,d.branch_id,d.object_id).head,hasDraft:!!draft,draftVersion:draft?.version??0};});
  if(r.isDefault)for(const d of db.prepare('SELECT d.*,b.name FROM creative_directions d JOIN branches b ON b.id=d.branch_id WHERE d.home_branch_id=? AND d.object_id=? AND NOT EXISTS (SELECT 1 FROM story_route_directions s WHERE s.branch_id=d.branch_id AND s.object_id=d.object_id) ORDER BY d.rowid DESC').all(r.homeBranchId,q.objectId)){
    const draft=actorId&&db.prepare('SELECT version FROM working_drafts WHERE branch_id=? AND object_id=? AND actor_id=?').get(d.branch_id,d.object_id,actorId);
    directions.push({branchId:d.branch_id,name:d.name,sourceRevisionId:d.source_revision_id,head:state(db,d.branch_id,d.object_id).head,hasDraft:!!draft,draftVersion:draft?.version??0});
  }
  return {routeId:r.routeId,objectId:q.objectId,revisions,directions,offset:q.offset,total:db.prepare('SELECT count(*) AS n FROM revisions WHERE object_id=?').get(q.objectId).n};
}
export function registerStoryCandidate(db,candidateId){
  if(db.prepare('SELECT 1 FROM story_ai_origins WHERE candidate_id=?').get(candidateId))return;
  const row=db.prepare('SELECT payload FROM agent_candidates WHERE id=?').get(candidateId);if(!row)return;const c=JSON.parse(row.payload),b=c.binding;if(!b)return;
  const source=b.expectedHead??null;if(source&&!db.prepare('SELECT 1 FROM revisions WHERE id=? AND object_id=?').get(source,b.documentId))fail('REVISION_OBJECT_MISMATCH');
  const ordinal=db.prepare('SELECT COALESCE(max(ordinal),0)+1 AS n FROM story_ai_origins WHERE object_id=?').get(b.documentId).n;
  db.prepare('INSERT INTO story_ai_origins VALUES (?,?,?,?,?)').run(candidateId,b.documentId,source,c.revisionId??null,ordinal);
}

export function assertStoryPlanTargets(db,planId){
  const link=db.prepare('SELECT p.route_id,r.home_branch_id FROM story_route_plans p JOIN story_routes r ON r.id=p.route_id WHERE p.plan_id=?').get(planId);
  const v=db.prepare('SELECT branch_id,payload FROM creation_plan_versions WHERE plan_id=? ORDER BY version DESC LIMIT 1').get(planId);
  if(!link){
    if(v)for(const t of JSON.parse(v.payload).targets.filter(t=>t.role!=='basis'))if(db.prepare('SELECT 1 FROM story_route_directions d JOIN story_routes r ON r.id=d.route_id WHERE d.object_id=? AND d.branch_id=? AND (r.is_default=0 OR r.home_branch_id<>?)').get(t.objectId,t.branchId,v.branch_id))fail('STORY_PLAN_TARGET_MISMATCH');
    return;
  }
  if(!v||v.branch_id!==link.home_branch_id)fail('STORY_PLAN_MISMATCH');
  for(const t of JSON.parse(v.payload).targets.filter(t=>t.role!=='basis'))if(!db.prepare('SELECT 1 FROM story_route_directions WHERE route_id=? AND object_id=? AND branch_id=?').get(link.route_id,t.objectId,t.branchId))fail('STORY_PLAN_TARGET_MISMATCH');
}

// Rebuild associations and choices from original receipts. Defaults are the
// one eventless migration seed; later route mutations must have event evidence.
function validateStoryEventRelations(rows,projectId,routes,document,reference,bad){
  const events=[...rows.events].sort((a,b)=>a.sequence-b.sequence).map(e=>({...e,value:JSON.parse(e.result)}));
  const receipts=new Map(rows.receipts.map(r=>[r.command_id,r])),expectedRoutes=new Map(),documents=new Map(),directions=new Map(),owners=new Map(),plans=new Map(),threads=new Map();
  const documentKey=(r,o)=>r+'/'+o,directionKey=(r,o,b)=>r+'/'+o+'/'+b;
  const commandMatches=(e,payload,actorId=null)=>{
    const fingerprint=hash(canonical({projectId,commandId:e.command_id,type:e.type,expectedVersion:null,payload}));
    return (rows.review_members??[]).some(m=>(!actorId||m.actor_id===actorId)&&receipts.get(e.command_id)?.fingerprint===hash(canonical({fingerprint,actorId:m.actor_id,mode:'human-edit'})));
  };
  const addDirection=(routeId,objectId,branchId,sourceRevisionId)=>{
    const key=directionKey(routeId,objectId,branchId),owner=owners.get(objectId+'/'+branchId),value={route_id:routeId,object_id:objectId,branch_id:branchId,source_revision_id:sourceRevisionId};
    if(owner&&owner!==routeId||directions.has(key)&&canonical(directions.get(key))!==canonical(value))bad();
    directions.set(key,value);owners.set(objectId+'/'+branchId,routeId);return value;
  };
  const addDocument=(routeId,objectId,revisionId,branchId=null)=>{
    const key=documentKey(routeId,objectId);if(documents.has(key)||!document(objectId)||!reference(revisionId,objectId))bad();
    documents.set(key,{route_id:routeId,object_id:objectId,revision_id:revisionId,branch_id:branchId,version:1});
  };
  const storyEvents=events.filter(e=>storyRouteCommands.includes(e.type)),storyCreated=new Map(storyEvents.filter(e=>e.type==='createStoryDocument').map(e=>[e.value.objectId,e]));
  const branchCreated=new Map(events.filter(e=>e.type==='createBranch').map(e=>[e.value.branchId,e.sequence]));
  const childBranches=new Set(storyEvents.filter(e=>['ensureStoryDirection','selectStoryRevision','forkStoryDraft'].includes(e.type)&&e.value.branchId!==routes.get(e.value.routeId)?.home_branch_id).map(e=>e.value.branchId));
  const defaultHomes=new Set([...routes.values()].filter(r=>r.is_default).map(r=>r.home_branch_id));
  for(const b of rows.branches)if(!(rows.creative_directions??[]).some(d=>d.branch_id===b.id)&&!childBranches.has(b.id)&&!defaultHomes.has(b.id))bad();
  for(const r of routes.values())if(r.is_default){
    if((rows.creative_directions??[]).some(d=>d.branch_id===r.home_branch_id)||childBranches.has(r.home_branch_id))bad();
    expectedRoutes.set(r.id,{id:r.id,home_branch_id:r.home_branch_id,parent_route_id:null,name:'原故事',version:1,is_default:1});
    for(const o of rows.objects.filter(o=>document(o.id)&&!productionTables.some(table=>(rows[table]??[]).some(d=>d.object_id===o.id)))){
      const created=storyCreated.get(o.id),explicit=storyEvents.some(e=>['createStoryDocument','attachStoryDocument'].includes(e.type)&&e.value.routeId===r.id&&e.value.objectId===o.id);
      // A newly created home or later legacy import also registers all extant
      // manuscripts. It does not replace a choice already explicitly attached.
      const registered=!created||branchCreated.get(r.home_branch_id)>created.sequence||events.some(e=>e.type==='importLegacy'&&e.sequence>created.sequence);
      if(registered){if(!explicit)addDocument(r.id,o.id,null,r.home_branch_id);addDirection(r.id,o.id,r.home_branch_id,null);}
    }
  }
  for(const thread of rows.discussion_threads??[]){
    const first=(rows.discussion_turns??[]).filter(t=>t.thread_id===thread.id).sort((a,b)=>a.sequence-b.sequence)[0],input=first&&JSON.parse(first.input);
    if(input?.routeId!==undefined){if(!routes.has(input.routeId)||routes.get(input.routeId).home_branch_id!==thread.branch_id||first.fingerprint!==hash(canonical({input,actorId:thread.actor_id})))bad();threads.set(thread.id,{thread_id:thread.id,route_id:input.routeId});}
  }
  for(const e of storyEvents){
    if(receipts.get(e.command_id)?.result!==e.result)bad();const v=e.value;
    if(e.type==='renameStoryDocument'){if(!document(v.objectId))bad();continue;}
    if(e.type==='forkStoryRoute'){
      const parent=expectedRoutes.get(v.parentRouteId);if(!parent||expectedRoutes.has(v.routeId)||v.version!==1||!Array.isArray(v.choices))bad();
      expectedRoutes.set(v.routeId,{id:v.routeId,home_branch_id:parent.home_branch_id,parent_route_id:v.parentRouteId,name:v.name,version:1,is_default:0});
      for(const d of v.choices)addDocument(v.routeId,d.objectId,d.revisionId);continue;
    }
    const r=expectedRoutes.get(v.routeId);if(!r)bad();const scope={homeBranchId:r.home_branch_id,routeId:r.id};
    if(e.type==='renameStoryRoute'){
      if(v.version!==r.version+1||v.homeBranchId!==r.home_branch_id||v.parentRouteId!==r.parent_route_id||v.isDefault!==!!r.is_default)bad();r.name=v.name;r.version=v.version;continue;
    }
    if(e.type==='linkStoryPlan'){
      const actual=rows.story_route_plans.find(l=>l.plan_id===v.planId);if(!actual||actual.route_id!==r.id||Object.hasOwn(v,'kind')&&v.kind!==actual.kind||Object.hasOwn(v,'threadId')&&v.threadId!==actual.thread_id)bad();
      if(!commandMatches(e,{...scope,planId:v.planId,kind:actual.kind,threadId:actual.thread_id}))bad();
      if(!plans.has(v.planId)&&(rows.creation_plan_versions??[]).some(p=>p.plan_id===v.planId&&events.find(x=>x.command_id===p.id)?.sequence<e.sequence))bad();
      if(plans.has(v.planId)&&canonical(plans.get(v.planId))!==canonical(actual))bad();plans.set(v.planId,{...actual});continue;
    }
    if(e.type==='linkStoryThread'){
      const t=(rows.discussion_threads??[]).find(t=>t.id===v.threadId),first=(rows.discussion_turns??[]).find(x=>x.thread_id===v.threadId&&x.sequence===1);
      if(!t||!first||JSON.parse(first.input).routeId!==r.id||!commandMatches(e,{...scope,threadId:v.threadId},t.actor_id))bad();
      const link={thread_id:v.threadId,route_id:r.id};if(threads.has(v.threadId)&&canonical(threads.get(v.threadId))!==canonical(link))bad();threads.set(v.threadId,link);continue;
    }
    if(e.type==='createStoryDocument'){addDocument(r.id,v.objectId,null);r.version++;continue;}
    if(e.type==='attachStoryDocument'){
      const candidates=Object.hasOwn(v,'revisionId')?[v.revisionId]:[null,...rows.revisions.filter(x=>x.object_id===v.objectId).map(x=>x.id)];
      const source=candidates.filter(revisionId=>commandMatches(e,{...scope,objectId:v.objectId,revisionId,expectedVersion:r.version}));
      if(source.length!==1||v.documentVersion!==1)bad();addDocument(r.id,v.objectId,source[0]);r.version++;continue;
    }
    const d=documents.get(documentKey(r.id,v.objectId));if(!d)bad();const priorVersion=d.version;
    if(e.type==='ensureStoryDirection'&&d.branch_id){
      if(v.branchId!==d.branch_id||v.documentVersion!==d.version||!reference(v.revisionId,v.objectId)||!commandMatches(e,{...scope,objectId:v.objectId,expectedDocumentVersion:d.version}))bad();continue;
    }
    if(['ensureStoryDirection','selectStoryRevision','forkStoryDraft'].includes(e.type)){
      if(!reference(v.revisionId,v.objectId)||owners.has(v.objectId+'/'+v.branchId))bad();
      const payload={...scope,objectId:v.objectId,expectedDocumentVersion:priorVersion};
      if(e.type==='ensureStoryDirection'){if(v.revisionId!==d.revision_id||!commandMatches(e,payload))bad();}
      else if(e.type==='forkStoryDraft'){if(!commandMatches(e,{...payload,revisionId:v.revisionId}))bad();}
      else if(![true,false].some(carryReferences=>commandMatches(e,{...payload,revisionId:v.revisionId,carryReferences})))bad();
      addDirection(r.id,v.objectId,v.branchId,v.revisionId);
      if(e.type!=='forkStoryDraft'){d.branch_id=v.branchId;d.revision_id=v.revisionId;d.version++;r.version++;}
    }else if(e.type==='resumeStoryDirection'){
      let owned=directions.get(directionKey(r.id,v.objectId,v.branchId));
      if(!owned){
        const legacy=(rows.creative_directions??[]).find(x=>x.home_branch_id===r.home_branch_id&&x.object_id===v.objectId&&x.branch_id===v.branchId);
        if(!r.is_default||!legacy||owners.has(v.objectId+'/'+v.branchId)||!events.some(x=>x.type==='createDirection'&&x.value.branchId===v.branchId&&x.value.objectId===v.objectId&&x.value.sourceRevisionId===legacy.source_revision_id))bad();
        owned=addDirection(r.id,v.objectId,v.branchId,legacy.source_revision_id);
      }
      if(!commandMatches(e,{...scope,objectId:v.objectId,branchId:v.branchId,expectedDocumentVersion:priorVersion}))bad();
      d.branch_id=v.branchId;d.revision_id=owned.source_revision_id;d.version++;r.version++;
    }else bad();
    if(v.documentVersion!==d.version)bad();
  }
  const matches=(actual,expected)=>canonical([...actual].sort((a,b)=>canonical(a).localeCompare(canonical(b),'en')))===canonical([...expected].sort((a,b)=>canonical(a).localeCompare(canonical(b),'en')));
  for(const [actual,expected] of [[rows.story_routes,expectedRoutes.values()],[rows.story_route_documents,documents.values()],[rows.story_route_directions,directions.values()],[rows.story_route_plans,plans.values()],[rows.story_route_threads,threads.values()]])if(!matches(actual,expected))bad();
  for(const v of rows.creation_plan_versions??[])if(!plans.has(v.plan_id))for(const t of JSON.parse(v.payload).targets.filter(t=>t.role!=='basis')){
    const owner=owners.get(t.objectId+'/'+t.branchId),r=owner&&expectedRoutes.get(owner);if(r&&(!r.is_default||r.home_branch_id!==v.branch_id))bad();
  }
}

// Backup oracle uses serialized rows, not the production query/realizer.
export function validateStoryRouteFacts(rows,projectId){
  if(!rows.story_routes)return;const bad=()=>fail('BACKUP_STORY_RELATION_MISMATCH');
  const routes=new Map(rows.story_routes.map(r=>[r.id,r])),objects=new Map(rows.objects.map(r=>[r.id,r])),branches=new Map(rows.branches.map(r=>[r.id,r])),revisions=new Map(rows.revisions.map(r=>[r.id,r]));
  const document=x=>objects.get(x)?.kind==='Document'&&objects.get(x)?.project_id===projectId;
  const reference=(value,objectId)=>value===null||revisions.get(value)?.object_id===objectId;
  const owned=(routeId,objectId,branchId)=>rows.story_route_directions.find(d=>d.route_id===routeId&&d.object_id===objectId&&d.branch_id===branchId);
  const defaults=new Set();for(const r of routes.values()){
    id(r.id,'BACKUP_STORY_RELATION_MISMATCH');if(!branches.has(r.home_branch_id)||typeof r.name!=='string'||!r.name.trim()||!Number.isSafeInteger(r.version)||r.version<1||![0,1].includes(r.is_default))bad();
    if(r.is_default){if(r.parent_route_id!==null||defaults.has(r.home_branch_id))bad();defaults.add(r.home_branch_id);}
    else if(!routes.has(r.parent_route_id)||routes.get(r.parent_route_id).home_branch_id!==r.home_branch_id)bad();
    const seen=new Set([r.id]);for(let p=r.parent_route_id;p;){if(seen.has(p)||!routes.has(p))bad();seen.add(p);p=routes.get(p).parent_route_id;}
  }
  validateStoryEventRelations(rows,projectId,routes,document,reference,bad);
  const directionKeys=new Set();for(const d of rows.story_route_directions){
    const r=routes.get(d.route_id),b=branches.get(d.branch_id),key=d.object_id+'/'+d.branch_id;if(!r||!b||!document(d.object_id)||!reference(d.source_revision_id,d.object_id)||directionKeys.has(key))bad();directionKeys.add(key);
    if(d.branch_id===r.home_branch_id){if(!r.is_default||d.source_revision_id!==null)bad();}
    else{
      if(b.parent_id!==r.home_branch_id)bad();
      const legacy=rows.creative_directions.find(x=>x.branch_id===d.branch_id);
      if(d.source_revision_id&&(!legacy||legacy.home_branch_id!==r.home_branch_id||legacy.object_id!==d.object_id||legacy.source_revision_id!==d.source_revision_id))bad();
      if(!rows.events.some(e=>storyRouteCommands.includes(e.type)&&(()=>{const v=JSON.parse(e.result);return v.routeId===r.id&&v.objectId===d.object_id&&v.branchId===d.branch_id;})()))bad();
    }
  }
  const choiceKeys=new Set();for(const d of rows.story_route_documents){
    const r=routes.get(d.route_id),key=d.route_id+'/'+d.object_id;if(!r||!document(d.object_id)||!reference(d.revision_id,d.object_id)||!Number.isSafeInteger(d.version)||d.version<1||choiceKeys.has(key))bad();choiceKeys.add(key);
    if(d.branch_id&&!owned(d.route_id,d.object_id,d.branch_id))bad();
    if(!r.is_default){
      const created=rows.events.map(e=>({type:e.type,...JSON.parse(e.result)})).find(e=>e.type==='forkStoryRoute'&&e.routeId===r.id);
      if(!created||created.parentRouteId!==r.parent_route_id)bad();
      const start=created.choices?.find(x=>x.objectId===d.object_id),added=rows.events.some(e=>['attachStoryDocument','createStoryDocument'].includes(e.type)&&(()=>{const v=JSON.parse(e.result);return v.routeId===r.id&&v.objectId===d.object_id;})());
      if(!start&&!added)bad();if(d.branch_id===null&&start&&d.revision_id!==start.revisionId)bad();
    }
  }
  for(const l of rows.story_route_threads){const r=routes.get(l.route_id),t=rows.discussion_threads.find(t=>t.id===l.thread_id);if(!r||!t||t.project_id!==projectId||t.branch_id!==r.home_branch_id)bad();}
  for(const l of rows.story_route_plans){
    const r=routes.get(l.route_id),versions=rows.creation_plan_versions.filter(v=>v.plan_id===l.plan_id);if(!r||!['single','arrangement'].includes(l.kind))bad();
    if(!rows.events.some(e=>e.type==='linkStoryPlan'&&(()=>{const value=JSON.parse(e.result);return value.routeId===l.route_id&&value.planId===l.plan_id;})()))bad();
    for(const v of versions){if(v.branch_id!==r.home_branch_id)bad();for(const t of JSON.parse(v.payload).targets.filter(t=>t.role!=='basis'))if(!owned(r.id,t.objectId,t.branchId))bad();}
    if(l.thread_id&&!rows.story_route_threads.some(t=>t.thread_id===l.thread_id&&t.route_id===l.route_id))bad();
  }
  const sequences=new Map(),seen=new Set();if(rows.story_ai_origins.length!==rows.agent_candidates.length)bad();
  for(const a of rows.story_ai_origins){
    const raw=rows.agent_candidates.find(c=>c.id===a.candidate_id),c=raw&&JSON.parse(raw.payload),b=c?.binding;
    if(!b||seen.has(a.candidate_id)||a.object_id!==b.documentId||a.source_revision_id!==(b.expectedHead??null)||a.revision_id!==(c.revisionId??null)||!reference(a.source_revision_id,a.object_id)||!reference(a.revision_id,a.object_id)||!Number.isSafeInteger(a.ordinal)||a.ordinal<1)bad();seen.add(a.candidate_id);
    const xs=sequences.get(a.object_id)??[];xs.push(a.ordinal);sequences.set(a.object_id,xs);
  }
  for(const xs of sequences.values())if(xs.sort((a,b)=>a-b).some((n,i)=>n!==i+1))bad();
}
