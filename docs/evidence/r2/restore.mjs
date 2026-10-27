import {canonical} from '../../../src/contracts.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createConnection,createServer} from 'node:net';
import {Core,newId} from '../../../src/core.mjs';
import {restoreBackup} from '../../../src/backup.mjs';
import {startWorkspace} from '../../../src/workspace.mjs';
import {workspaceMaterials} from '../../../src/workspace-materials.mjs';
import {workspaceNavigation} from '../../../src/workspace-navigation.mjs';
import {facts,contentBytes} from '../../../tests/p0d-support.mjs';
const [backup,destination,original,file,mode]=process.argv.slice(2),e=JSON.parse(readFileSync(file));
assert.throws(()=>readFileSync(join(original,'metadata.sqlite')),x=>['EPERM','EACCES'].includes(x.code));
assert.equal(await new Promise(resolve=>{const s=createConnection({host:'192.0.2.1',port:9});s.setTimeout(1000,()=>{s.destroy();resolve(false);});s.once('error',x=>resolve(['EPERM','EACCES'].includes(x.code)));s.once('connect',()=>{s.destroy();resolve(false);});}),true);
if(mode==='offline')assert.equal(await new Promise(resolve=>{const s=createServer();s.once('error',x=>resolve(['EPERM','EACCES'].includes(x.code)));s.listen(0,'127.0.0.1',()=>s.close(()=>resolve(false)));}),true);
const restored=restoreBackup({backup,destination});assert.deepEqual(facts(restored.projectDirectory),e.tables);assert.deepEqual(contentBytes(restored.projectDirectory),e.blobs);
const core=new Core(destination,{members:e.members,confirm:async(_v,c)=>c}),projectId=e.projectId,session=core.openReviewSession(projectId,e.actorId),entry={projectId,branchId:e.branchId,members:e.members,actorId:e.actorId,session,actions:[]},api=workspaceMaterials(core);
assert.throws(()=>core.queryForMember({projectId,type:'project'},e.oldSession),/INVALID_MEMBER_SESSION/);
for(const p of e.scopes){const actual=api.api('/api/material-state',p,entry),expected=e.materials.find(m=>m.requirement.requirementId===p.requirementId);assert.equal(canonical(JSON.parse(JSON.stringify(actual))),canonical(expected));for(const c of actual.candidates.filter(c=>c.readable)){const bytes=api.api('/api/material-bytes',{...p,objectId:c.objectId,revisionId:c.revisionId},entry);assert.equal(bytes.manifest.contentHash,c.manifest.contentHash);}}
assert.equal(canonical(JSON.parse(JSON.stringify(workspaceNavigation(core).api('/api/navigation',{projectId,episode:e.episode},entry)))),canonical(e.navigation));
assert.equal(canonical(JSON.parse(JSON.stringify(core.query({projectId,type:'editPlayback',branchId:e.branchId,objectId:e.edit.objectId,revisionId:e.edit.revisionId,mode:'preview'})))),canonical(e.playback));
let host;
try{
 if(mode==='localhost'){
  host=await startWorkspace({root:destination,policy:{actorId:e.actorId,projects:[{projectId,branchId:e.branchId,members:e.members}]}});const u=new URL(host.url),r=await fetch(u.origin+'/api/connect',{method:'POST',headers:{Origin:u.origin,'Content-Type':'application/json'},body:JSON.stringify({key:u.hash.slice(1)})}),cookie=r.headers.get('set-cookie').split(';')[0];
  const request=async(path,p)=>{const r=await fetch(u.origin+path,{method:'POST',headers:{Origin:u.origin,'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify(p)}),d=await r.json();assert.ok(d.ok,JSON.stringify(d.error));return d.result;};
  for(const p of e.scopes)assert.deepEqual((await request('/api/material-state',p)).candidates,e.materials.find(m=>m.requirement.requirementId===p.requirementId).candidates);
  const call=(method,input)=>request('/api/v1',{version:'workbench/writing/v1',method,input});
  for(const action of ['approveRevision','adoptRevision']){const review=await call('prepareReview',{projectId,objectId:e.review.objectId,revisionId:e.review.revisionId,expectedSelection:e.review.expectedSelection,action,baseline:'retain',reason:'合成恢复后独立人工核对'});await call('answerReview',{reviewId:review.reviewId,answer:review.challenge});}
 }else{
  for(const type of ['approveRevision','adoptRevision']){const command={projectId,commandId:newId(),type,expectedVersion:null,payload:{branchId:e.branchId,objectId:e.review.objectId,revisionId:e.review.revisionId,expectedSelection:e.review.expectedSelection,baseline:'retain',reason:'断网恢复后独立人工核对'}};core.execute({...command,approvalToken:await core.confirmReview(command,session)});}
 }
 const after=facts(restored.projectDirectory);for(const table of ['image_targets','media_receipts','video_targets','video_receipts','audio_targets','audio_receipts','local_image_targets','local_image_receipts','local_audio_targets','local_audio_receipts','reused_media_targets','reused_media_receipts','control_records','execution_runs','execution_attempts','execution_deliveries'])assert.deepEqual(after[table],e.tables[table]);for(const [file,bytes]of Object.entries(e.blobs))assert.equal(contentBytes(restored.projectDirectory)[file],bytes);
 console.log(JSON.stringify({passed:true,format:e.format,mode,initialAllFactsAndBytesEqual:true,independentDomainBackupValidation:true,sharedReadResultsEqual:true,httpReadEqual:mode==='localhost',humanReviewContinues:true,oldSessionRejected:true,originalReadDenied:true,externalNetworkDenied:true,realProviderCalls:0}));
}finally{await host?.close();}
