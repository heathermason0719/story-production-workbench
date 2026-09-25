import { spawnSync } from 'node:child_process';
import { readFileSync,readdirSync,mkdtempSync,mkdirSync,copyFileSync,writeFileSync,rmSync } from 'node:fs';
import { join,dirname } from 'node:path';
import { tmpdir,platform,arch,release } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
const root=fileURLToPath(new URL('../../../',import.meta.url));
const files=dir=>readdirSync(join(root,dir),{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(join(dir,e.name)):[join(dir,e.name)]);
const targets=['package.json','.node-version','AGENTS.md','README.md','docs/CURRENT.md','docs/PROJECT.md','docs/domain.md','docs/architecture.md','docs/delivery.md','docs/evidence/README.md',...files('src'),...files('tests'),...files('docs/evidence/p0b').filter(p=>!p.endsWith('results.json')&&!p.endsWith('.log'))].sort();
const digest=p=>createHash('sha256').update(readFileSync(join(root,p))).digest('hex');
const hashes=Object.fromEntries(targets.map(p=>[p,digest(p)]));
function run(args,cwd=root) {
  const r=spawnSync(process.execPath,args,{cwd,encoding:'utf8',env:{PATH:process.env.PATH},timeout:60000,maxBuffer:8*1024*1024});
  return {command:['node',...args].join(' '),exitCode:r.status,stdout:r.stdout??'',stderr:r.stderr??'',error:r.error?.message??null};
}
const suite=run(['--test','--test-reporter=tap',...files('tests').filter(p=>p.endsWith('.test.mjs'))]);
const syntax=files('src').filter(p=>p.endsWith('.mjs')).map(p=>run(['--check',p]));
const demo=run(['docs/evidence/p0b/demo.mjs']);
const mutations=[
  {name:'candidate creation silently adopts',file:'src/revisions.mjs',from:'UPDATE branch_objects SET head=? WHERE',to:'UPDATE branch_objects SET selection=head,head=? WHERE',test:'tests/revisions.test.mjs',pattern:'candidate, preview'},
  {name:'accept stale head without explicit head conflict',file:'src/revisions.mjs',from:'if (current.head !== p.expectedHead)',to:'if (false)',test:'tests/revisions.test.mjs',pattern:'head conflicts'},
  {name:'bypass selection lock',file:'src/revisions.mjs',from:"c.type === 'adoptRevision' && current.locked",to:"c.type === 'adoptRevision' && false",test:'tests/revisions.test.mjs',pattern:'fork, explicit merge'},
  {name:'ignore stale input baseline',file:'src/revisions.mjs',from:"c.type !== 'setLock' && staleInputs.length",to:"c.type !== 'setLock' && false",test:'tests/revisions.test.mjs',pattern:'exact pinned inputs'},
  {name:'ignore grant expiry',file:'src/review.mjs',from:'if(grant.expires_at<=Date.now())',to:'if(false)',test:'tests/review-storage.test.mjs',pattern:'expired grants'},
  {name:'ignore changes during human confirmation',file:'src/review.mjs',from:'if(hash(canonical(view))!==expectedViewHash)',to:'if(false)',test:'tests/review-storage.test.mjs',pattern:'declined and changed'},
  {name:'commit partial facts when event insertion fails',file:'src/core.mjs',from:"} catch (error) { if(!committed) db.exec('ROLLBACK'); throw error; }",to:"} catch (error) { if(!committed) db.exec('COMMIT'); throw error; }",test:'tests/review-storage.test.mjs',pattern:'event failure rolls back'},
  {name:'remove immutable revision update protection',file:'src/revisions.mjs',from:"CREATE TRIGGER immutable_revision_update BEFORE UPDATE ON revisions BEGIN SELECT RAISE(ABORT,'immutable revision'); END;",to:'',test:'tests/review-storage.test.mjs',pattern:'immutable content and decision'}
];
const mutationResults=[];
for(const m of mutations) {
  const directory=mkdtempSync(join(tmpdir(),'p0b-mutation-'));
  try {
    for(const path of [...files('src'),...files('tests')]) {mkdirSync(dirname(join(directory,path)),{recursive:true});copyFileSync(join(root,path),join(directory,path));}
    const source=readFileSync(join(root,m.file),'utf8');
    if(!source.includes(m.from)) throw new Error(`Missing mutation target: ${m.name}`);
    writeFileSync(join(directory,m.file),source.replaceAll(m.from,m.to));
    const result=run(['--test',`--test-name-pattern=${m.pattern}`,m.test],directory);
    mutationResults.push({...m,...result,detected:result.exitCode===1&&/ERR_ASSERTION/.test(result.stdout)});
  }finally{rmSync(directory,{recursive:true,force:true});}
}
const db=new DatabaseSync(':memory:');const sqlite=db.prepare('SELECT sqlite_version() version').get().version;db.close();
const tests=Number(suite.stdout.match(/^# tests (\d+)$/m)?.[1]??0);
const assertions=[...suite.stdout.matchAll(/P0A_ASSERTIONS=(\d+)/g)].reduce((n,m)=>n+Number(m[1]),0);
const unchanged=targets.every(p=>digest(p)===hashes[p]);
const passed=process.version==='v22.23.2'&&suite.exitCode===0&&tests>0&&assertions>0&&syntax.every(r=>r.exitCode===0)&&demo.exitCode===0&&mutationResults.every(r=>r.detected)&&unchanged;
console.log(JSON.stringify({schema:1,scope:'P0b local immutable revisions, branch/selection/lock conflicts and AC05 member/confirmation/approval subset; includes P0a regression',
 environment:{node:process.version,sqlite,platform:platform(),arch:arch(),osRelease:release(),dependencies:'No npm dependencies; Python 3 standard library for synthetic PTY test'},
 sourceSha256:hashes,targetUnchangedDuringRun:unchanged,fixture:'docs/evidence/p0b/fixture.json and generated synthetic test fixtures',
 results:{passed,tests,assertions,mutantsDetected:mutationResults.filter(m=>m.detected).length},syntax,suite,demo,mutationResults,
 limits:['Terminal tests use an automated pseudo-terminal and synthetic trusted-host adapter, not real creator acceptance.',
 'Trust boundary is local configured OS account and isolated JSON tool entrypoint; not hostile code with the same OS permissions.',
 'text/v1 proposals only; no real image/video/audio media, media schema validation, timebase or playback.',
 'No P0c imports, P0d backups, worker/batch/budget, network/AI services, UI or production deployment.',
 'SQLite rollback/reopen and content hash checks are not the full process/power-loss crash matrix.',
 'No scale/performance acceptance; revision/history/impact query lists are currently unpaginated.',
 'Built-in SQLite remains experimental in Node 22.23.2.']},null,2));
process.exitCode=passed?0:1;
