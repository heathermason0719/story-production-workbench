// Explicit --native reads existing local works. Private screenshots/results must
// stay under ignored tmp/u1; this script never creates a project or a model task.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync,readdirSync,existsSync,statSync} from 'node:fs';
import {join,resolve,relative} from 'node:path';
import {spawn} from 'node:child_process';
import {Core} from '../../../src/core.mjs';
import {hash} from '../../../src/contracts.mjs';
import {launchWriter,nativeRequest} from '../../../src/writer-launcher.mjs';
import {facts,contentBytes} from '../../../tests/p0d-support.mjs';
import {browser} from '../../../tests/browser-driver.mjs';
import {studioURL} from '../../../web/studio-state.js';
const out=resolve(process.argv[2]??''),allowed=resolve('tmp/u1');
if(!process.argv.includes('--native')||!relative(allowed,out)||relative(allowed,out).startsWith('..'))throw Error('--native and fresh private tmp/u1 output required');mkdirSync(out,{mode:0o700});
const directory=resolve('workspace-data'),root=join(directory,'library'),core=new Core(root);
const ids=()=>readdirSync(root).filter(x=>/^[a-f0-9-]{36}$/.test(x)).sort();
const stable=()=>Object.fromEntries(ids().map(id=>{const dir=join(root,id),rows=facts(dir);delete rows.review_sessions;delete rows.approval_grants;return [id,hash(JSON.stringify({rows,bytes:existsSync(join(dir,'blobs'))?contentBytes(dir):{}}))];}));
const before=stable(),clients=join(directory,'private/clients'),catalogsBefore=existsSync(clients)?readdirSync(clients).sort():[];
const sourceFiles=dir=>readdirSync(dir).flatMap(n=>{const f=join(dir,n);return statSync(f).isDirectory()?sourceFiles(f):/\.(mjs|js|html|css|txt)$/.test(f)?[f]:[];});
const sources=[...sourceFiles('src'),...sourceFiles('web'),'docs/evidence/u1/native.mjs'];
const sourceSha256=Object.fromEntries(sources.map(f=>[f,hash(readFileSync(f))]));
const report={schema:'studio-native-readonly/v1',sourceSha256,excludedAuthenticationTables:['review_sessions','approval_grants'],projectsBefore:ids().length,newModelCalls:0,gates:{},works:[]};let chrome,page;
try{
  const started=await launchWriter({directory,open:false}),url=new URL(started.url);
  assert.equal((await fetch(url.origin+'/studio')).status,200);
  const oldHTML=await(await fetch(url.origin+'/write')).text();assert.ok(oldHTML.includes('id="studio-link"'));report.gates.nativeHostAndWriteEntry=true;
  chrome=await browser();page=await chrome.page('about:blank');
  await page.cdp('Page.addScriptToEvaluateOnNewDocument',{source:`window.__reads=[];window.__blocked=[];const nativeFetch=window.fetch.bind(window);window.fetch=(path,options)=>{const p=JSON.parse(options.body);const m=p.method??path;if(!['/api/connect','/api/navigation','inspectSession','listProjects','listDocuments','readDocument'].includes(m)){window.__blocked.push(m);throw Error('NATIVE_READONLY_BOUNDARY');}window.__reads.push(m);return nativeFetch(path,options);};`});
  await page.cdp('Page.navigate',{url:url.origin+'/studio'+url.hash});await page.wait("document.body && ['ready','picker'].includes(document.body.dataset.status)");
  await page.cdp('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  for(const projectId of ids()){
    const config=JSON.parse(readFileSync(join(directory,'private/projects',projectId+'.json'),'utf8'));
    const branchId=config.project.branchId;
    const docs=core.query({projectId,type:'documents'});let target;
    for(const doc of docs){const revisions=core.query({projectId,type:'revisions',objectId:doc.objectId}),revision=revisions.find(r=>r.content.schema==='text/v1');if(revision){target={doc,revision};break;}}
    if(!target)continue;
    const {doc,revision}=target;
    await page.cdp('Page.navigate',{url:url.origin+studioURL({projectId,objectId:doc.objectId,revisionId:revision.revisionId,panel:'overview'})});await page.wait("document.body && document.body.dataset.status==='ready'");
    const text=await page.evaluate("document.querySelector('#studio-raw')?.value");assert.equal(text,revision.content.text);
    assert.equal(await page.evaluate("document.querySelector('#studio-reader').dataset.revisionId"),revision.revisionId);
    const navigationRuns=core.query({projectId,type:'executionRuns'}).filter(r=>r.spec.binding.branchId===branchId);
    assert.equal(await page.evaluate("document.querySelectorAll('#assistant-runs .studio-run').length"),navigationRuns.length);
    const displayedRuns=await page.evaluate("document.querySelector('#assistant-runs').textContent");
    for(const run of navigationRuns){assert.ok(displayedRuns.includes(run.runId.slice(0,8)));const detail=core.query({projectId,type:'executionRun',runId:run.runId});for(const item of detail.workItems)assert.ok(displayedRuns.includes(item.status));}
    report.works.push({projectId,objectId:doc.objectId,revisionId:revision.revisionId,contentHash:hash(text),runs:navigationRuns.length});
    assert.deepEqual(await page.evaluate('window.__blocked'),[]);
    if(report.works.length===1){writeFileSync(join(out,'actual-library-reader.png'),await page.screenshot(),{flag:'wx',mode:0o600});}
  }
  assert.ok(report.works.length>0);assert.deepEqual(stable(),before);assert.deepEqual(readdirSync(clients).sort(),catalogsBefore);
  report.gates.existingRealDomainTextAndVersions=true;report.gates.existingRunStatesMatchCore=true;report.gates.noNewProjectOrBusinessFactOrBlob=true;report.gates.noCatalogDiscovery=true;
  assert.deepEqual(chrome.errors,[]);report.ok=true;
  // Leave the actual native host running and show the user the real library.
  if(process.argv.includes('--open')){
    const entry=new URL((await nativeRequest(join(directory,'private/control.sock'),'open')).url);entry.pathname='/studio';entry.search='';
    const child=spawn('/usr/bin/open',['-a','Google Chrome',entry.href],{stdio:'ignore'});await new Promise((res,rej)=>{child.once('error',rej);child.once('exit',code=>code===0?res():rej(Error('BROWSER_OPEN_FAILED')));});report.gates.visibleNativeChrome=true;
  }
}catch(error){report.ok=false;report.error={message:error.message,stack:error.stack};process.exitCode=1;}
finally{await chrome?.close();report.targetUnchanged=sources.every(f=>hash(readFileSync(f))===sourceSha256[f]);writeFileSync(join(out,'results.json'),JSON.stringify(report,null,2),{flag:'wx',mode:0o600});console.log(JSON.stringify({ok:report.ok,projects:report.projectsBefore,checked:report.works.length,gates:report.gates,error:report.error?.message??null}));}
