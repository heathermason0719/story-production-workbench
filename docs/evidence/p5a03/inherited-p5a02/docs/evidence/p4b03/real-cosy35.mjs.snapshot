// No args: frozen reviewable summary, no key reads. Each explicit invocation
// grants ONE stage only. Creating a voice never connects to speech synthesis.
import assert from 'node:assert/strict';
import { readFileSync,writeFileSync,mkdirSync,existsSync,lstatSync,realpathSync } from 'node:fs';
import { resolve,join,dirname } from 'node:path';
import { spawnSync } from 'node:child_process';
import { hash,canonical } from '../../../src/contracts.mjs';
import { bailianVoiceDesign } from '../../../src/bailian-voice-design.mjs';
import { bailianCosyAdapter } from '../../../src/bailian-cosy-adapter.mjs';
import { cosy35Config,protocolFacts } from '../../../src/bailian-contract.mjs';
import { validateDesignedVoice,designedSpeechText } from '../../../src/cosy-design-contract.mjs';
import { inspectAudio,syntheticSpeech } from '../../../src/audio-codec.mjs';
import { createBackup } from '../../../src/backup.mjs';
import { facts,contentBytes } from '../../../tests/p0d-support.mjs';
import { cosy35Fixture,designTransport } from '../../../tests/cosy35-fixture.mjs';
import { fakeSocket } from '../../../tests/bailian-fixture.mjs';
import { audioPolicy } from '../../../tests/audio-fixture.mjs';
import { cosy35Authorization,cosy35Boundary } from './cosy35-authorization.mjs';
const invocation=cosy35Authorization(process.argv.slice(2));
if(invocation.mode==='summary'){console.log(JSON.stringify({status:'separate-stage-authorization-required',realCallMade:false,boundary:cosy35Boundary},null,2));process.exit(0);}
const fixture=invocation.mode==='fixture',workspaceId=cosy35Boundary.workspaceId,out=resolve(invocation.output);if(existsSync(out))throw Error('RESULT_DIRECTORY_EXISTS');
let design=null,preview=null,designReportHash=null;
if(invocation.stage==='speech'){
 const file=resolve(invocation.voiceResult),stat=lstatSync(file);if(!stat.isFile()||stat.isSymbolicLink()||stat.uid!==process.getuid()||(!fixture&&(stat.mode&0o077)))throw Error('UNTRUSTED_DESIGN_RESULT');
 const raw=readFileSync(file),report=JSON.parse(raw);designReportHash=hash(raw);
 if(report.stage!=='design'||report.mode!==invocation.mode||report.realCallMade!==!fixture||report.result?.status!=='succeeded')throw Error('COMPLETED_SAME_MODE_DESIGN_REQUIRED');
 design=validateDesignedVoice(report.result.receipt,workspaceId);if(design.voiceId!==invocation.voiceId||report.result.receiptHash!==hash(canonical(design)))throw Error('EXACT_DESIGNED_VOICE_REQUIRED');
 // Fixed sibling only, never a response-supplied URL or path.
 preview=readFileSync(join(dirname(file),'preview.wav'));const actual=inspectAudio(preview,{maxBytes:4*1024*1024,maxDurationMs:30000});
 assert.equal(hash(preview),design.preview.contentHash);for(const [k,v] of Object.entries(design.preview))if(k!=='contentHash')assert.equal(actual[k],v);assert.ok(actual.nonSilentFrames);
}
// Guards and source/voice checks all precede credential access and external I/O.
if(!fixture&&!process.env.DASHSCOPE_API_KEY?.trim())throw Error('EXPLICIT_HOST_CREDENTIAL_REQUIRED');
mkdirSync(out,{mode:0o700});
const files=['src/bailian-contract.mjs','src/cosy-design-contract.mjs','src/bailian-voice-design.mjs','src/bailian-cosy-adapter.mjs','src/bailian-transport.mjs','src/cosy-wav.mjs','src/audio.mjs','src/audio-basis.mjs','src/audio-codec.mjs','src/media-runner.mjs','src/media-reception.mjs','src/controlled-runner.mjs','src/execution-control.mjs','src/backup.mjs','tests/cosy35-fixture.mjs','tests/audio-fixture.mjs','tests/av-fixture.mjs','docs/evidence/p4b03/real-cosy35.mjs','docs/evidence/p4b03/cosy35-authorization.mjs','docs/evidence/p4b03/restore.mjs','docs/evidence/p4b03/restore-cosy35.mjs'];
const sourceSha256=Object.fromEntries(files.map(p=>[p,hash(readFileSync(new URL('../../../'+p,import.meta.url)))]));
const base={stage:invocation.stage,mode:invocation.mode,serial:invocation.serial,realCallMade:!fixture,boundary:cosy35Boundary,costAuthorization:invocation.costAuthorization,sourceSha256,designReportHash,providerQualified:false,amount:null,accountStateVerifiedByProgram:false};
writeFileSync(join(out,'intent.json'),JSON.stringify({...base,voiceId:design?.voiceId??null},null,2),{flag:'wx',mode:0o600});
const key=fixture?()=> 'synthetic-only':()=>process.env.DASHSCOPE_API_KEY;
if(invocation.stage==='design'){
 const events=[],artifacts=[],adapter=bailianVoiceDesign({workspaceId,getApiKey:key,allowNetwork:!fixture,transport:fixture?designTransport():undefined,onEvent:e=>events.push(e),onArtifact:a=>{writeFileSync(join(out,'preview.wav'),a.bytes,{flag:'wx',mode:0o600});artifacts.push({contentHash:a.contentHash,byteLength:a.bytes.length,transformation:a.transformation});}});
 const result=await adapter.create();writeFileSync(join(out,'results.json'),JSON.stringify({...base,result,events,artifacts,speechTasksStarted:0,humanVoiceAcceptance:false,limits:['Voice provisioning only, not a Cue candidate or human review','At most one creation and one readiness query; unknown consumes the opportunity; no retry/list/delete','Preview original bytes retained; no v1 WAV repair assumed']},null,2)+'\n',{flag:'wx',mode:0o600});
 console.log(JSON.stringify({stage:'design',status:result.status,voiceId:result.receipt?.voiceId??result.observedVoiceId??null,realCallMade:!fixture,speechTasksStarted:0}));if(result.status!=='succeeded')process.exitCode=1;
}else{
 const costText=fixture?'仅离线v3.5文字设计音色协议fixture，无真实授权':`用户单独授权cosyvoice-v3.5-flash和准确设计音色${design.voiceId}合成“${designedSpeechText}”一次；仅免费，不接受额外费用、不重试或换模型。用户确认有效免费余额足够、用完即停已生效，并已接受此设计音色；程序未核验账户状态或供应商零费用保证。`;
 const s=await cosy35Fixture({after:()=>{}},design,invocation.serial,{authorizationText:costText}),run=s.prepare(),artifacts=[];let claim,received=null,error=null;
 writeFileSync(join(out,'design-receipt.json'),canonical(design),{flag:'wx',mode:0o600});writeFileSync(join(out,'preview.wav'),preview,{flag:'wx',mode:0o600});
 const adapter=bailianCosyAdapter({workspaceId,config:cosy35Config(workspaceId,design),getApiKey:key,allowNetwork:!fixture,transport:fixture?fakeSocket(syntheticSpeech({text:designedSpeechText})).transport:undefined,onArtifact:a=>{writeFileSync(join(out,'audio-'+a.contentHash+'.wav'),a.bytes,{flag:'wx',mode:0o600});artifacts.push({contentHash:a.contentHash,byteLength:a.bytes.length,transformation:a.transformation});}});
 try{received=(await s.run(run.workId,s.policy,adapter,{leaseMs:300000,onClaim:a=>claim=a})).received;}catch(e){error=/^[A-Z_]+$/.test(e.code??'')?e.code:'PROBE_FAILED_UNCONFIRMED';}
 const target=s.query('audioTarget',{objectId:s.batch.targets[0].objectId}),execution=s.query('executionRun',{runId:run.runId}),directory=join(s.root,s.projectId),recovery=[];
 createBackup({root:s.root,projectId:s.projectId,destination:join(out,'backup')});
 const productionPathPassed=received?.status==='succeeded'&&target.candidates.length===1&&target.receipts.length===1&&target.reviews.length===0&&target.state.selection===null;
 if(productionPathPassed){const queries=[{projectId:s.projectId,type:'audioTarget',objectId:target.objectId},{projectId:s.projectId,type:'audioBytes',attemptId:claim.attemptId},{projectId:s.projectId,type:'executionRun',runId:run.runId}],expected={real:!fixture,projectId:s.projectId,branchId:s.branch,policy:audioPolicy(s),targets:[{kind:'audio',objectId:target.objectId,attemptId:claim.attemptId,revisionId:received.revisionId}],tables:facts(directory),blobs:contentBytes(directory),queries:queries.map(query=>({query,result:s.core.query(query)}))},file=join(out,'restore-expected.json');writeFileSync(file,JSON.stringify(expected),{flag:'wx',mode:0o600});
  for(const mode of ['offline','preview']){const profile=`(version 1)(allow default)(deny network*)(deny file-read* (subpath ${JSON.stringify(realpathSync(s.root))}))(deny file-read* (subpath ${JSON.stringify(realpathSync(dirname(resolve(invocation.voiceResult))))}))${mode==='preview'?'(allow network-inbound (local ip "localhost:*"))(allow network-outbound (remote ip "localhost:*"))':''}`;
   const r=spawnSync('/usr/bin/sandbox-exec',['-p',profile,process.execPath,new URL('./restore-cosy35.mjs',import.meta.url).pathname,join(out,'backup'),join(out,'restored-'+mode),directory,file,mode,dirname(resolve(invocation.voiceResult))],{encoding:'utf8',env:{PATH:process.env.PATH},timeout:90000,maxBuffer:1024*1024});let result;try{result=JSON.parse(r.stdout);}catch{result=null;}recovery.push({mode,exitCode:r.status,result,passed:r.status===0&&result?.passed===true});
  }
 }
 const passed=productionPathPassed&&recovery.length===2&&recovery.every(r=>r.passed);
 if(!fixture&&passed){const policy=audioPolicy(s);for(const p of policy.projects)for(const a of p.access)a.actions=['approveRevision','adoptRevision'];writeFileSync(join(out,'review-policy.json'),JSON.stringify(policy),{flag:'wx',mode:0o600});}
 const report={...base,projectId:s.projectId,branchId:s.branch,runId:run.runId,targetId:target.objectId,requestHash:target.requestHash,voiceDesign:design,received,error,artifacts,protocol:execution.workItems.flatMap(w=>w.attempts.flatMap(a=>protocolFacts(a.runtime.events))),media:target.receipts,candidates:target.candidates.length,reviews:target.reviews,selection:target.state.selection,productionPathPassed,providerProductionQualified:!fixture&&passed,humanReviewPending:!fixture&&passed,recovery,limits:['v3.5 actual output compatibility is pending a separately authorized real call; original bytes retained on rejection','Strict WAV only; v1 sentinel repair not applied to v3.5','Design preview is a separate private attachment, not a dialogue candidate','No automatic human approval, adoption, remote cancellation or retry']};
 writeFileSync(join(out,'results.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx',mode:0o600});console.log(JSON.stringify({stage:'speech',realCallMade:!fixture,productionPathPassed,providerQualified:false,passed}));if(!passed)process.exitCode=1;
}
