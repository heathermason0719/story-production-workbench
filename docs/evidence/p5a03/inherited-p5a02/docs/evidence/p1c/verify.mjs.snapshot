import { spawnSync } from 'node:child_process';
import { readFileSync,readdirSync,mkdtempSync,mkdirSync,copyFileSync,writeFileSync,rmSync } from 'node:fs';
import { join,dirname } from 'node:path';
import { tmpdir,platform,arch,release } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
const root=fileURLToPath(new URL('../../../',import.meta.url));
const files=dir=>readdirSync(join(root,dir),{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(join(dir,e.name)):[join(dir,e.name)]);
const targets=['package.json','.node-version','AGENTS.md','README.md','docs/PROJECT.md','docs/CURRENT.md','docs/DECISIONS.md','docs/domain.md','docs/architecture.md','docs/delivery.md','docs/evidence/README.md',...files('src'),...files('web'),...files('tests'),...files('docs/evidence').filter(p=>p.endsWith('.mjs'))].sort();
const digest=p=>createHash('sha256').update(readFileSync(join(root,p))).digest('hex');
const hashes=Object.fromEntries(targets.map(p=>[p,digest(p)]));
function run(args,cwd=root) {
  const r=spawnSync(process.execPath,args,{cwd,encoding:'utf8',env:{PATH:process.env.PATH,...(process.env.WORKBENCH_CHROME?{WORKBENCH_CHROME:process.env.WORKBENCH_CHROME}:{})},timeout:240000,maxBuffer:32*1024*1024});
  return {command:['node',...args],exitCode:r.status,stdout:r.stdout??'',stderr:r.stderr??'',error:r.error?.message??null};
}
const suite=run(['--test','--test-reporter=tap',...files('tests').filter(p=>p.endsWith('.test.mjs'))]);
const syntax=[...files('src'),...files('web'),...files('tests'),...files('docs/evidence/p1c')].filter(p=>/\.m?js$/.test(p)).map(p=>run(['--check',p]));
const browser=run(['docs/evidence/p1c/browser.mjs',...process.argv.slice(2)]);
const p1b=run(['docs/evidence/p1b/verify.mjs']);
const mutations=[
  {name:'read latest candidate instead of adopted revision',file:'src/organization.mjs',from:'const revisionId=document.state.selection;',to:'const revisionId=document.state.head;',pattern:'organization reading uses exact'},
  {name:'omit setting documents from project navigation',file:'src/organization.mjs',from:'const result={project,branch,documents,episodes};',to:"const result={project,branch,documents:documents.filter(d=>d.purpose!=='setting'),episodes};",pattern:'organization discovers'},
  {name:'reverse official episode order',file:'src/creation.mjs',from:'ORDER BY e.position IS NULL,e.position,o.id',to:'ORDER BY e.position IS NULL,e.position DESC,o.id',pattern:'organization reading uses exact'},
  {name:'lose script binding on document reassignment',file:'src/creation.mjs',from:"db.prepare('UPDATE objects SET parent_id=?,version=version+1 WHERE id=?').run(p.episodeId,objectId)",to:"db.prepare('UPDATE objects SET version=version+1 WHERE id=?').run(objectId)",pattern:'organization HTTP changes'},
  {name:'ignore stale organization version',file:'src/creation.mjs',from:"if(current.version!==c.expectedVersion) fail('VERSION_CONFLICT',{currentVersion:current.version});",to:'',pattern:'organization HTTP changes'},
  {name:'mislabel adopted reading as candidate',file:'web/workspace.js',from:"part.isAdopted?'本次读取时正式采用':'尚未正式采用，不以候选补齐'",to:"part.isAdopted?'非正式候选':'尚未正式采用，不以候选补齐'",browser:true},
  {name:'hide purpose group in rendered navigation',file:'web/workspace.js',from:'if(!docs.length)continue;',to:"if(!docs.length||purpose==='setting')continue;",browser:true}
];
const mutationResults=[];
for(const m of mutations) {
  const directory=mkdtempSync(join(tmpdir(),'p1c-mutation-'));
  try {
    for(const p of [...files('src'),...files('web'),...files('tests'),...files('docs/evidence/p1c').filter(p=>p.endsWith('.mjs'))]) {mkdirSync(dirname(join(directory,p)),{recursive:true});copyFileSync(join(root,p),join(directory,p));}
    const path=join(directory,m.file),original=readFileSync(path,'utf8');if(!original.includes(m.from))throw Error('Missing mutation: '+m.name);
    writeFileSync(path,original.replace(m.from,m.to));
    const r=run(m.browser?['docs/evidence/p1c/browser.mjs']:['--test',`--test-name-pattern=${m.pattern}`,'tests/organization.test.mjs'],directory);
    mutationResults.push({...m,...r,detected:r.exitCode===1&&/ERR_ASSERTION|AssertionError/.test(r.stdout+r.stderr)});
  } finally {rmSync(directory,{recursive:true,force:true});}
}
const tests=Number(suite.stdout.match(/^# tests (\d+)$/m)?.[1]??0),assertions=[...suite.stdout.matchAll(/P0A_ASSERTIONS=(\d+)/g)].reduce((n,m)=>n+Number(m[1]),0);
const unchanged=targets.every(p=>digest(p)===hashes[p]);
const passed=process.version==='v22.23.2'&&suite.exitCode===0&&tests>=117&&syntax.every(r=>r.exitCode===0)&&browser.exitCode===0&&JSON.parse(browser.stdout||'{}').passed===true&&p1b.exitCode===0&&JSON.parse(p1b.stdout||'{}').results?.passed===true&&mutationResults.every(m=>m.detected)&&unchanged;
console.log(JSON.stringify({schema:1,scope:'P1c project organization and adopted-revision continuous reading, P0/P1a/P1b invariants and offline recovery',environment:{node:process.version,platform:platform(),arch:arch(),release:release(),dependencies:'No npm dependencies. Installed Chrome (WORKBENCH_CHROME override), Python 3, macOS sandbox-exec.'},sourceSha256:hashes,targetUnchangedDuringRun:unchanged,
  results:{passed,tests,assertions,mutantsDetected:mutationResults.filter(m=>m.detected).length},suite,syntax,browser,p1b,mutationResults,
  gates:{'1':'207-document discovery test and real UI purpose groups/search/open',
    '2':'official Episode IDs/positions/scriptIds, duplicate titles and alternatives',
    '3':'UI order/rebind plus table/blob equality for all unaffected facts; conflict and rollback tests',
    '4':'read-only query compares all tables/bytes before and after; exact revision content per segment',
    '5':'adopted-only reading with explicit revision IDs, gaps and independent alternatives; candidates remain separate in editor',
    '6':'same UI zero-Episode short film, all purposes opened, no placeholder object',
    '7':'reading link to edit/compare/save/approve/adopt; original P1b browser regression',
    '8':'kill browser and restart host, reenter reading route, all formal queries equal',
    '9':'full suite, P1b/P1a verifiers, both browser-written projects restored under OS-denied original root/network'},
  limits:['Synthetic local content/member and real Chrome; not human usability or production scale acceptance.',
    'Organization is shared across branches; multiple scripts remain visible alternatives without a main-script choice.',
    'Adopted-only reading snapshot; no temporary candidate mix, live refresh, persistent composite body, batch reorder, branch merge, collaboration or AI.']},null,2));
process.exitCode=passed?0:1;
