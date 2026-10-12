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
import { watchAdjusted,adjustedProposal,change,reenter,settled } from './browser.mjs';
async function isolatedWorkspace(args){
 const child=spawn('/usr/bin/sandbox-exec',args,{env:{PATH:process.env.PATH},stdio:['pipe','pipe','pipe']});let stdout='',stderr='';const done=new Promise(resolve=>child.once('close',exitCode=>resolve(exitCode)));child.stderr.on('data',b=>stderr+=b);child.stdout.on('data',b=>stdout+=b);
 async function line(number){const start=Date.now();while(Date.now()-start<20000){const lines=stdout.split('\n');if(lines.length>number+1)return JSON.parse(lines[number]);if(child.exitCode!==null)throw Error(stderr);await new Promise(r=>setTimeout(r,30));}throw Error('Isolated host startup/re-entry timeout');}
 let playback=null,chrome;try{const ready=await line(0);chrome=await browser();const page=await chrome.page(ready.url.replace('/#','/edit#'));await settled(page);const before=await watchAdjusted(page);
  const cue=await page.evaluate("document.querySelector('#soundAdjustments input[data-field=gain]:last-child')?.dataset.id");
  const cueId=await page.evaluate("[...document.querySelectorAll('#soundAdjustments input[data-field=gain]')].at(-1).dataset.id");await change(page,'sounds',cueId,'gain',0.4);
  await page.wait("document.querySelector('#sessionStatus').textContent.includes('SESSION_EXPIRED')");child.stdin.write('reentry\n');const link=await line(1);await reenter(page,link);assert.equal(await page.evaluate("[...document.querySelectorAll('#soundAdjustments input[data-field=gain]')].at(-1).value"),'0.4');
  await page.click('#save');await settled(page);await page.evaluate("document.querySelector('#mode').value='preview'");const after=await watchAdjusted(page,0.4);playback={before,after,actualSessionExpired:true,trustedReentry:true,unconfirmedBufferPreserved:true};await page.close();assert.deepEqual(chrome.errors,[]);child.stdin.end('complete\n');const exitCode=await done;
  // Both first lines are private delivery links. They never enter evidence.
  return {exitCode,stdout:stdout.split('\n').slice(2).join('\n'),stderr,playback,browser:chrome.version};
 }finally{if(chrome)await chrome.close();if(child.exitCode===null){child.kill('SIGKILL');await done;}}
}
const parent=realpathSync(mkdtempSync(join(tmpdir(),'p5a02-restore-'))),cleanup=[],scenarios=[];
try{for(const serial of [false,true]){
 const s=await editFixture({after:f=>cleanup.push(f)},serial);s.proposal=adjustedProposal(s);const r=s.create({...s.createCommand,payload:{...s.createCommand.payload,proposal:s.proposal}});await s.adopt(r.objectId,r.revisionId);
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
