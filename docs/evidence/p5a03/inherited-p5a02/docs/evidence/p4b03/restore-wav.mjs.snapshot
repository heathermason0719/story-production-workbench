import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { Core,newId } from '../../../src/core.mjs';
import { restoreBackup } from '../../../src/backup.mjs';
import { inspectAudio } from '../../../src/audio-codec.mjs';
import { originalCosyWav } from '../../../src/cosy-wav.mjs';
import { originalQwenWav } from '../../../src/qwen-wav.mjs';
import { facts,contentBytes } from '../../../tests/p0d-support.mjs';
import { startWorkspace } from '../../../src/workspace.mjs';
import { client } from '../../../tests/collaboration-fixture.mjs';
const [backup,destination,file,originalRoot,privateInput,mode]=process.argv.slice(2),e=JSON.parse(readFileSync(file,'utf8'));
assert.throws(()=>readFileSync(join(privateInput,'results.json')),x=>['EPERM','EACCES'].includes(x.code));
assert.throws(()=>readFileSync(join(originalRoot,e.projectId,'metadata.sqlite')),x=>['EPERM','EACCES'].includes(x.code));
if(mode==='offline')assert.equal(await new Promise(resolve=>{const s=createServer();s.once('error',()=>resolve(true));s.listen(0,'127.0.0.1',()=>s.close(()=>resolve(false)));}),true);
const restored=restoreBackup({backup,destination});assert.deepEqual(facts(restored.projectDirectory),e.tables);assert.deepEqual(contentBytes(restored.projectDirectory),e.blobs);
const core=new Core(destination),query=(type,p={})=>core.query({projectId:e.projectId,type,...p});
assert.deepEqual(JSON.parse(JSON.stringify(query('audioTarget',{objectId:e.targetId}))),e.target);assert.deepEqual(JSON.parse(JSON.stringify(query('executionRun',{runId:e.runId}))),e.execution);
const media=query('audioBytes',{attemptId:e.attemptId}),bytes=Buffer.from(media.base64,'base64'),original=readFileSync(join(restored.projectDirectory,'blobs',e.originalHash));
const reconstruct=e.packagingProvider==='bailian-qwen-speech'?originalQwenWav:originalCosyWav;assert.deepEqual(reconstruct(bytes,media.manifest.packaging),original);assert.equal(inspectAudio(bytes).sampleFrames,e.sampleFrames??9728);
if(mode==='loopback'){
 // Existing trusted read surface can return late media, without creating a
 // preview Revision, review decision or candidate.
 const actorId=newId(),member={actorId,name:'恢复核验',uid:process.getuid()},policy={actorIds:[actorId],projects:[{projectId:e.projectId,branchId:e.branchId,members:[member],access:[{actorId,actions:[]}]}]};
 const host=await startWorkspace({root:destination,policy});try{const c=await client(host.url),r=await c.call('audio-bytes',{projectId:e.projectId,objectId:e.targetId,attemptId:e.attemptId});assert.equal(r.ok,true);assert.equal(r.result.base64,media.base64);}finally{await host.close();}
}
const target=query('audioTarget',{objectId:e.targetId});assert.equal(target.candidates.length,0);assert.equal(target.reviews.length,0);assert.equal(target.state.selection,null);
console.log(JSON.stringify({passed:true,mode,originalReadDenied:true,privateInputReadDenied:true,originalAndDerivedBytesEqual:true,originalFactsEqual:true,latePreserved:true,candidateCount:0,reviewCount:0,selection:null,trustedMediaRead:mode==='loopback'}));
