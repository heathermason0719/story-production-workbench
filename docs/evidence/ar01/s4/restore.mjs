import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,readdirSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {createServer,createConnection} from 'node:net';
import {restoreBackup} from '../../../../src/backup.mjs';
import {Core,newId} from '../../../../src/core.mjs';
import {startWorkspace} from '../../../../src/workspace.mjs';
import {startCreatorBridge} from '../../../../src/creator-bridge.mjs';
import {facts,contentBytes} from '../../../../tests/p0d-support.mjs';
const [backup,destination,original,file,mode,screenshots]=process.argv.slice(2),e=JSON.parse(readFileSync(file));
assert.throws(()=>readFileSync(join(original,'metadata.sqlite')),x=>['EPERM','EACCES'].includes(x.code));
assert.equal(await new Promise(resolve=>{const s=createConnection({host:'192.0.2.1',port:9});s.setTimeout(1000,()=>{s.destroy();resolve(false);});s.once('error',x=>resolve(['EPERM','EACCES'].includes(x.code)));s.once('connect',()=>{s.destroy();resolve(false);});}),true,'Non-loopback network remains denied');
if(mode==='offline')assert.equal(await new Promise(resolve=>{const s=createServer();s.once('error',x=>resolve(['EPERM','EACCES'].includes(x.code)));s.listen(0,'127.0.0.1',()=>s.close(()=>resolve(false)));}),true);
const restored=restoreBackup({backup,destination});assert.deepEqual(facts(restored.projectDirectory),e.tables);assert.deepEqual(contentBytes(restored.projectDirectory),e.blobs);
assert.equal(existsSync(join(destination,'private')),false);assert.ok(!readdirSync(backup,{recursive:true}).some(x=>/codex-binding|control\.sock|owner\.json|clients/.test(x)));
const member=e.policy.projects[0].members[0],core=new Core(destination,{members:[member],confirm:async(_v,c)=>c}),q=(type,p={})=>core.query({projectId:e.projectId,type,...p});
for(const item of e.queries)assert.deepEqual(JSON.parse(JSON.stringify(core.query(item.query))),item.result);
assert.throws(()=>core.queryForMember({projectId:e.projectId,type:'project'},e.oldSession),/INVALID_MEMBER_SESSION/);
const before=q('branchObject',{branchId:e.branchId,objectId:e.documentId}),originalRevision=q('revision',{revisionId:before.head}),runIds=q('executionRuns').map(r=>r.runId);
let bridge,host,continued;
try{
 if(mode==='offline'){
  const session=core.openReviewSession(e.projectId,member.actorId),command={projectId:e.projectId,commandId:newId(),type:'createRevision',expectedVersion:null,payload:{objectId:e.documentId,branchId:e.branchId,expectedHead:before.head,parentRevisionIds:[before.head],content:{schema:'text/v1',text:originalRevision.content.text+'\n\n离线恢复工程续写。'},inputs:originalRevision.inputs.map(({objectId,revisionId,role})=>({objectId,revisionId,role}))}};
  const result=core.executeHumanRevision(command,session);assert.deepEqual(core.executeHumanRevision(command,session),result);assert.equal(q('branchObject',{branchId:e.branchId,objectId:e.documentId}).selection,before.selection);continued='offline original Core member edit and same-key replay';
 }else{
  let called=false;bridge=await startCreatorBridge({call:()=>{called=true;throw Error('No restored tool authorization');}});
  const rejected=await fetch(bridge.url,{method:'POST',headers:{Authorization:'Bearer '+e.oldBridgeSecret,'Content-Type':'application/json'},body:'{}'});assert.equal(rejected.status,401);assert.equal(called,false);
  host=await startWorkspace({root:destination,policy:e.policy});
  process.send({type:'ready',url:host.url,projectId:e.projectId,documentId:e.documentId,episodeId:q('document',{objectId:e.documentId}).episodeId,head:before.head,text:originalRevision.content.text});
  const message=await new Promise(resolve=>process.once('message',resolve));assert.equal(message.type,'browserResult');assert.equal(message.error,undefined,message.error);
  const {fromNew,fromOld,newText,oldText}=message.result;assert.notEqual(fromNew,before.head);assert.notEqual(fromOld,fromNew);
  assert.equal(q('revision',{revisionId:fromNew}).content.text,newText);assert.equal(q('revision',{revisionId:fromOld}).content.text,oldText);
  const final=q('branchObject',{branchId:e.branchId,objectId:e.documentId});assert.equal(final.head,fromOld);assert.equal(final.selection,fromNew);
  continued='localhost new UI edit, compare, approve and adopt; old UI reads and saves same document; new UI observes same revision';
 }
 assert.deepEqual(q('executionRuns').map(r=>r.runId),runIds);const after=facts(restored.projectDirectory);for(const t of ['control_records','execution_runs','execution_attempts','agent_candidates','execution_deliveries'])assert.deepEqual(after[t],e.tables[t]);
 for(const [name,bytes]of Object.entries(e.blobs))assert.equal(contentBytes(restored.projectDirectory)[name],bytes);
 console.log(JSON.stringify({ok:true,mode,format:e.format,originalReadDenied:true,network:mode==='offline'?'fully-denied':'localhost-only',initialAllFactsAndBytesEqual:true,tables:Object.keys(e.tables).length,blobs:Object.keys(e.blobs).length,queries:e.queries.length,oldSessionRejected:true,oldBridgeCredentialRejected:mode==='workspace',privateConfigurationExcluded:true,automaticModelStarts:0,continued}));
}finally{await host?.close();await bridge?.close();process.disconnect?.();}
