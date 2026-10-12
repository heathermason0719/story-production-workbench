import { spawnSync } from 'node:child_process';
import { readFileSync,readdirSync,mkdtempSync,mkdirSync,copyFileSync,writeFileSync,rmSync } from 'node:fs';
import { join,dirname } from 'node:path';
import { tmpdir,platform,arch,release } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
const root=fileURLToPath(new URL('../../../',import.meta.url));
const files=dir=>readdirSync(join(root,dir),{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(join(dir,e.name)):[join(dir,e.name)]);
const targets=['package.json','.node-version','AGENTS.md','README.md','docs/CURRENT.md','docs/PROJECT.md','docs/DECISIONS.md','docs/domain.md','docs/architecture.md','docs/delivery.md','docs/evidence/README.md',...files('src'),...files('tests'),...files('docs/evidence/p0d').filter(p=>!p.endsWith('results.json')&&!p.endsWith('.log'))].sort();
const digest=p=>createHash('sha256').update(readFileSync(join(root,p))).digest('hex');
const hashes=Object.fromEntries(targets.map(p=>[p,digest(p)]));
function run(args,cwd=root) {
  const r=spawnSync(process.execPath,args,{cwd,encoding:'utf8',env:{PATH:process.env.PATH},timeout:60000,maxBuffer:16*1024*1024});
  return {command:['node',...args].join(' '),exitCode:r.status,stdout:r.stdout??'',stderr:r.stderr??'',error:r.error?.message??null};
}
const suite=run(['--test','--test-reporter=tap',...files('tests').filter(p=>p.endsWith('.test.mjs'))]);
const syntax=files('src').filter(p=>p.endsWith('.mjs')).map(p=>run(['--check',p]));
const demo=run(['docs/evidence/p0d/demo.mjs']);
const mutations=[
  {name:'omit orphan and interrupted-write bytes',from:'for(const file of readdirSync(directory).sort()) {',to:'for(const file of readdirSync(directory).sort()) { if(!references.has(file)) continue;',pattern:'all facts, branch histories'},
  {name:'accept content-address hash mismatch',from:"if(digestPattern.test(file)&&file!==sha256) fail('CORRUPT_BACKUP_CONTENT',{contentHash:file});",to:'',pattern:'backup rejects wrong hash'},
  {name:'accept missing referenced bytes',from:"for(const h of references.keys()) if(!found.has(h)) fail('MISSING_BACKUP_CONTENT',{contentHash:h});",to:'',pattern:'backup rejects missing'},
  {name:'export recognized credentials embedded in content',from:'function noSecrets(value) {',to:'function noSecrets(value) { return;',pattern:'embedded recognizable credentials'},
  {name:'accept unresolved external resources',from:'noExternalResources(bytes);',to:'',pattern:'unmaterialized structured external'},
  {name:'overwrite existing restore target',from:"if(exists(p)) fail('DESTINATION_EXISTS');",to:"if(exists(p)) rmSync(p,{recursive:true,force:true});",pattern:'new directories only'},
  {name:'snapshot before concurrent writer commits',from:"db.exec('PRAGMA busy_timeout=5000; BEGIN IMMEDIATE;');",to:"db.exec('PRAGMA busy_timeout=5000; BEGIN;');",pattern:'backup waits for a concurrent'},
  {name:'silently omit unmodeled project media',from:'sourceLayout(source);',to:'',pattern:'unmodeled project resource'}
];
const mutationResults=[];
for(const m of mutations) {
  const directory=mkdtempSync(join(tmpdir(),'p0d-mutation-'));
  try {
    for(const path of [...files('src'),...files('tests')]) {mkdirSync(dirname(join(directory,path)),{recursive:true});copyFileSync(join(root,path),join(directory,path));}
    const path=join(directory,'src/backup.mjs'),original=readFileSync(path,'utf8');
    if(!original.includes(m.from)) throw Error(`Missing mutation target: ${m.name}`);
    writeFileSync(path,original.replace(m.from,m.to));
    const result=run(['--test',`--test-name-pattern=${m.pattern}`,'tests/backup.test.mjs'],directory);
    mutationResults.push({...m,...result,detected:result.exitCode===1&&/ERR_ASSERTION/.test(result.stdout)});
  } finally {rmSync(directory,{recursive:true,force:true});}
}
const db=new DatabaseSync(':memory:');const sqlite=db.prepare('SELECT sqlite_version() version').get().version;db.close();
const tests=Number(suite.stdout.match(/^# tests (\d+)$/m)?.[1]??0);
const assertions=[...suite.stdout.matchAll(/P0A_ASSERTIONS=(\d+)/g)].reduce((n,m)=>n+Number(m[1]),0);
const unchanged=targets.every(p=>digest(p)===hashes[p]);
const passed=process.version==='v22.23.2'&&suite.exitCode===0&&tests>0&&assertions>0&&syntax.every(r=>r.exitCode===0)&&demo.exitCode===0&&mutationResults.every(r=>r.detected)&&unchanged;
console.log(JSON.stringify({schema:1,scope:'P0d consistent full local domain backup, integrity and new-directory offline restore; P0a/P0b/P0c regressions',
  environment:{node:process.version,sqlite,platform:platform(),arch:arch(),osRelease:release(),dependencies:'No npm dependencies; macOS sandbox-exec for OS-enforced offline restore, Python 3 for existing PTY tests'},
  sourceSha256:hashes,targetUnchangedDuringRun:unchanged,fixtures:'tests/p0d-support.mjs and synthetic literals in tests/backup.test.mjs',
  results:{passed,tests,assertions,mutantsDetected:mutationResults.filter(r=>r.detected).length},syntax,suite,demo,mutationResults,
  limits:['Current known schemas v1-v3 and text/v1/import raw bytes only. No future media semantic schema or external-resource materialization.',
    'Recognizable embedded secrets block the whole backup; arbitrary unlabeled secret text cannot be reliably identified. Config/env and operational token hashes are excluded by construction.',
    'Backup is not encrypted or signed; checksums establish integrity, not authenticity against an attacker rewriting the entire package.',
    'Local single-authority locking, no hostile same-user filesystem race defense, no whole-device power-loss/crash matrix, scale or long-term archival acceptance.',
    'No real assets, AI/media services, UI, P1, commit or donor execution. SQLite remains experimental.']},null,2));
process.exitCode=passed?0:1;
