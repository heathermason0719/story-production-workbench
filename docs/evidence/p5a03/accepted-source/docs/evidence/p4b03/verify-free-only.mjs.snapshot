import { spawnSync } from 'node:child_process';
import { readFileSync,readdirSync,mkdirSync,writeFileSync } from 'node:fs';
import { resolve,join } from 'node:path';
import { hash } from '../../../src/contracts.mjs';

const root=new URL('../../../',import.meta.url).pathname;
if(!process.argv[2])throw Error('NEW_RESULT_DIRECTORY_REQUIRED');
const out=resolve(process.argv[2]);
const files=dir=>readdirSync(join(root,dir),{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(join(dir,e.name)):[join(dir,e.name)]);
const digest=p=>hash(readFileSync(join(root,p)));
const historical=files('docs/evidence/p4b03').filter(p=>!p.endsWith('.mjs')&&!p.endsWith('.md'));
const historicalSha256=Object.fromEntries(historical.map(p=>[p,digest(p)]));
mkdirSync(out);
const targets=['AGENTS.md','package.json','.node-version','docs/domain.md','docs/architecture.md','docs/delivery.md','docs/evidence/p4b03/README.md',...files('src'),...files('tests'),...files('docs/evidence/p4b03').filter(p=>p.endsWith('.mjs'))].sort();
const sourceSha256=Object.fromEntries(targets.map(p=>[p,digest(p)]));
const run=args=>{console.error('P4b-03 free-only: node '+args.join(' '));const r=spawnSync(process.execPath,args,{cwd:root,env:{PATH:process.env.PATH},encoding:'utf8',timeout:180000,maxBuffer:16*1024*1024});return {command:['node',...args],exitCode:r.status,stdout:r.stdout??'',stderr:r.stderr??'',error:r.error?.code??null};};
const authorization=run(['--test','tests/bailian-probe-authorization.test.mjs']);
const protocol=run(['--test','tests/bailian.test.mjs','tests/bailian-transport.test.mjs']);
const control=run(['--test','tests/control-boundaries.test.mjs','tests/controlled-runner.test.mjs','tests/execution-control.test.mjs']);
const smoke=run(['--test','--test-name-pattern=duplicate display numbers across projects|command replay is canonical|immutable content and decision history survive|event failure rolls back approval|candidate, preview, approval and adoption remain independent','tests/core.test.mjs','tests/revisions.test.mjs','tests/review-storage.test.mjs']);
const syntax=['docs/evidence/p4b03/real.mjs','docs/evidence/p4b03/probe-authorization.mjs','docs/evidence/p4b03/verify-free-only.mjs','docs/evidence/p4b03/verify.mjs','tests/bailian-probe-authorization.test.mjs'].map(p=>run(['--check',p]));
const fixtures=['video','speech'].map(kind=>run(['docs/evidence/p4b03/real.mjs','--fixture','--'+kind,'--output',join(out,kind+'-fixture')]));
const fixtureFacts=['video','speech'].map(kind=>{
 try{const r=JSON.parse(readFileSync(join(out,kind+'-fixture/results.json'),'utf8'));return {kind,passed:r.realCallMade===false&&r.providerQualified===false&&r.productionPathPassed&&r.costAuthorization.mode==='offline-fixture'&&r.costAuthorization.userConsoleConfirmation===null&&r.costAuthorization.additionalPaidChargesAuthorized===false&&r.costAuthorization.accountStateVerifiedByProgram===false&&r.costAuthorization.providerZeroCostGuaranteeVerified===false&&r.amount===null&&r.freeQuotaVerified===false&&r.recovery.length===2&&r.recovery.every(x=>x.passed)&&r.selection===null&&r.reviews.length===0};}catch{return {kind,passed:false};}
});
const sourceUnchanged=targets.every(p=>digest(p)===sourceSha256[p]);
const historyUnchanged=historical.every(p=>digest(p)===historicalSha256[p]);
const passed=[authorization,protocol,control,smoke,...syntax,...fixtures].every(r=>r.exitCode===0)&&fixtureFacts.every(r=>r.passed)&&sourceUnchanged&&historyUnchanged;
const counts=r=>Object.fromEntries(['tests','pass','fail','skipped'].map(k=>[k,Number(r.stdout.match(new RegExp('^# '+k+' (\\d+)$','m'))?.[1])]));
const report={node:process.version,sourceSha256,historicalSha256,sourceUnchanged,historyUnchanged,results:{passed,readyForRealCall:passed,realCalls:0,realVideoQualified:false,realSpeechQualified:false,accountStateVerifiedByProgram:false,providerZeroCostGuaranteeVerified:false,actualAmount:null,authorization:counts(authorization),protocol:counts(protocol),control:counts(control),smoke:counts(smoke)},authorization,protocol,control,smoke,syntax,fixtures,fixtureFacts,scope:'Only probe fee authorization and evidence. No src/SQLite/media/lease changes. Targeted refusal and protocol/control regressions, five existing core smoke cases and two injected host isolation restores; no repeat full suite, Chrome, historical stress or real generation.'};
writeFileSync(join(out,'results.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify(report.results,null,2));if(!passed)process.exitCode=1;
