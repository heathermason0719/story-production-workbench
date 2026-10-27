import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync,existsSync,realpathSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {spawn} from 'node:child_process';
import {Core} from '../../../src/core.mjs';
import {hash} from '../../../src/contracts.mjs';
import {createBackup} from '../../../src/backup.mjs';
import {facts,contentBytes} from '../../../tests/p0d-support.mjs';
const [file,arg]=process.argv.slice(2),source=JSON.parse(readFileSync(file)),out=resolve(arg??'');assert.ok(source.ok&&source.targetUnchanged);assert.ok(out.startsWith(resolve('tmp/u2/p2j')+'/')&&!existsSync(out));for(const [f,digest]of Object.entries(source.sourceSha256))assert.equal(hash(readFileSync(f)),digest,f);mkdirSync(out,{recursive:true,mode:0o700});const root=realpathSync(join(source.workspace,'library')),report={schema:'p2j-recovery/v1',realModelCalls:0,scenarios:[],sourceSha256:source.sourceSha256};
try{
 for(const work of source.works){const core=new Core(root,{members:[work.member],confirm:()=>{throw Error('no source review');}}),original=join(root,work.projectId),expected={...work,oldSession:core.openReviewSession(work.projectId,work.member.actorId),tables:facts(original),blobs:contentBytes(original)},expectedFile=join(out,work.format+'-expected.json'),backup=join(out,work.format+'-backup');writeFileSync(expectedFile,JSON.stringify(expected),{flag:'wx',mode:0o600});createBackup({root,projectId:work.projectId,destination:backup});
  for(const mode of ['offline','localhost']){const profile=`(version 1)(allow default)(deny network*)(deny file-read* (subpath ${JSON.stringify(root)}))(deny file-read* (subpath ${JSON.stringify(realpathSync(join(source.workspace,'private')))}))(deny file-read* (subpath "/Users/xiaobaimac/.codex"))(deny file-read* (subpath "/Users/xiaobaimac/.codex-alt"))${mode==='localhost'?'(allow network-inbound (local ip "localhost:*"))(allow network-outbound (remote ip "localhost:*"))':''}`;
   const result=await new Promise((resolve,reject)=>{const child=spawn('/usr/bin/sandbox-exec',['-p',profile,process.execPath,new URL('./restore.mjs',import.meta.url).pathname,backup,join(out,work.format+'-'+mode),original,expectedFile,mode],{env:{PATH:process.env.PATH},stdio:['ignore','pipe','pipe']});let stdout='',stderr='';const timer=setTimeout(()=>child.kill('SIGKILL'),45000);child.stdout.on('data',b=>stdout+=b);child.stderr.on('data',b=>stderr+=b);child.once('error',reject);child.on('exit',code=>{clearTimeout(timer);resolve({code,stdout,stderr});});});
   writeFileSync(join(out,work.format+'-'+mode+'.log'),JSON.stringify(result),{flag:'wx'});assert.equal(result.code,0,result.stderr);report.scenarios.push(JSON.parse(result.stdout.trim().split('\n').at(-1)));
  }
 }
 report.ok=true;
}catch(e){report.ok=false;report.error={message:e.message,stack:e.stack};process.exitCode=1;}
writeFileSync(join(out,'results.json'),JSON.stringify(report,null,2),{flag:'wx'});console.log(JSON.stringify({ok:report.ok,scenarios:report.scenarios,error:report.error?.message}));
