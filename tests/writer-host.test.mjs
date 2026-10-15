import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,rmSync,writeFileSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {startWriterHost} from '../src/writer-host.mjs';
import {nativeRequest,acquireStartupLock} from '../src/writer-launcher.mjs';
import {newId} from '../src/core.mjs';
import {client} from './collaboration-fixture.mjs';
function root(t){const p=mkdtempSync(join(tmpdir(),'ar-w-'));t.after(()=>rmSync(p,{recursive:true,force:true}));return p;}
const call=c=>(method,input={})=>c.call('v1',{version:'workbench/writing/v1',method,input});
test('native reentry renews expired open pages while old pending challenges stay invalid; restart preserves origin and facts only',async t=>{
  const directory=root(t);let s=await startWriterHost({directory,sessionLifetimeMs:180});t.after(()=>s.close());
  const original=await nativeRequest(s.path,'open'),c=await client(original.url),invoke=call(c);
  const p={commandId:newId(),name:'原生启动合成',format:'short',episodeName:null,idea:'私有合成意图',targetName:'大纲',purpose:'outline'},created=(await invoke('createProject',p)).result;
  const scope={projectId:created.projectId,objectId:created.targetId},revision=(await invoke('saveRevision',{...scope,commandId:newId(),expectedHead:null,text:'已确认初稿'})).result;
  const pending=(await invoke('prepareReview',{...scope,commandId:newId(),revisionId:revision.revisionId,expectedSelection:0,action:'approveRevision',reason:'工程人审'})).result;
  await new Promise(r=>setTimeout(r,220));assert.equal((await invoke('readDocument',scope)).error.code,'SESSION_EXPIRED');
  await nativeRequest(s.path,'open');
  assert.equal((await invoke('readDocument',scope)).result.state.head,revision.revisionId);
  assert.equal((await invoke('answerReview',{reviewId:pending.reviewId,answer:pending.challenge})).error.code,'REVIEW_NOT_PENDING');
  const oldLink=await fetch(new URL('/api/connect',original.url),{method:'POST',headers:{Origin:new URL(original.url).origin,'Content-Type':'application/json'},body:JSON.stringify({key:new URL(original.url).hash.slice(1)})});assert.equal((await oldLink.json()).error.code,'FORBIDDEN');
  await s.close();s=await startWriterHost({directory});const fresh=await nativeRequest(s.path,'open');assert.equal(new URL(fresh.url).origin,new URL(original.url).origin);
  assert.equal((await invoke('readDocument',scope)).error.code,'FORBIDDEN');
  const reopened=call(await client(fresh.url));assert.equal((await reopened('readDocument',scope)).result.revisions[0].content.text,'已确认初稿');
  assert.equal((await reopened('readWritingState',scope)).result.enabled,false);
  assert.deepEqual((await reopened('readWritingState',scope)).result.runs,[]);
});
test('native startup refuses a live owner and reclaims a killed launcher lock without signalling any process',async t=>{
  const directory=root(t),release=acquireStartupLock(directory);assert.throws(()=>acquireStartupLock(directory),/WRITING_STARTUP_IN_PROGRESS/);release();
  const child=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore'});const done=once(child,'exit');child.kill('SIGKILL');await done;
  const lock=join(directory,'startup.lock');mkdirSync(lock,{mode:0o700});writeFileSync(join(lock,'owner.json'),JSON.stringify({pid:child.pid,nonce:'killed'}),{mode:0o600});
  const again=acquireStartupLock(directory);assert.equal(JSON.parse(readFileSync(join(lock,'owner.json'))).pid,process.pid);again();
});
