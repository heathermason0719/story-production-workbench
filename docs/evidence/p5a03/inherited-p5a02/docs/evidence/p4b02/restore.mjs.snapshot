import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { Core,newId } from '../../../src/core.mjs';
import { restoreBackup } from '../../../src/backup.mjs';
import { facts,contentBytes } from '../../../tests/p0d-support.mjs';
import { audioMaterials,audioExecutor,prepareAudioRun,runAudioStep } from '../../../src/audio-runner.mjs';
import { fakeAudioProvider } from '../../../src/fake-audio-provider.mjs';
import { syntheticNonvoice } from '../../../tests/audio-legacy-fixture.mjs';
import { hash } from '../../../src/contracts.mjs';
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
const objectId=e.targetId,target=q('audioTarget',{objectId}),before=q('localImageTarget',{objectId:e.legacy.localObjectId});
const localBefore=q('localAudioTarget',{objectId:e.local.objectId}),localBytes=syntheticNonvoice(7),localPayload={branchId:e.branchId,...e.local,objectId:e.local.objectId,expectedHead:localBefore.state.head,contentHash:hash(localBytes)};delete localPayload.selection;
if(mode==='offline'){
 const session=core.openReviewSession(e.projectId,e.policy.actorIds[0]),control=(type,p)=>core.controlHost([{actorId:e.policy.actorIds[0],actions:['contract','override','authorize']}]).execute(command(type,p,q('projectControl').version),session);
 const materials=audioMaterials(core,e.projectId,objectId),scope={branchId:e.branchId,documentIds:[objectId],responsibility:'audio'};
 control('setUserOverride',{text:'恢复后明确重新委派人声',scope,mode:'delegate',rule:{...scope,materials,actions:['readContext','candidateResult','submitCandidate','execute'],maxIterations:1},expiresAt:null,supersedes:[],startRevisionId:target.state.head});
 const executor=audioExecutor(target.request.config),authorization=control('authorizeProduction',{text:'仅一项本机合成人声',scope,materials,controlHashes:[{documentId:objectId,controlHash:q('effectiveControl',{branchId:e.branchId,documentId:objectId,responsibility:'audio'}).controlHash}],executor,expiresAt:Date.now()+60000,limits:{maxCalls:1,maxConcurrent:1,maxInputBytes:2*1024*1024,maxOutputBytes:16384,maxAmount:null},derivation:'none'});
 const run=prepareAudioRun({core,projectId:e.projectId,objectId,authorizationId:authorization.id}),r=await runAudioStep({core,projectId:e.projectId,workId:run.workId,policy:{authorizationId:authorization.id,responsibility:'audio',executor},executor:fakeAudioProvider(join(destination,'restored-fake.sqlite')),workerId:'restored-audio'});
 assert.equal(r.received.status,'succeeded');assert.equal(q('audioTarget',{objectId}).state.selection,e.selection);
 for(const type of ['rejectRevision','approveRevision','adoptRevision']){const c=command(type,{branchId:e.branchId,objectId,revisionId:r.received.revisionId,expectedSelection:target.state.selectionVersion,baseline:'current',reason:'离线恢复后准确人声人审'}),approvalToken=await core.confirmReview(c,session);core.execute({...c,approvalToken});}
 assert.equal(q('audioTarget',{objectId}).state.selection,r.received.revisionId);
 const local=core.receiveLocalAudio(command('receiveLocalAudio',localPayload),session,localBytes);assert.equal(q('localAudioTarget',{objectId:e.local.objectId}).state.selection,e.local.selection);
 for(const type of ['rejectRevision','approveRevision','adoptRevision']){const c=command(type,{branchId:e.branchId,objectId:e.local.objectId,revisionId:local.revisionId,expectedSelection:localBefore.state.selectionVersion,baseline:'current',reason:'恢复后独立非人声审核'}),approvalToken=await core.confirmReview(c,session);core.execute({...c,approvalToken});}
 assert.equal(q('localAudioTarget',{objectId:e.local.objectId}).state.selection,local.revisionId);
}else{
 const host=await startWorkspace({root:destination,policy:e.policy});
 try{
  const c=await client(host.url),base=()=>({projectId:e.projectId,batchId:target.batchId,targetIds:[objectId],commandId:newId(),expectedVersion:q('projectControl').version});
  assert.equal((await c.call('audio-state',{projectId:e.projectId})).ok,true);assert.equal((await c.call('audio-delegate',base())).ok,true);
  const grant=await c.call('audio-authorize',base());assert.equal(grant.ok,true);assert.equal((await c.call('audio-start',{projectId:e.projectId,objectId,authorizationId:grant.result.id,commandId:newId()})).ok,true);
  for(let i=0;i<100&&q('audioTarget',{objectId}).candidates.length===target.candidates.length;i++)await new Promise(r=>setTimeout(r,40));
  const after=q('audioTarget',{objectId});assert.equal(after.candidates.length,target.candidates.length+1);assert.equal(after.state.selection,e.selection);
  const candidate=after.candidates.find(c=>c.revisionId===after.state.head),manifest=JSON.parse(candidate.output.text),received=await c.call('audio-bytes',{projectId:e.projectId,objectId,attemptId:manifest.requestId});assert.equal(received.ok,true);assert.ok(received.result.manifest.durationMs>0);
  for(const action of ['rejectRevision','approveRevision','adoptRevision']){const review=await c.call('review',{projectId:e.projectId,objectId,revisionId:after.state.head,expectedSelection:after.state.selectionVersion,reason:'恢复工作区准确人声人审',action});assert.equal(review.ok,true);assert.equal((await c.call('confirm',{reviewId:review.result.reviewId,answer:review.result.challenge})).ok,true);}
  assert.equal(q('audioTarget',{objectId}).state.selection,after.state.head);
  const imported=await c.call('audio-import',{projectId:e.projectId,commandId:newId(),planId:e.local.planId,planRevisionId:e.local.planRevisionId,requirementId:e.local.requirementId,objectId:e.local.objectId,expectedHead:localBefore.state.head,source:e.local.source,timing:e.local.timing,base64:localBytes.toString('base64')});assert.equal(imported.ok,true,JSON.stringify(imported));
  assert.equal(q('localAudioTarget',{objectId:e.local.objectId}).state.selection,e.local.selection);
  const read=await c.call('audio-local-bytes',{projectId:e.projectId,objectId:e.local.objectId,revisionId:imported.result.revisionId});assert.equal(read.ok,true);assert.equal(read.result.base64,localBytes.toString('base64'));
  for(const action of ['rejectRevision','approveRevision','adoptRevision']){const review=await c.call('review',{projectId:e.projectId,objectId:e.local.objectId,revisionId:imported.result.revisionId,expectedSelection:localBefore.state.selectionVersion,reason:'恢复工作区非人声独立审核',action});assert.equal(review.ok,true);assert.equal((await c.call('confirm',{reviewId:review.result.reviewId,answer:review.result.challenge})).ok,true);}
  assert.equal(q('localAudioTarget',{objectId:e.local.objectId}).state.selection,imported.result.revisionId);
 }finally{await host.close();}
}
for(const item of e.oldMediaQueries)assert.deepEqual(JSON.parse(JSON.stringify(core.query(item.query))),item.result);
assert.deepEqual(q('localImageTarget',{objectId:e.legacy.localObjectId}),before);
assert.equal(q('executionRun',{runId:e.legacy.unknownRunId}).workItems[0].attempts[0].runtime.status,'unknown');
assert.equal(q('executionRun',{runId:e.legacy.cancelRunId}).workItems[0].attempts[0].runtime.status,'cancel_requested');
for(const [digest,bytes] of Object.entries(e.blobs))assert.equal(contentBytes(out.projectDirectory)[digest],bytes);
console.log(JSON.stringify({passed:true,mode,originalReadDenied:true,network:mode==='offline'?'denied':'localhost-only',tables:Object.keys(e.tables).length,blobs:Object.keys(e.blobs).length,statuses,allFactsAndBytesEqual:true,continuedAudioExecutionAndReview:true,continuedLocalReceptionAndReview:true,oldImageAndVideoFactsUnchanged:true,syntheticOnly:true}));
