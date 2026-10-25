import {saveVersion,forkVersion,openAssistantPanel,closeAssistantPanel} from './ui-actions.mjs';
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync,readdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {setup} from '../../../tests/p0b-support.mjs';
import {Core} from '../../../src/core.mjs';
import {hash} from '../../../src/contracts.mjs';
import {startWorkspace} from '../../../src/workspace.mjs';
import {browser} from '../../../tests/browser-driver.mjs';
import {cachedConfiguration,syntheticExecutors} from './fixtures.mjs';

const out=resolve(process.argv[2]??'');if(!process.argv[2])throw Error('fresh output directory required');mkdirSync(out);mkdirSync('tmp/u2/lifecycle',{recursive:true});
const cleanup=[],s=setup({after:f=>cleanup.push(f)},resolve('tmp/u2/lifecycle')),actions=['edit','organize','createWriting','approveRevision','adoptRevision','controlAgent','executeAgent'];
const policy={actorIds:s.members.map(m=>m.actorId),projects:[{projectId:s.projectId,branchId:s.branch,members:s.members,access:s.members.map(m=>({actorId:m.actorId,actions}))}]};
const a=s.core.execute(s.command('createDocument',{name:'甲文稿',purpose:'script',episodeId:null})),b=s.core.execute(s.command('createDocument',{name:'乙文稿',purpose:'reference',episodeId:null}));
const first=s.revision(a.objectId,'两位成员共同看到的初始准确版本');s.revision(b.objectId,'第二对象资料');
const runtime=cachedConfiguration(join(s.root,'client-stage')),executors=syntheticExecutors({delayMs:10000});
const files=['src','web','tests'].flatMap(d=>readdirSync(d).filter(f=>/\.(mjs|js|html|css)$/.test(f)).map(f=>d+'/'+f)).concat(['docs/evidence/u2/lifecycle.mjs','docs/evidence/u2/fixtures.mjs','docs/evidence/u2/ui-actions.mjs']);
const report={schema:'u2-lifecycle/v1',newModelCalls:0,catalogSource:'local account cache without network refresh',sourceSha256:Object.fromEntries(files.map(f=>[f,hash(readFileSync(f))])),gates:{}};
let host,chrome,otherChrome,page,other;
const wait=(p,expression)=>p.wait(`(()=>{try{return Boolean(${expression});}catch(e){if(e instanceof TypeError)return false;throw e;}})()`);
const ready=(p,objectId)=>wait(p,"document.body?.dataset.status==='ready' && !!document.querySelector('#assistant-instruction')"+(objectId?' && !!document.querySelector("#studio-editor") && new URLSearchParams(location.search).get("object")==='+JSON.stringify(objectId)+' && document.querySelector("#assistant-document").textContent==='+JSON.stringify('当前文稿 · '+s.query('document',{objectId}).name):''));
const freshDocument=async(p,action,objectId)=>{await p.evaluate('window.__u2LeavingDocument=true');p.acceptNextBeforeUnload();await action();await wait(p,'window.__u2LeavingDocument!==true');await ready(p,objectId);};
const select=(p,selector,value)=>p.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
const urlFor=(session,object=a.objectId)=>{const url=new URL(session.url);url.pathname='/studio';url.search=new URLSearchParams({project:s.projectId,object,panel:'script'}).toString();return url.href;};
const snap=async name=>writeFileSync(join(out,name+'.png'),await page.screenshot(),{flag:'wx'});
const openDocument=async id=>{const scope=await page.evaluate("Array.from(document.querySelector('#episode-select').options).some(o=>o.value==='all')?'all':'project'");if(await page.evaluate("document.querySelector('#episode-select').value")!==scope){await select(page,'#episode-select',scope);await wait(page,'new URLSearchParams(location.search).get("episode")==='+JSON.stringify(scope));await ready(page);}await wait(page,'!!document.querySelector('+JSON.stringify('[data-object-id="'+id+'"]')+')');await page.click('[data-object-id="'+id+'"]');await ready(page,id);};
try{
  const accounts=await runtime.catalog();assert.ok(accounts.every(a=>a.available));
  host=await startWorkspace({root:s.root,policy,writingRuntime:runtime,...executors});chrome=await browser();otherChrome=await browser();
  page=await chrome.page(urlFor(host.sessions[0]));other=await otherChrome.page(urlFor(host.sessions[1]));await ready(page,a.objectId);await ready(other,a.objectId);
  await page.click('#assistant-mode-discussion');await page.fill('#assistant-instruction','甲对象的未发送讨论，只属于甲对象');await openDocument(b.objectId);assert.equal(await page.evaluate("document.querySelector('#assistant-instruction').value"),'');
  await page.fill('#assistant-instruction','乙对象的未发送讨论，不能被甲覆盖');await openDocument(a.objectId);assert.equal(await page.evaluate("document.querySelector('#assistant-instruction').value"),'甲对象的未发送讨论，只属于甲对象');
  await openDocument(b.objectId);await freshDocument(page,()=>page.cdp('Page.reload',{ignoreCache:true}),b.objectId);assert.equal(await page.evaluate("document.querySelector('#assistant-instruction').value"),'乙对象的未发送讨论，不能被甲覆盖');
  await page.click('#assistant-mode-writing');await page.fill('#assistant-instruction','乙对象独立的写作要求');await page.click('#assistant-mode-discussion');assert.equal(await page.evaluate("document.querySelector('#assistant-instruction').value"),'乙对象的未发送讨论，不能被甲覆盖');report.gates.unsentInstructionsObjectModeAndReloadIsolation=true;
  await openDocument(a.objectId);await page.click('#studio-mode-edit');await other.click('#studio-mode-edit');
  const ownText='成员甲完整冲突正文，不能被乙新稿覆盖。🙂';
  // HEAD_CONFLICT requires an acknowledged member draft before the shared head
  // advances; a first save against an already-stale head is DRAFT_BASE_CONFLICT.
  await page.fill('#studio-editor',ownText);await page.click('#studio-save-draft');await wait(page,"document.querySelector('#studio-save-state').dataset.state==='saved'");
  const otherText='成员乙先保存的正式历史';await other.fill('#studio-editor',otherText);await saveVersion(other);await wait(other,'document.querySelector("#studio-right-revision").value!=='+JSON.stringify(first.revisionId));
  const concurrentHead=s.query('branchObject',{branchId:s.branch,objectId:a.objectId}).head;
  await saveVersion(page);await wait(page,"document.querySelector('#studio-notice').textContent.includes('共同版本已经变化')");
  assert.equal(s.query('branchObject',{branchId:s.branch,objectId:a.objectId}).head,concurrentHead);
  const session=s.core.openReviewSession(s.projectId,s.members[0].actorId),memberDoc=s.core.queryForMember({projectId:s.projectId,type:'workspaceDocument',objectId:a.objectId,branchId:s.branch},session),conflict=memberDoc.conflicts.find(c=>c.text===ownText);assert.ok(conflict);
  await page.click('#refresh-studio');await ready(page,a.objectId);await wait(page,'!!document.querySelector('+JSON.stringify('[data-conflict="'+conflict.recoveryId+'"]')+')');await page.click('#studio-mode-edit');assert.equal(await page.evaluate("document.querySelector('#studio-editor').value"),ownText);
  await page.evaluate(`document.querySelector('[data-conflict="${conflict.recoveryId}"]').open=true`);await page.click('#studio-conflict-fork-'+conflict.recoveryId);await wait(page,"document.querySelector('#studio-direction').options.length===2");assert.equal(await page.evaluate("document.querySelector('#studio-editor').value"),ownText);
  const forkBranch=await page.evaluate("document.querySelector('#studio-direction').value");await page.click('#studio-save-draft');await wait(page,"document.querySelector('#studio-save-state').dataset.state==='saved'");
  const forkDoc=s.core.queryForMember({projectId:s.projectId,type:'workspaceDocument',objectId:a.objectId,branchId:s.branch},session);assert.equal(forkDoc.directions.find(d=>d.branchId===forkBranch).draft.text,ownText);assert.equal(s.query('branchObject',{branchId:s.branch,objectId:a.objectId}).head,concurrentHead);await snap('member-conflict-preserved');report.gates.twoMemberConflictFullTextExplicitFork=true;
  await select(page,'#studio-direction',s.branch);await ready(page,a.objectId);await wait(page,'new URLSearchParams(location.search).get("direction")==='+JSON.stringify(s.branch));
  await page.click('#studio-new-episode');await page.fill('#studio-episode-dialog-form [name=name]','新增的局部分集');await page.fill('#studio-episode-dialog-form [name=position]','12');await page.click('#studio-episode-dialog-submit');await wait(page,"!document.querySelector('#studio-episode-dialog') && document.body.dataset.status==='ready' && document.querySelector('#episode-select').selectedOptions[0]?.textContent.includes('新增的局部分集')");
  const episode=s.query('episodes').find(e=>e.name==='新增的局部分集');assert.equal(episode.position,12);
  await page.click('#studio-new-document');await page.fill('#studio-document-dialog-form [name=name]','新建文字资料');await select(page,'#studio-document-dialog-form [name=purpose]','reference');await page.click('#studio-document-dialog-submit');await wait(page,"!document.querySelector('#studio-document-dialog') && document.querySelector('#assistant-document')?.textContent==='当前文稿 · 新建文字资料'");
  const created=s.query('documents').find(d=>d.name==='新建文字资料');assert.equal(created.episodeId,episode.objectId);await ready(page,created.objectId);
  await page.click('#studio-organize');await select(page,'#studio-organization-dialog-form [name=purpose]','setting');await select(page,'#studio-organization-dialog-form [name=episodeId]','');
  await page.fill('[data-episode-order="'+episode.objectId+'"]','21');await page.evaluate(`document.querySelector('[data-episode-order="${episode.objectId}"]').parentElement.querySelector('button').click()`);await wait(page,"document.querySelector('#studio-notice').textContent.includes('分集顺序已保存')");
  await page.click('#studio-organization-dialog-submit');await wait(page,"!document.querySelector('#studio-organization-dialog') && new URLSearchParams(location.search).get('episode')==='project' && new URLSearchParams(location.search).get('panel')==='outline'");await ready(page,created.objectId);assert.equal(s.query('document',{objectId:created.objectId}).purpose,'setting');assert.equal(s.query('document',{objectId:created.objectId}).episodeId,null);assert.equal(s.query('episode',{objectId:episode.objectId}).position,21);report.gates.createEpisodeDocumentAndOrganization=true;
  await openDocument(b.objectId);await page.click('#assistant-mode-discussion');await openAssistantPanel(page,'configuration');
  const account=accounts[0],model=account.models[0];await select(page,'#assistant-account',account.id);await select(page,'#assistant-model',model.model);await select(page,'#assistant-effort',model.defaultEffort);
  await page.fill('#assistant-instruction','宿主中断前明确发出的合成讨论');await page.click('#assistant-send');await wait(page,"!!document.querySelector('#assistant-transcript [data-turn-status=running]')");
  const oldOrigin=new URL(host.url).origin,selection=await page.evaluate("document.querySelector('#assistant-thread').value"),starts=executors.discussionStarts.length;
  await host.close();host=await startWorkspace({root:s.root,policy,writingRuntime:runtime,...executors,listenPort:Number(new URL(oldOrigin).port)});
  await freshDocument(page,()=>page.cdp('Page.navigate',{url:urlFor(host.sessions[0],b.objectId)}),b.objectId);await wait(page,"!!document.querySelector('#assistant-transcript [data-turn-status=unknown]')");assert.equal(executors.discussionStarts.length,starts);
  assert.equal(await page.evaluate("document.querySelector('#assistant-thread').value"),selection);await page.click('#assistant-recover-discussion');await wait(page,"document.querySelector('#assistant-transcript').textContent.includes('U2 合成讨论')");assert.equal(executors.discussionStarts.length,starts);assert.equal(executors.recovered.length,1);report.gates.interruptedDiscussionReadbackWithoutResend=true;
  await otherChrome.close();otherChrome=null;await host.close();host=await startWorkspace({root:s.root,policy,sessionLifetimeMs:5000,listenPort:Number(new URL(oldOrigin).port)});
  const hold=await page.cdp('Page.addScriptToEvaluateOnNewDocument',{source:`(()=>{
    const send=window.fetch.bind(window);let hold=true,release;window.__u2HeldDraft=null;window.__u2ExpiredObservation=null;
    window.__u2ReleaseDraft=()=>{hold=false;release?.();};
    window.fetch=async(path,options)=>{const body=JSON.parse(options?.body??'{}');
      if(body.method==='saveDraft'&&hold){window.__u2HeldDraft=body.input;await new Promise(r=>{release=r;});}
      const response=await send(path,options);
      if(body.method==='inspectSession'){const data=await response.clone().json();const expired=data.result?.projects.find(p=>p.expired);if(expired)window.__u2ExpiredObservation={expiresAt:expired.expiresAt,observedAt:Date.now()};}
      return response;
    };
  })();`});
  await freshDocument(page,()=>page.cdp('Page.navigate',{url:urlFor(host.sessions[0],b.objectId)}),b.objectId);await page.click('#studio-mode-edit');
  const unsent='身份到期时本页的未确认输入，重新进入后应原样保留。';
  // Enter through an enabled editor first. Hold only the save at the local
  // transport boundary while the real server session reaches its expiry.
  await wait(page,"!document.querySelector('#studio-editor').disabled && !document.querySelector('#studio-editor').readOnly");await page.fill('#studio-editor',unsent);
  const enteredAt=await page.evaluate('Date.now()');assert.equal(await page.evaluate("document.querySelector('#studio-editor').value"),unsent);
  await wait(page,'window.__u2HeldDraft?.text==='+JSON.stringify(unsent));await wait(page,"!!window.__u2ExpiredObservation && !document.querySelector('#studio-expired').hidden");
  const expiry=await page.evaluate('window.__u2ExpiredObservation');assert.ok(enteredAt<expiry.expiresAt);assert.ok(expiry.observedAt>=expiry.expiresAt);report.expiry={enteredAt,...expiry};
  await page.evaluate('window.__u2ReleaseDraft()');await wait(page,"document.querySelector('#studio-save-state').dataset.state==='unconfirmed'");
  assert.equal(await page.evaluate("document.querySelector('#studio-editor').value"),unsent);await snap('natural-expiry-buffer');
  await page.cdp('Page.removeScriptToEvaluateOnNewDocument',{identifier:hold.identifier});
  await freshDocument(page,()=>page.cdp('Page.navigate',{url:urlFor(host.reenterConnected(s.members[0].actorId),b.objectId)}),b.objectId);assert.equal(await page.evaluate("document.querySelector('#studio-editor').value"),unsent);
  await page.click('#studio-save-draft');await wait(page,"document.querySelector('#studio-save-state').dataset.state==='saved'");report.gates.naturalExpiryTrustedReentryPreservesInput=true;
  report.chrome=chrome.version.product;assert.deepEqual(chrome.errors,[]);report.ok=true;
}catch(error){report.ok=false;report.error={message:error.message,stack:error.stack};report.browserErrors=chrome?.errors;if(page)await snap('failure').catch(()=>{});process.exitCode=1;}
finally{await otherChrome?.close();await chrome?.close();await host?.close();report.targetUnchanged=files.every(f=>hash(readFileSync(f))===report.sourceSha256[f]);if(!report.targetUnchanged){report.ok=false;process.exitCode=1;}writeFileSync(join(out,'results.json'),JSON.stringify(report,null,2),{flag:'wx'});for(const f of cleanup.reverse())await f();console.log(JSON.stringify({ok:report.ok,gates:report.gates,error:report.error?.message,out}));}
