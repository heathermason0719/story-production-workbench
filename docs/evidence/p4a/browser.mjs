import assert from 'node:assert/strict';
import { mkdirSync,writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { mediaFixture,imagePolicy } from '../../../tests/media-fixture.mjs';
import { startWorkspace } from '../../../src/workspace.mjs';
import { browser } from '../../../tests/browser-driver.mjs';
const cleanup=[],scenarios=[],screens=process.argv[2];if(screens)mkdirSync(screens,{recursive:true});const chrome=await browser();let host;
try{for(const serial of [false,true]){
 const s=await mediaFixture({after:f=>cleanup.push(f)},serial),policy=imagePolicy(s);host=await startWorkspace({root:s.root,policy});let page=await chrome.page(host.url.replace('/#','/images#'));
 const settled=()=>page.wait("document.querySelector('#status').textContent==='事实已刷新'");await settled();
 await page.click('#create');await settled();const batchId=await page.evaluate("document.querySelector('#batch').value"),batch=s.query('imageBatch',{batchId});assert.equal(batch.targets.length,2);
 for(const button of ['delegate','authorize','start']){await page.click('#'+button);await settled();}
 for(let i=0;i<100&&!batch.targets.every(t=>s.query('imageTarget',{objectId:t.objectId}).candidates.length);i++)await new Promise(r=>setTimeout(r,40));await page.click('#refresh');await settled();await page.wait("document.querySelectorAll('#candidates img').length===2 && [...document.querySelectorAll('#candidates img')].every(i=>i.complete&&i.naturalWidth===32)");
 await page.click('#candidates article button');await settled();const targetId=batch.targets[0].objectId;assert.equal(s.query('imageTarget',{objectId:targetId}).state.selection,null);
 for(const n of [2,3]){await page.click(`#candidates article button:nth-of-type(${n})`);await page.wait("document.querySelector('#review').open");await page.click('#confirm');await page.wait("!document.querySelector('#review').open");await settled();}
 const adopted=s.query('imageTarget',{objectId:targetId}).state.selection;assert.ok(adopted);
 await page.evaluate(`document.querySelectorAll('#targets input').forEach(e=>e.checked=e.value===${JSON.stringify(targetId)})`);
 for(const button of ['delegate','authorize','start']){await page.click('#'+button);await settled();}
 for(let i=0;i<100&&s.query('imageTarget',{objectId:targetId}).candidates.length<2;i++)await new Promise(r=>setTimeout(r,40));await page.click('#refresh');await settled();assert.equal(s.query('imageTarget',{objectId:targetId}).candidates.length,2);assert.equal(s.query('imageTarget',{objectId:targetId}).state.selection,adopted);
 if(screens)writeFileSync(join(screens,(serial?'serial':'short')+'.png'),await page.screenshot(),{flag:'wx'});
 await page.close();await host.close();host=await startWorkspace({root:s.root,policy});page=await chrome.page(host.url.replace('/#','/images#'));await settled();await page.evaluate(`(()=>{const e=document.querySelector('#batch');e.value=${JSON.stringify(batchId)};e.dispatchEvent(new Event('change'));})()`);await settled();assert.equal(await page.evaluate("document.querySelectorAll('#candidates img').length"),3);assert.equal(s.query('imageTarget',{objectId:targetId}).state.selection,adopted);
 scenarios.push({serial,targets:2,candidates:3,adopted,localRedoOnly:true,actualPNGDecoded:true,reopened:true});await page.close();await host.close();host=null;
}assert.deepEqual(chrome.errors,[]);console.log(JSON.stringify({passed:true,scenarios,browser:chrome.version},null,2));}catch(e){console.log(JSON.stringify({passed:false,scenarios,error:{message:e.message,stack:e.stack}},null,2));process.exitCode=1;}finally{if(host)await host.close();await chrome.close();cleanup.reverse().forEach(f=>f());}
