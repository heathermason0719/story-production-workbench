import { localPNG,localSource } from '../../../tests/local-images-fixture.mjs';
import { hash } from '../../../src/contracts.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { Core,newId } from '../../../src/core.mjs';
import { restoreBackup } from '../../../src/backup.mjs';
import { facts,contentBytes } from '../../../tests/p0d-support.mjs';
import { startWorkspace } from '../../../src/workspace.mjs';
import { client } from '../../../tests/collaboration-fixture.mjs';
import { imageMaterials,imageExecutor,prepareImageRun,runImageStep } from '../../../src/image-runner.mjs';
import { fakeImageProvider } from '../../../src/fake-image-provider.mjs';
const [backup,destination,original,file,mode]=process.argv.slice(2),e=JSON.parse(readFileSync(file,'utf8'));
assert.throws(()=>readFileSync(join(original,'metadata.sqlite')),x=>['EPERM','EACCES'].includes(x.code));
if(mode==='offline')assert.equal(await new Promise(resolve=>{const s=createServer();s.once('error',x=>resolve(['EPERM','EACCES'].includes(x.code)));s.listen(0,'127.0.0.1',()=>s.close(()=>resolve(false)));}),true);
const out=restoreBackup({backup,destination});assert.deepEqual(facts(out.projectDirectory),e.tables);assert.deepEqual(contentBytes(out.projectDirectory),e.blobs);
const core=new Core(destination,{members:e.policy.projects[0].members,confirm:async(_v,c)=>c}),q=(type,p={})=>core.query({projectId:e.projectId,type,...p}),command=(type,payload,expectedVersion=null)=>({projectId:e.projectId,commandId:newId(),type,payload,expectedVersion});
for(const item of e.queries)assert.deepEqual(JSON.parse(JSON.stringify(core.query(item.query))),item.result);
assert.deepEqual(q('executionRuns').map(r=>q('executionRun',{runId:r.runId}).workItems[0].attempts.at(-1)?.runtime.status).sort(),e.statuses);
const objectId=e.targetId,target=q('imageTarget',{objectId});
if(mode==='offline'){
 const session=core.openReviewSession(e.projectId,e.policy.actorIds[0]),control=(type,p)=>core.controlHost([{actorId:e.policy.actorIds[0],actions:['contract','override','authorize']}]).execute(command(type,p,q('projectControl').version),session),materials=imageMaterials(core,e.projectId,objectId),scope={branchId:e.branchId,documentIds:[objectId],responsibility:'image'};
 control('setUserOverride',{text:'离线恢复后新委派',scope,mode:'delegate',rule:{...scope,materials,actions:['readContext','candidateResult','submitCandidate','execute'],maxIterations:1},expiresAt:null,supersedes:[],startRevisionId:target.state.head});
 const executor=imageExecutor(target.request.config),authorization=control('authorizeProduction',{text:'恢复后仅一项合成fake',scope,materials,controlHashes:[{documentId:objectId,controlHash:q('effectiveControl',{branchId:e.branchId,documentId:objectId,responsibility:'image'}).controlHash}],executor,expiresAt:Date.now()+60000,limits:{maxCalls:1,maxConcurrent:1,maxInputBytes:2*1024*1024,maxOutputBytes:16384,maxAmount:null},derivation:'none'});
 const run=prepareImageRun({core,projectId:e.projectId,objectId,authorizationId:authorization.id}),r=await runImageStep({core,projectId:e.projectId,workId:run.workId,policy:{authorizationId:authorization.id,responsibility:'image',executor},executor:fakeImageProvider(join(destination,'restored-fake.sqlite')),workerId:'restored-image'});assert.equal(r.received.status,'succeeded');assert.equal(q('imageTarget',{objectId}).state.selection,e.selection);
 const local=q('localImageTarget',{objectId:e.localObjectId}),bytes=localPNG(42),received=core.receiveLocalImage(command('receiveLocalImage',{branchId:e.branchId,planId:local.basis.planId,planRevisionId:local.basis.planRevisionId,requirementId:local.basis.requirement.requirementId,objectId:local.objectId,expectedHead:local.state.head,contentHash:hash(bytes),source:localSource}),session,bytes);
 assert.equal(q('localImageTarget',{objectId:local.objectId}).state.selection,local.state.selection);assert.equal(q('localImageTarget',{objectId:local.objectId}).candidates.length,3);assert.equal(q('localImageBytes',{objectId:local.objectId,revisionId:received.revisionId}).base64,bytes.toString('base64'));
 for(const type of ['approveRevision','adoptRevision']){const c=command(type,{branchId:e.branchId,objectId:local.objectId,revisionId:received.revisionId,expectedSelection:local.state.selectionVersion,baseline:'current',reason:'离线恢复后继续准确图片人审'}),approvalToken=await core.confirmReview(c,session);core.execute({...c,approvalToken});}
 const c=command('renameProject',{name:'恢复后继续合成作品'},1);assert.deepEqual(core.execute(c),core.execute(c));
}else{
 const host=await startWorkspace({root:destination,policy:e.policy});try{const c=await client(host.url),base=()=>({projectId:e.projectId,batchId:target.batchId,targetIds:[objectId],commandId:newId(),expectedVersion:q('projectControl').version});
 assert.equal((await c.call('image-state',{projectId:e.projectId})).ok,true);assert.equal((await c.call('image-delegate',base())).ok,true);const grant=await c.call('image-authorize',base());assert.equal(grant.ok,true);assert.equal((await c.call('image-start',{projectId:e.projectId,objectId,authorizationId:grant.result.id,commandId:newId()})).ok,true);
 for(let i=0;i<100&&q('imageTarget',{objectId}).candidates.length===target.candidates.length;i++)await new Promise(r=>setTimeout(r,40));const after=q('imageTarget',{objectId});assert.equal(after.candidates.length,target.candidates.length+1);
 for(const action of ['approveRevision','adoptRevision']){const review=await c.call('review',{projectId:e.projectId,objectId,revisionId:after.state.head,expectedSelection:after.state.selectionVersion,reason:'恢复后准确图片人审',action});assert.equal(review.ok,true);assert.equal((await c.call('confirm',{reviewId:review.result.reviewId,answer:review.result.challenge})).ok,true);}
 const local=q('localImageTarget',{objectId:e.localObjectId}),received=await c.call('image-import',{projectId:e.projectId,commandId:newId(),planId:local.basis.planId,planRevisionId:local.basis.planRevisionId,requirementId:local.basis.requirement.requirementId,objectId:local.objectId,expectedHead:local.state.head,source:localSource,base64:localPNG(43).toString('base64')});assert.equal(received.ok,true);
 assert.equal(q('localImageTarget',{objectId:local.objectId}).candidates.length,3);assert.equal(q('localImageTarget',{objectId:local.objectId}).state.selection,local.state.selection);
 for(const action of ['approveRevision','adoptRevision']){const review=await c.call('review',{projectId:e.projectId,objectId:local.objectId,revisionId:received.result.revisionId,expectedSelection:local.state.selectionVersion,reason:'恢复工作区继续本地图片人审',action});assert.equal(review.ok,true);assert.equal((await c.call('confirm',{reviewId:review.result.reviewId,answer:review.result.challenge})).ok,true);}
 }finally{await host.close();}
}
for(const [digest,bytes]of Object.entries(e.blobs))assert.equal(contentBytes(out.projectDirectory)[digest],bytes);
console.log(JSON.stringify({passed:true,mode,originalReadDenied:true,network:mode==='offline'?'denied':'localhost-only',tables:Object.keys(e.tables).length,blobs:Object.keys(e.blobs).length,statuses:e.statuses,allFactsAndBytesEqual:true,continuedLocalReceptionReviewAndFakeExecution:true,syntheticOnly:true}));
