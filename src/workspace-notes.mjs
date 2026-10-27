import {createNoteStore} from './note-files.mjs';
import {pickNoteLocation} from './note-picker.mjs';
import {captureNoteSource} from './note-source.mjs';
import {keys,id,fail,hash} from './contracts.mjs';
export function workspaceNotes({core,directory,picker=pickNoteLocation}){
 const store=createNoteStore(directory),picking=new Set();
 return {captureForCreation(e,input){const n=store.read(e.actorId,input.id);if(n.projectId!==null&&n.projectId!==e.projectId)fail('NOTE_SCOPE_MISMATCH');if(n.revision!==input.revision)fail('CREATION_SOURCE_CHANGED');const points=Array.from(n.text);if(!Number.isSafeInteger(input.start)||!Number.isSafeInteger(input.length)||input.start<0||input.length<1||input.start+input.length>points.length)fail('INVALID_CREATION_SOURCE');const text=points.slice(input.start,input.start+input.length).join('');return {text,source:{kind:'note',identity:n.id,originHash:n.revision,start:input.start,length:input.length,selectedHash:hash(text),rangeUnit:'unicode-code-point'}};},async api(action,p,identity,authorize){
  const actor=identity.actorId;
  const permission=(projectId,write=false)=>{if(projectId!==null){const e=authorize(projectId);if(write&&!e.actions.includes('edit'))fail('ACTION_NOT_ALLOWED');return e;}if(write&&!identity.operator&&![...identity.entries.keys()].some(k=>{try{return authorize(k).actions.includes('edit');}catch{return false;}}))fail('ACTION_NOT_ALLOWED');return null;};
  const read=id=>{permission(store.metadata(actor,id).projectId);return store.read(actor,id);};
  const source=input=>{keys(input,['projectId','objectId','threadId','turnId','selection'],['projectId','objectId','threadId','turnId']);const e=permission(input.projectId),locator={projectId:e.projectId,objectId:input.objectId,threadId:input.threadId,turnId:input.turnId};id(input.threadId);id(input.turnId);if(input.objectId!==null)id(input.objectId);const d=core.discussionHost().read({projectId:e.projectId,branchId:e.branchId,objectId:input.objectId,threadId:input.threadId},e.session),turn=d.turns.find(t=>t.turnId===input.turnId);if(!turn)fail('NOTE_SOURCE_UNAVAILABLE');return captureNoteSource(turn,locator,input.selection);};
  if(action==='status'){keys(p,[],[]);return store.status(actor);}
  if(action==='pick'){keys(p,['file'],[]);permission(null,true);if(picking.has(actor))fail('NOTES_PICKER_BUSY');picking.add(actor);try{const chosen=await picker({file:p.file===true});permission(null,true);return chosen;}finally{picking.delete(actor);}}
  if(action==='bind'){keys(p,['path','kind','confirm'],['path','kind','confirm']);permission(null,true);if(p.confirm!==true)fail('NOTES_CONFIRM_REQUIRED');return store.bind(actor,p);}
  if(action==='list'){keys(p,['projectId'],['projectId']);permission(p.projectId);return store.list(actor,p.projectId);}
  if(action==='read'){keys(p,['id'],['id']);return read(p.id);}
  if(action==='capture'){keys(p,['source'],['source']);return source(p.source);}
  if(action==='source'){keys(p,['id'],['id']);const n=read(p.id);if(!n.source)return {source:null};try{source({...Object.fromEntries(['projectId','objectId','threadId','turnId'].map(k=>[k,n.source[k]]))});return {source:n.source,available:true};}catch{return {source:{excerpt:n.source.excerpt,label:n.source.label},available:false};}}
  if(action==='locate'){keys(p,['id','path'],['id','path']);const n=store.metadata(actor,p.id);permission(n.projectId,true);return store.locate(actor,p.id,p.path);}
  if(action==='save'){
   keys(p,['commandId','projectId','id','expected','title','text','source'],['commandId','projectId','title','text']);permission(p.projectId,true);if(p.id){const n=read(p.id);if(n.projectId!==p.projectId)fail('NOTE_SCOPE_MISMATCH');}
   const project=p.projectId===null?null:{projectId:p.projectId,name:core.query({projectId:p.projectId,type:'project'}).name};const capture=p.source?source(p.source):null;
   return store.save(actor,{commandId:p.commandId,project,...(p.id?{id:p.id,expected:p.expected}:{}),title:p.title,text:p.text,...(capture?{source:{...capture.source,capturedAt:undefined}}:{})});
  }
  fail('NOT_FOUND');
 }};
}
