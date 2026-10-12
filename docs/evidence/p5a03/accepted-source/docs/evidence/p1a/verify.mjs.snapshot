import { spawnSync } from 'node:child_process';
import { readFileSync,readdirSync,mkdtempSync,mkdirSync,copyFileSync,writeFileSync,rmSync } from 'node:fs';
import { join,dirname } from 'node:path';
import { tmpdir,platform,arch,release } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
const root=fileURLToPath(new URL('../../../',import.meta.url));
const files=dir=>readdirSync(join(root,dir),{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(join(dir,e.name)):[join(dir,e.name)]);
const targets=['package.json','.node-version','AGENTS.md','README.md','docs/CURRENT.md','docs/PROJECT.md','docs/DECISIONS.md','docs/domain.md','docs/architecture.md','docs/delivery.md','docs/evidence/README.md',...files('src'),...files('tests'),...files('docs/evidence').filter(p=>p.endsWith('.mjs')||p.endsWith('fixture.json')||p.endsWith('synthetic-export.json'))].sort();
const digest=p=>createHash('sha256').update(readFileSync(join(root,p))).digest('hex');
const hashes=Object.fromEntries(targets.map(p=>[p,digest(p)]));
function run(args,cwd=root) {
  const r=spawnSync(process.execPath,args,{cwd,encoding:'utf8',env:{PATH:process.env.PATH},timeout:60000,maxBuffer:16*1024*1024});
  return {command:['node',...args],exitCode:r.status,stdout:r.stdout??'',stderr:r.stderr??'',error:r.error?.message??null};
}
const suite=run(['--test','--test-reporter=tap',...files('tests').filter(p=>p.endsWith('.test.mjs'))]);
const syntax=[...files('src'),...files('tests'),...files('docs/evidence/p1a')].filter(p=>p.endsWith('.mjs')).map(p=>run(['--check',p]));
const demo=run(['docs/evidence/p1a/demo.mjs']);
const mutations=[
  {name:'discard persisted document purpose on query',file:'src/creation.mjs',from:'return {...row,purpose,episodeId:row.parentId};',to:"return {...row,purpose:'unspecified',episodeId:row.parentId};",pattern:'short film documents'},
  {name:'lose document episode reassignment',file:'src/creation.mjs',from:"db.prepare('UPDATE objects SET parent_id=?,version=version+1 WHERE id=?').run(p.episodeId,objectId)",to:"db.prepare('UPDATE objects SET version=version+1 WHERE id=?').run(objectId)",pattern:'serial episode order'},
  {name:'ignore organization optimistic version',file:'src/creation.mjs',from:"if(current.version!==c.expectedVersion) fail('VERSION_CONFLICT',{currentVersion:current.version});",to:'',pattern:'serial episode order'},
  {name:'label authenticated human edits as tools',file:'src/revisions.mjs',from:"JSON.stringify(actor ?? { kind:'tool' })",to:"JSON.stringify({ kind:'tool' })",pattern:'member edits persist'},
  {name:'allow expired member session replay',file:'src/review.mjs',from:"if(s.expires_at<=Date.now()) fail('SESSION_EXPIRED');",to:'',pattern:'human edit sessions expire'},
  {name:'silently infer purposes during legacy migration',file:'src/creation.mjs',from:'PRAGMA user_version=4;',to:"INSERT INTO document_purposes SELECT id,'script' FROM objects WHERE kind='Document';\nPRAGMA user_version=4;",pattern:'populated v3 upgrade'},
  {name:'drop human authors from backup',file:'src/backup.mjs',from:'const output=structuredClone(rows), sessions=new Map();',to:"const output=structuredClone(rows), sessions=new Map(); for(const r of output.revisions??[]) r.author=JSON.stringify({kind:'tool'});",pattern:'current schema backup preserves'},
  {name:'order review history by nonpersistent rowid',file:'src/revisions.mjs',from:'ORDER BY e.sequence',to:'ORDER BY d.rowid',pattern:'review history chronological'}
];
const mutationResults=[];
for(const m of mutations) {
  const directory=mkdtempSync(join(tmpdir(),'p1a-mutation-'));
  try {
    for(const p of [...files('src'),...files('tests')]) {mkdirSync(dirname(join(directory,p)),{recursive:true});copyFileSync(join(root,p),join(directory,p));}
    const path=join(directory,m.file),original=readFileSync(path,'utf8');
    if(!original.includes(m.from)) throw Error('Missing mutation: '+m.name);
    writeFileSync(path,original.replace(m.from,m.to));
    const r=run(['--test',`--test-name-pattern=${m.pattern}`,'tests/creation.test.mjs'],directory);
    mutationResults.push({...m,...r,detected:r.exitCode===1&&r.stdout.includes('ERR_ASSERTION')});
  } finally {rmSync(directory,{recursive:true,force:true});}
}
const tests=Number(suite.stdout.match(/^# tests (\d+)$/m)?.[1]??0);
const assertions=[...suite.stdout.matchAll(/P0A_ASSERTIONS=(\d+)/g)].reduce((n,m)=>n+Number(m[1]),0);
const db=new DatabaseSync(':memory:'),sqlite=db.prepare('SELECT sqlite_version() version').get().version;db.close();
const unchanged=targets.every(p=>digest(p)===hashes[p]);
const passed=process.version==='v22.23.2'&&suite.exitCode===0&&tests>=108&&assertions>0&&syntax.every(r=>r.exitCode===0)&&demo.exitCode===0&&mutationResults.every(r=>r.detected)&&unchanged;
console.log(JSON.stringify({schema:1,scope:'P1a creation documents, optional episode organization, authenticated local member authors; full current regression suite',
  environment:{node:process.version,sqlite,platform:platform(),arch:arch(),release:release(),dependencies:'No npm dependencies; Python 3 PTY and macOS sandbox-exec'},sourceSha256:hashes,targetUnchangedDuringRun:unchanged,
  results:{passed,tests,assertions,mutantsDetected:mutationResults.filter(m=>m.detected).length},suite,syntax,demo,mutationResults,
  gates:{purposes:'short film documents',optionalEpisodes:'demo short film: zero Episode objects before and after OS-isolated restore',serial:'demo 60 episodes, only episode 12 order and one script relation change',sharedCore:'same Document/Revision/Branch and approve/adopt/lock/rollback commands in both demo scenarios',authors:'two verified member sessions, forged/expired/revoked/cross-project failures, distinct immutable revision authors',p0Semantics:'full suite plus shared demo, logical-restore chronology regression',restore:'all current schema tables, all bytes and formal queries under OS-denied original root and network',legacy:'populated v3 unchanged facts/blobs/tool authors/import receipts; v1/v2 existing regression'},
  limits:['Synthetic local OS-member sessions, not network authentication, proof of human typing, creator UI or live user acceptance. Same OS account remains trusted.',
    '60 episodes establish organization and query correctness, not real production performance or AI quality.',
    'text/v1 only, no P2 AI, media, remote services, real assets, Git history or deployment operations.',
    'P0 combined verifier is run separately; historical E13-E17 results remain immutable.']},null,2));
process.exitCode=passed?0:1;
