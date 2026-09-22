import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, copyFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir, platform, arch, release } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
const root=fileURLToPath(new URL('../../../',import.meta.url));
const base='3e2dae0';
const temp=mkdtempSync(join(tmpdir(),'p0-race-baseline-'));
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
function run(args) {
  const r=spawnSync(process.execPath,args,{cwd:temp,encoding:'utf8',env:{PATH:process.env.PATH},timeout:60000,maxBuffer:16*1024*1024});
  return {command:['node',...args],exitCode:r.status,stdout:r.stdout??'',stderr:r.stderr??'',error:r.error?.message??null};
}
try {
  const archive=spawnSync('git',['archive',base],{cwd:root,maxBuffer:32*1024*1024});
  if(archive.status!==0) throw Error('baseline archive failed');
  const unpack=spawnSync('tar',['-x','-C',temp],{input:archive.stdout});
  if(unpack.status!==0) throw Error('baseline unpack failed');
  const sourceHashes=Object.fromEntries(['src/core.mjs','src/backup.mjs'].map(p=>[p,digest(readFileSync(join(temp,p)))]));
  copyFileSync(join(root,'tests/sidecar.test.mjs'),join(temp,'tests/sidecar.test.mjs'));
  const deterministic=Array.from({length:3},()=>run(['--test','--test-reporter=tap','tests/sidecar.test.mjs']));
  // Diagnostics only: preserve scheduling, process counts, assertions and production behavior.
  const cli=join(temp,'src/cli.mjs');
  writeFileSync(cli,readFileSync(cli,'utf8').replace('const detail = error instanceof DomainError', 'console.error(error);\n  const detail = error instanceof DomainError'));
  const storage=join(temp,'tests/storage.test.mjs');
  writeFileSync(storage,readFileSync(storage,'utf8').replaceAll('assert.ok(results.every(r => r.status === 0 && r.body.ok));','assert.ok(results.every(r => r.status === 0 && r.body.ok), JSON.stringify(results.filter(r => r.status !== 0)));'));
  const natural=[];
  for(let n=0;n<100;n++) {
    natural.push(run(['--test','--test-reporter=tap','--test-name-pattern=20 concurrent','tests/storage.test.mjs']));
    if(natural.filter(r=>r.exitCode!==0&&r.stdout.includes('ENOENT')&&r.stdout.includes('metadata.sqlite-shm')).length>=3) break;
  }
  const failures=natural.filter(r=>r.exitCode!==0&&r.stdout.includes('ENOENT')&&r.stdout.includes('metadata.sqlite-shm')).length;
  const reproduced=deterministic.every(r=>r.exitCode===1&&r.stdout.includes('# fail 3')&&r.stdout.includes('ENOENT'))&&failures>=2;
  console.log(JSON.stringify({base,sourceHashes,regressionHash:digest(readFileSync(join(root,'tests/sidecar.test.mjs'))),environment:{node:process.version,platform:platform(),arch:arch(),release:release()},
    method:'Three deterministic real SQLite closes, then up to 100 original 20-process replay/allocation rounds; stop after three natural SHM ENOENT failures. Only temporary CLI/assertion diagnostics differ from baseline.',
    reproduced,naturalRounds:natural.length,naturalShmFailures:failures,deterministic,natural},null,2));
  process.exitCode=reproduced?0:1;
} finally {rmSync(temp,{recursive:true,force:true});}
