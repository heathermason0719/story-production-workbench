import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {editFixture} from '../../../tests/edit-fixture.mjs';
import {startWorkspace} from '../../../src/workspace.mjs';
import {browser} from '../../../tests/browser-driver.mjs';
import {createBackup} from '../../../src/backup.mjs';
import {loadReuseSource} from '../../../src/media-reuse-source.mjs';
import {syntheticPNG} from '../../../src/image-codec.mjs';
import {hash} from '../../../src/contracts.mjs';
const out=process.argv[2];if(!out)throw Error('A new result directory is required');mkdirSync(out,{recursive:false});
const sourcePaths=['src','web'].flatMap(d=>readdirSync(new URL('../../../'+d,import.meta.url)).filter(f=>/\.(mjs|js|html|css)$/.test(f)).map(f=>d+'/'+f));
const digest=p=>createHash('sha256').update(readFileSync(new URL('../../../'+p,import.meta.url))).digest('hex');
const sourceSha256=Object.fromEntries(sourcePaths.map(p=>[p,digest(p)]));
const cleanup=[],s=await editFixture({after:f=>cleanup.push(f)},true),gates={};let host,chrome,roChrome,page;
const report={schema:'ux01-media-browser/v1',oracle:{source:'UX-01 U2/U3/U7/U8/U9 and preserved media actions',required:'Explicit historical media and reuse revisions survive reload; unresolved accepted media commands keep their original payload through guard/reentry/retry and human approval remains separate from adoption.'},sourceSha256,syntheticOnly:true,realProviderCalls:0,gates};
const actions=['edit','approveRevision','adoptRevision','controlAgent','executeAgent'];
const policy={actorIds:s.members.map(m=>m.actorId),projects:[{projectId:s.projectId,branchId:s.branch,members:s.members,access:s.members.map((m,i)=>({actorId:m.actorId,actions:i?[]:actions}))}]};
const backup=join(s.root,'nav-source');createBackup({root:s.root,projectId:s.projectId,destination:backup});
const qualification=join(s.root,'nav-qualification.json');writeFileSync(qualification,JSON.stringify({synthetic:true,noRealSupplierCall:true}));
const source=loadReuseSource({backup,backupManifestHash:hash(readFileSync(join(backup,'manifest.json'))),qualification,qualificationHash:hash(readFileSync(qualification)),permission:'仅合成测试',kind:'video',revisionId:s.videos[0].revisionId});
const reused=s.core.receiveReusedMedia(s.command('receiveReusedMedia',{branchId:s.branch,planId:s.planObject.objectId,planRevisionId:s.planRevision.revisionId,requirementId:s.body.requirements[0].requirementId,objectId:null,expectedHead:null,originHash:source.originHash,usage:'UX01合成复用',timing:null}),s.session,source);
const ready=()=>page.wait("document.body.dataset.workspaceReady==='true' && document.querySelector('#status').textContent==='事实已刷新'");
function url(path,extra={}){return new URL(path+'?'+new URLSearchParams({project:s.projectId,episode:s.episode.objectId,...extra}),host.url).href;}
async function open(path,extra={}){if(page)await page.close();page=await chrome.page(url(path,extra));await ready();}
try{
 host=await startWorkspace({root:s.root,policy,reuseSources:[source]});chrome=await browser();
 page=await chrome.page(url('/images')+new URL(host.url).hash);await ready();
 const before=s.query('events');
 for(const [path,target] of [['/images',s.image],['/videos',s.videos[0]],['/audio',s.speech],['/audio',s.tone],['/reuse',reused]]){
  target.objectId??=s.query('revision',{revisionId:target.revisionId}).objectId;await open(path,{object:target.objectId,revision:target.revisionId});
  assert.deepEqual(await page.evaluate("[...document.querySelectorAll('article[data-nav-selected=true]')].map(e=>[e.dataset.objectId,e.dataset.revisionId])"),[[target.objectId,target.revisionId]]);
  if(path==='/reuse')assert.equal(await page.evaluate("document.querySelector('#candidate').value"),target.revisionId);
  await page.evaluate("delete document.body.dataset.workspaceReady");await page.cdp('Page.reload',{ignoreCache:true});await ready();
  assert.equal(await page.evaluate("document.querySelector('article[data-nav-selected=true]').dataset.revisionId"),target.revisionId);
 }
 assert.deepEqual(s.query('events'),before);gates.exactReadOnlyMediaTargetsAndReload=true;
 const request=s.query('videoBatches',{branchId:s.branch})[0].targets[0];
 await open('/videos',{object:request.objectId,revision:request.initialRevisionId});assert.match(await page.evaluate("document.querySelector('article[data-nav-selected=true]').textContent"),/冻结需求/);gates.exactRequestRevision=true;
 await open('/reuse',{object:reused.objectId});assert.equal(await page.evaluate("document.querySelector('#candidate').value"),'');gates.objectOnlyNoLatestCandidate=true;
 await open('/images',{object:s.image.objectId,revision:s.image.revisionId});
 const file=join(s.root,'explicit.png');writeFileSync(file,syntheticPNG(32,32,45));
 const doc=await page.cdp('DOM.getDocument'),input=await page.cdp('DOM.querySelector',{nodeId:doc.root.nodeId,selector:'#localFile'});await page.cdp('DOM.setFileInputFiles',{nodeId:input.nodeId,files:[file]});
 await page.fill('#localDescription','UX01明确合成图片');await page.fill('#localPermission','仅隔离本机测试');await page.click('#localConsent');
 const entryURL=await page.evaluate('location.href');await page.click('#workspace-navigation a[data-page="/videos"]');
 assert.equal(await page.evaluate('location.href'),entryURL);assert.equal(await page.evaluate("document.querySelector('#localFile').files.length"),1);gates.localBufferNavigationGuard=true;
 await page.evaluate("window.originalFetch=window.fetch;window.receivedIds=[];window.dropOnce=true;window.fetch=async function(path,opts){if(path==='/api/image-import'){window.receivedIds.push(JSON.parse(opts.body).commandId);const r=await originalFetch(path,opts);if(dropOnce){dropOnce=false;throw TypeError('synthetic response lost');}return r;}return originalFetch(path,opts);};");
 const count=s.query('localImageTarget',{objectId:s.image.objectId}).candidates.length;
 await page.click('#localReceive');await page.wait("!document.querySelector('#pendingRequest').hidden && !document.querySelector('#retryPending').disabled");
 assert.equal(s.query('localImageTarget',{objectId:s.image.objectId}).candidates.length,count+1);
 await page.click('#workspace-navigation a[data-page="/videos"]');assert.equal(await page.evaluate('location.href'),entryURL);
 await page.click('#workspace-reentry summary');await page.fill('#workspace-reentry-link',host.issueReentry(s.members[0].actorId).url);await page.click('#workspace-reenter');
 await page.wait("document.querySelector('#workspace-notice-text').textContent.startsWith('已以原成员重新进入')");
 assert.equal(await page.evaluate("document.querySelector('#localFile').files.length"),1);assert.equal(await page.evaluate("document.querySelector('#localDescription').value"),'UX01明确合成图片');
 await page.click('#retryPending');await ready();
 const ids=await page.evaluate('window.receivedIds');assert.equal(ids.length,2);assert.equal(ids[0],ids[1]);
 assert.equal(s.query('localImageTarget',{objectId:s.image.objectId}).candidates.length,count+1);assert.equal(await page.evaluate("document.querySelector('#localFile').files.length"),0);
 gates.acceptedLostReplySameIdAfterGuardAndReentry=true;report.localImageRequestIds=ids;writeFileSync(join(out,'local-image-pending-reentry.png'),await page.screenshot(),{flag:'wx'});
 const adoptedBefore=s.query('localImageTarget',{objectId:s.image.objectId}).state.selection;
 const receipt=s.query('localImageTarget',{objectId:s.image.objectId}).candidates.at(-1);
 for(const action of ['approveRevision','adoptRevision']){await page.click(`article[data-revision-id="${receipt.revisionId}"] button[data-action="${action}"]`);await page.wait("document.querySelector('#review').open");await page.click('#confirm');await page.wait("!document.querySelector('#review').open");await ready();}
 assert.notEqual(adoptedBefore,receipt.revisionId);assert.equal(s.query('localImageTarget',{objectId:s.image.objectId}).state.selection,receipt.revisionId);gates.retainedLocalReviewAndAdopt=true;
 await open('/images',{object:s.image.objectId,revision:s.image.revisionId});await page.click('#refresh');await ready();assert.equal(await page.evaluate("document.querySelector('article[data-nav-selected=true]').dataset.revisionId"),s.image.revisionId);gates.oldRevisionAfterNewReceiptAndAdoption=true;
 await open('/reuse',{object:reused.objectId,revision:reused.revisionId});
 await page.fill('#usage','UX01明确定义新用途');const reuseURL=await page.evaluate('location.href');await page.click('#workspace-navigation a[data-page="/videos"]');assert.equal(await page.evaluate('location.href'),reuseURL);
 await page.evaluate("window.originalFetch=window.fetch;window.receivedIds=[];window.dropOnce=true;window.fetch=async function(path,opts){if(path==='/api/reuse-receive'){window.receivedIds.push(JSON.parse(opts.body).commandId);const r=await originalFetch(path,opts);if(dropOnce){dropOnce=false;throw TypeError('synthetic response lost');}return r;}return originalFetch(path,opts);};");
 const reuseCount=s.query('reusedMediaTarget',{objectId:reused.objectId}).candidates.length;
 await page.click('#receive');await page.wait("!document.querySelector('#pendingRequest').hidden && !document.querySelector('#retryPending').disabled");await page.click('#retryPending');await ready();
 const reuseIds=await page.evaluate('window.receivedIds');assert.equal(reuseIds.length,2);assert.equal(reuseIds[0],reuseIds[1]);assert.equal(s.query('reusedMediaTarget',{objectId:reused.objectId}).candidates.length,reuseCount+1);
 await page.click('#preview');await ready();assert.equal(await page.evaluate("document.querySelector('#screen video').src.startsWith('blob:')"),true);
 await page.click('#reject');await page.wait("document.querySelector('#review').open");await page.click('#cancel');await page.wait("!document.querySelector('#review').open");await ready();
 for(const action of ['approve','adopt']){await page.click('#'+action);await page.wait("document.querySelector('#review').open");await page.click('#confirm');await page.wait("!document.querySelector('#review').open");await ready();}
 assert.equal(s.query('reusedMediaTarget',{objectId:reused.objectId}).state.selection,s.query('reusedMediaTarget',{objectId:reused.objectId}).candidates.at(-1).revisionId);gates.reuseSameRequestBufferPreviewReview=true;report.reuseRequestIds=reuseIds;writeFileSync(join(out,'reuse-retained-actions.png'),await page.screenshot(),{flag:'wx'});
 await open('/videos');const batchCount=s.query('videoBatches',{branchId:s.branch}).length;
 await page.evaluate("window.originalFetch=window.fetch;window.commandIds=[];window.dropOnce=true;window.fetch=async function(path,opts){if(path==='/api/video-create'){window.commandIds.push(JSON.parse(opts.body).commandId);const r=await originalFetch(path,opts);if(dropOnce){dropOnce=false;throw TypeError('synthetic response lost');}return r;}return originalFetch(path,opts);};");
 await page.click('#create');await page.wait("!document.querySelector('#pendingRequest').hidden && !document.querySelector('#retryPending').disabled");await page.click('#retryPending');await ready();
 const createIds=await page.evaluate('window.commandIds');assert.equal(createIds.length,2);assert.equal(createIds[0],createIds[1]);assert.equal(s.query('videoBatches',{branchId:s.branch}).length,batchCount+1);assert.equal(await page.evaluate("document.querySelectorAll('#targets input:checked').length"),2);gates.generatedBatchSameRequestAndOriginalSelection=true;
 roChrome=await browser();const ro=await roChrome.page(url('/images')+new URL(host.sessions[1].url).hash);await ro.wait("document.body.dataset.workspaceReady==='true'");
 assert.equal(await ro.evaluate("document.querySelector('#localReceive').disabled"),true);assert.equal(await ro.evaluate("document.querySelector('article button[data-action=approveRevision]').disabled"),true);gates.readonlyPermissions=true;await ro.close();
 assert.deepEqual(chrome.errors,[]);assert.deepEqual(roChrome.errors,[]);report.passed=true;report.browser=chrome.version;
}catch(e){report.passed=false;report.error={message:e.message,stack:e.stack};report.failureDOM=page?await page.evaluate('document.body.innerText').catch(()=>null):null;if(page)writeFileSync(join(out,'failure.png'),await page.screenshot(),{flag:'wx'});process.exitCode=1;}
finally{report.changedSources=sourcePaths.filter(p=>digest(p)!==sourceSha256[p]);report.targetUnchangedDuringRun=report.changedSources.length===0;report.passed=report.passed&&report.targetUnchangedDuringRun;writeFileSync(join(out,'results.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({passed:report.passed,gates,error:report.error}));if(!report.passed)process.exitCode=1;if(page){page.acceptNextBeforeUnload();await page.close().catch(()=>{});}if(host)await host.close();if(chrome)await chrome.close();if(roChrome)await roChrome.close();cleanup.reverse().forEach(f=>f());}
