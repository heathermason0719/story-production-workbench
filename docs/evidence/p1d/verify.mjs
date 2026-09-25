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
const syntax=[...files('src'),...files('web'),...files('tests'),...files('docs/evidence/p1d')].filter(p=>/\.m?js$/.test(p)).map(p=>run(['--check',p]));
const browser=run(['docs/evidence/p1d/browser.mjs',...process.argv.slice(2)]);
const p1c=run(['docs/evidence/p1c/verify.mjs']);
const mutations=[
  {name:'autosave moves official selection',file:'src/drafts.mjs',from:'const version=(current?.version??0)+1;',to:"db.prepare('UPDATE branch_objects SET selection=head WHERE branch_id=? AND object_id=?').run(p.branchId,p.objectId); const version=(current?.version??0)+1;",pattern:'draft lifecycle'},
  {name:'ignore stale draft version',file:'src/drafts.mjs',from:"if((current?.version??0)!==p.expectedDraftVersion)fail('DRAFT_CONFLICT');",to:'',pattern:'draft rejects'},
  {name:'explicit version loses human author',file:'src/drafts.mjs',from:'??[]}},author);',to:"??[]}}, {kind:'tool'});",pattern:'draft lifecycle'},
  {name:'fork from latest instead of selected historical revision',file:'src/drafts.mjs',from:'source=revision(db,p.sourceRevisionId,p.objectId)',to:'source=revision(db,state(db,p.homeBranchId,p.objectId).head,p.objectId)',pattern:'draft lifecycle'},
  {name:'saved draft retains stale base',file:'src/drafts.mjs',from:".run(result.revisionId,p.branchId,p.objectId,author.actorId);",to:'.run(current.baseRevisionId,p.branchId,p.objectId,author.actorId);',pattern:'draft lifecycle'},
  {name:'backup drops recoverable working drafts',file:'src/backup.mjs',from:'const output=structuredClone(rows), sessions=new Map();',to:'const output=structuredClone(rows), sessions=new Map(); if(output.working_drafts)output.working_drafts=[];',pattern:'draft v4 migration'},
  {name:'allow cross-document direction scope',file:'src/drafts.mjs',from:"if(branchId!==homeBranchId&&!db.prepare",to:"if(false&&branchId!==homeBranchId&&!db.prepare",pattern:'draft rejects'},
  {name:'draft version drops pinned upstream inputs',file:'src/drafts.mjs',from:'inputs:base?.inputs.map(({objectId,revisionId,role})=>({objectId,revisionId,role}))??[]',to:'inputs:[]',pattern:'draft versions and directions'},
  {name:'display current continuation as adopted',file:'web/workspace.js',from:"$('selection').textContent=state.selection??'尚未正式采用';",to:"$('selection').textContent=path.head??'尚未正式采用';",browser:true}
];
const mutationResults=[];
for(const m of mutations) {
  const directory=mkdtempSync(join(tmpdir(),'p1d-mutation-'));
  try {
    for(const p of [...files('src'),...files('web'),...files('tests'),...files('docs/evidence/p1d').filter(p=>p.endsWith('.mjs'))]) {mkdirSync(dirname(join(directory,p)),{recursive:true});copyFileSync(join(root,p),join(directory,p));}
    const path=join(directory,m.file),original=readFileSync(path,'utf8');if(!original.includes(m.from))throw Error('Missing mutation: '+m.name);
    writeFileSync(path,original.replace(m.from,m.to));
    const r=run(m.browser?['docs/evidence/p1d/browser.mjs']:['--test',`--test-name-pattern=${m.pattern}`,'tests/drafts.test.mjs'],directory);
    mutationResults.push({...m,...r,detected:r.exitCode===1&&/ERR_ASSERTION|AssertionError/.test(r.stdout+r.stderr)});
  } finally {rmSync(directory,{recursive:true,force:true});}
}
const tests=Number(suite.stdout.match(/^# tests (\d+)$/m)?.[1]??0),assertions=[...suite.stdout.matchAll(/P0A_ASSERTIONS=(\d+)/g)].reduce((n,m)=>n+Number(m[1]),0);
const unchanged=targets.every(p=>digest(p)===hashes[p]);
const passed=process.version==='v22.23.2'&&suite.exitCode===0&&tests>=124&&syntax.every(r=>r.exitCode===0)&&browser.exitCode===0&&JSON.parse(browser.stdout||'{}').passed===true&&p1c.exitCode===0&&JSON.parse(p1c.stdout||'{}').results?.passed===true&&mutationResults.every(m=>m.detected)&&unchanged;
console.log(JSON.stringify({schema:1,scope:'P1d mutable working drafts, explicit immutable versions, document creative directions and P0-P1c recovery invariants',environment:{node:process.version,platform:platform(),arch:arch(),release:release(),dependencies:'No npm dependencies. Installed Chrome (WORKBENCH_CHROME override), Python 3, macOS sandbox-exec.'},sourceSha256:hashes,targetUnchangedDuringRun:unchanged,
  results:{passed,tests,assertions,mutantsDetected:mutationResults.filter(m=>m.detected).length},suite,syntax,browser,p1c,mutationResults,
  gates:{'1':'30 Core updates and 8 real browser autosaves per kind; one draft row, unchanged revision list and selection',
    '2':'normal page close, browser SIGKILL and host restart recover acknowledged text; pending input fault injection in P1b',
    '3':'explicit save returns unique immutable human revision, pinned inputs and exact parent; lost response same-key retry',
    '4':'UUID references, document rename/display-number change and attempted revision update/delete preserve identities',
    '5':'selected old revision seeds named document-only direction, no revision created by fork itself',
    '6':'alternative saved twice while official selection stays unchanged until separate approve/adopt',
    '7':'adopt exact alternative revision; all other histories, sources, authors and drafts remain',
    '8':'same browser/HTTP/Core/SQLite implementation for zero-Episode short film and serial script',
    '9':'all other document histories, states, drafts and review records equal; existing multi-episode fixture',
    '10':'full suite, nested P1c/P1b/P1a gates, v1-v4 migration/backup regression, OS-denied-root/network restore; P0 combined separately'},
  limits:['Synthetic local content/member and real Chrome, not long-term human usability or production-scale acceptance.',
    'Recovery covers server-acknowledged SQLite drafts; unacknowledged input, device loss, disk corruption and arbitrary power-loss matrix are not guaranteed.',
    'One current draft per document/direction. Draft CAS rejects stale writers; no P1e conflict resolution, cross-device merge, AI or whole-work snapshot.',
    'Autosave records metadata-only command receipts/events; it does not retain a historical body per keystroke. No automatic retention cleanup.']},null,2));
process.exitCode=passed?0:1;
