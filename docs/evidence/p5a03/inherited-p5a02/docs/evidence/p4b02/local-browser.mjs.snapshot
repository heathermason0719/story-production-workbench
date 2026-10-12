import assert from 'node:assert/strict';
import { mkdirSync,writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { avFixture } from '../../../tests/av-fixture.mjs';
import { syntheticNonvoice } from '../../../tests/audio-legacy-fixture.mjs';
import { audioPolicy } from '../../../tests/audio-fixture.mjs';
import { newId } from '../../../src/core.mjs';
import { browser } from '../../../tests/browser-driver.mjs';

export async function localAudioFixture(t,serial=false){
 const s=avFixture(t,serial),plan=s.create('本地非人声方案'),body=s.proposal();body.cues=['music','effect','ambience'].map(kind=>({cueId:newId(),kind,shotIds:[s.shots[0].objectId],source:null,voice:null,instruction:'合成'+kind}));body.requirements=body.cues.map(c=>({requirementId:newId(),targetType:'cue',targetId:c.cueId,medium:'audio',description:c.instruction,references:[]}));const revision=s.save(plan.objectId,body);for(const i of revision.inputs)await s.adopt(i.objectId,i.revisionId);await s.adopt(plan.objectId,revision.revisionId);
 return {...s,planObject:plan,planRevision:revision,body,source:{description:'合成非人声fixture，无真实素材许可声称',creator:null,origin:null,permission:'仅本机工程测试'},timing:{anchorShotId:s.shots[0].objectId,startMs:0,intendedDurationMs:1500}};
}
async function main(){
 const cleanup=[],scenarios=[],screens=process.argv[2];if(screens)mkdirSync(screens,{recursive:true});const chrome=await browser();let host;
 async function start(s){const p=fork(new URL('../p4a09/host.mjs',import.meta.url),[],{stdio:['ignore','ignore','inherit','ipc'],env:{PATH:process.env.PATH}});p.send({root:s.root,policy:audioPolicy(s)});const [result]=await once(p,'message');return {url:result.url,close:async()=>{const done=once(p,'exit');p.kill('SIGKILL');await done;}};}
 try{for(const serial of [false,true]){
  const s=await localAudioFixture({after:f=>cleanup.push(f)},serial);host=await start(s);let page=await chrome.page(host.url.replace('/#','/audio#'));const settled=()=>page.wait("document.querySelector('#status').textContent==='事实已刷新'");await settled();
  async function receive(seed){const file=join(s.root,`synthetic-nonvoice-${seed}.wav`);writeFileSync(file,syntheticNonvoice(seed));const doc=await page.cdp('DOM.getDocument'),{nodeId}=await page.cdp('DOM.querySelector',{nodeId:doc.root.nodeId,selector:'#localFile'});await page.cdp('DOM.setFileInputFiles',{nodeId,files:[file]});await page.fill('#localDescription',s.source.description);await page.fill('#localPermission',s.source.permission);await page.click('#localConsent');await page.click('#localReceive');await settled();}
  const decoded=count=>page.wait(`document.querySelectorAll('#localCandidates audio').length===${count} && [...document.querySelectorAll('#localCandidates audio')].every(a=>a.readyState>=1&&!a.error&&Math.abs(a.duration-1)<0.01)`);
  await receive(1);await receive(2);await decoded(2);let target=s.query('localAudioTargets',{branchId:s.branch})[0];const [a,b]=target.candidates;assert.equal(target.state.selection,null);
  // Actual browser audio decoding, with a changing playback clock. Muted to
  // avoid treating unattended machine playback as human listening evidence.
  await page.evaluate("(async()=>{const a=document.querySelector('#localCandidates audio');a.muted=true;await a.play();})()");await page.wait("document.querySelector('#localCandidates audio').currentTime>0.05");await page.evaluate("document.querySelector('#localCandidates audio').pause()");
  await page.click(`#localCandidates article[data-revision-id="${b.revisionId}"] button[data-action="preview"]`);await settled();assert.equal(s.query('localAudioTarget',{objectId:target.objectId}).state.selection,null);
  async function review(revisionId,action){await page.click(`#localCandidates article[data-revision-id="${revisionId}"] button[data-action="${action}"]`);await page.wait("document.querySelector('#review').open");await page.click('#confirm');await page.wait("!document.querySelector('#review').open");await settled();}
  await review(b.revisionId,'rejectRevision');await review(a.revisionId,'approveRevision');assert.equal(s.query('localAudioTarget',{objectId:target.objectId}).state.selection,null);await review(a.revisionId,'adoptRevision');
  await page.close();await host.close();host=await start(s);page=await chrome.page(host.url.replace('/#','/audio#'));await settled();await decoded(2);assert.equal(s.query('localAudioTarget',{objectId:target.objectId}).state.selection,a.revisionId);
  await receive(3);await decoded(3);target=s.query('localAudioTarget',{objectId:target.objectId});assert.equal(target.candidates.length,3);assert.equal(target.state.selection,a.revisionId);await review(target.candidates[2].revisionId,'approveRevision');assert.equal(s.query('localAudioTarget',{objectId:target.objectId}).state.selection,a.revisionId);await review(target.candidates[2].revisionId,'adoptRevision');
  if(screens)writeFileSync(join(screens,(serial?'serial':'short')+'.png'),await page.screenshot(),{flag:'wx'});
  const originalBytesEqual=target.candidates.every((c,i)=>s.query('localAudioBytes',{objectId:target.objectId,revisionId:c.revisionId}).base64===syntheticNonvoice(i+1).toString('base64'));assert.equal(originalBytesEqual,true);assert.equal(s.query('executionRuns').length,0);
  scenarios.push({serial,syntheticOnly:true,explicitFileChooser:true,candidates:3,originalBytesEqual,decodedDurationMs:1000,playbackClockAdvanced:true,humanListening:false,rejectApproveAdoptSeparate:true,closedPageAndKilledHost:true,reopenedAndContinued:true});await page.close();await host.close();host=null;
 }assert.deepEqual(chrome.errors,[]);console.log(JSON.stringify({passed:true,scenarios,browser:chrome.version},null,2));}catch(e){console.log(JSON.stringify({passed:false,scenarios,error:{message:e.message,stack:e.stack}},null,2));process.exitCode=1;}finally{if(host)await host.close();await chrome.close();cleanup.reverse().forEach(f=>f());}
}
if(process.argv[1]===fileURLToPath(import.meta.url))await main();
