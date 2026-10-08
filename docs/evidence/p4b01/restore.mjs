import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { Core,newId } from '../../../src/core.mjs';
import { restoreBackup } from '../../../src/backup.mjs';
import { facts,contentBytes } from '../../../tests/p0d-support.mjs';
import { videoMaterials,videoExecutor,prepareVideoRun,runVideoStep } from '../../../src/video-runner.mjs';
import { fakeVideoProvider } from '../../../src/fake-video-provider.mjs';
import { startWorkspace } from '../../../src/workspace.mjs';
import { client } from '../../../tests/collaboration-fixture.mjs';

const [backup,destination,original,file,mode]=process.argv.slice(2),e=JSON.parse(readFileSync(file,'utf8'));
assert.throws(()=>readFileSync(join(original,'metadata.sqlite')),x=>['EPERM','EACCES'].includes(x.code));
if(mode==='offline')assert.equal(await new Promise(resolve=>{const s=createServer();s.once('error',x=>resolve(['EPERM','EACCES'].includes(x.code)));s.listen(0,'127.0.0.1',()=>s.close(()=>resolve(false)));}),true);
const out=restoreBackup({backup,destination});assert.deepEqual(facts(out.projectDirectory),e.tables);assert.deepEqual(contentBytes(out.projectDirectory),e.blobs);
const core=new Core(destination,{members:e.policy.projects[0].members,confirm:async(_v,c)=>c});
const q=(type,p={})=>core.query({projectId:e.projectId,type,...p}),command=(type,payload,expectedVersion=null)=>({projectId:e.projectId,commandId:newId(),type,payload,expectedVersion});
for(const item of e.queries)assert.deepEqual(JSON.parse(JSON.stringify(core.query(item.query))),item.result);
const statuses=q('executionRuns').flatMap(r=>q('executionRun',{runId:r.runId}).workItems.flatMap(w=>w.attempts.map(a=>a.runtime.status))).sort();assert.deepEqual(statuses,e.statuses);
const objectId=e.targetId,target=q('videoTarget',{objectId}),before=q('localImageTarget',{objectId:e.legacy.localObjectId});
if(mode==='offline'){
 const session=core.openReviewSession(e.projectId,e.policy.actorIds[0]),control=(type,p)=>core.controlHost([{actorId:e.policy.actorIds[0],actions:['contract','override','authorize']}]).execute(command(type,p,q('projectControl').version),session);
 const materials=videoMaterials(core,e.projectId,objectId),scope={branchId:e.branchId,documentIds:[objectId],responsibility:'video'};
 control('setUserOverride',{text:'恢复后明确重新委派视频',scope,mode:'delegate',rule:{...scope,materials,actions:['readContext','candidateResult','submitCandidate','execute'],maxIterations:1},expiresAt:null,supersedes:[],startRevisionId:target.state.head});
 const executor=videoExecutor(target.request.config),authorization=control('authorizeProduction',{text:'仅一项本机合成视频',scope,materials,controlHashes:[{documentId:objectId,controlHash:q('effectiveControl',{branchId:e.branchId,documentId:objectId,responsibility:'video'}).controlHash}],executor,expiresAt:Date.now()+60000,limits:{maxCalls:1,maxConcurrent:1,maxInputBytes:2*1024*1024,maxOutputBytes:16384,maxAmount:null},derivation:'none'});
 const run=prepareVideoRun({core,projectId:e.projectId,objectId,authorizationId:authorization.id}),r=await runVideoStep({core,projectId:e.projectId,workId:run.workId,policy:{authorizationId:authorization.id,responsibility:'video',executor},executor:fakeVideoProvider(join(destination,'restored-fake.sqlite')),workerId:'restored-video'});
 assert.equal(r.received.status,'succeeded');assert.equal(q('videoTarget',{objectId}).state.selection,e.selection);
 for(const type of ['rejectRevision','approveRevision','adoptRevision']){const c=command(type,{branchId:e.branchId,objectId,revisionId:r.received.revisionId,expectedSelection:target.state.selectionVersion,baseline:'current',reason:'离线恢复后准确视频人审'}),approvalToken=await core.confirmReview(c,session);core.execute({...c,approvalToken});}
 assert.equal(q('videoTarget',{objectId}).state.selection,r.received.revisionId);
}else{
 const host=await startWorkspace({root:destination,policy:e.policy});
 try{
  const c=await client(host.url),base=()=>({projectId:e.projectId,batchId:target.batchId,targetIds:[objectId],commandId:newId(),expectedVersion:q('projectControl').version});
  assert.equal((await c.call('video-state',{projectId:e.projectId})).ok,true);assert.equal((await c.call('video-delegate',base())).ok,true);
  const grant=await c.call('video-authorize',base());assert.equal(grant.ok,true);assert.equal((await c.call('video-start',{projectId:e.projectId,objectId,authorizationId:grant.result.id,commandId:newId()})).ok,true);
  for(let i=0;i<100&&q('videoTarget',{objectId}).candidates.length===target.candidates.length;i++)await new Promise(r=>setTimeout(r,40));
  const after=q('videoTarget',{objectId});assert.equal(after.candidates.length,target.candidates.length+1);assert.equal(after.state.selection,e.selection);
  const candidate=after.candidates.find(c=>c.revisionId===after.state.head),manifest=JSON.parse(candidate.output.text),received=await c.call('video-bytes',{projectId:e.projectId,objectId,attemptId:manifest.requestId});assert.equal(received.ok,true);assert.equal(received.result.manifest.durationMs,2000);
  for(const action of ['rejectRevision','approveRevision','adoptRevision']){const review=await c.call('review',{projectId:e.projectId,objectId,revisionId:after.state.head,expectedSelection:after.state.selectionVersion,reason:'恢复工作区准确视频人审',action});assert.equal(review.ok,true);assert.equal((await c.call('confirm',{reviewId:review.result.reviewId,answer:review.result.challenge})).ok,true);}
  assert.equal(q('videoTarget',{objectId}).state.selection,after.state.head);
 }finally{await host.close();}
}
assert.deepEqual(q('localImageTarget',{objectId:e.legacy.localObjectId}),before);
assert.equal(q('executionRun',{runId:e.legacy.unknownRunId}).workItems[0].attempts[0].runtime.status,'unknown');
assert.equal(q('executionRun',{runId:e.legacy.cancelRunId}).workItems[0].attempts[0].runtime.status,'cancel_requested');
for(const [digest,bytes] of Object.entries(e.blobs))assert.equal(contentBytes(out.projectDirectory)[digest],bytes);
console.log(JSON.stringify({passed:true,mode,originalReadDenied:true,network:mode==='offline'?'denied':'localhost-only',tables:Object.keys(e.tables).length,blobs:Object.keys(e.blobs).length,statuses,allFactsAndBytesEqual:true,continuedVideoExecutionAndReview:true,oldImageFactsUnchanged:true,syntheticOnly:true}));
