import assert from 'node:assert/strict';
import { mkdirSync,writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { avFixture } from '../../../tests/av-fixture.mjs';
import { startWorkspace } from '../../../src/workspace.mjs';
import { browser } from '../../../tests/browser-driver.mjs';
const cleanup=[],scenarios=[],screens=process.argv[2];if(screens)mkdirSync(screens,{recursive:true});
const chrome=await browser();let runningHost;
const choose=(page,selector,value)=>page.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
try{for(const serial of [false,true]){
 const s=avFixture({after:f=>cleanup.push(f)},serial),policy={actorIds:s.members.map(m=>m.actorId),projects:[{projectId:s.projectId,branchId:s.branch,members:s.members,access:s.members.map(m=>({actorId:m.actorId,actions:['edit','organize','approveRevision','adoptRevision','controlAgent','executeAgent']}))}]};
 let host=await startWorkspace({root:s.root,policy});runningHost=host;let page=await chrome.page(host.url.replace('/#','/av#'));
 await page.wait("document.querySelector('#status').textContent.includes('选择准确')");
 await choose(page,'#script',s.doc.objectId);await choose(page,'#script-revision',s.script.revisionId);await page.fill('#end','3');await page.fill('#shot-name','浏览器准确镜头');await page.click('#create-shot');await page.wait("document.querySelector('#status').textContent.includes('来源镜头已保存')");
 assert.equal(s.query('shots',{episodeId:s.episode?.objectId??null}).length,3);
 for(const shot of s.shots)await page.click(`[data-shot][value="${shot.objectId}"]`);
 await page.fill('#plan-name','浏览器方案甲');await page.click('#create-plan');await page.wait("document.querySelector('#status').textContent.includes('方案已建立')");
 const firstId=await page.evaluate("document.querySelector('#plan').value");
 await page.fill('#shots textarea','车站近景，人物停顿。');
 // References are per-shot ordinary selects, never raw JSON edits.
 const setShotRef=async(n,r)=>page.evaluate(`(()=>{const e=document.querySelector('#shots fieldset').querySelectorAll('select')[${n}];e.value=${JSON.stringify(r)};e.dispatchEvent(new Event('change'));})()`);
 await setShotRef(0,s.character.revisionId);await setShotRef(1,s.location.revisionId);await setShotRef(2,s.appearance.revisionId);
 for(let i=0;i<2;i++){
  await page.click('#add-cue');for(const [n,v] of [[0,'dialogue'],[1,s.shots[i].objectId],[2,i?s.otherVoice.revisionId:s.voice.revisionId]])await page.evaluate(`(()=>{const e=document.querySelectorAll('#cues fieldset')[${i}].querySelectorAll('select')[${n}];e.value=${JSON.stringify(v)};e.dispatchEvent(new Event('change'));})()`);
  await page.click(`#cues fieldset:nth-child(${i+1}) button`);
 }
 await page.click('#add-requirement');await page.click('#save');await page.wait("document.querySelector('#status').textContent.includes('提案版本已保存')");
 const first=s.plan(firstId);assert.equal(first.versions.length,1);assert.deepEqual(first.versions[0].proposal.cues.map(c=>c.source.start),[0,3]);assert.equal(first.state.selection,null);
 for(const shot of s.shots)await page.click(`[data-shot][value="${shot.objectId}"]`);await page.fill('#plan-name','浏览器方案乙');await page.click('#create-plan');await page.wait("document.querySelector('#status').textContent.includes('方案已建立')");await page.fill('#shots textarea','第二方案远景。');await page.click('#save');await page.wait("document.querySelector('#status').textContent.includes('提案版本已保存')");const secondId=await page.evaluate("document.querySelector('#plan').value");assert.notEqual(secondId,firstId);
 await choose(page,'#plan',firstId);await choose(page,'#compare',s.plan(secondId).state.head);assert.ok((await page.evaluate("document.querySelector('#right').textContent")).includes('第二方案远景'));
 await choose(page,'#compare',s.plan(firstId).state.head);await page.click('#retain');
 for(const button of ['approve','adopt']){await page.click('#'+button);await page.wait("document.querySelector('#review').open");const code=await page.evaluate("document.querySelector('#challenge').textContent");await page.fill('#answer',code);await page.click('#confirm');await page.wait("!document.querySelector('#review').open");}
 const adopted=s.plan(firstId).state.selection;assert.equal(adopted,first.state.head);assert.equal(s.plan(secondId).state.selection,null);
 await page.click('#delegate');await page.wait("document.querySelector('#status').textContent.includes('控制 / 任务')");await page.click('#authorize');await page.wait("document.querySelector('#authorization').options.length===1");await page.click('#agent-start');
 await new Promise(r=>setTimeout(r,1600));await page.click('#refresh');await page.wait("document.querySelector('#runs').textContent.includes('completed')");assert.equal(s.plan(firstId).versions.length,2);assert.equal(s.plan(firstId).state.selection,adopted);
 if(screens)writeFileSync(join(screens,(serial?'serial':'short')+'.png'),await page.screenshot(),{flag:'wx'});
 await page.close();await host.close();host=await startWorkspace({root:s.root,policy});runningHost=host;page=await chrome.page(host.url.replace('/#','/av#'));await page.wait("document.querySelector('#status').textContent.includes('选择准确')");await choose(page,'#plan',firstId);assert.ok((await page.evaluate("document.querySelector('#selection').textContent")).includes(adopted));await page.fill('#shots textarea','重开后继续人工返修');await page.click('#save');await page.wait("document.querySelector('#status').textContent.includes('提案版本已保存')");assert.equal(s.plan(firstId).versions.length,3);assert.equal(s.plan(firstId).state.selection,adopted);
 scenarios.push({serial,episodeCount:s.query('episodes').length,firstId,secondId,versions:3,adopted,sourceStarts:[0,3],mockCandidateSeparated:true,reopenedAndContinued:true});await page.close();await host.close();runningHost=null;
}assert.deepEqual(chrome.errors,[]);console.log(JSON.stringify({passed:true,scenarios,browser:chrome.version},null,2));}catch(e){console.log(JSON.stringify({passed:false,scenarios,error:{message:e.message,stack:e.stack}},null,2));process.exitCode=1;}finally{if(runningHost)await runningHost.close();await chrome.close();cleanup.reverse().forEach(f=>f());}
