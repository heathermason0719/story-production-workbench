import assert from 'node:assert/strict';
import { mkdirSync,writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { localFixture,localPNG } from '../../../tests/local-images-fixture.mjs';
import { imagePolicy } from '../../../tests/media-fixture.mjs';
import { browser } from '../../../tests/browser-driver.mjs';
const cleanup=[],scenarios=[],screens=process.argv[2];if(screens)mkdirSync(screens,{recursive:true});const chrome=await browser();let host;
async function start(s){const p=fork(new URL('./host.mjs',import.meta.url),[],{stdio:['ignore','ignore','inherit','ipc'],env:{PATH:process.env.PATH}});p.send({root:s.root,policy:imagePolicy(s)});const [result]=await once(p,'message');return {url:result.url,close:async()=>{const done=once(p,'exit');p.kill('SIGKILL');await done;}};}
try{for(const serial of [false,true]){
 const s=await localFixture({after:f=>cleanup.push(f)},serial);host=await start(s);let page=await chrome.page(host.url.replace('/#','/images#'));const settled=()=>page.wait("document.querySelector('#status').textContent==='事实已刷新'");await settled();
 async function receive(seed){const file=join(s.root,`synthetic-${seed}.png`);writeFileSync(file,localPNG(seed));const doc=await page.cdp('DOM.getDocument'),{nodeId}=await page.cdp('DOM.querySelector',{nodeId:doc.root.nodeId,selector:'#localFile'});await page.cdp('DOM.setFileInputFiles',{nodeId,files:[file]});await page.fill('#localDescription','合成工程 fixture，不是真实创作图片');await page.fill('#localPermission','仅本机工程测试');await page.click('#localConsent');await page.click('#localReceive');await settled();}
 await receive(30);await receive(31);await page.wait("document.querySelectorAll('#localCandidates img').length===2 && [...document.querySelectorAll('#localCandidates img')].every(i=>i.complete&&i.naturalWidth===32)");let target=s.query('localImageTargets',{branchId:s.branch})[0];const [a,b]=target.candidates;assert.equal(target.state.selection,null);
 await page.click(`#localCandidates article[data-revision-id="${b.revisionId}"] button[data-action="preview"]`);await settled();assert.equal(s.query('localImageTarget',{objectId:target.objectId}).state.selection,null);
 async function review(revisionId,action){await page.click(`#localCandidates article[data-revision-id="${revisionId}"] button[data-action="${action}"]`);await page.wait("document.querySelector('#review').open");await page.click('#confirm');await page.wait("!document.querySelector('#review').open");await settled();}
 await review(b.revisionId,'rejectRevision');await review(a.revisionId,'approveRevision');assert.equal(s.query('localImageTarget',{objectId:target.objectId}).state.selection,null);await review(a.revisionId,'adoptRevision');
 await page.close();await host.close();host=await start(s);page=await chrome.page(host.url.replace('/#','/images#'));await settled();await page.wait("document.querySelectorAll('#localCandidates img').length===2 && [...document.querySelectorAll('#localCandidates img')].every(i=>i.complete&&i.naturalWidth===32)");assert.equal(s.query('localImageTarget',{objectId:target.objectId}).state.selection,a.revisionId);
 await receive(32);target=s.query('localImageTarget',{objectId:target.objectId});assert.equal(target.candidates.length,3);assert.equal(target.state.selection,a.revisionId);await review(target.candidates[2].revisionId,'approveRevision');await review(target.candidates[2].revisionId,'adoptRevision');
 if(screens)writeFileSync(join(screens,(serial?'serial':'short')+'.png'),await page.screenshot(),{flag:'wx'});
 scenarios.push({serial,syntheticOnly:true,explicitFileChooser:true,candidates:3,originalBytesEqual:target.candidates.every((c,i)=>s.query('localImageBytes',{objectId:target.objectId,revisionId:c.revisionId}).base64===localPNG(30+i).toString('base64')),rejectApproveAdoptSeparate:true,closedPageAndKilledHost:true,reopenedAndContinued:true});await page.close();await host.close();host=null;
}assert.deepEqual(chrome.errors,[]);console.log(JSON.stringify({passed:true,realCreativeSamples:false,scenarios,browser:chrome.version},null,2));}catch(e){console.log(JSON.stringify({passed:false,scenarios,error:{message:e.message,stack:e.stack}},null,2));process.exitCode=1;}finally{if(host)await host.close();await chrome.close();cleanup.reverse().forEach(f=>f());}
