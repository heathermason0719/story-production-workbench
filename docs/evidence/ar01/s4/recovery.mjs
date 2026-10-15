import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync,readdirSync,realpathSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {spawn} from 'node:child_process';
import {Core} from '../../../../src/core.mjs';
import {hash} from '../../../../src/contracts.mjs';
import {createBackup} from '../../../../src/backup.mjs';
import {readPrivate} from '../../../../src/project-provisioning.mjs';
import {startCreatorBridge} from '../../../../src/creator-bridge.mjs';
import {facts,contentBytes} from '../../../../tests/p0d-support.mjs';
import {exerciseRestoredWorkspace} from './recovery-browser.mjs';

const [realFile,outArg]=process.argv.slice(2);if(!realFile||!outArg)throw Error('real evidence and a fresh result directory required');
const real=JSON.parse(readFileSync(realFile));assert.equal(real.ok,true);assert.equal(real.works.length,2);
const out=resolve(outArg);mkdirSync(out);mkdirSync('tmp/ar01',{recursive:true});
const temporary=mkdtempSync(resolve('tmp/ar01/recovery-')),root=realpathSync(resolve('workspace-data/library'));
mkdirSync('workspace-data/backups',{recursive:true,mode:0o700});const backupRoot=mkdtempSync(resolve('workspace-data/backups/ar01-'));
const files=['src','web','tests'].flatMap(d=>readdirSync(d).filter(f=>/\.(mjs|js|html|css)$/.test(f)).map(f=>d+'/'+f)).concat(['docs/evidence/ar01/s4/recovery.mjs','docs/evidence/ar01/s4/restore.mjs','docs/evidence/ar01/s4/recovery-browser.mjs']);
const sourceSha256=Object.fromEntries(files.map(f=>[f,hash(readFileSync(f))])),report={schema:'ar01-real-recovery/v1',realEvidence:{file:realFile,hash:hash(readFileSync(realFile))},sourceSha256,newModelCalls:0,scenarios:[],backupRoot};
try{for(const w of real.works){
  const config=readPrivate(join('workspace-data/private/projects',w.projectId+'.json')).project;
  const core=new Core(root,{members:config.members,confirm:()=>{throw Error('No original review requested');}}),oldSession=core.openReviewSession(w.projectId,config.members[0].actorId);
  const bridge=await startCreatorBridge({call:()=>{throw Error('Recovery probe has no tool authority');}}),oldBridgeSecret=bridge.secret;await bridge.close();
  const documentId=w.documents[w.format==='short'?'短片剧本':'第十二集局部剧本'];
  const directory=join(root,w.projectId),queries=[{type:'projectControl'},...core.query({projectId:w.projectId,type:'executionRuns'}).map(r=>({type:'executionRun',runId:r.runId})),...core.query({projectId:w.projectId,type:'documents'}).flatMap(d=>[{type:'document',objectId:d.objectId},{type:'workspaceDocument',objectId:d.objectId,branchId:w.branchId}])].map(q=>({query:{projectId:w.projectId,...q},result:core.query({projectId:w.projectId,...q})}));
  const expected={projectId:w.projectId,branchId:w.branchId,documentId,format:w.format,policy:{actorIds:config.members.map(m=>m.actorId),projects:[config]},oldSession,oldBridgeSecret,tables:facts(directory),blobs:contentBytes(directory),queries};
  const expectedFile=join(temporary,w.format+'.json');writeFileSync(expectedFile,JSON.stringify(expected),{mode:0o600,flag:'wx'});
  const backup=join(backupRoot,w.format);createBackup({root,projectId:w.projectId,destination:backup});
  for(const mode of ['offline','workspace']){
    const profile=`(version 1)(allow default)(deny network*)(deny file-read* (subpath ${JSON.stringify(root)}))(deny file-read* (subpath ${JSON.stringify(realpathSync('workspace-data/private'))}))${mode==='workspace'?'(allow network-inbound (local ip "localhost:*"))(allow network-outbound (remote ip "localhost:*"))':''}`;
    const destination=join(temporary,w.format+'-'+mode),screenshots=join(out,w.format+'-'+mode);mkdirSync(screenshots);
    const args=['-p',profile,process.execPath,new URL('./restore.mjs',import.meta.url).pathname,backup,destination,directory,expectedFile,mode,screenshots];
    const started=Date.now(),r=await new Promise((done,reject)=>{
      const child=spawn('/usr/bin/sandbox-exec',args,{env:{PATH:process.env.PATH},stdio:['ignore','pipe','pipe','ipc']});let stdout='',stderr='',received=false;
      const timer=setTimeout(()=>{stderr+='\nIsolation child timed out';child.kill('SIGKILL');},120000);
      child.stdout.on('data',b=>stdout+=b);child.stderr.on('data',b=>stderr+=b);child.once('error',reject);
      child.on('message',async message=>{if(message.type!=='ready'||received)return;received=true;try{child.send({type:'browserResult',result:await exerciseRestoredWorkspace(message,screenshots)});}catch(error){if(child.connected)child.send({type:'browserResult',error:error.message});}});
      child.once('exit',status=>{clearTimeout(timer);done({status,stdout,stderr});});
    });
    const name=w.format+'-'+mode;writeFileSync(join(out,name+'.stdout.txt'),r.stdout??'',{flag:'wx'});writeFileSync(join(out,name+'.stderr.txt'),r.stderr??'',{flag:'wx'});
    report.scenarios.push({format:w.format,mode,command:['/usr/bin/sandbox-exec',...args],exitCode:r.status,elapsedMs:Date.now()-started,stdout:name+'.stdout.txt',stderr:name+'.stderr.txt'});assert.equal(r.status,0,r.stderr+'\n'+r.stdout);
  }
  assert.deepEqual(facts(directory),expected.tables);assert.deepEqual(contentBytes(directory),expected.blobs);
}report.ok=true;}catch(e){report.ok=false;report.error={message:e.message,stack:e.stack};process.exitCode=1;}
report.targetUnchanged=files.every(f=>hash(readFileSync(f))===sourceSha256[f]);report.ok=report.ok===true&&report.targetUnchanged;
writeFileSync(join(out,'results.json'),JSON.stringify(report,null,2),{flag:'wx'});console.log(JSON.stringify({ok:report.ok,scenarios:report.scenarios.map(({format,mode,exitCode})=>({format,mode,exitCode})),error:report.error?.message?.slice(0,500)??null,out}));if(!report.ok)process.exitCode=1;
