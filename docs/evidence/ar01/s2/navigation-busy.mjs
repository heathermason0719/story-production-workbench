import assert from 'node:assert/strict';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {hash} from '../../../../src/contracts.mjs';
import {launchWriter} from '../../../../src/writer-launcher.mjs';
import {browser} from '../../../../tests/browser-driver.mjs';
const [realFile,outArg]=process.argv.slice(2),real=JSON.parse(readFileSync(realFile)),out=resolve(outArg);mkdirSync(out);
const files=['web/writing.js','docs/evidence/ar01/s2/navigation-busy.mjs'],sourceSha256=Object.fromEntries(files.map(f=>[f,hash(readFileSync(f))])),report={sourceSha256,newModelCalls:0,gates:{}};let chrome;
try{
 const entry=await launchWriter({directory:resolve('workspace-data'),open:false});chrome=await browser();const page=await chrome.page(entry.url);await page.wait("document.body.dataset.ready==='true'");
 await page.evaluate(`(()=>{const original=window.fetch.bind(window);window.fetch=async(...args)=>{const body=args[1]?.body;if(typeof body==='string'&&body.includes('readDocument'))await new Promise(r=>setTimeout(r,400));return original(...args);};})()`);
 const first=real.works[0];await page.evaluate(`(()=>{const x=document.querySelector('#project-select');x.value=${JSON.stringify(first.projectId)};x.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 const id=first.documents[first.format==='short'?'短片剧本':'第十二集局部剧本'];await page.click(`[data-document="${id}"]`);
 assert.equal(await page.evaluate("document.querySelector('#project-select').disabled"),true,'Project navigation must not accept an ignored change while a document is loading');
 assert.equal(await page.evaluate("[...document.querySelectorAll('[data-document]')].every(e=>e.disabled)"),true);report.gates.navigationDisabledDuringRead=true;
 await page.wait("!document.querySelector('#project-select').disabled");assert.equal(await page.evaluate("document.querySelector('#right-revision').value.length"),36);report.gates.enabledAfterComplete=true;
 const second=real.works[1];await page.evaluate(`(()=>{const x=document.querySelector('#project-select');x.value=${JSON.stringify(second.projectId)};x.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 await page.click(`[data-document="${second.documents[second.format==='short'?'短片剧本':'第十二集局部剧本']}"]`);await page.wait("!document.querySelector('#project-select').disabled");assert.equal(await page.evaluate("document.querySelector('#document-title').textContent"),'第十二集局部剧本');report.gates.nextProjectLoadsCorrectly=true;assert.deepEqual(chrome.errors,[]);report.ok=true;
}catch(e){report.ok=false;report.error={message:e.message,stack:e.stack};process.exitCode=1;}
finally{await chrome?.close();await launchWriter({directory:resolve('workspace-data'),stop:true,open:false}).catch(()=>{});report.targetUnchanged=files.every(f=>hash(readFileSync(f))===sourceSha256[f]);writeFileSync(join(out,'results.json'),JSON.stringify(report,null,2),{flag:'wx'});console.log(JSON.stringify({ok:report.ok,gates:report.gates,error:report.error?.message??null}));}
