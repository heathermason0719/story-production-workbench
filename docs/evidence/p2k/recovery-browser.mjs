import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {browser} from '../../../tests/browser-driver.mjs';
import {fillStudioEditor,saveVersion} from '../u2/ui-actions.mjs';

// The restored service is OS-isolated. Chrome is an independent outer client,
// like the existing U2 recovery gates; no profile or credential is restored.
export async function exerciseRestoredCreation(e,screenshots,profileRoot){
 const chrome=await browser({profileRoot});let page;
 const wait=expression=>page.wait(`(()=>{try{return Boolean(${expression})}catch(e){if(e instanceof TypeError)return false;throw e}})()`);
 const select=(selector,value)=>page.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 const snap=async name=>{await page.cdp('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});await page.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');writeFileSync(join(screenshots,name+'.png'),await page.screenshot(),{flag:'wx'});};
 try{
  page=await chrome.page('about:blank');await page.cdp('Page.addScriptToEvaluateOnNewDocument',{source:`window.recoveryResponses=[];const recoveryFetch=window.fetch.bind(window);window.fetch=async(path,...rest)=>{const url=new URL(typeof path==='string'?path:path.url,location.href);if(url.origin!==location.origin)throw new TypeError('recovery external request denied');const response=await recoveryFetch(path,...rest);let payload;try{payload=JSON.parse(rest[0]?.body??'{}')}catch{}if(payload?.method)window.recoveryResponses.push({method:payload.method,input:payload.input,...await response.clone().json()});return response;};`});
  const target=new URL(e.url);target.pathname='/studio';target.search=new URLSearchParams({project:e.projectId,object:e.target.objectId,direction:e.target.branchId,panel:'script'});await page.cdp('Page.navigate',{url:target.href});
  await wait("document.body?.dataset.status==='ready'&&!!document.querySelector('#studio-editor')&&!!document.querySelector('#creation-toggle')");
  await page.click('#creation-toggle');await wait('document.querySelector("#creation-plan-select")?.value==='+JSON.stringify(e.planId)+'&&document.querySelectorAll("[data-creation-target]").length==='+e.targetCount);
  await snap('restored-plan');
  await page.click('#creation-read-'+e.target.id);await wait('document.body?.dataset.status==="ready"&&document.querySelector("#studio-right-revision")?.value==='+JSON.stringify(e.target.binding.revisionId));
  assert.equal(await page.evaluate("document.querySelector('#studio-mode-read').getAttribute('aria-selected')"),'true');
  // The child independently byte-checks every Revision. Here a real UI read
  // verifies the exact selected result is navigable through the original shell.
  assert.equal(await page.evaluate('document.querySelector("#studio-reader").textContent.includes('+JSON.stringify(e.target.revision.content.text.replace(/^#+\s*/,'').split('\n')[0])+')'),true);
  if(await page.evaluate("document.querySelector('#studio-creation-panel').hidden"))await page.click('#creation-toggle');
  await wait('!document.querySelector("#studio-creation-panel").hidden&&!!document.querySelector('+JSON.stringify('#creation-open-'+e.target.id)+')');await page.click('#creation-open-'+e.target.id);await wait("document.querySelector('#studio-mode-edit').getAttribute('aria-selected')==='true'&&!document.querySelector('#studio-retain-version').disabled");
  const text=e.target.revision.content.text+'\n\n隔离恢复后明确人工续写：保留本次准确来源，让人物完成新的选择。\n';
  await fillStudioEditor(page,text);await page.click('#studio-save-draft');await wait("document.querySelector('#studio-save-state').dataset.state==='saved'");
  const versionName='恢复后人工续稿 · '+e.format;await saveVersion(page,versionName);await wait('document.body?.dataset.status==="ready"&&document.querySelector("#studio-right-revision")?.value!=='+JSON.stringify(e.target.binding.revisionId)+'&&document.querySelector("#studio-right-revision")?.selectedOptions[0]?.textContent.includes('+JSON.stringify(versionName)+')&&!document.querySelector("#studio-retain-version").disabled');
  const revisionId=await page.evaluate("document.querySelector('#studio-right-revision').value"),directionId=await page.evaluate("document.querySelector('#studio-direction').value");
  if(await page.evaluate("document.querySelector('#studio-creation-panel').hidden"))await page.click('#creation-toggle');
  await page.click('#creation-attach-'+e.target.id);await wait("document.querySelector('#creation-attach-dialog')?.open");const value=await page.evaluate(`(()=>{const option=[...document.querySelector('#creation-attach-version').options].find(o=>o.textContent.includes(${JSON.stringify(versionName)}));if(!option)throw Error('saved recovery revision missing');return option.value;})()`);await select('#creation-attach-version',value);await page.click('#creation-attach-confirm');await wait('!document.querySelector("#creation-attach-dialog")&&window.recoveryResponses.some(r=>r.ok&&r.result?.revisionId==='+JSON.stringify(revisionId)+')');
  await page.click('#studio-mode-compare');await select('#studio-right-revision',revisionId);
  for(const action of ['approveRevision','adoptRevision']){if(!await page.evaluate("document.querySelector('#studio-retain-inputs').checked"))await page.click('#studio-retain-inputs');await page.click('#studio-'+action);await wait("document.querySelector('#studio-review-dialog')?.open");await page.click('#studio-confirm-review');await wait("!document.querySelector('#studio-review-dialog')&&!document.querySelector('#studio-approveRevision').disabled");}
  assert.equal(await page.evaluate("document.querySelector('#assistant-send').disabled"),true,'restored host has no execution runtime');await snap('continued-human-plan');assert.deepEqual(chrome.errors,[]);
  return {revisionId,directionId,text,versionName,targetId:e.target.id,planId:e.planId,originalPlanRead:true,exactResultRead:true,humanRetainAttachAndSeparateReview:true};
 }catch(error){if(page){writeFileSync(join(screenshots,'failure.png'),await page.screenshot().catch(()=>Buffer.alloc(0)),{flag:'wx'});writeFileSync(join(screenshots,'failure-body.txt'),await page.evaluate('document.body?.innerText').catch(()=>''),{flag:'wx'});writeFileSync(join(screenshots,'failure-api.json'),JSON.stringify(await page.evaluate('window.recoveryResponses').catch(()=>[]),null,2),{flag:'wx'});}throw error;}
 finally{await chrome.close();}
}
