import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {browser} from '../../../../tests/browser-driver.mjs';

// The browser is an external localhost client. The authority, restore and all
// fact assertions remain in the OS sandbox, with original roots/IP denied.
export async function exerciseRestoredWorkspace({url,projectId,documentId,episodeId,head,text},screenshots){
 const chrome=await browser();try{
  const origin=new URL(url).origin,page=await chrome.page(origin+'/write'+new URL(url).hash);await page.wait("document.body.dataset.ready==='true'");
  const select=async(selector,value)=>page.evaluate(`(()=>{const x=document.querySelector(${JSON.stringify(selector)});x.value=${JSON.stringify(value)};x.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await select('#project-select',projectId);await page.click(`[data-document="${documentId}"]`);await page.wait(`document.querySelector('#right-revision').value===${JSON.stringify(head)}`);
  assert.equal(await page.evaluate("document.querySelector('#editor').value"),text);assert.equal(await page.evaluate("document.querySelector('#start-writing').disabled"),true);
  const newText=text+'\n\n恢复工作区里的明确人工续写。';await page.fill('#editor',newText);await page.click('#retain-version');await page.wait("document.querySelector('#notice').textContent.includes('版本已留存')");
  const fromNew=await page.evaluate("document.querySelector('#right-revision').value");assert.notEqual(fromNew,head);
  await page.click('#tab-compare');await select('#left-revision',head);await page.click('#retain-inputs');
  for(const button of ['approve-version','adopt-version']){await page.click('#'+button);await page.wait("document.querySelector('#review-dialog').open");await page.click('#confirm-review');await page.wait("!document.querySelector('#review-dialog').open && !document.querySelector('#approve-version').disabled");}
  writeFileSync(join(screenshots,'new-approved.png'),await page.screenshot(),{flag:'wx'});
  const old=await chrome.page(origin+'/?'+new URLSearchParams({project:projectId,episode:episodeId??'project',object:documentId,revision:fromNew}));
  await old.wait(`document.querySelector('#right-revision')?.value===${JSON.stringify(fromNew)} && !document.querySelector('#editor').disabled`);
  assert.match(await old.evaluate("document.querySelector('#right-content').textContent"),/恢复工作区里的明确人工续写/);
  const oldText=newText+'\n旧界面继续同一文档。';await old.fill('#editor',oldText);await old.click('#save');await old.wait("document.querySelector('#message').textContent.includes('已保存版本')");
  const fromOld=await old.evaluate("document.querySelector('#right-revision').value");assert.notEqual(fromOld,fromNew);
  writeFileSync(join(screenshots,'old-read-and-save.png'),await old.screenshot(),{flag:'wx'});await old.close();
  await page.click('#refresh-document');await page.wait(`document.querySelector('#right-revision').value===${JSON.stringify(fromOld)}`);assert.match(await page.evaluate("document.querySelector('#right-content').textContent"),/旧界面继续同一文档/);
  assert.equal(await page.evaluate("document.querySelector('#start-writing').disabled"),true);assert.deepEqual(chrome.errors,[]);
  return {fromNew,fromOld,newText,oldText};
 }finally{await chrome.close();}
}
