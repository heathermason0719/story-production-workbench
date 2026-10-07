import { spawnSync } from 'node:child_process';
import { readFileSync,readdirSync,mkdtempSync,mkdirSync,copyFileSync,writeFileSync,rmSync } from 'node:fs';
import { join,dirname } from 'node:path';
import { tmpdir,platform,arch,release } from 'node:os';
import { createHash } from 'node:crypto';
const root=new URL('../../../',import.meta.url).pathname;
const files=dir=>readdirSync(join(root,dir),{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(join(dir,e.name)):[join(dir,e.name)]);
const targets=['package.json','.node-version','AGENTS.md','README.md','docs/PROJECT.md','docs/domain.md','docs/architecture.md','docs/delivery.md','docs/evidence/p4a/README.md',...files('src'),...files('web'),...files('tests'),...files('docs/evidence').filter(p=>/\.(?:mjs|cjs|py)$/.test(p)),'docs/evidence/bridge/synthetic-export.json','docs/evidence/p2e/real-development-5.json'].sort();
const digest=p=>createHash('sha256').update(readFileSync(join(root,p))).digest('hex');
const sourceSha256=Object.fromEntries(targets.map(p=>[p,digest(p)]));
function run(args,cwd=root,timeout=900000){console.error('P4a: '+args.join(' '));const start=Date.now(),r=spawnSync(process.execPath,args,{cwd,encoding:'utf8',env:{PATH:process.env.PATH},timeout,maxBuffer:256*1024*1024});return {command:['node',...args],exitCode:r.status,durationMs:Date.now()-start,stdout:r.stdout??'',stderr:r.stderr??'',error:r.error?.message??null};}
const focused=run(['--test','tests/media.test.mjs','tests/media-reliability.test.mjs','tests/image-adapter.test.mjs','tests/workspace-images.test.mjs']);
const suite=run(['--test','--test-reporter=tap',...files('tests').filter(p=>p.endsWith('.test.mjs'))]);
const smokePattern='duplicate display numbers across projects|command replay is canonical|immutable content and decision history survive|event failure rolls back approval|candidate, preview, approval and adoption remain independent';
const smoke=run(['--test','--test-reporter=tap','--test-name-pattern='+smokePattern,'tests/core.test.mjs','tests/revisions.test.mjs','tests/review-storage.test.mjs']);
const syntax=[...files('src'),...files('tests'),...files('web'),...files('docs/evidence/p4a')].filter(p=>/\.m?js$/.test(p)).map(p=>run(['--check',p]));
const browser=run(['docs/evidence/p4a/browser.mjs',...(process.argv[2]?[process.argv[2]]:[])]);
const recovery=run(['docs/evidence/p4a/demo.mjs']);
const p3b=run(['docs/evidence/p3b/verify.mjs']);
const preparation=run(['docs/evidence/p4a/real.mjs']);
const definitions=[
 {name:'skip PNG CRC',file:'src/image-codec.mjs',from:'crc32(bytes.subarray(offset+4,end-4))!==bytes.readUInt32BE(end-4)',to:'false',pattern:'PNG receiver'},
 {name:'ignore adopted input freshness',file:'src/media.mjs',from:"fail('STALE_EXECUTION_INPUT',{objectId:i.objectId});",to:'{}',pattern:'rejects stale adopted'},
 {name:'permit changed frozen configuration',file:'src/media.mjs',from:'s.request.tools.text!==row.request',to:'false',pattern:'rejects stale adopted'},
 {name:'ignore content digest',file:'src/media.mjs',from:'hash(bytes)!==m.contentHash||',to:'',pattern:'observation rejects hash'},
 {name:'ignore model identity in media manifest',file:'src/media.mjs',from:'m.model!==config.model||',to:'',pattern:'observation rejects config'},
 {name:'allow generic media revision authors',file:'src/media.mjs',from:"actor?.kind!=='tool'||actor.toolId!=='image-production'||",to:'',pattern:'generic revision writes'},
 {name:'drop media closure verification',file:'src/backup.mjs',from:/  validateMediaFacts\([^\n]+\);/g,to:'',pattern:'backup requires actual bytes'},
 {name:'erase unknown fencing',file:'src/execution.mjs',from:"['submitted','unknown','cancel_requested'].includes(previous.status)",to:"['submitted','cancel_requested'].includes(previous.status)",pattern:'accepted response loss'},
];
const mutations=[];
for(const m of definitions){const directory=mkdtempSync(join(tmpdir(),'p4a-mutation-'));try{
 for(const p of [...files('src'),...files('tests'),...files('web')]){mkdirSync(dirname(join(directory,p)),{recursive:true});copyFileSync(join(root,p),join(directory,p));}
 const path=join(directory,m.file),original=readFileSync(path,'utf8'),changed=original.replace(m.from,m.to);if(changed===original)throw Error('Missing mutation '+m.name);writeFileSync(path,changed);
 const result=run(['--test','--test-name-pattern='+m.pattern,'tests/media.test.mjs'],directory);mutations.push({name:m.name,file:m.file,from:String(m.from),to:m.to,...result,detected:result.exitCode===1&&(/ERR_ASSERTION|testCodeFailure/.test(result.stdout))});
 }finally{rmSync(directory,{recursive:true,force:true});}}
const parse=r=>{try{return JSON.parse(r.stdout);}catch{return{};}};
const counts=r=>({tests:Number(r.stdout.match(/^# tests (\d+)$/m)?.[1]),passed:Number(r.stdout.match(/^# pass (\d+)$/m)?.[1]),failed:Number(r.stdout.match(/^# fail (\d+)$/m)?.[1]),skipped:Number(r.stdout.match(/^# skipped (\d+)$/m)?.[1]),countedAssertions:[...r.stdout.matchAll(/P0A_ASSERTIONS=(\d+)/g)].reduce((n,m)=>n+Number(m[1]),0)});
const targetUnchangedDuringRun=targets.every(p=>digest(p)===sourceSha256[p]),local=focused.exitCode===0&&mutations.every(m=>m.detected),ui=browser.exitCode===0&&parse(browser).passed===true,restored=recovery.exitCode===0&&parse(recovery).passed===true;
const gates={
 'P4a-01':{passed:local&&ui,evidence:'pinned adopted AV requirements/config/references; no adoption on creation'},
 'P4a-02':{passed:local,evidence:'existing engine, shared cap=1, two workers, eight result replays, supplier acceptance SIGKILL, cancellation/narrowing'},
 'P4a-03':{passed:local&&restored,evidence:'real synthetic PNG bytes, complete decode/CRC/hash/type/provenance, atomic observation and candidate faults'},
 'P4a-04':{passed:local&&ui,evidence:'two image candidates, preview/approval/adoption separation, local redo, late retention, Chrome reopen'},
 'P4a-05':{passed:local&&preparation.exitCode===0&&parse(preparation).realCallMade===false,evidence:'stable request/remote identity; unknown read-only reconciliation; injected real adapter transport; credentials excluded'},
 'P4a-06':{passed:local&&restored&&p3b.exitCode===0&&parse(p3b).results?.passed===true,evidence:'v1-v12 preservation/upgrades, v13 closure, offline/localhost recovery and continued Core/workspace/fake tasks'},
 'P4a-07':{passed:local&&suite.exitCode===0&&smoke.exitCode===0&&counts(smoke).tests===5&&syntax.every(r=>r.exitCode===0)&&targetUnchangedDuringRun,evidence:'current behavior, related P2/P3 and nested full P3b/P3a, smoke, faults/mutations and exact source hashes'},
 'P4a-08':{passed:false,status:'pending-explicit-real-provider-authorization',evidence:'No real image request was made; fake and injected transports do not close this gate'}
};
const localPassed=Object.entries(gates).filter(([k])=>k!=='P4a-08').every(([,g])=>g.passed);
console.log(JSON.stringify({environment:{node:process.version,platform:platform(),arch:arch(),release:release()},sourceSha256,targetUnchangedDuringRun,results:{localPassed,fullP4aPassed:false,focused:counts(focused),suite:counts(suite),smoke:counts(smoke),mutantsDetected:mutations.filter(m=>m.detected).length},gates,focused,suite,smoke,syntax,browser,recovery,p3b,preparation,mutations,regressionSelection:{smokePattern,reason:'Additive v13 schema and PNG bytes in existing content store; typed candidates/control launch/observation/backup boundaries. Full current behavior, complete P3b (including P3a and P0c/P2f recovery), targeted media concurrency/crash/fault/OS recovery. SQLite lock/sidecar algorithms unchanged.',notRun:['Historical P0 100-round stress','Full P1f/P2i stage combination','Real model/media calls','Real asset migration']},limits:['Only the specified bounded PNG profile and adopted Shot/image requirements.','Workspace remains fake; real adapter is protocol-prepared and disabled by default.','Real remote idempotency/query/cancellation/price are not inferred from fake.','No video/audio/EditPlan/player, full asset library or real creator quality conclusion.']},null,2));process.exitCode=localPassed?0:1;
