import assert from 'node:assert/strict';
import { mkdtempSync,rmSync,writeFileSync,realpathSync,mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { browser } from '../../../tests/browser-driver.mjs';
import { collaborationFixture } from '../../../tests/collaboration-fixture.mjs';
import { startWorkspace } from '../../../src/workspace.mjs';
import { createBackup } from '../../../src/backup.mjs';
import { facts,contentBytes } from '../../../tests/p0d-support.mjs';

const parent=realpathSync(mkdtempSync(join(tmpdir(),'p1e-browser-'))),capture=process.argv[2];
if(capture)mkdirSync(capture,{recursive:true});
const f=await collaborationFixture(parent),scenarios=[],screenshots=[];
let host;const browsers=[];
const ui=id=>`document.getElementById(${JSON.stringify(id)})`;
const query=(p,type,extra={})=>f.core.query({projectId:p.projectId,type,branchId:p.branchId,...extra});
const snap=p=>query(p,'workspaceDocument',{objectId:p.objectId});
async function open(index,p){
  if(!browsers[index])browsers[index]=await browser();
  const u=new URL(host.sessions[index].url);u.search=new URLSearchParams({project:p.projectId,document:p.objectId});
  const page=await browsers[index].page(u.href);await page.wait(`!${ui('editor-panel')}.hidden`);
  assert.ok((await page.evaluate(`${ui('member')}.textContent`)).includes(f.members[index].actorId));return page;
}
async function select(page,id,value){await page.evaluate(`${ui(id)}.value=${JSON.stringify(value)};${ui(id)}.dispatchEvent(new Event('change'));`);}
async function closeBrowsers(){for(let i=0;i<browsers.length;i++)if(browsers[i]){assert.equal(browsers[i].errors.length,0);await browsers[i].close();browsers[i]=null;}}
async function shot(page,name){if(!capture)return;const bytes=await page.screenshot();writeFileSync(join(capture,name),bytes,{flag:'wx'});screenshots.push({name,sha256:createHash('sha256').update(bytes).digest('hex')});}
try{
  host=await startWorkspace(f);let version;
  for(const p of f.projects){
    const pages=await Promise.all([open(0,p),open(1,p)]);version=browsers[0].version;
    const before=snap(p),texts=['先完成的共同版本','需要保留的另一份创作\n她决定走进雨里。'];
    await Promise.all(pages.map((page,i)=>page.fill('#editor',texts[i])));
    await Promise.all(pages.map(page=>page.wait(`${ui('dirty')}.textContent==='草稿已保存 · 尚未留存版本'`)));
    assert.equal(snap(p).directions[0].drafts.length,2);assert.deepEqual(snap(p).revisions,before.revisions);
    // Both editors remain open on the same head. One commits; the other submits stale state.
    await pages[0].click('#save');await pages[0].wait(`${ui('message')}.textContent.includes('已保存版本')`);
    const winning=snap(p).state.head;await pages[1].click('#save');await pages[1].wait(`${ui('message')}.textContent.includes('发生并发冲突')`);
    assert.equal(await pages[1].evaluate(`${ui('editor')}.value`),texts[1]);
    const conflict=snap(p).conflicts[0];assert.equal(conflict.author.actorId,f.members[1].actorId);assert.equal(conflict.text,texts[1]);
    assert.equal(snap(p).state.head,winning);assert.equal(snap(p).state.selection,p.first.revisionId);
    await pages[1].click(`[data-recovery="${conflict.recoveryId}"] summary`);
    assert.equal(await pages[1].evaluate("document.querySelector('#conflicts textarea').value"),texts[1]);
    await shot(pages[1],(p.serial?'serial':'short-film')+'-conflict.png');
    // Normal tab close: the second member recovers its own stale draft and immutable conflict body.
    const route=await pages[1].evaluate('location.href');await pages[1].close();pages[1]=await browsers[1].page(route);
    await pages[1].wait(`${ui('editor')}.value===${JSON.stringify(texts[1])}`);
    assert.equal(await pages[1].evaluate("document.querySelector('#conflicts textarea').value"),texts[1]);
    // Third independent browser/profile enters after the conflict.
    pages.push(await open(2,p));assert.equal(await pages[2].evaluate(`${ui('editor')}.value`),texts[0]);
    await select(pages[2],'right-revision',p.first.revisionId);await pages[2].fill('#direction-name','第三成员的新写法');await pages[2].click('#fork');
    await pages[2].wait(`${ui('message')}.textContent.includes('已从指定历史版本')`);
    const thirdDirection=await pages[2].evaluate(`${ui('direction')}.value`);
    await pages[2].fill('#editor','第三位从初稿开始的独立写法');await pages[2].click('#save');await pages[2].wait(`${ui('message')}.textContent.includes('已保存版本')`);
    const thirdRevision=snap(p).directions.find(d=>d.branchId===thirdDirection).head;
    assert.equal(snap(p).revisions.find(r=>r.revisionId===thirdRevision).author.actorId,f.members[2].actorId);
    assert.equal(snap(p).directions[0].drafts.find(d=>d.author.actorId===f.members[1].actorId).text,texts[1]);
    // The losing member explicitly copies the retained body into a new historical direction.
    const retained=await pages[1].evaluate("document.querySelector('#conflicts textarea').value");
    await select(pages[1],'right-revision',conflict.baseRevisionId);await pages[1].fill('#direction-name','保留我的冲突写法');await pages[1].click('#fork');
    await pages[1].wait(`${ui('message')}.textContent.includes('已从指定历史版本')`);
    const recoveredDirection=await pages[1].evaluate(`${ui('direction')}.value`);
    await pages[1].fill('#editor',retained);await pages[1].click('#save');await pages[1].wait(`${ui('message')}.textContent.includes('已保存版本')`);
    const recoveredRevision=snap(p).directions.find(d=>d.branchId===recoveredDirection).head;
    assert.deepEqual(snap(p).revisions.find(r=>r.revisionId===recoveredRevision).parentRevisionIds,[conflict.baseRevisionId]);
    assert.equal(snap(p).state.head,winning);assert.equal(snap(p).state.selection,p.first.revisionId);
    // Each decision uses an actual different browser's confirmation and exact target UUID.
    for(const [index,action] of [[2,'approve'],[0,'adopt']]){
      const page=pages[index];await page.click('#refresh');await page.wait(`${ui('message')}.textContent.includes('已读取持久化事实')`);
      await select(page,'right-revision',recoveredRevision);await page.click('#'+action);await page.wait(`${ui('review-dialog')}.open`);
      assert.ok((await page.evaluate(`${ui('review-summary')}.textContent`)).includes(f.members[index].actorId));
      await page.fill('#answer',await page.evaluate(`${ui('challenge')}.textContent`));await page.click('#confirm');
      await page.wait(`${ui('message')}.textContent.includes('已记录${action==='approve'?'批准':'采用'}')`);
    }
    const finished=snap(p);assert.equal(finished.state.selection,recoveredRevision);
    assert.deepEqual(finished.reviews.slice(-2).map(d=>[d.actorId,d.action,d.revisionId]),[[f.members[2].actorId,'approveRevision',recoveredRevision],[f.members[0].actorId,'adoptRevision',recoveredRevision]]);
    await shot(pages[0],(p.serial?'serial':'short-film')+'-decisions.png');
    await closeBrowsers();await host.close();host=await startWorkspace(f);
    const reopened=await Promise.all(f.members.map((_,i)=>open(i,p)));assert.deepEqual(snap(p),finished);
    for(const [i,page] of reopened.entries()){
      assert.equal(await page.evaluate(`${ui('selection')}.textContent`),recoveredRevision);
      assert.equal(await page.evaluate("document.querySelectorAll('[data-recovery]').length"),i===1?1:0);
      await page.click('#read-work');await page.wait(`!${ui('reading-panel')}.hidden`);
      assert.equal(await page.evaluate(`document.querySelector('[data-read-document="${p.objectId}"]').dataset.revision`),recoveredRevision);
    }
    const directory=join(f.root,p.projectId),queries=['workspaceOverview','workspaceReading','workspaceDocument'].map(type=>({query:{projectId:p.projectId,type,branchId:p.branchId,...(type==='workspaceDocument'?{objectId:p.objectId}:{})},result:query(p,type,type==='workspaceDocument'?{objectId:p.objectId}:{})}));
    const expected={projectId:p.projectId,tables:facts(directory),blobs:contentBytes(directory),queries};
    const backup=join(parent,'backup-'+p.projectId);createBackup({root:f.root,projectId:p.projectId,destination:backup});
    const oracle=join(parent,'expected-'+p.projectId+'.json');writeFileSync(oracle,JSON.stringify(expected));
    const profile=`(version 1)(allow default)(deny network*)(deny file-read* (subpath ${JSON.stringify(realpathSync(f.root))}))`;
    const restored=spawnSync('/usr/bin/sandbox-exec',['-p',profile,process.execPath,fileURLToPath(new URL('../../../tests/p0d-restore.mjs',import.meta.url)),backup,join(parent,'restore-'+p.projectId),realpathSync(directory),oracle],{encoding:'utf8',env:{PATH:process.env.PATH},timeout:30000});
    assert.equal(restored.status,0,restored.stderr);
    scenarios.push({kind:p.serial?'serial':'zero-Episode short film',projectId:p.projectId,objectId:p.objectId,members:f.members.map(m=>m.actorId),winningRevision:winning,conflict,thirdDirection,thirdRevision,recoveredDirection,recoveredRevision,decisions:finished.reviews.slice(-2),normalCloseRecovered:true,threeIndependentBrowserProfiles:true,thirdJoinedAfterConflict:true,explicitRecoveryByCopyAndFork:true,allBrowsersKilledAndHostRestarted:true,offlineRestore:JSON.parse(restored.stdout)});
    for(const page of reopened)await page.close();
    await closeBrowsers();
  }
  console.log(JSON.stringify({passed:true,browser:{product:version.product,protocolVersion:version.protocolVersion},scenarios,screenshots},null,2));
}finally{await closeBrowsers();if(host)await host.close();rmSync(parent,{recursive:true,force:true});}
