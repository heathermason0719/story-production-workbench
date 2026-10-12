import {spawnSync} from 'node:child_process';
import {readFileSync,readdirSync,mkdtempSync,mkdirSync,copyFileSync,writeFileSync,rmSync,existsSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {tmpdir,platform,arch,release} from 'node:os';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
const root=new URL('../../../',import.meta.url).pathname;
const files=dir=>readdirSync(join(root,dir),{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(join(dir,e.name)):[join(dir,e.name)]);
const targets=['package.json','.node-version','AGENTS.md','docs/PROJECT.md','docs/domain.md','docs/architecture.md','docs/delivery.md','docs/DECISIONS.md',...files('src'),...files('web'),...files('tests'),...files('docs/evidence').filter(p=>p.endsWith('.mjs'))].sort();
const digest=p=>createHash('sha256').update(readFileSync(join(root,p))).digest('hex');
const hashes=Object.fromEntries(targets.map(p=>[p,digest(p)]));
function run(args,cwd=root,timeout=300000){console.error('P2d-f: '+args.join(' '));const r=spawnSync(process.execPath,args,{cwd,encoding:'utf8',env:{PATH:process.env.PATH},timeout,maxBuffer:128*1024*1024});return{command:['node',...args],exitCode:r.status,stdout:r.stdout??'',stderr:r.stderr??'',error:r.error?.message??null};}
const focusedFiles=files('tests').filter(p=>/\/(control.*|execution-control|codex-.*)\.test\.mjs$/.test(p));
const focused=run(['--test','--test-reporter=tap',...focusedFiles]);
const suite=run(['--test','--test-reporter=tap',...files('tests').filter(p=>p.endsWith('.test.mjs'))]);
const smokePattern='duplicate display numbers across projects|command replay is canonical|immutable content and decision history survive|event failure rolls back approval|candidate, preview, approval and adoption remain independent';
const smoke=run(['--test','--test-reporter=tap','--test-name-pattern='+smokePattern,'tests/core.test.mjs','tests/revisions.test.mjs','tests/review-storage.test.mjs']);
const syntax=[...files('src'),...files('tests'),...files('docs/evidence/p2e'),...files('docs/evidence/p2f')].filter(p=>p.endsWith('.mjs')).map(p=>run(['--check',p]));
const offline=run(['docs/evidence/p2f/demo.mjs']);
const p2a=run(['docs/evidence/p2a/verify.mjs']);
const p2c=run(['docs/evidence/p2c/verify.mjs'],root,600000);
const competition=Array.from({length:10},()=>run(['--test','tests/control-races.test.mjs']));
const definitions=[
 {name:'allow stale member baseline',file:'src/control.mjs',from:'if(actual!==c.expectedVersion)',to:'if(false)',test:'tests/control.test.mjs',pattern:'conflicting members'},
 {name:'invalidate unrelated local scope',file:'src/control.mjs',from:'overrideIds:relevant.map(r=>r.id)',to:"overrideIds:all.filter(r=>r.kind==='setUserOverride').map(r=>r.id)",test:'tests/control.test.mjs',pattern:'local takeover'},
 {name:'reuse old control after expiry',file:'src/control.mjs',from:'canonical(delegationFor(current))!==canonical(d)',to:'false',test:'tests/control-boundaries.test.mjs',pattern:'override expiration'},
 {name:'pretend hard amount cap is enforceable',file:'src/control.mjs',from:"if(p.limits.maxAmount!==null)fail('UNSUPPORTED_HARD_AMOUNT_CAP');",to:'',test:'tests/control-boundaries.test.mjs',pattern:'hard unknown amount'},
 {name:'ignore shared call cap',file:'src/control.mjs',from:"if(rows.length>=a.limits.maxCalls)fail('CALL_CAP_EXHAUSTED');",to:'',test:'tests/control-boundaries.test.mjs',pattern:'caps are shared'},
 {name:'ignore shared concurrent cap',file:'src/control.mjs',from:"if(rows.filter(r=>['reserved','submitted','unknown','cancel_requested'].includes(r.status)).length>=a.limits.maxConcurrent)fail('CONCURRENCY_CAP_EXHAUSTED');",to:'',test:'tests/control-boundaries.test.mjs',pattern:'caps are shared'},
 {name:'forget late output on takeover',file:'src/execution-control.mjs',from:'reason=e.code;',to:"reason='current';",test:'tests/execution-control.test.mjs',pattern:'retains cancel intent'},
 {name:'skip policy binding before replay',file:'src/core.mjs',from:'if(executionHost&&controlledCommands.includes(type))authorizeControlled(db,command,executionHost);',to:'',test:'tests/execution-control.test.mjs',pattern:'policy-mismatched'},
 {name:'commit partially failed candidate transaction',file:'src/core.mjs',from:"if(!committed) db.exec('ROLLBACK');",to:"if(!committed) db.exec('COMMIT');",test:'tests/control-faults.test.mjs',pattern:'rollback at revisions|rollback at agent_candidates|rollback at receipts|rollback at events'},
 {name:'omit runtime backup integrity',file:'src/backup.mjs',from:'validateControlledFacts(rows,projectId);',to:'',test:'tests/control-faults.test.mjs',pattern:'backup rejects drifted'},
 {name:'ignore persistent cancellation in running host',file:'src/controlled-runner.mjs',from:"current.status==='cancel_requested'&&!cancelSent",to:'false',test:'tests/controlled-runner.test.mjs',pattern:'durable takeover'},
 {name:'misclassify successful protocol from stderr digits',file:'src/codex-protocol.mjs',from:"if(!diagnostic&&!this.completed&&stderr&&/\\b401\\b|unauthori[sz]ed|authentication|\\b429\\b|rate.?limit|not supported/i.test(stderr))",to:"if(!diagnostic&&stderr&&/401|unauthori[sz]ed|authentication|429|rate.?limit|not supported/i.test(stderr))",also:{from:'/\\b401\\b|unauthori[sz]ed|authentication|not logged in|login required/i',to:'/401|unauthori[sz]ed|authentication|not logged in|login required/i'},test:'tests/codex-protocol.test.mjs',pattern:'recorded real'},
 {name:'remove OS default-deny isolation',file:'src/codex-executor.mjs',from:'(deny default)',to:'(allow default)',test:'tests/codex-isolation.test.mjs',pattern:'OS profile'},
];
const mutations=[];
for(const m of definitions){const directory=mkdtempSync(join(tmpdir(),'p2f-mutation-'));try{
 for(const p of [...files('src'),...files('tests'),'docs/evidence/p2e/real-development-5.json']){mkdirSync(dirname(join(directory,p)),{recursive:true});copyFileSync(join(root,p),join(directory,p));}
 const path=join(directory,m.file),original=readFileSync(path,'utf8');if(!original.includes(m.from))throw Error('Missing mutation '+m.name);let changed=original.replace(m.from,m.to);if(m.also){if(!changed.includes(m.also.from))throw Error('Missing secondary mutation');changed=changed.replace(m.also.from,m.also.to);}writeFileSync(path,changed);
 const result=run(['--test','--test-name-pattern='+m.pattern,m.test],directory);mutations.push({...m,...result,detected:result.exitCode===1&&result.stdout.includes('ERR_ASSERTION')});
}finally{rmSync(directory,{recursive:true,force:true});}}
// Explicit replacement evidence retains the same strict current-source and outcome gates.
const evidenceOption=(name,fallback)=>{const i=process.argv.indexOf(name);if(i<0)return fallback;if(!process.argv[i+1]||process.argv[i+1].startsWith('--'))throw Error('Missing evidence path for '+name);return process.argv[i+1];};
const real={};for(const [name,path] of [['candidate',evidenceOption('--real-candidate','docs/evidence/p2e/real-final.json')],['cancel',evidenceOption('--real-cancel','docs/evidence/p2e/real-cancel-final.json')]]){
 if(!existsSync(join(root,path))){real[name]={passed:false,path,diagnostic:'real evidence missing'};continue;}
 const r=JSON.parse(readFileSync(join(root,path)));const targetMatches=r.sourceSha256&&Object.entries(r.sourceSha256).every(([p,h])=>digest(p)===h);
 real[name]={path,sha256:digest(path),targetMatches,globalFilesUnchanged:r.globalFilesUnchanged,passed:!!targetMatches&&r.targetUnchangedDuringRun===true&&r.globalFilesUnchanged===true&&(name==='candidate'?r.observed.status==='succeeded'&&r.received.status==='succeeded':r.cancelSent&&['cancel_requested','late'].includes(r.received.status)),attemptId:r.attempt,sessionId:r.observed.sessionId,usage:r.observed.usage,status:r.received.status};
}
const parse=r=>{try{return JSON.parse(r.stdout);}catch{return{};}};
const local=focused.exitCode===0&&mutations.every(m=>m.detected),races=competition.every(r=>r.exitCode===0),restored=offline.exitCode===0&&parse(offline).passed===true;
const targetUnchangedDuringRun=targets.every(p=>digest(p)===hashes[p]);
const gates=Object.fromEntries([
 ['P2d-01',local,'control.test / control-boundaries: member authentication, default/override scope, raw instructions, conflict retention'],
 ['P2d-02',local,'execution-control: independent iterations and same grant; each boundary checks current input/control'],
 ['P2d-03',local&&races,'control-boundaries / control-races: expiry/model/material/call and concurrency quotas; unknown retains capacity'],
 ['P2d-04',local,'default/grant/review/adoption are independent; no selection mutation'],
 ['P2d-05',local&&races&&restored,'two-member conflict, v9 migration/known older upgrades, full offline control history and disabled old sessions'],
 ['P2e-01',local,'split UTF8 JSONL, malformed/empty/schema/auth/rate/unknown/abnormal fixtures and recorded real regression'],
 ['P2e-02',local,'production macOS sandbox profile denies authority reads/writes, human credential reads and shell execution'],
 ['P2e-03',local&&real.cancel.passed,'trusted runner polling + actual CLI SIGTERM/unknown cancellation evidence'],
 ['P2e-04',real.candidate.passed&&real.cancel.passed,'independent real reports bind current source, model/CLI/session/input/output/usage to exact Attempt'],
 ['P2f-01',local&&races,'controlled cross-process barriers prove both intervention orders and unrelated continuation'],
 ['P2f-02',local,'late artifact/source preservation, immutable candidate transaction, takeover/result race'],
 ['P2f-03',local&&restored,'manual continuation and explicit exact new start/grant after restored takeover/narrow'],
 ['P2f-04',local&&races&&restored,'claim/launch/output/commit notification faults, session loss, no unknown or success replay'],
 ['P2f-05',restored,'OS source-root/network denied; equal facts/blobs then mock continuation without external redispatch'],
].map(([id,passed,evidence])=>[id,{passed:!!passed,evidence}]));
const passed=Object.values(gates).every(g=>g.passed)&&suite.exitCode===0&&smoke.exitCode===0&&syntax.every(r=>r.exitCode===0)&&p2a.exitCode===0&&parse(p2a).results?.passed===true&&p2c.exitCode===0&&parse(p2c).results?.passed===true&&targetUnchangedDuringRun;
const db=new DatabaseSync(':memory:'),sqlite=db.prepare('SELECT sqlite_version() version').get().version;db.close();
console.log(JSON.stringify({schema:1,scope:'P2d–P2f persistent control and bounded real Codex adapter; stop before P2g',environment:{node:process.version,sqlite,platform:platform(),arch:arch(),release:release()},sourceSha256:hashes,targetUnchangedDuringRun,
 results:{passed,tests:Number(suite.stdout.match(/^# tests (\d+)$/m)?.[1]),mutantsDetected:mutations.filter(m=>m.detected).length,competitionRounds:competition.length},gates,focused,suite,smoke,syntax,offline,p2a,p2c,competition,mutations,real,
 regressionSelection:{smokePattern,reason:'New control/lease/transaction/backup boundaries require targeted cross-process order and fault tests plus full current suite and original P2a/P2c (including P2b) acceptance. No old sidecar/locking change.',notRun:['Historical P0 100-round stress','Full P1f nested combination']},
 limits:['Real reports are synthetic engineering integration, not creative-quality acceptance.','Only macOS CLI 0.158 runtime observed; unsupported platforms fail closed.','Hard cap is executor-submission/concurrency/input-output bytes, not raw HTTP retries or money. Missing usage and amount remain unknown.','Local cancellation does not certify remote cancellation or refund.','Model session recovery is optional; unknown external jobs are not auto-resubmitted.','No P2g UI, P2h quality, P3/P4 media production, remote identity or paid-service billing platform.']},null,2));process.exitCode=passed?0:1;
