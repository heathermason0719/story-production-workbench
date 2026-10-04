import { spawnSync } from 'node:child_process';
import { readFileSync,readdirSync,mkdtempSync,mkdirSync,copyFileSync,writeFileSync,rmSync } from 'node:fs';
import { join,dirname } from 'node:path';
import { tmpdir,platform,arch,release } from 'node:os';
import { createHash } from 'node:crypto';
const root=new URL('../../../',import.meta.url).pathname;
const files=dir=>readdirSync(join(root,dir),{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(join(dir,e.name)):[join(dir,e.name)]);
const targets=['package.json','.node-version','AGENTS.md','README.md','docs/PROJECT.md','docs/domain.md','docs/architecture.md','docs/delivery.md',...files('src'),...files('web'),...files('tests'),...files('docs/evidence/p3a').filter(p=>p.endsWith('.mjs')),'docs/evidence/p0c/demo.mjs','docs/evidence/p2f/demo.mjs','docs/evidence/p2f/restore.mjs','docs/evidence/bridge/synthetic-export.json','docs/evidence/p2e/real-development-5.json'].sort();
const digest=p=>createHash('sha256').update(readFileSync(join(root,p))).digest('hex');
const sourceSha256=Object.fromEntries(targets.map(p=>[p,digest(p)]));
function run(args,cwd=root,timeout=300000) {
  console.error('P3a: '+args.join(' ')); const start=Date.now();
  const r=spawnSync(process.execPath,args,{cwd,encoding:'utf8',env:{PATH:process.env.PATH},timeout,maxBuffer:128*1024*1024});
  return {command:['node',...args],exitCode:r.status,durationMs:Date.now()-start,stdout:r.stdout??'',stderr:r.stderr??'',error:r.error?.message??null};
}
const focused=run(['--test','tests/shots.test.mjs']);
const suite=run(['--test','--test-reporter=tap',...files('tests').filter(p=>p.endsWith('.test.mjs'))]);
const smokePattern='duplicate display numbers across projects|command replay is canonical|immutable content and decision history survive|event failure rolls back approval|candidate, preview, approval and adoption remain independent';
const smoke=run(['--test','--test-reporter=tap','--test-name-pattern='+smokePattern,'tests/core.test.mjs','tests/revisions.test.mjs','tests/review-storage.test.mjs']);
const syntax=[...files('src'),...files('tests'),...files('docs/evidence/p3a')].filter(p=>p.endsWith('.mjs')).map(p=>run(['--check',p]));
const recovery=run(['docs/evidence/p3a/demo.mjs']);
const importRegression=run(['docs/evidence/p0c/demo.mjs']);
const controlledRecovery=run(['docs/evidence/p2f/demo.mjs']);
const definitions=[
  {name:'allow source from other Episode',from:"if(d.parentId!==episodeId) fail('SHOT_SOURCE_SCOPE_MISMATCH');",to:'',pattern:'rejects wrong project'},
  {name:'accept stale document organization',from:"if(d.version!==s.documentVersion) fail('VERSION_CONFLICT',{currentVersion:d.version});",to:'',pattern:'rejects wrong project'},
  {name:'accept incorrect source text',from:"if(text.slice(s.start,s.end).join('')!==s.text) fail('SHOT_SOURCE_TEXT_MISMATCH');",to:'',pattern:'rejects wrong project'},
  {name:'accept incorrect content hash',from:"if(r.contentHash!==s.contentHash) fail('SHOT_SOURCE_HASH_MISMATCH');",to:'',pattern:'rejects wrong project'},
  {name:'ignore Shot optimistic baseline',from:"if(o.version!==c.expectedVersion) fail('VERSION_CONFLICT',{currentVersion:o.version});",to:'',pattern:'immutable source legacy'},
  {name:'invalidate unrelated source spans',from:'s.start<q.range.end&&q.range.start<s.end',to:'true',pattern:'stable source survives'},
  {name:'backup trusts forged metadata without reading bytes',from:'if(readContent) checkContent(s,{contentHash:r.content_hash,content:readContent(r.content_hash)});',to:'',pattern:'backup rechecks exact source bytes'},
  {name:'source silently follows newest head',from:'const r=revision(db,s.revisionId,s.documentId); checkContent(s,r);',to:"const r=revision(db,db.prepare('SELECT head FROM branch_objects WHERE object_id=?').get(s.documentId).head,s.documentId); checkContent(s,r);",pattern:'old exact Revision'},
];
const mutations=[];
for(const m of definitions) {
  const directory=mkdtempSync(join(tmpdir(),'p3a-mutation-'));
  try {
    for(const p of [...files('src'),...files('tests')]) {mkdirSync(dirname(join(directory,p)),{recursive:true});copyFileSync(join(root,p),join(directory,p));}
    const path=join(directory,'src/shots.mjs'),original=readFileSync(path,'utf8');if(!original.includes(m.from)) throw Error('Missing mutation '+m.name);
    writeFileSync(path,original.replace(m.from,m.to));
    const result=run(['--test','--test-name-pattern='+m.pattern,'tests/shots.test.mjs'],directory);
    mutations.push({...m,...result,detected:result.exitCode===1&&(/ERR_ASSERTION|testCodeFailure/.test(result.stdout))});
  } finally {rmSync(directory,{recursive:true,force:true});}
}
const parse=r=>{try{return JSON.parse(r.stdout);}catch{return{};}};
const local=focused.exitCode===0&&mutations.every(m=>m.detected);
const recovered=recovery.exitCode===0&&parse(recovery).passed===true;
const targetUnchangedDuringRun=targets.every(p=>digest(p)===sourceSha256[p]);
const counts=r=>({tests:Number(r.stdout.match(/^# tests (\d+)$/m)?.[1]),passed:Number(r.stdout.match(/^# pass (\d+)$/m)?.[1]),failed:Number(r.stdout.match(/^# fail (\d+)$/m)?.[1]),assertions:[...r.stdout.matchAll(/P0A_ASSERTIONS=(\d+)/g)].reduce((n,m)=>n+Number(m[1]),0)});
const gates={
  'P3a-01':{passed:local&&recovered,evidence:'two forms, reopen, exact source and four OS recoveries'},
  'P3a-02':{passed:local,evidence:'identity, range, exact old Revision, errors and immutable binding'},
  'P3a-03':{passed:local&&recovered&&suite.exitCode===0&&importRegression.exitCode===0&&controlledRecovery.exitCode===0,evidence:'v1-v10 upgrade/old backup; populated v10/v11 import review control execution recovery'},
  'P3a-04':{passed:local&&recovered,evidence:'8-process replay, two-writer CAS, 4-way migration, DDL/write faults and continued restored Core'},
  'P3a-05':{passed:local&&suite.exitCode===0&&smoke.exitCode===0&&syntax.every(r=>r.exitCode===0)&&targetUnchangedDuringRun,evidence:'synthetic local scope, regression, five behavior smoke cases and target hashes'},
};
const passed=Object.values(gates).every(g=>g.passed);
console.log(JSON.stringify({environment:{node:process.version,platform:platform(),arch:arch(),release:release()},sourceSha256,targetUnchangedDuringRun,results:{passed,focused:counts(focused),suite:counts(suite),smoke:counts(smoke),mutantsDetected:mutations.filter(m=>m.detected).length},gates,focused,suite,smoke,syntax,recovery,importRegression,controlledRecovery,mutations,
  regressionSelection:{smokePattern,reason:'Additive v11 schema and backup closure: current behaviors including old schema upgrades and P0/P1/P2 faults; targeted Shot transaction, concurrent migration and write races; populated OS isolated old/new backup continuation. No changes to old SQLite lock/sidecar strategy.',notRun:['Historical P0 100-round stress','Full P1f/P2i nested combination','Real model or media calls','New UI/browser gate (no UI change)']},limits:['Legacy Episode Shot source remains explicitly unbound until a separate exact binding command.','One immutable source span per Shot; no rebind, complete VisualPlan, media schema or UI.','Impact query describes exact dependencies and optional original-coordinate overlap; it does not infer diffs, invalidate selections or schedule work.']},null,2));
process.exitCode=passed?0:1;
