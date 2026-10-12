import assert from 'node:assert/strict';
import { mkdtempSync,realpathSync,writeFileSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { controlledFixture } from '../../../tests/control-fixture.mjs';
import { createBackup } from '../../../src/backup.mjs';
import { facts,contentBytes } from '../../../tests/p0d-support.mjs';
const parent=realpathSync(mkdtempSync(join(tmpdir(),'p2f-offline-'))),cleanup=[],scenarios=[];
try {
 for(const mode of ['takeover','narrow']) {
  const s=controlledFixture({after:f=>cleanup.push(f)},{maxCalls:16,maxConcurrent:10});
  const runs={},attempts={};
  const make=(name,doc=1)=>{const r=s.start(s.docs[doc],1),a=s.claim(r,name);runs[name]=r;attempts[name]=a;return a;};
  const success=make('success');s.submit(success);s.deliver(success);
  const failed=make('failed');s.submit(failed);s.call('recordControlledOutcome',{attemptId:failed.attemptId,workerId:failed.workerId,status:'failed',diagnostic:'synthetic verified failure',usage:null});
  make('claimed');
  const unknown=make('unknown');s.submit(unknown);s.call('observeControlledPartial',s.result(unknown,'中断前部分产物，不能据此宣告完成'));s.call('recordControlledOutcome',{attemptId:unknown.attemptId,workerId:unknown.workerId,status:'unknown',diagnostic:'accepted then disconnected',usage:null});
  const formed=make('formed');s.submit(formed);s.call('observeControlledResult',s.result(formed,'已经形成但候选事务尚未提交'));
  const cancelled=make('cancelled',0),late=make('late',0);s.submit(cancelled);s.submit(late);
  if(mode==='takeover')s.override();else s.override('narrow',[s.docs[0]],{rule:{...s.rule,documentIds:[s.docs[0]],actions:['readContext'],maxIterations:1}});
  s.deliver(late,'介入后晚到原文');
  const directory=join(s.root,s.projectId),expected={projectId:s.projectId,branch:s.branch,docs:s.docs,members:s.members,permissions:s.permissions,oldSession:s.session,rule:s.rule,policy:s.policy,
   mode,runs:Object.fromEntries(Object.entries(runs).map(([k,r])=>[k,r.runId])),attempts:Object.fromEntries(Object.entries(attempts).map(([k,a])=>[k,{attemptId:a.attemptId,workerId:a.workerId,workId:a.workId}])),
   tables:facts(directory),blobs:contentBytes(directory),queries:[{type:'projectControl'},...Object.values(runs).map(r=>({type:'executionRun',runId:r.runId}))].map(q=>{const query={projectId:s.projectId,...q};return{query,result:s.core.query(query)};})};
  // This is a temporary private transport for a synthetic expired session, never
  // persisted in repository evidence or backup. The child proves rejection.
  const expectedPath=join(parent,mode+'-expected.json');writeFileSync(expectedPath,JSON.stringify(expected),{mode:0o600});
  const backup=join(parent,mode+'-backup'),manifest=createBackup({root:s.root,projectId:s.projectId,destination:backup});
  const profile=`(version 1)(allow default)(deny network*)(deny file-read* (subpath ${JSON.stringify(realpathSync(s.root))}))`;
  const args=['-p',profile,process.execPath,new URL('./restore.mjs',import.meta.url).pathname,backup,join(parent,mode+'-restored'),realpathSync(directory),expectedPath];
  const result=spawnSync('/usr/bin/sandbox-exec',args,{encoding:'utf8',env:{PATH:process.env.PATH},timeout:60000,maxBuffer:32*1024*1024});
  scenarios.push({mode,schemaVersion:manifest.schemaVersion,command:['sandbox-exec',...args],exitCode:result.status,stdout:result.stdout,stderr:result.stderr,error:result.error?.message??null});
  assert.equal(result.status,0,JSON.stringify(scenarios.at(-1)));assert.deepEqual(facts(directory),expected.tables);assert.deepEqual(contentBytes(directory),expected.blobs);
 }
 console.log(JSON.stringify({passed:true,scenarios,limits:['Synthetic mock continuation only; external unknown is never resubmitted.','Lost model sessions are not required for fact recovery.','New delegation and added call capacity require an explicit trusted member record.']},null,2));
}catch(e){console.log(JSON.stringify({passed:false,scenarios,error:{message:e.message,code:e.code,stack:e.stack}},null,2));process.exitCode=1;}
finally{cleanup.reverse().forEach(f=>f());rmSync(parent,{recursive:true,force:true});}
