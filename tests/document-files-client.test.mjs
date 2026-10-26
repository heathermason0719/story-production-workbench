import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {setup} from './p0b-support.mjs';
import {Core} from '../src/core.mjs';
import {createWorkspaceApplication,WRITING_API_VERSION} from '../src/workspace-application.mjs';
import {createWritingClient} from '../web/writing-client.js';
import {createFileImportController} from '../web/document-files-client.js';
const storage=()=>{const data=new Map();return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};};
for(const lost of ['createDocument','saveDraft'])test('file import recovers accepted '+lost+' without duplicate documents or overwriting an existing draft',async t=>{
 const parent=resolve('tmp/u2/editor');mkdirSync(parent,{recursive:true});const s=setup(t,parent),old=s.core.execute(s.command('createDocument',{name:'原文稿',purpose:'script',episodeId:null}));s.revision(old.objectId,'原稿不动');
 const application=createWorkspaceApplication({core:s.core,reviewHost:(entry,confirm)=>new Core(s.root,{members:entry.members,confirm})});t.after(()=>application.close());
 const actorId=s.members[0].actorId,context=application.createContext({actorId,entries:new Map([[s.projectId,{projectId:s.projectId,branchId:s.branch,members:s.members,actorId,actions:['edit','createWriting'],session:s.core.openReviewSession(s.projectId,actorId)}]])});
 const call=(method,input)=>application.invoke(context,{version:WRITING_API_VERSION,method,input});const before=await call('readDocument',{projectId:s.projectId,objectId:old.objectId});let lose=true;const cache=storage(),invoke=async(method,input)=>{const r=await call(method,input);if(method===lost&&lose){lose=false;throw Object.assign(Error('lost accepted reply'),{network:true});}return r;};
 const client=createWritingClient({actorId,storage:cache,invoke}),controller=createFileImportController({client,projectId:s.projectId});const input={name:'导入稿',purpose:'script',episodeId:null,text:'甲：你好\n乙：你好\n\n\n收场'};
 await assert.rejects(controller.commit(input),/lost accepted/);assert.ok(controller.pending);
 const remount=createFileImportController({client:createWritingClient({actorId,storage:cache,invoke}),projectId:s.projectId});const result=await remount.commit({...input,text:'不能替换原请求'}),doc=await call('readDocument',{projectId:s.projectId,objectId:result.objectId});
 assert.equal(doc.directions[0].draft.text,input.text);assert.equal(doc.revisions.length,0);assert.equal(doc.state.selection,null);assert.equal((await call('listDocuments',{projectId:s.projectId})).documents.length,2);assert.deepEqual(await call('readDocument',{projectId:s.projectId,objectId:old.objectId}),before);assert.equal(remount.pending,null);
 const other=createFileImportController({client:createWritingClient({actorId:s.members[1].actorId,storage:cache,invoke}),projectId:s.projectId});assert.equal(other.pending,null);
});
test('changed identity or unavailable recovery storage prevents an import write',async()=>{
 let calls=0;const client=createWritingClient({actorId:'member',storage:{getItem:()=>null,setItem(){throw Error('full');},removeItem(){}},invoke:async()=>{calls++;}});
 await assert.rejects(createFileImportController({client,projectId:'project'}).commit({name:'新稿'}),/保留导入进度/);
 await assert.rejects(createFileImportController({client,projectId:'project',isCurrent:()=>false}).commit({name:'新稿'}),/成员已变化/);assert.equal(calls,0);
});
