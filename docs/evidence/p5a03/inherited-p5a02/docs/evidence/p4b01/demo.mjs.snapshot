import assert from 'node:assert/strict';
import { mkdtempSync,realpathSync,writeFileSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { videoLegacyFixture } from '../../../tests/video-legacy-fixture.mjs';
import { addVideoFixture,videoPolicy } from '../../../tests/video-fixture.mjs';
import { fakeVideoProvider,fakeVideoConfig } from '../../../src/fake-video-provider.mjs';
import { reconcileVideo } from '../../../src/video-runner.mjs';
import { facts,contentBytes } from '../../../tests/p0d-support.mjs';
import { createBackup } from '../../../src/backup.mjs';

const parent=realpathSync(mkdtempSync(join(tmpdir(),'p4b01-restore-'))),cleanup=[],scenarios=[];
try {for(const serial of [false,true]){
 const legacy=await videoLegacyFixture({after:f=>cleanup.push(f)},serial);
 const s=await addVideoFixture(legacy,fakeVideoConfig,{ledgerName:'fake-video-ledger.sqlite'}),targetId=s.batch.targets[0].objectId;
 const one=s.prepare(),done=await s.run(one.workId);await s.adopt(targetId,done.received.revisionId);
 const p=await s.authorize([targetId]),two=s.prepare(targetId,p),redo=await s.run(two.workId,p);
 await s.human('rejectRevision',{branchId:s.branch,objectId:targetId,revisionId:redo.received.revisionId,expectedSelection:1,baseline:'current',reason:'合成视频第二候选拒用'});
 const lost=fakeVideoProvider(join(s.root,'fake-video-ledger.sqlite'),{mode:'lost-response'});
 const p2=await s.authorize([targetId]),three=s.prepare(targetId,p2);let claim;
 await s.run(three.workId,p2,lost,{onClaim:a=>claim=a});
 s.control('setUserOverride',{text:'取消已受理视频',scope:{branchId:s.branch,documentIds:[targetId],responsibility:'video'},mode:'cancel',rule:null,expiresAt:null,supersedes:[],startRevisionId:null});
 const late=await reconcileVideo({core:s.core,projectId:s.projectId,runId:three.runId,attemptId:claim.attemptId,adapter:s.adapter});assert.equal(late.late,true);
 const other=s.batch.targets[1].objectId,p3=await s.authorize([other]),four=s.prepare(other,p3);await s.run(four.workId,p3,lost);s.prepare(other,p3);
 const directory=join(s.root,s.projectId),queryList=[{type:'videoBatches',branchId:s.branch},{type:'imageBatches',branchId:s.branch},{type:'localImageTargets',branchId:s.branch},{type:'projectControl'},...s.query('executionRuns').map(r=>({type:'executionRun',runId:r.runId})),...s.query('videoTarget',{objectId:targetId}).receipts.map(m=>({type:'videoBytes',attemptId:m.requestId}))];
 const queries=queryList.map(q=>({query:{projectId:s.projectId,...q},result:s.core.query({projectId:s.projectId,...q})}));
 const e={serial,projectId:s.projectId,branchId:s.branch,targetId,selection:done.received.revisionId,policy:videoPolicy(s),legacy:s.legacy,tables:facts(directory),blobs:contentBytes(directory),queries,statuses:s.query('executionRuns').flatMap(r=>s.query('executionRun',{runId:r.runId}).workItems.flatMap(w=>w.attempts.map(a=>a.runtime.status))).sort()};
 for(const status of ['succeeded','cancel_requested','unknown','late'])assert.ok(e.statuses.includes(status));
 assert.equal(s.query('videoTarget',{objectId:targetId}).candidates.length,2);assert.equal(s.query('videoTarget',{objectId:targetId}).state.selection,e.selection);
 const expected=join(parent,serial+'-expected.json'),backup=join(parent,serial+'-backup');writeFileSync(expected,JSON.stringify(e));createBackup({root:s.root,projectId:s.projectId,destination:backup});
 for(const mode of ['offline','workspace']){
  const profile=`(version 1)(allow default)(deny network*)(deny file-read* (subpath ${JSON.stringify(realpathSync(s.root))}))${mode==='workspace'?'(allow network-inbound (local ip "localhost:*"))(allow network-outbound (remote ip "localhost:*"))':''}`;
  const args=['-p',profile,process.execPath,new URL('./restore.mjs',import.meta.url).pathname,backup,join(parent,serial+'-'+mode),realpathSync(directory),expected,mode];
  const r=spawnSync('/usr/bin/sandbox-exec',args,{encoding:'utf8',env:{PATH:process.env.PATH},timeout:90000,maxBuffer:32*1024*1024});
  scenarios.push({serial,mode,command:['sandbox-exec',...args],exitCode:r.status,stdout:r.stdout,stderr:r.stderr});assert.equal(r.status,0,JSON.stringify(scenarios.at(-1)));
 }
 assert.deepEqual(facts(directory),e.tables);assert.deepEqual(contentBytes(directory),e.blobs);
}console.log(JSON.stringify({passed:true,syntheticOnly:true,scenarios},null,2));}
catch(e){console.log(JSON.stringify({passed:false,scenarios,error:{message:e.message,stack:e.stack}},null,2));process.exitCode=1;}
finally{cleanup.reverse().forEach(f=>f());rmSync(parent,{recursive:true,force:true});}
