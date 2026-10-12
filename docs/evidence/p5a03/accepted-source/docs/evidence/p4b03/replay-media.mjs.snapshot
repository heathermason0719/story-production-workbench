// Real bytes in explicitly synthetic task envelopes. Tests candidate mechanics,
// never qualifies a real submission or approves the user's actual old tasks.
import assert from 'node:assert/strict';
import { readFileSync,writeFileSync,mkdirSync,realpathSync } from 'node:fs';
import { resolve,join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { bailianFixture,fakeSocket,probeWorkspace } from '../../../tests/bailian-fixture.mjs';
import { audioPolicy } from '../../../tests/audio-fixture.mjs';
import { facts,contentBytes } from '../../../tests/p0d-support.mjs';
import { bailianWanAdapter } from '../../../src/bailian-wan-adapter.mjs';
import { bailianCosyAdapter } from '../../../src/bailian-cosy-adapter.mjs';
import { reconcileVideo } from '../../../src/video-runner.mjs';
import { createBackup } from '../../../src/backup.mjs';
import { hash } from '../../../src/contracts.mjs';
const [videoInput,audioInput,output]=process.argv.slice(2);if(!videoInput||!audioInput||!output)throw Error('EXPLICIT_LOCAL_INPUTS_AND_NEW_OUTPUT_REQUIRED');
const raw={video:readFileSync(join(videoInput,'wan3-original-existing-task.mp4')),audio:readFileSync(join(audioInput,'audio-050da229864b9a1cc3903edd86cbe8bfb57630073655ca4a477dd8dc375a9ba7.wav'))};
assert.equal(hash(raw.video),'dd2784c0980be1d6451476ef5c3fa98cec9b6c0b2cb3f1004ff094cd96770472');assert.equal(hash(raw.audio),'050da229864b9a1cc3903edd86cbe8bfb57630073655ca4a477dd8dc375a9ba7');
const out=resolve(output);mkdirSync(out,{mode:0o700});const results=[];
for(const kind of ['video','audio'])for(const serial of [false,true]){
 const label=kind+'-'+(serial?'serial':'short'),folder=join(out,label);mkdirSync(folder,{mode:0o700});
 const s=await bailianFixture({after:()=>{}},kind,serial,null,{authorizationText:'OFFLINE REAL-BYTE REPLAY ONLY: synthetic protocol, not a new provider submission'}),run=s.prepare(),directory=join(s.root,s.projectId),before=facts(directory),calls=[];let claim,received;
 const transport=kind==='audio'?fakeSocket(raw.audio).transport:async r=>{calls.push(r.method??'GET');if(r.method==='POST')return {status:200,bytes:Buffer.from(JSON.stringify({output:{task_id:'offline-real-byte-replay',task_status:'PENDING'}}))};if(r.url.includes('/tasks/'))return {status:200,bytes:Buffer.from(JSON.stringify({output:{task_id:'offline-real-byte-replay',task_status:'SUCCEEDED',video_url:'https://dashscope-a717.oss-accelerate.aliyuncs.com/offline'}}))};assert.deepEqual(r.headers,{});return {status:200,bytes:raw.video};};
 const adapter=(kind==='video'?bailianWanAdapter:bailianCosyAdapter)({workspaceId:probeWorkspace,getApiKey:()=> 'offline-only',transport});
 received=(await s.run(run.workId,s.policy,adapter,{leaseMs:300000,onClaim:a=>claim=a})).received;
 if(kind==='video'){assert.equal(received.status,'unknown');received=await reconcileVideo({core:s.core,projectId:s.projectId,runId:run.runId,attemptId:claim.attemptId,leaseKey:claim.leaseKey,adapter});assert.equal(calls.filter(c=>c==='POST').length,1);}
 assert.equal(received.status,'succeeded');const target=s.query(kind+'Target',{objectId:s.batch.targets[0].objectId});assert.equal(target.candidates.length,1);assert.equal(target.reviews.length,0);assert.equal(target.state.selection,null);assert.equal(target.receipts.length,1);
 // Ordinary command entry cannot approve/adopt generated media.
 for(const type of ['approveRevision','adoptRevision'])assert.throws(()=>s.core.execute(s.command(type,{branchId:s.branch,objectId:target.objectId,revisionId:received.revisionId,expectedSelection:target.state.selectionVersion,baseline:'current',reason:'must reject unsigned automated action'})));
 for(const table of ['decisions','selections','production_authorizations','user_overrides'])if(before[table])assert.deepEqual(facts(directory)[table],before[table]);
 const m=s.query(kind+'Bytes',{attemptId:claim.attemptId}).manifest;assert.equal(m.requestHash,target.requestHash);assert.equal(m.requestId,claim.attemptId);
 if(kind==='audio')assert.equal(m.packaging.originalContentHash,hash(raw.audio));else assert.equal(m.contentHash,hash(raw.video));
 createBackup({root:s.root,projectId:s.projectId,destination:join(folder,'backup')});
 const queries=[{projectId:s.projectId,type:kind+'Target',objectId:target.objectId},{projectId:s.projectId,type:kind+'Bytes',attemptId:claim.attemptId},{projectId:s.projectId,type:'executionRun',runId:run.runId}];
 const expected={real:false,offlineReplay:true,projectId:s.projectId,branchId:s.branch,policy:audioPolicy(s),targets:[{kind,objectId:target.objectId,attemptId:claim.attemptId,revisionId:received.revisionId}],tables:facts(directory),blobs:contentBytes(directory),queries:queries.map(query=>({query,result:s.core.query(query)}))};
 const file=join(folder,'restore-expected.json');writeFileSync(file,JSON.stringify(expected),{flag:'wx',mode:0o600});const recovery=[];
 for(const mode of ['offline','preview']){
  const profile=`(version 1)(allow default)(deny network*)(deny file-read* (subpath ${JSON.stringify(realpathSync(s.root))}))(deny file-read* (subpath ${JSON.stringify(realpathSync(videoInput))}))(deny file-read* (subpath ${JSON.stringify(realpathSync(audioInput))}))${mode==='preview'?'(allow network-inbound (local ip "localhost:*"))(allow network-outbound (remote ip "localhost:*"))':''}`;
  const r=spawnSync('/usr/bin/sandbox-exec',['-p',profile,process.execPath,new URL('./restore.mjs',import.meta.url).pathname,join(folder,'backup'),join(folder,'restored-'+mode),directory,file,mode],{encoding:'utf8',env:{PATH:process.env.PATH},timeout:90000,maxBuffer:1024*1024});let detail;try{detail=JSON.parse(r.stdout);}catch{detail=null;}recovery.push({mode,exitCode:r.status,detail,passed:r.status===0&&detail?.passed===true});
 }
 const report={kind,serial,realCallsThisRun:0,protocol:'synthetic replay of existing real bytes',providerQualified:false,originalHash:hash(raw[kind]),manifest:m,requestHash:target.requestHash,candidateCount:1,reviewCount:0,selection:null,unsignedReviewRejected:true,recovery,passed:recovery.every(r=>r.passed)};
 results.push(report);writeFileSync(join(folder,'results.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx',mode:0o600});
}
const report={passed:results.every(r=>r.passed),realCallsThisRun:0,realProviderQualification:false,humanApprovalPerformed:false,results};writeFileSync(join(out,'results.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx',mode:0o600});console.log(JSON.stringify({passed:report.passed,cases:results.length,realCallsThisRun:0,realProviderQualification:false}));if(!report.passed)process.exitCode=1;
