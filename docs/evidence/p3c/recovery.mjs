import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync,existsSync,realpathSync} from 'node:fs';
import {resolve,join,dirname} from 'node:path';
import {spawn} from 'node:child_process';
import {Core} from '../../../src/core.mjs';
import {hash} from '../../../src/contracts.mjs';
import {createBackup} from '../../../src/backup.mjs';
import {createWorkspaceApplication} from '../../../src/workspace-application.mjs';
import {facts,contentBytes} from '../../../tests/p0d-support.mjs';
import {productionRelations} from './oracle.mjs';

const [file,arg]=process.argv.slice(2);assert.ok(file&&arg,'successful browser result and fresh output required');
const source=JSON.parse(readFileSync(file)),out=resolve(arg);assert.equal(source.schema,'p3c-browser/v1');assert.equal(source.ok,true);assert.equal(source.stableTarget,true);assert.equal(source.realModelCalls,0);
assert.ok(out.startsWith(resolve('tmp/u2/p3c')+'/')&&!existsSync(out));for(const [path,digest]of Object.entries(source.sourceSha256))assert.equal(hash(readFileSync(path)),digest,'source binding '+path);mkdirSync(out,{recursive:true,mode:0o700});
const root=realpathSync(join(source.workspace,'library')),sourceRun=realpathSync(dirname(file)),scripts=['docs/evidence/p3c/recovery.mjs','docs/evidence/p3c/restore.mjs','docs/evidence/p3c/oracle.mjs','tests/p0d-support.mjs'];
const report={schema:'p3c-recovery/v1',realModelCalls:0,sourceSha256:source.sourceSha256,recoverySha256:Object.fromEntries(scripts.map(f=>[f,hash(readFileSync(f))])),scenarios:[]};
try{
 assert.deepEqual(source.works.map(w=>w.format).sort(),['serial','short']);
 for(const work of source.works){
  const member=source.member,core=new Core(root,{members:[member],confirm:()=>{throw Error('source review forbidden');}}),session=core.openReviewSession(work.projectId,member.actorId),app=createWorkspaceApplication({core}),entry={projectId:work.projectId,branchId:work.branchId,actorId:member.actorId,members:[member],session,actions:['edit','organize','createWriting','approveRevision','adoptRevision']},context=app.createContext({actorId:member.actorId,entries:new Map([[work.projectId,entry]])});
  let projection;try{projection=await app.invoke(context,{version:'workbench/writing/v1',method:'readProduction',input:{projectId:work.projectId,handoffId:work.handoffId}});}finally{app.close();}
  const original=join(root,work.projectId),deniedDirectories=[sourceRun,realpathSync(join(source.workspace,'private')),'/Users/xiaobaimac/.codex','/Users/xiaobaimac/.codex-alt'],expected={...work,member,oldSession:session,projection:JSON.parse(JSON.stringify(projection)),tables:facts(original),blobs:contentBytes(original),deniedDirectories};expected.relations=productionRelations(expected.tables,expected.blobs);
  if(work.format==='serial')assert.ok(expected.relations.automaticSourceVersions>=2);
  const mutations=[['missing shot',x=>{x.shot_sources=[];}],['changed exact source',x=>{const r=x.shot_sources[0],p=JSON.parse(r.payload);p.text+='篡改';r.payload=JSON.stringify(p);}],['missing AV registration',x=>{x.av_documents=[];}]];
  for(const [label,mutate]of mutations){const tables=structuredClone(expected.tables);mutate(tables);assert.throws(()=>productionRelations(tables,expected.blobs),undefined,label);}
  if(work.format==='serial'){assert.equal(expected.relations.cancelledRequests,1);const tables=structuredClone(expected.tables),row=tables.creation_requests.find(r=>JSON.parse(r.intent).schema==='production-cancellation/v1'),intent=JSON.parse(row.intent);intent.requestId=work.handoffId;row.intent=JSON.stringify(intent);assert.throws(()=>productionRelations(tables,expected.blobs));mutations.push(['changed stopped request',()=>{}]);}
  expected.independentNegativeCases=mutations.map(x=>x[0]);const expectedFile=join(out,work.format+'-expected.json'),backup=join(out,work.format+'-backup');writeFileSync(expectedFile,JSON.stringify(expected),{flag:'wx',mode:0o600});createBackup({root,projectId:work.projectId,destination:backup});
  for(const mode of ['offline','localhost']){
   const name=work.format+'-'+mode,profile=`(version 1)(allow default)(deny network*)(deny file-read* (subpath ${JSON.stringify(root)}))${deniedDirectories.map(p=>`(deny file-read* (subpath ${JSON.stringify(p)}))`).join('')}${mode==='localhost'?'(allow network-inbound (local ip "localhost:*"))(allow network-outbound (remote ip "localhost:*"))':''}`;
   const result=await new Promise((resolve,reject)=>{const child=spawn('/usr/bin/sandbox-exec',['-p',profile,process.execPath,new URL('./restore.mjs',import.meta.url).pathname,backup,join(out,name),original,expectedFile,mode],{env:{PATH:process.env.PATH},stdio:['ignore','pipe','pipe']});let stdout='',stderr='';const timer=setTimeout(()=>child.kill('SIGKILL'),45000);child.stdout.on('data',b=>stdout+=b);child.stderr.on('data',b=>stderr+=b);child.once('error',reject);child.once('exit',code=>{clearTimeout(timer);resolve({code,stdout,stderr});});});
   writeFileSync(join(out,name+'.log'),JSON.stringify(result),{flag:'wx'});assert.equal(result.code,0,result.stderr);const details=JSON.parse(result.stdout.trim().split('\n').at(-1));assert.equal(details.ok,true);report.scenarios.push({...details,independentNegativeCases:expected.independentNegativeCases});
  }
 }
 report.targetUnchanged=[...Object.entries(report.sourceSha256),...Object.entries(report.recoverySha256)].every(([f,digest])=>hash(readFileSync(f))===digest);assert.equal(report.targetUnchanged,true);report.ok=true;
}catch(error){report.ok=false;report.error={message:error.message,stack:error.stack};process.exitCode=1;}
writeFileSync(join(out,'results.json'),JSON.stringify(report,null,2),{flag:'wx'});console.log(JSON.stringify({ok:report.ok,scenarios:report.scenarios,error:report.error?.message.slice(0,600),out}));
