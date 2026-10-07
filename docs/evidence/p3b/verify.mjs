import { spawnSync } from 'node:child_process';
import { readFileSync,readdirSync,mkdtempSync,mkdirSync,copyFileSync,writeFileSync,rmSync } from 'node:fs';
import { join,dirname } from 'node:path';
import { tmpdir,platform,arch,release } from 'node:os';
import { createHash } from 'node:crypto';
const root=new URL('../../../',import.meta.url).pathname;
const files=dir=>readdirSync(join(root,dir),{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(join(dir,e.name)):[join(dir,e.name)]);
const targets=['package.json','.node-version','AGENTS.md','README.md','docs/PROJECT.md','docs/domain.md','docs/architecture.md','docs/delivery.md',...files('src'),...files('web'),...files('tests'),...files('docs/evidence/p3a').filter(p=>p.endsWith('.mjs')),...files('docs/evidence/p3b').filter(p=>p.endsWith('.mjs')),'docs/evidence/p0c/demo.mjs','docs/evidence/p2f/demo.mjs','docs/evidence/p2f/restore.mjs','docs/evidence/bridge/synthetic-export.json','docs/evidence/p2e/real-development-5.json'].sort();
const digest=p=>createHash('sha256').update(readFileSync(join(root,p))).digest('hex');
const sourceSha256=Object.fromEntries(targets.map(p=>[p,digest(p)]));
function run(args,cwd=root,timeout=300000){console.error('P3b: '+args.join(' '));const start=Date.now(),r=spawnSync(process.execPath,args,{cwd,encoding:'utf8',env:{PATH:process.env.PATH},timeout,maxBuffer:128*1024*1024});return {command:['node',...args],exitCode:r.status,durationMs:Date.now()-start,stdout:r.stdout??'',stderr:r.stderr??'',error:r.error?.message??null};}
const focused=run(['--test','tests/audiovisual.test.mjs','tests/workspace-av.test.mjs']);
const suite=run(['--test','--test-reporter=tap',...files('tests').filter(p=>p.endsWith('.test.mjs'))]);
const smokePattern='duplicate display numbers across projects|command replay is canonical|immutable content and decision history survive|event failure rolls back approval|candidate, preview, approval and adoption remain independent';
const smoke=run(['--test','--test-reporter=tap','--test-name-pattern='+smokePattern,'tests/core.test.mjs','tests/revisions.test.mjs','tests/review-storage.test.mjs']);
const syntax=[...files('src'),...files('tests'),...files('web'),...files('docs/evidence/p3b')].filter(p=>/\.m?js$/.test(p)).map(p=>run(['--check',p]));
const browser=run(['docs/evidence/p3b/browser.mjs',...(process.argv[2]?[process.argv[2]]:[])]);
const recovery=run(['docs/evidence/p3b/demo.mjs']);
const p3a=run(['docs/evidence/p3a/verify.mjs']);
const definitions=[
 {name:'allow wrong project proposal scope',file:'src/audiovisual.mjs',from:'body.projectId!==projectId||',to:'',pattern:'rejects wrong scope'},
 {name:'ignore exact reference hash',file:'src/audiovisual.mjs',from:'rev.content_hash!==r.contentHash||',to:'',pattern:'rejects wrong scope'},
 {name:'accept repeated dialogue with wrong original coordinates',file:'src/audiovisual.mjs',from:"fail('AV_CUE_SOURCE_MISMATCH');",to:'{}',pattern:'rejects wrong scope'},
 {name:'omit exact typed dependencies',file:'src/audiovisual.mjs',from:"fail('AV_INPUT_REQUIRED');",to:'{}',pattern:'rejects wrong scope'},
 {name:'report unrelated references as affected',file:'src/audiovisual.mjs',from:'u.revisionId===q.revisionId',to:'true',pattern:'two independent proposals'},
 {name:'lose historical edit starting revision',file:'src/audiovisual.mjs',from:'[...new Set([p.expectedHead,source].filter(Boolean))]',to:'p.expectedHead?[p.expectedHead]:[]',pattern:'registry migration'},
 {name:'backup ignores missing AV registry',file:'src/backup.mjs',from:/  validateAVFacts\([^\n]+\);/g,to:'',pattern:'registry migration'},
 {name:'workspace ignores old member action permissions',file:'src/workspace-av.mjs',from:"if(!e.actions.includes(a))fail('ACTION_NOT_ALLOWED');",to:'',test:'tests/workspace-av.test.mjs',pattern:'old permissions'},
 {name:'ignore structured acceptance validation',file:'src/audiovisual.mjs',from:'const reg=registry(db,objectId);if(!reg)return null;',to:'const reg=registry(db,objectId);return null;',pattern:'rejects wrong scope'},
];
const mutations=[];
for(const m of definitions){const directory=mkdtempSync(join(tmpdir(),'p3b-mutation-'));try{
 for(const p of [...files('src'),...files('tests'),...files('web')]){mkdirSync(dirname(join(directory,p)),{recursive:true});copyFileSync(join(root,p),join(directory,p));}
 const path=join(directory,m.file),original=readFileSync(path,'utf8'),changed=original.replace(m.from,m.to);if(changed===original)throw Error('Missing mutation '+m.name);writeFileSync(path,changed);
 const result=run(['--test','--test-name-pattern='+m.pattern,m.test??'tests/audiovisual.test.mjs'],directory);mutations.push({name:m.name,file:m.file,from:String(m.from),to:m.to,...result,detected:result.exitCode===1&&(/ERR_ASSERTION|testCodeFailure/.test(result.stdout))});
 }finally{rmSync(directory,{recursive:true,force:true});}}
const parse=r=>{try{return JSON.parse(r.stdout);}catch{return{};}};
const counts=r=>({tests:Number(r.stdout.match(/^# tests (\d+)$/m)?.[1]),passed:Number(r.stdout.match(/^# pass (\d+)$/m)?.[1]),failed:Number(r.stdout.match(/^# fail (\d+)$/m)?.[1]),skipped:Number(r.stdout.match(/^# skipped (\d+)$/m)?.[1]),countedAssertions:[...r.stdout.matchAll(/P0A_ASSERTIONS=(\d+)/g)].reduce((n,m)=>n+Number(m[1]),0)});
const local=focused.exitCode===0&&mutations.every(m=>m.detected),ui=browser.exitCode===0&&parse(browser).passed===true,restored=recovery.exitCode===0&&parse(recovery).passed===true;
const targetUnchangedDuringRun=targets.every(p=>digest(p)===sourceSha256[p]);
const gates={
 'P3b-01':{passed:local&&ui&&restored,evidence:'two forms, exact sources, editable structured proposals and reopen'},
 'P3b-02':{passed:local&&ui,evidence:'independent schemes, historic edit parents, explicit human approval and adoption'},
 'P3b-03':{passed:local,evidence:'repeated dialogue exact offsets, changed appearance/voice impact, bad references and generic bypass rejection'},
 'P3b-04':{passed:local&&ui,evidence:'workspace trusted Codex adapter seam and mock; permissions, current control, in-flight takeover/redelegation, structured candidates only'},
 'P3b-05':{passed:local&&restored&&p3a.exitCode===0&&parse(p3a).results?.passed===true,evidence:'v1-v11 original backups/upgrades, all facts/bytes/queries, OS isolation and continued Core/workspace'},
 'P3b-06':{passed:local&&suite.exitCode===0&&smoke.exitCode===0&&counts(smoke).tests===5&&syntax.every(r=>r.exitCode===0)&&targetUnchangedDuringRun,evidence:'current related behavior, five smoke cases, DDL/write faults, 4-way upgrade/8-way replay/2-way CAS and hashes'}
};
const passed=Object.values(gates).every(g=>g.passed);
console.log(JSON.stringify({environment:{node:process.version,platform:platform(),arch:arch(),release:release()},sourceSha256,targetUnchangedDuringRun,results:{passed,focused:counts(focused),suite:counts(suite),smoke:counts(smoke),mutantsDetected:mutations.filter(m=>m.detected).length},gates,focused,suite,smoke,syntax,browser,recovery,p3a,mutations,regressionSelection:{smokePattern,reason:'Additive v12 schema, typed Revision/candidate validation, material context, trusted workspace/controlled result and backup closure. Run all current behaviors, full P3a verifier including P0c/P2f recovery, targeted AV concurrency/faults and OS recovery. Original SQLite lock/sidecar unchanged.',notRun:['Historical P0 100-round stress','Full P1f/P2i stage combination','Real Codex/other model calls','Real media/asset migration']},limits:['Typed text/v1 proposals and references only; no binary/media execution/EditPlan.','Trusted Codex seam fixture is not a real CLI/model call.','Explicit AV saves, no AV auto-draft; existing 30-minute member sessions.','Impact is accurate dependency diagnosis; no automatic invalidation or adoption.']},null,2));process.exitCode=passed?0:1;
