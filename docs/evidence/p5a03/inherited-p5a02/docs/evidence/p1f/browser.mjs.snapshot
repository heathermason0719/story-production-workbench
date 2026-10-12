import assert from 'node:assert/strict';
import { mkdtempSync,rmSync,writeFileSync,realpathSync,mkdirSync,cpSync,existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn,spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { browser } from '../../../tests/browser-driver.mjs';
import { organizationFixture } from '../../../tests/organization-fixture.mjs';
import { client } from '../../../tests/collaboration-fixture.mjs';
import { Core,newId } from '../../../src/core.mjs';
import { createBackup,restoreBackup } from '../../../src/backup.mjs';
import { facts,contentBytes } from '../../../tests/p0d-support.mjs';

const parent=realpathSync(mkdtempSync(join(tmpdir(),'p1f-browser-'))),capture=process.argv[2];
if(capture)mkdirSync(capture,{recursive:true});
const f=await organizationFixture(parent);
f.members=[f.member,...Array.from({length:2},(_,i)=>({actorId:newId(),name:`组合成员 ${i+2}`,uid:process.getuid()}))];
f.policy={actorIds:f.members.map(m=>m.actorId),projects:f.projects.map(p=>({projectId:p.projectId,branchId:p.branchId,members:f.members,access:f.members.map(m=>({actorId:m.actorId,actions:['edit','organize','approveRevision','adoptRevision']}))}))};
f.core=new Core(f.root,{members:f.members,confirm:async(_v,c)=>c});
writeFileSync(f.policyFile,JSON.stringify(f.policy),{mode:0o600});
// Non-target Episode drafts make isolation checks non-vacuous.
for(const p of f.projects)for(const d of p.extra??[]){
  const session=f.core.openReviewSession(p.projectId,f.members[1].actorId);
  const head=f.core.query({projectId:p.projectId,type:'workspaceDocument',branchId:p.branchId,objectId:d.objectId}).state.head;
  f.core.executeHumanRevision({projectId:p.projectId,commandId:newId(),type:'saveDraft',expectedVersion:null,payload:{homeBranchId:p.branchId,branchId:p.branchId,objectId:d.objectId,baseRevisionId:head,expectedDraftVersion:0,text:'其他剧本的未留存草稿 '+d.objectId}},session);
}
const scenarios=[],screenshots=[],browsers=[];let host,version;
const ui=id=>`document.getElementById(${JSON.stringify(id)})`;
const query=(p,type,extra={},core=f.core)=>core.query({projectId:p.projectId,type,branchId:p.branchId,...extra});
const snap=(p,core=f.core)=>query(p,'workspaceDocument',{objectId:p.objectId},core);
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
async function authority(root=f.root,policyFile=f.policyFile,original){
  const script=fileURLToPath(new URL('./host.mjs',import.meta.url));
  const profile=original?`(version 1)(allow default)(deny network*)(allow network-inbound (local ip "localhost:*"))(allow network-outbound (remote ip "localhost:*"))(allow network-bind (local ip "localhost:*"))(deny file-read* (subpath ${JSON.stringify(realpathSync(f.root))}))`:null;
  const child=spawn(profile?'/usr/bin/sandbox-exec':process.execPath,profile?['-p',profile,process.execPath,script,root,policyFile,original]:[script,root,policyFile],{stdio:['ignore','pipe','pipe'],env:{PATH:process.env.PATH}});
  const done=once(child,'exit');let stderr='',stdout='';child.stderr.on('data',b=>stderr+=b);
  const ready=await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{child.kill('SIGKILL');reject(Error('Authority startup timeout'));},15000);
    child.once('error',e=>{clearTimeout(timer);reject(e);});
    child.once('exit',()=>{clearTimeout(timer);reject(Error('Authority startup failed: '+stderr));});
    child.stdout.on('data',b=>{stdout+=b;if(stdout.includes('\n')){clearTimeout(timer);resolve(JSON.parse(stdout.split('\n')[0]));}});
  });
  return {...ready,pid:child.pid,close:async(signal='SIGTERM')=>{child.kill(signal);await done;}};
}
async function open(index,p,branchId=p.branchId){
  if(!browsers[index])browsers[index]=await browser();version=browsers[index].version;
  const u=new URL(host.sessions[index].url);u.search=new URLSearchParams({project:p.projectId,document:p.objectId,direction:branchId});
  const page=await browsers[index].page(u.href);await page.wait(`!${ui('editor-panel')}.hidden && !${ui('editor')}.disabled`);
  assert.ok((await page.evaluate(`${ui('member')}.textContent`)).includes(f.members[index].actorId));return page;
}
async function select(page,id,value){await page.evaluate(`${ui(id)}.value=${JSON.stringify(value)};${ui(id)}.dispatchEvent(new Event('change'));`);}
async function edit(page,text){await page.wait(`!${ui('editor')}.disabled`);await page.fill('#editor',text);await page.wait(`${ui('dirty')}.textContent==='草稿已保存 · 尚未留存版本'`);}
async function save(page){const before=await page.evaluate(`${ui('head')}.textContent`);await page.click('#save');await page.wait(`${ui('head')}.textContent!==${JSON.stringify(before)} && ${ui('message')}.textContent.includes('已保存版本') && !${ui('editor')}.disabled`);return page.evaluate(`${ui('head')}.textContent`);}
async function fork(page,source,name){await select(page,'right-revision',source);await page.fill('#direction-name',name);await page.click('#fork');await page.wait(`${ui('message')}.textContent.includes('已从指定历史版本') && !${ui('editor')}.disabled`);return page.evaluate(`${ui('direction')}.value`);}
async function refresh(page){await page.click('#refresh');await page.wait(`${ui('message')}.textContent.includes('已读取持久化事实') && !${ui('editor')}.disabled`);}
async function decide(page,index,revisionId,action){
  await refresh(page);await select(page,'right-revision',revisionId);await page.click('#'+action);await page.wait(`${ui('review-dialog')}.open`);
  const summary=await page.evaluate(`${ui('review-summary')}.textContent`);assert.ok(summary.includes(revisionId));assert.ok(summary.includes(f.members[index].actorId));
  await page.fill('#answer',await page.evaluate(`${ui('challenge')}.textContent`));await page.click('#confirm');await page.wait(`${ui('message')}.textContent.includes('已记录${action==='approve'?'批准':'采用'}')`);
}
async function closeBrowsers(){for(let i=0;i<browsers.length;i++)if(browsers[i]){assert.equal(browsers[i].errors.length,0);await browsers[i].close();browsers[i]=null;}}
async function shot(page,name){if(!capture)return;const bytes=await page.screenshot();writeFileSync(join(capture,name),bytes,{flag:'wx'});screenshots.push({name,sha256:createHash('sha256').update(bytes).digest('hex')});}
function allQueries(p,core=f.core){return ['workspaceOverview','workspaceReading'].map(type=>({query:{projectId:p.projectId,type,branchId:p.branchId},result:query(p,type,{},core)})).concat(query(p,'workspaceOverview',{},core).documents.map(d=>({query:{projectId:p.projectId,type:'workspaceDocument',branchId:p.branchId,objectId:d.objectId},result:query(p,'workspaceDocument',{objectId:d.objectId},core)})));}
async function reading(page,p,core=f.core){
  const before=facts(join(core===f.core?f.root:restoredRoot,p.projectId));
  await page.click('#read-work');await page.wait(`!${ui('reading-panel')}.hidden`);
  const result=query(p,'workspaceReading',{},core),parts=result.groups.flatMap(g=>g.segments);
  assert.equal(await page.evaluate("document.querySelectorAll('[data-read-document]').length"),parts.length);
  for(const part of parts){
    const actual=await page.evaluate(`(()=>{const e=document.querySelector('[data-read-document="${part.document.objectId}"]');return {revision:e.dataset.revision,text:e.querySelector('pre').textContent};})()`);
    assert.equal(actual.revision,part.revisionId??'');assert.equal(actual.text,part.revision?.content.text??'暂无正式正文');
  }
  assert.deepEqual(facts(join(core===f.core?f.root:restoredRoot,p.projectId)),before);
  return result.groups.map(g=>({episodeId:g.episode?.objectId??null,position:g.episode?.position??null,segments:g.segments.map(s=>({documentId:s.document.objectId,revisionId:s.revisionId,isAdopted:s.isAdopted}))}));
}
function assertOtherDocument(actual,expected){for(const key of ['document','state','revisions','directions','conflicts','reviews','selections'])assert.deepEqual(actual[key],expected[key]);}
let restoredRoot;
try{
  host=await authority();
  for(const p of f.projects){
    const label=p.serial?'serial':'short-film',directory=join(f.root,p.projectId);
    const page=await open(0,p),initial=snap(p),others=allQueries(p).filter(x=>x.query.type==='workspaceDocument'&&x.query.objectId!==p.objectId);
    // One continuous real UI path: material navigation, organization, reading, writing.
    for(const d of p.support){
      await page.click(`[data-document="${d.objectId}"]`);await page.wait(`${ui('document-purpose')}.value===${JSON.stringify(d.purpose)} && !${ui('editor')}.disabled`);
      assert.ok((await page.evaluate(`${ui('editor')}.value`)).includes(d.purpose));
    }
    let organization=null;
    if(p.serial){
      const target=p.episodes[0],to=p.episodes[2];
      await page.fill(`[data-position="${target.objectId}"]`,'35');await page.click(`[data-order="${target.objectId}"]`);await page.wait(`${ui('message')}.textContent.includes('位置 12 → 35')`);
      const ordered=facts(directory);await page.fill(`[data-position="${target.objectId}"]`,'2');await page.click(`[data-order="${target.objectId}"]`);await page.wait(`${ui('message')}.textContent.includes('已被其他分集占用')`);assert.deepEqual(facts(directory),ordered);
      await page.click(`[data-document="${p.objectId}"]`);await page.wait(`${ui('document-title')}.textContent==='来信剧本' && !${ui('editor')}.disabled`);
      await page.evaluate(`${ui('organization')}.open=true;${ui('document-episode')}.value=${JSON.stringify(to.objectId)}`);await page.click('#organize-document');await page.wait(`${ui('message')}.textContent.includes('已保存：文档')`);
      const overview=query(p,'workspaceOverview');assert.deepEqual(overview.episodes.map(e=>e.position),[2,30,35]);assert.equal(overview.documents.find(d=>d.objectId===p.objectId).episodeId,to.objectId);
      organization={orderedEpisodeId:target.objectId,position:35,boundEpisodeId:to.objectId,occupiedPositionRejectedWithoutWrites:true};
    }else{assert.equal(query(p,'workspaceOverview').episodes.length,0);assert.equal(await page.evaluate(`${ui('episodes-panel')}.hidden`),true);}
    const initialReading=await reading(page,p);
    await page.click(`[data-read-open="${p.objectId}"]`);await page.wait(`!${ui('editor-panel')}.hidden && !${ui('editor')}.disabled`);
    assert.equal(await page.evaluate(`${ui('right-revision')}.value`),p.first.revisionId);
    await edit(page,'组合路径：共同主线第一段。');assert.deepEqual(snap(p).revisions,initial.revisions);assert.equal(snap(p).state.selection,p.first.revisionId);
    const saved=await save(page);assert.equal(snap(p).state.head,saved);assert.equal(snap(p).state.selection,p.first.revisionId);
    await select(page,'left-revision',p.first.revisionId);await select(page,'right-revision',saved);assert.ok(await page.evaluate("document.querySelectorAll('.different-left,.different-right').length>0"));
    const direction=await fork(page,p.first.revisionId,'完整路径的另一方向');
    await edit(page,'另一方向第一版。');const alternate=await save(page);
    await edit(page,'另一方向继续第二版。');const continued=await save(page);
    assert.deepEqual(snap(p).revisions.find(r=>r.revisionId===continued).parentRevisionIds,[alternate]);assert.equal(snap(p).state.head,saved);assert.equal(snap(p).state.selection,p.first.revisionId);
    await decide(page,0,continued,'approve');assert.equal(snap(p).state.selection,p.first.revisionId);
    await decide(page,0,continued,'adopt');assert.equal(snap(p).state.selection,continued);
    await edit(page,'方向内已经确认但尚未留存的草稿。');
    const directionDraft=snap(p).directions.find(d=>d.branchId===direction).draft;
    const beforeClose=allQueries(p),route=await page.evaluate('location.href');await page.close();
    const reopened=await browsers[0].page(route);await reopened.wait(`${ui('editor')}.value===${JSON.stringify(directionDraft.text)}`);assert.deepEqual(allQueries(p),beforeClose);
    await select(reopened,'direction',p.branchId);await reopened.wait(`${ui('head')}.textContent===${JSON.stringify(saved)} && !${ui('editor')}.disabled`);
    const pages=[reopened,await open(1,p)],texts=['并发胜方的新主线。','并发另一方的完整正文。\n需要保留，供作者明确处理。'];
    const baseline=snap(p);await Promise.all(pages.map((pg,i)=>edit(pg,texts[i])));assert.deepEqual(snap(p).revisions,baseline.revisions);
    const winning=await save(pages[0]);await pages[1].click('#save');await pages[1].wait(`${ui('message')}.textContent.includes('发生并发冲突')`);
    assert.equal(await pages[1].evaluate(`${ui('editor')}.value`),texts[1]);const conflict=snap(p).conflicts[0];
    assert.equal(conflict.author.actorId,f.members[1].actorId);assert.equal(conflict.text,texts[1]);assert.equal(conflict.baseRevisionId,saved);assert.equal(snap(p).state.head,winning);assert.equal(snap(p).state.selection,continued);
    assert.equal(await pages[1].evaluate("document.querySelector('#conflicts textarea').value"),texts[1]);await shot(pages[1],label+'-conflict.png');
    // Third browser joins only after history, directions, decisions AND conflict exist.
    pages.push(await open(2,p));assert.equal(await pages[2].evaluate(`${ui('editor')}.value`),texts[0]);
    const thirdDirection=await fork(pages[2],p.first.revisionId,'第三成员的历史尝试');await edit(pages[2],'第三成员的独立修订。');const thirdRevision=await save(pages[2]);
    assert.equal(snap(p).revisions.find(r=>r.revisionId===thirdRevision).author.actorId,f.members[2].actorId);
    const retained=await pages[1].evaluate("document.querySelector('#conflicts textarea').value");
    const recoveredDirection=await fork(pages[1],conflict.baseRevisionId,'从冲突记录取回的方向');await edit(pages[1],retained);const recoveredRevision=await save(pages[1]);
    assert.deepEqual(snap(p).revisions.find(r=>r.revisionId===recoveredRevision).parentRevisionIds,[saved]);assert.equal(snap(p).state.selection,continued);
    await decide(pages[2],2,recoveredRevision,'approve');assert.equal(snap(p).state.selection,continued);
    await decide(pages[0],0,recoveredRevision,'adopt');
    const final=snap(p);assert.equal(final.state.selection,recoveredRevision);
    assert.deepEqual(final.reviews.slice(-2).map(r=>[r.actorId,r.action,r.revisionId]),[[f.members[2].actorId,'approveRevision',recoveredRevision],[f.members[0].actorId,'adoptRevision',recoveredRevision]]);
    assert.deepEqual(final.directions.find(d=>d.branchId===direction).draft,directionDraft);
    for(const old of initial.revisions)assert.deepEqual(final.revisions.find(r=>r.revisionId===old.revisionId),old);
    for(const item of others)assertOtherDocument(f.core.query(item.query),item.result);
    const finalReading=await reading(pages[0],p);await shot(pages[0],label+'-reading.png');
    // Invalid transport identity and spoofed authors cannot mutate established facts.
    const trusted=await client(host.sessions[1].url),beforeInvalid=facts(directory),origin=new URL(host.sessions[1].url).origin;
    const invalid=await fetch(origin+'/api/draft',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:'invalid=member'},body:JSON.stringify({projectId:p.projectId,objectId:p.objectId,text:'伪造'})});assert.equal(invalid.status,403);
    const forged=await trusted.call('save',{projectId:p.projectId,objectId:p.objectId,commandId:newId(),expectedHead:winning,text:'伪造作者',actorId:f.members[0].actorId});assert.equal(forged.ok,false);assert.deepEqual(facts(directory),beforeInvalid);
    const beforeRestart=allQueries(p),oldPid=host.pid;await closeBrowsers();await host.close('SIGKILL');host=await authority();assert.notEqual(host.pid,oldPid);assert.deepEqual(allQueries(p),beforeRestart);
    const returned=await Promise.all(f.members.map((_,i)=>open(i,p)));
    for(const [i,pg] of returned.entries()){
      assert.equal(await pg.evaluate(`${ui('selection')}.textContent`),recoveredRevision);
      assert.equal(await pg.evaluate("document.querySelectorAll('[data-recovery]').length"),i===1?1:0);
    }
    assert.equal(await returned[1].evaluate(`${ui('editor')}.value`),texts[1]);assert.equal(await returned[1].evaluate("document.querySelector('#conflicts textarea').value"),texts[1]);
    await select(returned[0],'direction',direction);await returned[0].wait(`${ui('editor')}.value===${JSON.stringify(directionDraft.text)}`);
    assert.deepEqual(await reading(returned[2],p),finalReading);
    await closeBrowsers();await host.close();host=null;
    const queries=allQueries(p),expected={projectId:p.projectId,tables:facts(directory),blobs:contentBytes(directory),queries};
    const backup=join(parent,'backup-'+p.projectId);createBackup({root:f.root,projectId:p.projectId,destination:backup});
    const oracle=join(parent,'expected-'+p.projectId+'.json');writeFileSync(oracle,JSON.stringify(expected));
    restoredRoot=join(parent,'restore-'+p.projectId);
    const profile=`(version 1)(allow default)(deny network*)(deny file-read* (subpath ${JSON.stringify(realpathSync(f.root))}))`;
    const restored=spawnSync('/usr/bin/sandbox-exec',['-p',profile,process.execPath,fileURLToPath(new URL('../../../tests/p0d-restore.mjs',import.meta.url)),backup,restoredRoot,realpathSync(directory),oracle],{encoding:'utf8',env:{PATH:process.env.PATH},timeout:30000});assert.equal(restored.status,0,restored.stderr);
    // Corrupt only a disposable package copy. Rejected recovery leaves no project.
    const broken=join(parent,'broken-'+p.projectId),failedRoot=join(parent,'failed-'+p.projectId);cpSync(backup,broken,{recursive:true});
    writeFileSync(join(broken,'manifest.json'),'{}');let restoreError;
    try{restoreBackup({backup:broken,destination:failedRoot});}catch(e){restoreError=e.code;}
    assert.ok(restoreError);assert.equal(existsSync(join(failedRoot,p.projectId)),false);assert.deepEqual(facts(directory),expected.tables);
    // Continue through a separately launched recovered authority. Its OS process cannot
    // read the original root or connect outside localhost.
    const restoredPolicy=join(parent,'restored-policy-'+p.projectId+'.json');writeFileSync(restoredPolicy,JSON.stringify({...f.policy,projects:f.policy.projects.filter(x=>x.projectId===p.projectId)}),{mode:0o600});
    host=await authority(restoredRoot,restoredPolicy,directory);assert.equal(host.originalReadDenied,true);assert.equal(host.nonLoopbackOutboundDenied,true);
    const restoredCore=new Core(restoredRoot);assert.deepEqual(allQueries(p,restoredCore),queries);
    const resumed=await open(1,p,recoveredDirection);await resumed.wait(`${ui('direction')}.value===${JSON.stringify(recoveredDirection)}`);
    assert.equal(await resumed.evaluate(`${ui('editor')}.value`),retained);
    const restoredBefore=snap(p,restoredCore);await edit(resumed,retained+'\n离线恢复后的继续创作。');assert.deepEqual(snap(p,restoredCore).revisions,restoredBefore.revisions);
    const resumedRevision=await save(resumed),savedAfterRestore=snap(p,restoredCore);
    assert.equal(savedAfterRestore.state.selection,recoveredRevision);assert.deepEqual(savedAfterRestore.revisions.find(r=>r.revisionId===resumedRevision).parentRevisionIds,[recoveredRevision]);assert.equal(savedAfterRestore.revisions.find(r=>r.revisionId===resumedRevision).author.actorId,f.members[1].actorId);
    await decide(resumed,1,resumedRevision,'approve');assert.equal(snap(p,restoredCore).state.selection,recoveredRevision);
    await decide(resumed,1,resumedRevision,'adopt');assert.equal(snap(p,restoredCore).state.selection,resumedRevision);
    const resumedFinal=snap(p,restoredCore);assert.deepEqual(resumedFinal.reviews.slice(-2).map(r=>[r.actorId,r.action,r.revisionId]),[[f.members[1].actorId,'approveRevision',resumedRevision],[f.members[1].actorId,'adoptRevision',resumedRevision]]);
    assert.deepEqual(resumedFinal.conflicts,final.conflicts);for(const old of restoredBefore.revisions)assert.deepEqual(resumedFinal.revisions.find(r=>r.revisionId===old.revisionId),old);
    for(const item of others)assertOtherDocument(restoredCore.query(item.query),item.result);
    const resumedReading=await reading(resumed,p,restoredCore);await shot(resumed,label+'-restored-continued.png');
    assert.equal(query(p,'workspaceOverview',{},restoredCore).episodes.length,p.serial?3:0);assert.deepEqual(allQueries(p),queries);assert.deepEqual(contentBytes(directory),expected.blobs);
    scenarios.push({kind:p.serial?'three-Episode serial':'zero-Episode short film',projectId:p.projectId,documentId:p.objectId,memberIds:f.members.map(m=>m.actorId),documents:queries.length-2,episodes:p.serial?3:0,organization,initialReading,finalReading,resumedReading,
      saved,direction,alternate,continued,winning,conflict,thirdDirection,thirdRevision,recoveredDirection,recoveredRevision,decisions:final.reviews,
      immutableHistory:true,fourLayersDistinct:true,otherDocumentsIncludingDraftsUnchanged:true,normalTabReopen:true,threeBrowserProcessesKilled:true,authorityProcessKilledAndRestarted:true,queryHashBeforeRestart:hash(beforeRestart),queryHashAfterRestart:hash(queries),
      invalidSessionStatus:invalid.status,spoofedAuthorError:forged.error.code,failedRestoreError:restoreError,failedRestoreHasNoProject:true,
      offlineRestore:JSON.parse(restored.stdout),restoredContinuation:{originalReadDenied:host.originalReadDenied,nonLoopbackOutboundDenied:host.nonLoopbackOutboundDenied,outboundPolicy:'localhost only',resumedRevision,author:f.members[1].actorId,decisions:resumedFinal.reviews.slice(-2),allOldRevisionsAndConflictsPreserved:true,originalSourceUnchanged:true}});
    await closeBrowsers();await host.close();host=null;
    if(p!==f.projects.at(-1))host=await authority();
  }
  console.log(JSON.stringify({passed:true,browser:{product:version.product,protocolVersion:version.protocolVersion},scenarios,screenshots},null,2));
}finally{await closeBrowsers();if(host)await host.close();rmSync(parent,{recursive:true,force:true});}
