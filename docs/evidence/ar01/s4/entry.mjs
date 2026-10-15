import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync,readdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {Core} from '../../../../src/core.mjs';
import {hash} from '../../../../src/contracts.mjs';
import {launchWriter} from '../../../../src/writer-launcher.mjs';
import {facts,contentBytes} from '../../../../tests/p0d-support.mjs';
import {browser} from '../../../../tests/browser-driver.mjs';
const [realFile,outArg]=process.argv.slice(2);if(!realFile||!outArg)throw Error('real evidence and a fresh output directory required');
const real=JSON.parse(readFileSync(realFile));assert.equal(real.ok,true);const directory=resolve('workspace-data'),out=resolve(outArg);mkdirSync(out);
const files=['src','web','tests'].flatMap(d=>readdirSync(d).filter(f=>/\.(mjs|js|html|css)$/.test(f)).map(f=>d+'/'+f)).concat(['开始写作.command','停止写作.command','docs/evidence/ar01/s4/entry.mjs']);
const sourceSha256=Object.fromEntries(files.map(f=>[f,hash(readFileSync(f))])),report={schema:'ar01-native-entry/v1',sourceSha256,realEvidence:{file:realFile,hash:hash(readFileSync(realFile))},gates:{},newModelCalls:0};
const core=new Core(join(directory,'library')),stable=w=>{const all=facts(join(directory,'library',w.projectId));delete all.review_sessions;delete all.approval_grants;return {facts:all,blobs:contentBytes(join(directory,'library',w.projectId))};};
const before=real.works.map(stable),startCount=readFileSync('tmp/ar01/private/launch-count.json','utf8');let chrome,page;
for(const w of real.works){assert.equal(core.query({projectId:w.projectId,type:'avPlans',branchId:w.branchId}).length,0);const rows=facts(join(directory,'library',w.projectId));for(const [table,values]of Object.entries(rows).filter(([n])=>/^(av_|shot_|media_|video_|audio_|edit_|reuse_)/.test(n)))assert.equal(values.length,0,table);}
report.gates.noShotAVMediaOrEditFacts=true;
try{
 let entry=await launchWriter({directory,open:false});chrome=await browser();page=await chrome.page(entry.url);await page.wait("document.body.dataset.ready==='true'");
 const show=async w=>{await page.wait("!document.querySelector('#project-select').disabled");await page.evaluate(`(()=>{const e=document.querySelector('#project-select');e.value=${JSON.stringify(w.projectId)};e.dispatchEvent(new Event('change',{bubbles:true}));})()`);const documentId=w.documents[w.format==='short'?'短片剧本':'第十二集局部剧本'];await page.click(`[data-document="${documentId}"]`);await page.wait(`document.querySelector('#document-title').textContent===${JSON.stringify(w.format==='short'?'短片剧本':'第十二集局部剧本')} && !document.querySelector('#project-select').disabled`);const state=core.query({projectId:w.projectId,type:'branchObject',branchId:w.branchId,objectId:documentId});await page.click('#tab-compare');await page.wait(`document.querySelector('#right-revision').value===${JSON.stringify(state.head)}`);return state;};
 for(const w of real.works){await show(w);writeFileSync(join(out,w.format+'-native.png'),await page.screenshot(),{flag:'wx'});}report.gates.actualWritingReopenedFromOrdinaryLauncher=true;
 const origin=new URL(entry.url).origin,pid=Number(readFileSync(join(directory,'private/host.pid'),'utf8'));process.kill(pid,'SIGKILL');await new Promise(r=>setTimeout(r,200));await page.close();
 entry=await launchWriter({directory,open:false});assert.equal(new URL(entry.url).origin,origin);page=await chrome.page(entry.url);await page.wait("document.body.dataset.ready==='true'");for(const w of real.works)await show(w);
 assert.deepEqual(real.works.map(stable),before);report.gates.hostSIGKILLPreservedActualCandidatesSourcesDraftsDecisions=true;report.gates.stableOriginAndAccurateRebuild=true;
 await chrome.close();chrome=null;
 // Execute the exact graphical-entry wrappers, not README substitute commands.
 const open=spawnSync(resolve('开始写作.command'),[],{encoding:'utf8',timeout:20000});assert.equal(open.status,0,open.stderr);report.gates.graphicalStartWrapperOpenedChrome=true;
 const stop=spawnSync(resolve('停止写作.command'),[],{encoding:'utf8',timeout:20000});assert.equal(stop.status,0,stop.stderr);await new Promise(r=>setTimeout(r,200));report.gates.graphicalStopWrapper=true;
 assert.equal(readFileSync('tmp/ar01/private/launch-count.json','utf8'),startCount);assert.deepEqual(real.works.map(stable),before);report.gates.noAutomaticModelsOrFactChanges=true;report.ok=true;
}catch(e){report.ok=false;report.error={message:e.message,stack:e.stack};if(page&&chrome)writeFileSync(join(out,'failure.png'),await page.screenshot().catch(()=>Buffer.alloc(0)),{flag:'wx'});process.exitCode=1;}
finally{await chrome?.close();await launchWriter({directory,stop:true,open:false}).catch(()=>{});report.targetUnchanged=files.every(f=>hash(readFileSync(f))===sourceSha256[f]);report.ok=report.ok===true&&report.targetUnchanged;writeFileSync(join(out,'results.json'),JSON.stringify(report,null,2),{flag:'wx'});console.log(JSON.stringify({ok:report.ok,gates:report.gates,error:report.error?.message?.slice(0,600)??null}));}
