import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, mkdtempSync, mkdirSync, copyFileSync, writeFileSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir, platform, arch, release, cpus, totalmem } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
const root=fileURLToPath(new URL('../../../',import.meta.url));
const files=dir=>readdirSync(join(root,dir),{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(join(dir,e.name)):[join(dir,e.name)]);
const targets=['package.json','.node-version','AGENTS.md','README.md','docs/PROJECT.md','docs/CURRENT.md','docs/domain.md','docs/architecture.md','docs/delivery.md','docs/DECISIONS.md','docs/evidence/README.md',
  ...files('src'),...files('tests'),...files('docs/evidence').filter(p=>p.endsWith('.mjs')||p.endsWith('fixture.json')||p.endsWith('synthetic-export.json')),
  'docs/evidence/p0/before.json'].sort();
const digest=p=>createHash('sha256').update(readFileSync(join(root,p))).digest('hex');
const hashes=Object.fromEntries(targets.map(p=>[p,digest(p)]));
function run(args,cwd=root) {
  const r=spawnSync(process.execPath,args,{cwd,encoding:'utf8',env:{PATH:process.env.PATH},timeout:120000,maxBuffer:32*1024*1024});
  return {command:['node',...args],exitCode:r.status,stdout:r.stdout??'',stderr:r.stderr??'',error:r.error?.message??null};
}
function summary(r) {
  return {tests:Number(r.stdout.match(/^# tests (\d+)$/m)?.[1]??0),
    assertions:[...r.stdout.matchAll(/P0A_ASSERTIONS=(\d+)/g)].reduce((n,m)=>n+Number(m[1]),0),
    pass:Number(r.stdout.match(/^# pass (\d+)$/m)?.[1]??0),
    fail:Number(r.stdout.match(/^# fail (\d+)$/m)?.[1]??-1),
    skipped:Number(r.stdout.match(/^# skipped (\d+)$/m)?.[1]??-1)};
}
const good=(r,min)=>r.exitCode===0&&!r.error&&summary(r).tests>=min&&summary(r).fail===0&&summary(r).skipped===0;
const stress=[];
for(let i=0;i<100;i++) {
  stress.push(run(['--test','--test-reporter=tap','--test-name-pattern=20 concurrent','tests/storage.test.mjs']));
  if((i+1)%20===0) console.error(`P0 stress ${i+1}/100; failures=${stress.filter(r=>!good(r,2)).length}`);
}
const sidecar=Array.from({length:20},()=>run(['--test','--test-reporter=tap','tests/sidecar.test.mjs']));
console.error('P0 deterministic sidecar/security rounds completed: 20');
const testFiles=files('tests').filter(p=>p.endsWith('.test.mjs')).sort();
const suites=Array.from({length:10},()=>run(['--test','--test-reporter=tap',...testFiles]));
console.error(`P0 full suites completed: 10; failures=${suites.filter(r=>!good(r,98)).length}`);
const syntax=[...files('src'),...files('tests'),...files('docs/evidence/p0').filter(p=>p.endsWith('.mjs'))].filter(p=>p.endsWith('.mjs')).map(p=>run(['--check',p]));
const combined=Array.from({length:3},()=>run(['docs/evidence/p0/demo.mjs']));
const packages=['p0a','p0b','p0c','p0d'].map(name=>{
  const r=run([`docs/evidence/${name}/verify.mjs`]);
  let evidence;try {evidence=JSON.parse(r.stdout);} catch {}
  console.error(`${name} current acceptance: ${evidence?.results?.passed===true?'passed':'FAILED'}`);
  return {name,...r,results:evidence?.results??null};
});
const mutations=[
  {name:'skip Core sidecar checks',file:'src/core.mjs',from:"for (const suffix of ['-wal', '-shm', '-journal']) safePath(path + suffix);",to:'',pattern:'query rejects'},
  {name:'skip backup sidecar checks',file:'src/backup.mjs',from:"for(const suffix of ['-wal','-shm','-journal']) safe(database+suffix,false,true);",to:'',pattern:'backup rejects'},
  {name:'swallow Core I/O failures',file:'src/core.mjs',from:"if (error.code === 'ENOENT') return; throw error;",to:'return;',pattern:'query propagates'},
  {name:'swallow backup I/O failures',file:'src/backup.mjs',from:"if(optional&&e.code==='ENOENT') return;throw e;",to:'if(optional) return;throw e;',pattern:'backup propagates'}
];
const mutationResults=[];
for(const m of mutations) {
  const temp=mkdtempSync(join(tmpdir(),'p0-sidecar-mutant-'));
  try {
    for(const p of [...files('src'),...files('tests')]) {mkdirSync(dirname(join(temp,p)),{recursive:true});copyFileSync(join(root,p),join(temp,p));}
    const source=readFileSync(join(temp,m.file),'utf8');
    if(!source.includes(m.from)) throw Error('Missing mutation: '+m.name);
    writeFileSync(join(temp,m.file),source.replace(m.from,m.to));
    const r=run(['--test',`--test-name-pattern=${m.pattern}`,'tests/sidecar.test.mjs'],temp);
    mutationResults.push({...m,...r,detected:r.exitCode===1&&r.stdout.includes('ERR_ASSERTION')});
  } finally {rmSync(temp,{recursive:true,force:true});}
}
const before=JSON.parse(readFileSync(join(root,'docs/evidence/p0/before.json'),'utf8'));
const unchanged=targets.every(p=>digest(p)===hashes[p]);
const db=new DatabaseSync(':memory:'),sqlite=db.prepare('SELECT sqlite_version() version').get().version;db.close();
const passed=process.version==='v22.23.2'&&before.reproduced===true&&before.regressionHash===hashes['tests/sidecar.test.mjs']&&
  stress.every(r=>good(r,2))&&sidecar.every(r=>good(r,15))&&suites.every(r=>good(r,98))&&syntax.every(r=>r.exitCode===0)&&
  combined.every(r=>r.exitCode===0&&JSON.parse(r.stdout.match(/^P0_COMBINED=(.*)$/m)?.[1]??'{}').passed===true)&&
  packages.every(r=>r.exitCode===0&&r.results?.passed===true)&&mutationResults.every(r=>r.detected)&&unchanged;
console.log(JSON.stringify({schema:1,scope:'P0a-P0d combined local text/domain acceptance; AC01/AC02/AC03/AC04/AC13 within P0 only',
  environment:{node:process.version,sqlite,platform:platform(),arch:arch(),release:release(),cpu:cpus()[0]?.model,memoryBytes:totalmem(),dependencies:'Pinned Node, built-in SQLite, Python 3 standard library, macOS sandbox-exec; no npm dependencies'},
  sourceSha256:hashes,targetUnchangedDuringRun:unchanged,
  results:{passed,fullSuiteRounds:suites.length,perSuite:suites.map(summary),stressRounds:stress.length,concurrentProcessesPerRound:40,
    sidecarRounds:sidecar.length,combinedRounds:combined.length,packageMutantsDetected:packages.reduce((n,p)=>n+(p.results?.mutantsDetected??0),0),sidecarMutantsDetected:mutationResults.filter(r=>r.detected).length},
  gates:{AC01:['tests/core.test.mjs','tests/storage.test.mjs','tests/imports.test.mjs','tests/sidecar.test.mjs'],
    AC02:['tests/storage.test.mjs','tests/revisions.test.mjs','tests/review-storage.test.mjs','tests/imports.test.mjs'],
    AC03:['tests/legacy-parser.test.mjs','tests/imports.test.mjs'],AC04:['tests/core.test.mjs','tests/revisions.test.mjs','tests/imports.test.mjs'],AC13:['tests/backup.test.mjs','tests/p0d-restore.mjs'],
    combined:'docs/evidence/p0/demo.mjs chains two projects, import replay, conflict diagnostics, two-author adoption, unchanged source and OS-isolated byte/fact restore'},
  stress,sidecar,suites,syntax,combined,packages,mutationResults,
  limits:['Synthetic local text/v1 and known schemas only; no real creator, AI/media, UI or P1-P6 acceptance.',
    '100 rounds of 20 replay + 20 allocation workers and deterministic real SQLite closes are bounded stability evidence, not a proof against all possible races.',
    'Filesystem root remains trusted; no defense claim against hostile same-OS-user replacement between validation and SQLite open.',
    'Full media/external-resource closure, whole-device crash/power loss, long-term archives and real production scale remain future gates.',
    'Historical E13-E16 remain unchanged. Individual verifier scope text retains its package boundary; all here run against the same current bytes.']},null,2));
process.exitCode=passed?0:1;
