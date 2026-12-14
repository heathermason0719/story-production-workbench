import {fillStudioEditor,saveVersion,forkVersion,openAssistantPanel} from './ui-actions.mjs';
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {browser} from '../../../tests/browser-driver.mjs';

export async function exerciseRestoredStudio({url,projectId,objectId,branchId,head,draftText,threads},screenshots){
  const chrome=await browser();let page;
  try{
    const origin=new URL(url).origin,target=new URL(url);target.pathname='/studio';target.search=new URLSearchParams({project:projectId,object:objectId,panel:'script'}).toString();page=await chrome.page(target.href);
    const wait=expression=>page.wait(`(()=>{try{return Boolean(${expression});}catch(e){if(e instanceof TypeError)return false;throw e;}})()`);
    const select=async(selector,value)=>page.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await wait("document.body?.dataset.status==='ready' && document.querySelector('#studio-editor')");
    await wait("document.querySelector('#studio-editor .tiptap')||document.querySelector('#studio-editor')?.tagName==='TEXTAREA'");
    const readDocument=()=>page.evaluate(`(async()=>{const r=await fetch('/api/v1',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({version:'workbench/writing/v1',method:'readDocument',input:{projectId:${JSON.stringify(projectId)},objectId:${JSON.stringify(objectId)}}})}),d=await r.json();if(!d.ok)throw Error(d.error.code);return d.result;})()`);
    assert.equal((await readDocument()).directions.find(d=>d.branchId===branchId).draft.text,draftText);
    const visible=await page.evaluate("document.querySelector('#studio-editor .tiptap')?.textContent??document.querySelector('#studio-editor').value");assert.ok(visible.includes(draftText.trim().split(/\r?\n/)[0].replace(/^#{1,6}\s*/,'')));
    if(await page.evaluate("document.querySelector('#studio-columns').classList.contains('studio-columns-agent-hidden')"))await page.click('#toggle-agent');
    if(await page.evaluate("!!document.querySelector('#assistant-mode-discussion').getClientRects().length"))await page.click('#assistant-mode-discussion');
    await wait("document.querySelector('#assistant-account').options.length>1");
    for(const record of threads){
      await openAssistantPanel(page,'history');
      // A restored film has no provider configuration. Reading its discussion
      // must work straight from history without trying to reconnect an account.
      if(await page.evaluate("!!document.querySelector('#assistant-history-filter')"))await select('#assistant-history-filter',record.thread.selection.accountId);
      const item='.studio-history-item[data-thread-id="'+record.thread.threadId+'"]';
      await wait('document.querySelector('+JSON.stringify(item)+')?.getClientRects().length');
      await page.click(item);
      await wait("document.querySelector('#assistant-history').hidden&&document.querySelector('#assistant-thread').value==="+JSON.stringify(record.thread.threadId));
      await wait('document.querySelectorAll("#assistant-transcript [data-turn-id]").length==='+record.turns.length);
      // The full stored replies are byte-checked independently by restore.mjs.
      // Markdown closes its final paragraph with a rendered newline.
      const replies=await page.evaluate("[...document.querySelectorAll('#assistant-transcript [data-assistant-text]')].map(n=>({id:n.dataset.assistantText,text:n.textContent.trimEnd()}))");const expected=record.turns.filter(t=>t.assistantText);assert.deepEqual(replies.map(r=>r.id),expected.map(t=>t.turnId));for(const [i,turn]of expected.entries())assert.ok(replies[i].text.includes(turn.assistantText.split('\n')[0].replace(/^#{1,6}\s*/,'')));
      for(const turn of record.turns.filter(t=>t.snapshot.replyReference)){const ref=turn.snapshot.replyReference;assert.equal(await page.evaluate('document.querySelector('+JSON.stringify('[data-reply-source="'+ref.turnId+'"]')+').textContent'),ref.text);}
    }
    assert.equal(await page.evaluate("document.querySelector('#assistant-send').disabled"),true);
    writeFileSync(join(screenshots,'restored-discussion.png'),await page.screenshot(),{flag:'wx'});
    if(await page.evaluate("document.querySelector('.studio-editor-more')?.open===false"))await page.click('.studio-editor-more>summary');
    await page.click('#studio-mode-compare');await wait("document.querySelector('#studio-right-revision')?.getClientRects().length");await select('#studio-right-revision',head);await forkVersion(page);
    await wait('document.querySelector("#studio-direction").value!=='+JSON.stringify(branchId));
    const directionId=await page.evaluate("document.querySelector('#studio-direction').value");
    const typedText='恢复后从准确候选另写。\n'+draftText+'\n这次由成员显式保存并独立审阅。';
    await fillStudioEditor(page,typedText);await saveVersion(page);await wait('!!document.querySelector("#studio-right-revision")?.value && document.querySelector("#studio-right-revision").value!=='+JSON.stringify(head));
    const revisionId=await page.evaluate("document.querySelector('#studio-right-revision').value");assert.notEqual(revisionId,head);const text=(await readDocument()).revisions.find(r=>r.revisionId===revisionId).content.text;assert.ok(text.startsWith('恢复后从准确候选另写。'));assert.ok(text.endsWith('这次由成员显式保存并独立审阅。'));assert.ok(text.includes(draftText.trim().split(/\r?\n/).at(-1)));const semanticLines=value=>value.replace(/\r\n/g,'\n').split('\n').filter(line=>line.trim()).join('\n');assert.equal(semanticLines(text),semanticLines(typedText),'rich editor preserves every nonblank Markdown line in restored human edit');
    if(await page.evaluate("document.querySelector('.studio-editor-more')?.open===false"))await page.click('.studio-editor-more>summary');
    await page.click('#studio-mode-compare');await wait("document.querySelector('#studio-right-revision')?.getClientRects().length");await page.click('#studio-retain-inputs');
    for(const action of ['approveRevision','adoptRevision']){
      await page.click('#studio-'+action);await wait("document.querySelector('#studio-review-dialog')?.open");await page.click('#studio-confirm-review');await wait("!document.querySelector('#studio-review-dialog')?.open && document.querySelector('#studio-approveRevision')?.disabled===false");
    }
    writeFileSync(join(screenshots,'restored-edit-review.png'),await page.screenshot(),{flag:'wx'});
    const old=await chrome.page(origin+'/write');
    await old.wait("document.body?.dataset.ready==='true' && !!document.querySelector('#editor')");
    await old.evaluate(`(()=>{const e=document.querySelector('#project-select');e.value=${JSON.stringify(projectId)};e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await old.click('[data-document="'+objectId+'"]');
    await old.wait('!document.querySelector("#direction").disabled && !!document.querySelector('+JSON.stringify('#direction option[value="'+directionId+'"]')+')');
    await old.evaluate(`(()=>{const e=document.querySelector('#direction');e.value=${JSON.stringify(directionId)};e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await old.wait('document.querySelector("#direction")?.value==='+JSON.stringify(directionId)+' && !document.querySelector("#direction").disabled && document.querySelector("#editor").value==='+JSON.stringify(text));
    assert.equal(await old.evaluate("document.querySelector('#editor').value"),text);
    assert.equal(await old.evaluate("document.querySelector('#start-writing').disabled"),true);
    writeFileSync(join(screenshots,'old-write-same-restored-facts.png'),await old.screenshot(),{flag:'wx'});
    assert.deepEqual(chrome.errors,[]);return {revisionId,directionId,text,discussionTurns:threads.reduce((n,t)=>n+t.turns.length,0),oldWriteAgrees:true};
  }catch(error){if(page)writeFileSync(join(screenshots,'failure.png'),await page.screenshot().catch(()=>Buffer.alloc(0)),{flag:'wx'});throw error;}
  finally{await chrome.close();}
}
