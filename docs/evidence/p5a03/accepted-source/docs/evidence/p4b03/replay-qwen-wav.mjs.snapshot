// Existing real bytes in explicitly synthetic HTTP envelopes. No provider
// submission, historical Attempt mutation or approval of these candidates.
import assert from 'node:assert/strict';
import { readFileSync,writeFileSync,mkdirSync,realpathSync } from 'node:fs';
import { resolve,join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { qwenFixture,qwenTransport,qwenWorkspace } from '../../../tests/qwen-speech-fixture.mjs';
import { audioPolicy } from '../../../tests/audio-fixture.mjs';
import { facts,contentBytes } from '../../../tests/p0d-support.mjs';
import { bailianQwenSpeech } from '../../../src/bailian-qwen-speech.mjs';
import { createBackup } from '../../../src/backup.mjs';
import { hash } from '../../../src/contracts.mjs';
const [inputArg,outputArg]=process.argv.slice(2);if(!inputArg||!outputArg)throw Error('EXPLICIT_LOCAL_INPUT_AND_NEW_PRIVATE_OUTPUT_REQUIRED');
const input=resolve(inputArg),out=resolve(outputArg),sourceBytes=readFileSync(join(input,'results.json')),source=JSON.parse(sourceBytes);
const raw=readFileSync(join(input,'audio-83731ee098f0f9bb714fa52f1b84e041065ddc7928c53e69339f6806b7b06359.wav'));
assert.equal(hash(raw),'83731ee098f0f9bb714fa52f1b84e041065ddc7928c53e69339f6806b7b06359');assert.equal(source.realCallMade,true);assert.equal(source.received.status,'unknown');
const origin={originalProbeResultHash:hash(sourceBytes),originalAttemptId:source.received.attemptId,originalRemoteId:source.artifacts[0].remoteId,originalHash:hash(raw),originalProbeStatus:'unknown/not-qualified',binding:'Actual bytes and source report verified locally; new HTTP events/IDs are synthetic, never supplier completion of the new Attempt'};
mkdirSync(out,{mode:0o700});const results=[];
for(const serial of [false,true]){
 const folder=join(out,serial?'serial':'short');mkdirSync(folder,{mode:0o700});
 const s=await qwenFixture({after:()=>{}},serial,{authorizationText:'OFFLINE EXISTING QWEN BYTE REPLAY: synthetic protocol; no real submission authority'}),run=s.prepare(),directory=join(s.root,s.projectId),before=facts(directory),calls=[];let claim;
 const adapter=bailianQwenSpeech({workspaceId:qwenWorkspace,getApiKey:()=> 'offline-only',transport:qwenTransport({bytes:raw,calls})});
 const received=(await s.run(run.workId,s.policy,adapter,{leaseMs:300000,onClaim:a=>claim=a})).received;
 assert.equal(received.status,'succeeded');assert.equal(calls.filter(c=>c.method==='POST').length,1);assert.deepEqual(calls[1].headers,{});
 const target=s.query('audioTarget',{objectId:s.batch.targets[0].objectId}),m=s.query('audioBytes',{attemptId:claim.attemptId}).manifest;
 assert.equal(target.candidates.length,1);assert.equal(target.reviews.length,0);assert.equal(target.state.selection,null);assert.equal(m.packaging.originalContentHash,hash(raw));
 assert.equal(m.contentHash,'24c85ff687d54c57ab22a6022906f5cf2ca713f60e76a41048cec674167d927e');assert.equal(m.sampleFrames,22932);assert.equal(m.voice.revisionId,s.systemVoice.revisionId);assert.equal(m.requestHash,target.requestHash);assert.equal(target.request.cue.source.text,'你好。');
 for(const type of ['approveRevision','adoptRevision'])assert.throws(()=>s.core.execute(s.command(type,{branchId:s.branch,objectId:target.objectId,revisionId:received.revisionId,expectedSelection:target.state.selectionVersion,baseline:'current',reason:'unsigned offline action'})));
 for(const table of ['decisions','selections','production_authorizations','user_overrides'])if(before[table])assert.deepEqual(facts(directory)[table],before[table]);
 createBackup({root:s.root,projectId:s.projectId,destination:join(folder,'backup')});
 const queries=[{projectId:s.projectId,type:'audioTarget',objectId:target.objectId},{projectId:s.projectId,type:'audioBytes',attemptId:claim.attemptId},{projectId:s.projectId,type:'executionRun',runId:run.runId}],expected={real:false,offlineReplay:true,projectId:s.projectId,branchId:s.branch,policy:audioPolicy(s),targets:[{kind:'audio',objectId:target.objectId,attemptId:claim.attemptId,revisionId:received.revisionId}],tables:facts(directory),blobs:contentBytes(directory),queries:queries.map(query=>({query,result:s.core.query(query)}))};
 const file=join(folder,'restore-expected.json');writeFileSync(file,JSON.stringify(expected),{flag:'wx',mode:0o600});const recovery=[];
 for(const mode of ['offline','preview']){
  const profile=`(version 1)(allow default)(deny network*)(deny file-read* (subpath ${JSON.stringify(realpathSync(s.root))}))(deny file-read* (subpath ${JSON.stringify(realpathSync(input))}))${mode==='preview'?'(allow network-inbound (local ip "localhost:*"))(allow network-outbound (remote ip "localhost:*"))':''}`;
  const r=spawnSync('/usr/bin/sandbox-exec',['-p',profile,process.execPath,new URL('./restore.mjs',import.meta.url).pathname,join(folder,'backup'),join(folder,'restored-'+mode),directory,file,mode],{encoding:'utf8',env:{PATH:process.env.PATH},timeout:90000,maxBuffer:1024*1024});let detail;try{detail=JSON.parse(r.stdout);}catch{detail=null;}recovery.push({mode,exitCode:r.status,detail,passed:r.status===0&&detail?.passed===true});
 }
 const report={serial,realCallsThisRun:0,protocol:'synthetic HTTP replay',providerQualified:false,origin,manifest:m,requestHash:target.requestHash,candidateCount:1,reviewCount:0,selection:null,unsignedReviewRejected:true,recovery,passed:recovery.every(r=>r.passed)};
 results.push(report);writeFileSync(join(folder,'results.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx',mode:0o600});
}
assert.equal(hash(readFileSync(join(input,'results.json'))),origin.originalProbeResultHash);
const report={passed:results.every(r=>r.passed),realCallsThisRun:0,realProviderQualification:false,humanApprovalPerformed:false,results};writeFileSync(join(out,'results.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx',mode:0o600});console.log(JSON.stringify({passed:report.passed,cases:2,realCallsThisRun:0,realProviderQualification:false}));if(!report.passed)process.exitCode=1;
