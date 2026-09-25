import assert from 'node:assert/strict';
import { mkdtempSync,rmSync,writeFileSync,realpathSync,mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { browser } from '../../../tests/browser-driver.mjs';
import { organizationFixture } from '../../../tests/organization-fixture.mjs';
import { startWorkspace } from '../../../src/workspace.mjs';
import { createBackup } from '../../../src/backup.mjs';
import { facts,contentBytes } from '../../../tests/p0d-support.mjs';

const parent=realpathSync(mkdtempSync(join(tmpdir(),'p1d-browser-'))),capture=process.argv[2];
if(capture)mkdirSync(capture,{recursive:true});
const f=await organizationFixture(parent);let host,chrome;const scenarios=[],screenshots=[];
const query=(p,type,extra={})=>f.core.query({projectId:p.projectId,type,branchId:p.branchId,...extra});
const snap=p=>query(p,'workspaceDocument',{objectId:p.objectId});
const ui=id=>`document.getElementById(${JSON.stringify(id)})`;
async function select(page,id,value){await page.evaluate(`${ui(id)}.value=${JSON.stringify(value)};${ui(id)}.dispatchEvent(new Event('change'));`);}
async function dropResponse(page,path){await page.evaluate(`window.fetch=((original)=>{let dropped=false;return async(...args)=>{const response=await original(...args);if(!dropped&&args[0]===${JSON.stringify('/api/'+path)}){dropped=true;throw new TypeError('synthetic response loss');}return response;};})(window.fetch);`);}
try{
  host=await startWorkspace({root:f.root,policy:f.policy});chrome=await browser();const version=chrome.version;
  for(const p of f.projects){
    let page=await chrome.page(host.url);await page.wait("document.querySelectorAll('[data-project]').length===2");
    await page.click(`[data-project="${p.projectId}"]`);await page.click(`[data-document="${p.objectId}"]`);await page.wait(`!${ui('editor-panel')}.hidden`);
    assert.equal(await page.evaluate(`${ui('selection')}.textContent`),p.first.revisionId);
    const original=snap(p),beforeOthers=query(p,'workspaceOverview').documents.filter(d=>d.objectId!==p.objectId).map(d=>query(p,'workspaceDocument',{objectId:d.objectId}));
    for(let i=1;i<=8;i++){
      await page.fill('#editor','正在连续创作 '+i);await page.wait(`${ui('dirty')}.textContent==='草稿已保存 · 尚未留存版本'`);
      assert.equal(snap(p).directions[0].draft.text,'正在连续创作 '+i);
      assert.deepEqual(snap(p).revisions,original.revisions);assert.deepEqual(snap(p).state,original.state);
    }
    // Normal page close restores the acknowledged draft, not the latest revision.
    const route=await page.evaluate('location.href');await page.close();page=await chrome.page(route);
    await page.wait(`${ui('editor')}.value==='正在连续创作 8'`);
    await dropResponse(page,'draft');await page.fill('#editor','草稿响应丢失后可同键重试');
    await page.wait(`${ui('message')}.textContent.includes('连接中断')`);
    const committed=facts(join(f.root,p.projectId));await page.click('#save-draft');await page.wait(`${ui('message')}.textContent.includes('草稿已保存，未创建版本')`);
    assert.deepEqual(facts(join(f.root,p.projectId)),committed);assert.deepEqual(snap(p).revisions,original.revisions);
    // Explicit version: lost response retry creates exactly one immutable revision.
    await dropResponse(page,'save-version');await page.click('#save');await page.wait(`${ui('save')}.textContent==='重试同一次保存' && !${ui('save')}.disabled`);
    assert.equal(await page.evaluate(`${ui('approve')}.disabled && ${ui('adopt')}.disabled`),true);
    const once=snap(p);await page.click('#save');await page.wait(`${ui('message')}.textContent.includes('已保存版本')`);
    assert.deepEqual(snap(p),once);const saved=once.revisions.find(r=>r.revisionId===once.state.head);
    assert.equal(once.revisions.length,3);assert.equal(saved.author.actorId,f.member.actorId);assert.equal(saved.content.text,'草稿响应丢失后可同键重试');
    assert.equal(once.state.selection,p.first.revisionId);assert.deepEqual(once.revisions.find(r=>r.revisionId===p.candidate.revisionId),p.candidate);
    await select(page,'right-revision',p.first.revisionId);await page.fill('#direction-name','让她留下的写法');
    await dropResponse(page,'direction');await page.click('#fork');await page.wait(`${ui('fork')}.textContent==='重试创建同一写法' && !${ui('fork')}.disabled`);
    const forked=snap(p);await page.click('#fork');await page.wait(`${ui('message')}.textContent.includes('已从指定历史版本')`);
    assert.deepEqual(snap(p),forked);const fork=forked.directions.find(d=>d.branchId!==p.branchId);
    assert.equal(fork.sourceRevisionId,p.first.revisionId);assert.equal(await page.evaluate(`${ui('editor')}.value`),p.first.content.text);
    assert.equal(forked.revisions.length,3);assert.equal(forked.state.selection,p.first.revisionId);
    assert.ok((await page.evaluate(`${ui('direction-source')}.textContent`)).includes(p.first.revisionId));
    const text='她没有登上列车。\n她决定留在这座城。';await page.fill('#editor',text);await page.click('#save');
    await page.wait(`${ui('head')}.textContent!==${JSON.stringify(p.first.revisionId)}`);
    const alternate=snap(p).directions.find(d=>d.branchId===fork.branchId).head,revision=snap(p).revisions.find(r=>r.revisionId===alternate);
    assert.deepEqual(revision.parentRevisionIds,[p.first.revisionId]);assert.equal(snap(p).state.head,saved.revisionId);assert.equal(snap(p).state.selection,p.first.revisionId);
    assert.ok(await page.evaluate("document.querySelectorAll('.different-left,.different-right').length>0"));
    // Continue along the alternative, then explicitly choose its exact revision for adoption.
    await page.fill('#editor',text+'\n天亮了。');await page.click('#save');await page.wait(`${ui('head')}.textContent!==${JSON.stringify(alternate)}`);
    const continued=snap(p).directions.find(d=>d.branchId===fork.branchId).head;
    assert.deepEqual(snap(p).revisions.find(r=>r.revisionId===continued).parentRevisionIds,[alternate]);
    assert.equal(snap(p).state.selection,p.first.revisionId);const history=snap(p).revisions;
    for(const action of ['approve','adopt']){
      await page.click('#'+action);await page.wait(`${ui('review-dialog')}.open`);
      assert.ok((await page.evaluate(`${ui('review-summary')}.textContent`)).includes(continued));
      await page.fill('#answer',await page.evaluate(`${ui('challenge')}.textContent`));await page.click('#confirm');
      await page.wait(`${ui('message')}.textContent.includes('已记录${action==='approve'?'批准':'采用'}')`);
      assert.equal(snap(p).state.selection,action==='approve'?p.first.revisionId:continued);
    }
    assert.deepEqual(snap(p).revisions,history);
    await select(page,'direction',p.branchId);await page.wait(`${ui('editor')}.value===${JSON.stringify(saved.content.text)}`);
    await page.fill('#editor','原写法仍在继续，尚未留存');await page.wait(`${ui('dirty')}.textContent==='草稿已保存 · 尚未留存版本'`);
    await select(page,'direction',fork.branchId);await page.wait(`${ui('editor')}.value===${JSON.stringify(text+'\n天亮了。')}`);
    await page.fill('#editor','新写法的未留存草稿，重启后恢复');await page.wait(`${ui('dirty')}.textContent==='草稿已保存 · 尚未留存版本'`);
    if(capture){const bytes=await page.screenshot(),name=p.serial?'serial-directions.png':'short-film-directions.png';writeFileSync(join(capture,name),bytes,{flag:'wx'});screenshots.push({name,sha256:createHash('sha256').update(bytes).digest('hex')});}
    const beforeRestart=snap(p),search=await page.evaluate('location.search');
    assert.equal(chrome.errors.length,0,JSON.stringify(chrome.errors));await chrome.close();chrome=null;await host.close();host=null;
    host=await startWorkspace({root:f.root,policy:f.policy});chrome=await browser();const reopen=new URL(host.url);reopen.search=search;page=await chrome.page(reopen.href);
    await page.wait(`${ui('editor')}.value==='新写法的未留存草稿，重启后恢复'`);assert.deepEqual(snap(p),beforeRestart);
    assert.equal(await page.evaluate(`${ui('direction')}.value`),fork.branchId);assert.equal(snap(p).directions[0].draft.text,'原写法仍在继续，尚未留存');
    await page.click('#read-work');await page.wait(`!${ui('reading-panel')}.hidden`);
    assert.equal(await page.evaluate(`document.querySelector('[data-read-document="${p.objectId}"]').dataset.revision`),continued);
    assert.ok(!(await page.evaluate(`${ui('reading')}.textContent`)).includes('未留存草稿'));
    for(const before of beforeOthers){const after=query(p,'workspaceDocument',{objectId:before.document.objectId});for(const key of ['document','state','revisions','directions','reviews','selections'])assert.deepEqual(after[key],before[key]);}
    const queries=['workspaceOverview','workspaceReading'].map(type=>({query:{projectId:p.projectId,type,branchId:p.branchId},result:query(p,type)}));
    for(const d of query(p,'workspaceOverview').documents)queries.push({query:{projectId:p.projectId,type:'workspaceDocument',branchId:p.branchId,objectId:d.objectId},result:query(p,'workspaceDocument',{objectId:d.objectId})});
    const directory=join(f.root,p.projectId),expected={projectId:p.projectId,tables:facts(directory),blobs:contentBytes(directory),queries};
    const backup=join(parent,'backup-'+p.projectId);createBackup({root:f.root,projectId:p.projectId,destination:backup});
    const oracle=join(parent,'expected-'+p.projectId+'.json');writeFileSync(oracle,JSON.stringify(expected));
    const profile=`(version 1)(allow default)(deny network*)(deny file-read* (subpath ${JSON.stringify(realpathSync(f.root))}))`;
    const restored=spawnSync('/usr/bin/sandbox-exec',['-p',profile,process.execPath,fileURLToPath(new URL('../../../tests/p0d-restore.mjs',import.meta.url)),backup,join(parent,'restore-'+p.projectId),realpathSync(directory),oracle],{encoding:'utf8',env:{PATH:process.env.PATH},timeout:30000});
    assert.equal(restored.status,0,restored.stderr);
    scenarios.push({kind:p.serial?'serial document':'zero-Episode short film',projectId:p.projectId,objectId:p.objectId,episodes:query(p,'workspaceOverview').episodes.length,autosaves:8,revisionsAfterAutosave:2,original:p.first.revisionId,originalLater:p.candidate.revisionId,saved:saved.revisionId,direction:fork.branchId,source:fork.sourceRevisionId,alternate,continued,adopted:snap(p).state.selection,draftVersion:snap(p).directions.find(d=>d.branchId===fork.branchId).draft.version,normalCloseRestored:true,browserKilledAndHostRestarted:true,allThreeLostResponsesReplayed:true,otherDocumentsUnchanged:true,allHistoryRetained:true,offlineRestore:JSON.parse(restored.stdout)});
    await page.close();
  }
  assert.equal(chrome.errors.length,0,JSON.stringify(chrome.errors));
  console.log(JSON.stringify({passed:true,browser:{product:version.product,protocolVersion:version.protocolVersion},scenarios,screenshots},null,2));
}finally{if(chrome)await chrome.close();if(host)await host.close();rmSync(parent,{recursive:true,force:true});}
