import { spawnSync } from 'node:child_process';
import { readFileSync,readdirSync,mkdirSync,mkdtempSync,copyFileSync,writeFileSync,rmSync } from 'node:fs';
import { join,resolve,dirname } from 'node:path';
import { tmpdir,platform,arch,release } from 'node:os';
import { createHash } from 'node:crypto';
const root=new URL('../../../',import.meta.url).pathname,destination=process.argv[2];
if(!destination)throw Error('A new result directory is required');const output=resolve(destination);mkdirSync(output);
const files=dir=>readdirSync(join(root,dir),{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(join(dir,e.name)):[join(dir,e.name)]);
const targets=['package.json','.node-version','AGENTS.md','README.md','docs/PROJECT.md','docs/domain.md','docs/architecture.md','docs/delivery.md','docs/evidence/p4a09/README.md',...files('src'),...files('web'),...files('tests'),...files('docs/evidence').filter(p=>/\.(?:mjs|cjs|py)$/.test(p))].sort();
const digest=p=>createHash('sha256').update(readFileSync(join(root,p))).digest('hex'),sourceSha256=Object.fromEntries(targets.map(p=>[p,digest(p)]));
function run(args,cwd=root){console.error('P4a-09: node '+args.join(' '));const started=Date.now(),r=spawnSync(process.execPath,args,{cwd,encoding:'utf8',env:{PATH:process.env.PATH},timeout:180000,maxBuffer:128*1024*1024});return {command:['node',...args],exitCode:r.status,durationMs:Date.now()-started,stdout:r.stdout??'',stderr:r.stderr??'',error:r.error?.message??null};}
const focused=run(['--test','tests/local-images.test.mjs','tests/workspace-local-images.test.mjs']);
const related=run(['--test','tests/media.test.mjs','tests/media-reliability.test.mjs','tests/image-adapter.test.mjs','tests/workspace-images.test.mjs']);
const suite=run(['--test','--test-reporter=tap',...files('tests').filter(p=>p.endsWith('.test.mjs'))]);
const smokePattern='duplicate display numbers across projects|command replay is canonical|immutable content and decision history survive|event failure rolls back approval|candidate, preview, approval and adoption remain independent';
const smoke=run(['--test','--test-reporter=tap','--test-name-pattern='+smokePattern,'tests/core.test.mjs','tests/revisions.test.mjs','tests/review-storage.test.mjs']);
const syntax=[...files('src'),...files('web'),...files('tests'),...files('docs/evidence/p4a09')].filter(p=>/\.m?js$/.test(p)).map(p=>run(['--check',p]));
const browser=run(['docs/evidence/p4a09/browser.mjs',join(output,'screens')]),recovery=run(['docs/evidence/p4a09/demo.mjs']),generationBrowser=run(['docs/evidence/p4a/browser.mjs']);
const definitions=[
 {name:'ignore content hash',file:'src/local-images.mjs',from:"if(hash(bytes)!==c.payload.contentHash)",to:'if(false)',pattern:'refuses absent host'},
 {name:'ignore adopted inputs',file:'src/local-images.mjs',from:"fail('STALE_EXECUTION_INPUT');",to:'{}',pattern:'refuses absent host'},
 {name:'allow forged generic revision',file:'src/local-images.mjs',from:'if(t&&receiving.get(db)!==p)',to:'if(false)',pattern:'refuses absent host'},
 {name:'ignore local backup relation closure',file:'src/backup.mjs',from:/  validateLocalImageFacts\([^\n]+\);/g,to:'',pattern:'backup closure catches'},
 {name:'allow adoption after rejection without reapproval',file:'src/revisions.mjs',from:"if(latest?.action!=='approveRevision')",to:'if(!latest)',pattern:'two candidates, reject'}
];
const mutations=[];for(const m of definitions){const dir=mkdtempSync(join(tmpdir(),'p4a09-mutation-'));try{for(const p of [...files('src'),...files('web'),...files('tests')]){mkdirSync(dirname(join(dir,p)),{recursive:true});copyFileSync(join(root,p),join(dir,p));}const path=join(dir,m.file),before=readFileSync(path,'utf8'),after=before.replace(m.from,m.to);if(before===after)throw Error('Missing mutation '+m.name);writeFileSync(path,after);const result=run(['--test','--test-name-pattern='+m.pattern,'tests/local-images.test.mjs'],dir);mutations.push({name:m.name,file:m.file,from:String(m.from),to:m.to,...result,detected:result.exitCode===1&&/ERR_ASSERTION|testCodeFailure/.test(result.stdout)});}finally{rmSync(dir,{recursive:true,force:true});}}
const counts=r=>({tests:Number(r.stdout.match(/^# tests (\d+)$/m)?.[1]),passed:Number(r.stdout.match(/^# pass (\d+)$/m)?.[1]),failed:Number(r.stdout.match(/^# fail (\d+)$/m)?.[1]),skipped:Number(r.stdout.match(/^# skipped (\d+)$/m)?.[1]),countedAssertions:[...r.stdout.matchAll(/P0A_ASSERTIONS=(\d+)/g)].reduce((n,m)=>n+Number(m[1]),0)});
const parsed=r=>{try{return JSON.parse(r.stdout);}catch{return {};}};
const targetUnchangedDuringRun=targets.every(p=>digest(p)===sourceSha256[p]);
const engineeringPassed=[focused,related,suite,smoke,...syntax,browser,recovery,generationBrowser].every(r=>r.exitCode===0)&&counts(smoke).tests===5&&[browser,recovery,generationBrowser].every(r=>parsed(r).passed===true)&&mutations.every(m=>m.detected)&&targetUnchangedDuringRun;
const report={environment:{node:process.version,platform:platform(),arch:arch(),release:release()},sourceSha256,targetUnchangedDuringRun,results:{engineeringPassed,gatePassed:false,realCreativeSamples:false,status:'pending-authorized-real-image-samples',originalP4a08:'unchanged-pending',focused:counts(focused),related:counts(related),suite:counts(suite),smoke:counts(smoke),mutationsDetected:mutations.filter(m=>m.detected).length},focused,related,suite,smoke,syntax,browser,recovery,generationBrowser,mutations,limits:['Only synthetic engineering PNG; no authorized real creative images available in repository','No external calls, uploads or provider qualification','Current full tests include related P2/P3; no historical stage stress or old real evidence rebound','Rollback may preserve unreferenced/pending bytes; never a successful receipt','Creator/origin can be null; source and permission are member declarations'],regressionSelection:{reason:'v14 additive schema and shared Revision/review/backup; targeted file/SQLite, migration, concurrency, full current behavior, five smoke, both image UI paths and OS restoration. No old lock/sidecar algorithm change.',smokePattern}};
writeFileSync(join(output,'results.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({results:report.results,targetUnchangedDuringRun,resultFile:join(output,'results.json')},null,2));if(!engineeringPassed)process.exitCode=1;
