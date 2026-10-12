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
  console.error('P2a: '+args.join(' '));
  const r=spawnSync(process.execPath,args,{cwd,encoding:'utf8',env:{PATH:process.env.PATH},timeout,maxBuffer:128*1024*1024});
  return {command:['node',...args],exitCode:r.status,stdout:r.stdout??'',stderr:r.stderr??'',error:r.error?.message??null};
}
const suite=run(['--test','--test-reporter=tap',...files('tests').filter(p=>p.endsWith('.test.mjs'))]);
const syntax=[...files('src'),...files('tests'),...files('docs/evidence/p2a')].filter(p=>p.endsWith('.mjs')).map(p=>run(['--check',p]));
const demo=run(['docs/evidence/p2a/demo.mjs']);
const mutations=[
  {name:'use latest head for adopted source',from:'const s = source(db, c.projectId, m.reference);',to:"const s = source(db, c.projectId, m.baseline==='adopted'?{...m.reference,revisionId:db.prepare('SELECT head FROM branch_objects WHERE branch_id=? AND object_id=?').get(p.branchId,m.reference.documentId)?.head??m.reference.revisionId}:m.reference);",pattern:'context freezes'},
  {name:'accept stale adopted reference',from:"if (m.baseline === 'adopted' && state?.selection !== s.revisionId)",to:'if (false)',pattern:'context diagnostics'},
  {name:'ignore cross-project reference',from:"if (reference.projectId !== projectId) fail('CROSS_PROJECT_REFERENCE');",to:'',pattern:'context diagnostics'},
  {name:'mix member draft into input',from:'value = body(db, s);',to:"value = db.prepare('SELECT text FROM working_drafts WHERE object_id=? LIMIT 1').get(s.documentId)?.text ?? body(db, s);",pattern:'context freezes'},
  {name:'accept summary unrelated to exact original',from:"if (!item.summarySource.inputs.some(x => x.objectId === s.documentId && x.revisionId === s.revisionId && x.contentHash === s.contentHash)) fail('SUMMARY_SOURCE_MISMATCH');",to:'',pattern:'context bounded'},
  {name:'silently omit truncation warning',from:"diagnostic('MATERIAL_TRUNCATED', locator, {reason: r.reason, unit: 'unicode-code-point', start: r.start, length: r.length, sourceCodePoints: points.length}, 'warning');",to:'',pattern:'context bounded'},
  {name:'ignore material byte budget',from:'if (materialBytes + size > p.maxInputBytes)',to:'if (false)',pattern:'context bounded'},
  {name:'load unrelated episode content',from:'if (p.episodeIds !== null && s.episodeId !== null && !p.episodeIds.includes(s.episodeId))',to:'if (false)',pattern:'context zero Episode'},
  {name:'accept unknown content schema',from:"if (content.schema !== 'text/v1') fail('UNKNOWN_CONTENT_SCHEMA', {schema: content.schema});",to:'',pattern:'context unknown content'},
  {name:'permit snapshot update',from:"CREATE TRIGGER immutable_context_update BEFORE UPDATE ON context_snapshots BEGIN SELECT RAISE(ABORT,'immutable context'); END;",to:'',pattern:'context immutable records'},
  {name:'rebuild different input in fresh process',from:'input: renderContext(s), inputHash:',to:"input: 'lost session input', inputHash:",pattern:'context immutable records'},
  {name:'discard snapshots during backup',file:'src/backup.mjs',from:'const output=structuredClone(rows), sessions=new Map();',to:'const output=structuredClone(rows), sessions=new Map(); if(output.context_snapshots) output.context_snapshots=[];',pattern:'context backup retains'},
  {name:'skip snapshot hash validation',from:"if (hash(row.payload) !== row.payload_hash) fail('CORRUPT_CONTEXT_SNAPSHOT');",to:'',pattern:'context backup retains'},
  {name:'skip exact backup text comparison',file:'src/backup.mjs',from:"validateContextContents(rows, digest => JSON.parse(readFileSync(join(directory,digest),'utf8')));",to:'',pattern:'context backup retains'},
  {name:'mistake snapshot for execution permission',from:"executionPermission: 'none', episodeIds:",to:"executionPermission: 'synthetic-grant', episodeIds:",pattern:'context freezes'}
];
const mutationResults=[];
for(const m of mutations) {
  const directory=mkdtempSync(join(tmpdir(),'p2a-mutation-'));
  try {
    for(const p of [...files('src'),...files('tests')]){mkdirSync(dirname(join(directory,p)),{recursive:true});copyFileSync(join(root,p),join(directory,p));}
    const file=m.file??'src/context.mjs',path=join(directory,file),original=readFileSync(path,'utf8');
    if(!original.includes(m.from))throw Error('Missing mutation: '+m.name);
    writeFileSync(path,original.replace(m.from,m.to));
    const r=run(['--test',`--test-name-pattern=${m.pattern}`,'tests/context.test.mjs'],directory);
    mutationResults.push({...m,file,...r,detected:r.exitCode===1&&r.stdout.includes('ERR_ASSERTION')});
  }finally{rmSync(directory,{recursive:true,force:true});}
}
const tests=Number(suite.stdout.match(/^# tests (\d+)$/m)?.[1]??0),assertions=[...suite.stdout.matchAll(/P0A_ASSERTIONS=(\d+)/g)].reduce((n,m)=>n+Number(m[1]),0);
const db=new DatabaseSync(':memory:'),sqlite=db.prepare('SELECT sqlite_version() version').get().version;db.close();
const unchanged=targets.every(p=>digest(p)===hashes[p]);
const parsed=JSON.parse(demo.stdout||'{}');
const passed=process.version==='v22.23.2'&&suite.exitCode===0&&tests>=138&&syntax.every(r=>r.exitCode===0)&&demo.exitCode===0&&parsed.passed===true&&mutationResults.every(m=>m.detected)&&unchanged;
console.log(JSON.stringify({schema:1,scope:'Independent P2a local exact context snapshots; synthetic delegation only',environment:{node:process.version,sqlite,platform:platform(),arch:arch(),release:release(),dependencies:'No npm dependencies; Python 3 and macOS sandbox-exec'},sourceSha256:hashes,targetUnchangedDuringRun:unchanged,
  results:{passed,tests,assertions,mutantsDetected:mutationResults.filter(m=>m.detected).length},suite,syntax,demo,mutationResults,
  gates:{'P2a-01':{passed:suite.exitCode===0,observations:'Exact adopted/exploration references, import locators/artifacts, immutable content and prompt/tool/schema versions, historical synthetic contract/override bodies, no execution permission; P1 fact comparison.'},
    'P2a-02':{passed:suite.exitCode===0,observations:'Located cross-project/missing/schema/budget errors; explicit source-linked summary, omission/excerpt, no head or private draft substitution; targeted mutants.'},
    'P2a-03':{passed:parsed.passed===true,observations:'Zero Episode and synthetic 60 Episode; only Episodes 12/13 selected; missing unrelated body does not affect local scope.'},
    'P2a-04':{passed:parsed.passed===true&&suite.exitCode===0,observations:'Fresh CLI process rebuild, concurrent same-key replay/rollback, populated v6 upgrade and v1-v5 regressions, all tables/bytes/queries under OS deny original root and network.'}},
  limits:['No model calls, prompt-injection resistance or creative quality claim; structured reference/control separation only.',
    'prepared means local preparation passed; blocked input is an audit record, never a dispatchable input. No snapshot grants current execution permission.',
    'Synthetic fixture basis is not P2d trusted delegation management; no vector database, global recipe, executor, candidate tools or UI.',
    'P1f including full original P0/P1 combination is recorded separately on the same product/test/evidence script hashes.']},null,2));
process.exitCode=passed?0:1;
