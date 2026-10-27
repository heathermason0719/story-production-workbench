import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createConnection,createServer} from 'node:net';
import {Core,newId} from '../../../src/core.mjs';
import {restoreBackup} from '../../../src/backup.mjs';
import {startWorkspace} from '../../../src/workspace.mjs';
import {facts,contentBytes} from '../../../tests/p0d-support.mjs';
const [backup,destination,source,file,mode]=process.argv.slice(2),e=JSON.parse(readFileSync(file));
assert.throws(()=>readFileSync(join(source,'metadata.sqlite')),x=>['EPERM','EACCES'].includes(x.code));
assert.equal(await new Promise(resolve=>{const s=createConnection({host:'192.0.2.1',port:9});s.setTimeout(1000,()=>{s.destroy();resolve(false);});s.once('error',x=>resolve(['EPERM','EACCES'].includes(x.code)));s.once('connect',()=>{s.destroy();resolve(false);});}),true);
if(mode==='offline')assert.equal(await new Promise(resolve=>{const s=createServer();s.once('error',x=>resolve(['EPERM','EACCES'].includes(x.code)));s.listen(0,'127.0.0.1',()=>s.close(()=>resolve(false)));}),true);
const restored=restoreBackup({backup,destination});assert.deepEqual(facts(restored.projectDirectory),e.tables);assert.deepEqual(contentBytes(restored.projectDirectory),e.blobs);
const core=new Core(destination,{members:[e.member],confirm:async(_v,c)=>c}),projectId=e.projectId,scope={projectId,objectId:e.objectId},query=(type,p={})=>core.query({projectId,type,...p});assert.throws(()=>core.queryForMember({projectId,type:'project'},e.oldSession),/INVALID_MEMBER_SESSION/);const session=core.openReviewSession(projectId,e.member.actorId),command=(type,payload)=>({projectId,commandId:newId(),type,expectedVersion:null,payload});
const second=query('revision',{revisionId:e.second}),inputs=second.inputs.map(({objectId,revisionId,role})=>({objectId,revisionId,role}));let host;
try{
 let result;
 if(mode==='offline'){
  const d=core.executeHumanRevision(command('createDirection',{homeBranchId:e.branchId,objectId:e.objectId,sourceRevisionId:e.result,name:'隔离恢复另写'}),session);
  core.executeHumanRevision(command('saveDraft',{homeBranchId:e.branchId,branchId:d.branchId,objectId:e.objectId,baseRevisionId:e.result,expectedDraftVersion:1,text:'完全断网恢复后的人工作文，准确选择旧稿依据。',inputs}),session);
  result=core.executeHumanRevision(command('saveDraftVersion',{homeBranchId:e.branchId,branchId:d.branchId,objectId:e.objectId,expectedDraftVersion:2}),session);
  for(const type of ['approveRevision','adoptRevision']){const c=command(type,{branchId:d.branchId,objectId:e.objectId,revisionId:result.revisionId,expectedSelection:0,baseline:'retain',reason:'隔离恢复后明确人审'});core.execute({...c,approvalToken:await core.confirmReview(c,session)});}
 }else{
  host=await startWorkspace({root:destination,policy:{actorId:e.member.actorId,projects:[{projectId,branchId:e.branchId,members:[e.member]}]}});
  const u=new URL(host.url),r=await fetch(u.origin+'/api/connect',{method:'POST',headers:{Origin:u.origin,'Content-Type':'application/json'},body:JSON.stringify({key:u.hash.slice(1)})}),cookie=r.headers.get('set-cookie').split(';')[0];
  const call=async(method,input)=>{const r=await fetch(u.origin+'/api/v1',{method:'POST',headers:{Origin:u.origin,'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify({version:'workbench/writing/v1',method,input})}),d=await r.json();assert.ok(d.ok,JSON.stringify(d.error));return d.result;};
  const d=await call('forkFromRevision',{...scope,commandId:newId(),sourceRevisionId:e.result,name:'仅本机恢复另写'});
  await call('saveDraft',{...scope,commandId:newId(),branchId:d.branchId,baseRevisionId:e.result,expectedDraftVersion:1,text:'localhost 恢复后的人工改稿，保留确切来源。',inputs});
  result=await call('retainVersion',{...scope,commandId:newId(),branchId:d.branchId,expectedDraftVersion:2});
  // Existing review application targets its configured home branch; review the
  // unchanged original selected result while proving new direction provenance.
  for(const action of ['approveRevision','adoptRevision']){const review=await call('prepareReview',{...scope,revisionId:e.result,expectedSelection:1,baseline:'retain',reason:'恢复后核对准确旧成果',action});await call('answerReview',{reviewId:review.reviewId,answer:review.challenge});}
 }
 assert.equal(query('revision',{revisionId:result.revisionId}).inputs[0].revisionId,inputs[0].revisionId);
 const after=facts(restored.projectDirectory);for(const table of ['control_records','production_authorizations','context_snapshots','execution_runs','execution_attempts','agent_candidates','execution_deliveries'])assert.deepEqual(after[table],e.tables[table]);for(const [name,bytes]of Object.entries(e.blobs))assert.equal(contentBytes(restored.projectDirectory)[name],bytes);
 console.log(JSON.stringify({ok:true,mode,format:e.format,initialAllFactsAndBytesEqual:true,originalReadDenied:true,externalNetworkDenied:true,oldSessionRejected:true,continuedHumanSourceRetainReview:true,realModelCalls:0}));
}finally{await host?.close();}
