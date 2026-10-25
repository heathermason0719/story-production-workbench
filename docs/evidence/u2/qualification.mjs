import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync,readdirSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {homedir} from 'node:os';
import {Core} from '../../../src/core.mjs';
import {canonical,hash} from '../../../src/contracts.mjs';
import {immutableRecord,privateDirectory} from '../../../src/project-provisioning.mjs';
import {createWritingConfiguration} from '../../../src/writing-configuration.mjs';
import {startControlledWriting} from '../../../src/writing-runner.mjs';
import {startDiscussionCodex,recoverDiscussionCodex} from '../../../src/discussion-codex.mjs';
import {startWriterHost} from '../../../src/writer-host.mjs';
import {nativeRequest} from '../../../src/writer-launcher.mjs';
import {browser} from '../../../tests/browser-driver.mjs';
import {facts} from '../../../tests/p0d-support.mjs';
import {cachedConfiguration,syntheticExecutors} from './fixtures.mjs';

// The user cancelled the five-call Agent qualification plan. Keep the local
// synthetic rehearsal; actual discussion and writing are tested by the user
// in /studio. Reject the former real entry before creating any run or ledger.
const real=process.argv.includes('--real'),synthetic=process.argv.includes('--synthetic');
if(real)throw Error('U2_AGENT_REAL_QUALIFICATION_CANCELLED: use the workbench for human acceptance');
const outArg=process.argv.find(a=>a.startsWith('--out='))?.slice(6);
if(!synthetic||!outArg)throw Error('--synthetic and a fresh --out=directory are required');
const configurations={main:{model:'gpt-6-luna',reasoningEffort:'high',discussion:2,writing:1},alt:{model:'gpt-6.1-sol',reasoningEffort:'medium',discussion:1,writing:1}};
// Keep the local socket below macOS's sockaddr_un path limit.
const parent=resolve('tmp/u2/'+(real?'real':'qual'));privateDirectory(parent);
const out=resolve(outArg);mkdirSync(out);const run=mkdtempSync(join(parent,'r-')),directory=join(run,'w');
const ledger=real?join(parent,'starts'):join(run,'starts');privateDirectory(ledger);
const protectedFiles=['.codex','.codex-alt'].flatMap(d=>['auth.json','config.toml','installation_id','models_cache.json','.env'].map(f=>join(homedir(),d,f))).filter(existsSync);
const protectedHashes=protectedFiles.map(f=>hash(readFileSync(f)));
const files=['src','web','tests'].flatMap(d=>readdirSync(d).filter(f=>/\.(mjs|js|html|css)$/.test(f)).map(f=>d+'/'+f)).concat(['docs/evidence/u2/qualification.mjs','docs/evidence/u2/fixtures.mjs']);
const report={schema:'u2-qualification/v1',mode:real?'real':'synthetic',realQualification:false,proposedScope:configurations,maxManagedSubmissions:5,amount:null,usage:null,privateRun:run,sourceSha256:Object.fromEntries(files.map(f=>[f,hash(readFileSync(f))])),gates:{},works:[],submissions:[]};
const fallback=syntheticExecutors({delayMs:500});
const runtime=real?createWritingConfiguration({stagingRoot:join(run,'clients')}):cachedConfiguration(join(run,'clients'));
const writing=[],discussions=[];
let host,chrome,page,started=false;
function reserve(kind,selection,id){
  const limit=configurations[selection.accountId];assert.ok(limit,'account outside proposed scope');assert.equal(selection.model,limit.model);assert.equal(selection.reasoningEffort,limit.reasoningEffort);
  assert.ok(report.submissions.filter(s=>s.accountId===selection.accountId&&s.kind===kind).length<limit[kind]);
  assert.ok(report.submissions.length<5);const entry={ordinal:report.submissions.length+1,kind,id,...selection};
  immutableRecord(ledger,'submission-'+entry.ordinal+'.json',entry);report.submissions.push(entry);
}
const writingStart=async args=>{
  const configuration=args.policy.executor.configuration,selection={...configuration,model:args.policy.executor.model};const protocol=[];
  let handle;
  if(real)handle=await startControlledWriting({...args,onProtocol:e=>protocol.push(e),runtime:{...args.runtime,beforeLaunch:()=>reserve('writing',selection,args.commandId)}});
  else{reserve('writing',selection,args.commandId);handle=await fallback.writingStart(args);}
  const entry={handle,projectId:args.projectId,selection,protocol};writing.push(entry);return handle;
};
const discussionStart=async args=>{
  reserve('discussion',args.thread.selection,args.turn.turnId);
  const entry={threadId:args.thread.threadId,turnId:args.turn.turnId,selection:args.thread.selection,observations:[]};discussions.push(entry);
  const handle=await(real?startDiscussionCodex:fallback.discussionStart)({...args,onObservation:patch=>{entry.observations.push(patch);args.onObservation(patch);}});entry.handle=handle;return handle;
};
const wait=expression=>page.wait(`(()=>{try{return Boolean(${expression});}catch(e){if(e instanceof TypeError)return false;throw e;}})()`);
const select=(selector,value)=>page.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
const ready=()=>wait("document.body?.dataset.status==='ready' && document.querySelector('#studio-editor') && document.querySelector('#assistant-instruction')");
const choose=async account=>{await page.evaluate("document.querySelector('#assistant-configuration').open=true");await select('#assistant-account',account);await select('#assistant-model',configurations[account].model);await select('#assistant-effort',configurations[account].reasoningEffort);};
const until=async check=>{const end=Date.now()+330000;while(Date.now()<end){const result=await check();if(result)return result;await new Promise(r=>setTimeout(r,200));}throw Error('qualification observation timed out; do not resubmit');};
const snap=async name=>writeFileSync(join(out,name+'.png'),await page.screenshot(),{flag:'wx'});
const review=async action=>{await page.click('#studio-'+action);await wait("document.querySelector('#studio-review-dialog')?.open");await page.click('#studio-confirm-review');await wait("!document.querySelector('#studio-review-dialog')?.open && document.querySelector('#studio-approveRevision')?.disabled===false");};
try{
  report.accounts=await runtime.catalog();
  for(const [id,c]of Object.entries(configurations)){const account=report.accounts.find(a=>a.id===id);assert.ok(account?.available);assert.ok(account.models.some(m=>m.model===c.model&&m.efforts.some(e=>e.value===c.reasoningEffort)));}
  assert.notEqual(report.accounts[0].accountHash,report.accounts[1].accountHash);
  if(real){assert.equal(readdirSync(ledger).length,0,'An earlier dispatch exists; recover it instead of starting this probe again');immutableRecord(parent,'qualification-begin.json',{scope:configurations,maxManagedSubmissions:5,sourceSha256:report.sourceSha256});}started=true;
  host=await startWriterHost({directory,writingRuntime:runtime,writingStart,discussionStart,discussionRecover:real?recoverDiscussionCodex:fallback.discussionRecover});
  chrome=await browser();const url=new URL((await nativeRequest(host.path,'open')).url);url.pathname='/studio';page=await chrome.page(url.href);await wait("document.body?.dataset.status==='picker'");
  for(const [accountId,format]of [['main','short'],['alt','serial']]){
    await page.click('#studio-new-project');await page.fill('#studio-project-dialog-form [name=name]','U2 资格验证 · '+accountId+' · 纯合成故事');await select('#studio-project-dialog-form [name=format]',format);
    if(format==='serial')await page.fill('#studio-project-dialog-form [name=episodeName]','第十二集合成');
    await page.fill('#studio-project-dialog-form [name=idea]','纯合成验收材料：雨夜修钟人收到一张没有寄件人的明信片。');await page.click('#studio-project-dialog-submit');await ready();
    const location=await page.evaluate('Object.fromEntries(new URLSearchParams(location.search))'),projectId=location.project,objectId=location.object;
    const core=new Core(host.root,{members:[host.owner],confirm:()=>{throw Error('Browser must perform review');}}),session=core.openReviewSession(projectId,host.owner.actorId),query=(type,p={})=>core.query({projectId,type,...p}),branchId=query('branches')[0].branchId,scope={projectId,branchId,objectId};
    const memberDraft=()=>core.queryForMember({projectId,type:'workspaceDocument',branchId,objectId},session).directions.find(d=>d.branchId===branchId).draft;
    await page.click('#studio-mode-edit');const source='纯合成故事资料：雨夜，修钟人阿澄收到无名明信片。信上只写着“明天，钟停以前回家”。他决定查明寄信的人。';
    await page.fill('#studio-editor',source);await page.click('#studio-retain-version');await wait("document.querySelector('#studio-right-revision').options.length===1");const base=await page.evaluate("document.querySelector('#studio-right-revision').value");
    await page.click('#studio-mode-compare');await review('approveRevision');await review('adoptRevision');
    await page.click('#studio-mode-edit');await page.fill('#studio-editor',source+'\n尚未留存的个人改动：钟声只响三次。');await page.click('#studio-save-draft');await wait("document.querySelector('#studio-save-state').dataset.state==='saved'");const draft=memberDraft();
    await page.click('#assistant-mode-discussion');await wait("document.querySelector('#assistant-account').options.length===3");await choose(accountId);
    await page.evaluate("document.querySelector('#assistant-materials-details').open=true");await page.evaluate(`(()=>{const c=document.querySelector('[data-material-document="${objectId}"]');c.checked=true;c.dispatchEvent(new Event('change',{bubbles:true}));})()`);await select('[data-material-revision="'+objectId+'"]',base);
    const before=facts(join(host.root,projectId)),discussionHost=core.discussionHost();let threadId;
    for(let index=0;index<configurations[accountId].discussion;index++){
      await page.fill('#assistant-instruction',index===0?'只讨论，不修改文稿。依据选定合成资料，用约80字提出两种人物动机。':'继续本段讨论，选你刚才第二种动机，用约80字说明它如何引出一个温暖的结尾。');
      await page.click('#assistant-send');const entry=await until(()=>discussions.find(e=>e.selection.accountId===accountId&&e.turnId!==(report.lastTurnId??'' )&&(!threadId||e.threadId===threadId)&&e.handle));
      threadId=entry.threadId;report.lastTurnId=entry.turnId;const result=await entry.handle.completion;assert.equal(result.status,'completed',result.diagnostic);
      const record=await until(()=>{const r=discussionHost.read({...scope,threadId},session);return r.turns.at(-1).status==='completed'&&r.turns.length===index+1?r:null;});
      assert.equal(record.turns.at(-1).snapshot.materials[0].revisionId,base);assert.equal(record.turns.at(-1).snapshot.materials[0].text,source);
      const readback=await(real?recoverDiscussionCodex:fallback.discussionRecover)({runtime:await runtime.resolve(record.thread.selection),thread:record.thread,turn:record.turns.at(-1)});assert.equal(readback.status,'completed');assert.equal(readback.assistantText,record.turns.at(-1).assistantText);
      await until(()=>page.evaluate('document.querySelectorAll("#assistant-transcript [data-assistant-text]").length==='+record.turns.length));
    }
    const after=facts(join(host.root,projectId));for(const table of Object.keys(before))if(!['discussion_threads','discussion_turns'].includes(table))assert.deepEqual(after[table],before[table],table);
    await snap(accountId+'-discussion');report.gates[accountId+'DiscussionReadbackAndNoWorkMutation']=true;
    await page.click('#assistant-mode-writing');await choose(accountId);await page.evaluate("document.querySelector('#assistant-materials-details').open=true");await page.evaluate(`(()=>{const c=document.querySelector('[data-material-document="${objectId}"]');c.checked=true;c.dispatchEvent(new Event('change',{bubbles:true}));})()`);await select('[data-material-revision="'+objectId+'"]',base);
    await page.fill('#assistant-instruction','先读取准确上下文，仅用已选纯合成资料，写约150字中文故事大纲，有具体转折和温暖结尾。通过工具提交候选并查询结果；不得采用或改写用户草稿。');await page.click('#assistant-send');
    const entry=await until(()=>writing.find(e=>e.projectId===projectId)),result=await entry.handle.completion;
    if(real){writeFileSync(join(run,accountId+'-writing-client.json'),JSON.stringify(result,null,2),{flag:'wx',mode:0o600});writeFileSync(join(run,accountId+'-protocol.json'),JSON.stringify(entry.protocol,null,2),{flag:'wx',mode:0o600});assert.equal(result.client.exitCode,0,result.client.diagnostic);assert.equal(result.identity.model,configurations[accountId].model);assert.equal(result.identity.reasoningEffort,configurations[accountId].reasoningEffort);for(const tool of ['read_context','submit_candidate','candidate_result'])assert.ok(entry.protocol.some(e=>e.direction==='request'&&e.message.method==='tools/call'&&e.message.params.name===tool));}
    const execution=query('executionRun',{runId:entry.handle.runId}),attempt=execution.workItems[0].attempts[0];assert.equal(attempt.runtime.status,'succeeded');assert.ok(attempt.candidateId);
    const candidate=query('agentCandidate',{candidateId:attempt.candidateId}),configuration=attempt.runtime.delivery.provenance.configuration;assert.equal(configuration.accountId,accountId);assert.equal(configuration.accountHash,report.accounts.find(a=>a.id===accountId).accountHash);assert.equal(configuration.reasoningEffort,configurations[accountId].reasoningEffort);
    assert.equal(canonical(memberDraft()),canonical(draft));assert.equal(query('branchObject',{branchId,objectId}).selection,base);
    await until(()=>page.evaluate('!!document.querySelector('+JSON.stringify('[data-run-id="'+execution.runId+'"]')+')'));await page.click('[data-run-id="'+execution.runId+'"]');await wait('document.querySelector("#studio-right-revision").value==='+JSON.stringify(candidate.revisionId));
    await review('approveRevision');assert.equal(query('branchObject',{branchId,objectId}).selection,base);await review('adoptRevision');assert.equal(query('branchObject',{branchId,objectId}).selection,candidate.revisionId);assert.equal(canonical(memberDraft()),canonical(draft));
    await snap(accountId+'-candidate-reviewed');report.works.push({projectId,objectId,branchId,accountId,format,base,threadId,runId:execution.runId,candidateId:candidate.candidateId,revisionId:candidate.revisionId,configuration});report.gates[accountId+'WritingExactIdentityDraftPreservedIndependentReview']=true;
    if(accountId==='main'){await page.click('#btn-switch-project');await wait("document.body?.dataset.status==='picker'");}
  }
  assert.equal(report.submissions.length,5);assert.notEqual(report.works[0].threadId,report.works[1].threadId);
  const previous=await page.evaluate('location.href');await page.close();await host.close();host=await startWriterHost({directory,writingRuntime:runtime,writingStart,discussionStart,discussionRecover:real?recoverDiscussionCodex:fallback.discussionRecover});const reopened=new URL((await nativeRequest(host.path,'open')).url);reopened.pathname='/studio';reopened.search=new URL(previous).search;page=await chrome.page(reopened.href);await ready();assert.ok((await page.evaluate("document.querySelector('#studio-editor').value")).includes('尚未留存的个人改动'));assert.equal(report.submissions.length,5);await snap('reopened');report.gates.reopenWithoutResubmission=true;
  assert.deepEqual(chrome.errors,[]);report.ok=true;report.realQualification=real;
}catch(error){report.ok=false;report.error={message:error.message,stack:error.stack};if(page)await snap('failure').catch(()=>{});process.exitCode=1;}
finally{
  await chrome?.close();await host?.close();report.started=started;report.globalFilesUnchanged=protectedFiles.every((f,i)=>hash(readFileSync(f))===protectedHashes[i]);report.targetUnchanged=files.every(f=>hash(readFileSync(f))===report.sourceSha256[f]);
  report.ok=!!report.ok&&report.globalFilesUnchanged&&report.targetUnchanged;report.realQualification=report.ok&&real;report.managedSubmissionOpportunities=report.submissions.length;report.newModelCalls=real?null:0;delete report.lastTurnId;
  writeFileSync(join(out,'results.json'),JSON.stringify(report,null,2),{flag:'wx'});console.log(JSON.stringify({ok:report.ok,mode:report.mode,realQualification:report.realQualification,submissions:report.submissions.length,error:report.error?.message,out}));if(!report.ok)process.exitCode=1;
}
