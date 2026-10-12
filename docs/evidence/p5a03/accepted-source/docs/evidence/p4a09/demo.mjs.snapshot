import { localPNG,localSource } from '../../../tests/local-images-fixture.mjs';
import { hash } from '../../../src/contracts.mjs';
import assert from 'node:assert/strict';
import { mkdtempSync,realpathSync,writeFileSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { mediaFixture,imagePolicy } from '../../../tests/media-fixture.mjs';
import { facts,contentBytes } from '../../../tests/p0d-support.mjs';
import { createBackup } from '../../../src/backup.mjs';
import { fakeImageProvider } from '../../../src/fake-image-provider.mjs';
const parent=realpathSync(mkdtempSync(join(tmpdir(),'p4a09-recovery-'))),cleanup=[],scenarios=[];
try{for(const serial of [false,true]){
 const s=await mediaFixture({after:f=>cleanup.push(f)},serial),targetId=s.batch.targets[0].objectId;
 const one=s.prepare(),done=await s.run(one.workId);await s.adopt(targetId,done.received.revisionId);
 const p=await s.authorize(),two=s.prepare(targetId,p);await s.run(two.workId,p);
 const p2=await s.authorize(),three=s.prepare(targetId,p2),lost=fakeImageProvider(join(s.root,'fake-ledger.sqlite'),{mode:'lost-response'});await s.run(three.workId,p2,lost);
 s.control('setUserOverride',{text:'合成取消未确认任务',scope:{branchId:s.branch,documentIds:[targetId],responsibility:'image'},mode:'cancel',rule:null,expiresAt:null,supersedes:[],startRevisionId:null});
 const other=s.batch.targets[1].objectId,p3=await s.authorize([other]),four=s.prepare(other,p3);await s.run(four.workId,p3,lost);
 const session=s.core.openReviewSession(s.projectId,s.members[0].actorId),receive=(seed,objectId=null,expectedHead=null)=>{const bytes=localPNG(seed);return s.core.receiveLocalImage(s.command('receiveLocalImage',{branchId:s.branch,planId:s.planObject.objectId,planRevisionId:s.planRevision.revisionId,requirementId:s.body.requirements[0].requirementId,objectId,expectedHead,contentHash:hash(bytes),source:localSource}),session,bytes);};
 const local=receive(40),local2=receive(41,local.objectId,local.revisionId);await s.adopt(local.objectId,local.revisionId);await s.human('rejectRevision',{branchId:s.branch,objectId:local.objectId,revisionId:local2.revisionId,expectedSelection:1,baseline:'current',reason:'合成拒用记录保全'});
 const directory=join(s.root,s.projectId),queries=[{type:'localImageTargets',branchId:s.branch},{type:'localImageBytes',objectId:local.objectId,revisionId:local.revisionId},{type:'localImageBytes',objectId:local.objectId,revisionId:local2.revisionId},{type:'imageBatches',branchId:s.branch},{type:'projectControl'},...s.query('executionRuns').map(r=>({type:'executionRun',runId:r.runId})),...s.query('imageTarget',{objectId:targetId}).receipts.map(m=>({type:'imageBytes',attemptId:m.requestId}))].map(q=>({query:{projectId:s.projectId,...q},result:s.core.query({projectId:s.projectId,...q})}));
 const e={projectId:s.projectId,branchId:s.branch,targetId,localObjectId:local.objectId,selection:done.received.revisionId,policy:imagePolicy(s),tables:facts(directory),blobs:contentBytes(directory),queries,statuses:s.query('executionRuns').map(r=>s.query('executionRun',{runId:r.runId}).workItems[0].attempts.at(-1)?.runtime.status).sort()};
 assert.ok(e.statuses.includes('cancel_requested'));assert.ok(e.statuses.includes('unknown'));const file=join(parent,serial+'-expected.json'),backup=join(parent,serial+'-backup');writeFileSync(file,JSON.stringify(e));createBackup({root:s.root,projectId:s.projectId,destination:backup});
 for(const mode of ['offline','workspace']){const profile=`(version 1)(allow default)(deny network*)(deny file-read* (subpath ${JSON.stringify(realpathSync(s.root))}))${mode==='workspace'?'(allow network-inbound (local ip "localhost:*"))(allow network-outbound (remote ip "localhost:*"))':''}`;
 const args=['-p',profile,process.execPath,new URL('./restore.mjs',import.meta.url).pathname,backup,join(parent,serial+'-'+mode),realpathSync(directory),file,mode],r=spawnSync('/usr/bin/sandbox-exec',args,{encoding:'utf8',env:{PATH:process.env.PATH},timeout:60000,maxBuffer:32*1024*1024});scenarios.push({serial,mode,command:['sandbox-exec',...args],exitCode:r.status,stdout:r.stdout,stderr:r.stderr});assert.equal(r.status,0,JSON.stringify(scenarios.at(-1)));}
 assert.deepEqual(facts(directory),e.tables);assert.deepEqual(contentBytes(directory),e.blobs);
}console.log(JSON.stringify({passed:true,realCreativeSamples:false,scenarios},null,2));}catch(e){console.log(JSON.stringify({passed:false,scenarios,error:{message:e.message,stack:e.stack}},null,2));process.exitCode=1;}finally{cleanup.reverse().forEach(f=>f());rmSync(parent,{recursive:true,force:true});}
