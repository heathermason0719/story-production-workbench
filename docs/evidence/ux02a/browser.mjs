import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync,readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {ux02aFixture} from '../../../tests/ux02a-fixture.mjs';
import {startWorkspace} from '../../../src/workspace.mjs';
import {browser} from '../../../tests/browser-driver.mjs';
import {newId} from '../../../src/core.mjs';
const out=process.argv[2];if(!out)throw Error('A new result directory is required');mkdirSync(out,{recursive:false});
const files=['src','web','tests'].flatMap(d=>readdirSync(new URL('../../../'+d,import.meta.url)).filter(f=>/\.(mjs|js|html|css)$/.test(f)).map(f=>d+'/'+f));
const digest=p=>createHash('sha256').update(readFileSync(new URL('../../../'+p,import.meta.url))).digest('hex');
const sourceSha256=Object.fromEntries(files.map(p=>[p,digest(p)]));
const cleanup=[],s=await ux02aFixture({after:f=>cleanup.push(f)}).catch(async e=>{writeFileSync(join(out,'results.json'),JSON.stringify({passed:false,phase:'fixture',sourceSha256,error:{message:e.message,stack:e.stack}},null,2)+'\n',{flag:'wx'});for(const f of cleanup.reverse())await f();throw e;}),gates={},observations=[];
let host,chrome,ro,page;
const report={schema:'ux02a-chrome/v1',syntheticOnly:true,realProviderCalls:0,sourceSha256,gates,observations};
const attachPage=p=>{const original=p.wait;p.wait=async expression=>{for(let attempt=0;;attempt++){try{return await original(expression);}catch(e){if(attempt>=3||!(/Inspected target navigated or closed|Cannot find context|Execution context was destroyed/.test(e.message)))throw e;await new Promise(r=>setTimeout(r,80));}}};return p;};
const ready=async path=>{await page.wait(`location.pathname===${JSON.stringify(path)}&&document.body.dataset.workspaceReady==='true'`);};
const readyAV=async()=>{await ready('/av');await page.wait("document.querySelector('#av-browser').dataset.browseReady==='true'");};
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const select=async(selector,value)=>page.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
const snap=async name=>writeFileSync(join(out,name+'.png'),await page.screenshot(),{flag:'wx'});
const url=(w,revision=w.current,extra={})=>new URL('/av?'+new URLSearchParams({project:w.projectId,episode:w.episode?.objectId??'project',object:revision.objectId,revision:revision.revisionId,...extra}),host.url).href;
const nav=async(w,revision,extra)=>{await page.evaluate('window.__oldPage=true');await page.cdp('Page.navigate',{url:url(w,revision,extra)});await page.wait('!window.__oldPage');await readyAV();};
const facts=()=>s.facts();
try{
  host=await startWorkspace({root:s.root,policy:s.policy});chrome=await browser();page=attachPage(await chrome.page(host.url));await page.wait("!!document.querySelector('#workspace-chooser')&&!document.querySelector('#workspace-chooser').hidden");
  await page.cdp('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
  const before=facts();
  for(const w of [s.short,s.serial]){
    await nav(w);assert.equal(await page.evaluate("document.querySelector('#workspace-episode').value"),w.episode?.objectId??'project');
    assert.match(await page.evaluate("document.querySelector('.av-independent-sounds').innerText"),/跨镜头 01、02/);
    assert.match(await page.evaluate("document.querySelector('.av-independent-sounds').innerText"),/独立声音 · 未关联镜头/);
    await page.click(`.av-shot-list button[data-shot-id="${w.shots[1].objectId}"]`);
    assert.equal(await page.evaluate("document.querySelector('.av-shot-detail').dataset.shotId"),w.shots[1].objectId);
    assert.equal(new URL(await page.evaluate('location.href')).searchParams.get('shot'),w.shots[1].objectId);
    await snap(w===s.short?'short-selected-shot':'serial-selected-shot');
    const sourceButton=await page.evaluate("[...document.querySelectorAll('.av-shot-detail button')].findIndex(b=>b.textContent==='定位原文')");assert.equal(sourceButton,0);
    await page.click('.av-shot-detail button');await page.wait("document.querySelector('#av-source').open");
    assert.equal(await page.evaluate("document.querySelector('#av-source-text mark').textContent"),'你好。');assert.equal(await page.evaluate("document.querySelector('#av-source-text mark').dataset.sourceStart"),'3');
    const sourceURL=await page.evaluate("document.querySelector('#av-source-links a').href");assert.equal(new URL(sourceURL).searchParams.get('revision'),w.script.revisionId);
    await snap(w===s.short?'short-exact-source':'serial-exact-source');
    await page.click('#av-source-links a');await ready('/');await page.wait("!!document.querySelector('#right-content mark')");
    assert.equal(await page.evaluate("document.querySelector('#right-content mark').dataset.sourceStart"),'3');assert.equal(await page.evaluate("document.querySelector('#right-revision').value"),w.script.revisionId);
    await page.click('#workspace-origin');await readyAV();assert.equal(await page.evaluate("document.querySelector('.av-shot-detail').dataset.shotId"),w.shots[1].objectId);
    const remembered=await page.evaluate('location.href');await page.cdp('Page.reload',{ignoreCache:true});await readyAV();assert.equal(await page.evaluate("document.querySelector('.av-shot-detail').dataset.shotId"),w.shots[1].objectId);
    await page.close();page=attachPage(await chrome.page(remembered));await readyAV();assert.equal(await page.evaluate("document.querySelector('.av-shot-detail').dataset.shotId"),w.shots[1].objectId);
    await page.click(`.av-independent-sounds [data-cue-id="${w.ambience.cueId}"] button`);assert.equal(await page.evaluate("document.querySelector('.av-shot-detail').dataset.cueId"),w.ambience.cueId);
    assert.match(await page.evaluate("document.querySelector('.av-shot-detail').innerText"),/跨镜头 01、02/);assert.match(await page.evaluate("document.querySelector('.av-shot-detail').innerText"),/本地接收 · 已采用/);
    const audioLink=await page.evaluate("document.querySelector('.av-material-row a').href");assert.equal(new URL(audioLink).searchParams.get('revision'),w.ambient.revisionId);
    await page.click('.av-material-row a');await ready('/audio');await page.wait(`document.querySelector('article[data-revision-id="${w.ambient.revisionId}"] audio')?.readyState>0`);
    await page.click('#workspace-origin');await readyAV();assert.equal(await page.evaluate("document.querySelector('.av-shot-detail').dataset.cueId"),w.ambience.cueId);
    gates[w===s.short?'shortSourceSoundReturnReloadReopen':'serialLocalSourceSoundReturnReloadReopen']=true;
  }
  const w=s.serial;
  await nav(w);assert.match(await page.evaluate("document.querySelector('.av-shot-detail').innerText"),/造型.*红衣/s);assert.match(await page.evaluate("document.querySelector('.av-shot-detail').innerText"),/正式采用已变化/);
  await page.click(`.av-references [data-reference-id="${w.appearance.objectId}"] summary`);
  const refAnchor=`.av-references [data-reference-id="${w.appearance.objectId}"] a`;
  await page.click(refAnchor);await ready('/av');await page.wait(`document.querySelector('#av-exact-material')?.dataset.revisionId==='${w.appearance.revisionId}'`);
  assert.match(await page.evaluate("document.querySelector('#av-exact-material').innerText"),/合成红衣/);assert.doesNotMatch(await page.evaluate("document.querySelector('#av-exact-material').innerText"),/后来造型/);
  await page.click('#workspace-origin');await readyAV();gates.staleReferenceExactLookup=true;
  await page.click(`.av-shot-list [data-shot-id="${w.shots[1].objectId}"]`);assert.match(await page.evaluate("document.querySelector('.av-shot-detail').innerText"),new RegExp(w.duplicate.objectId.slice(0,8)));gates.sameNameIdentity=true;
  await nav(w,w.altRevision);assert.match(await page.evaluate("document.querySelector('.av-shot-detail').innerText"),/另一方案/);assert.equal(await page.evaluate("document.querySelectorAll('.av-material-row').length"),0);gates.alternateSchemeNoMaterialGuess=true;
  await nav(w,w.planRevision);assert.match(await page.evaluate("document.querySelector('.av-reading-bar').innerText"),/尚未采用/);assert.ok(await page.evaluate("document.querySelector('.av-next a').href.includes('/edit?')"));
  await page.click('.av-next a');await ready('/edit');await page.wait(`document.querySelector('#revision').value==='${w.edit.revisionId}'`);await page.click('#workspace-origin');await readyAV();assert.equal(new URL(await page.evaluate('location.href')).searchParams.get('revision'),w.planRevision.revisionId);gates.historicalSchemePlaybackExactReturn=true;
  await nav(w,w.planRevision);const videoEntry=`.av-material-row[data-material-revision-id="${w.videos[0].revisionId}"] a`;await page.click(videoEntry);await ready('/videos');await page.wait(`document.querySelector('article[data-revision-id="${w.videos[0].revisionId}"] video')?.readyState>0`);await page.click('#workspace-origin');await readyAV();assert.equal(new URL(await page.evaluate('location.href')).searchParams.get('revision'),w.planRevision.revisionId);gates.videoPreviewExactReturn=true;
  await nav(w);await page.click('.av-next a');await ready('/edit');assert.equal(await page.evaluate("document.querySelector('#plan').value"),w.current.objectId);assert.equal(await page.evaluate("document.querySelector('#planRevision').value"),w.current.revisionId);assert.equal(await page.evaluate("document.querySelector('#edit').value"),'');await page.click('#workspace-origin');await readyAV();gates.exactPlanPlaybackPreparation=true;
  await nav(w);assert.match(await page.evaluate("document.querySelector('.av-materials').innerText"),/已采用/);assert.match(await page.evaluate("document.querySelector('.av-materials').innerText"),/待审/);assert.match(await page.evaluate("document.querySelector('.av-materials').innerText"),/旧方案版本/);
  await page.click(`.av-material-row[data-material-revision-id="${w.pendingImage.revisionId}"] a`);await ready('/images');await page.wait(`document.querySelector('article[data-revision-id="${w.pendingImage.revisionId}"] img')?.naturalWidth>0`);await page.click('#workspace-origin');await readyAV();gates.imageCandidatePreviewExactReturn=true;
  assert.deepEqual(facts(),before);gates.browseAndLinksDoNotWrite=true;
  // Existing scheme editing keeps multi-shot sound relationships on unrelated edits.
  await page.click('.av-reading-bar button');await page.fill('#shots textarea','人工返修：保持全部声音关系');
  const originalURL=await page.evaluate('location.href');await page.click('#workspace-navigation a[data-page="/images"]');assert.equal(await page.evaluate('location.href'),originalURL);
  assert.equal(await page.evaluate("document.querySelector('#shots textarea').value"),'人工返修：保持全部声音关系');
  page.acceptNextBeforeUnload();await page.cdp('Page.reload',{ignoreCache:true});await readyAV();await page.wait("document.querySelector('#shots textarea').value==='人工返修：保持全部声音关系'");
  const requests=[];
  await page.evaluate("(()=>{const fetchOriginal=fetch;window.__avRequests=[];window.fetch=async(...a)=>{if(a[0]==='/api/av-save'){window.__avRequests.push(JSON.parse(a[1].body));const r=await fetchOriginal(...a);if(window.__avRequests.length===1)throw Error('UX02a accepted response lost');return r;}return fetchOriginal(...a);};})()");
  await page.click('#save');await page.wait("!document.querySelector('#retry').hidden");await page.click('#workspace-navigation a[data-page="/audio"]');assert.equal(await page.evaluate('location.pathname'),'/av');
  const firstRequests=await page.evaluate('window.__avRequests');page.acceptNextBeforeUnload();await page.cdp('Page.reload',{ignoreCache:true});await readyAV();await page.wait("!document.querySelector('#retry').hidden");await page.evaluate("(()=>{const original=fetch;window.__avRequests=[];window.fetch=async(...a)=>{if(a[0]==='/api/av-save')window.__avRequests.push(JSON.parse(a[1].body));return original(...a);};})()");
  await page.click('#retry');await page.wait("document.querySelector('#retry').hidden");await page.wait(`document.querySelector('#version').value!=='${w.current.revisionId}'`);
  requests.push(...firstRequests,...await page.evaluate('window.__avRequests'));assert.equal(requests.length,2);assert.equal(requests[0].commandId,requests[1].commandId);
  const savedId=await page.evaluate("document.querySelector('#version').value"),saved=s.core.query({projectId:w.projectId,type:'revision',revisionId:savedId});
  assert.deepEqual(JSON.parse(saved.content.text).cues.find(c=>c.cueId===w.ambience.cueId).shotIds,w.shots.map(x=>x.objectId));assert.equal(s.core.query({projectId:w.projectId,type:'branchObject',branchId:w.branch,objectId:w.current.objectId}).selection,w.current.revisionId);
  observations.push({label:'lost response replay',commandId:requests[0].commandId,revisionId:savedId});gates.unconfirmedReloadGuardSameRequestAndNoAdoption=true;
  await snap('unconfirmed-retried-scheme');
  // Actual source selection calculates code points (emoji counts as one) and
  // saves the second occurrence against the selected immutable script version.
  const unicode=s.core.execute({projectId:w.projectId,commandId:newId(),type:'createRevision',expectedVersion:null,payload:{objectId:w.doc.objectId,branchId:w.branch,expectedHead:s.core.query({projectId:w.projectId,type:'branchObject',branchId:w.branch,objectId:w.doc.objectId}).head,parentRevisionIds:[s.core.query({projectId:w.projectId,type:'branchObject',branchId:w.branch,objectId:w.doc.objectId}).head],content:{schema:'text/v1',text:'🌙你好。你好。'},inputs:[]}});
  await nav(w);await page.evaluate("document.querySelector('#script').closest('details.av-tools').open=true");await select('#script',w.doc.objectId);await select('#script-revision',unicode.revisionId);
  await page.evaluate("(()=>{const e=document.querySelector('#script-text'),r=document.createRange();r.setStart(e.firstChild,5);r.setEnd(e.firstChild,8);const s=getSelection();s.removeAllRanges();s.addRange(r);})()");await page.click('#use-script-selection');
  assert.equal(await page.evaluate("document.querySelector('#start').value"),'4');assert.equal(await page.evaluate("document.querySelector('#end').value"),'7');await page.fill('#shot-name','Unicode 第二次问候');await page.click('#create-shot');await page.wait("document.querySelector('#status').textContent==='来源镜头已保存。'");
  const shot=s.core.query({projectId:w.projectId,type:'shots',episodeId:w.episode.objectId}).find(x=>x.name==='Unicode 第二次问候');assert.equal(shot.source.start,4);assert.equal(shot.source.revisionId,unicode.revisionId);gates.actualUnicodeSelectionAndShotCreation=true;
  // Only the explicitly selected local Episode contributes creation targets.
  assert.ok(await page.evaluate(`![...document.querySelector('#script').options].some(o=>o.value==='${s.otherDoc.objectId}')`));assert.ok(await page.evaluate(`![...document.querySelectorAll('#shot-list input')].some(e=>e.value==='${s.otherDoc.objectId}')`));gates.adjacentEpisodeBoundary=true;
  await nav(w,w.current,{shot:w.shots[1].objectId});
  const missingLink=await page.evaluate(`document.querySelector('[data-requirement-id="${w.missing.requirementId}"] a')?.href`);assert.ok(missingLink);
  assert.equal(new URL(missingLink).searchParams.get('requirement'),w.missing.requirementId);await page.click(`[data-requirement-id="${w.missing.requirementId}"] a`);await ready('/images');await page.wait("document.querySelector('#status').textContent==='事实已刷新'");assert.equal(await page.evaluate("document.querySelector('#plan').value"),w.current.objectId);assert.deepEqual(await page.evaluate("[...document.querySelectorAll('#requirements input:checked')].map(x=>x.value)"),[w.missing.requirementId]);await page.click('#workspace-origin');await readyAV();gates.missingMaterialExactRequirementEntry=true;
  await nav(w,{objectId:w.current.objectId,revisionId:savedId});await page.click('.av-reading-bar button');await page.click('#retain');await page.click('#approve');await page.wait("document.querySelector('#review').open");await page.fill('#answer',await page.evaluate("document.querySelector('#challenge').textContent"));await page.click('#confirm');await page.wait("!document.querySelector('#review').open");assert.equal(s.core.query({projectId:w.projectId,type:'branchObject',branchId:w.branch,objectId:w.current.objectId}).selection,w.current.revisionId);await page.click('#adopt');await page.wait("document.querySelector('#review').open");await page.fill('#answer',await page.evaluate("document.querySelector('#challenge').textContent"));await page.click('#confirm');await page.wait("!document.querySelector('#review').open");assert.equal(s.core.query({projectId:w.projectId,type:'branchObject',branchId:w.branch,objectId:w.current.objectId}).selection,savedId);gates.existingIndependentReviewAndAdoption=true;
  await page.cdp('Page.navigate',{url:url(w,w.current,{shot:newId()})});await page.wait("document.querySelector('#workspace-notice-text').textContent.includes('NAV_AV_TARGET_MISMATCH')");assert.equal(await page.evaluate('document.querySelector("main").hidden'),true);gates.invalidShotNoFallback=true;
  await nav(w);ro=await browser();const roPage=await ro.page(url(w)+new URL(host.sessions[1].url).hash);await roPage.wait("document.body.dataset.workspaceReady==='true'");
  assert.equal(await roPage.evaluate("document.querySelector('#save').disabled"),true);assert.equal(await roPage.evaluate("document.querySelector('#shots textarea').readOnly"),true);assert.equal(await roPage.evaluate("[...document.querySelectorAll('#cues input')].every(e=>e.disabled)"),true);assert.equal(await roPage.evaluate("document.querySelector('.av-shot-list button').disabled"),false);gates.readOnlyCanBrowseCannotEdit=true;
  await snap('serial-material-status');
  for(const [width,height] of [[1280,800],[1440,900],[390,844]]){await nav(s.short);await page.cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});assert.ok(await page.evaluate('document.documentElement.scrollWidth<=innerWidth+1'));await snap('short-workspace-'+width);}
  await page.evaluate("document.querySelector('.av-shot-list button:last-child').focus()");await page.cdp('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,nativeVirtualKeyCode:13,text:'\r'});await page.cdp('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter'});await page.wait(`document.querySelector('.av-shot-detail').dataset.shotId==='${s.short.shots[1].objectId}'`);gates.keyboardAndResponsiveViews=true;
  await host.close();host=await startWorkspace({root:s.root,policy:s.policy});await page.cdp('Page.navigate',{url:url(s.short)+new URL(host.sessions[0].url).hash});await readyAV();assert.equal(await page.evaluate("document.querySelector('#version').value"),s.short.current.revisionId);gates.authorityRestart=true;
  assert.equal(chrome.errors.length,0,JSON.stringify(chrome.errors));report.chrome=chrome.version;report.passed=true;
}catch(e){report.passed=false;report.error={message:e.message,stack:e.stack};if(page)report.failureState=await page.evaluate("({location:location.pathname+location.search,text:document.body.innerText})").catch(()=>null);if(page)await snap('failure').catch(()=>{});}
finally{report.targetUnchangedDuringRun=files.every(p=>digest(p)===sourceSha256[p]);if(!report.targetUnchangedDuringRun)report.passed=false;writeFileSync(join(out,'results.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});await ro?.close();await chrome?.close();await host?.close();for(const f of cleanup.reverse())await f();}
console.log(JSON.stringify({passed:report.passed,gates,error:report.error,output:out}));process.exitCode=report.passed?0:1;
