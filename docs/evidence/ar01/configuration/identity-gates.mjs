import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,cpSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';
const fixtureRoot=process.argv.find(a=>a.startsWith('--source-root='))?.slice(14);
if(fixtureRoot){
 const {writingFixture}=await import(pathToFileURL(join(fixtureRoot,'tests/writing-fixture.mjs'))),{validateExecutor}=await import(pathToFileURL(join(fixtureRoot,'src/executor-identity.mjs')));
 const configuration={accountId:'synthetic-alt',accountHash:'a'.repeat(64),reasoningEffort:'medium',executableHash:'b'.repeat(64),codeModeHostHash:'c'.repeat(64)},executor={id:'codex-cli',version:'synthetic-cli',model:'synthetic-model',configuration};
 assert.throws(()=>validateExecutor({...executor,configuration:{...configuration,authFile:'/forbidden'}}));
 const cleanup=[],s=writingFixture({after:f=>cleanup.push(f)},executor);
 try{
  const h=s.core.controlledExecutionHost(s.policy),run=h.execute(s.command('createExecutionRun',{responsibility:'writing',binding:s.binding,maxIterations:1,maxAttempts:1})),workerId='synthetic-source-gate',a=h.execute(s.command('claimExecutionWork',{workId:run.workId,workerId,leaseMs:60000}));
  h.submit(s.command('admitControlledSubmission',{attemptId:a.attemptId,workerId}),a.leaseKey,()=>({processId:process.pid}));
  const {contextSources}=await import(pathToFileURL(join(fixtureRoot,'src/candidates.mjs'))),sources=contextSources(s.query('contextSnapshot',{snapshotId:s.binding.snapshotId}));
  const provenance={executorId:executor.id,adapterVersion:'synthetic-gate',cliVersion:executor.version,model:executor.model,sessionId:'synthetic-only',configuration};
  for(const replacement of [{configuration:{...configuration,accountHash:'d'.repeat(64)}},{configuration:{...configuration,reasoningEffort:'high'}},{configuration:{...configuration,executableHash:'e'.repeat(64)}},{cliVersion:'other-version'},{configuration:undefined}]){
   const p={attemptId:a.attemptId,workerId,output:{schema:'text/v1',text:'合成身份屏障测试'},sources,usage:null,provenance:{...provenance,...replacement}};
   assert.throws(()=>h.execute(s.command('observeControlledResult',p),a.leaseKey),/EXECUTOR_PROVENANCE_MISMATCH/);
  }
  assert.equal(s.query('revisions',{objectId:s.documentId}).length,0);
 }finally{cleanup.reverse().forEach(f=>f());}
 console.log(JSON.stringify({ok:true,checks:6,realModelCalls:0}));
}else{
 const out=resolve(process.argv[2]??'');if(!process.argv[2])throw Error('fresh output directory required');mkdirSync(out);const report={schema:'writing-identity-gates/v1',realModelCalls:0,mutations:[]};
 const run=(name,root)=>{const r=spawnSync(process.execPath,[new URL(import.meta.url).pathname,'--source-root='+root],{encoding:'utf8',timeout:30000});writeFileSync(join(out,name+'.stdout.txt'),r.stdout??'',{flag:'wx'});writeFileSync(join(out,name+'.stderr.txt'),r.stderr??'',{flag:'wx'});return r;};
 try{
  assert.equal(run('baseline',resolve('.')).status,0);
  for(const [name,file,needle,replacement]of [
   ['receiver-configuration','src/execution-control.mjs','matchWritingProvenance(p.provenance,request.policy.executor);',''],
   ['configuration-shape','src/executor-identity.mjs','validateWritingIdentity(executor.configuration);','']]){
   const temporary=mkdtempSync(resolve('tmp/ar01/config-mutant-'));
   try{cpSync('src',join(temporary,'src'),{recursive:true});cpSync('tests',join(temporary,'tests'),{recursive:true});const path=join(temporary,file),source=readFileSync(path,'utf8');assert.ok(source.includes(needle));writeFileSync(path,source.replace(needle,replacement));const result=run(name,temporary);assert.notEqual(result.status,0);report.mutations.push({name,detected:true,exitCode:result.status});}finally{rmSync(temporary,{recursive:true,force:true});}
  }
  report.ok=true;
 }catch(e){report.ok=false;report.error={message:e.message,stack:e.stack};process.exitCode=1;}
 writeFileSync(join(out,'results.json'),JSON.stringify(report,null,2),{flag:'wx'});console.log(JSON.stringify(report));
}
