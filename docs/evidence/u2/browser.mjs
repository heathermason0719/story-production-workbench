import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync,readdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {Core} from '../../../src/core.mjs';
import {hash,canonical} from '../../../src/contracts.mjs';
import {startWriterHost} from '../../../src/writer-host.mjs';
import {nativeRequest} from '../../../src/writer-launcher.mjs';
import {browser} from '../../../tests/browser-driver.mjs';
import {cachedConfiguration,syntheticExecutors} from './fixtures.mjs';

const out=resolve(process.argv[2]??'');if(!process.argv[2])throw Error('fresh output directory required');mkdirSync(out);
mkdirSync('tmp/u2/browser',{recursive:true});const directory=mkdtempSync(resolve('tmp/u2/browser/run-'));
const files=['src','web','tests'].flatMap(d=>readdirSync(d).filter(f=>/\.(mjs|js|html|css)$/.test(f)).map(f=>d+'/'+f)).concat(['docs/evidence/u2/browser.mjs','docs/evidence/u2/fixtures.mjs']);
const report={schema:'u2-browser/v1',newModelCalls:0,catalogSource:'current local account cache; network refresh not authorized',sourceSha256:Object.fromEntries(files.map(f=>[f,hash(readFileSync(f))])),gates:{},works:[]};
const runtime=cachedConfiguration(join(directory,'private/clients')),executors=syntheticExecutors();
const createHost=()=>startWriterHost({directory,writingRuntime:runtime,...executors});
let host,chrome,page;
const wait=expression=>page.wait(`(()=>{try{return Boolean(${expression});}catch(error){if(error instanceof TypeError)return false;throw error;}})()`);
const select=async(selector,value)=>page.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
const snap=async name=>writeFileSync(join(out,name+'.png'),await page.screenshot(),{flag:'wx'});
const ready=()=>wait("document.body?.dataset.status==='ready' && !!document.querySelector('#studio-editor')");
const choose=async accountId=>{
  await page.evaluate("document.querySelector('#assistant-configuration').open=true");await select('#assistant-account',accountId);
  const account=report.accounts.find(a=>a.id===accountId),model=account.models.find(m=>m.model===(accountId==='main'?'gpt-6-luna':'gpt-6.1-sol'))??account.models[0];
  await select('#assistant-model',model.model);await select('#assistant-effort',model.defaultEffort);
  return {accountId,model:model.model,reasoningEffort:model.defaultEffort};
};
try{
  report.accounts=await runtime.catalog();assert.ok(report.accounts.every(a=>a.available),JSON.stringify(report.accounts));
  host=await createHost();chrome=await browser();let url=new URL((await nativeRequest(host.path,'open')).url);url.pathname='/studio';page=await chrome.page(url.href);
  await wait("document.body?.dataset.status==='picker'");
  await page.cdp('Page.addScriptToEvaluateOnNewDocument',{source:`window.__u2Drop={};window.__u2Calls=[];const send=window.fetch.bind(window);window.fetch=async(path,options)=>{const body=JSON.parse(options?.body??'{}');if(body.method)window.__u2Calls.push({method:body.method,input:body.input});const result=await send(path,options);if(window.__u2Drop[body.method]){delete window.__u2Drop[body.method];throw new TypeError('synthetic accepted response lost');}return result;};`});
  await page.cdp('Page.reload',{ignoreCache:true});await wait("document.body?.dataset.status==='picker'");
  const core=new Core(host.root);
  for(const format of ['short','serial']){
    await page.click('#studio-new-project');await wait("document.querySelector('#studio-project-dialog').open");
    await page.fill('#studio-project-dialog-form [name=name]','U2 同名合成作品');await select('#studio-project-dialog-form [name=format]',format);
    if(format==='serial')await page.fill('#studio-project-dialog-form [name=episodeName]','第十二集');
    await page.fill('#studio-project-dialog-form [name=idea]','合成故事想法：修钟人在雨夜收到迟到的信。');await page.click('#studio-project-dialog-submit');await ready();
    const location=await page.evaluate('Object.fromEntries(new URLSearchParams(location.search))');
    const projectId=location.project,objectId=location.object??location.document,branchId=core.query({projectId,type:'branches'})[0].branchId;
    const query=(type,p={})=>core.query({projectId,type,...p}),scope={objectId,branchId};
    const memberCore=new Core(host.root,{members:[host.owner],confirm:()=>''}),memberSession=memberCore.openReviewSession(projectId,host.owner.actorId);
    const memberDraft=()=>memberCore.queryForMember({projectId,type:'workspaceDocument',...scope},memberSession).directions.find(d=>d.branchId===branchId).draft;
    assert.equal(query('episodes').length,format==='short'?0:1);assert.equal(query('branchObject',scope).head,null);
    await page.click('#studio-mode-edit');const text='U2 人工首稿 · '+format+'\n雨声遮住脚步，他把信留在旧钟下面。🙂\n这段正文必须保留。';
    await page.fill('#studio-editor',text);await page.click('#studio-save-draft');await wait("document.querySelector('#studio-save-state').dataset.state==='saved'");
    assert.equal(query('revisions',{objectId}).length,0);await page.click('#studio-retain-version');await wait("document.querySelector('#studio-right-revision').options.length===1");
    const first=await page.evaluate("document.querySelector('#studio-right-revision').value");assert.equal(query('revision',{revisionId:first}).content.text,text);
    await page.fill('#studio-editor',text+'\n第二次人工编辑，尚未采用。');
    if(format==='short')await page.evaluate('window.__u2Drop.retainVersion=true');
    await page.click('#studio-retain-version');
    if(format==='short'){
      await wait("document.querySelector('#studio-notice').textContent.includes('连接中断')");assert.equal(query('revisions',{objectId}).length,2);
      await page.click('#studio-retain-version');
    }
    await wait("document.querySelector('#studio-right-revision').options.length===2");
    const second=await page.evaluate("document.querySelector('#studio-right-revision').value");assert.notEqual(first,second);
    await page.click('#studio-mode-compare');await select('#studio-left-revision',first);await select('#studio-right-revision',second);
    assert.equal(await page.evaluate("[...document.querySelectorAll('#studio-left-content .studio-diff-line')].map(n=>n.textContent).join('\\n')"),text);
    await page.click('#studio-approveRevision');await wait("document.querySelector('#studio-review-dialog')?.open");await page.click('#studio-cancel-review');await wait("!document.querySelector('#studio-review-dialog')?.open");assert.equal(query('reviewHistory',scope).length,0);
    for(const action of ['approveRevision','adoptRevision']){
      await page.click('#studio-'+action);await wait("document.querySelector('#studio-review-dialog')?.open");await page.click('#studio-confirm-review');await wait("!document.querySelector('#studio-review-dialog')?.open && document.querySelector('#studio-approveRevision')?.disabled===false");
      assert.equal(query('branchObject',scope).selection,action==='adoptRevision'?second:null);
    }
    await select('#studio-left-revision',first);await snap(format+'-human-review');report.gates[format+'EditRetainCompareIndependentReview']=true;
    if(format==='short'){
      const retained=await page.evaluate("window.__u2Calls.filter(c=>c.method==='retainVersion').map(c=>c.input)");assert.deepEqual(retained[1],retained[2]);report.gates.lostRetainResponseUsesOriginalCommand=true;
      await select('#studio-right-revision',first);await page.click('#studio-fork-version');await wait("document.querySelector('#studio-direction').options.length===2");
      const direction=await page.evaluate("document.querySelector('#studio-direction').value");assert.notEqual(direction,branchId);assert.equal(await page.evaluate("document.querySelector('#studio-editor').value"),text);
      await page.click('#assistant-mode-writing');assert.equal(await page.evaluate("document.querySelector('#assistant-send').disabled"),true);
      await page.fill('#studio-editor','从准确第一稿另写，原写法和采用保持。');await page.click('#studio-retain-version');await wait("document.querySelector('#studio-right-revision').options.length===3");
      assert.equal(query('branchObject',scope).head,second);assert.equal(query('branchObject',scope).selection,second);
      await select('#studio-direction',branchId);await ready();await wait('document.querySelector("#studio-direction").value==='+JSON.stringify(branchId));report.gates.exactHistoryForkPreservesHomeAndWritingLimit=true;
    }
    await page.click('#studio-mode-edit');await page.fill('#studio-editor',text+'\n留在草稿的个人修改，Agent 不得覆盖。');await page.click('#studio-save-draft');await wait("document.querySelector('#studio-save-state').dataset.state==='saved'");
    const draftBefore=memberDraft();assert.ok(draftBefore.text.includes('留在草稿的个人修改'));
    await wait("document.querySelector('#assistant-account').options.length===3");await page.click('#assistant-mode-discussion');await choose('main');
    const revisionCount=query('revisions',{objectId}).length;
    await page.evaluate("document.querySelector('#assistant-materials-details').open=true");
    await wait('!!document.querySelector('+JSON.stringify('[data-material-document="'+objectId+'"]')+')');
    await page.evaluate(`(()=>{const c=document.querySelector('[data-material-document="${objectId}"]');c.checked=true;c.dispatchEvent(new Event('change',{bubbles:true}));})()`);await select('[data-material-revision="'+objectId+'"]',first);
    await page.fill('#assistant-instruction','第一轮：人物为什么保留这封信？');await page.click('#assistant-send');await wait("!document.querySelector('#assistant-account').disabled");
    await choose('alt');await wait("document.querySelector('#assistant-thread').value===''");
    assert.equal(await page.evaluate("document.querySelectorAll('#assistant-transcript [data-assistant-text]').length"),0);
    await choose('main');await wait("document.querySelector('#assistant-thread').options.length===2");
    const threadId=await page.evaluate("document.querySelector('#assistant-thread').options[1].value");await select('#assistant-thread',threadId);
    await wait("document.querySelector('#assistant-transcript').textContent.includes('U2 合成讨论') && document.querySelector('#assistant-transcript').textContent.includes('已完成')");
    await page.fill('#assistant-instruction','第二轮：请继续上一轮人物动机。');await page.click('#assistant-send');await wait("document.querySelectorAll('#assistant-transcript [data-assistant-text]').length===2 && document.querySelector('#assistant-transcript').textContent.includes('第 2 轮')");
    await choose('alt');await page.click('#assistant-new-discussion');await page.fill('#assistant-instruction','副账号独立讨论：换一个动机。');await page.click('#assistant-send');
    await wait("document.querySelector('#assistant-transcript').textContent.includes('U2 合成讨论 · alt')");
    assert.equal(await page.evaluate("document.querySelectorAll('#assistant-transcript [data-assistant-text]').length"),1);
    assert.equal(canonical(memberDraft()),canonical(draftBefore));assert.equal(query('revisions',{objectId}).length,revisionCount);assert.equal(query('branchObject',scope).selection,second);
    const references=executors.discussionStarts.filter(s=>s.snapshot.project.id===projectId);assert.equal(references.length,3);assert.ok(references.every(s=>s.snapshot.materials.length===1&&s.snapshot.materials[0].revisionId===first&&s.snapshot.materials[0].text===text));
    await snap(format+'-account-discussion');report.gates[format+'DiscussionContinuityAccountIsolationNoWorkMutation']=true;
    await page.click('#assistant-mode-writing');await choose('main');await page.evaluate("document.querySelector('#assistant-materials-details').open=true");
    await wait('!!document.querySelector('+JSON.stringify('[data-material-document="'+objectId+'"]')+')');
    await page.evaluate(`(()=>{const c=document.querySelector('[data-material-document="${objectId}"]');c.checked=true;c.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await select('[data-material-revision="'+objectId+'"]',second);
    await page.fill('#assistant-instruction','依据准确第二稿给出一个新候选，保留草稿。');
    if(format==='short')await page.evaluate('window.__u2Drop.startWriting=true');
    await page.click('#assistant-send');await wait("!document.querySelector('#assistant-account').disabled");await choose('alt');
    await wait("document.querySelector('#assistant-writing-status').textContent.includes('已交稿')");
    const run=query('executionRun',{runId:executors.starts.at(-1).runId}),provenance=run.workItems[0].attempts[0].runtime.delivery.provenance;
    assert.equal(provenance.configuration.accountId,'main');assert.equal(canonical(memberDraft()),canonical(draftBefore));assert.equal(query('branchObject',scope).selection,second);
    if(format==='short'){
      const count=executors.starts.length;assert.ok((await page.evaluate("document.querySelector('#assistant-pending-note').textContent")).includes('原请求'));
      await page.click('#assistant-send');await wait("document.querySelector('#studio-notice').textContent.includes('下一次明确点击')");assert.equal(executors.starts.length,count);
      assert.equal(await page.evaluate("document.querySelector('#assistant-pending-note').textContent"),'');report.gates.lostWritingStartReconcilesAndUnlocksNextExplicitRequest=true;
    }
    await page.click('[data-run-id="'+run.runId+'"]');await wait("document.querySelector('#studio-right-content').textContent.includes('U2 合成候选')");
    const candidate=await page.evaluate("document.querySelector('#studio-right-revision').value");assert.equal(query('revision',{revisionId:candidate}).author.kind,'tool');
    await snap(format+'-controlled-candidate');report.gates[format+'WritingIdentityCandidateAndDraftPreservation']=true;
    await page.click('#studio-mode-edit');await page.evaluate("document.body.dataset.status='reloading'");await page.cdp('Page.reload',{ignoreCache:true});await ready();
    assert.ok((await page.evaluate("document.querySelector('#studio-editor').value")).includes('留在草稿的个人修改'));
    assert.equal(await page.evaluate("document.querySelector('#assistant-account').value"),'alt');
    report.works.push({projectId,objectId,branchId,format,first,second,candidate,threadId});report.gates[format+'ReloadPreservesDraftConfiguration']=true;
    if(format==='short'){await page.click('#btn-switch-project');await wait("document.body?.dataset.status==='picker'");}
  }
  assert.notEqual(report.works[0].projectId,report.works[1].projectId);
  await page.cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await snap('narrow-studio');assert.ok(await page.evaluate('document.documentElement.scrollWidth<=innerWidth+1'));report.gates.narrow=true;
  const previous=await page.evaluate('location.href');await page.close();await host.close();host=await createHost();url=new URL((await nativeRequest(host.path,'open')).url);url.pathname='/studio';url.search=new URL(previous).search;
  page=await chrome.page(url.href);await ready();assert.ok((await page.evaluate("document.querySelector('#studio-editor').value")).includes('留在草稿的个人修改'));report.gates.hostRestartAndNativeReentry=true;
  report.chrome=chrome.version.product;assert.deepEqual(chrome.errors,[]);report.ok=true;
}catch(error){report.ok=false;report.error={message:error.message,stack:error.stack};report.browserErrors=chrome?.errors;if(page)await snap('failure').catch(()=>{});process.exitCode=1;}
finally{
  await chrome?.close();await host?.close();report.targetUnchanged=files.every(f=>hash(readFileSync(f))===report.sourceSha256[f]);report.executors={writing:executors.starts,discussion:executors.discussionStarts,recovered:executors.recovered};
  if(!report.targetUnchanged){report.ok=false;report.error??={message:'Source changed during browser acceptance'};process.exitCode=1;}
  // This locator contains only synthetic data; it lets the OS restore gate use these exact accepted facts.
  report.privateRun=directory;writeFileSync(join(out,'results.json'),JSON.stringify(report,null,2),{flag:'wx'});console.log(JSON.stringify({ok:report.ok,gates:report.gates,error:report.error?.message,out}));
}
