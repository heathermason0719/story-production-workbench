import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync,readdirSync,existsSync} from 'node:fs';
import {join,resolve,basename} from 'node:path';
import {homedir} from 'node:os';
import {hash} from '../../../../src/contracts.mjs';
import {Core} from '../../../../src/core.mjs';
import {createWritingConfiguration} from '../../../../src/writing-configuration.mjs';
import {startControlledWriting} from '../../../../src/writing-runner.mjs';
import {startWriterHost} from '../../../../src/writer-host.mjs';
import {nativeRequest} from '../../../../src/writer-launcher.mjs';
import {immutableRecord,privateDirectory} from '../../../../src/project-provisioning.mjs';
import {browser} from '../../../../tests/browser-driver.mjs';

if(!process.argv.includes('--real'))throw Error('Current scoped authorization and --real required');
const accountId=process.argv.find(a=>a.startsWith('--account='))?.slice(10),outArg=process.argv.find(a=>a.startsWith('--out='))?.slice(6);
if(!['main','alt'].includes(accountId)||!outArg)throw Error('--account=main|alt and fresh --out=directory required');
// This probe encodes the current user authorization, not the product catalog.
const model=accountId==='main'?'gpt-6-luna':'gpt-6.1-sol',effort=accountId==='main'?'high':'medium';
const out=resolve(outArg);mkdirSync(out);const parent=resolve('tmp/ar01/cfg');privateDirectory(parent);
const ledger=join(parent,'starts');privateDirectory(ledger);assert.ok(readdirSync(ledger).length<4,'Current Goal permits at most four managed starts');
const privateRun=mkdtempSync(join(parent,'r-')),directory=join(privateRun,'w'),stagingRoot=join(privateRun,'clients');privateDirectory(directory);privateDirectory(stagingRoot);
const protectedFiles=['.codex','.codex-alt'].flatMap(d=>['auth.json','config.toml','installation_id','models_cache.json','.env'].map(f=>join(homedir(),d,f))).filter(existsSync),protectedHashes=protectedFiles.map(f=>hash(readFileSync(f)));
const files=['src','web','tests'].flatMap(d=>readdirSync(d).filter(f=>/\.(mjs|js|html|css)$/.test(f)).map(f=>d+'/'+f)).concat(['docs/evidence/ar01/configuration/real.mjs']);
const report={schema:'writing-configuration-real/v1',accountId,model,reasoningEffort:effort,privateRun:basename(privateRun),sourceSha256:Object.fromEntries(files.map(f=>[f,hash(readFileSync(f))])),gates:{},usage:null,amount:null};
let host,chrome,page,result,handle;const protocol=[];
try{
 const runtime=createWritingConfiguration({stagingRoot});
 host=await startWriterHost({directory,writingRuntime:runtime,writingStart:async args=>{
  handle=await startControlledWriting({...args,onProtocol:e=>protocol.push(e),runtime:{...args.runtime,beforeLaunch:()=>{
   const count=readdirSync(ledger).length;assert.ok(count<4);immutableRecord(ledger,'start-'+(count+1)+'.json',{accountId,model,reasoningEffort:effort,runId:args.commandId,executor:args.policy.executor});report.managedStart=count+1;
  }}});return handle;
 }});
 chrome=await browser();page=await chrome.page((await nativeRequest(host.path,'open')).url);await page.wait("document.body.dataset.ready==='true'");
 await page.click('#new-project');await page.fill('#project-form [name=name]','真实配置验收 · '+accountId+' · 合成故事');
 if(accountId==='alt')await page.evaluate("(()=>{const e=document.querySelector('#project-form [name=format]');e.value='serial';e.dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('#project-form [name=episodeName]').value='第十二集合成';})()");
 await page.fill('#project-form [name=idea]','纯合成验收材料：一位雨夜修钟人收到一张没有寄件人的明信片。请写一个温暖的虚构故事。');await page.click('#create-project');
 await page.wait("!document.querySelector('#codex-configuration').hidden && document.querySelector('#codex-account').options.length===3");
 const select=(id,value)=>page.evaluate(`(()=>{const e=document.getElementById(${JSON.stringify(id)});e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 await select('codex-account',accountId);await select('codex-model',model);await select('codex-effort',effort);
 await page.fill('#writing-instruction','请先读取准确上下文，只用已选合成材料，写约 150 字中文短篇大纲，有具体转折与结尾。通过工具提交并查询结果。');
 writeFileSync(join(out,'selected.png'),await page.screenshot(),{flag:'wx'});
 const projectId=await page.evaluate("document.querySelector('#project-select').value"),core=new Core(join(directory,'library')),target=core.query({projectId,type:'documents'}).find(d=>d.purpose==='outline');report.work={projectId,documentId:target.objectId,branchId:core.query({projectId,type:'branches'})[0].branchId,format:accountId==='main'?'short':'serial'};
 await page.click('#start-writing');
 const start=Date.now();while(!handle&&Date.now()-start<30000){await new Promise(r=>setTimeout(r,100));const notice=await page.evaluate("document.querySelector('#notice').textContent");if(notice.includes('操作未完成'))throw Error(notice);}
 assert.ok(handle,'Managed launch did not start');result=await handle.completion;
 writeFileSync(join(privateRun,'client.json'),JSON.stringify(result,null,2),{mode:0o600,flag:'wx'});writeFileSync(join(privateRun,'protocol.json'),JSON.stringify(protocol,null,2),{mode:0o600,flag:'wx'});
 assert.equal(result.client.exitCode,0,result.client.diagnostic);assert.equal(result.identity.model,model);assert.equal(result.identity.reasoningEffort,effort);
 const run=new Core(join(directory,'library')).query({projectId,type:'executionRun',runId:handle.runId}),attempt=run.workItems[0].attempts[0];assert.equal(attempt.runtime.status,'succeeded');assert.ok(attempt.candidateId);
 const c=attempt.runtime.delivery.provenance.configuration;assert.equal(c.accountId,accountId);assert.equal(c.accountHash,result.identity.accountHash);assert.equal(c.reasoningEffort,effort);assert.equal(c.executableHash,result.prepared.executableHash);assert.equal(run.events.find(e=>e.kind==='createExecutionRun').payload.basis.candidateBasis.policy.executor.version,result.identity.cliVersion);
 for(const method of ['initialize','tools/list'])assert.ok(protocol.some(e=>e.direction==='request'&&e.message.method===method));
 for(const name of ['read_context','submit_candidate','candidate_result'])assert.ok(protocol.some(e=>e.direction==='request'&&e.message.method==='tools/call'&&e.message.params.name===name));
 const candidate=new Core(join(directory,'library')).query({projectId,type:'agentCandidate',candidateId:attempt.candidateId}),revision=core.query({projectId,type:'revision',revisionId:candidate.revisionId});assert.ok(revision.content.text.length>50);assert.equal(core.query({projectId,type:'branchObject',branchId:report.work.branchId,objectId:target.objectId}).selection,null);
 await page.wait("!document.querySelector('#show-result').hidden");await page.click('#show-result');await page.wait(`document.querySelector('#right-revision').value===${JSON.stringify(candidate.revisionId)}`);writeFileSync(join(out,'delivered.png'),await page.screenshot(),{flag:'wx'});
 report.identity=result.identity;report.executor=attempt.runtime.request.policy.executor;report.candidate={candidateId:attempt.candidateId,revisionId:candidate.revisionId,contentHash:attempt.runtime.delivery.contentHash,inputHash:run.spec.binding.inputHash};
 report.protocol=protocol.filter(e=>e.direction==='request').map(e=>({method:e.message.method,tool:e.message.params?.name??null}));report.gates={uiSelectedConfiguration:true,clientBannerObserved:true,exactAccountCliModelEffort:true,realMcpReadSubmitLookup:true,independentCoreRead:true,notAdopted:true};assert.deepEqual(chrome.errors,[]);report.ok=true;
}catch(e){report.ok=false;report.error={code:e.code??e.message,stack:e.stack};if(result&&!existsSync(join(privateRun,'client.json')))writeFileSync(join(privateRun,'client.json'),JSON.stringify(result,null,2),{mode:0o600});if(page)writeFileSync(join(out,'failure.png'),await page.screenshot().catch(()=>Buffer.alloc(0)),{flag:'wx'});process.exitCode=1;}
finally{await chrome?.close();await host?.close();report.globalFilesUnchanged=protectedFiles.every((f,i)=>hash(readFileSync(f))===protectedHashes[i]);report.targetUnchanged=files.every(f=>hash(readFileSync(f))===report.sourceSha256[f]);report.ok=!!report.ok&&report.globalFilesUnchanged&&report.targetUnchanged;writeFileSync(join(out,'results.json'),JSON.stringify(report,null,2),{flag:'wx'});console.log(JSON.stringify({ok:report.ok,managedStart:report.managedStart,identity:report.identity,error:report.error?.code??null}));if(!report.ok)process.exitCode=1;}
