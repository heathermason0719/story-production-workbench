import assert from 'node:assert/strict';
import { mkdtempSync,realpathSync,writeFileSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { audioLegacyFixture } from '../../../tests/audio-legacy-fixture.mjs';
import { bailianFixture,fakeSocket,probeWorkspace,speechText } from '../../../tests/bailian-fixture.mjs';
import { audioPolicy } from '../../../tests/audio-fixture.mjs';
import { bailianWanAdapter } from '../../../src/bailian-wan-adapter.mjs';
import { bailianCosyAdapter } from '../../../src/bailian-cosy-adapter.mjs';
import { reconcileVideo } from '../../../src/video-runner.mjs';
import { syntheticVideo } from '../../../src/video-codec.mjs';
import { syntheticSpeech } from '../../../src/audio-codec.mjs';
import { createBackup } from '../../../src/backup.mjs';
import { facts,contentBytes } from '../../../tests/p0d-support.mjs';

const parent=realpathSync(mkdtempSync(join(tmpdir(),'p4b03-restore-'))),cleanup=[],scenarios=[];
try{
 const video=syntheticVideo({width:480,height:480,fps:30,frameCount:150}),audio=syntheticSpeech({text:speechText});
 for(const serial of [false,true]){
  const t={after:f=>cleanup.push(f)},legacy=await audioLegacyFixture(t,serial),oldAudio=legacy.prepare(),oldResult=await legacy.run(oldAudio.workId);await legacy.adopt(legacy.batch.targets[0].objectId,oldResult.received.revisionId);
  const oldQueries=[{type:'imageBatches',branchId:legacy.branch},{type:'localImageTargets',branchId:legacy.branch},{type:'videoBatches',branchId:legacy.branch},{type:'audioBatches',branchId:legacy.branch},{type:'localAudioTargets',branchId:legacy.branch}].map(query=>({query:{projectId:legacy.projectId,...query},result:legacy.core.query({projectId:legacy.projectId,...query})}));
  const v=await bailianFixture(t,'video',serial,legacy),vr=v.prepare();let claim,submits=0;
  const va=bailianWanAdapter({workspaceId:probeWorkspace,getApiKey:()=> 'synthetic-only',transport:async r=>{
   if(r.method==='POST'){submits++;return {status:200,bytes:Buffer.from(JSON.stringify({request_id:'synthetic-submit',output:{task_id:'synthetic-wan',task_status:'PENDING'}}))};}
   if(r.url.includes('/tasks/'))return {status:200,bytes:Buffer.from(JSON.stringify({request_id:'synthetic-query',output:{task_id:'synthetic-wan',task_status:'SUCCEEDED',video_url:'https://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/synthetic'},usage:{duration:5,fps:30}}))};
   return {status:200,bytes:video};
  }});
  await v.run(vr.workId,v.policy,va,{onClaim:a=>claim=a});const videoResult=await reconcileVideo({core:v.core,projectId:v.projectId,runId:vr.runId,attemptId:claim.attemptId,leaseKey:claim.leaseKey,adapter:va});assert.equal(videoResult.status,'succeeded');assert.equal(submits,1);
  const a=await bailianFixture(t,'audio',serial,v),ar=a.prepare(),wire=fakeSocket(audio),audioResult=await a.run(ar.workId,a.policy,bailianCosyAdapter({workspaceId:probeWorkspace,getApiKey:()=> 'synthetic-only',transport:wire.transport}));assert.equal(audioResult.received.status,'succeeded');
  const targets=[{kind:'video',objectId:v.batch.targets[0].objectId,attemptId:claim.attemptId,revisionId:videoResult.revisionId},{kind:'audio',objectId:a.batch.targets[0].objectId,attemptId:audioResult.attempt,revisionId:audioResult.received.revisionId}];
  for(const target of targets){const q=a.query(target.kind+'Target',{objectId:target.objectId});assert.equal(q.state.selection,null);assert.equal(q.reviews.length,0);}
  // Existing batch entries must remain byte-for-byte identical after additions.
  for(const old of oldQueries){const now=a.core.query(old.query);for(const item of old.result)assert.ok(now.some(x=>JSON.stringify(x)===JSON.stringify(item)));}
  const directory=join(a.root,a.projectId),queryList=[{type:'projectControl'},...['imageBatches','videoBatches','audioBatches','localImageTargets','localAudioTargets'].map(type=>({type,branchId:a.branch})),...a.query('executionRuns').map(r=>({type:'executionRun',runId:r.runId})),...targets.map(t=>({type:t.kind+'Bytes',attemptId:t.attemptId}))];
  const e={projectId:a.projectId,branchId:a.branch,policy:audioPolicy(a),targets,tables:facts(directory),blobs:contentBytes(directory),queries:queryList.map(query=>({query:{projectId:a.projectId,...query},result:a.core.query({projectId:a.projectId,...query})}))};
  const expected=join(parent,serial+'-expected.json'),backup=join(parent,serial+'-backup');writeFileSync(expected,JSON.stringify(e));createBackup({root:a.root,projectId:a.projectId,destination:backup});
  for(const mode of ['offline','workspace']){
   const profile=`(version 1)(allow default)(deny network*)(deny file-read* (subpath ${JSON.stringify(realpathSync(a.root))}))${mode==='workspace'?'(allow network-inbound (local ip "localhost:*"))(allow network-outbound (remote ip "localhost:*"))':''}`;
   const r=spawnSync('/usr/bin/sandbox-exec',['-p',profile,process.execPath,new URL('./restore.mjs',import.meta.url).pathname,backup,join(parent,serial+'-'+mode),realpathSync(directory),expected,mode],{encoding:'utf8',env:{PATH:process.env.PATH},timeout:90000,maxBuffer:32*1024*1024});
   scenarios.push({serial,mode,exitCode:r.status,stdout:r.stdout,stderr:r.stderr});assert.equal(r.status,0,JSON.stringify(scenarios.at(-1)));
  }
 }
 console.log(JSON.stringify({passed:true,syntheticOnly:true,realVideoQualified:false,realSpeechQualified:false,scenarios},null,2));
}catch(e){console.log(JSON.stringify({passed:false,scenarios,error:{message:e.message,stack:e.stack}},null,2));process.exitCode=1;}
finally{cleanup.reverse().forEach(f=>f());rmSync(parent,{recursive:true,force:true});}
