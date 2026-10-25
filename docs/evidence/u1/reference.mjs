// Visual reference only: copied W frontend on the isolated local simulator.
// Never start a donor backend or point this at a real supplier/service.
import {browser} from '../../../tests/browser-driver.mjs';
import {readFileSync,writeFileSync,mkdirSync,readdirSync,statSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {hash} from '../../../src/contracts.mjs';
import assert from 'node:assert/strict';
const origin=process.argv[2],out=resolve(process.argv[3]??'');if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)||!process.argv[3])throw Error('loopback simulator origin and fresh output required');mkdirSync(out);
if(!process.argv[4])throw Error('copied reference runtime directory required');
const original=resolve('../workbench-source-lab/screenwriter_workbench_v1.8.8/client'),copy=resolve(process.argv[4],'apps/screenwriter');
const files=dir=>readdirSync(dir).flatMap(n=>{const f=join(dir,n);return statSync(f).isDirectory()?files(f):/\.(css|js)$/.test(f)?[f]:[];});
const frontend=files(original).map(file=>{const relative=file.slice(original.length+1),sha256=hash(readFileSync(file));assert.equal(hash(readFileSync(join(copy,relative))),sha256,relative);return {file:relative,sha256};});
const report={schema:'studio-reference/v1',simulation:true,frontend,frontendUnmodified:true,gates:{}};let chrome,page;
try{
  chrome=await browser();page=await chrome.page(origin);await page.wait('document.body && !!document.querySelector(".project-card")');
  await page.cdp('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  const snap=async name=>writeFileSync(join(out,name+'.png'),await page.screenshot(),{flag:'wx'});
  await snap('original-projects-light');await page.click('.project-card');await page.wait('!!document.querySelector(".workbench-v2")');
  await page.click('[data-module="script"]');await page.wait('!!document.querySelector(".reader-body") && document.querySelector(".reader-body").textContent.includes("雨夜")');
  await snap('original-reader-light');await page.click('#btn-theme-toggle');await snap('original-reader-dark');
  report.gates.originalPickerAndScriptBothThemes=true;report.chrome=chrome.version;report.ok=true;
}catch(error){report.ok=false;report.error=error.message;process.exitCode=1;}
finally{await chrome?.close();writeFileSync(join(out,'results.json'),JSON.stringify(report,null,2),{flag:'wx'});console.log(JSON.stringify({ok:report.ok,error:report.error??null}));}
