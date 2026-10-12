import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, realpathSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { browser } from '../../../tests/browser-driver.mjs';
import { organizationFixture } from '../../../tests/organization-fixture.mjs';
import { startWorkspace } from '../../../src/workspace.mjs';
import { createBackup } from '../../../src/backup.mjs';
import { facts, contentBytes } from '../../../tests/p0d-support.mjs';

const parent=realpathSync(mkdtempSync(join(tmpdir(),'p1c-browser-'))),capture=process.argv[2];
if(capture)mkdirSync(capture,{recursive:true});
const f=await organizationFixture(parent);let host,chrome;const scenarios=[],screenshots=[];
const query=(p,type,extra={})=>f.core.query({projectId:p.projectId,type,branchId:p.branchId,...extra});
const ui=expression=>`document.getElementById(${JSON.stringify(expression)})`;
try {
  host=await startWorkspace({root:f.root,policy:f.policy});chrome=await browser();const version=chrome.version;
  for(const p of f.projects) {
    let page=await chrome.page(host.url);await page.wait("document.querySelectorAll('[data-project]').length===2");
    await page.click(`[data-project="${p.projectId}"]`);await page.wait(`${ui('project-title')}.textContent.length>0`);
    const initial=query(p,'workspaceOverview');
    assert.equal(await page.evaluate("document.querySelectorAll('[data-document]').length"),initial.documents.length);
    for(const d of initial.documents){const text=await page.evaluate(`document.querySelector('[data-document="${d.objectId}"]').textContent`);assert.ok(text.includes(d.objectId));}
    for(const d of p.support){
      await page.fill('#find-document',d.objectId);assert.equal(await page.evaluate("document.querySelectorAll('[data-document]').length"),1);
      await page.click(`[data-document="${d.objectId}"]`);await page.wait(`new URLSearchParams(location.search).get('document')===${JSON.stringify(d.objectId)} && !${ui('organize-document')}.disabled`);
      assert.equal(await page.evaluate(`${ui('document-purpose')}.value`),d.purpose);
      assert.ok((await page.evaluate(`${ui('editor')}.value`)).includes(d.purpose));
    }
    await page.fill('#find-document','');
    let organizationChange=null;
    if(p.serial){
      const a=p.episodes[0],b=p.episodes[1],directory=join(f.root,p.projectId),before=facts(directory),bytes=contentBytes(directory);
      // Lose the successful HTTP response once, then replay the identical organization command.
      await page.evaluate(`(()=>{const original=window.fetch;let dropped=false;window.fetch=async(...args)=>{const response=await original(...args);if(!dropped&&args[0]==='/api/order-episode'){dropped=true;throw new TypeError('synthetic lost response');}return response;};})()`);
      // Move a single Episode past the third one. Duplicate titles never identify a target.
      await page.fill(`[data-position="${a.objectId}"]`,'35');await page.click(`[data-order="${a.objectId}"]`);
      await page.wait(`!${ui('retry-organization')}.hidden`);
      const committed=facts(directory);assert.equal(query(p,'workspaceOverview').episodes.find(e=>e.objectId===a.objectId).position,35);
      assert.equal(await page.evaluate(`${ui('adopt')}.disabled && ${ui('editor')}.disabled`),true);
      await page.click('#retry-organization');await page.wait(`${ui('message')}.textContent.includes('位置 12 → 35')`);
      assert.deepEqual(facts(directory),committed);
      const ordered=query(p,'workspaceOverview');
      assert.deepEqual(ordered.episodes.map(e=>e.position),[2,30,35]);
      assert.deepEqual(await page.evaluate("Array.from(document.querySelectorAll('[data-episode]')).map(e=>e.dataset.episode)"),ordered.episodes.map(e=>e.objectId));
      // Occupied position must fail visibly with no changes.
      const orderedFacts=facts(directory);await page.fill(`[data-position="${a.objectId}"]`,'2');await page.click(`[data-order="${a.objectId}"]`);
      await page.wait(`${ui('message')}.textContent.includes('已被其他分集占用')`);assert.deepEqual(facts(directory),orderedFacts);
      await page.click(`[data-document="${p.objectId}"]`);await page.wait(`${ui('document-title')}.textContent==='来信剧本'`);
      await page.evaluate(`${ui('organization')}.open=true`);
      await page.evaluate(`${ui('document-episode')}.value=${JSON.stringify(b.objectId)}`);
      await page.click('#organize-document');await page.wait(`${ui('message')}.textContent.includes('已保存：文档')`);
      const after=facts(directory),organized=query(p,'workspaceOverview');
      assert.equal(organized.documents.find(d=>d.objectId===p.objectId).episodeId,b.objectId);
      assert.ok(organized.episodes.find(e=>e.objectId===b.objectId).scriptIds.includes(p.objectId));
      assert.ok(!organized.episodes.find(e=>e.objectId===a.objectId).scriptIds.includes(p.objectId));
      assert.equal(await page.evaluate(`document.querySelector('[data-episode="${b.objectId}"] [data-bound-script="${p.objectId}"]')!==null`),true);
      const allowed=new Set(['objects','episode_positions','events','receipts','sqlite_sequence']);
      for(const table of Object.keys(before))if(!allowed.has(table))assert.deepEqual(after[table],before[table]);
      assert.deepEqual(after.objects.filter(o=>![a.objectId,p.objectId].includes(o.id)),before.objects.filter(o=>![a.objectId,p.objectId].includes(o.id)));
      assert.deepEqual(contentBytes(directory),bytes);
      organizationChange={episodeId:a.objectId,positionBefore:12,positionAfter:35,documentId:p.objectId,fromEpisode:a.objectId,toEpisode:b.objectId,onlyTargetObjectsChanged:true,allRevisionsAndBytesUnchanged:true,occupiedPositionRejected:true,lostResponseReplayedWithoutDuplicate:true};
    }else{
      assert.equal(await page.evaluate(`${ui('episodes-panel')}.hidden`),true);
      assert.equal(await page.evaluate("document.querySelectorAll('[data-episode]').length"),0);
      // Purpose edit is persisted without requiring an Episode.
      await page.click(`[data-document="${p.support[0].objectId}"]`);await page.wait(`${ui('document-purpose')}.value==='reference'`);
      await page.evaluate(`${ui('organization')}.open=true;${ui('document-purpose')}.value='intent'`);
      await page.click('#organize-document');await page.wait(`${ui('message')}.textContent.includes('已保存：文档')`);
      assert.equal(query(p,'workspaceOverview').documents.find(d=>d.objectId===p.support[0].objectId).purpose,'intent');
    }
    const beforeRead=facts(join(f.root,p.projectId));await page.click('#read-work');await page.wait(`!${ui('reading-panel')}.hidden`);
    const reading=query(p,'workspaceReading'),parts=reading.groups.flatMap(g=>g.segments);
    if(p.serial)assert.equal(reading.groups.filter(g=>g.episode&&g.segments.some(s=>s.isAdopted)).length,2);
    assert.equal(await page.evaluate("document.querySelectorAll('[data-read-document]').length"),parts.length);
    for(const part of parts){const actual=await page.evaluate(`(()=>{const e=document.querySelector('[data-read-document="${part.document.objectId}"]');return {revision:e.dataset.revision,text:e.querySelector('pre').textContent,meta:e.querySelector('p').textContent};})()`);
      assert.equal(actual.revision,part.revisionId??'');assert.equal(actual.text,part.revision?.content.text??'暂无正式正文');assert.ok(actual.meta.includes(part.isAdopted?'正式采用':'尚未正式采用'));}
    assert.deepEqual(facts(join(f.root,p.projectId)),beforeRead);
    assert.ok(!(await page.evaluate(`${ui('reading')}.textContent`)).includes('未采用方案 · 不应出现在正式正文'));
    if(capture){await page.evaluate(`${ui('reading-panel')}.scrollIntoView()`);const bytes=await page.screenshot(),name=p.serial?'serial-reading.png':'short-film-reading.png';writeFileSync(join(capture,name),bytes,{flag:'wx'});screenshots.push({name,sha256:createHash('sha256').update(bytes).digest('hex')});}
    // Enter editing through a precise reading segment; comparison target stays on the read revision.
    await page.click(`[data-read-open="${p.objectId}"]`);await page.wait(`!${ui('editor-panel')}.hidden`);
    assert.equal(await page.evaluate(`${ui('right-revision')}.value`),p.first.revisionId);
    assert.equal(await page.evaluate(`${ui('editor')}.value`),p.candidate.content.text);
    const text='从作品连续阅读进入编辑的新稿。\n正文与分集组织分开保存。';await page.fill('#editor',text);await page.click('#save');
    await page.wait(`${ui('head')}.textContent!==${JSON.stringify(p.candidate.revisionId)}`);
    const saved=query(p,'workspaceDocument',{objectId:p.objectId}),revisionId=saved.state.head;
    assert.equal(saved.state.selection,p.first.revisionId);assert.equal(saved.revisions.find(r=>r.revisionId===revisionId).author.actorId,f.member.actorId);
    assert.ok(await page.evaluate("document.querySelectorAll('.different-left,.different-right').length>0"));
    for(const action of ['approve','adopt']){
      await page.click('#'+action);await page.wait(`${ui('review-dialog')}.open`);assert.equal(await page.evaluate(`${ui('review-text')}.textContent`),text);
      await page.fill('#answer',await page.evaluate(`${ui('challenge')}.textContent`));await page.click('#confirm');
      await page.wait(`${ui('message')}.textContent.includes('已记录${action==='approve'?'批准':'采用'}')`);
      assert.equal(query(p,'workspaceDocument',{objectId:p.objectId}).state.selection,action==='approve'?p.first.revisionId:revisionId);
    }
    await page.click('#read-work');await page.wait(`!${ui('reading-panel')}.hidden`);
    assert.equal(await page.evaluate(`document.querySelector('[data-read-document="${p.objectId}"]').dataset.revision`),revisionId);
    const final=query(p,'workspaceReading'),route=await page.evaluate('location.search');
    assert.equal(chrome.errors.length,0,JSON.stringify(chrome.errors));await chrome.close();chrome=null;await host.close();host=null;
    host=await startWorkspace({root:f.root,policy:f.policy});chrome=await browser();const reopen=new URL(host.url);reopen.search=route;
    page=await chrome.page(reopen.href);await page.wait(`!${ui('reading-panel')}.hidden`);
    assert.deepEqual(query(p,'workspaceReading'),final);
    assert.equal(await page.evaluate(`document.querySelector('[data-read-document="${p.objectId}"]').dataset.revision`),revisionId);
    assert.equal(query(p,'workspaceOverview').episodes.length,p.serial?3:0);
    const queries=['workspaceOverview','workspaceReading'].map(type=>({query:{projectId:p.projectId,type,branchId:p.branchId},result:query(p,type)}));
    for(const d of final.documents)queries.push({query:{projectId:p.projectId,type:'workspaceDocument',branchId:p.branchId,objectId:d.objectId},result:query(p,'workspaceDocument',{objectId:d.objectId})});
    const directory=join(f.root,p.projectId),expected={projectId:p.projectId,tables:facts(directory),blobs:contentBytes(directory),queries};
    const backup=join(parent,'backup-'+p.projectId);createBackup({root:f.root,projectId:p.projectId,destination:backup});
    const oracle=join(parent,'expected-'+p.projectId+'.json');writeFileSync(oracle,JSON.stringify(expected));
    const profile=`(version 1)(allow default)(deny network*)(deny file-read* (subpath ${JSON.stringify(realpathSync(f.root))}))`;
    const restored=spawnSync('/usr/bin/sandbox-exec',['-p',profile,process.execPath,fileURLToPath(new URL('../../../tests/p0d-restore.mjs',import.meta.url)),backup,join(parent,'restore-'+p.projectId),realpathSync(directory),oracle],{encoding:'utf8',env:{PATH:process.env.PATH},timeout:30000});
    assert.equal(restored.status,0,restored.stderr);
    scenarios.push({kind:p.serial?'serial':'zero-episode short film',projectId:p.projectId,documents:final.documents.length,episodeIds:final.episodes.map(e=>e.objectId),organizationChange,
      readingManifest:final.groups.map(g=>({episodeId:g.episode?.objectId??null,position:g.episode?.position??null,segments:g.segments.map(s=>({documentId:s.document.objectId,revisionId:s.revisionId,isAdopted:s.isAdopted}))})),
      allDocumentsDiscoverable:true,purposesAndBindingsPersisted:true,readDidNotWrite:true,readingToEditCompareApproveAdopt:true,closedBrowserAndRestartedHost:true,offlineRestore:JSON.parse(restored.stdout)});
    await page.close();
  }
  assert.equal(chrome.errors.length,0,JSON.stringify(chrome.errors));
  console.log(JSON.stringify({passed:true,browser:{product:version.product,protocolVersion:version.protocolVersion},scenarios,screenshots},null,2));
}finally{if(chrome)await chrome.close();if(host)await host.close();rmSync(parent,{recursive:true,force:true});}
