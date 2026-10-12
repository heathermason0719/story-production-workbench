import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, realpathSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { browser } from '../../../tests/browser-driver.mjs';
import { workspaceFixture } from '../../../tests/workspace-fixture.mjs';
import { startWorkspace } from '../../../src/workspace.mjs';
import { createBackup } from '../../../src/backup.mjs';
import { facts, contentBytes } from '../../../tests/p0d-support.mjs';

const parent=realpathSync(mkdtempSync(join(tmpdir(),'p1b-browser-'))),capture=process.argv[2];
if(capture)mkdirSync(capture,{recursive:true});
const f=await workspaceFixture(parent);let host,chrome;const scenarios=[],screenshots=[];
const snapshot=p=>f.core.query({projectId:p.projectId,type:'workspaceDocument',branchId:p.branchId,objectId:p.objectId});
try {
  host=await startWorkspace({root:f.root,policy:f.policy});chrome=await browser();const version=chrome.version;
  for(const p of f.projects) {
    let page=await chrome.page(host.url);await page.wait("document.querySelectorAll('[data-project]').length===2");
    await page.click(`[data-project="${p.projectId}"]`);await page.click(`[data-document="${p.objectId}"]`);
    await page.wait("!document.getElementById('editor-panel').hidden");
    const before=snapshot(p);assert.equal(await page.evaluate("document.getElementById('editor').value"),p.candidate.content.text);
    assert.equal(await page.evaluate("document.getElementById('selection').textContent"),p.first.revisionId);
    assert.equal(before.episode!==null,p.serial);
    const text='夜。雨已经停了。\n她读完信，推开窗。\n远处传来第一班列车的声音。';
    await page.fill('#editor',text);await page.click('#save');
    await page.wait(`document.getElementById('head').textContent!==${JSON.stringify(p.candidate.revisionId)}`);
    const saved=snapshot(p),revision=saved.revisions.find(r=>r.revisionId===saved.state.head);
    assert.equal(revision.content.text,text);assert.equal(revision.author.actorId,f.member.actorId);assert.equal(saved.state.selection,p.first.revisionId);
    assert.deepEqual(saved.revisions.find(r=>r.revisionId===p.candidate.revisionId),p.candidate);
    assert.equal(await page.evaluate("document.getElementById('left-revision').value"),p.first.revisionId);
    assert.equal(await page.evaluate("document.getElementById('right-revision').value"),revision.revisionId);
    assert.ok(await page.evaluate("document.querySelectorAll('.different-left,.different-right').length>0"));
    assert.ok((await page.evaluate("document.getElementById('left-meta').textContent")).includes(p.first.revisionId));
    if(capture){const bytes=await page.screenshot(),name=p.serial?'serial-comparison.png':'short-film-comparison.png';writeFileSync(join(capture,name),bytes,{flag:'wx'});screenshots.push({name,sha256:createHash('sha256').update(bytes).digest('hex')});}
    // Cancellation is a genuine UI action, with no grant/decision side effect.
    await page.click('#approve');await page.wait("document.getElementById('review-dialog').open");
    assert.equal(snapshot(p).reviews.length,before.reviews.length);await page.click('#cancel');
    await page.wait("!document.getElementById('review-dialog').open && !document.getElementById('approve').disabled");
    assert.equal(snapshot(p).reviews.length,before.reviews.length);
    // An older candidate remains the exact review target across UI refresh.
    await page.evaluate(`(()=>{const e=document.getElementById('right-revision');e.value=${JSON.stringify(p.candidate.revisionId)};e.dispatchEvent(new Event('change'));})()`);
    await page.click('#approve');await page.wait("document.getElementById('review-dialog').open");
    assert.equal(await page.evaluate("document.getElementById('review-text').textContent"),p.candidate.content.text);
    await page.fill('#answer',await page.evaluate("document.getElementById('challenge').textContent"));await page.click('#confirm');
    await page.wait("document.getElementById('message').textContent.includes('已记录批准')");
    assert.equal(await page.evaluate("document.getElementById('right-revision').value"),p.candidate.revisionId);
    assert.equal(snapshot(p).state.selection,p.first.revisionId);
    await page.evaluate(`(()=>{const e=document.getElementById('right-revision');e.value=${JSON.stringify(revision.revisionId)};e.dispatchEvent(new Event('change'));})()`);
    for(const action of ['approve','adopt']) {
      await page.click('#'+action);await page.wait("document.getElementById('review-dialog').open");
      assert.equal(await page.evaluate("document.getElementById('review-text').textContent"),text);
      assert.ok((await page.evaluate("document.getElementById('review-summary').textContent")).includes(revision.revisionId));
      const challenge=await page.evaluate("document.getElementById('challenge').textContent");await page.fill('#answer',challenge);await page.click('#confirm');
      await page.wait(`!document.getElementById('review-dialog').open && document.getElementById('message').textContent.includes('已记录${action==='approve'?'批准':'采用'}')`);
      assert.equal(snapshot(p).state.selection,action==='approve'?p.first.revisionId:revision.revisionId);
    }
    const selected=snapshot(p);assert.equal(selected.reviews.at(-1).actorId,f.member.actorId);
    assert.equal(selected.reviews.at(-1).revisionId,revision.revisionId);
    const route=await page.evaluate('location.href');await page.close();
    page=await chrome.page(route);await page.wait(`document.getElementById('selection').textContent===${JSON.stringify(revision.revisionId)}`);
    assert.deepEqual(snapshot(p),selected);
    assert.equal(await page.evaluate("document.getElementById('right-revision').options.length"),3);
    assert.ok((await page.evaluate("document.getElementById('reviews').textContent")).includes(f.member.actorId));
    if(capture){await page.evaluate('scrollTo(0,0)');const bytes=await page.screenshot(),name=p.serial?'serial.png':'short-film.png';writeFileSync(join(capture,name),bytes,{flag:'wx'});screenshots.push({name,sha256:createHash('sha256').update(bytes).digest('hex')});}
    // Inject an unsent buffer: P1d now normally autosaves. Kill browser and restart the UI host, not just reload.
    await page.evaluate(`window.fetch=((original)=>(...args)=>args[0]==='/api/draft'?new Promise(()=>{}):original(...args))(window.fetch);`);
    await page.fill('#editor','未保存的异常退出内容，不得进入领域事实');assert.deepEqual(snapshot(p),selected);
    assert.match(await page.evaluate("document.getElementById('dirty').textContent"),/草稿尚未保存|正在保存草稿/);
    assert.equal(chrome.errors.length,0,JSON.stringify(chrome.errors));await chrome.close();chrome=null;await host.close();host=null;
    assert.deepEqual(snapshot(p),selected);
    host=await startWorkspace({root:f.root,policy:f.policy});chrome=await browser();
    const reopen=new URL(host.url);reopen.search=new URL(route).search;
    page=await chrome.page(reopen.href);await page.wait(`document.getElementById('selection').textContent===${JSON.stringify(revision.revisionId)}`);
    assert.equal(await page.evaluate("document.getElementById('editor').value"),text);assert.deepEqual(snapshot(p),selected);
    const nextText=text+'\n她决定出门。';await page.fill('#editor',nextText);await page.click('#save');
    await page.wait(`document.getElementById('head').textContent!==${JSON.stringify(revision.revisionId)}`);
    const continued=snapshot(p);assert.equal(continued.state.selection,revision.revisionId);assert.equal(continued.revisions.length,4);
    assert.equal(continued.revisions.find(r=>r.revisionId===continued.state.head).author.actorId,f.member.actorId);
    const episodeCount=f.core.query({projectId:p.projectId,type:'episodes'}).length;assert.equal(episodeCount,p.serial?1:0);
    const directory=join(f.root,p.projectId),expected={projectId:p.projectId,tables:facts(directory),blobs:contentBytes(directory),queries:[{query:{projectId:p.projectId,type:'workspaceDocument',branchId:p.branchId,objectId:p.objectId},result:continued}]};
    const backup=join(parent,'backup-'+p.projectId);createBackup({root:f.root,projectId:p.projectId,destination:backup});
    const oracle=join(parent,'expected-'+p.projectId+'.json');writeFileSync(oracle,JSON.stringify(expected));
    const profile=`(version 1)(allow default)(deny network*)(deny file-read* (subpath ${JSON.stringify(realpathSync(f.root))}))`;
    const restored=spawnSync('/usr/bin/sandbox-exec',['-p',profile,process.execPath,fileURLToPath(new URL('../../../tests/p0d-restore.mjs',import.meta.url)),backup,join(parent,'restore-'+p.projectId),realpathSync(directory),oracle],{encoding:'utf8',env:{PATH:process.env.PATH},timeout:30000});
    assert.equal(restored.status,0,restored.stderr);
    scenarios.push({kind:p.serial?'serial document':'zero-episode short film',projectId:p.projectId,objectId:p.objectId,episodeCount,savedRevision:revision.revisionId,adoptedBy:selected.reviews.at(-1).actorId,adoptionDecision:selected.reviews.at(-1).decisionId,
      comparison:[p.first.revisionId,revision.revisionId],historyAfterReopen:selected.revisions.map(r=>r.revisionId),continuedCandidate:continued.state.head,
      immutableOriginal:true,saveDidNotAdopt:true,cancelDidNotApprove:true,approvedBeforeAdopted:true,closedAndReopened:true,abruptExitDiscardedUnsavedOnly:true,continuedAfterRestart:true,uiAndCoreEqual:true,offlineRestore:JSON.parse(restored.stdout)});
    await page.close();
  }
  assert.equal(chrome.errors.length,0,JSON.stringify(chrome.errors));
  console.log(JSON.stringify({passed:true,browser:{product:version.product,protocolVersion:version.protocolVersion},scenarios,screenshots,limits:['Synthetic member and content, real local browser/HTTP/Core/SQLite and OS-isolated restore. Not creator usability acceptance.','No full branch/merge, multi-member conflicts, network login or AI.']},null,2));
} finally {if(chrome)await chrome.close();if(host)await host.close();rmSync(parent,{recursive:true,force:true});}
