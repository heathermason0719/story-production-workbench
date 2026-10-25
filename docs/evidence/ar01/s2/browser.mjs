import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,writeFileSync,readFileSync,readdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {hash} from '../../../../src/contracts.mjs';
import {Core} from '../../../../src/core.mjs';
import {startWriterHost} from '../../../../src/writer-host.mjs';
import {nativeRequest} from '../../../../src/writer-launcher.mjs';
import {browser} from '../../../../tests/browser-driver.mjs';
import {syntheticRuntime,syntheticWriter} from '../synthetic-writer.mjs';
const out=resolve(process.argv[2]??'');if(!process.argv[2])throw Error('new result directory required');mkdirSync(out);
mkdirSync('tmp/ar01',{recursive:true});const directory=mkdtempSync(resolve('tmp/ar01/ui-'));
const files=['src','web','tests'].flatMap(d=>readdirSync(d).filter(f=>/\.(mjs|js|html|css)$/.test(f)).map(f=>d+'/'+f));
const sourceSha256=Object.fromEntries(files.map(f=>[f,hash(readFileSync(f))]));
const report={schema:'ar01-chrome/v1',syntheticOnly:true,realProviderCalls:0,sourceSha256,gates:{},observations:[]};
let host,chrome,page;
const createHost=()=>startWriterHost({directory,writingRuntime:syntheticRuntime,writingStart:syntheticWriter});
const select=async(selector,value)=>page.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
const snap=async name=>writeFileSync(join(out,name+'.png'),await page.screenshot());
try{
  host=await createHost();chrome=await browser();page=await chrome.page((await nativeRequest(host.path,'open')).url);await page.wait("document.body.dataset.ready==='true' && !document.querySelector('#begin-project').disabled");
  const results=[];
  for(const format of ['short','serial']){
    await page.click('#new-project');await page.wait("document.querySelector('#project-dialog').open");await page.fill('#project-form [name=name]','同名合成作品');await select('#project-form [name=format]',format);
    if(format==='serial')await page.fill('#project-form [name=episodeName]','第十二集');
    await page.fill('#project-form [name=idea]','合成故事想法：雨夜中的海边钟铺，有一封迟到的信。');await page.click('#create-project');
    await page.wait("!document.querySelector('#editor-panel').hidden && !document.querySelector('#start-writing').disabled");
    const projectId=await page.evaluate("document.querySelector('#project-select').value"),core=new Core(host.root);
    const docs=core.query({type:'documents',projectId}),target=docs.find(d=>d.name==='大纲'),branchId=core.query({type:'branches',projectId})[0].branchId;
    assert.equal(core.query({type:'branchObject',projectId,branchId,objectId:target.objectId}).head,null);
    assert.equal(core.query({type:'episodes',projectId}).length,format==='short'?0:1);
    await page.fill('#writing-instruction','根据已选想法创作一份大纲。');await page.click('#start-writing');await page.wait("!document.querySelector('#show-result').hidden");await page.click('#show-result');
    await page.wait("document.querySelector('#right-content').textContent.includes('合成验收候选')");
    const first=await page.evaluate("document.querySelector('#right-revision').value");
    assert.equal(core.query({type:'branchObject',projectId,branchId,objectId:target.objectId}).selection,null);
    await page.click('#fork-version');await page.wait("document.querySelector('#direction').options.length===2 && !document.querySelector('#write-pane').hidden");
    assert.equal(await page.evaluate("document.querySelector('#start-writing').disabled"),true,'A historical direction must never silently target the configured home branch');
    const text='另一种写法：正文包含中文、🙂、é 和𠮷。\n'+Array.from({length:130},(_,i)=>`第${i+1}段：我们仍然保留钟声与潮汐。`).join('\n');
    await page.fill('#editor',text);await page.click('#save-draft');await page.wait("document.querySelector('#save-state').textContent==='草稿已在本机保存'");
    assert.equal(core.query({type:'revisions',projectId,objectId:target.objectId}).length,1);
    await page.click('#retain-version');await page.wait("document.querySelector('#right-revision').options.length===2");await page.click('#tab-compare');
    const second=await page.evaluate("document.querySelector('#right-revision').value");assert.notEqual(first,second);
    await page.click('#retain-inputs');
    for(const button of ['approve-version','adopt-version']){await page.click('#'+button);await page.wait("document.querySelector('#review-dialog').open");await page.click('#confirm-review');await page.wait("!document.querySelector('#review-dialog').open && !document.querySelector('#approve-version').disabled");}
    await page.wait("document.querySelector('#selection-state').textContent==='已有正式采用版本'");
    assert.equal(core.query({type:'branchObject',projectId,branchId,objectId:target.objectId}).selection,second);
    await snap(format+'-comparison');
    await page.click('#tab-write');await page.evaluate("document.querySelector('#editor').scrollTop=800;document.querySelector('#editor').dispatchEvent(new Event('scroll'))");
    await page.evaluate("document.body.dataset.ready='reloading'");await page.cdp('Page.reload',{ignoreCache:true});await page.wait("document.body.dataset.ready==='true' && document.querySelector('#editor').value.includes('第130段')");
    const scroll=await page.evaluate("({top:document.querySelector('#editor').scrollTop,height:document.querySelector('#editor').scrollHeight,entries:Object.fromEntries(Object.entries(localStorage).filter(([k])=>k.endsWith('/location')))})");report.observations.push({format,scroll});
    assert.ok(scroll.top>600,JSON.stringify(scroll));
    const imports=await page.evaluate("performance.getEntriesByType('resource').filter(x=>x.name.endsWith('.js')).map(x=>new URL(x.name).pathname)");
    assert.deepEqual(imports.sort(),['/studio-presentation.js','/writing-api.js','/writing-client.js','/writing.js']);
    results.push({projectId,targetId:target.objectId,branchId,first,second,format});report.gates[format+'EmptyCreateMockDraftForkReviewReload']=true;
  }
  assert.notEqual(results[0].projectId,results[1].projectId);report.gates.sameNameIsolation=true;
  await page.cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await snap('narrow-writing');
  assert.ok(await page.evaluate('document.documentElement.scrollWidth<=window.innerWidth+1'));report.gates.narrowWidth=true;
  const oldURL=await page.evaluate('location.href');await page.close();await host.close();host=await createHost();
  const fresh=(await nativeRequest(host.path,'open')).url;assert.equal(new URL(fresh).origin,new URL(oldURL).origin);
  page=await chrome.page(fresh);await page.wait("document.body.dataset.ready==='true' && document.querySelector('#editor').value.includes('第130段')");
  report.gates.nativeReentryStableOrigin=true;report.observations.push({works:results,chrome:chrome.version.product});
  assert.deepEqual(chrome.errors,[]);report.ok=true;
}catch(e){report.ok=false;report.error={message:e.message,stack:e.stack};report.browserErrors=chrome?.errors;if(page)await snap('failure').catch(()=>{});process.exitCode=1;}
finally{await chrome?.close();await host?.close();report.targetUnchanged=files.every(f=>hash(readFileSync(f))===sourceSha256[f]);writeFileSync(join(out,'results.json'),JSON.stringify(report,null,2),{flag:'wx'});console.log(JSON.stringify({ok:report.ok,gates:report.gates,error:report.error?.message??null,out}));}
