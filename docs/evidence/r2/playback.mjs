import assert from 'node:assert/strict';
import {mkdirSync,existsSync,writeFileSync,readFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {editFixture} from '../../../tests/edit-fixture.mjs';
import {videoPolicy} from '../../../tests/video-fixture.mjs';
import {startWorkspace} from '../../../src/workspace.mjs';
import {browser} from '../../../tests/browser-driver.mjs';
import {watch} from '../p5a01/browser.mjs';
import {hash} from '../../../src/contracts.mjs';
const out=resolve(process.argv[2]??'');assert.ok(out.startsWith(resolve('tmp/u2/r2')+'/')&&!existsSync(out));mkdirSync(out,{recursive:true});mkdirSync(join(out,'temporary'));process.env.TMPDIR=join(out,'temporary');const files=['src/material-source.mjs','src/material-sources.mjs','src/media-dispatch.mjs','src/revision-guards.mjs','src/edit-plan.mjs','src/revisions.mjs'],sourceSha256=Object.fromEntries(files.map(f=>[f,hash(readFileSync(f))])),report={schema:'r2-playback/v1',sourceSha256,realProviderCalls:0,scenarios:[]},cleanup=[];let host,chrome,page;
try{
 chrome=await browser({profileRoot:out});
 for(const serial of [false,true]){
  const s=await editFixture({after:f=>cleanup.push(f)},serial);host=await startWorkspace({root:s.root,policy:videoPolicy(s)});const url=new URL(host.url);url.pathname='/edit';url.search=new URLSearchParams({project:s.projectId,episode:s.episode?.objectId??'project'});page=await chrome.page(url.href);
  const settled=()=>page.wait("document.querySelector('#status')?.textContent==='事实已刷新'");await settled();for(let i=0;i<2;i++)await page.evaluate(`document.querySelector('select[data-shot-id="${s.shots[i].objectId}"]').value='${s.videos[i].revisionId}'`);await page.click('#create');await settled();const objectId=await page.evaluate("document.querySelector('#edit').value"),revisionId=await page.evaluate("document.querySelector('#revision').value");assert.equal(s.query('branchObject',{branchId:s.branch,objectId}).selection,null);
  await page.click('#load');await page.wait("document.querySelector('#diagnostics').textContent.includes('EDIT_PLAN_UNADOPTED')");for(const button of ['approve','adopt']){await page.click('#'+button);await page.wait("document.querySelector('#review').open");await page.click('#confirm');await page.wait("!document.querySelector('#review').open");await settled();assert.equal(s.query('branchObject',{branchId:s.branch,objectId}).selection,button==='adopt'?revisionId:null);}
  const playback=await watch(page);writeFileSync(join(out,(serial?'serial':'short')+'.png'),await page.screenshot());await page.cdp('Page.reload');await settled();const reopened=await watch(page);report.scenarios.push({serial,saveApproveAdoptSeparate:true,actualTwoVideoTimeAndIndependentAudio:true,playback,reopened});await page.close();await host.close();host=null;
 }
 assert.deepEqual(chrome.errors,[]);report.passed=true;
}catch(e){report.passed=false;report.error={message:e.message,stack:e.stack};process.exitCode=1;}
finally{await chrome?.close();await host?.close();for(const f of cleanup.reverse())await f();report.targetUnchanged=files.every(f=>hash(readFileSync(f))===sourceSha256[f]);if(!report.targetUnchanged){report.passed=false;process.exitCode=1;}writeFileSync(join(out,'results.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({passed:report.passed,scenarios:report.scenarios.length,error:report.error}));}
