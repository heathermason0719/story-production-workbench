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
  const r=spawnSync(process.execPath,args,{cwd,encoding:'utf8',env:{PATH:process.env.PATH,...(process.env.WORKBENCH_CHROME?{WORKBENCH_CHROME:process.env.WORKBENCH_CHROME}:{})},timeout:120000,maxBuffer:32*1024*1024});
  return {command:['node',...args],exitCode:r.status,stdout:r.stdout??'',stderr:r.stderr??'',error:r.error?.message??null};
}
const suite=run(['--test','--test-reporter=tap',...files('tests').filter(p=>p.endsWith('.test.mjs'))]);
const syntax=[...files('src'),...files('web'),...files('tests'),...files('docs/evidence/p1b')].filter(p=>/\.m?js$/.test(p)).map(p=>run(['--check',p]));
const browser=run(['docs/evidence/p1b/browser.mjs',...process.argv.slice(2)]);
const p1a=run(['docs/evidence/p1a/verify.mjs']);
const mutations=[
  {name:'label workspace edit as tool',file:'src/workspace.mjs',from:'return core.executeHumanRevision(command',to:'return core.execute(command',pattern:'workspace saves authenticated'},
  {name:'drop pinned inputs when saving',file:'src/workspace.mjs',from:"const inputs=base?.inputs.map(({objectId,revisionId,role})=>({objectId,revisionId,role}))??[];",to:'const inputs=[];',pattern:'workspace preserves pinned'},
  {name:'approve merely by opening review',file:'src/workspace.mjs',from:'return new Promise(resolve=>{release=resolve;});',to:'release=()=>{};return Promise.resolve(c);',pattern:'workspace saves authenticated'},
  {name:'allow foreign web origins',file:'src/workspace.mjs',from:"req.headers.origin!==origin||req.headers['content-type']!=='application/json'",to:"req.headers['content-type']!=='application/json'",pattern:'workspace rejects unauthenticated'},
  {name:'allow unauthenticated API writes and reads',file:'src/workspace.mjs',from:"if(req.url!=='/api/connect'&&!(req.headers.cookie??'').split(';').some(v=>v.trim()===`${cookieName}=${access}`)) fail('FORBIDDEN');",to:'',pattern:'workspace rejects unauthenticated'},
  {name:'display candidate as formally adopted',file:'web/workspace.js',from:"$('selection').textContent=state.selection??'尚未正式采用';",to:"$('selection').textContent=state.head??'尚未正式采用';",browser:true},
  {name:'retarget reviewed older revision to latest candidate',file:'web/workspace.js',from:"$('right-revision').value=current.view.target.revisionId;",to:"$('right-revision').value=snapshot.state.head;",browser:true}
];
const mutationResults=[];
for(const m of mutations) {
  const directory=mkdtempSync(join(tmpdir(),'p1b-mutation-'));
  try {
    for(const p of [...files('src'),...files('web'),...files('tests'),...files('docs/evidence/p1b').filter(p=>p.endsWith('.mjs'))]) {mkdirSync(dirname(join(directory,p)),{recursive:true});copyFileSync(join(root,p),join(directory,p));}
    const path=join(directory,m.file),original=readFileSync(path,'utf8');if(!original.includes(m.from))throw Error('Missing mutation: '+m.name);
    writeFileSync(path,original.replace(m.from,m.to));
    const r=run(m.browser?['docs/evidence/p1b/browser.mjs']:['--test',`--test-name-pattern=${m.pattern}`,'tests/workspace.test.mjs'],directory);
    mutationResults.push({...m,...r,detected:r.exitCode===1&&/ERR_ASSERTION|AssertionError/.test(r.stdout+r.stderr)});
  } finally {rmSync(directory,{recursive:true,force:true});}
}
const tests=Number(suite.stdout.match(/^# tests (\d+)$/m)?.[1]??0),assertions=[...suite.stdout.matchAll(/P0A_ASSERTIONS=(\d+)/g)].reduce((n,m)=>n+Number(m[1]),0);
const unchanged=targets.every(p=>digest(p)===hashes[p]);
const passed=process.version==='v22.23.2'&&suite.exitCode===0&&tests>=113&&syntax.every(r=>r.exitCode===0)&&browser.exitCode===0&&JSON.parse(browser.stdout||'{}').passed===true&&p1a.exitCode===0&&JSON.parse(p1a.stdout||'{}').results?.passed===true&&mutationResults.every(m=>m.detected)&&unchanged;
console.log(JSON.stringify({schema:1,scope:'P1b single-member real browser creation loop, P0/P1a invariants and offline recovery',environment:{node:process.version,platform:platform(),arch:arch(),release:release(),dependencies:'No npm dependencies. Installed Chrome (WORKBENCH_CHROME override), Python 3, macOS sandbox-exec.'},sourceSha256:hashes,targetUnchangedDuringRun:unchanged,
  results:{passed,tests,assertions,mutantsDetected:mutationResults.filter(m=>m.detected).length},suite,syntax,browser,p1a,mutationResults,
  gates:{'1':'browser: project and document DOM matches domain snapshot; no Episode required','2':'browser: save allocates new revision and original revision stays exactly equal','3':'browser/API: save and approval do not move selection','4':'browser: explicit left/right IDs, changed lines, older target stays pinned after review','5':'browser: explicit challenge approval then adoption; revision, actor and decision queried','6':'browser: close tab, reopen route, compare history, authors and adoption with Core','7':'same real UI/HTTP/Core for zero-episode short film and episode script','8':'browser SIGKILL and host restart discard unsaved buffer only; can save new candidate after restart','9':'full current suite, P1a verifier, all-table/blob/workspace query offline restore of browser-written projects'},
  limits:['Browser automation is real rendered interaction using synthetic content and member; not a human creator usability study.','Single configured branch/member; no final workspace design, branch merge UI, multi-member collaboration, AI or remote service.','No local draft persistence; unsaved page memory is lost on exit. Member sessions expire after 30 minutes; restart host for a new verified session.']},null,2));
process.exitCode=passed?0:1;
