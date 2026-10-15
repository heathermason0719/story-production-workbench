import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync,realpathSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {spawn} from 'node:child_process';
import {Core} from '../../../../src/core.mjs';
import {hash} from '../../../../src/contracts.mjs';
import {createBackup} from '../../../../src/backup.mjs';
import {readPrivate} from '../../../../src/project-provisioning.mjs';
import {startCreatorBridge} from '../../../../src/creator-bridge.mjs';
import {facts,contentBytes} from '../../../../tests/p0d-support.mjs';
import {exerciseRestoredWorkspace} from '../s4/recovery-browser.mjs';
const [mainFile,altFile,outArg]=process.argv.slice(2);if(!mainFile||!altFile||!outArg)throw Error('two successful current real records and fresh output directory required');
const out=resolve(outArg);mkdirSync(out);const temporary=mkdtempSync(resolve('tmp/ar01/config-restore-'));
const report={schema:'writing-configuration-recovery/v1',newModelCalls:0,scenarios:[]};
try{
 for(const file of [mainFile,altFile]){
  const real=JSON.parse(readFileSync(file));assert.equal(real.ok,true);for(const [f,digest]of Object.entries(real.sourceSha256))assert.equal(hash(readFileSync(f)),digest,'Real source binding: '+f);
  const workspace=resolve('tmp/ar01/cfg',real.privateRun,'w'),root=realpathSync(join(workspace,'library')),w=real.work,config=readPrivate(join(workspace,'private/projects',w.projectId+'.json')).project;
  const core=new Core(root,{members:config.members,confirm:()=>{throw Error('No original review');}}),oldSession=core.openReviewSession(w.projectId,config.members[0].actorId);
  const bridge=await startCreatorBridge({call:()=>{throw Error('No original tools');}}),oldBridgeSecret=bridge.secret;await bridge.close();
  const directory=join(root,w.projectId),queries=[{type:'projectControl'},...core.query({projectId:w.projectId,type:'executionRuns'}).map(r=>({type:'executionRun',runId:r.runId})),{type:'workspaceDocument',objectId:w.documentId,branchId:w.branchId}].map(q=>({query:{projectId:w.projectId,...q},result:core.query({projectId:w.projectId,...q})}));
  const expected={...w,policy:{actorIds:config.members.map(m=>m.actorId),projects:[config]},oldSession,oldBridgeSecret,tables:facts(directory),blobs:contentBytes(directory),queries};
  const expectedFile=join(temporary,real.accountId+'.json');writeFileSync(expectedFile,JSON.stringify(expected),{mode:0o600,flag:'wx'});
  const backup=join(temporary,real.accountId+'-backup');createBackup({root,projectId:w.projectId,destination:backup});
  for(const mode of ['offline','workspace']){
   const profile=`(version 1)(allow default)(deny network*)(deny file-read* (subpath ${JSON.stringify(root)}))(deny file-read* (subpath ${JSON.stringify(realpathSync(join(workspace,'private')))}))(deny file-read* (subpath "/Users/xiaobaimac/.codex"))(deny file-read* (subpath "/Users/xiaobaimac/.codex-alt"))${mode==='workspace'?'(allow network-inbound (local ip "localhost:*"))(allow network-outbound (remote ip "localhost:*"))':''}`;
   const name=real.accountId+'-'+mode,screenshots=join(out,name);mkdirSync(screenshots);
   const args=['-p',profile,process.execPath,new URL('../s4/restore.mjs',import.meta.url).pathname,backup,join(temporary,name),directory,expectedFile,mode,screenshots];
   const result=await new Promise((resolve,reject)=>{
    const child=spawn('/usr/bin/sandbox-exec',args,{env:{PATH:process.env.PATH},stdio:['ignore','pipe','pipe','ipc']});let stdout='',stderr='',received=false;
    const timer=setTimeout(()=>{child.kill('SIGKILL');},120000);child.stdout.on('data',b=>stdout+=b);child.stderr.on('data',b=>stderr+=b);child.once('error',reject);
    child.on('message',async message=>{if(message.type!=='ready'||received)return;received=true;try{child.send({type:'browserResult',result:await exerciseRestoredWorkspace(message,screenshots)});}catch(e){if(child.connected)child.send({type:'browserResult',error:e.message});}});
    child.once('exit',status=>{clearTimeout(timer);resolve({status,stdout,stderr});});
   });
   writeFileSync(join(out,name+'.stdout.txt'),result.stdout,{flag:'wx'});writeFileSync(join(out,name+'.stderr.txt'),result.stderr,{flag:'wx'});assert.equal(result.status,0,result.stderr);
   const details=JSON.parse(result.stdout.trim().split('\n').at(-1));assert.equal(details.ok,true);report.scenarios.push({accountId:real.accountId,source:{file,hash:hash(readFileSync(file))},...details});
  }
 }
 report.ok=true;
}catch(e){report.ok=false;report.error={message:e.message,stack:e.stack};process.exitCode=1;}
writeFileSync(join(out,'results.json'),JSON.stringify(report,null,2),{flag:'wx'});console.log(JSON.stringify(report));
