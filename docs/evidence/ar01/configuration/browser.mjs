import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync,readdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {hash,newId} from '../../../../src/contracts.mjs';
import {Core} from '../../../../src/core.mjs';
import {startWriterHost} from '../../../../src/writer-host.mjs';
import {nativeRequest,launchWriter} from '../../../../src/writer-launcher.mjs';
import {createWritingConfiguration} from '../../../../src/writing-configuration.mjs';
import {controlledCreator} from '../../../../src/controlled-creator.mjs';
import {facts,contentBytes} from '../../../../tests/p0d-support.mjs';
import {browser} from '../../../../tests/browser-driver.mjs';
const out=resolve(process.argv[2]??'');if(!process.argv[2])throw Error('fresh output directory required');mkdirSync(out);
const native=process.argv.includes('--native'),directory=native?resolve('workspace-data'):mkdtempSync(resolve('tmp/ar01/config-ui-'));
const report={schema:'writing-configuration-browser/v1',nativeEntry:native,newModelCalls:0,gates:{}};
const stable=root=>Object.fromEntries(readdirSync(root).filter(f=>/^[a-f0-9-]{36}$/.test(f)).map(projectId=>{const rows=facts(join(root,projectId));delete rows.review_sessions;delete rows.approval_grants;return [projectId,hash(JSON.stringify({rows,bytes:contentBytes(join(root,projectId))}))];}));
const before=native?stable(join(directory,'library')):null;
const files=['src','web','tests'].flatMap(d=>readdirSync(d).filter(f=>/\.(mjs|js|html|css)$/.test(f)).map(f=>d+'/'+f));
report.sourceSha256=Object.fromEntries(files.map(f=>[f,hash(readFileSync(f))]));
let host,chrome,page,failNextStart=true;
async function syntheticStart({core,projectId,policy,binding,commandId}){
 if(failNextStart){failNextStart=false;throw Object.assign(Error('WRITING_CLI_CHANGED'),{code:'WRITING_CLI_CHANGED'});}
 const h=core.controlledExecutionHost(policy),cmd=(type,payload,key=newId())=>({projectId,commandId:key,type,expectedVersion:null,payload});
 const run=h.execute(cmd('createExecutionRun',{responsibility:'writing',binding,maxIterations:1,maxAttempts:1},commandId)),workerId='synthetic-configuration-browser';
 const a=h.execute(cmd('claimExecutionWork',{workId:run.workId,workerId,leaseMs:60000}));h.submit(cmd('admitControlledSubmission',{attemptId:a.attemptId,workerId}),a.leaseKey,()=>({processId:process.pid}));
 const port=controlledCreator({core,projectId,policy,runId:run.runId,...a,workerId,provenance:{executorId:'codex-cli',adapterVersion:'synthetic-configuration-only',cliVersion:policy.executor.version,model:policy.executor.model,sessionId:'synthetic',configuration:policy.executor.configuration}});
 const completion=(async()=>{await new Promise(r=>setTimeout(r,2400));const c=await port.call({tool:'readContext',arguments:{}});return port.call({tool:'submitCandidate',arguments:{requestId:c.requestId,output:{schema:'text/v1',text:'合成配置链路候选；不证明真实模型执行。🙂'},sources:c.sources}});})();return {completion,cancel:()=>{}};
}
try{
 let url;
 if(native){const r=spawnSync(resolve('开始写作.command'),[],{encoding:'utf8',timeout:20000});assert.equal(r.status,0,r.stderr);url=(await nativeRequest(join(directory,'private/control.sock'),'open')).url;report.gates.graphicalWrapper=true;}
 else{const registry=createWritingConfiguration({stagingRoot:join(directory,'private/clients')});host=await startWriterHost({directory,writingRuntime:{...registry,mode:'synthetic'},writingStart:syntheticStart});url=(await nativeRequest(host.path,'open')).url;}
 chrome=await browser();page=await chrome.page(url);await page.wait("document.body.dataset.ready==='true'");
 const select=async(id,value)=>page.evaluate(`(()=>{const e=document.getElementById(${JSON.stringify(id)});e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 const snap=async name=>writeFileSync(join(out,name+'.png'),await page.screenshot(),{flag:'wx'});
 report.works=[];
 for(const format of native?['short']:['short','serial']){
  await page.click('#new-project');await page.fill('#project-form [name=name]','账号与模型选择 · 合成验收');
  await page.evaluate(`(()=>{const e=document.querySelector('#project-form [name=format]');e.value=${JSON.stringify(format)};e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  if(format==='serial')await page.fill('#project-form [name=episodeName]','第十二集合成');
  await page.fill('#project-form [name=idea]','合成验收材料：雨夜，一位修钟人收到迟到的明信片。');await page.click('#create-project');
  await page.wait("!document.querySelector('#codex-configuration').hidden && document.querySelector('#codex-account').options.length===3");
  await select('codex-account','alt');
  const options=await page.evaluate("[...document.querySelector('#codex-model').options].filter(o=>o.value).map(o=>({model:o.value,label:o.textContent}))");assert.equal(options.length,7);assert.ok(options.every(m=>!['gpt-reserve','codex-auto-review','gpt-5.5'].includes(m.model)));
  const efforts=[];
  for(const m of options){await select('codex-model',m.model);efforts.push(await page.evaluate("({model:document.querySelector('#codex-model').value,efforts:[...document.querySelector('#codex-effort').options].map(o=>o.value),selected:document.querySelector('#codex-effort').value})"));}
  assert.ok(!efforts.find(m=>m.model==='gpt-6-luna').efforts.includes('ultra'));report.altModels=efforts;
  await select('codex-model','gpt-6.1-sol');await select('codex-effort','high');
  await new Promise(r=>setTimeout(r,2200));assert.equal(await page.evaluate("document.querySelector('#codex-effort').value"),'high');report.gates.pollPreservesSelection=true;
  await snap(format+'-alt-seven-models');
  const projectId=await page.evaluate("document.querySelector('#project-select').value"),core=new Core(join(directory,'library')),target=core.query({projectId,type:'documents'}).find(d=>d.purpose==='outline');
  report.works.push({projectId,objectId:target.objectId,format});
  if(!native){
   await page.fill('#writing-instruction','合成配置链路验证，不启动真实模型。');
   if(format==='short'){
    await page.click('#start-writing');await page.wait("!document.querySelector('#discard-writing-request').hidden && !document.querySelector('#discard-writing-request').disabled");
    await select('codex-account','main');await select('codex-model','gpt-6-luna');await select('codex-effort','medium');
    await page.click('#discard-writing-request');await page.wait("document.querySelector('#notice').textContent.includes('原准备任务与授权仍保留')");
   }
   await page.click('#start-writing');await page.wait("!document.querySelector('#codex-account').disabled");
   await select('codex-account',format==='short'?'alt':'main');await select('codex-model',format==='short'?'gpt-6.1-sol':'gpt-6-luna');await select('codex-effort','high');
   await page.wait("!document.querySelector('#show-result').hidden");
   const runs=core.query({projectId,type:'executionRuns'}).map(r=>core.query({projectId,type:'executionRun',runId:r.runId})),run=runs.find(r=>r.workItems[0].attempts.length);
   if(format==='short'){assert.equal(runs.length,2);assert.equal(runs.find(r=>!r.workItems[0].attempts.length).events.find(e=>e.kind==='createExecutionRun').payload.basis.candidateBasis.policy.executor.configuration.accountId,'alt');report.gates.configurationFailureCanExplicitlyCreateNewTask=true;}
   const identity=run.workItems[0].attempts[0].runtime.delivery.provenance.configuration;assert.equal(identity.accountId,format==='short'?'main':'alt');assert.equal(identity.reasoningEffort,format==='short'?'medium':'high');report.gates[format+'SwitchDoesNotRebind']=true;
   const state=core.query({projectId,type:'branchObject',branchId:run.spec.binding.branchId,objectId:target.objectId});assert.equal(state.selection,null);
   await snap(format+'-original-task-source');
  }else{await select('codex-account','main');await select('codex-model','gpt-6-luna');await select('codex-effort','high');await snap('native-main-luna-high');}
 }
 const selected=await page.evaluate("[document.querySelector('#codex-account').value,document.querySelector('#codex-model').value,document.querySelector('#codex-effort').value]");
 await page.evaluate("document.body.dataset.ready='reloading'");await page.cdp('Page.reload',{ignoreCache:true});await page.wait("document.body.dataset.ready==='true' && document.querySelector('#codex-account').value==='main'");assert.deepEqual(await page.evaluate("[document.querySelector('#codex-account').value,document.querySelector('#codex-model').value,document.querySelector('#codex-effort').value]"),selected);report.gates.reloadPreservesChoice=true;
 await page.cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await snap('narrow-configuration');assert.ok(await page.evaluate('document.documentElement.scrollWidth<=innerWidth+1'));report.gates.narrow=true;
 if(native){const after=stable(join(directory,'library'));assert.ok(Object.entries(before).every(([id,digest])=>after[id]===digest));report.gates.preexistingFactsAndBytesUnchanged=true;}
 assert.deepEqual(chrome.errors,[]);report.ok=true;
}catch(e){report.ok=false;report.error={message:e.message,stack:e.stack};report.browserErrors=chrome?.errors;if(page)writeFileSync(join(out,'failure.png'),await page.screenshot().catch(()=>Buffer.alloc(0)),{flag:'wx'});process.exitCode=1;}
finally{await chrome?.close();await host?.close();if(native)await launchWriter({directory,stop:true,open:false});report.targetUnchanged=files.every(f=>hash(readFileSync(f))===report.sourceSha256[f]);writeFileSync(join(out,'results.json'),JSON.stringify(report,null,2),{flag:'wx'});console.log(JSON.stringify({ok:report.ok,gates:report.gates,error:report.error?.message??null}));}
