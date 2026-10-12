import { spawnSync } from 'node:child_process';
import { readFileSync,readdirSync,mkdtempSync,mkdirSync,copyFileSync,writeFileSync,rmSync } from 'node:fs';
import { join,dirname } from 'node:path';
import { tmpdir,platform,arch,release } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
const root=fileURLToPath(new URL('../../../',import.meta.url));
const files=dir=>readdirSync(join(root,dir),{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(join(dir,e.name)):[join(dir,e.name)]);
const targets=['package.json','.node-version','AGENTS.md','README.md','docs/PROJECT.md','docs/domain.md','docs/architecture.md','docs/delivery.md','docs/DECISIONS.md',...files('src'),...files('web'),...files('tests'),...files('docs/evidence').filter(p=>p.endsWith('.mjs'))].sort();
const digest=p=>createHash('sha256').update(readFileSync(join(root,p))).digest('hex');
const hashes=Object.fromEntries(targets.map(p=>[p,digest(p)]));
function run(args,cwd=root,timeout=180000) {
  console.error('P2c: '+args.join(' '));
  const r=spawnSync(process.execPath,args,{cwd,encoding:'utf8',env:{PATH:process.env.PATH},timeout,maxBuffer:128*1024*1024});
  return {command:['node',...args],exitCode:r.status,stdout:r.stdout??'',stderr:r.stderr??'',error:r.error?.message??null};
}
const focused=run(['--test','--test-reporter=tap','tests/execution.test.mjs']);
const suite=run(['--test','--test-reporter=tap',...files('tests').filter(p=>p.endsWith('.test.mjs'))]);
const smokePattern='duplicate display numbers across projects|command replay is canonical|immutable content and decision history survive|event failure rolls back approval|candidate, preview, approval and adoption remain independent';
const smoke=run(['--test','--test-reporter=tap','--test-name-pattern='+smokePattern,'tests/core.test.mjs','tests/revisions.test.mjs','tests/review-storage.test.mjs']);
const syntax=[...files('src'),...files('tests'),...files('docs/evidence/p2c')].filter(p=>p.endsWith('.mjs')).map(p=>run(['--check',p]));
const demo=run(['docs/evidence/p2c/demo.mjs']);
// Additive schema + shared receipt helper warrant the complete existing P2b
// acceptance (including its original 22 mutations), not historical P0 stress.
const p2b=run(['docs/evidence/p2b/verify.mjs'],root,300000);
const competition=[];
for(let i=0;i<20;i++)competition.push(run(['--test','--test-name-pattern=execution two workers race','tests/execution.test.mjs']));
const mutations=[
  {name:'reuse caller supplied old capability for a new claim',file:'src/core.mjs',from:"const claimKey=command.type==='claimExecutionWork'?createHmac('sha256',hostSecret).update(command.commandId).digest('hex'):null;",to:"const claimKey=command.type==='claimExecutionWork'?(leaseKey??createHmac('sha256',hostSecret).update(command.commandId).digest('hex')):null;",pattern:'execution new Attempt'},
  {name:'omit expired exhausted scheduler reconciliation',file:'src/mock-executor.mjs',from:"if(work.status==='running'&&work.attempts.at(-1).leaseUntil<=Date.now())execute('reconcileExecutionWork',{workId:work.workId});",to:'',pattern:'execution scheduler reconciles'},
  {name:'reuse visible worker identity without claim capability',from:"if(attempt&&(typeof host.leaseKey!=='string'||!/^[a-f0-9]{64}$/.test(host.leaseKey)||hash(host.leaseKey)!==attempt.lease_key_hash||attempt.worker_id!==c.payload.workerId))",to:'if(false)',pattern:'execution identical worker'},
  {name:'commit artifact after lease expiration during IO',from:'active(db,a,p,Date.now());',to:'',pattern:'execution disk delay'},
  {name:'accept failure without a durable transition event',from:"if(a.status==='failed'&&!eventsFor('failExecutionAttempt','attempt_id',a.id).some(e=>e.occurred_at===a.ended_at&&JSON.parse(e.payload).result.status==='failed'))bad();",to:'',pattern:'execution backup rejects unrecorded'},
  {name:'accept interruption without durable reconciliation',from:'if(!reconciled&&!reclaimed)bad();',to:'',pattern:'execution backup rejects unrecorded'},
  {name:'accept mismatched result sources',from:"if(canonical(p.sources.map(canonical).sort())!==canonical(sources.map(canonical).sort()))",to:'if(false)',pattern:'execution validates bytes'},
  {name:'ignore worker ownership',from:'||a.worker_id!==p.workerId',to:'',also:{from:'||attempt.worker_id!==c.payload.workerId',to:''},pattern:'execution retries add'},
  {name:'ignore expired lease at artifact boundary',from:'||a.lease_until<=now',to:'',pattern:'execution retries add'},
  {name:'bypass execution responsibility control scope',from:"if(canonical(basis.scope)!==canonical(scope))",to:'if(false)',pattern:'execution trusted control'},
  {name:'allow nonsynthetic execution basis',from:"if(basis.schema!=='synthetic-execution-control/v1'||basis.synthetic!==true)",to:'if(false)',pattern:'execution trusted control'},
  {name:'exceed bounded retry count',from:"if(count>=run.spec.maxAttempts)fail('EXECUTION_BOUND_EXHAUSTED');",to:'',pattern:'execution retries add'},
  {name:'reuse stale queued input',from:"if(actual!==m.reference.revisionId)",to:'if(false)',pattern:'execution stale queued'},
  {name:'omit refreshed upstream reference',from:"m.reference.revisionId=m.baseline==='adopted'?st.selection:st.head;",to:"if(m.reference.documentId===b.documentId)m.reference.revisionId=st.head;",pattern:'execution two mock iterations'},
  {name:'treat head conflict as technical success',from:"const status=candidate.status==='accepted'?'succeeded':'conflict';",to:"const status='succeeded';",pattern:'execution stale queued'},
  {name:'discard retained artifact output from durable query',from:'output:readContent(db,artifact.content_hash)',to:"output:{schema:'text/v1',text:'lost'}",pattern:'execution retries add'},
  {name:'wrong predecessor candidate',from:'w=insertWork(db,run,next,w.ordinal+1,previous.candidateId);',to:'w=insertWork(db,run,next,w.ordinal+1,null);',pattern:'execution two mock iterations'},
  {name:'mark run complete after only one iteration',from:"if(status==='succeeded'&&w.ordinal===run.spec.maxIterations)",to:"if(status==='succeeded')",pattern:'execution two mock iterations'},
  {name:'overwrite terminal Attempt',from:"CREATE TRIGGER terminal_execution_attempt BEFORE UPDATE ON execution_attempts WHEN OLD.status!='running' BEGIN SELECT RAISE(ABORT,'terminal execution attempt'); END;",to:'',pattern:'execution registration'},
  {name:'commit failure after candidate insertion',file:'src/core.mjs',from:"if(!committed) db.exec('ROLLBACK');",to:"if(!committed) db.exec('COMMIT');",pattern:'execution registration'},
  {name:'omit execution backup relation validation',file:'src/backup.mjs',from:'validateExecutionFacts(rows,projectId);',to:'',pattern:'execution backup rejects'},
  {name:'lose unfinished artifacts from backup',file:'src/backup.mjs',from:'const output=structuredClone(rows), sessions=new Map();',to:'const output=structuredClone(rows), sessions=new Map(); if(output.execution_artifacts) output.execution_artifacts=[];',pattern:'execution populated v8'},
];
const mutationResults=[];
for(const m of mutations) {
  const directory=mkdtempSync(join(tmpdir(),'p2c-mutation-'));
  try {
    for(const p of [...files('src'),...files('tests')]) {mkdirSync(dirname(join(directory,p)),{recursive:true});copyFileSync(join(root,p),join(directory,p));}
    const file=m.file??'src/execution.mjs',path=join(directory,file),original=readFileSync(path,'utf8');
    if(!original.includes(m.from))throw Error('Missing mutation: '+m.name);
    let changed=original.replace(m.from,m.to);
    if(m.also){if(!changed.includes(m.also.from))throw Error('Missing secondary mutation: '+m.name);changed=changed.replace(m.also.from,m.also.to);}
    writeFileSync(path,changed);
    const r=run(['--test','--test-name-pattern='+m.pattern,'tests/execution.test.mjs'],directory);
    mutationResults.push({...m,file,...r,detected:r.exitCode===1&&r.stdout.includes('ERR_ASSERTION')});
  }finally{rmSync(directory,{recursive:true,force:true});}
}
const tests=Number(suite.stdout.match(/^# tests (\d+)$/m)?.[1]??0),assertions=[...suite.stdout.matchAll(/P0A_ASSERTIONS=(\d+)/g)].reduce((n,m)=>n+Number(m[1]),0);
const db=new DatabaseSync(':memory:'),sqlite=db.prepare('SELECT sqlite_version() version').get().version;db.close();
const unchanged=targets.every(p=>digest(p)===hashes[p]);
let observed={},previous={};try{observed=JSON.parse(demo.stdout);previous=JSON.parse(p2b.stdout);}catch{}
const localPassed=focused.exitCode===0&&mutationResults.every(m=>m.detected),concurrent=competition.every(r=>r.exitCode===0);
const passed=process.version==='v22.23.2'&&localPassed&&suite.exitCode===0&&tests>=164&&smoke.exitCode===0&&syntax.every(r=>r.exitCode===0)&&demo.exitCode===0&&observed.passed===true&&p2b.exitCode===0&&previous.results?.passed===true&&concurrent&&unchanged;
console.log(JSON.stringify({schema:1,scope:'Independent P2c durable bounded mock execution; synthetic control only',environment:{node:process.version,sqlite,platform:platform(),arch:arch(),release:release(),dependencies:'No npm dependencies; Chrome, Python 3, macOS sandbox-exec'},sourceSha256:hashes,targetUnchangedDuringRun:unchanged,
  results:{passed,tests,assertions,mutantsDetected:mutationResults.filter(m=>m.detected).length,competitionRounds:competition.length},focused,suite,smoke,syntax,demo,p2b,competition,mutationResults,
  gates:{'P2c-01':{passed:localPassed&&observed.passed===true,observations:'Exact snapshot/basis, persistent run/work/attempt/events, staged bytes and validated P2b registration; missing/corrupt/forged success rejected, failure preserved without candidate.'},
    'P2c-02':{passed:localPassed&&concurrent,observations:'Twenty two-worker races and eight result submissions each; stable owner per Attempt, expired leases fenced, retries get new IDs, six transaction failure positions, P2b full reception regression.'},
    'P2c-03':{passed:localPassed&&observed.passed===true,observations:'Two fresh processes continue one responsibility; next work references accepted predecessor and newly created context including changed upstream. Completed run does not dispatch again; no review/adoption between iterations.'},
    'P2c-04':{passed:localPassed&&observed.passed===true,observations:'Real UI close and authority host reopen, SIGKILL executor after persisted artifact, v8 upgrade, complete v9 offline restore denying source root and all network; all retained facts/bytes/queries equal, no replay on read.'}},
  regressionSelection:{reason:'New lease/attempt transitions and nested child commands touch reliable transaction and backup paths: full behavior regression, complete P2b acceptance, twenty bounded execution races, post-write rollback faults and isolated v9 restore. No SQLite locking/sidecar strategy change or old race signal.',smokePattern,notRun:['Historical P0 100-round stress','Full P1f nested combination','Real provider or Codex adapter']},
  limits:['Full-document, single-target bounded mock writing only; 1–10 iterations and 1–5 attempts are local engineering bounds.','Synthetic host capability is not real delegation, quota or production authorization. No real model, media, network materials or adoption authority.','No hostile same-OS-account sandbox; no arbitrary power-loss or media-scale recovery claim.','Lease expiration fences local results; full pause/cancel/unknown reconciliation and UI remain P2f/P2g.','Completed history is preserved; merely reading or restoring never authorizes further work.']},null,2));
process.exitCode=passed?0:1;
