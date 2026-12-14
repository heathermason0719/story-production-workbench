import {fillStudioEditor} from './ui-actions.mjs';
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync,readFileSync,symlinkSync,unlinkSync,existsSync,readdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {spawn} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {Core,newId} from '../../../src/core.mjs';
import {startWriterHost} from '../../../src/writer-host.mjs';
import {startWorkspace} from '../../../src/workspace.mjs';
import {mediaFixture,imagePolicy} from '../../../tests/media-fixture.mjs';
import {addVideoFixture} from '../../../tests/video-fixture.mjs';
import {addAudioFixture} from '../../../tests/audio-fixture.mjs';
import {createBackup} from '../../../src/backup.mjs';
import {browser} from '../../../tests/browser-driver.mjs';
import {syntheticRuntime,richExecutors} from './ux-fixtures.mjs';
import {saveVersion,openAssistantPanel,closeAssistantPanel} from './ui-actions.mjs';
const out=resolve(process.argv[2]??'');if(!process.argv[2]||!out.startsWith(resolve('tmp/u2/')+'/')||existsSync(out))throw Error('fresh tmp/u2 result directory required');
mkdirSync(out,{recursive:true});const link='/private/tmp/u2-permissions-'+randomUUID().slice(0,8);symlinkSync(out,link,'dir');
const now=Date.now,hash=x=>createHash('sha256').update(x).digest('hex'),report={schema:'u2-local-permissions/v1',ok:false,realCalls:0,accountReads:0,clock:'server Date.now advanced after trusted connection; no wall-clock wait',gates:{},screenshots:[],sourceSha256:{}};
const sourceFiles=['docs/evidence/u2/session-permissions.mjs','docs/evidence/u2/session-recovery.mjs','docs/evidence/u2/ux-fixtures.mjs','docs/evidence/u2/ui-actions.mjs'];
function scan(dir){for(const item of readdirSync(dir,{withFileTypes:true})){const file=join(dir,item.name);if(item.isDirectory())scan(file);else sourceFiles.push(file);}}
for(const dir of ['src','web','tests'])scan(dir);
for(const file of sourceFiles)report.sourceSha256[file]=hash(readFileSync(file));
let host,chrome,page;let stage='start';const cleanup=[];
const wait=expression=>page.wait(`(()=>{try{return Boolean(${expression});}catch(e){if(e instanceof TypeError)return false;throw e;}})()`);
try{
 const runtime=syntheticRuntime(),executors=await richExecutors(resolve('.'));
 host=await startWriterHost({directory:join(link,'runtime'),writingRuntime:runtime,...executors});
 const entry=new URL(host.host.url),response=await fetch(entry.origin+'/api/connect',{method:'POST',headers:{Origin:entry.origin,'Content-Type':'application/json'},body:JSON.stringify({key:entry.hash.slice(1)})});
 const cookie=response.headers.get('set-cookie').split(';')[0],call=async(method,input={})=>{const r=await fetch(entry.origin+'/api/v1',{method:'POST',headers:{Origin:entry.origin,'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify({version:'workbench/writing/v1',method,input})});const data=await r.json();assert.ok(data.ok,JSON.stringify(data.error));return data.result;};
 const work=await call('createProject',{commandId:newId(),name:'合成持续创作',format:'short',episodeName:null,idea:'只用于持续会话工程验收',targetName:'雨夜来信',purpose:'script'}),scope={projectId:work.projectId,objectId:work.targetId};
 await call('saveRevision',{...scope,commandId:newId(),expectedHead:null,text:'# 合成文稿\n\n雨夜，两人在修钟铺重逢。'});
 chrome=await browser();const u=new URL(host.host.reenterConnected(host.owner.actorId).url);u.pathname='/studio';u.search=new URLSearchParams({project:work.projectId,object:work.targetId,panel:'script'});
 page=await chrome.page(u.href);await wait("document.body?.dataset.status==='ready' && !!document.querySelector('#studio-editor')");
 Date.now=()=>now()+31*60000;stage='past-original-deadline';
 await fillStudioEditor(page,'# 合成文稿\n\n超过原三十分钟后继续编辑并保存。');await page.click('#studio-save-draft');await wait("document.querySelector('#studio-save-state').dataset.state==='saved'");
 await saveVersion(page,'持续会话保存稿');await wait("!!document.querySelector('#studio-retain-version') && !document.querySelector('#studio-retain-version').disabled");
 if(await page.evaluate("document.querySelector('.studio-editor-more')?.open===false"))await page.click('.studio-editor-more>summary');
 await page.click('#studio-mode-compare');
 for(const action of ['approveRevision','adoptRevision']){
  await wait("document.querySelector('#studio-"+action+"')?.getClientRects().length&&!document.querySelector('#studio-"+action+"').disabled");
  await page.click('#studio-'+action);await wait("!!document.querySelector('#studio-review-dialog')?.open");
  await page.click('#studio-confirm-review');
  await wait("!document.querySelector('#studio-review-dialog') && document.querySelector('#studio-approveRevision')?.disabled===false");
 }
 let doc=await call('readDocument',scope);assert.equal(doc.state.selection,doc.state.head);assert.equal(doc.revisions.find(r=>r.revisionId===doc.state.head).content.text,'# 合成文稿\n\n超过原三十分钟后继续编辑并保存。');
 const originalSelection=doc.state.selection;report.gates.readWriteSaveApproveAdoptAfter31Minutes=true;
 await openAssistantPanel(page,'configuration');
 const select=async(selector,value)=>page.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 await select('#assistant-account','main');await select('#assistant-model','fixture-luna');await select('#assistant-effort','medium');await closeAssistantPanel(page,'configuration');
 await page.fill('#assistant-instruction','【合成】讨论这个开场的冲突。');await page.click('#assistant-send');await wait("document.querySelectorAll('#assistant-transcript [data-assistant-text]').length===1 && !document.querySelector('#assistant-send').disabled");
 assert.equal(executors.records.discussion.length,1);assert.equal((await call('readDocument',scope)).state.selection,originalSelection);report.gates.discussionAfter31MinutesNoWorkMutation=true;
 assert.equal(await page.evaluate("document.querySelector('#studio-expired').hidden"),true);
 const shot=join(out,'persistent-studio.png');writeFileSync(shot,await page.screenshot(),{flag:'wx'});report.screenshots.push({file:'persistent-studio.png',sha256:hash(readFileSync(shot))});
 await page.close();u.hash='';page=await chrome.page(u.href);await wait("document.body?.dataset.status==='ready' && !!document.querySelector('#studio-editor')");assert.equal((await call('readDocument',scope)).state.selection,originalSelection);report.gates.closeReopenPreservesFacts=true;
 const core=new Core(host.root,{members:[host.owner],confirm:()=>''}),session=core.openReviewSession(work.projectId,host.owner.actorId),threads=core.discussionHost().list({...scope,branchId:work.branchId},session);assert.equal(threads.length,1);
 const expected={...scope,branchId:work.branchId,member:host.owner,revisionId:originalSelection,text:doc.revisions.find(r=>r.revisionId===originalSelection).content.text,oldSession:session,threadId:threads[0].threadId};
 writeFileSync(join(out,'expected.json'),JSON.stringify(expected),{flag:'wx',mode:0o600});
 const backup=join(out,'backup');createBackup({root:host.root,projectId:work.projectId,destination:backup});
 await page.close();page=null;await chrome.close();chrome=null;await host.close();host=null;Date.now=now;stage='isolated-recovery';
 const original=resolve(out,'runtime'),worker=resolve('docs/evidence/u2/session-recovery.mjs');
 for(const mode of ['offline','localhost']){
  const profile=`(version 1)(allow default)(deny network*)(deny file-read* (subpath ${JSON.stringify(original)}))${mode==='localhost'?'(allow network-inbound (local ip "localhost:*"))(allow network-outbound (remote ip "localhost:*"))':''}`;
  const result=await new Promise((resolve,reject)=>{const child=spawn('/usr/bin/sandbox-exec',['-p',profile,process.execPath,worker,out,mode],{stdio:['ignore','pipe','pipe']});let output='',error='';child.stdout.on('data',b=>output+=b);child.stderr.on('data',b=>error+=b);child.on('error',reject);child.on('exit',code=>code===0?resolve(JSON.parse(output)):reject(Error(error+output)));});
  assert.equal(result.ok,true);report.gates['recovery-'+mode]=result;
 }
 stage='media-one-action';
 const media=await mediaFixture({after:f=>cleanup.push(f)},false,undefined,{targetCount:1});
 const video=await addVideoFixture(media,undefined,{targetCount:1}),audio=await addAudioFixture(media,undefined,{targetCount:1});
 host=await startWorkspace({root:media.root,policy:imagePolicy(media)});chrome=await browser();
 for(const [kind,fixture,path]of [['image',media,'images'],['video',video,'videos'],['audio',audio,'audio']]){
  const url=new URL(host.url);url.pathname='/'+path;url.search=new URLSearchParams({project:media.projectId,object:fixture.batch.targets[0].objectId});
  stage='media-'+kind;page=await chrome.page(url.href);await wait("!!document.querySelector('#start') && !document.querySelector('main').hidden && !document.querySelector('#start').disabled && !!document.querySelector('#targets input:checked')");
  assert.equal(await page.evaluate("document.querySelector('#authorize').hidden && document.querySelector('#delegate').hidden"),true);
  await page.click('#start');let run;const deadline=now()+15000;
  do{const r=media.query('executionRuns').find(r=>r.spec.binding.toolId===kind+'-production');run=r&&media.query('executionRun',{runId:r.runId});if(run?.workItems[0].status==='succeeded')break;await new Promise(r=>setTimeout(r,50));}while(now()<deadline);
  assert.equal(run?.workItems[0].status,'succeeded');assert.equal(run.workItems[0].attempts.length,1);
  await page.click('#refresh');await wait("document.querySelector('#runs').textContent.includes('succeeded') && document.querySelector('#status').textContent==='事实已刷新'");
  const file=kind+'-one-action.png';writeFileSync(join(out,file),await page.screenshot(),{flag:'wx'});report.screenshots.push({file,sha256:hash(readFileSync(join(out,file)))});report.gates[kind+'OneActionGenerationNoCredential']=true;
  if(kind==='image'){
   for(let n=0;n<35;n++)await page.evaluate("(async()=>{await document.querySelector('#candidates [data-action=approveRevision]').onclick();if(!document.querySelector('#review').open)throw Error('review did not open');await document.querySelector('#dismiss').onclick();if(document.querySelector('#review').open)throw Error('review did not close');})()");
   report.gates.repeatedCancelledReviewsDoNotExhaustPendingSlots=true;
  }
  await page.close();page=null;
 }
 report.ok=true;
}catch(error){report.failure={stage,message:error.message,stack:error.stack};if(page){report.failure.pageText=await page.evaluate('document.body?.innerText').catch(()=>null);writeFileSync(join(out,'failure.png'),await page.screenshot(),{flag:'wx'});}process.exitCode=1;}
finally{Date.now=now;await page?.close();await chrome?.close();await host?.close();for(const f of cleanup.reverse())await f();unlinkSync(link);report.changedSources=Object.entries(report.sourceSha256).filter(([f,h])=>hash(readFileSync(f))!==h).map(([f])=>f);if(report.changedSources.length){report.ok=false;process.exitCode=1;}writeFileSync(join(out,'results.json'),JSON.stringify(report,null,2),{flag:'wx'});console.log(JSON.stringify({ok:report.ok,gates:report.gates,failure:report.failure?.message,out}));}
