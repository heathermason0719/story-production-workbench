import { canonical, fail, hash, id, keys, name, newId } from './contracts.mjs';
import { readContent } from './content-store.mjs';
import { memberAuthor,authorizeMemberAction } from './review.mjs';

const error='DISCUSSION_INVALID_REQUEST';
const statuses=['prepared','submitted','running','completed','failed','interrupted','unknown','cancel_requested'];
const terminal=new Set(['completed','failed','interrupted']);
const registrations=['av_documents','image_targets','local_image_targets','video_targets','audio_targets','local_audio_targets','edit_documents','reused_media_targets'];
const selectionFields=['accountId','accountHash','cliVersion','executableHash','codeModeHostHash','model','reasoningEffort'];
const inputFields=['projectId','branchId','objectId','commandId','threadId','expectedLastTurnId','selection','instruction','materials'];
const scopeFields=['projectId','branchId','objectId'];
const digestPattern=/^[a-f0-9]{64}$/;
const exact=(value,fields,code=error)=>keys(value,fields,fields,code);
const same=(a,b)=>canonical(a)===canonical(b);
const nullableId=(value,code=error)=>{if(value!==null)id(value,code);};
function boundedText(value,max,code=error,empty=false) {
  if(typeof value!=='string'||(!empty&&!value.trim())||Buffer.byteLength(value)>max)fail(code);
}
function nativeId(value) {
  if(typeof value!=='string'||!value.trim()||value.length>200||/\p{Cc}/u.test(value))fail(error);
}
function selection(value) {
  exact(value,selectionFields);
  for(const field of ['accountId','cliVersion','model','reasoningEffort'])name(value[field],error);
  for(const field of ['accountHash','executableHash','codeModeHostHash'])if(typeof value[field]!=='string'||!digestPattern.test(value[field]))fail(error);
}
function scope(value) {
  id(value.projectId,error);id(value.branchId,error);nullableId(value.objectId);if(value.routeId!==undefined)id(value.routeId,error);
}
function validatePrepare(value) {
  keys(value,[...inputFields,'replyReference','routeId'],inputFields,error);scope(value);id(value.commandId,error);nullableId(value.threadId);nullableId(value.expectedLastTurnId);selection(value.selection);
  if(value.threadId===null&&value.expectedLastTurnId!==null)fail(error);
  if(Object.hasOwn(value,'replyReference')){exact(value.replyReference,['threadId','turnId']);id(value.replyReference.threadId,error);id(value.replyReference.turnId,error);}
  boundedText(value.instruction,8192);
  if(!Array.isArray(value.materials)||value.materials.length>100)fail(error);
  for(const material of value.materials){exact(material,['documentId','revisionId']);id(material.documentId,error);id(material.revisionId,error);}
}
export function validateDiscussionRequest(operation,value) {
  if(operation==='prepare'||operation==='replay')return validatePrepare(value);
  if(operation==='list'||operation==='read') {
    const fields=[...scopeFields,...(operation==='read'?['threadId']:[])];keys(value,[...fields,'routeId'],fields,error);scope(value);if(operation==='read')id(value.threadId,error);return;
  }
  exact(value,['projectId','threadId','turnId',...(operation==='observe'?['patch']:[])]);
  for(const field of ['projectId','threadId','turnId'])id(value[field],error);
  if(operation!=='observe')return;
  keys(value.patch,['status','nativeThreadId','nativeTurnId','assistantText','diagnostic'],[],error);
  if(Object.keys(value.patch).length===0)fail(error);
  const p=value.patch;
  if(Object.hasOwn(p,'status')&&!statuses.includes(p.status))fail(error);
  for(const field of ['nativeThreadId','nativeTurnId'])if(Object.hasOwn(p,field))nativeId(p[field]);
  if(Object.hasOwn(p,'assistantText'))boundedText(p.assistantText,65536,'DISCUSSION_OUTPUT_LIMIT',true);
  if(Object.hasOwn(p,'diagnostic')&&p.diagnostic!==null)boundedText(p.diagnostic,8192,error,true);
}

export const discussionSchema=`
CREATE TABLE discussion_threads(
  id TEXT PRIMARY KEY,project_id TEXT NOT NULL REFERENCES projects(id),branch_id TEXT NOT NULL REFERENCES branches(id),
  object_id TEXT REFERENCES objects(id),actor_id TEXT NOT NULL REFERENCES review_members(actor_id),selection TEXT NOT NULL,
  native_thread_id TEXT,last_turn_id TEXT NOT NULL REFERENCES discussion_turns(id) DEFERRABLE INITIALLY DEFERRED,
  created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL CHECK(updated_at>=created_at)
) STRICT;
CREATE TABLE discussion_turns(
  id TEXT PRIMARY KEY,thread_id TEXT NOT NULL REFERENCES discussion_threads(id),sequence INTEGER NOT NULL CHECK(sequence>0),
  input TEXT NOT NULL,fingerprint TEXT NOT NULL,snapshot TEXT NOT NULL,preparation_result TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('prepared','submitted','running','completed','failed','interrupted','unknown','cancel_requested')),
  native_turn_id TEXT,assistant_text TEXT NOT NULL,diagnostic TEXT,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL CHECK(updated_at>=created_at),
  UNIQUE(thread_id,sequence)
) STRICT;
CREATE UNIQUE INDEX discussion_one_pending ON discussion_turns(thread_id) WHERE status NOT IN ('completed','failed','interrupted');
CREATE INDEX discussion_owner_scope ON discussion_threads(actor_id,branch_id,object_id,created_at);
CREATE TRIGGER immutable_discussion_thread_identity BEFORE UPDATE OF id,project_id,branch_id,object_id,actor_id,selection,created_at ON discussion_threads BEGIN SELECT RAISE(ABORT,'immutable discussion thread identity'); END;
CREATE TRIGGER immutable_discussion_turn_input BEFORE UPDATE OF id,thread_id,sequence,input,fingerprint,snapshot,preparation_result,created_at ON discussion_turns BEGIN SELECT RAISE(ABORT,'immutable discussion input'); END;
CREATE TRIGGER immutable_discussion_final BEFORE UPDATE OF status,assistant_text ON discussion_turns WHEN OLD.status IN ('completed','failed','interrupted') AND (NEW.status<>OLD.status OR NEW.assistant_text<>OLD.assistant_text) BEGIN SELECT RAISE(ABORT,'immutable discussion final'); END;
CREATE TRIGGER immutable_discussion_thread_delete BEFORE DELETE ON discussion_threads BEGIN SELECT RAISE(ABORT,'immutable discussion thread'); END;
CREATE TRIGGER immutable_discussion_turn_delete BEFORE DELETE ON discussion_turns BEGIN SELECT RAISE(ABORT,'immutable discussion turn'); END;
PRAGMA user_version=19;`;

function document(db,projectId,objectId) {
  const d=db.prepare("SELECT id,name,version FROM objects WHERE id=? AND project_id=? AND kind='Document'").get(objectId,projectId);
  if(!d)fail('DOCUMENT_NOT_FOUND');
  for(const table of registrations)if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table)&&db.prepare(`SELECT 1 FROM ${table} WHERE object_id=?`).get(objectId))fail('DISCUSSION_STORY_DOCUMENT_REQUIRED');
  return {...d};
}
function checkedScope(db,value) {
  const project=db.prepare('SELECT id,name,version FROM projects WHERE id=?').get(value.projectId);
  if(!project)fail('PROJECT_NOT_FOUND');
  const branch=db.prepare('SELECT id,name,version FROM branches WHERE id=?').get(value.branchId);
  if(!branch)fail('BRANCH_NOT_FOUND');
  checkedRoute(db,value);
  return {project:{...project},branch:{...branch},object:value.objectId===null?null:document(db,value.projectId,value.objectId)};
}
const hasRoutes=db=>!!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='story_route_threads'").get();
function checkedRoute(db,value){
  if(value.routeId===undefined)return null;
  const route=hasRoutes(db)&&db.prepare('SELECT id,home_branch_id,is_default FROM story_routes WHERE id=? AND home_branch_id=?').get(value.routeId,value.branchId);
  if(!route||value.objectId!==null&&!db.prepare('SELECT 1 FROM story_route_documents WHERE route_id=? AND object_id=?').get(value.routeId,value.objectId))fail('DISCUSSION_ROUTE_MISMATCH');
  return route;
}
function routeVisible(db,value,threadId){
  const requested=checkedRoute(db,value),link=hasRoutes(db)&&db.prepare('SELECT r.id,r.home_branch_id,r.is_default FROM story_route_threads l JOIN story_routes r ON r.id=l.route_id WHERE l.thread_id=?').get(threadId);
  if(link)return link.home_branch_id===value.branchId&&(requested?link.id===requested.id:!!link.is_default);
  return !requested||!!requested.is_default;
}
function author(db,sessionToken) {
  if(typeof sessionToken!=='string'||!/^[a-f0-9]{64}$/.test(sessionToken))fail('INVALID_MEMBER_SESSION');
  return memberAuthor(db,sessionToken);
}
function threadRow(db,threadId) {
  const row=db.prepare('SELECT * FROM discussion_threads WHERE id=?').get(threadId);if(!row)fail('DISCUSSION_NOT_FOUND');return row;
}
function turnRow(db,threadId,turnId) {
  const row=db.prepare('SELECT * FROM discussion_turns WHERE id=? AND thread_id=?').get(turnId,threadId);if(!row)fail('DISCUSSION_NOT_FOUND');return row;
}
function publicThread(row) {
  return {threadId:row.id,projectId:row.project_id,branchId:row.branch_id,objectId:row.object_id,actorId:row.actor_id,selection:JSON.parse(row.selection),nativeThreadId:row.native_thread_id,lastTurnId:row.last_turn_id,createdAt:row.created_at,updatedAt:row.updated_at};
}
function publicTurn(row) {
  const input=JSON.parse(row.input);
  return {turnId:row.id,threadId:row.thread_id,sequence:row.sequence,instruction:input.instruction,materials:input.materials,...(input.replyReference?{replyReference:input.replyReference}:{}),snapshot:JSON.parse(row.snapshot),status:row.status,nativeTurnId:row.native_turn_id,assistantText:row.assistant_text,diagnostic:row.diagnostic,createdAt:row.created_at,updatedAt:row.updated_at};
}
function ownedThread(db,value,actorId,checkRoute=true) {
  const row=threadRow(db,value.threadId);
  if(row.project_id!==value.projectId||row.branch_id!==value.branchId||row.object_id!==value.objectId||row.actor_id!==actorId)fail('DISCUSSION_SCOPE_MISMATCH');if(checkRoute&&!routeVisible(db,value,row.id))fail('DISCUSSION_ROUTE_MISMATCH');return row;
}
function result(db,threadId,turnId) {return {thread:publicThread(threadRow(db,threadId)),turn:publicTurn(turnRow(db,threadId,turnId))};}
function preparedReplay(db,value,actorId) {
  if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='discussion_turns'").get())return null;
  const previous=db.prepare('SELECT fingerprint,preparation_result FROM discussion_turns WHERE id=?').get(value.commandId);
  if(!previous)return null;
  if(previous.fingerprint!==hash(canonical({input:value,actorId})))fail('IDEMPOTENCY_CONFLICT');
  const prepared=JSON.parse(previous.preparation_result);ownedThread(db,{...value,threadId:prepared.thread.threadId},actorId);return {...prepared,replayed:true};
}
function snapshot(db,value,checked) {
  const materials=value.materials.map(m=>{
    const d=document(db,value.projectId,m.documentId),revision=db.prepare('SELECT content_hash FROM revisions WHERE id=? AND object_id=?').get(m.revisionId,m.documentId);
    if(!revision)fail('REVISION_NOT_FOUND');
    const content=readContent(db,revision.content_hash);exact(content,['schema','text'],'UNKNOWN_CONTENT_SCHEMA');
    if(content.schema!=='text/v1')fail('UNKNOWN_CONTENT_SCHEMA');boundedText(content.text,512*1024,'INVALID_CONTENT');
    return {...m,documentName:d.name,contentHash:revision.content_hash,textHash:hash(content.text),text:content.text};
  });
  let replyReference;
  if(value.replyReference){
    const ref=value.replyReference,thread=value.threadId&&threadRow(db,value.threadId),row=ref.threadId===value.threadId?db.prepare('SELECT * FROM discussion_turns WHERE id=? AND thread_id=?').get(ref.turnId,ref.threadId):null;
    if(!thread||!row||row.status!=='completed'||!row.assistant_text.trim()||row.sequence>turnRow(db,thread.id,thread.last_turn_id).sequence)fail('DISCUSSION_REPLY_REFERENCE_INVALID');
    replyReference={...ref,textHash:hash(row.assistant_text),text:row.assistant_text};
  }
  const valueSnapshot={schema:value.routeId!==undefined?'discussion-snapshot/v3':replyReference?'discussion-snapshot/v2':'discussion-snapshot/v1',...checked,materials,...(value.routeId!==undefined?{routeId:value.routeId}:{}),...(replyReference?{replyReference}:{})};
  if(Buffer.byteLength(canonical(value))+Buffer.byteLength(canonical(valueSnapshot))>262144)fail('DISCUSSION_INPUT_LIMIT');
  return valueSnapshot;
}
function prepare(db,value,sessionToken) {
  const member=author(db,sessionToken),checked=checkedScope(db,value),fingerprint=hash(canonical({input:value,actorId:member.actorId}));
  for(const action of ['controlAgent','executeAgent'])authorizeMemberAction(db,member.actorId,action);
  const previous=preparedReplay(db,value,member.actorId);if(previous)return previous;
  if(db.prepare('SELECT 1 FROM receipts WHERE command_id=?').get(value.commandId))fail('IDEMPOTENCY_CONFLICT');
  const now=Date.now();let thread,sequence=1;
  if(value.threadId===null) {
    thread={id:newId(),project_id:value.projectId,branch_id:value.branchId,object_id:value.objectId,actor_id:member.actorId,selection:canonical(value.selection),native_thread_id:null,last_turn_id:value.commandId,created_at:now,updated_at:now};
  } else {
    thread=ownedThread(db,value,member.actorId);
    if(!same(JSON.parse(thread.selection),value.selection))fail('DISCUSSION_SCOPE_MISMATCH');
    if(thread.last_turn_id!==value.expectedLastTurnId)fail('DISCUSSION_STALE_TURN');
    const last=turnRow(db,thread.id,thread.last_turn_id);
    if(!terminal.has(last.status))fail('DISCUSSION_TURN_PENDING');
    sequence=last.sequence+1;thread={...thread,last_turn_id:value.commandId,updated_at:Math.max(now,thread.updated_at)};
  }
  const frozen=snapshot(db,value,checked),time=thread.updated_at;
  const turn={id:value.commandId,thread_id:thread.id,sequence,input:canonical(value),fingerprint,snapshot:canonical(frozen),status:'prepared',native_turn_id:null,assistant_text:'',diagnostic:null,created_at:time,updated_at:time};
  const prepared={thread:publicThread(thread),turn:publicTurn(turn),replayed:false};turn.preparation_result=canonical(prepared);
  if(value.threadId===null){
    db.prepare('INSERT INTO discussion_threads VALUES (?,?,?,?,?,?,?,?,?,?)').run(thread.id,thread.project_id,thread.branch_id,thread.object_id,thread.actor_id,thread.selection,thread.native_thread_id,thread.last_turn_id,thread.created_at,thread.updated_at);
    if(value.routeId!==undefined)db.prepare('INSERT INTO story_route_threads VALUES (?,?)').run(thread.id,value.routeId);
  }
  db.prepare('INSERT INTO discussion_turns VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)').run(turn.id,turn.thread_id,turn.sequence,turn.input,turn.fingerprint,turn.snapshot,turn.preparation_result,turn.status,turn.native_turn_id,turn.assistant_text,turn.diagnostic,turn.created_at,turn.updated_at);
  if(value.threadId!==null)db.prepare('UPDATE discussion_threads SET last_turn_id=?,updated_at=? WHERE id=?').run(turn.id,time,thread.id);
  return prepared;
}
function claim(db,value) {
  const thread=threadRow(db,value.threadId),turn=turnRow(db,value.threadId,value.turnId);
  if(thread.project_id!==value.projectId)fail('DISCUSSION_SCOPE_MISMATCH');
  if(turn.status!=='prepared')return {claimed:false,...result(db,thread.id,turn.id)};
  if(!db.prepare('SELECT actor_id FROM review_members WHERE actor_id=? AND active=1').get(thread.actor_id))fail('INVALID_MEMBER_SESSION');
  for(const action of ['controlAgent','executeAgent'])authorizeMemberAction(db,thread.actor_id,action);
  const now=Math.max(Date.now(),thread.updated_at,turn.updated_at);
  const changed=db.prepare("UPDATE discussion_turns SET status='submitted',updated_at=? WHERE id=? AND status='prepared'").run(now,turn.id).changes;
  if(changed)db.prepare('UPDATE discussion_threads SET updated_at=? WHERE id=?').run(now,thread.id);
  return {claimed:changed===1,...result(db,thread.id,turn.id)};
}
const transitions={prepared:['failed','interrupted'],submitted:['running','completed','failed','interrupted','unknown','cancel_requested'],running:['completed','failed','interrupted','unknown','cancel_requested'],unknown:['completed','failed','interrupted','cancel_requested'],cancel_requested:['completed','failed','interrupted','unknown']};
function observe(db,value) {
  const thread=threadRow(db,value.threadId),turn=turnRow(db,value.threadId,value.turnId),p=value.patch;
  if(thread.project_id!==value.projectId)fail('DISCUSSION_SCOPE_MISMATCH');
  if(p.nativeThreadId!==undefined&&thread.native_thread_id!==null&&p.nativeThreadId!==thread.native_thread_id)fail('DISCUSSION_IDENTITY_MISMATCH');
  if(p.nativeTurnId!==undefined&&turn.native_turn_id!==null&&p.nativeTurnId!==turn.native_turn_id)fail('DISCUSSION_IDENTITY_MISMATCH');
  const status=p.status??turn.status,text=p.assistantText??turn.assistant_text,nativeTurn=p.nativeTurnId??turn.native_turn_id;
  if(terminal.has(turn.status)&&(status!==turn.status||text!==turn.assistant_text))fail('DISCUSSION_FINALIZED');
  if(status!==turn.status&&!transitions[turn.status]?.includes(status))fail('DISCUSSION_INVALID_TRANSITION');
  if(status==='completed'&&(!text.trim()||nativeTurn===null))fail('DISCUSSION_COMPLETION_REQUIRED');
  const diagnostic=Object.hasOwn(p,'diagnostic')?p.diagnostic:turn.diagnostic;
  if(Buffer.byteLength(text)+Buffer.byteLength(diagnostic??'')>65536)fail('DISCUSSION_OUTPUT_LIMIT');
  const now=Math.max(Date.now(),thread.updated_at,turn.updated_at);
  db.prepare('UPDATE discussion_threads SET native_thread_id=?,updated_at=? WHERE id=?').run(p.nativeThreadId??thread.native_thread_id,now,thread.id);
  db.prepare('UPDATE discussion_turns SET status=?,native_turn_id=?,assistant_text=?,diagnostic=?,updated_at=? WHERE id=?').run(status,nativeTurn,text,diagnostic,now,turn.id);
  return result(db,thread.id,turn.id);
}
export function discussionOperation(db,operation,value,sessionToken) {
  if(operation==='prepare')return prepare(db,value,sessionToken);
  if(operation==='claim')return claim(db,value);
  if(operation==='observe')return observe(db,value);
  const member=author(db,sessionToken);checkedScope(db,value);
  if(operation==='replay'){const replayed=preparedReplay(db,value,member.actorId);if(!replayed&&value.routeId!==undefined&&value.threadId!==null)ownedThread(db,value,member.actorId);return replayed;}
  if(operation==='list')return db.prepare('SELECT * FROM discussion_threads WHERE project_id=? AND branch_id=? AND object_id IS ? AND actor_id=? ORDER BY created_at,id').all(value.projectId,value.branchId,value.objectId,member.actorId).filter(thread=>routeVisible(db,value,thread.id)).map(publicThread);
  // Trusted exact-source consumers (notes and creation transfer) retain their
  // existing member/branch/object capability. Public navigation supplies an
  // explicit route, including the default route when the UI omitted it.
  const thread=ownedThread(db,value,member.actorId,value.routeId!==undefined);
  return {thread:publicThread(thread),turns:db.prepare('SELECT * FROM discussion_turns WHERE thread_id=? ORDER BY sequence').all(thread.id).map(publicTurn)};
}

// Validate historical rows independently of member credentials or native cache.
export function validateDiscussionFacts(rows,projectId,read) {
  if(!rows.discussion_threads&&!rows.discussion_turns)return;
  const code='BACKUP_DISCUSSION_MISMATCH';
  try {
    const threads=new Map((rows.discussion_threads??[]).map(t=>[t.id,t])),turns=rows.discussion_turns??[];
    const objects=new Map(rows.objects.map(o=>[o.id,o])),branches=new Map(rows.branches.map(b=>[b.id,b])),revisions=new Map(rows.revisions.map(r=>[r.id,r])),routes=new Map((rows.story_routes??[]).map(r=>[r.id,r])),links=new Map();
    for(const link of rows.story_route_threads??[]){const thread=threads.get(link.thread_id),route=routes.get(link.route_id);if(links.has(link.thread_id)||!thread||!route||route.home_branch_id!==thread.branch_id||thread.project_id!==projectId)fail(code);links.set(link.thread_id,route);}
    const isStory=objectId=>objects.get(objectId)?.kind==='Document'&&objects.get(objectId)?.project_id===projectId&&!registrations.some(table=>(rows[table]??[]).some(r=>r.object_id===objectId));
    const metadata=(v,current)=>{exact(v,['id','name','version'],code);id(v.id,code);name(v.name,code);if(!current||current.id!==v.id||!Number.isSafeInteger(v.version)||v.version<1||v.version>current.version)fail(code);};
    for(const thread of threads.values()) {
      id(thread.id,code);id(thread.actor_id,code);selection(JSON.parse(thread.selection));
      if(thread.project_id!==projectId||!branches.has(thread.branch_id)||(thread.object_id!==null&&!isStory(thread.object_id))||!rows.review_members.some(m=>m.actor_id===thread.actor_id))fail(code);
      if(thread.native_thread_id!==null)nativeId(thread.native_thread_id);
      if(!Number.isSafeInteger(thread.created_at)||thread.created_at<0||!Number.isSafeInteger(thread.updated_at)||thread.updated_at<thread.created_at)fail(code);
      const history=turns.filter(t=>t.thread_id===thread.id).sort((a,b)=>a.sequence-b.sequence);
      if(!history.length||thread.last_turn_id!==history.at(-1).id||thread.created_at!==history[0].created_at||history.some((t,i)=>t.sequence!==i+1||(i<history.length-1&&!terminal.has(t.status))||t.updated_at>thread.updated_at))fail(code);
      const firstInput=JSON.parse(history[0].input),linkedRoute=links.get(thread.id);
      if(firstInput.routeId!==undefined&&linkedRoute?.id!==firstInput.routeId||linkedRoute&&!linkedRoute.is_default&&firstInput.routeId!==linkedRoute.id)fail(code);
      for(const [index,turn] of history.entries()) {
        id(turn.id,code);const input=JSON.parse(turn.input),s=JSON.parse(turn.snapshot),prepared=JSON.parse(turn.preparation_result);
        validatePrepare(input);
        if(input.routeId!==undefined){const route=routes.get(input.routeId);if(!route||route.home_branch_id!==thread.branch_id||(linkedRoute?linkedRoute.id!==route.id:!route.is_default)||thread.object_id!==null&&!(rows.story_route_documents??[]).some(d=>d.route_id===route.id&&d.object_id===thread.object_id))fail(code);}else if(linkedRoute&&!linkedRoute.is_default)fail(code);
        if(turn.input!==canonical(input)||turn.snapshot!==canonical(s)||turn.fingerprint!==hash(canonical({input,actorId:thread.actor_id})))fail(code);
        if(input.commandId!==turn.id||input.projectId!==projectId||input.branchId!==thread.branch_id||input.objectId!==thread.object_id||!same(input.selection,JSON.parse(thread.selection))||input.threadId!==(index===0?null:thread.id)||input.expectedLastTurnId!==(index===0?null:history[index-1].id))fail(code);
        if(!Number.isSafeInteger(turn.created_at)||turn.created_at<thread.created_at||!Number.isSafeInteger(turn.updated_at)||turn.updated_at<turn.created_at||(index>0&&turn.created_at<history[index-1].created_at))fail(code);
        if(!statuses.includes(turn.status))fail(code);if(turn.native_turn_id!==null)nativeId(turn.native_turn_id);
        boundedText(turn.assistant_text,65536,code,true);if(turn.diagnostic!==null)boundedText(turn.diagnostic,8192,code,true);
        if(Buffer.byteLength(turn.assistant_text)+Buffer.byteLength(turn.diagnostic??'')>65536||(turn.status==='completed'&&(!turn.assistant_text.trim()||turn.native_turn_id===null)))fail(code);
        exact(s,['schema','project','branch','object','materials',...(input.routeId!==undefined?['routeId']:[]),...(input.replyReference?['replyReference']:[])],code);
        if(s.schema!==(input.routeId!==undefined?'discussion-snapshot/v3':input.replyReference?'discussion-snapshot/v2':'discussion-snapshot/v1')||input.routeId!==undefined&&s.routeId!==input.routeId)fail(code);
        if(input.replyReference){const ref=s.replyReference;exact(ref,['threadId','turnId','textHash','text'],code);const original=history.find(t=>t.id===input.replyReference.turnId&&t.sequence<turn.sequence);
          if(ref.threadId!==thread.id||input.replyReference.threadId!==thread.id||ref.turnId!==input.replyReference.turnId||!original||original.status!=='completed'||!original.assistant_text.trim()||ref.text!==original.assistant_text||ref.textHash!==hash(original.assistant_text))fail(code);}

        metadata(s.project,rows.projects[0]);metadata(s.branch,branches.get(thread.branch_id));
        if(thread.object_id===null){if(s.object!==null)fail(code);}else metadata(s.object,objects.get(thread.object_id));
        if(!Array.isArray(s.materials)||s.materials.length!==input.materials.length||Buffer.byteLength(turn.input)+Buffer.byteLength(turn.snapshot)>262144)fail(code);
        for(const [i,m] of s.materials.entries()) {
          exact(m,['documentId','revisionId','documentName','contentHash','textHash','text'],code);name(m.documentName,code);boundedText(m.text,512*1024,code);
          const ref=input.materials[i],rev=revisions.get(m.revisionId);
          if(m.documentId!==ref.documentId||m.revisionId!==ref.revisionId||!isStory(m.documentId)||rev?.object_id!==m.documentId||rev.content_hash!==m.contentHash||!digestPattern.test(m.contentHash)||m.textHash!==hash(m.text))fail(code);
          if(read&&!same(read(m.contentHash),{schema:'text/v1',text:m.text}))fail(code);
        }
        exact(prepared,['thread','turn','replayed'],code);if(prepared.replayed!==false)fail(code);
        const originalTurn={...publicTurn(turn),status:'prepared',nativeTurnId:null,assistantText:'',diagnostic:null,updatedAt:turn.created_at};
        const originalThread={...publicThread(thread),nativeThreadId:prepared.thread.nativeThreadId,lastTurnId:turn.id,updatedAt:turn.created_at};
        if(!same(prepared.turn,originalTurn)||!same(prepared.thread,originalThread)||(prepared.thread.nativeThreadId!==null&&prepared.thread.nativeThreadId!==thread.native_thread_id)||(index===0&&prepared.thread.nativeThreadId!==null))fail(code);
      }
    }
    if(turns.some(turn=>!threads.has(turn.thread_id)))fail(code);
  } catch(e) {if(e.code===code)throw e;fail(code);}
}
