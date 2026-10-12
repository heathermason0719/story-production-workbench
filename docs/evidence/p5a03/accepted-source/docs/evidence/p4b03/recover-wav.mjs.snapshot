// Explicit local files only. No credentials, transport, re-submission, synthetic
// protocol replay, replacement Attempt, lease resurrection or human approval.
import assert from 'node:assert/strict';
import { readFileSync,writeFileSync,mkdirSync,readdirSync,realpathSync } from 'node:fs';
import { resolve,join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { Core,newId } from '../../../src/core.mjs';
import { createBackup,restoreBackup } from '../../../src/backup.mjs';
import { hash } from '../../../src/contracts.mjs';
import { inspectAudio } from '../../../src/audio-codec.mjs';
import { cosyCompletedAudioResult } from '../../../src/bailian-cosy-adapter.mjs';
import { requireCosyCompletion } from '../../../src/cosy-wav.mjs';
import { facts,contentBytes } from '../../../tests/p0d-support.mjs';

const [inputArg,outputArg]=process.argv.slice(2);if(!inputArg||!outputArg)throw Error('EXPLICIT_LOCAL_INPUT_AND_NEW_OUTPUT_REQUIRED');
const input=resolve(inputArg),output=resolve(outputArg),originalHash='050da229864b9a1cc3903edd86cbe8bfb57630073655ca4a477dd8dc375a9ba7';
const inventory=dir=>Object.fromEntries(readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?Object.entries(inventory(join(dir,e.name))).map(([p,h])=>[e.name+'/'+p,h]):[[e.name,hash(readFileSync(join(dir,e.name)))]]));
const sourceBefore=inventory(input),source=JSON.parse(readFileSync(join(input,'results.json'),'utf8'));
assert.equal(source.kind,'audio');assert.equal(source.realCallMade,true);assert.equal(source.providerQualified,false);assert.equal(source.received.status,'unknown');
assert.equal(source.boundary.workspaceId,'ws-bbvmt4369h4054cj');assert.equal(source.boundary.speech.config.model,'cosyvoice-v1');
const artifact=source.artifacts.find(a=>a.contentHash===originalHash);assert.equal(artifact.file,'audio-'+originalHash+'.wav');
const raw=readFileSync(join(input,artifact.file));assert.equal(raw.length,19500);assert.equal(hash(raw),originalHash);assert.throws(()=>inspectAudio(raw),{code:'INVALID_AUDIO_BYTES'});
mkdirSync(output);const root=join(output,'work'),restored=restoreBackup({backup:join(input,'backup'),destination:root});
const core=new Core(root),projectId=source.projectId,query=(type,p={})=>core.query({projectId,type,...p});
const before=facts(restored.projectDirectory),target=query('audioTarget',{objectId:source.targetId}),run=query('executionRun',{runId:source.runId}),work=run.workItems.find(w=>w.attempts.some(a=>a.attemptId===source.received.attemptId)),attempt=work.attempts.find(a=>a.attemptId===source.received.attemptId);
assert.equal(target.requestHash,source.requestHash);assert.equal(attempt.runtime.status,'unknown');assert.equal(target.candidates.length,0);
const result=cosyCompletedAudioResult({requestId:attempt.attemptId,requestHash:target.requestHash,request:target.request},raw),m=JSON.parse(result.output.text);
requireCosyCompletion(attempt.runtime.events,attempt.attemptId,m.packaging);
assert.equal(m.sampleFrames,9728);assert.deepEqual(raw.subarray(44),result.bytes.subarray(44));for(let i=0;i<raw.length;i++)if(!(i>=4&&i<8)&&!(i>=40&&i<44))assert.equal(raw[i],result.bytes[i]);
const host=core.controlledExecutionHost(attempt.runtime.request.policy),payload={attemptId:attempt.attemptId,workerId:attempt.workerId,output:result.output,sources:work.sources,usage:null,provenance:result.provenance};
const command=type=>({projectId,commandId:newId(),type,expectedVersion:null,payload});
host.observeMedia(command('observeControlledResult'),result.bytes);
const received=host.execute(command('receiveControlledResult'));
assert.equal(received.late,true);assert.equal(received.candidateId??null,null);
const after=query('audioTarget',{objectId:source.targetId}),afterRun=query('executionRun',{runId:source.runId});
assert.equal(after.receipts.length,1);assert.equal(after.candidates.length,0);assert.equal(after.reviews.length,0);assert.equal(after.state.selection,null);assert.equal(afterRun.workItems[0].attempts.length,1);
assert.deepEqual(afterRun.workItems[0].attempts[0].runtime.events.slice(0,attempt.runtime.events.length),attempt.runtime.events);
for(const table of ['decisions','production_authorizations','user_overrides','revisions','agent_candidates','branch_objects'])assert.deepEqual(facts(restored.projectDirectory)[table],before[table]);
const originalBlob=readFileSync(join(restored.projectDirectory,'blobs',originalHash));assert.deepEqual(originalBlob,raw);
writeFileSync(join(output,'original.wav'),raw,{flag:'wx'});writeFileSync(join(output,'derived.wav'),result.bytes,{flag:'wx'});
const probe=spawnSync('ffprobe',['-v','error','-show_entries','stream=codec_name,sample_rate,channels,duration','-of','json',join(output,'original.wav')],{encoding:'utf8',env:{PATH:process.env.PATH}});assert.equal(probe.status,0);
const backup=createBackup({root,projectId,destination:join(output,'backup')});
const expected={projectId,branchId:source.branchId,targetId:source.targetId,runId:source.runId,attemptId:attempt.attemptId,originalHash,derivedHash:m.contentHash,tables:facts(restored.projectDirectory),blobs:contentBytes(restored.projectDirectory),target:after,execution:afterRun};
const expectedFile=join(output,'restore-expected.json');writeFileSync(expectedFile,JSON.stringify(expected),{flag:'wx'});
const recovery=[];
for(const mode of ['offline','loopback']){
 const profile=`(version 1)(allow default)(deny network*)(deny file-read* (subpath ${JSON.stringify(realpathSync(input))}))(deny file-read* (subpath ${JSON.stringify(realpathSync(root))}))${mode==='loopback'?'(allow network-inbound (local ip "localhost:*"))(allow network-outbound (remote ip "localhost:*"))':''}`;
 const r=spawnSync('/usr/bin/sandbox-exec',['-p',profile,process.execPath,new URL('./restore-wav.mjs',import.meta.url).pathname,join(output,'backup'),join(output,'restored-'+mode),expectedFile,root,input,mode],{encoding:'utf8',env:{PATH:process.env.PATH},timeout:60000,maxBuffer:1024*1024});
 let detail;try{detail=JSON.parse(r.stdout);}catch{detail=null;}recovery.push({mode,exitCode:r.status,detail,passed:r.status===0&&detail?.passed===true});
}
assert.deepEqual(inventory(input),sourceBefore);
const report={scope:'Offline recovery of the existing real completed CosyVoice task; no new remote requests',realCallsThisRun:0,originalProbeResultHash:sourceBefore['results.json'],originalProbePreserved:true,sourceFileHashes:sourceBefore,originalProbeStatus:'unknown/not-qualified',projectId,runId:source.runId,attemptId:attempt.attemptId,targetId:source.targetId,requestHash:target.requestHash,protocol:source.protocol,manifest:m,received,originalFFprobe:JSON.parse(probe.stdout),pcmUnchanged:true,onlyChangedOffsets:[{offset:4,bytes:4},{offset:40,bytes:4}],backupSchema:backup.schemaVersion,recovery,originalAndDerivedRecoverable:recovery.every(r=>r.passed),candidateCount:after.candidates.length,reviewCount:after.reviews.length,selection:after.state.selection,additionalGenerationRequiredForByteCompatibility:false,fullRealCandidateChain:false,realSpeechQualified:false,actualAmount:null,limits:['Expired/lost original lease: trusted reception is late only; no candidate or adoption','No new Attempt, no protocol event replay, no lease/authorization extension','Original unknown history retained; no retroactive PASS','Full candidate qualification remains pending; no second real generation authorized']};
writeFileSync(join(output,'results.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({originalAndDerivedRecoverable:report.originalAndDerivedRecoverable,candidateCount:0,realSpeechQualified:false,realCallsThisRun:0}));if(!report.originalAndDerivedRecoverable)process.exitCode=1;
