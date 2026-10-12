import assert from 'node:assert/strict';
import { createInterface } from 'node:readline';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { Core,newId } from '../../../src/core.mjs';
import { restoreBackup } from '../../../src/backup.mjs';
import { facts,contentBytes } from '../../../tests/p0d-support.mjs';
import { startWorkspace } from '../../../src/workspace.mjs';
const [backup,destination,original,file,mode]=process.argv.slice(2),e=JSON.parse(readFileSync(file,'utf8'));
assert.throws(()=>readFileSync(join(original,'metadata.sqlite')),x=>['EPERM','EACCES'].includes(x.code));
if(mode==='offline')assert.equal(await new Promise(resolve=>{const s=createServer();s.once('error',x=>resolve(['EPERM','EACCES'].includes(x.code)));s.listen(0,'127.0.0.1',()=>s.close(()=>resolve(false)));}),true);
const out=restoreBackup({backup,destination});assert.deepEqual(facts(out.projectDirectory),e.tables);assert.deepEqual(contentBytes(out.projectDirectory),e.blobs);
const core=new Core(destination,{members:e.members,confirm:async(_v,c)=>c}),q=(type,p={})=>core.query({projectId:e.projectId,type,branchId:e.branchId,...p});
assert.deepEqual(q('editPlan',{objectId:e.objectId}),e.edit);assert.equal(q('editPlayback',{objectId:e.objectId,revisionId:e.revisionId,mode:'formal'}).ready,true);
assert.throws(()=>core.executeHumanRevision(e.saveCommand,e.oldSession),/INVALID_MEMBER_SESSION|EXPIRED_MEMBER_SESSION/);
let playback=null;
if(mode==='offline'){
 const session=core.openReviewSession(e.projectId,e.members[0].actorId),r=core.executeHumanRevision(e.saveCommand,session);assert.equal(q('editPlan',{objectId:e.objectId}).versions.length,e.edit.versions.length+1);assert.equal(q('branchObject',{objectId:e.objectId}).selection,e.revisionId);
 for(const type of ['approveRevision','adoptRevision']){const c={projectId:e.projectId,commandId:newId(),type,expectedVersion:null,payload:{branchId:e.branchId,objectId:e.objectId,revisionId:r.revisionId,expectedSelection:e.edit.state.selectionVersion,baseline:'current',reason:'隔离恢复后准确计划人审'}};core.execute({...c,approvalToken:await core.confirmReview(c,session)});}
 assert.equal(q('editPlayback',{objectId:e.objectId,revisionId:r.revisionId,mode:'formal'}).ready,true);
}else{
 const host=await startWorkspace({root:destination,policy:e.policy,sessionLifetimeMs:12000});
 try{console.log(JSON.stringify({url:host.url}));const input=createInterface({input:process.stdin});let completed=false;for await(const line of input){if(line==='reentry'){console.log(JSON.stringify({url:host.issueReentry(e.members[0].actorId).url}));continue;}assert.equal(line,'complete');completed=true;break;}input.close();assert.equal(completed,true);assert.equal(q('editPlan',{objectId:e.objectId}).versions.length,e.edit.versions.length+1);assert.equal(q('branchObject',{objectId:e.objectId}).selection,e.revisionId);}finally{await host.close();}

}
const after=facts(out.projectDirectory);for(const table of ['media_receipts','video_receipts','audio_receipts','local_image_receipts','local_audio_receipts','agent_candidates','edit_documents','shot_sources'])assert.deepEqual(after[table],e.tables[table]);for(const [digest,bytes] of Object.entries(e.blobs))assert.equal(contentBytes(out.projectDirectory)[digest],bytes);
console.log(JSON.stringify({passed:true,mode,serial:e.serial,originalReadDenied:true,network:mode==='offline'?'denied':'localhost-only',schema:e.schema,tables:Object.keys(e.tables).length,blobs:Object.keys(e.blobs).length,allFactsAndBytesEqualBeforeContinue:true,oldMediaCandidatesAndPlanRegistryUnchanged:true,oldCredentialsRejected:true,continuedRevision:true,sessionReentryVerified:mode==='workspace',playback},null,2));
