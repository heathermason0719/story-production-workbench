import { spawnSync } from 'node:child_process';
import { readFileSync,readdirSync,mkdtempSync,mkdirSync,copyFileSync,writeFileSync,rmSync } from 'node:fs';
import { join,dirname } from 'node:path';
import { tmpdir,platform,arch,release } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
const root=fileURLToPath(new URL('../../../',import.meta.url));
const files=dir=>readdirSync(join(root,dir),{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(join(dir,e.name)):[join(dir,e.name)]);
const targets=['package.json','.node-version','AGENTS.md','README.md','docs/CURRENT.md','docs/PROJECT.md','docs/domain.md','docs/architecture.md','docs/delivery.md','docs/evidence/README.md',...files('src'),...files('tests'),...files('docs/evidence/p0c').filter(p=>!p.endsWith('results.json')&&!p.endsWith('.log')),'docs/evidence/bridge/synthetic-export.json','docs/evidence/bridge/synthetic-export.md'].sort();
const digest=p=>createHash('sha256').update(readFileSync(join(root,p))).digest('hex');
const hashes=Object.fromEntries(targets.map(p=>[p,digest(p)]));
function run(args,cwd=root) {
  const r=spawnSync(process.execPath,args,{cwd,encoding:'utf8',env:{PATH:process.env.PATH},timeout:60000,maxBuffer:12*1024*1024});
  return {command:['node',...args].join(' '),exitCode:r.status,stdout:r.stdout??'',stderr:r.stderr??'',error:r.error?.message??null};
}
const suite=run(['--test','--test-reporter=tap',...files('tests').filter(p=>p.endsWith('.test.mjs'))]);
const syntax=files('src').filter(p=>p.endsWith('.mjs')).map(p=>run(['--check',p]));
const demo=run(['docs/evidence/p0c/demo.mjs']);
const mutations=[
  {name:'ignore stale dry-run plan',file:'src/imports.mjs',from:"if(expectedPlanHash!==plan.planHash) fail('IMPORT_PLAN_STALE',{plan});",to:'',pattern:'stale plans'},
  {name:'overwrite writer same-version source',file:'src/imports.mjs',from:"source.format==='writer-text'&&e.sourceVersion!==undefined&&",to:'false&&',pattern:'writer explicit versions'},
  {name:'allow namespace to change target branch',file:'src/imports.mjs',from:'ns&&(ns.branch_id!==branchId||ns.format!==source.format||ns.source_project!==source.sourceProject)',to:'false',pattern:'source identity is project scoped'},
  {name:'ignore immutable object parent on later import',file:'src/imports.mjs',from:'!target||target.kind!==e.kind||(target.parent_id??null)!==desiredParent',to:'false',pattern:'writer revisions cannot'},
  {name:'commit partial import when event fails',file:'src/core.mjs',from:"} catch (error) { if(!committed) db.exec('ROLLBACK'); throw error; }",to:"} catch (error) { if(!committed) db.exec('COMMIT'); throw error; }",pattern:'event failure rolls back the complete import'},
  {name:'accept corrupt source bytes',file:'src/content-store.mjs',from:'if(hash(bytes)!==digest)',to:'if(false)',pattern:'event failure rolls back the complete import'}
];
const mutationResults=[];
for(const m of mutations) {
  const directory=mkdtempSync(join(tmpdir(),'p0c-mutation-'));
  try {
    for(const path of [...files('src'),...files('tests'),'docs/evidence/bridge/synthetic-export.json']) {mkdirSync(dirname(join(directory,path)),{recursive:true});copyFileSync(join(root,path),join(directory,path));}
    const original=readFileSync(join(root,m.file),'utf8');
    if(!original.includes(m.from)) throw new Error(`Missing mutation target: ${m.name}`);
    writeFileSync(join(directory,m.file),original.replaceAll(m.from,m.to));
    const result=run(['--test',`--test-name-pattern=${m.pattern}`,'tests/imports.test.mjs'],directory);
    mutationResults.push({...m,...result,detected:result.exitCode===1&&/ERR_ASSERTION/.test(result.stdout)});
  } finally {rmSync(directory,{recursive:true,force:true});}
}
const db=new DatabaseSync(':memory:');const sqlite=db.prepare('SELECT sqlite_version() version').get().version;db.close();
const tests=Number(suite.stdout.match(/^# tests (\d+)$/m)?.[1]??0);
const assertions=[...suite.stdout.matchAll(/P0A_ASSERTIONS=(\d+)/g)].reduce((n,m)=>n+Number(m[1]),0);
const unchanged=targets.every(p=>digest(p)===hashes[p]);
const passed=process.version==='v22.23.2'&&suite.exitCode===0&&tests>0&&assertions>0&&syntax.every(r=>r.exitCode===0)&&demo.exitCode===0&&mutationResults.every(r=>r.detected)&&unchanged;
console.log(JSON.stringify({schema:1,scope:'P0c local legacy parsing, read-only preview, atomic import, provenance and idempotency; includes P0a/P0b regression',
  environment:{node:process.version,sqlite,platform:platform(),arch:arch(),osRelease:release(),dependencies:'No npm dependencies; Python 3 standard library for synthetic PTY regression'},
  sourceSha256:hashes,targetUnchangedDuringRun:unchanged,fixtures:'bridge synthetic-export JSON/Markdown and synthetic literals in tests/legacy-parser.test.mjs and tests/imports.test.mjs',
  results:{passed,tests,assertions,mutantsDetected:mutationResults.filter(r=>r.detected).length},syntax,suite,demo,mutationResults,
  limits:['Only synthetic local data; no donor execution, real migration, network, AI, media services or UI.',
  'P0c text candidates and source relationships; not P3 visual plans, SourceSpan playback, media schemas or database migration.',
  'Structured legacy changes need an explicit mapping decision; positional shot identities are never silently rebound.',
  'Writer versions require explicit metadata; filenames and current.txt cannot adopt or choose a version.',
  'A/B speakers without a registry remain unresolved source claims; duration/dialogue heuristics are warnings, not provider limits or quality acceptance.',
  'UTF-8 text only, 512 KiB source limit; no DOCX/PDF, binary assets, tasks, alternate encodings, backup/restore or full crash matrix.',
  'Import/history lists are not paginated; no scale/performance acceptance. Node SQLite remains experimental.']},null,2));
process.exitCode=passed?0:1;
