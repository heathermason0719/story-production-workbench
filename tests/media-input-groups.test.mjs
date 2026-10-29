import test from 'node:test';
import {assert} from './support.mjs';
import {avFixture} from './av-fixture.mjs';
import {newId} from '../src/core.mjs';
import {canonical,hash} from '../src/contracts.mjs';
import {fakeImageConfig} from '../src/fake-image-provider.mjs';
import {imageMaterials,imageExecutor,prepareImageRun} from '../src/image-runner.mjs';
import {validateMediaInputFacts} from '../src/media-input.mjs';
import {facts,contentBytes} from './p0d-support.mjs';
import {createBackup,restoreBackup} from '../src/backup.mjs';
import {join} from 'node:path';
import {spawn} from 'node:child_process';

function fixture(t){
 const s=avFixture(t),session=s.core.openReviewSession(s.projectId,s.members[0].actorId),edit=(type,payload,commandId=newId())=>s.core.executeHumanRevision({...s.command(type,payload),commandId},session);
 const scopes=['准确方案一','准确方案二'].map(name=>{const plan=s.create(name),body=s.proposal(),r=s.save(plan.objectId,body);return {planId:plan.objectId,planRevisionId:r.revisionId,contentHash:r.contentHash,requirementIds:body.requirements.map(r=>r.requirementId)};});
 const groupId=newId(),request={schema:'media-operation/v1',medium:'image',scopes,configuration:{profileId:'synthetic',options:{}},config:fakeImageConfig,profileId:'synthetic',external:false,selectionMode:'automatic',maxCalls:2,maxConcurrent:1,externalMaterialsAllowed:false,voiceAssignments:[],summary:{synthetic:true}},children=scopes.map(scope=>({requestId:newId(),scope}));
 const groupPayload={branchId:s.branch,request,children},recordGroup=()=>edit('recordMediaGroup',groupPayload,groupId);
 const childPayload=scope=>({branchId:s.branch,...Object.fromEntries(['planId','planRevisionId','requirementIds'].map(k=>[k,scope[k]])),medium:'image',selectionMode:'automatic',reason:'有界组内准确方案',intent:canonical({schema:'media-operation/v1',request,groupId}),config:fakeImageConfig,limits:{maxCalls:1,maxConcurrent:1,maxInputBytes:2097152,maxOutputBytes:16384,maxAmount:null},externalMaterialsAllowed:false,groupId});
 const recordChild=i=>edit('recordMediaRequest',childPayload(scopes[i]),children[i].requestId);
 const control=(type,payload)=>s.core.controlHost([{actorId:s.members[0].actorId,actions:['contract','override','authorize','revoke']}]).execute(s.command(type,payload,{expectedVersion:s.query('projectControl').version}),session);
 function prepare(){recordGroup();const targets=children.map((_,i)=>{const work=recordChild(i),scope=scopes[i],batch=edit('createImageBatch',{branchId:s.branch,planId:scope.planId,revisionId:scope.planRevisionId,requirementIds:scope.requirementIds,config:fakeImageConfig,inputMode:work.inputMode});return {work,objectId:batch.targets[0].objectId};});
  control('setCreationContract',{text:'两个真实范围的原执行',rules:targets.map(t=>({branchId:s.branch,documentIds:[t.objectId],responsibility:'image',materials:imageMaterials(s.core,s.projectId,t.objectId),actions:['readContext','candidateResult','submitCandidate','execute'],maxIterations:1})),restoredFrom:null});
  return targets.map((t,i)=>{const executor=imageExecutor(fakeImageConfig),grant=control('authorizeProduction',{text:'组内准确单次',scope:{branchId:s.branch,documentIds:[t.objectId],responsibility:'image'},materials:imageMaterials(s.core,s.projectId,t.objectId),controlHashes:[{documentId:t.objectId,controlHash:s.query('effectiveControl',{branchId:s.branch,documentId:t.objectId,responsibility:'image'}).controlHash}],executor,expiresAt:null,limits:childPayload(scopes[i]).limits,derivation:'none',media:{schema:'media-authorization/v1',requestId:t.work.requestId}}),policy={authorizationId:grant.id,responsibility:'image',executor},run=prepareImageRun({core:s.core,projectId:s.projectId,objectId:t.objectId,authorizationId:grant.id});return {...t,policy,run};});
 }
 return {...s,session,edit,groupId,request,children,groupPayload,recordGroup,recordChild,childPayload,prepare};
}

test('typed groups reject generic writes, altered child caps/configuration and post-stop preparation',t=>{
 const s=fixture(t);assert.throws(()=>s.edit('recordCreationRequest',{branchId:s.branch,intent:canonical({schema:'media-operation-group/v1',...s.groupPayload})}),/RESERVED_CREATION_REQUEST_SCHEMA/);
 s.recordGroup();assert.throws(()=>s.edit('recordMediaGroup',s.groupPayload),/MEDIA_INPUT_RELATION_MISMATCH/);const child=s.childPayload(s.request.scopes[0]);assert.throws(()=>s.edit('recordMediaRequest',{...child,limits:{...child.limits,maxCalls:2}},s.children[0].requestId),/MEDIA_INPUT_RELATION_MISMATCH/);
 assert.throws(()=>s.edit('recordMediaRequest',{...child,config:{...fakeImageConfig,parameters:{...fakeImageConfig.parameters,seed:77}}},s.children[0].requestId),/MEDIA_INPUT_RELATION_MISMATCH/);
 s.recordChild(0);const stop=s.edit('recordMediaGroupStop',{branchId:s.branch,requestId:s.groupId,objectIds:null,mode:'stop',reason:'全部停止'});assert.equal(s.query('mediaGroup',{requestId:s.groupId}).stops[0].requestId,stop.requestId);assert.throws(()=>s.recordChild(1),/MEDIA_REQUEST_STOPPED/);
 const out=join(s.root,'partial-group-backup');createBackup({root:s.root,projectId:s.projectId,destination:out});restoreBackup({backup:out,destination:join(s.root,'partial-restore')});
});

test('original reservation enforces group concurrency across separate child authorizations; scoped stop leaves the other target usable',t=>{
 const s=fixture(t),[a,b]=s.prepare(),host=x=>s.core.controlledExecutionHost(x.policy),claim=x=>host(x).execute(s.command('claimExecutionWork',{workId:x.run.workId,workerId:'group-test',leaseMs:180000}));
 const one=claim(a);assert.throws(()=>claim(b),/CONCURRENCY_CAP_EXHAUSTED/);
 host(a).execute(s.command('recordControlledOutcome',{attemptId:one.attemptId,workerId:'group-test',status:'failed',diagnostic:'SYNTHETIC_NO_SUBMISSION',usage:null}),one.leaseKey);
 s.edit('recordMediaGroupStop',{branchId:s.branch,requestId:s.groupId,objectIds:[a.objectId],mode:'takeover',reason:'只接手第一个'});
 const two=claim(b);assert.ok(two.attemptId);assert.equal(s.query('executionRun',{runId:a.run.runId}).workItems[0].attempts.length,1);
 const directory=join(s.root,s.projectId),rows=facts(directory),blobs=contentBytes(directory),bytes=h=>Buffer.from(blobs[h],'base64');validateMediaInputFacts(rows,s.projectId,bytes);
 const damaged=structuredClone(rows),group=damaged.creation_requests.find(r=>r.id===s.groupId),g=JSON.parse(group.intent);g.children[1].requestId=newId();group.intent=canonical(g);assert.throws(()=>validateMediaInputFacts(damaged,s.projectId,bytes),/MEDIA_INPUT_RELATION_MISMATCH/);
 const out=join(s.root,'group-reserved-backup');createBackup({root:s.root,projectId:s.projectId,destination:out});restoreBackup({backup:out,destination:join(s.root,'group-reserved-restore')});
});

test('two independent processes reserve different group children atomically under the shared concurrency cap',async t=>{
 const s=fixture(t),targets=s.prepare(),worker=target=>new Promise((resolve,reject)=>{const child=spawn(process.execPath,[new URL('./media-input-worker.mjs',import.meta.url).pathname],{env:{PATH:process.env.PATH}});let out='';child.stdout.on('data',b=>out+=b);child.stderr.resume();child.on('error',reject);child.on('close',status=>resolve({status,...JSON.parse(out)}));child.stdin.end(JSON.stringify({root:s.root,projectId:s.projectId,workId:target.run.workId,policy:target.policy}));});
 const results=await Promise.all(targets.map(worker));assert.deepEqual(results.map(r=>r.status).sort(),[0,1]);assert.equal(results.find(r=>r.status===1).error,'CONCURRENCY_CAP_EXHAUSTED');assert.equal(targets.reduce((n,t)=>n+s.query('executionRun',{runId:t.run.runId}).workItems[0].attempts.length,0),1);
 createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'process-group-backup')});
});

test('independent historical group validator rejects coherent cap, child and allowance corruptions',t=>{
 const s=fixture(t),targets=s.prepare(),directory=join(s.root,s.projectId),original=facts(directory),blobs=contentBytes(directory),bytes=h=>Buffer.from(blobs[h],'base64');
 const rehash=(rows,id,type,payload)=>{const command={projectId:s.projectId,commandId:id,type,expectedVersion:null,payload},receipt=rows.receipts.find(r=>r.command_id===id);receipt.fingerprint=hash(canonical({fingerprint:hash(canonical(command)),actorId:s.members[0].actorId,mode:'human-edit'}));};
 const rewriteChild=(rows,index,change)=>{const row=rows.creation_requests.find(r=>r.id===s.children[index].requestId),intent=JSON.parse(row.intent);change(intent);row.intent=canonical(intent);const {schema,inputs,requirements,...payload}=intent;rehash(rows,row.id,'recordMediaRequest',payload);};
 for(const mutate of [
  rows=>{rewriteChild(rows,0,p=>{p.groupId=newId();const op=JSON.parse(p.intent);op.groupId=p.groupId;p.intent=canonical(op);});},
  rows=>{rewriteChild(rows,0,p=>{const op=JSON.parse(p.intent);op.request.maxConcurrent=2;p.intent=canonical(op);});},
  rows=>{const row=rows.production_authorizations.find(a=>a.id===targets[0].policy.authorizationId),p=JSON.parse(row.payload);p.limits.maxCalls++;row.payload=canonical(p);},
  rows=>{const row=rows.production_authorizations.find(a=>a.id===targets[0].policy.authorizationId),p=JSON.parse(row.payload);p.materials[0].revisionId=s.script.revisionId;row.payload=canonical(p);},
  rows=>{const row=rows.creation_requests.find(r=>r.id===s.groupId),p=JSON.parse(row.intent);p.request.scopes[0].contentHash='f'.repeat(64);p.children[0].scope=p.request.scopes[0];row.intent=canonical(p);const {schema,...payload}=p;rehash(rows,row.id,'recordMediaGroup',payload);}
 ]){const rows=structuredClone(original);mutate(rows);assert.throws(()=>validateMediaInputFacts(rows,s.projectId,bytes),/MEDIA_INPUT_RELATION_MISMATCH/);}
});
