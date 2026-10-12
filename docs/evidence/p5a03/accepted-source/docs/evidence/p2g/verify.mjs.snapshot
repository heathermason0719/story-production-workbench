import {spawnSync} from 'node:child_process';
import {readFileSync,readdirSync,mkdtempSync,mkdirSync,copyFileSync,writeFileSync,rmSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {tmpdir,platform,arch,release} from 'node:os';
import {createHash} from 'node:crypto';
const root=new URL('../../../',import.meta.url).pathname;
const files=dir=>readdirSync(join(root,dir),{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(join(dir,e.name)):[join(dir,e.name)]);
const targets=['package.json','.node-version','AGENTS.md','README.md','docs/PROJECT.md','docs/domain.md','docs/architecture.md','docs/delivery.md',...files('src'),...files('web'),...files('tests'),...files('docs/evidence/p2g').filter(p=>p.endsWith('.mjs'))].sort();
const digest=p=>createHash('sha256').update(readFileSync(join(root,p))).digest('hex');
const hashes=Object.fromEntries(targets.map(p=>[p,digest(p)]));
function run(args,cwd=root,timeout=300000){console.error('P2g: '+args.join(' '));const r=spawnSync(process.execPath,args,{cwd,encoding:'utf8',env:{PATH:process.env.PATH},timeout,maxBuffer:128*1024*1024});return{command:['node',...args],exitCode:r.status,stdout:r.stdout??'',stderr:r.stderr??'',error:r.error?.message??null};}
const focused=run(['--test','tests/workspace-agent.test.mjs','tests/workspace.test.mjs','tests/collaboration.test.mjs','tests/control.test.mjs','tests/control-boundaries.test.mjs','tests/control-races.test.mjs','tests/control-faults.test.mjs','tests/controlled-runner.test.mjs','tests/execution-control.test.mjs']);
const suite=run(['--test','--test-reporter=tap',...files('tests').filter(p=>p.endsWith('.test.mjs'))]);
const smokePattern='duplicate display numbers across projects|command replay is canonical|immutable content and decision history survive|event failure rolls back approval|candidate, preview, approval and adoption remain independent';
const smoke=run(['--test','--test-reporter=tap','--test-name-pattern='+smokePattern,'tests/core.test.mjs','tests/revisions.test.mjs','tests/review-storage.test.mjs']);
const syntax=[...files('src'),...files('web'),...files('tests'),...files('docs/evidence/p2g')].filter(p=>/\.(mjs|js)$/.test(p)).map(p=>run(['--check',p]));
const browser=run(['docs/evidence/p2g/demo.mjs'],root,300000);
const relatedCandidate=run(['docs/evidence/p2b/demo.mjs']);
const relatedRecovery=run(['docs/evidence/p2f/demo.mjs']);
const definitions=[
 {name:'remove agent member permission',from:"allow('controlAgent');",to:'',pattern:'rejects absent agent permission'},
 {name:'accept external executor through workspace',from:"if(p.type==='authorizeProduction'&&canonical(body.executor)!==canonical(workspaceExecutor))fail('WORKSPACE_MOCK_ONLY');",to:'',pattern:'rejects real executor'},
 {name:'accept cross-branch control',from:"if(body.scope&&body.scope.branchId!==e.branchId)fail('CONTROL_SCOPE_MISMATCH');",to:'if(false)fail(\'CONTROL_SCOPE_MISMATCH\');',pattern:'rejects real executor'},
 {name:'reuse run key for changed request',from:"if(saved.request.tools.text!==canonical(p))fail('IDEMPOTENCY_CONFLICT');",to:'',pattern:'lost-response replay'},
 {name:'recover another hosts observed attempt',from:'run.spec.binding.toolId!==toolId||!mockPolicy(policy)',to:'!mockPolicy(policy)',pattern:'foreign live'},
 {name:'drop default direction on immediate override',from:"const direction=current.reason.kind==='override'?",to:"const direction=false?",pattern:'narrow input preserves'},
 {name:'stop automatic continuous successor',from:"if(work.status==='succeeded'){",to:"if(false){",pattern:'continues two durable iterations'},
];
const mutations=[];
for(const m of definitions){const directory=mkdtempSync(join(tmpdir(),'p2g-mutation-'));try{
 for(const p of [...files('src'),...files('web'),...files('tests')]){mkdirSync(dirname(join(directory,p)),{recursive:true});copyFileSync(join(root,p),join(directory,p));}
 const path=join(directory,'src/workspace-agent.mjs'),original=readFileSync(path,'utf8');if(!original.includes(m.from))throw Error('Missing mutation '+m.name);writeFileSync(path,original.replace(m.from,m.to));
 const result=run(['--test','--test-name-pattern='+m.pattern,'tests/workspace-agent.test.mjs'],directory);mutations.push({...m,...result,detected:result.exitCode===1&&result.stdout.includes('ERR_ASSERTION')});
}finally{rmSync(directory,{recursive:true,force:true});}}
const parse=r=>{try{return JSON.parse(r.stdout);}catch{return{};}};
const b=parse(browser),local=focused.exitCode===0&&mutations.every(m=>m.detected);
const gates=Object.fromEntries(['P2g-01','P2g-02','P2g-03','P2g-04'].map(id=>[id,{passed:local&&browser.exitCode===0&&b.passed===true&&b.gates?.[id]?.passed===true,evidence:b.gates?.[id]??null}]));
const targetUnchangedDuringRun=targets.every(p=>digest(p)===hashes[p]);
const passed=Object.values(gates).every(g=>g.passed)&&suite.exitCode===0&&smoke.exitCode===0&&syntax.every(r=>r.exitCode===0)&&relatedCandidate.exitCode===0&&parse(relatedCandidate).passed===true&&relatedRecovery.exitCode===0&&parse(relatedRecovery).passed===true&&targetUnchangedDuringRun;
console.log(JSON.stringify({scope:'P2g minimal creator operation loop; mock only; stop before P2h',environment:{node:process.version,platform:platform(),arch:arch(),release:release()},sourceSha256:hashes,targetUnchangedDuringRun,results:{passed,tests:Number(suite.stdout.match(/^# tests (\d+)$/m)?.[1]),mutantsDetected:mutations.filter(m=>m.detected).length},gates,focused,suite,smoke,syntax,browser,relatedCandidate,relatedRecovery,mutations,
 regressionSelection:{smokePattern,reason:'Workspace authority and scheduling adapter change. Full current behaviors and targeted control races/faults, real P2g browser/restore plus old candidate browser and P2f offline recovery; no SQLite/sidecar/schema change.',notRun:['Historical P0 100-round stress','Full P1f nested combination','New real model calls']},limits:['Synthetic browser engineering acceptance only; no real creator usability study or creative quality experiment.','Writing panel and mock defaults are verification carriers, not final UI, team governance or autonomy policy.','No real AI/media calls or 30–60 episode production claim.']},null,2));process.exitCode=passed?0:1;
