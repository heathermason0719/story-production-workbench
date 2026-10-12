import { mkdirSync,writeFileSync,readFileSync,existsSync,realpathSync } from 'node:fs';
import { resolve,join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { bailianFixture,fakeSocket,probeWorkspace,videoPrompt,speechText } from '../../../tests/bailian-fixture.mjs';
import { audioPolicy } from '../../../tests/audio-fixture.mjs';
import { facts,contentBytes } from '../../../tests/p0d-support.mjs';
import { syntheticVideo } from '../../../src/video-codec.mjs';
import { syntheticSpeech } from '../../../src/audio-codec.mjs';
import { wanConfig,cosyConfig,protocolFacts } from '../../../src/bailian-contract.mjs';
import { bailianWanAdapter } from '../../../src/bailian-wan-adapter.mjs';
import { bailianCosyAdapter } from '../../../src/bailian-cosy-adapter.mjs';
import { reconcileVideo } from '../../../src/video-runner.mjs';
import { createBackup } from '../../../src/backup.mjs';
import { hash } from '../../../src/contracts.mjs';
import { costBoundary,probeAuthorization,probeAuthorizationText } from './probe-authorization.mjs';

export const boundary={region:'cn-beijing',workspaceId:probeWorkspace,video:{config:wanConfig(probeWorkspace),prompt:videoPrompt,endpoint:`https://${probeWorkspace}.cn-beijing.maas.aliyuncs.com/api/v1/services/aigc/video-generation/video-synthesis`,maxSubmissions:1},speech:{config:cosyConfig(probeWorkspace),text:speechText,endpoint:`wss://${probeWorkspace}.cn-beijing.maas.aliyuncs.com/api-ws/v1/inference`,maxTasks:1},credentials:'explicit host environment DASHSCOPE_API_KEY only',externalMaterials:'Only exact video prompt OR exact cue text and listed protocol parameters; no context snapshot, script, voice samples, photos, user assets or private paths',automaticRetry:false,amount:null,freeQuotaVerified:false,costPolicy:costBoundary,remoteCancel:'not implemented; local stop only'};
const invocation=probeAuthorization(process.argv.slice(2));
const fixture=invocation.mode==='fixture';
if(invocation.mode==='summary'){console.log(JSON.stringify({realCallMade:false,status:'authorization-required',boundary},null,2));process.exit(0);}
const {kind,destination,costAuthorization}=invocation;
// These declarations describe the selected frozen task, not measured account facts.
if(costAuthorization.userConsoleConfirmation)Object.assign(costAuthorization.userConsoleConfirmation,{workspaceId:probeWorkspace,region:boundary.region,model:kind==='video'?boundary.video.config.model:boundary.speech.config.model});
// This command is deliberately one modality at a time. A new output directory
// is not permission for another generation. Current conversation approval is
// always required; an exhausted/failed task is never automatically retried.
if(!fixture&&!process.env.DASHSCOPE_API_KEY?.trim())throw Error('EXPLICIT_HOST_CREDENTIAL_REQUIRED');
const out=resolve(destination);if(existsSync(out))throw Error('RESULT_DIRECTORY_EXISTS');mkdirSync(out,{mode:0o700});
const root=new URL('../../../',import.meta.url),paths=['src/bailian-contract.mjs','src/bailian-transport.mjs','src/bailian-wan-adapter.mjs','src/bailian-cosy-adapter.mjs','src/cosy-wav.mjs','src/media-runner.mjs','src/controlled-runner.mjs','src/video.mjs','src/audio.mjs','src/video-codec.mjs','src/audio-codec.mjs','src/core.mjs','src/control.mjs','src/execution.mjs','src/execution-control.mjs','src/media-reception.mjs','src/backup.mjs','tests/bailian-fixture.mjs','tests/av-fixture.mjs','tests/video-fixture.mjs','tests/audio-fixture.mjs','docs/evidence/p4b03/real.mjs','docs/evidence/p4b03/probe-authorization.mjs','docs/evidence/p4b03/restore.mjs'];
const sourceSha256=Object.fromEntries(paths.map(p=>[p,hash(readFileSync(new URL(p,root)))]));
writeFileSync(join(out,'intent.json'),JSON.stringify({kind,boundary,costAuthorization,sourceSha256},null,2),{flag:'wx',mode:0o600});
const s=await bailianFixture({after:()=>{}},kind,false,null,{authorizationText:probeAuthorizationText({workspaceId:probeWorkspace,kind,costAuthorization})});
const run=s.prepare(),artifacts=[];let claim,received,error=null;
// Private recovery locator stays with the host project, never in shared logs.
writeFileSync(join(s.root,'bailian-probe.json'),JSON.stringify({kind,projectId:s.projectId,branchId:s.branch,targetId:s.batch.targets[0].objectId,runId:run.runId,policy:s.policy}),{flag:'wx',mode:0o600});
const onArtifact=a=>{const name=a.kind+'-'+a.contentHash+'.'+(a.kind==='video'?'mp4':'wav');if(!existsSync(join(out,name)))writeFileSync(join(out,name),a.bytes,{flag:'wx',mode:0o600});artifacts.push({file:name,contentHash:a.contentHash,byteLength:a.bytes.length,remoteId:a.remoteId,transformation:a.transformation});};
let transport;
if(fixture){
 if(kind==='audio')transport=fakeSocket(syntheticSpeech({text:speechText})).transport;
 else{const bytes=syntheticVideo({width:480,height:480,fps:30,frameCount:150});transport=async r=>{
  if(r.method==='POST')return {status:200,bytes:Buffer.from(JSON.stringify({request_id:'synthetic-submit',output:{task_id:'synthetic-wan',task_status:'PENDING'}}))};
  if(r.url.includes('/tasks/'))return {status:200,bytes:Buffer.from(JSON.stringify({request_id:'synthetic-query',output:{task_id:'synthetic-wan',task_status:'SUCCEEDED',video_url:'https://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/synthetic'},usage:{duration:5,fps:30}}))};
  return {status:200,bytes};
 };}
}
const adapter=(kind==='video'?bailianWanAdapter:bailianCosyAdapter)({workspaceId:probeWorkspace,allowNetwork:!fixture,transport,getApiKey:fixture?()=> 'synthetic-only':()=>process.env.DASHSCOPE_API_KEY,onArtifact});
try{
 const result=await s.run(run.workId,s.policy,adapter,{leaseMs:300000,onClaim:a=>claim=a});received=result.received;
 if(kind==='video'&&received.status==='unknown'){
  const start=Date.now();
  while(Date.now()-start<270000&&Date.now()<claim.leaseUntil-35000){
   const runtime=s.query('executionRun',{runId:run.runId}).workItems[0].attempts[0].runtime;
   if(!protocolFacts(runtime.events).some(f=>f.stage==='submitted'&&f.taskId))break;
   // Queries and result download cannot submit. Stop before the original
   // bounded lease expires. Later manual query can retain only a late result.
   received=await reconcileVideo({core:s.core,projectId:s.projectId,runId:run.runId,attemptId:claim.attemptId,leaseKey:claim.leaseKey,adapter});
   if(received.status!=='unknown')break;
   await new Promise(r=>setTimeout(r,15000));
  }
 }
}catch(e){error=/^[A-Z_]+$/.test(e.code??'')?e.code:'PROBE_FAILED_UNCONFIRMED';}
const target=s.query(kind+'Target',{objectId:s.batch.targets[0].objectId}),execution=s.query('executionRun',{runId:run.runId});
const backup=createBackup({root:s.root,projectId:s.projectId,destination:join(out,'backup')});
const productionPathPassed=received?.status==='succeeded'&&target.receipts.length===1&&target.candidates.length===1&&target.state.selection===null&&target.reviews.length===0;
const recovery=[];
if(productionPathPassed){
 const directory=join(s.root,s.projectId),queries=[{projectId:s.projectId,type:kind+'Target',objectId:target.objectId},{projectId:s.projectId,type:kind+'Bytes',attemptId:claim.attemptId},{projectId:s.projectId,type:'executionRun',runId:run.runId}];
 const expected={real:!fixture,projectId:s.projectId,branchId:s.branch,policy:audioPolicy(s),targets:[{kind,objectId:target.objectId,attemptId:claim.attemptId,revisionId:received.revisionId}],tables:facts(directory),blobs:contentBytes(directory),queries:queries.map(query=>({query,result:s.core.query(query)}))};
 const expectedFile=join(out,'restore-expected.json');writeFileSync(expectedFile,JSON.stringify(expected),{flag:'wx',mode:0o600});
 for(const mode of ['offline','preview']){
  const profile=`(version 1)(allow default)(deny network*)(deny file-read* (subpath ${JSON.stringify(realpathSync(s.root))}))${mode==='preview'?'(allow network-inbound (local ip "localhost:*"))(allow network-outbound (remote ip "localhost:*"))':''}`;
  const r=spawnSync('/usr/bin/sandbox-exec',['-p',profile,process.execPath,new URL('./restore.mjs',import.meta.url).pathname,join(out,'backup'),join(out,'restored-'+mode),directory,expectedFile,mode],{encoding:'utf8',env:{PATH:process.env.PATH},timeout:90000,maxBuffer:1024*1024});
  let result;try{result=JSON.parse(r.stdout);}catch{result=null;}recovery.push({mode,exitCode:r.status,passed:r.status===0&&result?.passed===true,result,error:r.error?.code??null});
 }
}
// Production reception/preview is only the technical half of final acceptance.
// This probe cannot issue a human decision. Final provider qualification is
// closed by independent human review and a subsequent backup verification.
const qualified=productionPathPassed&&recovery.length===2&&recovery.every(r=>r.passed);
if(!fixture&&qualified){
 const policy=audioPolicy(s);
 for(const project of policy.projects)for(const member of project.access)member.actions=['approveRevision','adoptRevision'];
 writeFileSync(join(out,'review-policy.json'),JSON.stringify(policy,null,2),{flag:'wx',mode:0o600});
 // A human can launch the existing workspace over restored-preview with this
 // private policy. No automatic confirmation, adoption or model execution.
}
const report={kind,realCallMade:!fixture,providerQualified:false,providerProductionQualified:!fixture&&qualified,humanReviewPending:!fixture&&qualified,productionPathPassed,engineeringOnly:fixture,alphaReady:false,boundary,costAuthorization,sourceSha256,projectId:s.projectId,branchId:s.branch,runId:run.runId,targetId:target.objectId,requestHash:target.requestHash,received:received??null,error,media:target.receipts,artifacts,protocol:execution.workItems.flatMap(w=>w.attempts.flatMap(a=>protocolFacts(a.runtime.events))),selection:target.state.selection,reviews:target.reviews,usageTokens:null,amount:null,freeQuotaVerified:false,backup:{schemaVersion:backup.schemaVersion},recovery,limits:['Generated media remains unapproved and unadopted; preview only, no human creative quality claim','Provider billing/quota is not observable or hard capped here','No automatic second attempt; query unavailable without a durable task ID','A video beyond the bounded lease requires late retention, not automatic adoption','Original bytes retained even if incompatible; no silent conversion']};
writeFileSync(join(out,'results.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx',mode:0o600});
console.log(JSON.stringify({kind,realCallMade:!fixture,providerQualified:false,providerProductionQualified:!fixture&&qualified,humanReviewPending:!fixture&&qualified,status:qualified?(fixture?'fixture-host-passed':'production-qualified-awaiting-human-review'):'not-qualified',resultFile:join(out,'results.json')},null,2));
if(!qualified)process.exitCode=1;
