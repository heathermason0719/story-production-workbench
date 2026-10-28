import test from 'node:test';
import assert from 'node:assert/strict';
import {createStudioTrash} from '../web/studio-trash.js';
import {createWritingClient} from '../web/writing-client.js';
function setup(t){
 const nodes=new Map();class E{constructor(){this.children=[];}setAttribute(k,v){this[k]=v;if(k==='id')nodes.set(v,this);}append(...xs){this.children.push(...xs);}showModal(){this.open=true;}close(){this.open=false;}remove(){this.removed=true;}}
 const old=globalThis.document;globalThis.document={createElement:()=>new E(),body:new E()};t.after(()=>{globalThis.document=old;});
 const storage=new Map(),calls=[],notices=[],changes=[];let position={projectId:'project',objectId:'doc'},failure=null,serial=0,guards=0;
 const client=createWritingClient({actorId:'member',uid:()=>String(++serial),storage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},invoke:async(method,input)=>{calls.push({method,input});if(method==='readDocumentTrash')return {objectId:'doc',name:'同名稿',token:'accurate-original',trashed:false,counts:{revisions:2,drafts:1},planNames:['短片安排']};if(method==='listTrashedDocuments')return [];if(failure){const e=failure;failure=null;throw e;}return {objectId:'doc'};}});
 const controller=createStudioTrash({client,guard:async()=>{guards++;},getPosition:()=>position,onChanged:async x=>changes.push(x),notify:m=>notices.push(m)});
 return {controller,nodes,calls,notices,changes,guards:()=>guards,position:p=>{position=p;},fail:e=>{failure=e;}};
}
test('trash previews exact manuscript and plan impact, then only confirms the frozen target',async t=>{
 const s=setup(t);await s.controller.remove({objectId:'doc'});assert.equal(s.guards(),1);assert.deepEqual(s.calls.map(c=>c.method),['readDocumentTrash']);assert.equal(s.nodes.get('studio-trash-dialog').open,true);
 await s.nodes.get('studio-trash-confirm').onclick();assert.deepEqual(s.calls[1],{method:'trashDocument',input:{projectId:'project',objectId:'doc',commandId:'1',expectedToken:'accurate-original'}});assert.equal(s.changes.length,1);assert.equal(s.nodes.get('studio-trash-dialog').open,false);
});
test('cancel and navigating away cannot delete the prior manuscript',async t=>{
 const s=setup(t);await s.controller.remove({objectId:'doc'});await s.nodes.get('studio-trash-cancel').onclick();assert.equal(s.calls.length,1);await s.controller.remove({objectId:'doc'});s.position({projectId:'another',objectId:'doc'});await s.nodes.get('studio-trash-confirm').onclick();assert.equal(s.calls.filter(c=>c.method==='trashDocument').length,0);
});
test('uncertain trash confirmation keeps its request key and does not silently use a new preview',async t=>{
 const s=setup(t);await s.controller.remove({objectId:'doc'});s.fail(Object.assign(Error('CONNECTION_UNCERTAIN'),{code:'CONNECTION_UNCERTAIN'}));await s.nodes.get('studio-trash-confirm').onclick();assert.equal(s.changes.length,0);assert.equal(s.nodes.get('studio-trash-dialog').open,true);await s.nodes.get('studio-trash-confirm').onclick();const writes=s.calls.filter(c=>c.method==='trashDocument');assert.equal(writes.length,2);assert.deepEqual(writes[0].input,writes[1].input);assert.equal(s.changes.length,1);
});
test('a failed old manuscript preview does not notify a later project',async t=>{
 const s=setup(t);let reject;const wait=new Promise((_r,j)=>{reject=j;});const original=s.controller;let position={projectId:'a',objectId:'old'},notices=[];
 const controller=createStudioTrash({client:{invoke:()=>wait},guard:async()=>{},getPosition:()=>position,onChanged:async()=>{},notify:m=>notices.push(m)});
 const pending=controller.remove({objectId:'old'});await new Promise(r=>setImmediate(r));position={projectId:'b',objectId:'new'};reject(Object.assign(Error('CONNECTION_UNCERTAIN'),{code:'CONNECTION_UNCERTAIN'}));await pending;assert.deepEqual(notices,[]);original.clear();
});
