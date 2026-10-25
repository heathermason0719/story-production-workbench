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
  const s=setup(t),document=s.core.execute(s.command('createDocument',{name:'双成员文稿',purpose:'script',episodeId:null})),first=s.revision(document.objectId,'准确历史起点'),scope={projectId:s.projectId,objectId:document.objectId},actions=['edit','organize'];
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
  const doc=await calls[0]('readDocument',scope),conflict=doc.conflicts.find(c=>c.text===ownText),dom=editorDOM(t),messages=[],forkCalls=[];let createdFork=null,editor;
  assert.ok(conflict);
  const invoke=async(method,input)=>{const result=await calls[0](method,input);if(method==='forkFromRevision'){createdFork=result;forkCalls.push(structuredClone(input));if(loseFirstForkReply&&forkCalls.length===1)throw Object.assign(Error('lost accepted fork response'),{network:true});}return result;};
  const client=createWritingClient({actorId:s.members[0].actorId,storage:storage(),invoke});
  const mount=async position=>{const current=await calls[0]('readDocument',scope);dom.reset();editor.mount({position,catalog:{project:current.project,actions},document:current,listing:{documents:[current.document]}});};
  const navigate=async position=>{await editor.flush();editor.unmount();await mount(position);};
  editor=createStudioEditor({client,notify:(text)=>messages.push(text),navigate});t.after(()=>editor.unmount());
  await mount({...scope,directionId:s.branch,revisionId:other.revisionId});
  return {...s,scope,first,other,ownText,conflict,dom,editor,client,calls,messages,forkCalls,navigate,get createdFork(){return createdFork;}};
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
  assert.ok(s.messages.includes('lost accepted fork response'));const branchId=s.createdFork.branchId,laterText='同一成员随后亲自写下的新草稿，必须保留。';
  const created=await s.calls[0]('readDocument',s.scope),draft=created.directions.find(d=>d.branchId===branchId).draft;
  await s.calls[0]('saveDraft',{...s.scope,commandId:newId(),branchId,baseRevisionId:draft.baseRevisionId,expectedDraftVersion:draft.version,text:laterText});
  await s.dom.get('studio-conflict-fork-'+s.conflict.recoveryId).onclick();assert.deepEqual(s.forkCalls[1],s.forkCalls[0]);assert.equal(s.editor.current.branchId,branchId);
  await assert.rejects(s.editor.flush(),{code:'DRAFT_CONFLICT'});
  const after=await s.calls[0]('readDocument',s.scope);assert.equal(after.directions.length,2);assert.equal(after.directions.find(d=>d.branchId===branchId).draft.text,laterText);assert.equal(after.state.head,s.other.revisionId);
  assert.equal(s.editor.current.text,s.ownText);assert.equal(s.client.get(s.editor.current.key).text,s.ownText);
});
