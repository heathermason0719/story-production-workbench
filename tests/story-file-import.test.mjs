import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {setup} from './p0b-support.mjs';
import {Core,newId} from '../src/core.mjs';
import {createWorkspaceApplication,WRITING_API_VERSION} from '../src/workspace-application.mjs';
import {createWritingClient} from '../web/writing-client.js';
import {createFileImportController} from '../web/document-files-client.js';
import {openImportDialog} from '../web/document-files-ui.js';
import {facts,contentBytes} from './p0d-support.mjs';

const storage=()=>{const data=new Map();return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};};
const input={name:'B 导入原文',purpose:'script',episodeId:null,text:'# 原文🌧\r\n\r\n甲😀：你好。  \r\n乙：别改这个空格。\n\n\n尾声\n'};
function fixture(t){
 const parent=resolve('tmp/u2/sm/import');mkdirSync(parent,{recursive:true});const s=setup(t,parent),old=s.core.execute(s.command('createDocument',{name:'A 原有文稿',purpose:'script',episodeId:null}));const original=s.revision(old.objectId,'A 已保存正文');
 const application=createWorkspaceApplication({core:s.core,reviewHost:(entry,confirm)=>new Core(s.root,{members:entry.members,confirm})});t.after(()=>application.close());const actorId=s.members[0].actorId,session=s.core.openReviewSession(s.projectId,actorId),context=application.createContext({actorId,entries:new Map([[s.projectId,{projectId:s.projectId,branchId:s.branch,members:s.members,actorId,actions:['edit','createWriting'],session}]])}),call=(method,p={})=>application.invoke(context,{version:WRITING_API_VERSION,method,input:{projectId:s.projectId,...p}});
 s.core.executeHumanRevision(s.command('saveDraft',{homeBranchId:s.branch,branchId:s.branch,objectId:old.objectId,baseRevisionId:original.revisionId,expectedDraftVersion:0,text:'A 既有人工草稿不能变化'}),session);
 const read=(type,p={})=>s.core.queryForMember({projectId:s.projectId,type,homeBranchId:s.branch,...p},session),a=read('storyRoute',{routeId:read('storyRoutes').routes[0].routeId}),b=s.core.executeHumanRevision(s.command('forkStoryRoute',{homeBranchId:s.branch,routeId:a.routeId,expectedVersion:a.version,expectedToken:a.token,name:'B 导入路线'}),session),cache=storage(),sent=[];
 const invoke=async(method,p)=>{sent.push({method,input:structuredClone(p)});return call(method,p);};
 const client=(intercept=invoke)=>createWritingClient({actorId,storage:cache,invoke:intercept}),controller=(routeId=b.routeId,intercept)=>createFileImportController({client:client(intercept),projectId:s.projectId,...(routeId===undefined?{}:{routeId})});
 return {...s,old,original,actorId,session,call,read,a,b,cache,sent,invoke,client,controller};
}
async function assertImported(s,result){
 assert.equal(result.routeId,s.b.routeId,'successful import returns its frozen route');assert.ok(result.directionId,'successful import returns the exact writable direction');assert.notEqual(result.directionId,s.branch);assert.equal(Object.hasOwn(result,'revisionId'),false,'draft import does not fabricate a retained version');
 const route=await s.call('readStoryRoute',{routeId:s.b.routeId}),choice=route.documents.find(d=>d.objectId===result.objectId);assert.ok(choice);assert.equal(choice.branchId,result.directionId);assert.equal(choice.revisionId,null);assert.equal(choice.hasDraft,true);
 const document=await s.call('readStoryDocument',{routeId:s.b.routeId,objectId:result.objectId,directionId:result.directionId,revisionId:null});assert.equal(document.directions.find(d=>d.branchId===result.directionId).draft.text,input.text);assert.deepEqual(document.revisions,[]);assert.equal(document.state.selection,null);
 assert.deepEqual(await s.call('readStoryRoute',{routeId:s.a.routeId}),s.a,'A route choices and manual-draft marker stay unchanged');assert.equal((await s.call('listDocuments')).documents.length,2);
 const raw=facts(join(s.root,s.projectId));assert.equal(raw.revisions.length,1);assert.equal(raw.working_drafts.find(d=>d.object_id===s.old.objectId).text,'A 既有人工草稿不能变化');assert.equal(raw.story_route_directions.filter(d=>d.route_id===s.b.routeId&&d.object_id===result.objectId).length,1);
 return {document,raw};
}

test('B file import creates its own blank direction and saves exact file bytes only as a draft',async t=>{
 const s=fixture(t),beforeBytes=contentBytes(join(s.root,s.projectId)),controller=s.controller(),result=await controller.commit(input);await assertImported(s,result);assert.equal(controller.pending,null);assert.deepEqual(contentBytes(join(s.root,s.projectId)),beforeBytes,'draft import creates no Revision/body blob');
});

for(const lost of ['createStoryDocument','ensureStoryDirection','saveDraft'])test('B file import resumes the original '+lost+' after its accepted reply is lost',async t=>{
 const s=fixture(t);let lose=true;const invoke=async(method,p)=>{const result=await s.invoke(method,p);if(method===lost&&lose){lose=false;throw Object.assign(Error('lost accepted reply'),{network:true});}return result;},controller=s.controller(s.b.routeId,invoke);
 await assert.rejects(controller.commit(input),/lost accepted reply/);const pending=controller.pending;assert.equal(pending.routeId,s.b.routeId);assert.equal(pending.text,input.text);
 const remount=s.controller(s.b.routeId,invoke),result=await remount.commit({...input,text:'新输入不能替换原请求'});const {raw}=await assertImported(s,result);assert.equal(remount.pending,null);
 const attempts=s.sent.filter(r=>r.method===lost);assert.equal(attempts.length,2);assert.deepEqual(attempts[1],attempts[0],'retry keeps the original method, command id and complete payload');assert.equal(raw.events.filter(e=>e.command_id===attempts[0].input.commandId).length,1,'one original accepted mutation');
});

test('a pending B import cannot be resumed or rebound while A is open',async t=>{
 const s=fixture(t);let lose=true;const invoke=async(method,p)=>{const result=await s.invoke(method,p);if(method==='createStoryDocument'&&lose){lose=false;throw Object.assign(Error('lost accepted reply'),{network:true});}return result;},b=s.controller(s.b.routeId,invoke);await assert.rejects(b.commit(input),/lost accepted/);const pending=b.pending,before=facts(join(s.root,s.projectId)),calls=s.sent.length;
 await assert.rejects(s.controller(s.a.routeId,invoke).commit({...input,name:'A 不能接管这次导入'}),error=>error.code==='FILE_IMPORT_SCOPE_MISMATCH');assert.deepEqual(b.pending,pending);assert.deepEqual(facts(join(s.root,s.projectId)),before);assert.equal(s.sent.length,calls);await assertImported(s,await s.controller(s.b.routeId,invoke).commit(input));
});

test('a legacy pending import stays legacy until resumed through the omitted-route API',async t=>{
 const s=fixture(t),client=s.client(),createId=newId(),saveId=newId(),legacy={...input,projectId:s.projectId,createId,saveId};client.put('file-import/'+s.projectId,legacy);const before=facts(join(s.root,s.projectId)),controller=s.controller();
 await assert.rejects(controller.commit(input),error=>error.code==='FILE_IMPORT_SCOPE_MISMATCH');assert.deepEqual(client.get('file-import/'+s.projectId),legacy);assert.deepEqual(facts(join(s.root,s.projectId)),before);
 const result=await createFileImportController({client,projectId:s.projectId}).commit({...input,text:'不能改原文件'}),doc=await s.call('readDocument',{objectId:result.objectId});assert.equal(doc.directions[0].draft.text,input.text);assert.equal(doc.revisions.length,0);assert.equal(client.get('file-import/'+s.projectId),null);
});

test('B import does not overwrite a separately edited empty direction during a read failure',async t=>{
 const s=fixture(t);let refuse=true;const invoke=async(method,p)=>{if(method==='readStoryDocument'&&p.directionId&&refuse){refuse=false;throw Object.assign(Error('temporary read failure'),{network:true});}return s.invoke(method,p);},controller=s.controller(s.b.routeId,invoke);await assert.rejects(controller.commit(input),/temporary read failure/);
 const pending=controller.pending;assert.ok(pending.branchId);await s.call('saveDraft',{commandId:newId(),objectId:pending.objectId,branchId:pending.branchId,baseRevisionId:null,expectedDraftVersion:1,text:'另一窗口已写下的内容'});const before=facts(join(s.root,s.projectId));await assert.rejects(s.controller(s.b.routeId,invoke).commit(input),error=>['FILE_IMPORT_TARGET_CHANGED','DRAFT_CONFLICT'].includes(error.code));assert.deepEqual(facts(join(s.root,s.projectId)),before);assert.equal(s.controller().pending.text,input.text);
});

test('an invalid explicit route cannot fall through to the legacy A import',async t=>{
 const s=fixture(t),before=facts(join(s.root,s.projectId));await assert.rejects(s.controller('').commit(input));assert.deepEqual(facts(join(s.root,s.projectId)),before);
});

// Keep the real file parser, controller and Core. This minimal DOM exercises
// dialog handlers and visible recovery state; browser layout is a separate gate.
function dialogDOM(t){
 const nodes=new Map(),old=globalThis.document;class Element{
  constructor(tag){this.tagName=tag;this.children=[];this.parentNode=null;this.value='';this._text='';this.disabled=false;}
  setAttribute(name,value){if(name==='id')nodes.set(value,this);this[name]=value;}
  set textContent(value){this._text=String(value);this.replaceChildren();}get textContent(){return this._text+this.children.map(n=>n.textContent).join('');}
  append(...children){for(const child of children){child.remove();child.parentNode=this;this.children.push(child);}}
  replaceChildren(...children){for(const child of this.children)child.parentNode=null;this.children=[];this.append(...children);}
  remove(){if(this.parentNode){this.parentNode.children=this.parentNode.children.filter(n=>n!==this);this.parentNode=null;}}
  get isConnected(){return this===document.body||Boolean(this.parentNode?.isConnected);}showModal(){this.open=true;}close(){this.open=false;}focus(){}
 }
 globalThis.document={body:new Element('body'),createElement:tag=>new Element(tag)};t.after(()=>{if(old===undefined)delete globalThis.document;else globalThis.document=old;});return id=>nodes.get(id);
}
test('the import dialog passes its route and exposes the saved B draft navigation result',async t=>{
 const s=fixture(t),q=dialogDOM(t);let imported;openImportDialog({client:s.client(),projectId:s.projectId,routeId:s.b.routeId,episodeId:null,episodes:[],purposes:{script:'剧本'},isCurrent:()=>true,onImported:result=>{imported=result;},renderDocument:(node,text)=>{node.textContent=text;}});
 const bytes=new TextEncoder().encode(input.text);q('studio-import-file').files=[{name:'B 导入原文.md',size:bytes.byteLength,arrayBuffer:async()=>bytes.buffer}];await q('studio-import-file').onchange();assert.equal(q('studio-import-preview').textContent,input.text);assert.equal(q('studio-import-confirm').disabled,false);await q('studio-import-confirm').onclick();await assertImported(s,imported);assert.equal(q('studio-import-dialog').isConnected,false);
});
test('the dialog explains a foreign pending route and prevents any reassignment',async t=>{
 const s=fixture(t),client=s.client(),pending={...input,projectId:s.projectId,routeId:s.b.routeId,createId:newId(),saveId:newId(),directionCommandId:newId()};client.put('file-import/'+s.projectId,pending);const q=dialogDOM(t),before=facts(join(s.root,s.projectId));openImportDialog({client,projectId:s.projectId,routeId:s.a.routeId,episodeId:null,episodes:[],purposes:{script:'剧本'},isCurrent:()=>true,onImported:()=>assert.fail('foreign pending cannot navigate'),renderDocument:(node,text)=>{node.textContent=text;}});
 assert.equal(q('studio-import-preview').textContent,input.text);assert.equal(q('studio-import-confirm').disabled,true);assert.match(q('studio-import-dialog').textContent,/另一条故事路线/);assert.deepEqual(facts(join(s.root,s.projectId)),before);assert.deepEqual(client.get('file-import/'+s.projectId),pending);
});

test('the current default-route dialog explicitly resumes an untouched pre-route import without rebinding its commands',async t=>{
 const s=fixture(t),client=s.client(),legacy={...input,projectId:s.projectId,createId:newId(),saveId:newId()},before=facts(join(s.root,s.projectId)),b=await s.call('readStoryRoute',{routeId:s.b.routeId});client.put('file-import/'+s.projectId,legacy);const q=dialogDOM(t);let imported;
 await openImportDialog({client,projectId:s.projectId,routeId:s.a.routeId,episodeId:null,episodes:[],purposes:{script:'剧本'},isCurrent:()=>true,onImported:result=>{imported=result;},renderDocument:(node,text)=>{node.textContent=text;}});
 assert.equal(q('studio-import-preview').textContent,input.text);assert.equal(q('studio-import-confirm').disabled,false,'default route offers a real Continue import action');assert.equal(q('studio-import-confirm').textContent,'继续导入');assert.deepEqual(facts(join(s.root,s.projectId)),before,'opening only verifies route ownership');assert.deepEqual(client.get('file-import/'+s.projectId),legacy);
 await q('studio-import-confirm').onclick();assert.equal(imported.routeId,s.a.routeId);assert.equal(imported.directionId,s.branch);assert.equal(client.get('file-import/'+s.projectId),null);
 const doc=await s.call('readDocument',{objectId:imported.objectId});assert.equal(doc.directions[0].draft.text,input.text);assert.deepEqual(doc.revisions,[]);assert.deepEqual(await s.call('readStoryRoute',{routeId:s.b.routeId}),b);
 const create=s.sent.find(c=>c.method==='createDocument'),save=s.sent.find(c=>c.method==='saveDraft');assert.deepEqual(create.input,{projectId:s.projectId,commandId:legacy.createId,name:input.name,purpose:input.purpose,episodeId:input.episodeId});assert.deepEqual(save.input,{projectId:s.projectId,objectId:imported.objectId,branchId:s.branch,commandId:legacy.saveId,baseRevisionId:null,expectedDraftVersion:0,text:input.text});assert.equal(s.sent.some(c=>['createStoryDocument','ensureStoryDirection'].includes(c.method)),false);
});

for(const lost of ['createDocument','saveDraft'])test('default route continues a legacy import after accepted '+lost+' reply loss with the same frozen object and bytes',async t=>{
 const s=fixture(t);let lose=true;const invoke=async(method,p)=>{const result=await s.invoke(method,p);if(method===lost&&lose){lose=false;throw Object.assign(Error('lost accepted legacy reply'),{network:true});}return result;},client=s.client(invoke),old=createFileImportController({client,projectId:s.projectId});await assert.rejects(old.commit(input),/lost accepted legacy reply/);const pending=structuredClone(old.pending),original=s.sent.find(c=>c.method===lost),b=await s.call('readStoryRoute',{routeId:s.b.routeId});
 const result=await s.controller(s.a.routeId,invoke).commit({...input,name:'不得替换旧名称',text:'不得替换旧字节'}),doc=await s.call('readStoryDocument',{routeId:s.a.routeId,objectId:result.objectId,directionId:result.directionId,revisionId:null});assert.equal(result.routeId,s.a.routeId);assert.equal(result.directionId,s.branch);assert.equal(doc.directions.find(d=>d.branchId===s.branch).draft.text,input.text);assert.equal(doc.document.name,input.name);assert.deepEqual(doc.revisions,[]);assert.equal((await s.call('listDocuments')).documents.length,2);assert.deepEqual(await s.call('readStoryRoute',{routeId:s.b.routeId}),b);
 const attempts=s.sent.filter(c=>c.method===lost);assert.equal(attempts.length,2);assert.deepEqual(attempts[1],original);if(pending.objectId)assert.equal(result.objectId,pending.objectId);if(pending.branchId)assert.equal(result.directionId,pending.branchId);assert.equal(s.sent.some(c=>['createStoryDocument','ensureStoryDirection'].includes(c.method)),false);assert.equal(old.pending,null);
});

test('B cannot claim a legacy import through its current dialog even after reading the authoritative route',async t=>{
 const s=fixture(t),client=s.client(),legacy={...input,projectId:s.projectId,createId:newId(),saveId:newId()};client.put('file-import/'+s.projectId,legacy);const q=dialogDOM(t),before=facts(join(s.root,s.projectId));
 await openImportDialog({client,projectId:s.projectId,routeId:s.b.routeId,episodeId:null,episodes:[],purposes:{script:'剧本'},isCurrent:()=>true,onImported:()=>assert.fail('B cannot claim a legacy import'),renderDocument:(node,text)=>{node.textContent=text;}});assert.equal(q('studio-import-confirm').disabled,true);assert.match(q('studio-import-dialog').textContent,/原.*故事|原.*路线/);assert.deepEqual(client.get('file-import/'+s.projectId),legacy);assert.deepEqual(facts(join(s.root,s.projectId)),before);assert.equal(s.sent.some(c=>c.method==='readStoryRoute'),true);assert.equal(s.sent.some(c=>['createDocument','createStoryDocument','saveDraft'].includes(c.method)),false);
});

test('a failed legacy route check preserves the visible file and can be retried by reopening the same import dialog',async t=>{
 const s=fixture(t);let refuse=true;const client=s.client(async(method,p)=>{if(method==='readStoryRoute'&&refuse){refuse=false;throw Object.assign(Error('temporary route read failure'),{network:true});}return s.invoke(method,p);}),legacy={...input,projectId:s.projectId,createId:newId(),saveId:newId()};client.put('file-import/'+s.projectId,legacy);const q=dialogDOM(t),before=facts(join(s.root,s.projectId)),open=()=>openImportDialog({client,projectId:s.projectId,routeId:s.a.routeId,episodeId:null,episodes:[],purposes:{script:'剧本'},isCurrent:()=>true,onImported:()=>assert.fail('opening alone cannot import'),renderDocument:(node,text)=>{node.textContent=text;}});
 await open();assert.equal(q('studio-import-confirm').disabled,true);assert.equal(q('studio-import-preview').textContent,input.text);assert.match(q('studio-import-dialog').textContent,/暂时未能核对/);q('studio-import-cancel').onclick();await open();assert.equal(q('studio-import-confirm').disabled,false);assert.deepEqual(client.get('file-import/'+s.projectId),legacy);assert.deepEqual(facts(join(s.root,s.projectId)),before);
});

for(const change of ['navigation','pending'])test('late legacy route verification cannot import after '+change+' changes',async t=>{
 const s=fixture(t);let release,current=true;const blocked=new Promise(resolve=>{release=resolve;}),client=s.client(async(method,p)=>{if(method==='readStoryRoute')await blocked;return s.invoke(method,p);}),legacy={...input,projectId:s.projectId,createId:newId(),saveId:newId()},replacement={...legacy,createId:newId(),saveId:newId(),text:'另一窗口的新导入'};client.put('file-import/'+s.projectId,legacy);const before=facts(join(s.root,s.projectId)),controller=createFileImportController({client,projectId:s.projectId,routeId:s.a.routeId,isCurrent:()=>current}),work=controller.commit(input);
 await new Promise(resolve=>setImmediate(resolve));if(change==='navigation')current=false;else client.put('file-import/'+s.projectId,replacement);release();await assert.rejects(work,change==='navigation'?/当前作品或成员已变化/:error=>error.code==='FILE_IMPORT_PENDING_CHANGED');assert.deepEqual(client.get('file-import/'+s.projectId),change==='navigation'?legacy:replacement);assert.deepEqual(facts(join(s.root,s.projectId)),before);assert.equal(s.sent.some(c=>['createDocument','createStoryDocument','saveDraft'].includes(c.method)),false);
});
