import test from 'node:test';
import assert from 'node:assert/strict';
import {setup} from './p0b-support.mjs';
import {Core,newId} from '../src/core.mjs';
import {createWorkspaceApplication,WRITING_API_VERSION} from '../src/workspace-application.mjs';
import {createStudioEditor} from '../web/studio-editor.js';
import {createWritingClient} from '../web/writing-client.js';

// A small DOM boundary for the mounted editor's real handlers. Core and the
// application execute actual member commands; browser layout is covered by U2.
function editorDOM(t){
  const nodes=new Map();
  class Element{
    constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.dataset={};this.attributes={};this.value='';this.textContent='';this.hidden=false;this.disabled=false;this.scrollTop=0;this.className='';this.classList={contains:name=>this.className.split(' ').includes(name)};}
    setAttribute(name,value){this.attributes[name]=String(value);if(name==='id'){this.id=value;nodes.set(value,this);}if(name==='class')this.className=value;if(name==='value')this.value=value;}
    append(...children){for(const child of children){this.children.push(child);if(typeof child==='object')child.parent=this;}}
    replaceChildren(...children){this.children=[];this.append(...children);}
    after(child){const i=this.parent.children.indexOf(this);this.parent.children.splice(i+1,0,child);child.parent=this.parent;}
    focus(){}
    select(){}
    showModal(){this.open=true;}
    close(){this.open=false;}
    remove(){if(this.parent)this.parent.children=this.parent.children.filter(c=>c!==this);}
    querySelector(selector){const matches=n=>selector.startsWith('#')?n.id===selector.slice(1):selector.startsWith('.')?n.classList?.contains(selector.slice(1)):n.tagName===selector.toUpperCase();for(const child of this.children){if(typeof child!=='object')continue;if(matches(child))return child;const match=child.querySelector(selector);if(match)return match;}return null;}
  }
  const previous=globalThis.document,document={createElement:tag=>new Element(tag),createTextNode:text=>text,getElementById:id=>nodes.get(id),querySelector:selector=>selector.split(' ').reduce((root,part)=>root?.querySelector(part),document.body)};
  globalThis.document=document;t.after(()=>{if(previous===undefined)delete globalThis.document;else globalThis.document=previous;});
  const node=(tag,attributes={})=>{const n=new Element(tag);for(const [k,v]of Object.entries(attributes))n.setAttribute(k,v);return n;};
  function reset(){nodes.clear();document.body=node('body');const center=node('div',{id:'wb-center'}),wrap=node('section',{class:'studio-vmod'}),header=node('div',{class:'module-header'}),area=node('div',{class:'vmod-reader-area'}),raw=node('pre',{id:'studio-raw'}),reader=node('article',{id:'studio-reader'}),source=node('button',{id:'toggle-source'});raw.hidden=true;source.onclick=()=>{};area.append(raw,reader);wrap.append(header,source,area);center.append(wrap);document.body.append(center);}
  reset();return {get:id=>nodes.get(id),reset};
}
const storage=()=>{const data=new Map();return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};};

async function mountedConflict(t,{loseFirstForkReply=false}={}){
  const s=setup(t),document=s.core.execute(s.command('createDocument',{name:'双成员文稿',purpose:'script',episodeId:null})),first=s.revision(document.objectId,'准确历史起点'),scope={projectId:s.projectId,objectId:document.objectId},actions=['edit','organize','approveRevision'];
  const application=createWorkspaceApplication({core:s.core,reviewHost:(entry,confirm)=>new Core(s.root,{members:entry.members,confirm})});t.after(()=>application.close());
  const calls=s.members.map(member=>{
    const context=application.createContext({actorId:member.actorId,entries:new Map([[s.projectId,{projectId:s.projectId,branchId:s.branch,members:s.members,actorId:member.actorId,actions,session:s.core.openReviewSession(s.projectId,member.actorId)}]])});
    return (method,input)=>application.invoke(context,{version:WRITING_API_VERSION,method,input});
  });
  const ownText='甲的完整冲突正文\n第二行仍需保留。🙂';
  await calls[0]('saveDraft',{...scope,commandId:newId(),branchId:s.branch,baseRevisionId:first.revisionId,expectedDraftVersion:0,text:ownText});
  await calls[1]('saveDraft',{...scope,commandId:newId(),branchId:s.branch,baseRevisionId:first.revisionId,expectedDraftVersion:0,text:'乙先保存的新历史'});
  const other=await calls[1]('retainVersion',{...scope,commandId:newId(),branchId:s.branch,expectedDraftVersion:1});
  await assert.rejects(calls[0]('retainVersion',{...scope,commandId:newId(),branchId:s.branch,expectedDraftVersion:1}),{code:'HEAD_CONFLICT'});
  const doc=await calls[0]('readDocument',scope),conflict=doc.conflicts.find(c=>c.text===ownText),dom=editorDOM(t),messages=[],forkCalls=[];let createdFork=null,editor,rich;
  assert.ok(conflict);
  const invoke=async(method,input)=>{const result=await calls[0](method,input);if(method==='forkFromRevision'){createdFork=result;forkCalls.push(structuredClone(input));if(loseFirstForkReply&&forkCalls.length===1)throw Object.assign(Error('lost accepted fork response'),{network:true});}return result;};
  const client=createWritingClient({actorId:s.members[0].actorId,storage:storage(),invoke});
  const mount=async position=>{const current=await calls[0]('readDocument',scope);dom.reset();editor.mount({position,catalog:{project:current.project,actions},document:current,listing:{documents:[current.document]}});};
  const navigate=async position=>{await editor.flush();editor.unmount();await mount(position);};
  editor=createStudioEditor({client,createRichEditor:()=>rich={editable:true,setEditable(value){this.inputEnabled=value;},focus(){},destroy(){}},renderDocument:(node,text)=>{node.textContent=text;},renderComparison:(node,text)=>{node.textContent=text;},notify:(text)=>messages.push(text),navigate});t.after(()=>editor.unmount());
  await mount({...scope,directionId:s.branch,revisionId:other.revisionId});
  return {...s,scope,first,other,ownText,conflict,dom,editor,client,calls,messages,forkCalls,navigate,get rich(){return rich;},get createdFork(){return createdFork;}};
}

test('mounted conflict recovery saves its full text in the new direction and can leave it',async t=>{
  const s=await mountedConflict(t);await s.dom.get('studio-conflict-fork-'+s.conflict.recoveryId).onclick();
  const branchId=s.editor.current.branchId;assert.notEqual(branchId,s.branch);assert.equal(s.editor.current.text,s.ownText);
  await s.editor.flush();
  const saved=await s.calls[0]('readDocument',s.scope),direction=saved.directions.find(d=>d.branchId===branchId);
  assert.equal(direction.draft.text,s.ownText);assert.equal(direction.head,s.first.revisionId);assert.equal(saved.state.head,s.other.revisionId);assert.equal(saved.state.selection,null);
  await s.navigate({...s.scope,directionId:s.branch,revisionId:s.other.revisionId});
  await s.navigate({...s.scope,directionId:branchId,revisionId:s.first.revisionId});assert.equal(s.editor.current.text,s.ownText);assert.equal(s.editor.current.status,'saved');
});

test('replaying an accepted conflict fork cannot overwrite a newer human draft in that direction',async t=>{
  const s=await mountedConflict(t,{loseFirstForkReply:true});await s.dom.get('studio-conflict-fork-'+s.conflict.recoveryId).onclick();
  assert.ok(s.messages.some(text=>text.includes('重试核对原结果')));const branchId=s.createdFork.branchId,laterText='同一成员随后亲自写下的新草稿，必须保留。';
  const created=await s.calls[0]('readDocument',s.scope),draft=created.directions.find(d=>d.branchId===branchId).draft;
  await s.calls[0]('saveDraft',{...s.scope,commandId:newId(),branchId,baseRevisionId:draft.baseRevisionId,expectedDraftVersion:draft.version,text:laterText});
  await s.dom.get('studio-conflict-fork-'+s.conflict.recoveryId).onclick();assert.deepEqual(s.forkCalls[1],s.forkCalls[0]);assert.equal(s.editor.current.branchId,branchId);
  await assert.rejects(s.editor.flush(),{code:'DRAFT_CONFLICT'});
  const after=await s.calls[0]('readDocument',s.scope);assert.equal(after.directions.length,2);assert.equal(after.directions.find(d=>d.branchId===branchId).draft.text,laterText);assert.equal(after.state.head,s.other.revisionId);
  assert.equal(s.editor.current.text,s.ownText);assert.equal(s.client.get(s.editor.current.key).text,s.ownText);
});

test('cross-document provenance reads the persisted source version name without changing revision identity',async t=>{
  const s=await mountedConflict(t),source=s.core.execute(s.command('createDocument',{name:'人物小传',purpose:'setting',episodeId:null})),sourceRevision=s.revision(source.objectId,'人物经历');
  const session=s.core.openReviewSession(s.projectId,s.members[0].actorId);
  s.core.executeHumanRevision(s.command('renameRevision',{objectId:source.objectId,revisionId:sourceRevision.revisionId,expectedNameVersion:0,versionName:'童年经历 · 补充版'}),session);
  const current=s.revision(s.scope.objectId,'引用人物小传的新稿',[s.other.revisionId],[{objectId:source.objectId,revisionId:sourceRevision.revisionId,role:'source'}]);
  const doc=await s.calls[0]('readDocument',s.scope);s.editor.unmount();s.dom.reset();
  s.editor.mount({position:{...s.scope,directionId:s.branch,revisionId:current.revisionId},catalog:{project:doc.project,actions:['edit']},document:doc,listing:{documents:[doc.document,{objectId:source.objectId,name:'人物小传'}]}});
  const sourceText=s.dom.get('studio-provenance').children.filter(n=>n.tagName==='P').map(n=>n.textContent);
  assert.ok(sourceText.includes('人物小传 · 童年经历 · 补充版'),sourceText.join('\n'));
  assert.equal(s.query('revision',{revisionId:current.revisionId}).inputs[0].revisionId,sourceRevision.revisionId);
});

test('session teardown cancels an open version-name dialog and releases its pending action without a command',async t=>{
  const s=await mountedConflict(t),before=await s.calls[0]('readDocument',s.scope),action=s.editor.renameVersion(s.other.revisionId);
  await new Promise(r=>setImmediate(r));const dialog=document.querySelector('#studio-rename-dialog');assert.equal(dialog.open,true);
  s.editor.unmount();assert.equal(dialog.open,false);assert.equal(document.querySelector('#studio-rename-dialog'),null);await action;
  assert.equal(s.editor.busy,false);assert.deepEqual((await s.calls[0]('readDocument',s.scope)).revisions,before.revisions);
});

test('cancelling an actual prepared review closes quietly and leaves review facts unchanged',async t=>{
  const s=await mountedConflict(t),before=s.query('reviewHistory',{branchId:s.branch,objectId:s.scope.objectId});
  await s.dom.get('studio-approveRevision').onclick();assert.equal(document.querySelector('#studio-review-dialog').open,true);
  await s.dom.get('studio-cancel-review').onclick();assert.equal(document.querySelector('#studio-review-dialog'),null);
  assert.deepEqual(s.messages,[]);assert.deepEqual(s.query('reviewHistory',{branchId:s.branch,objectId:s.scope.objectId}),before);
});

test('pending navigation keeps the current text but freezes editing and respects composition before suspension',async t=>{const s=await mountedConflict(t),before=s.editor.current.text;s.rich.composing=true;assert.throws(()=>s.editor.setNavigationPending(true),/完成正在输入/);assert.equal(s.editor.current.text,before);s.rich.composing=false;s.editor.setNavigationPending(true);assert.equal(s.rich.inputEnabled,false);assert.equal(s.dom.get('studio-save-draft').disabled,true);assert.equal(s.editor.current.text,before);s.editor.setNavigationPending(false);assert.equal(s.rich.inputEnabled,true);});
test('an exact link into a trashed document is readable while saving and human decisions stay disabled',async t=>{const s=await mountedConflict(t),doc=await s.calls[0]('readDocument',s.scope);doc.document.trashed=true;s.editor.unmount();s.dom.reset();s.editor.mount({position:{...s.scope,directionId:s.branch,revisionId:s.other.revisionId},catalog:{project:doc.project,actions:['edit','approveRevision','adoptRevision']},document:doc,listing:{documents:[]}});assert.equal(s.rich.inputEnabled,false);assert.equal(s.dom.get('studio-save-draft').disabled,true);assert.equal(s.dom.get('studio-approveRevision').disabled,true);});

test('a trashed document preserves local unconfirmed buffers through leaving and restore, including existing conflicts',async t=>{
 for(const needsReload of [false,true]){
  const s=await mountedConflict(t),fork=await s.calls[0]('forkFromRevision',{...s.scope,commandId:newId(),sourceRevisionId:s.first.revisionId,name:'回收站恢复起点'}),key='draft/'+s.projectId+'/'+s.scope.objectId+'/'+fork.branchId,text='本机尚未确认的完整稿\n必须保留这一段与🙂。';
  s.editor.unmount();s.client.put(key,{text,inputs:[],sourcesChanged:false,baseRevisionId:s.first.revisionId,expectedDraftVersion:1,scroll:7,needsReload});const preview=await s.calls[0]('readDocumentTrash',s.scope);await s.calls[0]('trashDocument',{...s.scope,commandId:newId(),expectedToken:preview.token});const trashed=await s.calls[0]('readDocument',s.scope),position={...s.scope,directionId:fork.branchId,revisionId:s.first.revisionId};s.dom.reset();s.editor.mount({position,catalog:{project:trashed.project,actions:['edit','organize']},document:trashed,listing:{documents:[]}});
  const before=trashed.directions.find(d=>d.branchId===fork.branchId).draft;await assert.doesNotReject(()=>s.editor.flush());assert.equal(s.editor.current.text,text);assert.equal(s.client.get(key).text,text);assert.equal(s.client.get(key).needsReload,needsReload);assert.deepEqual((await s.calls[0]('readDocument',s.scope)).directions.find(d=>d.branchId===fork.branchId).draft,before);s.editor.unmount();assert.equal(s.client.get(key).text,text);
  const restore=await s.calls[0]('readDocumentTrash',s.scope);await s.calls[0]('restoreDocument',{...s.scope,commandId:newId(),expectedToken:restore.token});const restored=await s.calls[0]('readDocument',s.scope);s.dom.reset();s.editor.mount({position,catalog:{project:restored.project,actions:['edit','organize']},document:restored,listing:{documents:[restored.document]}});assert.equal(s.editor.current.text,text);
  if(needsReload){await assert.rejects(()=>s.editor.flush(),{code:'DRAFT_CONFLICT'});assert.equal(s.editor.current.text,text);await s.dom.get('studio-buffer-fork').onclick();assert.notEqual(s.editor.current.branchId,fork.branchId);}
  await s.editor.flush();const saved=await s.calls[0]('readDocument',s.scope);assert.equal(saved.directions.find(d=>d.branchId===s.editor.current.branchId).draft.text,text);
 }
});
