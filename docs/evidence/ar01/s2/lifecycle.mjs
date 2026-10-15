import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,writeFileSync,readFileSync,readdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {hash} from '../../../../src/contracts.mjs';
import {Core} from '../../../../src/core.mjs';
import {startWriterHost} from '../../../../src/writer-host.mjs';
import {nativeRequest,launchWriter} from '../../../../src/writer-launcher.mjs';
import {browser} from '../../../../tests/browser-driver.mjs';
const out=resolve(process.argv[2]??'');if(!process.argv[2])throw Error('new result directory required');mkdirSync(out);
mkdirSync('tmp/ar01',{recursive:true});const directory=mkdtempSync(resolve('tmp/ar01/life-'));
const files=['src','web','tests'].flatMap(d=>readdirSync(d).filter(f=>/\.(mjs|js|html|css)$/.test(f)).map(f=>d+'/'+f));
const sourceSha256=Object.fromEntries(files.map(f=>[f,hash(readFileSync(f))]));
const report={schema:'ar01-lifecycle/v1',syntheticOnly:true,realProviderCalls:0,sourceSha256,gates:{}};
let host,chrome,page,native=false;
const snap=async name=>writeFileSync(join(out,name+'.png'),await page.screenshot());
const reload=async()=>{await page.evaluate("document.body.dataset.ready='reloading'");await page.cdp('Page.reload',{ignoreCache:true});await page.wait("document.body.dataset.ready==='true'");};
const lose=method=>page.evaluate(`window.dropNext=${JSON.stringify(method)}`);
try{
  host=await startWriterHost({directory,sessionLifetimeMs:5000});chrome=await browser();page=await chrome.page((await nativeRequest(host.path,'open')).url);await page.wait("document.body.dataset.ready==='true'");
  await page.cdp('Page.addScriptToEvaluateOnNewDocument',{source:"(()=>{const original=window.fetch.bind(window);window.fetch=async(...a)=>{const r=await original(...a);if(window.dropNext&&a[0]==='/api/v1'&&JSON.parse(a[1].body).method===window.dropNext){window.dropNext=null;await r.clone().text();throw Error('synthetic response loss after commit');}return r;};})()"});await reload();
  await page.click('#new-project');await page.fill('#project-form [name=name]','恢复合成作品');await page.fill('#project-form [name=idea]','合成想法：灯塔里的旧信。');await lose('createProject');await page.click('#create-project');await page.wait("document.querySelector('#notice').classList.contains('error')");
  const createdKey=await page.evaluate("Object.entries(localStorage).find(([k])=>k.endsWith('/request/project'))[1]");
  const initialExpiry=await page.evaluate("fetch('/api/v1',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({version:'workbench/writing/v1',method:'inspectSession',input:{}})}).then(r=>r.json()).then(x=>x.result.authorityExpiresAt)");
  await new Promise(r=>setTimeout(r,Math.max(0,initialExpiry-Date.now()+50)));await page.click('#create-project');await page.wait("document.querySelector('#notice').textContent.includes('到期')");
  assert.equal(await page.evaluate("Object.entries(localStorage).find(([k])=>k.endsWith('/request/project'))?.[1]??null"),createdKey,'Expiry must retain the original uncertain create request');
  await nativeRequest(host.path,'open');await page.click('#create-project');await page.wait("!document.querySelector('#editor-panel').hidden && !document.querySelector('#save-draft').disabled");
  assert.equal(await page.evaluate("document.querySelector('#project-select').options.length"),2);report.gates.lostCreateThenExpiryKeepsOriginalProject=true;
  const core=new Core(host.root),projectId=await page.evaluate("document.querySelector('#project-select').value"),targetId=core.query({projectId,type:'documents'}).find(d=>d.name==='大纲').objectId,branchId=core.query({projectId,type:'branches'})[0].branchId;
  const query=()=>core.query({projectId,type:'revisions',objectId:targetId});
  await lose('saveDraft');await page.fill('#editor','未确认响应，原命令仍是这一段。🙂');await page.click('#save-draft');await page.wait("document.querySelector('#notice').classList.contains('error')");
  assert.equal(query().length,0);await page.acceptNextBeforeUnload();await reload();assert.equal(await page.evaluate("document.querySelector('#editor').value"),'未确认响应，原命令仍是这一段。🙂');
  await page.click('#save-draft');await page.wait("document.querySelector('#save-state').textContent==='草稿已在本机保存'");
  const member=host.owner.actorId,raw=core.query({projectId,type:'workspaceDocument',branchId,objectId:targetId});assert.equal(raw.directions[0].draft.version,1);report.gates.lostAutosaveReplaysExactOriginal=true;
  await lose('retainVersion');await page.click('#retain-version');await page.wait("document.querySelector('#notice').classList.contains('error')");assert.equal(query().length,1);
  await reload();await page.click('#retain-version');await page.wait("document.querySelector('#notice').textContent.includes('版本已留存')");assert.equal(query().length,1);report.gates.lostRetainDoesNotDuplicate=true;
  await page.click('#tab-compare');await page.click('#approve-version');await page.wait("document.querySelector('#review-dialog').open");await lose('answerReview');await page.click('#confirm-review');await page.wait("document.querySelector('#notice').classList.contains('error')");
  await reload();assert.equal(core.query({projectId,type:'reviewHistory',branchId,objectId:targetId}).length,1);assert.match(await page.evaluate("document.querySelector('#notice').textContent"),/上次的决定已落账/);report.gates.lostHumanDecisionQueriesOriginal=true;
  await page.click('#adopt-version');await page.wait("document.querySelector('#review-dialog').open");await page.click('#cancel-review');await page.wait("!document.querySelector('#review-dialog').open && !document.querySelector('#adopt-version').disabled");
  assert.equal(core.query({projectId,type:'branchObject',branchId,objectId:targetId}).selection,null);report.gates.declinedAdoptionNotRepeated=true;
  // Explicitly expire this short synthetic member session; browser has no mint endpoint.
  const expiry=await page.evaluate("fetch('/api/v1',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({version:'workbench/writing/v1',method:'inspectSession',input:{}})}).then(r=>r.json()).then(x=>x.result.projects[0].expiresAt)");
  await new Promise(r=>setTimeout(r,Math.max(0,expiry-Date.now()+50)));await page.click('#tab-write');await page.fill('#editor','成员已到期时仍在本页写下的未确认文字。');await page.click('#save-draft');await page.wait("!document.querySelector('#expired').hidden");
  assert.equal(core.query({projectId,type:'workspaceDocument',branchId,objectId:targetId}).directions[0].draft.text,'未确认响应，原命令仍是这一段。🙂');await snap('expired-buffer');
  await nativeRequest(host.path,'open');await page.click('#retry-session');await page.wait("document.querySelector('#save-state').textContent==='草稿已在本机保存'");
  assert.equal(core.query({projectId,type:'workspaceDocument',branchId,objectId:targetId}).directions[0].draft.text,'成员已到期时仍在本页写下的未确认文字。');report.gates.expiredUnsentBufferNativeReentry=true;
  await page.close();await host.close();host=null;
  // The ordinary launcher, not a test-only process path, survives a killed host.
  let entry=await launchWriter({directory,open:false});native=true;page=await chrome.page(entry.url);await page.wait("document.body.dataset.ready==='true'");
  assert.equal(await page.evaluate("document.querySelector('#editor').value"),'成员已到期时仍在本页写下的未确认文字。');
  const pid=Number(readFileSync(join(directory,'private','host.pid'),'utf8'));process.kill(pid,'SIGKILL');await new Promise(r=>setTimeout(r,200));
  await page.fill('#editor','宿主停止时留在本页的草稿，稍后续存。');await page.click('#save-draft');await page.wait("document.querySelector('#notice').classList.contains('error')");await page.acceptNextBeforeUnload();await page.close();
  entry=await launchWriter({directory,open:false});page=await chrome.page(entry.url);await page.wait("document.body.dataset.ready==='true'");
  assert.equal(await page.evaluate("document.querySelector('#editor').value"),'宿主停止时留在本页的草稿，稍后续存。');await page.click('#save-draft');await page.wait("document.querySelector('#save-state').textContent==='草稿已在本机保存'");
  assert.equal(query().length,1);assert.equal(core.query({projectId,type:'reviewHistory',branchId,objectId:targetId}).length,1);assert.equal(core.query({projectId,type:'executionRuns'}).length,0);
  await snap('native-restarted-buffer');report.gates.killedHostReopensSameOriginOriginalIntents=true;report.gates.restartDoesNotLaunchCodex=true;
  assert.deepEqual(chrome.errors,[]);report.ok=true;
}catch(e){report.ok=false;report.error={message:e.message,stack:e.stack};report.browserErrors=chrome?.errors;if(page)await snap('failure').catch(()=>{});process.exitCode=1;}
finally{await chrome?.close();await host?.close();if(native)await launchWriter({directory,stop:true,open:false}).catch(()=>{});report.targetUnchanged=files.every(f=>hash(readFileSync(f))===sourceSha256[f]);writeFileSync(join(out,'results.json'),JSON.stringify(report,null,2),{flag:'wx'});console.log(JSON.stringify({ok:report.ok,gates:report.gates,error:report.error?.message??null,out}));}
