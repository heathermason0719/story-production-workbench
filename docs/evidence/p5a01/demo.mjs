import assert from 'node:assert/strict';
import { mkdtempSync,realpathSync,writeFileSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn,spawnSync } from 'node:child_process';
import { editFixture } from '../../../tests/edit-fixture.mjs';
import { videoPolicy } from '../../../tests/video-fixture.mjs';
import { facts,contentBytes } from '../../../tests/p0d-support.mjs';
import { createBackup } from '../../../src/backup.mjs';
import { browser } from '../../../tests/browser-driver.mjs';
import { watch } from './browser.mjs';
async function isolatedWorkspace(args){
 const child=spawn('/usr/bin/sandbox-exec',args,{env:{PATH:process.env.PATH},stdio:['pipe','pipe','pipe']});let stdout='',stderr='';const done=new Promise(resolve=>child.once('close',exitCode=>resolve(exitCode)));child.stderr.on('data',b=>stderr+=b);
 let playback=null,chrome;try{const ready=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Isolated host startup timeout')),20000);child.once('error',reject);child.once('exit',()=>{clearTimeout(timer);reject(Error(stderr));});child.stdout.on('data',b=>{stdout+=b;if(stdout.includes('\n')){clearTimeout(timer);resolve(JSON.parse(stdout.split('\n')[0]));}});});
  chrome=await browser();const page=await chrome.page(ready.url.replace('/#','/edit#'));await page.wait("document.querySelector('#status').textContent==='事实已刷新'");playback=await watch(page);await page.click('#save');await page.wait("document.querySelector('#status').textContent==='事实已刷新'");await page.close();assert.deepEqual(chrome.errors,[]);child.stdin.end('complete\n');const exitCode=await done;return {exitCode,stdout:stdout.split('\n').slice(1).join('\n'),stderr,playback,browser:chrome.version};
 }finally{if(chrome)await chrome.close();if(child.exitCode===null){child.kill('SIGKILL');await done;}}
}
const parent=realpathSync(mkdtempSync(join(tmpdir(),'p5a01-restore-'))),cleanup=[],scenarios=[];
try{for(const serial of [false,true]){
 const s=await editFixture({after:f=>cleanup.push(f)},serial),r=s.create();await s.adopt(r.objectId,r.revisionId);
 const saveCommand=s.command('saveEditRevision',{branchId:s.branch,objectId:r.objectId,expectedHead:r.revisionId,sourceRevisionId:r.revisionId,proposal:s.proposal});
 const directory=join(s.root,s.projectId),backup=join(parent,serial+'-backup'),schema=createBackup({root:s.root,projectId:s.projectId,destination:backup}).schemaVersion,e={serial,schema,projectId:s.projectId,branchId:s.branch,objectId:r.objectId,revisionId:r.revisionId,members:s.members,policy:videoPolicy(s),edit:s.query('editPlan',{objectId:r.objectId,branchId:s.branch}),tables:facts(directory),blobs:contentBytes(directory),saveCommand,oldSession:s.session};
 const expected=join(parent,serial+'-expected.json');writeFileSync(expected,JSON.stringify(e));
 for(const mode of ['offline','workspace']){
  const profile=`(version 1)(allow default)(deny network*)(deny file-read* (subpath ${JSON.stringify(realpathSync(s.root))}))${mode==='workspace'?'(allow network-inbound (local ip "localhost:*"))(allow network-outbound (remote ip "localhost:*"))(allow network-bind (local ip "localhost:*"))':''}`;
  const args=['-p',profile,process.execPath,new URL('./restore.mjs',import.meta.url).pathname,backup,join(parent,serial+'-'+mode),realpathSync(directory),expected,mode],r=mode==='workspace'?await isolatedWorkspace(args):spawnSync('/usr/bin/sandbox-exec',args,{encoding:'utf8',env:{PATH:process.env.PATH},timeout:90000,maxBuffer:32*1024*1024});
  scenarios.push({serial,mode,command:['sandbox-exec',...args],exitCode:r.exitCode??r.status,stdout:r.stdout,stderr:r.stderr,playback:r.playback??null,browser:r.browser??null});assert.equal(r.exitCode??r.status,0,JSON.stringify(scenarios.at(-1)));
 }
 assert.deepEqual(facts(directory),e.tables);assert.deepEqual(contentBytes(directory),e.blobs);
}console.log(JSON.stringify({passed:true,syntheticOnly:true,scenarios},null,2));}catch(e){console.log(JSON.stringify({passed:false,scenarios,error:{message:e.message,stack:e.stack}},null,2));process.exitCode=1;}finally{cleanup.reverse().forEach(f=>f());rmSync(parent,{recursive:true,force:true});}
