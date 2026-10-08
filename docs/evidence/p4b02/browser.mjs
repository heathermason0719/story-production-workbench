import assert from 'node:assert/strict';
import { mkdirSync,writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { audioFixture,audioPolicy } from '../../../tests/audio-fixture.mjs';
import { startWorkspace } from '../../../src/workspace.mjs';
import { browser } from '../../../tests/browser-driver.mjs';
const cleanup=[],scenarios=[],screens=process.argv[2];if(screens)mkdirSync(screens,{recursive:true});const chrome=await browser();let host;
try{for(const serial of [false,true]){
 const s=await audioFixture({after:f=>cleanup.push(f)},serial),policy=audioPolicy(s);host=await startWorkspace({root:s.root,policy});let page=await chrome.page(host.url.replace('/#','/audio#'));
 const settled=()=>page.wait("document.querySelector('#status').textContent==='事实已刷新'");await settled();
 await page.click('#create');await settled();const batchId=await page.evaluate("document.querySelector('#batch').value"),batch=s.query('audioBatch',{batchId});assert.equal(batch.targets.length,2);
 for(const button of ['delegate','authorize','start']){await page.click('#'+button);await settled();}
 for(let i=0;i<100&&!batch.targets.every(t=>s.query('audioTarget',{objectId:t.objectId}).candidates.length);i++)await new Promise(r=>setTimeout(r,40));await page.click('#refresh');await settled();await page.wait("document.querySelectorAll('#candidates audio').length===2 && [...document.querySelectorAll('#candidates audio')].every(i=>i.readyState>=2&&i.duration>0)");
 await page.evaluate(`window.mediaReadCount=0;const actualFetch=window.fetch;window.fetch=async (...args)=>{if(args[0]==='/api/audio-bytes'){window.mediaReadCount++;await new Promise(r=>setTimeout(r,100));}return actualFetch(...args);};`);
 await page.click('#candidates article button');await settled();const targetId=batch.targets[0].objectId;assert.equal(s.query('audioTarget',{objectId:targetId}).state.selection,null);
 for(const n of [3,4]){const mediaReadCount=await page.evaluate('window.mediaReadCount');await page.click(`#candidates article button:nth-of-type(${n})`);await page.wait("document.querySelector('#review').open");assert.equal(await page.evaluate('window.mediaReadCount'),mediaReadCount,'Preparing review must not race a media refresh with confirmation');await page.click('#confirm');await page.wait("!document.querySelector('#review').open");await settled();}
 const adopted=s.query('audioTarget',{objectId:targetId}).state.selection;assert.ok(adopted);
 await page.evaluate(`document.querySelectorAll('#targets input').forEach(e=>e.checked=e.value===${JSON.stringify(targetId)})`);
 for(const button of ['delegate','authorize','start']){assert.deepEqual(await page.evaluate("[...document.querySelectorAll('#targets input:checked')].map(e=>e.value)"),[targetId]);await page.click('#'+button);await settled();assert.deepEqual(await page.evaluate("[...document.querySelectorAll('#targets input:checked')].map(e=>e.value)"),[targetId]);}
 for(let i=0;i<100&&s.query('audioTarget',{objectId:targetId}).candidates.length<2;i++)await new Promise(r=>setTimeout(r,40));await page.click('#refresh');await settled();assert.equal(s.query('audioTarget',{objectId:targetId}).candidates.length,2);assert.equal(s.query('audioTarget',{objectId:batch.targets[1].objectId}).candidates.length,1);assert.equal(s.query('audioTarget',{objectId:targetId}).state.selection,adopted);
 const redo=s.query('audioTarget',{objectId:targetId}).candidates.find(c=>c.revisionId!==adopted),selector=`#candidates article[data-revision-id="${redo.revisionId}"]`;
 for(const action of ['rejectRevision','approveRevision','adoptRevision']){
  await page.click(selector+` button[data-action="${action}"]`);await page.wait("document.querySelector('#review').open");await page.click('#confirm');await page.wait("!document.querySelector('#review').open");await settled();
  assert.equal(s.query('audioTarget',{objectId:targetId}).state.selection,action==='adoptRevision'?redo.revisionId:adopted);
 }
 const finalSelection=redo.revisionId;assert.equal(s.query('selectionHistory',{objectId:targetId,branchId:s.branch})[0].revisionId,adopted);
 await page.wait("document.querySelectorAll('#candidates audio').length===3 && [...document.querySelectorAll('#candidates audio')].every(v=>v.readyState>=2)");
 const decoded=await page.evaluate(`(async()=>{const context=new AudioContext(),out=[];for(const t of batch().targets)for(const c of t.candidates){const m=JSON.parse(c.output.text),r=await request('audio-bytes',{objectId:t.objectId,attemptId:m.requestId}),data=Uint8Array.from(atob(r.base64),x=>x.charCodeAt(0)).buffer,buffer=await context.decodeAudioData(data);out.push({duration:buffer.duration,sampleRate:buffer.sampleRate,channels:buffer.numberOfChannels,nonzero:[...buffer.getChannelData(0)].some(x=>x!==0)});}await context.close();return out;})()`);assert.ok(decoded.every(a=>a.duration>0&&a.channels===1&&a.nonzero));
 if(screens)writeFileSync(join(screens,(serial?'serial':'short')+'.png'),await page.screenshot(),{flag:'wx'});
 await page.close();await host.close();host=await startWorkspace({root:s.root,policy});page=await chrome.page(host.url.replace('/#','/audio#'));await settled();await page.evaluate(`(()=>{const e=document.querySelector('#batch');e.value=${JSON.stringify(batchId)};e.dispatchEvent(new Event('change'));})()`);await settled();assert.equal(await page.evaluate("document.querySelectorAll('#candidates audio').length"),3);assert.equal(s.query('audioTarget',{objectId:targetId}).state.selection,finalSelection);
 scenarios.push({serial,targets:2,candidates:3,previousSelection:adopted,finalSelection,rejectApproveAdoptSeparate:true,decodedAudio:decoded,localRedoOnly:true,actualWAVDecoded:true,reopened:true});await page.close();await host.close();host=null;
}assert.deepEqual(chrome.errors,[]);console.log(JSON.stringify({passed:true,scenarios,browser:chrome.version},null,2));}catch(e){console.log(JSON.stringify({passed:false,scenarios,error:{message:e.message,stack:e.stack}},null,2));process.exitCode=1;}finally{if(host)await host.close();await chrome.close();cleanup.reverse().forEach(f=>f());}
