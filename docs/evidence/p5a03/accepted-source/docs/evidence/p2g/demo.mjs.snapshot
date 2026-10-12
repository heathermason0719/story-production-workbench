import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { browser } from '../../../tests/browser-driver.mjs';
import { workspaceFixture } from '../../../tests/workspace-fixture.mjs';
import { Core, newId } from '../../../src/core.mjs';
import { createBackup } from '../../../src/backup.mjs';
import { facts, contentBytes } from '../../../tests/p0d-support.mjs';
import { request, material } from '../../../tests/context-fixture.mjs';
import { delegationFor } from '../../../src/control.mjs';

// Oracle: docs/delivery.md P2g-01..04, docs/PROJECT.md's current-instruction
// precedence, and docs/domain.md's persistent control/recovery contract.
// Everything here is synthetic local mock work; no real model or media call.
const parent=realpathSync(mkdtempSync(join(tmpdir(),'p2g-demo-')));
const capture=process.argv[2];
if(capture)mkdirSync(capture,{recursive:true});
const f=await workspaceFixture(parent);
const command=(p,type,payload)=>({projectId:p.projectId,commandId:newId(),type,expectedVersion:null,payload});
const members=[f.member,{actorId:newId(),name:'合成协作成员',uid:process.getuid()}];
const allActions=['edit','organize','approveRevision','adoptRevision'];
const fActions=[...allActions,'controlAgent','executeAgent'];
const policy={actorIds:members.map(m=>m.actorId),projects:f.projects.map(p=>({projectId:p.projectId,branchId:p.branchId,members,
  access:[{actorId:members[0].actorId,actions:fActions},{actorId:members[1].actorId,actions:allActions}]}))};
const policyPath=join(parent,'policy.json');
writeFileSync(policyPath,JSON.stringify(policy),{mode:0o600,flag:'wx'});
const core=new Core(f.root,{members,confirm:async(_view,challenge)=>challenge});
// A target and adjacent, unrelated documents make isolation checks observable.
for(const p of f.projects){
  const session=core.openReviewSession(p.projectId,members[1].actorId);
  const support=[];
  if(p.serial)for(const position of [13,14]){
    const episode=core.execute(command(p,'createEpisode',{name:`合成第 ${position} 集`,position}));
    const document=core.execute(command(p,'createDocument',{name:`第 ${position} 集剧本`,purpose:'script',episodeId:episode.objectId}));
    support.push(document.objectId);
  }
  const intent=core.query({projectId:p.projectId,type:'documents'}).find(d=>d.purpose==='intent');
  support.push(intent.objectId);p.support=support;
  for(const objectId of support){
    const revision=core.executeHumanRevision(command(p,'createRevision',{objectId,branchId:p.branchId,parentRevisionIds:[],expectedHead:null,
      content:{schema:'text/v1',text:`第二成员保留的独立文档 ${objectId}`},inputs:[]}),session);
    p.supportRevisions??=[];p.supportRevisions.push(revision);
    core.executeHumanRevision(command(p,'saveDraft',{homeBranchId:p.branchId,branchId:p.branchId,objectId,baseRevisionId:revision.revisionId,
      expectedDraftVersion:0,text:`第二成员独立草稿 ${objectId}`}),session);
  }
  if(p.serial){
    const actor=core.openReviewSession(p.projectId,members[0].actorId),sourceRevisionId=p.supportRevisions[0].revisionId;
    for(const type of ['approveRevision','adoptRevision']){
      const review=command(p,type,{objectId:p.support[0],branchId:p.branchId,revisionId:sourceRevisionId,
        expectedSelection:0,baseline:'current',reason:'合成相邻第十三集准确输入基线'});
      core.execute({...review,approvalToken:await core.confirmReview(review,actor)});
    }
    assert.equal(core.query({projectId:p.projectId,type:'branchObject',branchId:p.branchId,objectId:p.support[0]}).selection,sourceRevisionId);
  }
}
const scenarios=[],screenshots=[],browsers=[];
let host;
const ui=id=>`document.getElementById(${JSON.stringify(id)})`;
const branchQueries=new Set(['workspaceDocument','workspaceReading','workspaceOverview','branchObject','effectiveControl']);
const query=(p,type,extra={},target=core)=>target.query({projectId:p.projectId,type,...(branchQueries.has(type)?{branchId:p.branchId}:{}),...extra});
const snap=(p,target=core)=>query(p,'workspaceDocument',{objectId:p.objectId},target);
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const select=(page,id,value)=>page.evaluate(`${ui(id)}.value=${JSON.stringify(value)};${ui(id)}.dispatchEvent(new Event('change'));`);
async function authority(root=f.root,original=null,memberPolicy=policyPath) {
  const hostScript=fileURLToPath(new URL('../p1f/host.mjs',import.meta.url));
  const profile=original?`(version 1)(allow default)(deny network*)(allow network-inbound (local ip "localhost:*"))(allow network-outbound (remote ip "localhost:*"))(allow network-bind (local ip "localhost:*"))(deny file-read* (subpath ${JSON.stringify(realpathSync(f.root))}))`:null;
  const args=profile?['-p',profile,process.execPath,hostScript,root,memberPolicy,original]:[hostScript,root,memberPolicy];
  const child=spawn(profile?'/usr/bin/sandbox-exec':process.execPath,args,{stdio:['ignore','pipe','pipe'],env:{PATH:process.env.PATH}});
  const done=once(child,'exit');let stdout='',stderr='';child.stderr.on('data',b=>stderr+=b);
  const ready=await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{child.kill('SIGKILL');reject(Error('Workspace startup timeout: '+stderr));},15000);
    child.once('error',error=>{clearTimeout(timer);reject(error);});
    child.once('exit',()=>{clearTimeout(timer);reject(Error('Workspace startup failed: '+stderr));});
    child.stdout.on('data',bytes=>{stdout+=bytes;if(stdout.includes('\n')){clearTimeout(timer);resolve(JSON.parse(stdout.split('\n')[0]));}});
  });
  return {...ready,pid:child.pid,close:async(signal='SIGTERM')=>{
    child.kill(signal);
    const timeout=setTimeout(()=>child.kill('SIGKILL'),5000);timeout.unref();
    try{await done;}finally{clearTimeout(timeout);}
  }};
}
async function open(index,p,root=f.root) {
  if(!browsers[index])browsers[index]=await browser();
  const address=new URL(host.sessions[index].url);
  address.search=new URLSearchParams({project:p.projectId,document:p.objectId});
  const page=await browsers[index].page(address.href);
  await page.wait(`!${ui('editor-panel')}.hidden && !${ui('editor')}.disabled`);
  assert.ok((await page.evaluate(`${ui('member')}.textContent`)).includes(members[index].actorId));
  return page;
}
async function decide(page,p,revisionId,action) {
  await select(page,'right-revision',revisionId);
  await page.click('#'+action);await page.wait(`${ui('review-dialog')}.open`);
  assert.ok((await page.evaluate(`${ui('review-summary')}.textContent`)).includes(revisionId));
  await page.fill('#answer',await page.evaluate(`${ui('challenge')}.textContent`));
  await page.click('#confirm');await page.wait(`${ui('message')}.textContent.includes('已记录${action==='approve'?'批准':'采用'}')`);
}
async function shot(page,name) {
  if(!capture)return;
  const bytes=await page.screenshot();writeFileSync(join(capture,name),bytes,{flag:'wx'});
  screenshots.push({name,sha256:hash(bytes)});
}
async function until(check,label,timeout=15000){const end=Date.now()+timeout;while(Date.now()<end){const value=await check();if(value)return value;await new Promise(resolve=>setTimeout(resolve,50));}throw Error('Timed out waiting for '+label);}
async function clickAgent(page,id,version){
  await page.click('#agent-'+id);
  await page.wait(`${ui('agent-state')}.textContent.includes('权威控制版本 ${version}')`);
  assert.equal(await page.evaluate(`${ui('message')}.classList.contains('error')`),false,await page.evaluate(`${ui('message')}.textContent`));
}
async function controlVersion(p){return query(p,'projectControl').version;}
function formalQueries(p,target=core) {
  const queries=[{type:'projectControl'},{type:'effectiveControl',branchId:p.branchId,documentId:p.objectId,responsibility:'writing'},
    {type:'workspaceDocument',branchId:p.branchId,objectId:p.objectId},{type:'workspaceReading',branchId:p.branchId},
    ...query(p,'executionRuns',{},target).map(run=>({type:'executionRun',runId:run.runId}))];
  return queries.map(extra=>{const q={projectId:p.projectId,...extra};return {query:q,result:target.query(q)};});
}
async function restore(p) {
  const directory=join(f.root,p.projectId),backup=join(parent,'backup-'+p.projectId),destination=join(parent,'restored-'+p.projectId);
  const expected={projectId:p.projectId,tables:facts(directory),blobs:contentBytes(directory),queries:formalQueries(p)};
  const expectedPath=join(parent,'expected-'+p.projectId+'.json');
  writeFileSync(expectedPath,JSON.stringify(expected),{mode:0o600,flag:'wx'});
  const manifest=createBackup({root:f.root,projectId:p.projectId,destination:backup});
  const profile=`(version 1)(allow default)(deny network*)(deny file-read* (subpath ${JSON.stringify(realpathSync(f.root))}))`;
  const args=['-p',profile,process.execPath,fileURLToPath(new URL('./restore.mjs',import.meta.url)),backup,destination,realpathSync(directory),expectedPath];
  const result=spawnSync('/usr/bin/sandbox-exec',args,{encoding:'utf8',env:{PATH:process.env.PATH},timeout:60000,maxBuffer:16*1024*1024});
  assert.equal(result.status,0,JSON.stringify({error:result.error?.message??null,stderr:result.stderr,stdout:result.stdout}));
  assert.deepEqual(facts(directory),expected.tables);assert.deepEqual(contentBytes(directory),expected.blobs);
  return {destination,manifest,offline:JSON.parse(result.stdout)};
}
function runs(p,target=core){return query(p,'executionRuns',{},target).map(r=>query(p,'executionRun',{runId:r.runId},target));}
function candidates(p,run,target=core){return run.workItems.filter(w=>w.candidateId).map(w=>query(p,'agentCandidate',{candidateId:w.candidateId},target));}
function documentFacts(value){const {branch,...facts}=value;return facts;}
async function agentSet(page,id,value){await page.fill('#agent-'+id,String(value));}
async function assertVisibleOverride(page,p,runId){
  const effective=query(p,'effectiveControl',{documentId:p.objectId,responsibility:'writing'});
  const record=query(p,'projectControl').overrides.find(r=>r.id===effective.reason.id);
  assert.ok(record);assert.equal(record.payload.expiresAt,null);
  await page.wait(`${ui('agent-facts')}.textContent.includes(${JSON.stringify(record.id)})`);
  const visible=await page.evaluate(`(()=>{
    const facts=Object.fromEntries([...document.querySelectorAll('#agent-facts>div')].map(box=>[box.querySelector('strong').textContent,box.querySelector('span').textContent]));
    const run=[...document.querySelectorAll('#agent-runs article')].find(box=>box.querySelector('h4').textContent.includes(${JSON.stringify(runId)}));
    return {facts,runFound:!!run,runSummary:run?.querySelector('p')?.textContent??null};
  })()`);
  const override=visible.facts['当前生效的即时覆盖'],scope=visible.facts['当前范围'];
  assert.ok(override.includes(record.actor.name??record.actor.actorId));
  assert.ok(override.includes(record.payload.text));
  assert.ok(override.includes(record.id));
  assert.ok(override.includes('直到被替代'));
  for(const expected of [p.branchId,p.objectId,'writing'])assert.ok(scope.includes(expected));
  assert.equal(visible.runFound,true);
  assert.match(visible.runSummary,/需核对|已停止|控制已改变|输入版本已改变|授权已撤销|调用授权已到期/);
  return {actor:record.actor.actorId,reason:record.payload.text,scopeDocumentId:p.objectId,untilSuperseded:true,runBlocked:true};
}
async function selectAdjacentSerialMaterial(page,p){
  if(!p.serial)return;
  const documentId=p.support[0],revisionId=p.supportRevisions[0].revisionId;
  const checkbox=`[data-agent-document="${documentId}"]`,revision=`[data-agent-material-revision="${documentId}"]`;
  await page.wait(`!${ui('agent-default')}.disabled`);
  await page.evaluate(`(()=>{const box=document.querySelector(${JSON.stringify(checkbox)});if(!box.checked){box.checked=true;box.dispatchEvent(new Event('change',{bubbles:true}));}})()`);
  await page.wait(`document.querySelector(${JSON.stringify(revision)}).value===${JSON.stringify(revisionId)} && !document.querySelector(${JSON.stringify(revision)}).disabled`).catch(async error=>{
    const state=await page.evaluate(`(()=>{const check=document.querySelector(${JSON.stringify(checkbox)}),select=document.querySelector(${JSON.stringify(revision)});return {checked:check.checked,disabled:select.disabled,value:select.value,count:select.options.length,message:${ui('message')}.textContent};})()`);
    throw Error(`${error.message.slice(0,150)}; material=${JSON.stringify(state)}`);
  });
  assert.equal(await page.evaluate(`document.querySelector(${JSON.stringify(`[data-agent-document="${p.support[1]}"]`)}).checked`),false);
}
function assertSerialSnapshots(p,run,accepted){
  if(!p.serial)return null;
  const source13=p.support[0],sourceRevision13=p.supportRevisions[0].revisionId,excluded14=p.support[1];
  const snapshots=run.workItems.map(w=>query(p,'contextSnapshot',{snapshotId:w.binding.snapshotId}));
  assert.equal(snapshots.length,2);
  for(const [index,snapshot] of snapshots.entries()){
    const refs=snapshot.request.materials.map(m=>m.reference);
    assert.equal(refs.length,2);
    assert.deepEqual(new Set(refs.map(r=>r.documentId)),new Set([p.objectId,source13]));
    assert.equal(refs.find(r=>r.documentId===p.objectId).revisionId,index===0?p.candidate.revisionId:accepted[0].revisionId);
    assert.equal(refs.find(r=>r.documentId===source13).revisionId,sourceRevision13);
    assert.equal(refs.some(r=>r.documentId===excluded14),false);
  }
  return {adjacentDocumentId:source13,adjacentRevisionId:sourceRevision13,excludedDocumentId:excluded14,snapshotIds:snapshots.map(s=>s.snapshotId)};
}
async function agentControl(page,p,button,text,target=core){
  await agentSet(page,'direction',text);const before=query(p,'projectControl',{},target).version;
  await page.click('#agent-'+button);
  await until(()=>query(p,'projectControl',{},target).version===before+1,'agent '+button+' control',5000).catch(async error=>{
    throw Error(`${error.message}; UI message=${await page.evaluate(`${ui('message')}.textContent`)}; control version=${query(p,'projectControl',{},target).version}`);
  });
  await page.wait(`${ui('agent-state')}.textContent.includes('权威控制版本 ${before+1}')`);
  assert.ok((await page.evaluate(`${ui('agent-pending')}.textContent`)).includes('已持久记录'));
}
async function agentAuthorize(page,p,text,calls=4,target=core){
  await agentSet(page,'calls',calls);await agentControl(page,p,'authorize',text,target);
  const id=await page.evaluate(`${ui('agent-authorization')}.value`);assert.ok(id);return id;
}
async function defaultWithLostResponse(page,p,text){
  await agentSet(page,'direction',text);
  const before=query(p,'projectControl').version;
  await page.evaluate(`(()=>{const original=window.fetch;window.fetch=async(...args)=>{
    const response=await original(...args);
    if(!window.__p2gLostResponse&&String(args[0]).includes('/api/agent-control')){
      window.__p2gLostResponse=true;throw new TypeError('synthetic response loss');
    }
    return response;
  };})()`);
  await page.click('#agent-default');
  await until(()=>query(p,'projectControl').version===before+1,'first default control persisted');
  await page.wait(`!${ui('agent-retry')}.hidden`);
  assert.ok((await page.evaluate(`${ui('agent-pending')}.textContent`)).includes('等待确认'));
  await page.click('#agent-retry');
  await page.wait(`${ui('agent-retry')}.hidden && ${ui('agent-state')}.textContent.includes('权威控制版本 ${before+1}')`);
  assert.equal(await page.evaluate(`${ui('message')}.classList.contains('error')`),false);
  assert.ok((await page.evaluate(`${ui('message')}.textContent`)).includes('已确认持久化'));
  assert.equal(query(p,'projectControl').version,before+1);
  assert.equal(query(p,'projectControl').history.filter(r=>r.kind==='setCreationContract').length,1);
  return true;
}
async function agentStart(page,p,revisionId,iterations,target=core){
  await select(page,'agent-revision',revisionId);await agentSet(page,'iterations',iterations);
  const before=new Set(query(p,'executionRuns',{},target).map(r=>r.runId));await page.click('#agent-start');
  return until(()=>{const item=query(p,'executionRuns',{},target).find(r=>!before.has(r.runId));
    return item?query(p,'executionRun',{runId:item.runId},target):null;},'durable run');
}
async function agentStartSubmitted(page,p,revisionId,iterations){
  await select(page,'agent-revision',revisionId);await agentSet(page,'iterations',iterations);
  const before=new Set(query(p,'executionRuns').map(r=>r.runId)),seen=[],begin=Date.now();
  const submitted=until(()=>{
    const item=query(p,'executionRuns').find(r=>!before.has(r.runId));if(!item)return null;
    const run=query(p,'executionRun',{runId:item.runId}),status=run.workItems[0]?.attempts[0]?.runtime?.status??run.workItems[0]?.status;
    if(seen.at(-1)?.status!==status)seen.push({ms:Date.now()-begin,status});
    return status==='submitted'?run:null;
  },'submitted mock attempt',5000);
  try{const [run]=await Promise.all([submitted,page.click('#agent-start')]);return run;}
  catch(error){
    const all=runs(p),latest=all.find(r=>!before.has(r.runId)),summary={countBefore:before.size,countAfter:all.length,status:latest?.status,
      workItems:latest?.workItems.map(w=>({status:w.status,attempts:w.attempts.map(a=>a.runtime?.status)})),seen};
    throw Error(`${error.message}; ${JSON.stringify(summary)}`);
  }
}
function prepareFailureAndUnknown(p,revisionId,authorizationId){
  // The authority is stopped here. These are trusted local synthetic outcome
  // facts, not a simulated model response and not a UI-created quality result.
  const effective=query(p,'effectiveControl',{documentId:p.objectId,responsibility:'writing'});
  assert.equal(effective.startRevisionId,revisionId);
  const s={projectId:p.projectId,branch:p.branchId};
  const context=request(s,[material(s,{objectId:p.objectId,revisionId},'exploration')],{delegation:delegationFor(effective)});
  const snapshot=core.execute(command(p,'createContextSnapshot',context));
  const policy={authorizationId,responsibility:'writing',executor:{id:'mock-text',version:'1',model:'synthetic'}};
  const binding={projectId:p.projectId,branchId:p.branchId,documentId:p.objectId,snapshotId:snapshot.snapshotId,inputHash:snapshot.inputHash,
    expectedHead:revisionId,toolId:'workspace-mock-writer',allowedTools:['readContext','candidateResult','submitCandidate']};
  const host=core.controlledExecutionHost(policy),result={};
  for(const status of ['failed','unknown']){
    const run=host.execute(command(p,'createExecutionRun',{responsibility:'writing',binding,maxIterations:1,maxAttempts:2}));
    const workerId='p2g-synthetic-'+status;
    const attempt=host.execute(command(p,'claimExecutionWork',{workId:run.workId,workerId,leaseMs:1000}));
    host.submit(command(p,'admitControlledSubmission',{attemptId:attempt.attemptId,workerId}),attempt.leaseKey,()=>({processId:process.pid}));
    host.execute(command(p,'recordControlledOutcome',{attemptId:attempt.attemptId,workerId,status,
      diagnostic:status==='failed'?'SYNTHETIC_VERIFIED_FAILURE':'SYNTHETIC_ACCEPTED_DISCONNECT',usage:null}),attempt.leaseKey);
    const view=query(p,'executionRun',{runId:run.runId});
    assert.equal(view.workItems[0].attempts[0].runtime.status,status);
    const submissions=view.workItems[0].attempts[0].runtime.events.filter(e=>e.kind==='admitControlledSubmission').length;
    assert.equal(submissions,1);
    result[status]={runId:run.runId,attemptId:attempt.attemptId,leaseUntil:attempt.leaseUntil,submissions};
  }
  return result;
}

try {
  host=await authority();
  for(const p of f.projects) {
    const label=p.serial?'serial':'short',before=snap(p),otherBefore=p.support.map(objectId=>documentFacts(query(p,'workspaceDocument',{objectId})));
    let page=await open(0,p);
    assert.equal(query(p,'workspaceOverview').episodes.length,p.serial?3:0);
    await page.wait(`!${ui('agent-panel')}.hidden`);
    assert.equal(query(p,'effectiveControl',{documentId:p.objectId,responsibility:'writing'}).mode,'unassigned');
    await select(page,'agent-revision',p.candidate.revisionId);
    await agentSet(page,'iterations',2);
    await selectAdjacentSerialMaterial(page,p);
    const initialDirection='合成方向：保留雨夜来信的悬念，连续提出两版文字候选。';
    if(p.serial)await agentControl(page,p,'default',initialDirection);
    else scenarios.push({lostResponseRetrySameControlOnce:await defaultWithLostResponse(page,p,initialDirection)});
    assert.equal(query(p,'effectiveControl',{documentId:p.objectId,responsibility:'writing'}).mode,'delegate');
    const authorizationId=await agentAuthorize(page,p,'仅准许本机合成 mock 文字提交四次。');
    const started=await agentStart(page,p,p.candidate.revisionId,2);
    const completed=await until(()=>runs(p).find(r=>r.runId===started.runId&&r.status==='completed'),'two mock iterations',20000);
    const accepted=candidates(p,completed);assert.equal(accepted.length,2);
    assert.equal(completed.workItems[1].predecessorCandidateId,accepted[0].candidateId);
    const serialMaterials=assertSerialSnapshots(p,completed,accepted);
    assert.equal(snap(p).state.selection,p.first.revisionId);
    await page.click('#agent-refresh');
    await page.wait(`document.querySelectorAll('[data-agent-revision]').length>=2`);
    await page.click(`[data-agent-revision="${accepted[1].revisionId}"]`);
    await page.wait(`${ui('right-revision')}.value===${JSON.stringify(accepted[1].revisionId)}`);
    assert.ok((await page.evaluate(`${ui('right-meta')}.textContent`)).includes(accepted[1].revisionId));
    await shot(page,label+'-candidate.png');
    await decide(page,p,accepted[1].revisionId,'approve');
    assert.equal(snap(p).state.selection,p.first.revisionId);
    await decide(page,p,accepted[1].revisionId,'adopt');
    assert.equal(snap(p).state.selection,accepted[1].revisionId);
    assert.equal(snap(p).reviews.at(-1).actorId,members[0].actorId);
    assert.deepEqual(p.support.map(objectId=>documentFacts(query(p,'workspaceDocument',{objectId}))),otherBefore);

    // Normal page close/reopen reads the same candidate and adopted revision.
    await page.close();
    page=await open(0,p);
    await page.wait(`document.querySelector('[data-agent-revision="${accepted[1].revisionId}"]')!==null`);
    assert.equal(await page.evaluate(`${ui('selection')}.textContent`),accepted[1].revisionId);
    await shot(page,label+'-reopened.png');

    // A second run is deliberately interrupted while its first mock attempt
    // is submitted. The UI must show a current instruction that fences it.
    await select(page,'agent-authorization',authorizationId);
    await selectAdjacentSerialMaterial(page,p);
    let humanRevisionId=null;
    if(!p.serial){
      const collaborator=await open(1,p);
      await collaborator.fill('#editor','第二成员并发续写：先保留自己的文字，再明确留存。');
      await collaborator.wait(`${ui('dirty')}.textContent==='草稿已保存 · 尚未留存版本'`);
      const interrupted=await agentStartSubmitted(page,p,accepted[1].revisionId,2);
      await collaborator.click('#save');
      await collaborator.wait(`${ui('message')}.textContent.includes('已保存版本')`);
      humanRevisionId=snap(p).state.head;assert.notEqual(humanRevisionId,accepted[1].revisionId);
      assert.equal(query(p,'revision',{revisionId:humanRevisionId}).author.actorId,members[1].actorId);
      await agentControl(page,p,'takeover','用户立即接管当前剧本；旧 mock 计划不得继续提交。');
      assert.equal(query(p,'effectiveControl',{documentId:p.objectId,responsibility:'writing'}).mode,'takeover');
      await until(()=>runs(p).find(r=>r.runId===interrupted.runId)?.workItems[0]?.attempts[0]?.runtime?.status!=='submitted','takeover settlement');
      assert.equal(snap(p).state.head,humanRevisionId);
      assert.equal(snap(p).state.selection,accepted[1].revisionId);
      await collaborator.close();
      Object.assign(scenarios.at(-1),{kind:label,episodeCount:0,continuousRunId:started.runId,continuousCandidates:accepted.map(c=>c.revisionId),
        selectionAfterExplicitReview:accepted[1].revisionId,secondMemberRevision:humanRevisionId,interruptedRunId:interrupted.runId,
        override:'takeover',pageReopened:true});
    }else{
      const interrupted=await agentStartSubmitted(page,p,accepted[1].revisionId,2);
      await agentSet(page,'iterations',1);
      await select(page,'agent-revision',p.candidate.revisionId);
      await agentControl(page,p,'narrow','仅保留当前输入的一轮局部改写；中止旧范围。');
      const effective=query(p,'effectiveControl',{documentId:p.objectId,responsibility:'writing'});
      assert.equal(effective.mode,'narrow');assert.equal(effective.rule.maxIterations,1);
      assert.equal(snap(p).state.selection,accepted[1].revisionId);
      scenarios.push({kind:label,episodeCount:3,continuousRunId:started.runId,continuousCandidates:accepted.map(c=>c.revisionId),
        selectionAfterExplicitReview:accepted[1].revisionId,interruptedRunId:interrupted.runId,
        override:'narrow',narrowMaxIterations:effective.rule.maxIterations,serialMaterials,pageReopened:true});
    }
    await shot(page,label+'-intervened.png');
    // Closing the browser kills its process, then killing the authority drops
    // every in-memory UI/model session. Only the stored projection may resume.
    await browsers[0].close();browsers[0]=null;
    await host.close('SIGKILL');host=await authority();
    page=await open(0,p);
    await page.wait(`${ui('agent-facts')}.textContent.includes(${JSON.stringify(p.serial?'narrow':'takeover')})`);
    assert.equal(query(p,'effectiveControl',{documentId:p.objectId,responsibility:'writing'}).mode,p.serial?'narrow':'takeover');
    assert.equal(snap(p).state.selection,accepted[1].revisionId);
    scenarios.at(-1).browserSigkillAndAuthorityRestart=true;
    scenarios.at(-1).visibleOverride=await assertVisibleOverride(page,p,scenarios.at(-1).interruptedRunId);

    {
      // The creator repairs locally, records a new exact human start, then
      // delegates again under a fresh bounded authorization.
      await page.fill('#editor',p.serial?'用户收窄后明确续写：仅保留本集局部方向。':'用户接管后明确续写：保留第二成员内容，重定创作方向。');
      await page.wait(`${ui('dirty')}.textContent==='草稿已保存 · 尚未留存版本'`);
      await page.click('#save');await page.wait(`${ui('message')}.textContent.includes('已保存版本')`);
      const repaired=snap(p).state.head;assert.notEqual(repaired,humanRevisionId);
      await select(page,'agent-revision',repaired);await agentSet(page,'iterations',1);
      await selectAdjacentSerialMaterial(page,p);
      await agentControl(page,p,'delegate','从用户准确修订重新委派一轮局部返修。');
      assert.equal(query(p,'effectiveControl',{documentId:p.objectId,responsibility:'writing'}).startRevisionId,repaired);
      const newAuthorization=await agentAuthorize(page,p,'恢复后仅准许本机 mock 一轮继续。',2);
      const redelegated=await agentStart(page,p,repaired,1);
      const finished=await until(()=>runs(p).find(r=>r.runId===redelegated.runId&&r.status==='completed'),'redelegated mock completion',8000).catch(async error=>{
        const value=runs(p).find(r=>r.runId===redelegated.runId);
        const effective=query(p,'effectiveControl',{documentId:p.objectId,responsibility:'writing'}),grant=query(p,'projectControl').authorizations.find(a=>a.id===newAuthorization);
        throw Error(`${error.message}; run=${JSON.stringify({status:value?.status,workItems:value?.workItems.map(w=>({status:w.status,attempts:w.attempts.map(a=>({status:a.status,runtime:a.runtime?.status,diagnostic:a.runtime?.diagnostic,controlHash:a.runtime?.request?.controlHash}))}))})}; effective=${effective.controlHash}; grant=${grant?.payload?.controlHashes[0]?.controlHash}; events=${JSON.stringify(value?.events.slice(-3).map(e=>e.kind))}`);
      });
      const pending=candidates(p,finished)[0];assert.ok(pending);
      assert.equal(snap(p).state.selection,accepted[1].revisionId);
      // A newer human head must not redirect a pending review to latest.
      const collaboratorSession=core.openReviewSession(p.projectId,members[1].actorId);
      const newer=core.executeHumanRevision(command(p,'createRevision',{objectId:p.objectId,branchId:p.branchId,
        parentRevisionIds:[pending.revisionId],expectedHead:pending.revisionId,
        content:{schema:'text/v1',text:'第二成员的新头版本；待审 Agent 候选仍指向原准确修订。'},inputs:[]}),collaboratorSession).revisionId;
      assert.equal(snap(p).state.head,newer);
      await page.wait(`!${ui('editor')}.disabled`);await page.click('#refresh');
      await page.wait(`${ui('head')}.textContent===${JSON.stringify(newer)} && !${ui('editor')}.disabled`);
      await page.click(`[data-agent-revision="${pending.revisionId}"]`);
      await page.wait(`${ui('right-revision')}.value===${JSON.stringify(pending.revisionId)}`);
      assert.ok((await page.evaluate(`${ui('right-meta')}.textContent`)).includes(pending.revisionId));
      const reviewsBefore=snap(p).reviews.length;
      await page.click('#approve');await page.wait(`${ui('review-dialog')}.open`);
      assert.ok((await page.evaluate(`${ui('review-summary')}.textContent`)).includes(pending.revisionId));
      assert.equal(await page.evaluate(`${ui('review-text')}.textContent`),pending.output.text);
      await page.click('#cancel');await page.wait(`!${ui('review-dialog')}.open`);
      assert.equal(snap(p).reviews.length,reviewsBefore);
      assert.equal(snap(p).state.selection,accepted[1].revisionId);
      Object.assign(scenarios.at(-1),{repairedRevision:repaired,redelegatedRunId:redelegated.runId,newAuthorization,
        pendingRevision:pending.revisionId,newerHead:newer,pendingTargetRemainsExact:true,pendingReviewDialogExact:true});
    }
    await shot(page,label+'-reconnected.png');await page.close();
    assert.deepEqual(p.support.map(objectId=>documentFacts(query(p,'workspaceDocument',{objectId}))),otherBefore);
    // A stopped trusted host records two distinct synthetic diagnostics. On
    // reconnect the UI must show them without treating unknown as retryable.
    page=await open(0,p);
    await select(page,'agent-revision',scenarios.at(-1).newerHead);await agentSet(page,'iterations',1);
    await agentControl(page,p,'delegate','保留准确人工头，单独核对失败与未知运行状态。');
    const diagnosticAuthorization=await agentAuthorize(page,p,'仅供合成失败与未知状态核对的两次提交。',2);
    await page.close();await host.close('SIGKILL');
    const diagnostic=prepareFailureAndUnknown(p,scenarios.at(-1).newerHead,diagnosticAuthorization);
    host=await authority();page=await open(0,p);
    await page.wait(`${ui('agent-runs')}.textContent.includes('SYNTHETIC_VERIFIED_FAILURE') && ${ui('agent-runs')}.textContent.includes('SYNTHETIC_ACCEPTED_DISCONNECT')`);
    assert.ok((await page.evaluate(`${ui('agent-runs')}.textContent`)).includes('需核对'));
    await until(()=>Date.now()>diagnostic.unknown.leaseUntil+250,'unknown lease expiry',5000);
    await new Promise(resolve=>setTimeout(resolve,400));
    for(const [status,item] of Object.entries(diagnostic)){
      const view=query(p,'executionRun',{runId:item.runId});
      assert.equal(view.workItems[0].attempts.length,1);
      assert.equal(view.workItems[0].attempts[0].runtime.status,status);
      assert.equal(view.workItems[0].attempts[0].runtime.events.filter(e=>e.kind==='admitControlledSubmission').length,item.submissions);
    }
    Object.assign(scenarios.at(-1),{diagnosticsPreparedByTrustedSyntheticHost:diagnostic,
      failureAndUnknownVisibleAfterRestart:true,unknownLeaseExpired:true,unknownNeverAutomaticallyResubmitted:true});
    await shot(page,label+'-diagnostics.png');await page.close();
    const recovered=await restore(p);
    Object.assign(scenarios.at(-1),{restoredSchemaVersion:recovered.manifest.schemaVersion,offlineRestore:recovered.offline,
      unrelatedDocumentsAndDraftsUnchanged:true});
    {
      const subset={...policy,projects:policy.projects.filter(item=>item.projectId===p.projectId)};
      const subsetPath=join(parent,'restored-policy-'+p.projectId+'.json');
      writeFileSync(subsetPath,JSON.stringify(subset),{mode:0o600,flag:'wx'});
      await host.close();host=await authority(recovered.destination,join(f.root,p.projectId),subsetPath);
      const sourceFacts=facts(join(f.root,p.projectId)),restoredCore=new Core(recovered.destination);
      for(const [status,item] of Object.entries(diagnostic)){
        const view=query(p,'executionRun',{runId:item.runId},restoredCore);
        assert.equal(view.workItems[0].attempts.length,1);
        assert.equal(view.workItems[0].attempts[0].runtime.status,status);
        assert.equal(view.workItems[0].attempts[0].runtime.events.filter(e=>e.kind==='admitControlledSubmission').length,item.submissions);
      }
      page=await open(0,p,recovered.destination);
      await page.wait(`${ui('agent-facts')}.textContent.includes('delegate')`);
      await page.wait(`${ui('agent-runs')}.textContent.includes('SYNTHETIC_VERIFIED_FAILURE') && ${ui('agent-runs')}.textContent.includes('SYNTHETIC_ACCEPTED_DISCONNECT')`);
      await page.click(`[data-agent-revision="${scenarios.at(-1).pendingRevision}"]`);
      await page.wait(`${ui('right-revision')}.value===${JSON.stringify(scenarios.at(-1).pendingRevision)}`);
      scenarios.at(-1).restoredPendingTargetExact=true;
      await select(page,'agent-revision',scenarios.at(-1).newerHead);
      await agentSet(page,'iterations',1);
      await agentControl(page,p,'delegate','隔离恢复后从新的准确人工头重新委派。',restoredCore);
      const restoredAuthorization=await agentAuthorize(page,p,'隔离恢复后新增一轮本机 mock 许可。',1,restoredCore);
      const resumed=await agentStart(page,p,scenarios.at(-1).newerHead,1,restoredCore);
      const resumedRun=await until(()=>runs(p,restoredCore).find(r=>r.runId===resumed.runId&&r.status==='completed'),'restored mock continuation');
      assert.equal(candidates(p,resumedRun,restoredCore).length,1);
      assert.equal(snap(p,restoredCore).state.selection,accepted[1].revisionId);
      assert.deepEqual(facts(join(f.root,p.projectId)),sourceFacts);
      Object.assign(scenarios.at(-1),{restoredLocalhostOnly:host.originalReadDenied&&host.nonLoopbackOutboundDenied,
        restoredAuthorization,restoredContinuationRunId:resumed.runId,originalSourceUnchanged:true});
      await shot(page,label+'-restored-continued.png');await page.close();
      await host.close();host=await authority();
    }
  }
  assert.equal(browsers.flatMap(b=>b?.errors??[]).length,0);
  const short=scenarios.find(s=>s.kind==='short'),serial=scenarios.find(s=>s.kind==='serial');
  const both=[short,serial];
  const gates={
    'P2g-01':{passed:both.every(s=>s?.continuousCandidates.length===2&&s.selectionAfterExplicitReview&&s.redelegatedRunId&&s.restoredContinuationRunId)&&serial.serialMaterials?.snapshotIds.length===2,
      evidence:'Both zero/three Episode Chrome flows run two mock iterations; serial snapshots pin Episode 12 plus exact Episode 13 input and exclude Episode 14; both compare, approve/adopt, repair and re-delegate.'},
    'P2g-02':{passed:short.override==='takeover'&&serial.override==='narrow'&&serial.narrowMaxIterations===1&&both.every(s=>s.browserSigkillAndAuthorityRestart&&s.visibleOverride?.runBlocked&&s.visibleOverride?.untilSuperseded),
      evidence:'Submitted attempts are fenced by takeover/narrow; after restart the panel shows persisted override actor, reason, scope/end condition and run blocker.'},
    'P2g-03':{passed:!!short.secondMemberRevision&&both.every(s=>s.unrelatedDocumentsAndDraftsUnchanged&&s.pendingTargetRemainsExact&&s.selectionAfterExplicitReview),
      evidence:'Second member saved during mock execution; unrelated drafts/documents and adopted reading remain stable while candidates and later human heads stay separate.'},
    'P2g-04':{passed:both.every(s=>s.pageReopened&&s.pendingReviewDialogExact&&s.restoredPendingTargetExact&&s.failureAndUnknownVisibleAfterRestart&&s.unknownLeaseExpired&&s.unknownNeverAutomaticallyResubmitted&&
      s.offlineRestore?.originalReadDenied&&s.offlineRestore?.networkDenied&&s.offlineRestore?.factsAndBytesEqual&&s.restoredLocalhostOnly&&s.originalSourceUnchanged),
      evidence:'Browser and service SIGKILL, visible failed/unknown synthetic facts, denied-origin/network backup restore, and localhost-only exact new continuation.'}
  };
  for(const [name,gate] of Object.entries(gates))assert.equal(gate.passed,true,name);
  assert.equal(short.lostResponseRetrySameControlOnce,true);
  console.log(JSON.stringify({passed:true,gates,scenarios,screenshots,browser:browsers[0]?.version.product,
    limits:['Synthetic mock execution only; no creative quality or real-provider conclusion.']},null,2));
} catch(error) {
  console.log(JSON.stringify({passed:false,scenarios,screenshots,error:{code:error.code,message:String(error.message).slice(0,1200),
    location:error.stack?.split('\n').find(line=>line.includes('docs/evidence/p2g/demo.mjs:'))}},null,2));
  process.exitCode=1;
} finally {
  if(host)await host.close().catch(()=>{});
  for(const b of browsers)if(b)await b.close().catch(()=>{});
  rmSync(parent,{recursive:true,force:true});
}
