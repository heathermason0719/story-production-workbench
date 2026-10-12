import assert from 'node:assert/strict';
import { mkdirSync,writeFileSync,renameSync } from 'node:fs';
import { join } from 'node:path';
import { editFixture } from '../../../tests/edit-fixture.mjs';
import { videoPolicy } from '../../../tests/video-fixture.mjs';
import { startWorkspace } from '../../../src/workspace.mjs';
import { browser } from '../../../tests/browser-driver.mjs';

export async function watch(page){
 await page.click('#load');await page.wait("!document.querySelector('#play').disabled");await page.click('#play');
 const samples=[];for(let i=0;i<65;i++){const s=await page.evaluate('window.editPlayer.snapshot()');samples.push(s);if(s.ended)break;await new Promise(r=>setTimeout(r,75));}
 assert.equal(samples.at(-1).ended,true);assert.equal(samples.at(-1).tick,4000000);
 const events=samples.at(-1).events,shots=events.filter(e=>e.kind==='shot-start');assert.equal(shots.length,2);assert.notEqual(shots[0].shotId,shots[1].shotId);assert.ok(Math.abs(shots[1].actualTick-2000000)<100000,JSON.stringify(shots));
 assert.ok(samples.some(s=>s.videoTime>0.25&&s.tick<1800000));assert.ok(samples.some(s=>s.videoTime>0.25&&s.tick>2400000));
 assert.ok(samples.filter(s=>s.tick>100000&&s.tick<450000).every(s=>s.rms<0.001),'No sound before the first cue');
 assert.ok(samples.some(s=>s.tick>2300000&&s.tick<3100000&&s.rms>0.05&&s.activeCueIds.length),'Actual independent tone renders at its anchor');
 assert.ok(samples.filter(s=>s.tick>3350000&&!s.ended).every(s=>s.rms<0.001),'Tone ends at its sample boundary');
 return {samples,events,twoVideoShots:true,independentAudioActuallyRendered:true,timelineMicroseconds:4000000};
}
if(process.argv[1]===new URL(import.meta.url).pathname){
 const cleanup=[],scenarios=[],screens=process.argv[2];if(screens)mkdirSync(screens,{recursive:true});const chrome=await browser();let host;
 try{for(const serial of [false,true]){
  const s=await editFixture({after:f=>cleanup.push(f)},serial),policy=videoPolicy(s);host=await startWorkspace({root:s.root,policy});let page=await chrome.page(host.url.replace('/#','/edit#'));
  const settled=()=>page.wait("document.querySelector('#status').textContent==='事实已刷新'");await settled();
  // Both image and video have Selection for shot 1. Require a deliberate video
  // choice; the workspace must not guess which modality should stand in.
  for(let i=0;i<2;i++)await page.evaluate(`document.querySelector('select[data-shot-id="${s.shots[i].objectId}"]').value='${s.videos[i].revisionId}'`);
  await page.click('#create');await settled();const objectId=await page.evaluate("document.querySelector('#edit').value"),first=await page.evaluate("document.querySelector('#revision').value");assert.equal(s.query('branchObject',{branchId:s.branch,objectId}).selection,null);
  await page.click('#load');await page.wait("document.querySelector('#status').textContent.includes('阻塞')");assert.ok(await page.evaluate("document.querySelector('#diagnostics').textContent.includes('EDIT_PLAN_UNADOPTED')"));
  for(const button of ['approve','adopt']){await page.click('#'+button);await page.wait("document.querySelector('#review').open");await page.click('#confirm');await page.wait("!document.querySelector('#review').open");await settled();assert.equal(s.query('branchObject',{branchId:s.branch,objectId}).selection,button==='adopt'?first:null);}
  const playback=await watch(page);if(screens)writeFileSync(join(screens,(serial?'serial':'short')+'.png'),await page.screenshot(),{flag:'wx'});
  const mediaHash=s.query('editPlayback',{branchId:s.branch,objectId,revisionId:first,mode:'formal'}).clips[0].media.manifest.contentHash,mediaFile=join(s.root,s.projectId,'blobs',mediaHash);
  renameSync(mediaFile,mediaFile+'.synthetic-held');try{await page.click('#load');await page.wait("document.querySelector('#diagnostics').textContent.includes('MISSING_CONTENT')");assert.equal(await page.evaluate("document.querySelectorAll('#screen video, #screen img').length"),0);assert.equal(await page.evaluate("document.querySelector('#play').disabled"),true);}finally{renameSync(mediaFile+'.synthetic-held',mediaFile);}
  await page.click('#save');await settled();const second=await page.evaluate("document.querySelector('#revision').value");assert.notEqual(second,first);assert.equal(s.query('branchObject',{branchId:s.branch,objectId}).selection,first);assert.equal(s.query('editPlan',{branchId:s.branch,objectId}).versions.length,2);
  await page.close();await host.close();host=await startWorkspace({root:s.root,policy});page=await chrome.page(host.url.replace('/#','/edit#'));await settled();assert.equal(await page.evaluate("document.querySelector('#revision').options.length"),2);await page.evaluate(`document.querySelector('#revision').value='${first}';document.querySelector('#revision').dispatchEvent(new Event('change'))`);await settled();const reopened=await watch(page);
  scenarios.push({serial,objectId,first,second,saveApproveAdoptSeparate:true,missingVideoBlockedWithoutStillFallback:true,playback,reopened});await page.close();await host.close();host=null;
 }assert.deepEqual(chrome.errors,[]);console.log(JSON.stringify({passed:true,scenarios,browser:chrome.version},null,2));}catch(e){console.log(JSON.stringify({passed:false,scenarios,error:{message:e.message,stack:e.stack}},null,2));process.exitCode=1;}finally{if(host)await host.close();await chrome.close();cleanup.reverse().forEach(f=>f());}
}
