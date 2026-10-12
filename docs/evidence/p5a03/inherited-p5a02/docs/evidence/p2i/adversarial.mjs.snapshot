import {spawnSync} from 'node:child_process';
import {readFileSync,readdirSync,mkdtempSync,mkdirSync,copyFileSync,writeFileSync,rmSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
const root=new URL('../../../',import.meta.url).pathname;
const files=dir=>readdirSync(join(root,dir),{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(join(dir,e.name)):[join(dir,e.name)]);
const definitions=[
 {name:'ignore immediate override',file:'src/control.mjs',from:"const relevant=all.filter(r=>r.kind==='setUserOverride'&&applies(r.payload.scope,q));",to:'const relevant=[];',test:'tests/control.test.mjs',pattern:'local takeover'},
 {name:'accept stale control after expiry',file:'src/control.mjs',from:'canonical(delegationFor(current))!==canonical(d)',to:'false',test:'tests/control-boundaries.test.mjs',pattern:'override expiration'},
 {name:'reset quota across derived runs and retries',file:'src/control.mjs',from:"if(rows.length>=a.limits.maxCalls)fail('CALL_CAP_EXHAUSTED');",to:'',test:'tests/control-boundaries.test.mjs',pattern:'caps are shared'},
 {name:'accept takeover late output as current',file:'src/execution-control.mjs',from:'reason=e.code;',to:"reason='current';",test:'tests/execution-control.test.mjs',pattern:'retains cancel intent'},
 {name:'blind resubmission of unknown',file:'src/execution-control.mjs',from:"if(d.status!=='reserved')fail('EXECUTION_RECONCILIATION_REQUIRED');",to:'',test:'tests/execution-control.test.mjs',pattern:'unknown occupies shared'},
 {name:'auto adopt candidate',file:'src/candidates.mjs',from:'const payload=canonical(p);',to:"if(created)db.prepare('UPDATE branch_objects SET selection=? WHERE branch_id=? AND object_id=?').run(created.revisionId,b.branchId,b.documentId); const payload=canonical(p);",test:'tests/candidates.test.mjs',pattern:'candidate exact context'},
 {name:'impersonate human author',file:'src/candidates.mjs',from:"created=executeRevision(db,rc,{kind:'tool',toolId:b.toolId});",to:"created=executeRevision(db,rc,{kind:'human',toolId:b.toolId});",test:'tests/candidates.test.mjs',pattern:'candidate exact context'},
 {name:'restore old human and execution credentials',file:'src/backup.mjs',from:'return output;',to:'return rows;',also:{from:'if(requireDisabled) {',to:'if(false) {'},test:'tests/backup.test.mjs',pattern:'all facts, branch histories'},
];
const run=(args,cwd)=>{const r=spawnSync(process.execPath,args,{cwd,encoding:'utf8',env:{PATH:process.env.PATH},timeout:120000,maxBuffer:16*1024*1024});return{command:['node',...args],exitCode:r.status,stdout:r.stdout??'',stderr:r.stderr??'',error:r.error?.message??null};};
const results=[];
for(const m of definitions){
 console.error('P2i adversarial: '+m.name);
 const baseline=run(['--test','--test-name-pattern='+m.pattern,m.test],root);
 const directory=mkdtempSync(join(tmpdir(),'p2i-mutation-'));
 try{
  for(const p of [...files('src'),...files('tests')]){mkdirSync(dirname(join(directory,p)),{recursive:true});copyFileSync(join(root,p),join(directory,p));}
  const path=join(directory,m.file),original=readFileSync(path,'utf8');
  if(original.split(m.from).length!==2)throw Error('Mutation anchor must be unique: '+m.name);
  let changed=original.replace(m.from,m.to);
  if(m.also){if(!changed.includes(m.also.from))throw Error('Missing secondary anchor');changed=changed.replace(m.also.from,m.also.to);}
  writeFileSync(path,changed);
  const result=run(['--test','--test-name-pattern='+m.pattern,m.test],directory);
  results.push({...m,sourceSha256:createHash('sha256').update(original).digest('hex'),baseline,...result,detected:baseline.exitCode===0&&result.exitCode===1&&result.stdout.includes('ERR_ASSERTION')});
 }finally{rmSync(directory,{recursive:true,force:true});}
}
const passed=results.length===8&&results.every(r=>r.detected);
console.log(JSON.stringify({passed,mutantsDetected:results.filter(r=>r.detected).length,results},null,2));process.exitCode=passed?0:1;
