import assert from 'node:assert/strict';
import { mkdtempSync,rmSync,writeFileSync,realpathSync,mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { browser } from '../../../tests/browser-driver.mjs';
import { workspaceFixture } from '../../../tests/workspace-fixture.mjs';
import { request, material } from '../../../tests/context-fixture.mjs';
import { startWorkspace } from '../../../src/workspace.mjs';
import { Core,newId } from '../../../src/core.mjs';
import { canonical,hash } from '../../../src/contracts.mjs';
import { createBackup } from '../../../src/backup.mjs';
import { facts,contentBytes } from '../../../tests/p0d-support.mjs';

const parent=realpathSync(mkdtempSync(join(tmpdir(),'p2b-demo-'))),capture=process.argv[2],scenarios=[],screenshots=[];
if(capture)mkdirSync(capture,{recursive:true});
let f,host,chrome;
const ui=id=>`document.getElementById(${JSON.stringify(id)})`;
try {
  f=await workspaceFixture(parent);
  host=await startWorkspace({root:f.root,policy:f.policy});chrome=await browser();const version=chrome.version;
  for(const p of f.projects) {
    const projectId=p.projectId,cmd=(type,payload)=>({projectId,commandId:newId(),type,expectedVersion:null,payload});
    if(p.serial)for(const position of [13,14]) {
      const ep=f.core.execute(cmd('createEpisode',{name:`合成第${position}集`,position}));
      f.core.execute(cmd('createDocument',{name:`合成第${position}集剧本`,purpose:'script',episodeId:ep.objectId}));
    }
    const session=f.core.openReviewSession(projectId,f.member.actorId);
    f.core.executeHumanRevision(cmd('saveDraft',{homeBranchId:p.branchId,branchId:p.branchId,objectId:p.objectId,
      baseRevisionId:p.candidate.revisionId,expectedDraftVersion:0,text:'创作者的私有草稿：还没决定如何继续。'}),session);
    const s={projectId,branch:p.branchId},context=request(s,[material(s,p.candidate,'exploration')]);
    const snapshotReceipt=f.core.execute(cmd('createContextSnapshot',context));
    const binding={projectId,branchId:p.branchId,documentId:p.objectId,snapshotId:snapshotReceipt.snapshotId,inputHash:snapshotReceipt.inputHash,
      expectedHead:p.candidate.revisionId,toolId:'synthetic-writer',allowedTools:['readContext','submitCandidate','candidateResult']};
    const basis={schema:'synthetic-control/v1',synthetic:true,fixtureId:'p2b-browser-fixture',revision:'1',scope:binding,historicalDelegationHash:hash(canonical(context.delegation))};
    const tools=f.core.agentTools(binding,()=>basis),input=tools.call({tool:'readContext',arguments:{}});
    assert.equal(input.inputHash,snapshotReceipt.inputHash);assert.equal(input.input.includes('私有草稿'),false);
    const before=facts(join(f.root,projectId)),call={tool:'submitCandidate',arguments:{requestId:newId(),output:{schema:'text/v1',text:'夜。雨已经停了。\n她读完信，推开窗。\n远处传来第一班列车的声音。'},sources:context.materials.map(m=>m.reference)}};
    const accepted=tools.call(call),conflictCall={...call,arguments:{...call.arguments,requestId:newId(),output:{schema:'text/v1',text:'合成晚到输出，保全但不创建错误父链。'}}},conflict=tools.call(conflictCall);
    assert.equal(accepted.status,'accepted');assert.equal(conflict.status,'conflict');assert.deepEqual(tools.call(call),accepted);
    const after=facts(join(f.root,projectId));for(const table of ['working_drafts','edit_conflicts','decisions','selection_history'])assert.deepEqual(after[table],before[table]);
    const snap=()=>f.core.query({projectId,type:'workspaceDocument',branchId:p.branchId,objectId:p.objectId});
    assert.equal(snap().state.selection,p.first.revisionId);
    const page=await chrome.page(host.url);await page.wait("document.querySelectorAll('[data-project]').length===2");
    await page.click(`[data-project="${projectId}"]`);await page.click(`[data-document="${p.objectId}"]`);
    await page.wait(`!${ui('editor-panel')}.hidden && !${ui('editor')}.disabled`);
    assert.equal(await page.evaluate(`${ui('editor')}.value`),'创作者的私有草稿：还没决定如何继续。');
    for(const [id,value]of [['left-revision',p.candidate.revisionId],['right-revision',accepted.revisionId]])await page.evaluate(`${ui(id)}.value=${JSON.stringify(value)};${ui(id)}.dispatchEvent(new Event('change'));`);
    assert.ok(await page.evaluate("document.querySelectorAll('.different-left,.different-right').length>0"));
    assert.ok((await page.evaluate(`${ui('right-meta')}.textContent`)).includes(accepted.revisionId));
    if(capture){const bytes=await page.screenshot(),name=p.serial?'serial-agent-comparison.png':'short-agent-comparison.png';writeFileSync(join(capture,name),bytes,{flag:'wx'});screenshots.push({name,sha256:hash(bytes)});}
    for(const action of ['approve','adopt']) {
      await page.click('#'+action);await page.wait(`${ui('review-dialog')}.open`);
      assert.equal(await page.evaluate(`${ui('review-text')}.textContent`),call.arguments.output.text);
      await page.fill('#answer',await page.evaluate(`${ui('challenge')}.textContent`));await page.click('#confirm');
      await page.wait(`${ui('message')}.textContent.includes('已记录${action==='approve'?'批准':'采用'}')`);
      assert.equal(snap().state.selection,action==='approve'?p.first.revisionId:accepted.revisionId);
    }
    assert.equal(snap().reviews.at(-1).actorId,f.member.actorId);
    assert.deepEqual(facts(join(f.root,projectId)).working_drafts,before.working_drafts);
    const provenance=tools.call({tool:'candidateResult',arguments:{candidateId:accepted.candidateId}});
    const rejected=tools.call({tool:'candidateResult',arguments:{candidateId:conflict.candidateId}});
    assert.equal(rejected.output.text,conflictCall.arguments.output.text);
    const queries=[{projectId,type:'workspaceDocument',branchId:p.branchId,objectId:p.objectId},
      {projectId,type:'rebuildContext',snapshotId:binding.snapshotId},
      ...[accepted,conflict].map(r=>({projectId,type:'agentCandidate',candidateId:r.candidateId})),
      {projectId,type:'candidateForRevision',revisionId:accepted.revisionId}].map(query=>({query,result:f.core.query(query)}));
    const directory=join(f.root,projectId),tables=facts(directory),blobs=contentBytes(directory),backup=join(parent,'backup-'+projectId),expected=join(parent,'expected-'+projectId+'.json');
    writeFileSync(expected,JSON.stringify({projectId,tables,blobs,queries}),{flag:'wx'});
    const manifest=createBackup({root:f.root,projectId,destination:backup});
    const profile=`(version 1)(allow default)(deny network*)(deny file-read* (subpath ${JSON.stringify(realpathSync(f.root))}))`;
    const args=['-p',profile,process.execPath,fileURLToPath(new URL('../../../tests/p0d-restore.mjs',import.meta.url)),backup,join(parent,'restored-'+projectId),realpathSync(directory),expected];
    const child=spawnSync('/usr/bin/sandbox-exec',args,{encoding:'utf8',env:{PATH:process.env.PATH},timeout:60000,maxBuffer:8*1024*1024});
    const isolation={command:['sandbox-exec',...args],exitCode:child.status,stdout:child.stdout,stderr:child.stderr,error:child.error?.message??null};
    scenarios.push({kind:p.serial?'three-episode serial':'zero-episode short film',context,binding,basis,call,accepted,conflictCall,conflict,provenance,rejected,
      p1:{comparison:[p.candidate.revisionId,accepted.revisionId],readAndCompared:true,approvedSeparately:true,adoptedBy:f.member.actorId,draftsUnchanged:true},schemaVersion:manifest.schemaVersion,isolation});
    assert.equal(child.status,0,JSON.stringify(isolation));assert.deepEqual(facts(directory),tables);assert.deepEqual(contentBytes(directory),blobs);
    assert.equal(new Core(f.root).query({projectId,type:'agentCandidate',candidateId:conflict.candidateId}).output.text,rejected.output.text);
    await page.close();
  }
  assert.equal(chrome.errors.length,0,JSON.stringify(chrome.errors));
  console.log(JSON.stringify({passed:true,browser:{product:version.product,protocolVersion:version.protocolVersion},scenarios,screenshots,
    limits:['Synthetic content, synthetic control basis and synthetic member using real Chrome/HTTP/Core human confirmation; not real creator usability or model quality.','No executor, real delegation, adapter or external calls; restored provenance does not grant permission.']},null,2));
} catch(e) {console.log(JSON.stringify({passed:false,scenarios,screenshots,error:{code:e.code,message:e.message,stack:e.stack}},null,2));process.exitCode=1;}
finally {if(chrome)await chrome.close();if(host)await host.close();rmSync(parent,{recursive:true,force:true});}
