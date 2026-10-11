// Offline append to an isolated copy of the original real task. Never submit,
// query a service, replay provider events, renew a lease or approve a revision.
import assert from 'node:assert/strict';
import { readFileSync,writeFileSync,mkdirSync,readdirSync,realpathSync } from 'node:fs';
import { resolve,join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { Core,newId } from '../../../src/core.mjs';
import { createBackup,restoreBackup } from '../../../src/backup.mjs';
import { hash } from '../../../src/contracts.mjs';
import { inspectVideo,nativeVideoDisplay } from '../../../src/video-codec.mjs';
import { bailianWanAdapter } from '../../../src/bailian-wan-adapter.mjs';
import { protocolFacts } from '../../../src/bailian-contract.mjs';
import { facts,contentBytes } from '../../../tests/p0d-support.mjs';
const [inputArg,outputArg]=process.argv.slice(2);if(!inputArg||!outputArg)throw Error('EXPLICIT_LOCAL_INPUT_AND_NEW_OUTPUT_REQUIRED');
const input=resolve(inputArg),output=resolve(outputArg),originalHash='dd2784c0980be1d6451476ef5c3fa98cec9b6c0b2cb3f1004ff094cd96770472';
const inventory=dir=>Object.fromEntries(readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?Object.entries(inventory(join(dir,e.name))).map(([p,h])=>[e.name+'/'+p,h]):[[e.name,hash(readFileSync(join(dir,e.name)))]]));
const sourceBefore=inventory(input),source=JSON.parse(readFileSync(join(input,'results.json'),'utf8'));
assert.equal(source.kind,'video');assert.equal(source.realCallMade,true);assert.equal(source.providerQualified,false);assert.equal(source.received.status,'unknown');assert.equal(source.boundary.workspaceId,'ws-bbvmt4369h4054cj');
const raw=readFileSync(join(input,'wan3-original-existing-task.mp4'));assert.equal(hash(raw),originalHash);assert.equal(raw.length,3126185);
const actual=inspectVideo(raw),display=nativeVideoDisplay(raw,640,640);assert.equal(actual.frameCount,150);assert.equal(actual.durationMs,5000);
mkdirSync(output,{mode:0o700});const root=join(output,'work'),restored=restoreBackup({backup:join(input,'backup'),destination:root});
const core=new Core(root),projectId=source.projectId,query=(type,p={})=>core.query({projectId,type,...p});
const before=facts(restored.projectDirectory),target=query('videoTarget',{objectId:source.targetId}),run=query('executionRun',{runId:source.runId}),work=run.workItems.find(w=>w.attempts.some(a=>a.attemptId===source.received.attemptId)),attempt=work.attempts.find(a=>a.attemptId===source.received.attemptId);
assert.equal(target.requestHash,source.requestHash);assert.equal(attempt.runtime.status,'unknown');assert.equal(target.candidates.length,0);
const protocol=protocolFacts(attempt.runtime.events),submitted=protocol.filter(e=>e.stage==='submitted');assert.equal(submitted.length,1);const taskId=submitted[0].taskId;assert.ok(protocol.some(e=>e.stage==='SUCCEEDED'&&e.taskId===taskId));
// This is an explicit local response reconstruction using the user's retained
// file and persisted success identity. No invented query event is appended.
// The historical probe did not itself download/hash these bytes; keep that
// provenance gap visible. This reconstruction is NOT a new real-path PASS.
const calls=[];const adapter=bailianWanAdapter({workspaceId:source.boundary.workspaceId,getApiKey:()=> 'offline-placeholder',transport:async r=>{calls.push({method:r.method??'GET',headersEmpty:Object.keys(r.headers).length===0});assert.notEqual(r.method,'POST');return calls.length===1?{status:200,bytes:Buffer.from(JSON.stringify({output:{task_id:taskId,task_status:'SUCCEEDED',video_url:'https://dashscope-a717.oss-accelerate.aliyuncs.com/offline-existing-file'}}))}:{status:200,bytes:raw};}});
const result=await adapter.query({requestId:attempt.attemptId,media:{request:target.request,requestHash:target.requestHash},events:attempt.runtime.events});assert.equal(result.status,'succeeded');assert.equal(calls.length,2);assert.equal(calls[1].headersEmpty,true);assert.deepEqual(result.bytes,raw);
const host=core.controlledExecutionHost(attempt.runtime.request.policy),payload={attemptId:attempt.attemptId,workerId:attempt.workerId,output:result.output,sources:work.sources,usage:null,provenance:result.provenance},command=type=>({projectId,commandId:newId(),type,expectedVersion:null,payload});
host.observeMedia(command('observeControlledResult'),raw);const received=host.execute(command('receiveControlledResult'));assert.equal(received.late,true);assert.equal(received.candidateId??null,null);
const after=query('videoTarget',{objectId:source.targetId}),afterRun=query('executionRun',{runId:source.runId});assert.equal(after.receipts.length,1);assert.equal(after.candidates.length,0);assert.equal(after.reviews.length,0);assert.equal(after.state.selection,null);assert.equal(afterRun.workItems[0].attempts.length,1);
assert.deepEqual(afterRun.workItems[0].attempts[0].runtime.events.slice(0,attempt.runtime.events.length),attempt.runtime.events);
for(const table of ['decisions','production_authorizations','user_overrides','revisions','agent_candidates','branch_objects'])assert.deepEqual(facts(restored.projectDirectory)[table],before[table]);
writeFileSync(join(output,'original.mp4'),raw,{flag:'wx',mode:0o600});createBackup({root,projectId,destination:join(output,'backup')});
const expected={projectId,branchId:source.branchId,targetId:source.targetId,runId:source.runId,attemptId:attempt.attemptId,originalHash,tables:facts(restored.projectDirectory),blobs:contentBytes(restored.projectDirectory),target:after,execution:afterRun};const expectedFile=join(output,'restore-expected.json');writeFileSync(expectedFile,JSON.stringify(expected),{flag:'wx',mode:0o600});
const recovery=[];for(const mode of ['offline','loopback']){
 const profile=`(version 1)(allow default)(deny network*)(deny file-read* (subpath ${JSON.stringify(realpathSync(input))}))(deny file-read* (subpath ${JSON.stringify(realpathSync(root))}))${mode==='loopback'?'(allow network-inbound (local ip "localhost:*"))(allow network-outbound (remote ip "localhost:*"))':''}`;
 const r=spawnSync('/usr/bin/sandbox-exec',['-p',profile,process.execPath,new URL('./restore-video.mjs',import.meta.url).pathname,join(output,'backup'),join(output,'restored-'+mode),expectedFile,root,input,mode],{encoding:'utf8',env:{PATH:process.env.PATH},timeout:90000,maxBuffer:1024*1024});let detail;try{detail=JSON.parse(r.stdout);}catch{detail=null;}recovery.push({mode,exitCode:r.status,detail,passed:r.status===0&&detail?.passed===true});
}
assert.deepEqual(inventory(input),sourceBefore);
const report={scope:'Offline reuse of an externally downloaded existing Wan task artifact, user identified; persisted provider task success, not an adapter download at the time of the real probe',realCallsThisRun:0,realVideoQualified:false,fullRealCandidateChain:false,originalProbePreserved:true,originalProbeResultHash:sourceBefore['results.json'],sourceFileHashes:sourceBefore,originalProbeStatus:'unknown/not-qualified',projectId,runId:source.runId,targetId:source.targetId,attemptId:attempt.attemptId,taskId,requestHash:target.requestHash,manifest:JSON.parse(result.output.text),display,received,recovery,originalRecoverable:recovery.every(r=>r.passed),candidateCount:0,reviewCount:0,selection:null,protocol,actualAmount:null,sourceRelationship:'User-confirmed existing task download; original file SHA verified locally. No historical original-bytes callback or signed URL fabricated.',transformation:'none',limits:['Expired original Attempt retained as late; no lease resurrection or new task','Two in-memory transport responses test the adapter only; no external requests','Final real candidate and human review qualification pending']};
writeFileSync(join(output,'results.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx',mode:0o600});console.log(JSON.stringify({originalRecoverable:report.originalRecoverable,realVideoQualified:false,candidateCount:0,realCallsThisRun:0}));if(!report.originalRecoverable)process.exitCode=1;
