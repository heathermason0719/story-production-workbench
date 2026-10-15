import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,writeFileSync,readFileSync,readdirSync,existsSync,openSync,fsyncSync,closeSync,appendFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {homedir,platform,arch} from 'node:os';
import {hash} from '../../../../src/contracts.mjs';
import {Core} from '../../../../src/core.mjs';
import {startWriterHost} from '../../../../src/writer-host.mjs';
import {nativeRequest} from '../../../../src/writer-launcher.mjs';
import {startControlledWriting} from '../../../../src/writing-runner.mjs';
import {currentWritingAccount} from '../../../../src/writing-codex.mjs';
import {probeCodex} from '../../../../src/codex-executor.mjs';
import {browser} from '../../../../tests/browser-driver.mjs';
if(!process.argv.includes('--real'))throw Error('Current explicit scoped authorization and --real required');
const outArg=process.argv.find(x=>x.startsWith('--out='))?.slice(6);if(!outArg)throw Error('A new --out= directory is required');
const out=resolve(outArg);mkdirSync(out);const privateParent=resolve('tmp/ar01/private');mkdirSync(privateParent,{recursive:true,mode:0o700});const privateRun=mkdtempSync(join(privateParent,'s3-'));
const directory=resolve('workspace-data'),countPath=join(privateParent,'launch-count.json');
const resumePath=process.argv.find(x=>x.startsWith('--resume='))?.slice(9),resumePrivate=process.argv.find(x=>x.startsWith('--resume-private='))?.slice(17);
const previous=resumePath?JSON.parse(readFileSync(resolve(resumePath,'results.json'))):null;
const account=currentWritingAccount(),s0=JSON.parse(readFileSync('docs/evidence/ar01/s0/real-02.json'));
assert.equal(account.accountHash,s0.identity.accountHash,'Do not switch the authorized account');
const probe=probeCodex(join(homedir(),'.codex/packages/app-server-daemon/releases/0.160.1-x86_64-apple-darwin/bin/codex'));assert.equal(probe.version,'0.160.1');
const files=['src','web','tests'].flatMap(d=>readdirSync(d).filter(f=>/\.(mjs|js|html|css)$/.test(f)).map(f=>d+'/'+f)).concat(['docs/evidence/ar01/s3/real.mjs']);
const sourceSha256=Object.fromEntries(files.map(f=>[f,hash(readFileSync(f))]));
if(previous){assert.ok(resumePrivate);for(const [f,h]of Object.entries(previous.sourceSha256).filter(([f])=>/^(src|web|tests)\//.test(f)))assert.equal(sourceSha256[f],h,'Only evidence-code repairs may resume this target');assert.equal(previous.targetUnchanged,true);}
const protectedPaths=['config.toml','.env','auth.json','installation_id'].map(n=>join(homedir(),'.codex',n)),protectedHashes=protectedPaths.map(p=>hash(readFileSync(p)));
const runtime={probe,model:'gpt-6-astra',reasoningEffort:'max',accountHash:account.accountHash,stagingRoot:privateRun,executor:{id:'codex-cli',version:probe.version,model:'gpt-6-astra'},accountLabel:'当前获准 ChatGPT 账户',mode:'real'};
const report={schema:'ar01-real-writing/v1',syntheticStoryMaterials:true,engineeringMemberReview:true,humanDay:'not_started',sourceSha256,environment:{node:process.version,platform:platform(),arch:arch()},gates:{},calls:[],works:[],usage:null,amount:null};
let host,chrome,page,task,modelActive=false;const pending=[],allowedProjects=new Set();
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function savePrivate(name,data){writeFileSync(join(privateRun,name),JSON.stringify(data,null,2),{mode:0o600});}
function receiveEvent(core,projectId,requestId){let after=0;for(;;){const rows=core.query({projectId,type:'events',after,limit:200}),found=rows.find(e=>e.commandId===requestId);if(found)return found;if(rows.length<200)return null;after=rows.at(-1).sequence;}}
function inspect(record,result,protocol,log,clientFile,binding){
  const independent=new Core(host.root),run=independent.query({projectId:record.projectId,type:'executionRun',runId:record.runId}),attempt=run.workItems[0].attempts[0];
  record.identity=result.identity;record.attemptId=attempt.attemptId;record.runtimeStatus=attempt.runtime.status;assert.equal(attempt.runtime.status,'succeeded');assert.ok(attempt.candidateId);
  const candidate=independent.query({projectId:record.projectId,type:'agentCandidate',candidateId:attempt.candidateId}),revision=independent.query({projectId:record.projectId,type:'revision',revisionId:candidate.revisionId});
  assert.equal(candidate.binding.expectedHead,binding.expectedHead);assert.equal(candidate.binding.inputHash,binding.inputHash);assert.equal(candidate.status,'accepted');assert.equal(revision.author.kind,'tool');assert.ok(Buffer.byteLength(revision.content.text)>80);
  assert.equal(result.identity.model,runtime.model);assert.equal(result.identity.reasoningEffort,'max');assert.equal(result.identity.accountHash,account.accountHash);
  for(const method of ['initialize','tools/list'])assert.ok(protocol.some(e=>e.direction==='request'&&e.message.method===method));
  for(const name of ['read_context','submit_candidate','candidate_result'])assert.ok(protocol.some(e=>e.direction==='request'&&e.message.method==='tools/call'&&e.message.params.name===name));
  const submission=protocol.find(e=>e.direction==='request'&&e.message.method==='tools/call'&&e.message.params.name==='submit_candidate');assert.equal(submission.message.params.arguments.output.text,revision.content.text);
  record.receipt=receiveEvent(independent,record.projectId,submission.message.params.arguments.requestId);assert.ok(record.receipt);record.requestId=submission.message.params.arguments.requestId;
  Object.assign(record,{candidateId:candidate.candidateId,revisionId:revision.revisionId,contentHash:revision.contentHash,textSha256:hash(revision.content.text),textBytes:Buffer.byteLength(revision.content.text),parentRevisionIds:revision.parentRevisionIds,sources:revision.inputs,protocolHash:hash(readFileSync(log)),protocol:protocol.filter(e=>e.direction==='request').map(e=>({method:e.message.method,tool:e.message.params?.name??null,paramsHash:hash(JSON.stringify(e.message.params??{}))})),privateClientHash:hash(readFileSync(clientFile)),usage:result.client.usage??null,amount:null,ok:true});delete record.error;return record;
}
async function realStart(args){
  assert.ok(task&&allowedProjects.has(args.projectId));assert.equal(modelActive,false,'Current Goal concurrency is exactly one');
  const label=task,protocol=[],record={label,projectId:args.projectId,runId:args.commandId,documentId:args.binding.documentId,expectedHead:args.binding.expectedHead,inputHash:args.binding.inputHash,toolDefinition:'workbench-creator/v1'},started=Date.now();
  const log=join(privateRun,args.commandId+'.protocol.jsonl');
  const configured={...args.runtime,beforeLaunch:()=>{
    const count=JSON.parse(readFileSync(countPath,'utf8'));assert.ok(count<16,'Goal limit: at most 16 managed starts');
    assert.equal(currentWritingAccount().accountHash,account.accountHash);assert.equal(modelActive,false);
    const fd=openSync(countPath,'w',0o600);try{writeFileSync(fd,JSON.stringify(count+1));fsyncSync(fd);}finally{closeSync(fd);}record.managedStart=count+1;modelActive=true;
  }};
  let handle;try{handle=await startControlledWriting({...args,runtime:configured,onProtocol:e=>{protocol.push(e);appendFileSync(log,JSON.stringify(e)+'\n',{mode:0o600});}});}catch(e){modelActive=false;throw e;}
  const completion=(async()=>{
    try{
      const result=await handle.completion;savePrivate(args.commandId+'.client.json',result);
      record.identity=result.identity;record.elapsedMs=Date.now()-started;record.cli={version:probe.version,executableHash:result.prepared.executableHash,codeModeHostHash:result.prepared.codeModeHostHash,config:result.prepared.config};
      return inspect(record,result,protocol,log,join(privateRun,args.commandId+'.client.json'),args.binding);
    }catch(e){record.ok=false;record.error={code:e.code??e.message,stack:e.stack};throw e;}
    finally{modelActive=false;report.calls.push(record);writeFileSync(join(out,`call-${String(report.calls.length).padStart(2,'0')}.json`),JSON.stringify(record,null,2),{flag:'wx'});savePrivate('progress.json',{works:report.works,calls:report.calls,sourceSha256});}
  })();pending.push({label,promise:completion});return {...handle,completion};
}
const select=async(selector,value)=>page.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
const snap=async name=>writeFileSync(join(out,name+'.png'),await page.screenshot());
async function createProject({name,format,episodeName,idea,targetName}){
  const existing=report.works.find(w=>w.name===name);if(existing){await select('#project-select',existing.projectId);await page.wait(`document.querySelector('[data-document="${existing.documents[targetName]}"]')`);await openDocument(existing,targetName);return existing;}
  await page.click('#new-project');await page.wait("document.querySelector('#project-dialog').open");await page.fill('#project-form [name=name]',name);await select('#project-form [name=format]',format);
  if(format==='serial')await page.fill('#project-form [name=episodeName]',episodeName);await page.fill('#project-form [name=idea]',idea);await page.fill('#project-form [name=targetName]',targetName);await page.click('#create-project');
  await page.wait("!document.querySelector('#project-dialog').open && !document.querySelector('#start-writing').disabled");
  const projectId=await page.evaluate("document.querySelector('#project-select').value"),core=new Core(host.root),branchId=core.query({projectId,type:'branches'})[0].branchId,documents=core.query({projectId,type:'documents'});
  const w={projectId,branchId,name,format,documents:Object.fromEntries(documents.map(d=>[d.name,d.objectId]))};allowedProjects.add(projectId);report.works.push(w);savePrivate('progress.json',{works:report.works,calls:report.calls,sourceSha256});return w;
}
async function createDocument(w,name,purpose,episode=false){
  await page.click('#new-document');await page.wait("document.querySelector('#document-dialog').open");await page.fill('#document-form [name=name]',name);await select('#document-form [name=purpose]',purpose);
  const episodeId=episode?new Core(host.root).query({projectId:w.projectId,type:'episodes'})[0].objectId:'';await select('#document-episode',episodeId);await page.click('#create-document');await page.wait(`document.querySelector('#document-title').textContent===${JSON.stringify(name)} && !document.querySelector('#start-writing').disabled`);
  w.documents[name]=new Core(host.root).query({projectId:w.projectId,type:'documents'}).find(d=>d.name===name).objectId;return w.documents[name];
}
async function openDocument(w,name){await page.click(`[data-document="${w.documents[name]}"]`);await page.wait(`document.querySelector('#document-title').textContent===${JSON.stringify(name)} && !document.querySelector('#start-writing').disabled`);}
async function write(w,name,instruction,materialNames){
  task=w.name+' / '+name+' / '+instruction.slice(0,18);console.error('REAL_WRITING '+task);const before=pending.length;
  const completed=report.calls.find(c=>c.ok&&c.label===task);if(completed){await page.click('#show-result');await page.wait(`document.querySelector('#right-revision').value===${JSON.stringify(completed.revisionId)}`);await snap('recovered-result-'+completed.managedStart);return completed;}
  const sources=materialNames.map(n=>w.documents[n]);
  await page.evaluate(`(()=>{const selected=${JSON.stringify(sources)};for(const e of document.querySelectorAll('#writing-materials input'))e.checked=selected.includes(e.value);})()`);
  await page.fill('#writing-instruction',instruction);await snap('before-'+String(before+1).padStart(2,'0'));await page.click('#start-writing');
  for(let i=0;i<100&&pending.length===before;i++)await sleep(100);
  assert.ok(pending.length>before,await page.evaluate("document.querySelector('#notice').textContent"));
  const result=await pending[before].promise;await page.wait("!document.querySelector('#start-writing').disabled && !document.querySelector('#show-result').hidden");await page.click('#show-result');
  await page.wait(`document.querySelector('#right-revision').value===${JSON.stringify(result.revisionId)} && !document.querySelector('#compare-pane').hidden`);
  assert.ok((await page.evaluate("document.querySelector('#right-content').textContent")).length>40);await snap('result-'+String(before+1).padStart(2,'0'));
  return result;
}
try{
  host=await startWriterHost({directory,writingRuntime:runtime,writingStart:realStart});chrome=await browser();page=await chrome.page((await nativeRequest(host.path,'open')).url);await page.wait("document.body.dataset.ready==='true'");
  if(previous){report.resumedFrom={path:resumePath,hash:hash(readFileSync(resolve(resumePath,'results.json'))),reason:'Completed first result readback was beyond the first 200 events; recover exact receipt without relaunch.'};report.works=structuredClone(previous.works);for(const w of report.works)allowedProjects.add(w.projectId);for(const c of previous.calls){const log=join(resumePrivate,c.runId+'.protocol.jsonl'),clientFile=join(resumePrivate,c.runId+'.client.json'),protocol=readFileSync(log,'utf8').trim().split('\n').map(x=>JSON.parse(x)),result=JSON.parse(readFileSync(clientFile));const recovered=inspect({...c,reusedWithoutLaunch:true,originalEvidence:resumePath},result,protocol,log,clientFile,c);report.calls.push(recovered);writeFileSync(join(out,`call-${String(report.calls.length).padStart(2,'0')}.json`),JSON.stringify(recovered,null,2),{flag:'wx'});}}
  else assert.equal(await page.evaluate("document.querySelector('#project-select').options.length"),1,'S3 starts from a fresh writing library');
  const short=await createProject({name:'工程样例 · 未寄出的天气',format:'short',idea:'新建合成短片想法：偏远山村的旧气象站即将关闭。退休校准员沈禾每天抄下无用的读数，却始终没有给离家多年的女儿寄出一封信。临时来拆设备的年轻人阿芦误以为这些记录是寄给未来的天气预报。两人整理仪器时发现一段关于失约的旧记录。希望故事克制、温暖，有可拍摄的行动和一个不靠独白说明的结尾。',targetName:'短片大纲'});
  const outline=await write(short,'短片大纲','根据这个新想法原创约450字的短片大纲。给出清楚的开场、具体冲突和可见的结局，不要只罗列抽象主题。',['故事想法']);assert.equal(outline.expectedHead,null);assert.deepEqual(outline.parentRevisionIds,[]);
  await createDocument(short,'人物设定','setting');const characters=await write(short,'人物设定','依据已选想法和准确大纲，写沈禾与阿芦两人的人物文字设定，约350字。具体说明各自隐瞒什么、通过哪种动作暴露内心；保留两人不同的说话习惯。',['故事想法','短片大纲']);
  await createDocument(short,'短片剧本','script');const script=await write(short,'短片剧本','根据准确大纲与人物设定写一份可拍摄的中文短片剧本，约650字，3至4场。用场景、动作和对白推进，气象站、失约记录及克制的结尾应有明确因果。',['故事想法','短片大纲','人物设定']);
  await createDocument(short,'关键台词','script');await write(short,'关键台词','依据剧本与人物设定，为最关键的整理仪器场景写一版独立台词稿，约300字。两人不直接说出真正的牵挂，包含必要的停顿和动作提示。',['短片剧本','人物设定']);
  await createDocument(short,'文字分镜','script');await write(short,'文字分镜','按已选准确剧本和关键台词写一份文字分镜，约450字、8至10个镜头。每镜说明景别、可见动作、必要台词或声音；只写普通文字提案，不创建镜头对象、视听方案或媒体。',['短片剧本','关键台词']);
  await openDocument(short,'短片剧本');await page.click('#takeover-writing');await page.wait("document.querySelector('#notice').textContent.includes('你已接手')");
  const revision1=await write(short,'短片剧本','第一次返修反馈：保留人物和气象站。删去解释失约缘由的独白，把信息藏进一次具体的仪器校准失败；让阿芦主动改变局面，结尾仍保持克制。请提交约650字的完整新稿。',['故事想法','人物设定','短片剧本']);assert.deepEqual(revision1.parentRevisionIds,[script.revisionId]);
  const revision2=await write(short,'短片剧本','第二次返修反馈：基于当前准确新稿继续。结尾增加一个可见且出人意料的小行动，回应开场的读数；避免旁白总结人物已经和解。保留第一次返修中的校准失败，提交约650字完整剧本。',['人物设定','短片剧本']);assert.deepEqual(revision2.parentRevisionIds,[revision1.revisionId]);
  await select('#left-revision',script.revisionId);assert.notEqual(await page.evaluate("document.querySelector('#left-content').textContent"),await page.evaluate("document.querySelector('#right-content').textContent"));await snap('two-real-revisions-comparison');
  await page.click('#retain-inputs');
  for(const b of ['approve-version','adopt-version']){await page.click('#'+b);await page.wait("document.querySelector('#review-dialog').open");await page.click('#confirm-review');await page.wait("!document.querySelector('#review-dialog').open && !document.querySelector('#approve-version').disabled");}
  const core=new Core(host.root);assert.equal(core.query({projectId:short.projectId,type:'branchObject',branchId:short.branchId,objectId:short.documents['短片剧本']}).selection,revision2.revisionId);
  // Keep an unadopted historical alternative through the actual new editor.
  await select('#right-revision',script.revisionId);await page.click('#fork-version');await page.wait("document.querySelector('#direction').options.length===2 && !document.querySelector('#write-pane').hidden");
  const humanText=(await page.evaluate("document.querySelector('#editor').value"))+'\n\n【工程成员保留的另一种写法】阿芦把最后一张读数纸夹回旧本子。';await page.fill('#editor',humanText);await page.click('#retain-version');await page.wait("document.querySelector('#notice').textContent.includes('版本已留存')");
  assert.equal(core.query({projectId:short.projectId,type:'branchObject',branchId:short.branchId,objectId:short.documents['短片剧本']}).selection,revision2.revisionId);report.gates.shortFiveKindsAndTwoRealRepairs=true;report.gates.saveApproveAdoptAndOldAlternativeSeparated=true;
  const serial=await createProject({name:'工程样例 · 潮汐簿',format:'serial',episodeName:'第十二集',idea:'新建合成连载局部想法：沿海小镇的船舶档案员陆弥和失去渔船的哥哥陆川一起调查一本潮汐簿。第十一集，他们发现父亲曾在台风前夜私自改动一页记录，兄妹互相猜疑；第十二集仅在旧档案室和堤岸展开，目标是让一次具体的合作揭示父亲当年隐藏的救援行动，但不要解决整部故事。邻集细节需要先形成一份准确可引用的材料。',targetName:'第十二集局部剧本'});
  await createDocument(serial,'第十一集相邻材料','outline');const adjacent=await write(serial,'第十一集相邻材料','依据新连载想法，原创一份第十一集相邻材料梗概，约350字。明确兄妹结束时各自知道什么、一件留到下一集的物证、尚未解决的冲突。不要代写第十二集。',['故事想法']);
  await openDocument(serial,'第十二集局部剧本');const local=await write(serial,'第十二集局部剧本','只创作第十二集的两场局部剧本，约650字。准确承接勾选的第十一集材料及其中的物证，不重写上一集，不扩展到整部连载。让兄妹通过一次协作获取救援线索，并保留新的疑问。',['故事想法','第十一集相邻材料']);
  assert.ok(local.sources.some(s=>s.revisionId===adjacent.revisionId));assert.equal(core.query({projectId:serial.projectId,type:'episodes'}).length,1);
  for(const w of [short,serial]){assert.equal(core.query({projectId:w.projectId,type:'objects',kind:'Shot'}).length,0);}
  report.gates.serialLocalUsesExactGeneratedAdjacentMaterial=true;report.gates.noShotAVOrMediaSideEffects=true;
  const url=await page.evaluate('location.href');await page.close();page=await chrome.page(url);await page.wait("document.body.dataset.ready==='true'");assert.equal(await page.evaluate("document.querySelector('#right-revision').value"),local.revisionId);await snap('real-result-reopened');report.gates.actualCLIExitedAndUIReopenedSameFact=true;
  assert.deepEqual(chrome.errors,[]);report.ok=true;
}catch(e){report.ok=false;report.error={message:e.message,stack:e.stack};report.browserErrors=chrome?.errors;if(page)await snap('failure').catch(()=>{});process.exitCode=1;}
finally{
  await chrome?.close();await host?.close();report.managedStartsTotal=JSON.parse(readFileSync(countPath,'utf8'));report.globalFilesUnchanged=protectedPaths.every((p,i)=>hash(readFileSync(p))===protectedHashes[i]);report.targetUnchanged=files.every(f=>hash(readFileSync(f))===sourceSha256[f]);report.ok=report.ok===true&&report.targetUnchanged&&report.globalFilesUnchanged;writeFileSync(join(out,'results.json'),JSON.stringify(report,null,2),{flag:'wx'});savePrivate('progress.json',{works:report.works,calls:report.calls,sourceSha256});console.log(JSON.stringify({ok:report.ok,calls:report.calls.length,managedStartsTotal:report.managedStartsTotal,gates:report.gates,error:report.error?.message??null,out,privateRun}));if(!report.ok)process.exitCode=1;
}
