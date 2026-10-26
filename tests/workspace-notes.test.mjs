import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync,readdirSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {setup} from './p0b-support.mjs';
import {newId} from '../src/contracts.mjs';
import {startWorkspace} from '../src/workspace.mjs';
import {facts,contentBytes} from './p0d-support.mjs';
const parent=resolve('tmp/u2/notes');mkdirSync(parent,{recursive:true});
test('authenticated notes use project permission and private discussion sources without mutating writing or running models',async t=>{
 const s=setup(t,parent),objectId=s.object(),session=s.core.openReviewSession(s.projectId,s.members[0].actorId),scope={projectId:s.projectId,objectId},dh=s.core.discussionHost();
 const p=dh.prepare({...scope,branchId:s.branch,commandId:newId(),threadId:null,expectedLastTurnId:null,selection:{accountId:'main',accountHash:'a'.repeat(64),cliVersion:'test',executableHash:'b'.repeat(64),codeModeHostHash:'c'.repeat(64),model:'synthetic',reasoningEffort:'high'},instruction:'合成讨论',materials:[]},session),source={...scope,threadId:p.thread.threadId,turnId:p.turn.turnId};dh.claim({projectId:s.projectId,threadId:source.threadId,turnId:source.turnId});dh.observe({projectId:s.projectId,threadId:source.threadId,turnId:source.turnId,patch:{nativeThreadId:'synthetic-thread',nativeTurnId:'synthetic-turn',status:'completed',assistantText:'# 重逢\n\n**你好**，你好。'}});
 s.revision(objectId,'不应改动的合成原稿');
 const vault=join(s.root,'synthetic-vault');mkdirSync(vault);let picks=0;
 const host=await startWorkspace({root:s.root,policy:{actorIds:s.members.map(m=>m.actorId),projects:[{projectId:s.projectId,branchId:s.branch,members:s.members,access:s.members.map(m=>({actorId:m.actorId,actions:['edit']}))}]},notePicker:async()=>++picks===1?{cancelled:true}:{path:vault},writingRuntime:{catalog(){throw Error('must not read account catalog');}}});t.after(()=>host.close());
 async function connect(index){const url=new URL(host.sessions[index].url),r=await fetch(url.origin+'/api/connect',{method:'POST',headers:{Origin:url.origin,'Content-Type':'application/json'},body:JSON.stringify({key:url.hash.slice(1)})}),cookie=r.headers.get('set-cookie').split(';')[0];return async(action,input={})=>{const response=await fetch(url.origin+'/api/notes/'+action,{method:'POST',headers:{Origin:url.origin,'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify(input)});return response.json();};}
 const call=await connect(0),other=await connect(1),before={facts:facts(join(s.root,s.projectId)),bytes:contentBytes(join(s.root,s.projectId))};
 assert.deepEqual((await call('pick')).result,{cancelled:true});assert.deepEqual(readdirSync(vault),[]);assert.equal((await call('bind',{path:vault,kind:'vault',confirm:false})).error.code,'NOTES_CONFIRM_REQUIRED');assert.deepEqual(readdirSync(vault),[]);
 assert.equal((await call('bind',{path:vault,kind:'vault',confirm:true})).ok,true);
 const excerpt=(await call('capture',{source:{...source,selection:{start:6,end:8,text:'你好'}}})).result;assert.equal(excerpt.text,'你好');assert.equal((await other('capture',{source})).ok,false);
 const input={commandId:newId(),projectId:null,title:'随手记',text:excerpt.text,source:{...source,selection:{start:6,end:8,text:'你好'}}};
 const results=await Promise.all(Array.from({length:4},()=>call('save',input)));assert.ok(results.every(r=>r.ok),JSON.stringify(results));assert.equal(new Set(results.map(r=>r.result.id)).size,1);const n=results[0].result;assert.equal((await call('list',{projectId:null})).result.length,1);
 assert.equal((await call('save',{...input,commandId:newId()})).result.duplicate,true);assert.equal((await other('read',{id:n.id})).ok,false);
 assert.equal((await call('source',{id:n.id})).result.source.projectId,s.projectId);
 host.updateAccess({projectId:s.projectId,actorId:s.members[0].actorId,actions:[]});assert.equal((await call('save',{...input,commandId:newId(),projectId:s.projectId})).error.code,'ACTION_NOT_ALLOWED');assert.equal((await call('list',{projectId:newId()})).error.code,'PROJECT_NOT_ALLOWED');
 // The only Core change is the explicitly exercised permission revocation.
 const after=facts(join(s.root,s.projectId));for(const name of ['revisions','drafts','discussion_turns','review_decisions','selections'])if(before.facts[name])assert.deepEqual(after[name],before.facts[name]);assert.deepEqual(contentBytes(join(s.root,s.projectId)),before.bytes);
});
