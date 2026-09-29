import assert from 'node:assert/strict';
import { mkdtempSync,realpathSync,writeFileSync,rmSync,mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { executionFixture } from '../../../tests/execution-fixture.mjs';
import { browser } from '../../../tests/browser-driver.mjs';
import { startWorkspace } from '../../../src/workspace.mjs';
import { Core } from '../../../src/core.mjs';
import { createBackup } from '../../../src/backup.mjs';
import { facts,contentBytes } from '../../../tests/p0d-support.mjs';
import { hash } from '../../../src/contracts.mjs';
const cleanup=[],t={after:f=>cleanup.push(f)},parent=realpathSync(mkdtempSync(join(tmpdir(),'p2c-demo-'))),scenarios=[],capture=process.argv[2];
if(capture)mkdirSync(capture,{recursive:true});
let chrome,host;
function step(s,runId,workerId) {
  const input={mode:'step',root:s.root,projectId:s.projectId,runId,workerId};
  const args=[fileURLToPath(new URL('../../../tests/execution-worker.mjs',import.meta.url))];
  const r=spawnSync(process.execPath,args,{input:JSON.stringify(input),encoding:'utf8',env:{PATH:process.env.PATH},timeout:30000,maxBuffer:16*1024*1024});
  const raw={command:['node',...args],input,exitCode:r.status,stdout:r.stdout,stderr:r.stderr,error:r.error?.message??null};
  assert.equal(r.status,0,JSON.stringify(raw));return {...raw,view:JSON.parse(r.stdout).result};
}
try {
  chrome=await browser();const browserVersion=chrome.version;
  for(const count of [0,60]) {
    const s=await executionFixture(t,count),run=s.start(),first=step(s,run.runId,'independent-process-1');
    const policy={actorId:s.members[0].actorId,projects:[{projectId:s.projectId,branchId:s.branch,members:s.members}]};
    host=await startWorkspace({root:s.root,policy});
    const page=await chrome.page(host.url);
    await page.wait("document.querySelectorAll('[data-project]').length===1");
    await page.click(`[data-project="${s.projectId}"]`);await page.click(`[data-document="${s.binding.documentId}"]`);
    await page.wait("!document.getElementById('editor-panel').hidden && !document.getElementById('editor').disabled");
    const candidate=s.query('agentCandidate',{candidateId:first.view.workItems[0].candidateId});
    await page.evaluate(`document.getElementById('right-revision').value=${JSON.stringify(candidate.revisionId)};document.getElementById('right-revision').dispatchEvent(new Event('change'));`);
    assert.ok((await page.evaluate("document.getElementById('right-meta').textContent")).includes(candidate.revisionId));
    let screenshot=null;
    if(capture) {const bytes=await page.screenshot(),name=count?'serial-execution-candidate.png':'short-execution-candidate.png';writeFileSync(join(capture,name),bytes,{flag:'wx'});screenshot={name,sha256:hash(bytes)};}
    const beforeClose=s.run(run.runId);await page.close();await host.close();host=null;
    assert.deepEqual(new Core(s.root).query({projectId:s.projectId,type:'executionRun',runId:run.runId}),beforeClose);
    const changed=s.revision(s.importedRevision.objectId,'上游输入变化，第二次迭代必须使用本修订。',[s.importedRevision.revisionId]);
    const second=step(s,run.runId,'independent-process-2'),w2=second.view.workItems[1];
    assert.equal(second.view.status,'completed');assert.equal(w2.predecessorCandidateId,candidate.candidateId);
    assert.notEqual(w2.binding.snapshotId,first.view.workItems[0].binding.snapshotId);
    assert.ok(w2.sources.some(r=>r.revisionId===changed.revisionId));
    const beforeNoop=facts(join(s.root,s.projectId)),noop=step(s,run.runId,'independent-process-3');
    assert.deepEqual(noop.view,second.view);assert.deepEqual(facts(join(s.root,s.projectId)),beforeNoop);
    // Preserve a failed and an unfinished artifact, too, not just happy-path outputs.
    const last=s.query('contextSnapshot',{snapshotId:w2.binding.snapshotId}),request=structuredClone(last.request);
    const resultCandidate=s.query('agentCandidate',{candidateId:w2.candidateId});
    request.materials.find(m=>m.reference.documentId===s.binding.documentId).reference.revisionId=resultCandidate.revisionId;
    const snap=s.core.execute(s.command('createContextSnapshot',request));
    const pending=s.call('createExecutionRun',{...s.spec,binding:{...s.binding,snapshotId:snap.snapshotId,inputHash:snap.inputHash,expectedHead:resultCandidate.revisionId}});
    const failed=s.claim(pending.workId,'failed-mock');s.stage(failed,'失败尝试的保留产物');s.call('failExecutionAttempt',{attemptId:failed.attemptId,workerId:failed.workerId,reason:'synthetic failure'});
    const unfinished=s.claim(pending.workId,'unfinished-mock');s.stage(unfinished,'未完成尝试的保留产物，不是假候选');
    host=await startWorkspace({root:s.root,policy});await host.close();host=null;
    assert.deepEqual(s.run(run.runId),second.view);
    const queries=[{type:'executionRuns'},...s.query('executionRuns').map(r=>({type:'executionRun',runId:r.runId})),
      ...s.query('contextSnapshots').map(r=>({type:'contextSnapshot',snapshotId:r.snapshotId})),
      ...second.view.workItems.map(w=>({type:'agentCandidate',candidateId:w.candidateId})),
      {type:'workspaceDocument',branchId:s.branch,objectId:s.binding.documentId}].map(q=>{const query={projectId:s.projectId,...q};return {query,result:s.core.query(query)};});
    const directory=join(s.root,s.projectId),tables=facts(directory),blobs=contentBytes(directory),backup=join(parent,'backup-'+count),expected=join(parent,'expected-'+count+'.json');
    writeFileSync(expected,JSON.stringify({projectId:s.projectId,tables,blobs,queries}),{flag:'wx'});
    const manifest=createBackup({root:s.root,projectId:s.projectId,destination:backup});
    const profile=`(version 1)(allow default)(deny network*)(deny file-read* (subpath ${JSON.stringify(realpathSync(s.root))}))`;
    const args=['-p',profile,process.execPath,fileURLToPath(new URL('./restore.mjs',import.meta.url)),backup,join(parent,'restored-'+count),realpathSync(directory),expected];
    const child=spawnSync('/usr/bin/sandbox-exec',args,{encoding:'utf8',env:{PATH:process.env.PATH},timeout:60000,maxBuffer:16*1024*1024});
    const isolation={command:['sandbox-exec',...args],exitCode:child.status,stdout:child.stdout,stderr:child.stderr,error:child.error?.message??null};
    scenarios.push({episodeCount:count,spec:s.spec,first,second,noop,screenshot,uiClosedAndHostReopened:true,upstreamChange:changed,
      pending:s.run(pending.runId),schemaVersion:manifest.schemaVersion,isolation});
    assert.equal(child.status,0,JSON.stringify(isolation));assert.deepEqual(facts(directory),tables);assert.deepEqual(contentBytes(directory),blobs);
  }
  assert.equal(chrome.errors.length,0,JSON.stringify(chrome.errors));
  console.log(JSON.stringify({passed:true,browser:browserVersion,scenarios,limits:['Synthetic mock only; no model session, provider or remote materials.','UI reads P1 candidates; execution controls/UI are future P2g.','Reading restored facts never grants execution permission or dispatches work.']},null,2));
} catch(e) {console.log(JSON.stringify({passed:false,scenarios,error:{message:e.message,code:e.code,stack:e.stack}},null,2));process.exitCode=1;}
finally {if(host)await host.close();if(chrome)await chrome.close();for(const f of cleanup.reverse())f();rmSync(parent,{recursive:true,force:true});}
