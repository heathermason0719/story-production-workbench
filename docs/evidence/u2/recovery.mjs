import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync,realpathSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {spawn} from 'node:child_process';
import {Core} from '../../../src/core.mjs';
import {hash} from '../../../src/contracts.mjs';
import {createBackup} from '../../../src/backup.mjs';
import {readPrivate} from '../../../src/project-provisioning.mjs';
import {facts,contentBytes} from '../../../tests/p0d-support.mjs';
import {exerciseRestoredStudio} from './recovery-browser.mjs';

const [sourceFile,outArg]=process.argv.slice(2);if(!sourceFile||!outArg)throw Error('successful current U2 browser result and fresh output directory required');
const out=resolve(outArg);mkdirSync(out);mkdirSync('tmp/u2/recovery',{recursive:true});const temporary=mkdtempSync(resolve('tmp/u2/recovery/run-'));
const report={schema:'u2-recovery/v1',newModelCalls:0,source:{file:sourceFile,hash:hash(readFileSync(sourceFile))},scenarios:[]};
try{
  const source=JSON.parse(readFileSync(sourceFile));assert.equal(source.ok,true);assert.equal(source.targetUnchanged,true);
  for(const [file,digest]of Object.entries(source.sourceSha256))assert.equal(hash(readFileSync(file)),digest,'source binding '+file);
  const workspace=source.privateRun,root=realpathSync(join(workspace,'library'));
  for(const work of source.works){
    const config=readPrivate(join(workspace,'private/projects',work.projectId+'.json')).project,member=config.members[0],core=new Core(root,{members:config.members,confirm:()=>{throw Error('No source review');}}),oldSession=core.openReviewSession(work.projectId,member.actorId);
    const scope={projectId:work.projectId,branchId:work.branchId,objectId:work.objectId},discussion=core.discussionHost(),threads=discussion.list(scope,oldSession).map(t=>discussion.read({...scope,threadId:t.threadId},oldSession));
    assert.equal(threads.length,2);assert.equal(threads.reduce((n,t)=>n+t.turns.length,0),3);
    const draft=core.queryForMember({projectId:work.projectId,type:'workspaceDocument',branchId:work.branchId,objectId:work.objectId},oldSession).directions.find(d=>d.branchId===work.branchId).draft;
    const directory=join(root,work.projectId),expected={...work,oldSession,threads,draft,policy:{actorIds:config.members.map(m=>m.actorId),projects:[config]},tables:facts(directory),blobs:contentBytes(directory)};
    const expectedFile=join(temporary,work.format+'.json');writeFileSync(expectedFile,JSON.stringify(expected),{flag:'wx',mode:0o600});
    const backup=join(temporary,work.format+'-backup');createBackup({root,projectId:work.projectId,destination:backup});
    for(const mode of ['offline','workspace']){
      const profile=`(version 1)(allow default)(deny network*)(deny file-read* (subpath ${JSON.stringify(root)}))(deny file-read* (subpath ${JSON.stringify(realpathSync(join(workspace,'private')))}))(deny file-read* (subpath "/Users/xiaobaimac/.codex"))(deny file-read* (subpath "/Users/xiaobaimac/.codex-alt"))${mode==='workspace'?'(allow network-inbound (local ip "localhost:*"))(allow network-outbound (remote ip "localhost:*"))':''}`;
      const name=work.format+'-'+mode,screenshots=join(out,name);mkdirSync(screenshots);
      const result=await new Promise((resolve,reject)=>{
        const child=spawn('/usr/bin/sandbox-exec',['-p',profile,process.execPath,new URL('./restore.mjs',import.meta.url).pathname,backup,join(temporary,name),directory,expectedFile,mode],{env:{PATH:process.env.PATH},stdio:['ignore','pipe','pipe','ipc']});let stdout='',stderr='',received=false;
        const timer=setTimeout(()=>child.kill('SIGKILL'),120000);child.stdout.on('data',b=>stdout+=b);child.stderr.on('data',b=>stderr+=b);child.once('error',reject);
        child.on('message',async message=>{if(message.type!=='ready'||received)return;received=true;try{child.send({type:'browserResult',result:await exerciseRestoredStudio(message,screenshots)});}catch(error){if(child.connected)child.send({type:'browserResult',error:error.message});}});
        child.once('exit',status=>{clearTimeout(timer);resolve({status,stdout,stderr});});
      });
      writeFileSync(join(out,name+'.stdout.txt'),result.stdout,{flag:'wx'});writeFileSync(join(out,name+'.stderr.txt'),result.stderr,{flag:'wx'});assert.equal(result.status,0,result.stderr);
      const details=JSON.parse(result.stdout.trim().split('\n').at(-1));assert.equal(details.ok,true);report.scenarios.push(details);
    }
  }
  report.ok=true;
}catch(error){report.ok=false;report.error={message:error.message,stack:error.stack};process.exitCode=1;}
writeFileSync(join(out,'results.json'),JSON.stringify(report,null,2),{flag:'wx'});console.log(JSON.stringify({ok:report.ok,scenarios:report.scenarios.length,error:report.error?.message,out}));
