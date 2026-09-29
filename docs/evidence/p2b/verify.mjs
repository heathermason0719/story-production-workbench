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
function run(args,cwd=root,timeout=120000) {
  console.error('P2b: '+args.join(' '));
  const r=spawnSync(process.execPath,args,{cwd,encoding:'utf8',env:{PATH:process.env.PATH},timeout,maxBuffer:128*1024*1024});
  return {command:['node',...args],exitCode:r.status,stdout:r.stdout??'',stderr:r.stderr??'',error:r.error?.message??null};
}
const focused=run(['--test','--test-reporter=tap','tests/candidates.test.mjs']);
const suite=run(['--test','--test-reporter=tap',...files('tests').filter(p=>p.endsWith('.test.mjs'))]);
const smokePattern='duplicate display numbers across projects|command replay is canonical|immutable content and decision history survive|event failure rolls back approval|candidate, preview, approval and adoption remain independent';
const smoke=run(['--test','--test-reporter=tap','--test-name-pattern='+smokePattern,'tests/core.test.mjs','tests/revisions.test.mjs','tests/review-storage.test.mjs']);
const syntax=[...files('src'),...files('tests'),...files('docs/evidence/p2b')].filter(p=>p.endsWith('.mjs')).map(p=>run(['--check',p]));
const demo=run(['docs/evidence/p2b/demo.mjs']);
const mutations=[
  {name:'accept empty model output at boundary',from:"!a.output.text.trim()||",to:'',pattern:'candidate strict tool'},
  {name:'ignore caller source mismatch',from:"if(!sameSources(c.payload.sources,sources))",to:'if(false)',pattern:'candidate strict tool'},
  {name:'ignore cross-project source',from:"if(c.payload.sources.some(r=>r.projectId!==b.projectId))",to:'if(false)',pattern:'candidate strict tool'},
  {name:'allow ungranted known tool through both guards',from:"||!b.allowedTools.includes(c.tool)",to:'',also:{from:"if(!b.allowedTools.includes(tool))fail('TOOL_NOT_ALLOWED',{locator:'tool'});",to:''},pattern:'candidate control checked'},
  {name:'skip synchronous current control validation',from:'validateBasis(basis,b,snapshot);',to:'',pattern:'candidate control checked'},
  {name:'allow non-synthetic authority label',from:"if(basis.schema!=='synthetic-control/v1'||basis.synthetic!==true)",to:'if(false)',pattern:'candidate control checked'},
  {name:'ignore input hash binding',from:'||s.inputHash!==b.inputHash',to:'',pattern:'candidate source binding'},
  {name:'allow blocked context',from:"if(s.preparationStatus!=='prepared')",to:'if(false)',pattern:'candidate source binding'},
  {name:'ignore baseline provenance',from:"if(b.expectedHead!==null&&!contextSources(s).some(r=>r.documentId===b.documentId&&r.revisionId===b.expectedHead))",to:'if(false)',pattern:'candidate source binding'},
  {name:'report tool as human author',from:"created=executeRevision(db,rc,{kind:'tool',toolId:b.toolId});",to:"created=executeRevision(db,rc,{kind:'human',toolId:b.toolId});",pattern:'candidate exact context'},
  {name:'silently adopt accepted candidate',from:'const payload=canonical(p);',to:"if(created)db.prepare('UPDATE branch_objects SET selection=? WHERE branch_id=? AND object_id=?').run(created.revisionId,b.branchId,b.documentId); const payload=canonical(p);",pattern:'candidate exact context'},
  {name:'discard conflict output with internally consistent hash',from:'output:c.payload.output,outputHash:hash(canonical(c.payload.output)),',to:"output:conflict?{schema:'text/v1',text:'lost'}:c.payload.output,outputHash:hash(canonical(conflict?{schema:'text/v1',text:'lost'}:c.payload.output)),",pattern:'candidate multiprocess'},
  {name:'bypass stale head and reparent output',from:'const conflict=current.head!==b.expectedHead;',to:'b.expectedHead=current.head; const conflict=false;',pattern:'candidate multiprocess'},
  {name:'overwrite private draft on receipt',from:'const payload=canonical(p);',to:"db.prepare('UPDATE working_drafts SET text=? WHERE object_id=?').run(c.payload.output.text,b.documentId); const payload=canonical(p);",pattern:'candidate exact context'},
  {name:'permit candidate update',from:"CREATE TRIGGER immutable_candidate_update BEFORE UPDATE ON agent_candidates BEGIN SELECT RAISE(ABORT,'immutable candidate'); END;",to:'',pattern:'candidate receipt and event'},
  {name:'query another tool scope',from:'if(binding&&canonical(p.binding)!==canonical(binding))',to:'if(false)',pattern:'candidate control checked'},
  {name:'omit accepted output integrity check',from:'||r.content_hash!==p.outputHash',to:'',pattern:'candidate backup rejects'},
  {name:'skip backup candidate provenance validation',file:'src/backup.mjs',from:'validateCandidateFacts(rows,projectId);',to:'',pattern:'candidate backup rejects'},
  {name:'lose candidate records on backup',file:'src/backup.mjs',from:'const output=structuredClone(rows), sessions=new Map();',to:'const output=structuredClone(rows), sessions=new Map(); if(output.agent_candidates) output.agent_candidates=[];',pattern:'candidate populated v7'},
  {name:'commit failed event transaction',file:'src/core.mjs',from:"if(!committed) db.exec('ROLLBACK');",to:"if(!committed) db.exec('COMMIT');",pattern:'candidate receipt and event'},
  {name:'skip replay fingerprint',file:'src/core.mjs',from:"if (receipt.fingerprint !== fingerprint) fail('IDEMPOTENCY_CONFLICT');",to:'',pattern:'candidate multiprocess'},
  {name:'skip control recheck on replay',file:'src/core.mjs',from:"const authorization=agent?authorizeAgent(db,agent,'submitCandidate'):null;",to:"const authorization=agent&&!db.prepare('SELECT 1 FROM receipts WHERE command_id=?').get(commandId)?authorizeAgent(db,agent,'submitCandidate'):null;",pattern:'candidate control checked'},
];
const mutationResults=[];
for(const m of mutations) {
  const directory=mkdtempSync(join(tmpdir(),'p2b-mutation-'));
  try {
    for(const p of [...files('src'),...files('tests')]){mkdirSync(dirname(join(directory,p)),{recursive:true});copyFileSync(join(root,p),join(directory,p));}
    const file=m.file??'src/candidates.mjs',path=join(directory,file),original=readFileSync(path,'utf8');
    if(!original.includes(m.from))throw Error('Missing mutation: '+m.name);
    let changed=original.replace(m.from,m.to);
    if(m.also){if(!changed.includes(m.also.from))throw Error('Missing secondary mutation: '+m.name);changed=changed.replace(m.also.from,m.also.to);}
    writeFileSync(path,changed);
    const r=run(['--test',`--test-name-pattern=${m.pattern}`,'tests/candidates.test.mjs'],directory);
    mutationResults.push({...m,file,...r,detected:r.exitCode===1&&r.stdout.includes('ERR_ASSERTION')});
  }finally{rmSync(directory,{recursive:true,force:true});}
}
const tests=Number(suite.stdout.match(/^# tests (\d+)$/m)?.[1]??0),assertions=[...suite.stdout.matchAll(/P0A_ASSERTIONS=(\d+)/g)].reduce((n,m)=>n+Number(m[1]),0);
const db=new DatabaseSync(':memory:'),sqlite=db.prepare('SELECT sqlite_version() version').get().version;db.close();
const unchanged=targets.every(p=>digest(p)===hashes[p]);
let parsed={};try{parsed=JSON.parse(demo.stdout);}catch{}
const passed=process.version==='v22.23.2'&&focused.exitCode===0&&suite.exitCode===0&&tests>=148&&smoke.exitCode===0&&syntax.every(r=>r.exitCode===0)&&demo.exitCode===0&&parsed.passed===true&&mutationResults.every(m=>m.detected)&&unchanged;
console.log(JSON.stringify({schema:1,scope:'Independent P2b restricted tools and candidate receipt; synthetic host control only',environment:{node:process.version,sqlite,platform:platform(),arch:arch(),release:release(),dependencies:'No npm dependencies; existing Chrome, Python 3, macOS sandbox-exec'},sourceSha256:hashes,targetUnchangedDuringRun:unchanged,
  results:{passed,tests,assertions,mutantsDetected:mutationResults.filter(m=>m.detected).length},focused,suite,smoke,syntax,demo,mutationResults,
  regressionSelection:{reason:'Core adds an authorization branch, a v8 table and backup validation. Exercise real multiprocess replay/CAS, post-write faults, all existing behavior regressions including v1-v6 upgrades, populated v7, and OS-isolated full v8 recovery. No changes to SQLite sidecar/lock strategy; no new race signal warrants the historical 100-round P0 campaign.',related:['P0 core/revisions/review/storage/sidecar/backup','P1 creation/organization/drafts/collaboration/workspace','P2a all context tests'],smokePattern,notRun:['Historical evidence:p0 100-round campaign','Full P1f nested combination','P2c or real model/adapter tests']},
  gates:{'P2b-01':{passed:focused.exitCode===0&&parsed.passed===true,observations:'Bound exact P2a input; immutable tool revision, exact parent and provenance query; real P1 Chrome comparison and separate trusted approval/adoption; private draft unchanged.'},
    'P2b-02':{passed:focused.exitCode===0&&mutationResults.every(m=>m.detected),observations:'Located malformed JSON/schema/empty/source/cross-project/control/scope rejection; no paths, SQL, human identity, human grants or other commands; imported/source/model prose stays data.'},
    'P2b-03':{passed:focused.exitCode===0&&mutationResults.every(m=>m.detected),observations:'Eight independent processes replay one request; two processes compete on old head, one accepted and one recoverable conflict. Receipt/event failures roll back facts; replay and conflict leave draft/selection unchanged.'},
    'P2b-04':{passed:focused.exitCode===0&&parsed.passed===true,observations:'Every call and replay checks trusted synchronous synthetic control scope and exact historical basis digest. Durable evidence is restorable but never an execution/adoption permit.'}},
  limits:['No real delegation/quotas, execution kernel, Codex adapter, model, media or external user materials.','Tool isolation assumes a trusted host passes only call capability; it does not sandbox a hostile same-OS-user process with direct DB/code access.','Synthetic UI confirmation is engineering evidence, not real creator quality/usability; data/control separation is not proof of real model injection resistance.','v8 additive upgrade and bounded fault/concurrency checks do not establish an arbitrary power-loss matrix or long-term media-scale recovery.']},null,2));
process.exitCode=passed?0:1;
