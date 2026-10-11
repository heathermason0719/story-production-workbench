// Trusted one-call host. No args prints the boundary without reading credentials.
import { readFileSync,writeFileSync,mkdirSync,existsSync,realpathSync } from 'node:fs';
import { resolve,join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { hash } from '../../../src/contracts.mjs';
import { protocolFacts } from '../../../src/bailian-contract.mjs';
import { bailianQwenSpeech } from '../../../src/bailian-qwen-speech.mjs';
import { syntheticSpeech } from '../../../src/audio-codec.mjs';
import { createBackup } from '../../../src/backup.mjs';
import { facts,contentBytes } from '../../../tests/p0d-support.mjs';
import { audioPolicy } from '../../../tests/audio-fixture.mjs';
import { qwenFixture,qwenTransport } from '../../../tests/qwen-speech-fixture.mjs';
import { qwenBoundary,qwenAuthorization,qwenText,qwenWorkspace } from './qwen-authorization.mjs';
const invocation=qwenAuthorization(process.argv.slice(2));
if(invocation.mode==='summary'){console.log(JSON.stringify({status:'authorization-required',realCallMade:false,boundary:qwenBoundary},null,2));process.exit(0);}
const fixture=invocation.mode==='fixture',out=resolve(invocation.destination);if(existsSync(out))throw Error('RESULT_DIRECTORY_EXISTS');
if(!fixture&&!process.env.DASHSCOPE_API_KEY?.trim())throw Error('EXPLICIT_HOST_CREDENTIAL_REQUIRED');
mkdirSync(out,{mode:0o700});
const paths=['src/wav-lengths.mjs','src/qwen-wav.mjs','src/bailian-contract.mjs','src/bailian-transport.mjs','src/qwen-speech-contract.mjs','src/bailian-qwen-speech.mjs','src/audio.mjs','src/audio-basis.mjs','src/audio-codec.mjs','src/audio-runner.mjs','src/media-runner.mjs','src/media-reception.mjs','src/controlled-runner.mjs','src/execution-control.mjs','src/backup.mjs','tests/qwen-speech-fixture.mjs','tests/audio-fixture.mjs','tests/av-fixture.mjs','docs/evidence/p4b03/real-qwen.mjs','docs/evidence/p4b03/qwen-authorization.mjs','docs/evidence/p4b03/probe-authorization.mjs','docs/evidence/p4b03/restore.mjs'];
const sourceSha256=Object.fromEntries(paths.map(p=>[p,hash(readFileSync(new URL('../../../'+p,import.meta.url)))]));
const base={kind:'audio',model:qwenBoundary.config.model,mode:invocation.mode,serial:invocation.serial,realCallMade:!fixture,boundary:qwenBoundary,costAuthorization:invocation.costAuthorization,sourceSha256,providerQualified:false,amount:null,accountStateVerifiedByProgram:false};
writeFileSync(join(out,'intent.json'),JSON.stringify(base,null,2),{flag:'wx',mode:0o600});
const authorizationText=fixture?'离线Qwen协议fixture，无真实调用授权':`用户单独授权北京空间${qwenWorkspace} qwen-audio-3.1-tts-flash/xieshurou_v3.1合成“${qwenText}”一次，冻结WAV/22050Hz和既定参数；只免费，不接受额外付费，不重试或换模型。用户确认本模型有效免费余额足够且用完即停已开启生效；这是用户声明，不是程序核验账户状态或供应商零费用保证。`;
const s=await qwenFixture({after:()=>{}},invocation.serial,{authorizationText}),run=s.prepare(),artifacts=[];let claim,received=null,error=null;
writeFileSync(join(s.root,'bailian-probe.json'),JSON.stringify({kind:'audio',projectId:s.projectId,branchId:s.branch,targetId:s.batch.targets[0].objectId,runId:run.runId,policy:s.policy}),{flag:'wx',mode:0o600});
const adapter=bailianQwenSpeech({workspaceId:qwenWorkspace,allowNetwork:!fixture,getApiKey:fixture?()=> 'synthetic-only':()=>process.env.DASHSCOPE_API_KEY,transport:fixture?qwenTransport({bytes:syntheticSpeech({text:qwenText})}):undefined,onArtifact:a=>{const file='audio-'+a.contentHash+'.wav';writeFileSync(join(out,file),a.bytes,{flag:'wx',mode:0o600});artifacts.push({file,contentHash:a.contentHash,byteLength:a.bytes.length,remoteId:a.remoteId,transformation:a.transformation});}});
try{received=(await s.run(run.workId,s.policy,adapter,{leaseMs:300000,onClaim:a=>claim=a})).received;}catch(e){error=/^[A-Z_]+$/.test(e.code??'')?e.code:'PROBE_FAILED_UNCONFIRMED';}
const target=s.query('audioTarget',{objectId:s.batch.targets[0].objectId}),execution=s.query('executionRun',{runId:run.runId}),directory=join(s.root,s.projectId),recovery=[];
createBackup({root:s.root,projectId:s.projectId,destination:join(out,'backup')});
const productionPathPassed=received?.status==='succeeded'&&target.candidates.length===1&&target.receipts.length===1&&target.reviews.length===0&&target.state.selection===null;
if(productionPathPassed){const queries=[{projectId:s.projectId,type:'audioTarget',objectId:target.objectId},{projectId:s.projectId,type:'audioBytes',attemptId:claim.attemptId},{projectId:s.projectId,type:'executionRun',runId:run.runId}],expected={real:!fixture,projectId:s.projectId,branchId:s.branch,policy:audioPolicy(s),targets:[{kind:'audio',objectId:target.objectId,attemptId:claim.attemptId,revisionId:received.revisionId}],tables:facts(directory),blobs:contentBytes(directory),queries:queries.map(query=>({query,result:s.core.query(query)}))},file=join(out,'restore-expected.json');writeFileSync(file,JSON.stringify(expected),{flag:'wx',mode:0o600});
 for(const mode of ['offline','preview']){const profile=`(version 1)(allow default)(deny network*)(deny file-read* (subpath ${JSON.stringify(realpathSync(s.root))}))${mode==='preview'?'(allow network-inbound (local ip "localhost:*"))(allow network-outbound (remote ip "localhost:*"))':''}`;
  const r=spawnSync('/usr/bin/sandbox-exec',['-p',profile,process.execPath,new URL('./restore.mjs',import.meta.url).pathname,join(out,'backup'),join(out,'restored-'+mode),directory,file,mode],{encoding:'utf8',env:{PATH:process.env.PATH},timeout:90000,maxBuffer:1024*1024});let result;try{result=JSON.parse(r.stdout);}catch{result=null;}recovery.push({mode,exitCode:r.status,result,passed:r.status===0&&result?.passed===true});
 }
}
const passed=productionPathPassed&&recovery.length===2&&recovery.every(r=>r.passed);
if(!fixture&&passed){const policy=audioPolicy(s);for(const p of policy.projects)for(const a of p.access)a.actions=['approveRevision','adoptRevision'];writeFileSync(join(out,'review-policy.json'),JSON.stringify(policy),{flag:'wx',mode:0o600});}
const protocol=execution.workItems.flatMap(w=>w.attempts.flatMap(a=>protocolFacts(a.runtime.events)));
const report={...base,projectId:s.projectId,branchId:s.branch,runId:run.runId,targetId:target.objectId,requestHash:target.requestHash,received,error,artifacts,protocol,media:target.receipts,candidates:target.candidates.length,reviews:target.reviews,selection:target.state.selection,productionPathPassed,providerProductionQualified:!fixture&&passed,humanReviewPending:!fixture&&passed,recovery,usage:protocol.find(e=>e.stage==='usage')??null,limits:['Single synchronous synthesis POST and bounded no-auth original-byte download; lost response has no supported remote query and never resubmits','No voice creation, no Next, no Cosy fallback, no automatic retries','Only observed Qwen two-length WAV packaging may derive a verified header; raw and derived retained, PCM unchanged; other incompatible originals stop reception','Token counters are supplier-reported; cached-token detail and actual bill unknown, no invented Core usage fields','User must independently review and adopt; final qualification requires post-review backup/restoration; this probe never approves']};
writeFileSync(join(out,'results.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx',mode:0o600});console.log(JSON.stringify({realCallMade:!fixture,productionPathPassed,providerQualified:false,humanReviewPending:!fixture&&passed,passed}));if(!passed)process.exitCode=1;
