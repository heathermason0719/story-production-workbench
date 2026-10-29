import test from 'node:test';
import {assert} from './support.mjs';
import {avFixture} from './av-fixture.mjs';
import {newId,Core} from '../src/core.mjs';
import {canonical,hash} from '../src/contracts.mjs';
import {fakeImageConfig,fakeImageProvider} from '../src/fake-image-provider.mjs';
import {imageMaterials,imageExecutor,prepareImageRun,runImageStep} from '../src/image-runner.mjs';
import {createBackup,restoreBackup} from '../src/backup.mjs';
import {join} from 'node:path';
import {createMaterialReader} from '../src/material-reader.mjs';
import {validateMediaInputFacts} from '../src/media-input.mjs';
import {facts,contentBytes} from './p0d-support.mjs';

const limits={maxCalls:3,maxConcurrent:1,maxInputBytes:2097152,maxOutputBytes:16384,maxAmount:null};
function fixture(t){
 const s=avFixture(t),plan=s.create(),body=s.proposal(),revision=s.save(plan.objectId,body),session=s.core.openReviewSession(s.projectId,s.members[0].actorId);
 const edit=(type,payload,commandId=newId())=>s.core.executeHumanRevision({...s.command(type,payload),commandId},session);
 const requestPayload={branchId:s.branch,planId:plan.objectId,planRevisionId:revision.revisionId,requirementIds:body.requirements.map(r=>r.requirementId),medium:'image',selectionMode:'automatic',reason:'本次按准确方案制作',intent:canonical({schema:'media-operation/v1'}),config:fakeImageConfig,limits,externalMaterialsAllowed:false};
 const record=()=>edit('recordMediaRequest',requestPayload);
 const batch=request=>edit('createImageBatch',{branchId:s.branch,planId:plan.objectId,revisionId:revision.revisionId,requirementIds:requestPayload.requirementIds,config:fakeImageConfig,inputMode:request.inputMode});
 const control=(type,payload)=>s.core.controlHost([{actorId:s.members[0].actorId,actions:['contract','override','authorize','revoke','permissions']}]).execute(s.command(type,payload,{expectedVersion:s.query('projectControl').version}),session);
 function authorize(request,b,expiresAt=null){const objectIds=b.targets.map(t=>t.objectId),materials=[...new Map(objectIds.flatMap(objectId=>imageMaterials(s.core,s.projectId,objectId)).map(m=>[m.documentId,m])).values()],scope={branchId:s.branch,documentIds:objectIds,responsibility:'image'};control('setCreationContract',{text:'合成本地图片',rules:[{...scope,materials,actions:['readContext','candidateResult','submitCandidate','execute'],maxIterations:1}],restoredFrom:null});const payload={text:'有界准确图片',scope,materials,controlHashes:objectIds.map(documentId=>({documentId,controlHash:s.query('effectiveControl',{branchId:s.branch,documentId,responsibility:'image'}).controlHash})),executor:imageExecutor(fakeImageConfig),expiresAt,limits,derivation:'none',media:{schema:'media-authorization/v1',requestId:request.requestId}},grant=control('authorizeProduction',payload);return {payload,policy:{authorizationId:grant.id,responsibility:'image',executor:payload.executor}};}
 return {...s,plan,body,planRevision:revision,session,edit,record,batch,authorize,control,requestPayload};
}

test('new media mode produces and selects a true PNG with no upstream human adoption; original mode still rejects',async t=>{
 const s=fixture(t);assert.throws(()=>s.core.execute(s.command('createImageBatch',{branchId:s.branch,planId:s.plan.objectId,revisionId:s.planRevision.revisionId,requirementIds:s.requestPayload.requirementIds,config:fakeImageConfig})),/MEDIA_ADOPTED_PLAN_REQUIRED/);
 const request=s.record(),b=s.batch(request),{policy}=s.authorize(request,b),objectId=b.targets[0].objectId;
 const run=prepareImageRun({core:s.core,projectId:s.projectId,objectId,authorizationId:policy.authorizationId}),adapter=fakeImageProvider(join(s.root,'media-input-ledger.sqlite'));
 const result=await runImageStep({core:s.core,projectId:s.projectId,workId:run.workId,policy,executor:adapter,workerId:'test'});assert.equal(result.received.status,'succeeded');
 const candidate=s.query('imageTarget',{objectId}).candidates[0],use=s.edit('recordMediaUse',{branchId:s.branch,requestId:request.requestId,objectId,revisionId:candidate.revisionId,expectedUseId:null,origin:'automatic',reason:'首个可读准确成果',candidateId:candidate.candidateId,authorizationId:policy.authorizationId});
 assert.ok(use.useId);assert.equal(s.query('branchObject',{branchId:s.branch,objectId}).selection,null);assert.equal(s.query('branchObject',{branchId:s.branch,objectId:s.plan.objectId}).selection,null);assert.equal(s.query('reviewHistory',{branchId:s.branch,objectId}).length,0);
 const catalog=createMaterialReader(s.core).requirement({projectId:s.projectId,branchId:s.branch},{planId:s.plan.objectId,planRevisionId:s.planRevision.revisionId,requirement:s.body.requirements[0]});assert.equal(catalog.candidates[0].taskSelection.uses[0].useId,use.useId);assert.equal(catalog.candidates[0].readable,true);
 createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'backup')});
});

async function produced(t,expiresAt=null){const s=fixture(t),request=s.record(),b=s.batch(request),authorization=s.authorize(request,b,expiresAt),objectId=b.targets[0].objectId,run=prepareImageRun({core:s.core,projectId:s.projectId,objectId,authorizationId:authorization.policy.authorizationId}),adapter=fakeImageProvider(join(s.root,'media-input-ledger.sqlite'));await runImageStep({core:s.core,projectId:s.projectId,workId:run.workId,policy:authorization.policy,executor:adapter,workerId:'test'});const candidate=s.query('imageTarget',{objectId}).candidates[0],usePayload={branchId:s.branch,requestId:request.requestId,objectId,revisionId:candidate.revisionId,expectedUseId:null,origin:'automatic',reason:'准确可读候选',candidateId:candidate.candidateId,authorizationId:authorization.policy.authorizationId};return {...s,request,b,...authorization,objectId,run,adapter,candidate,usePayload};}

test('typed requests reject generic forgery, wrong plan/config/scope and a second allowance that would reset the shared cap',t=>{
 const s=fixture(t),request=s.record(),b=s.batch(request),{payload}=s.authorize(request,b);
 assert.throws(()=>s.core.execute(s.command('recordMediaRequest',s.requestPayload)),/TRUSTED_HUMAN_EDIT_REQUIRED/);
 assert.throws(()=>s.edit('recordCreationRequest',{branchId:s.branch,intent:canonical({schema:'media-use/v1'})}),/RESERVED_CREATION_REQUEST_SCHEMA/);
 assert.throws(()=>s.edit('createImageBatch',{branchId:s.branch,planId:s.plan.objectId,revisionId:s.planRevision.revisionId,requirementIds:s.requestPayload.requirementIds,config:{...fakeImageConfig,parameters:{...fakeImageConfig.parameters,seed:9}},inputMode:request.inputMode}),/MEDIA_EXECUTOR_MISMATCH/);
 assert.throws(()=>s.edit('createImageBatch',{branchId:s.branch,planId:s.plan.objectId,revisionId:s.planRevision.revisionId,requirementIds:[newId()],config:fakeImageConfig,inputMode:request.inputMode}),/MEDIA_REQUIREMENT_SCOPE/);
 assert.throws(()=>s.control('authorizeProduction',payload),/MEDIA_AUTHORIZATION_EXISTS/);
 const other=s.record();assert.throws(()=>s.control('authorizeProduction',{...payload,media:{schema:'media-authorization/v1',requestId:other.requestId}}),/MEDIA_AUTHORIZATION_MISMATCH/);
});

test('manual and automatic use are separate from review and CAS preserves the prior use',async t=>{
 const s=await produced(t),command=s.command('recordMediaUse',s.usePayload),use=s.core.executeHumanRevision(command,s.session);assert.deepEqual(s.core.executeHumanRevision(command,s.session),use);
 assert.throws(()=>s.edit('recordMediaUse',s.usePayload),/MEDIA_USE_CONFLICT/);
 const manual=s.edit('recordMediaUse',{...s.usePayload,expectedUseId:use.useId,origin:'human',candidateId:null,authorizationId:null,reason:'本人选用准确素材'});
 assert.equal(s.query('mediaRequest',{requestId:s.request.requestId}).uses.length,2);assert.equal(s.query('reviewHistory',{branchId:s.branch,objectId:s.objectId}).length,0);
 await s.adopt(s.objectId,s.candidate.revisionId);assert.equal(s.query('branchObject',{branchId:s.branch,objectId:s.objectId}).selection,s.candidate.revisionId);assert.equal(s.query('branchObject',{branchId:s.branch,objectId:s.plan.objectId}).selection,null);
 const b=join(s.root,'history-backup');createBackup({root:s.root,projectId:s.projectId,destination:b});const out=restoreBackup({backup:b,destination:join(s.root,'restore')});const reopened=new Core(join(s.root,'restore'));assert.equal(reopened.query({projectId:s.projectId,type:'mediaRequest',requestId:s.request.requestId}).uses.at(-1).requestId,manual.useId);assert.ok(out.projectDirectory);
});

for(const change of ['revocation','permission','stop','reject','takeover'])test('automatic use cannot outlive '+change,async t=>{
 const s=await produced(t);
 if(change==='revocation')s.control('revokeProductionAuthorization',{text:'撤销本次',authorizationId:s.policy.authorizationId});
 if(change==='permission')s.control('setMemberPermissions',{actorId:s.members[0].actorId,actions:['edit','approveRevision','adoptRevision','controlAgent']});
 if(change==='stop')s.edit('recordMediaStop',{branchId:s.branch,requestId:s.request.requestId,objectIds:[s.objectId],reason:'停止此目标'});
 if(change==='reject')await s.human('rejectRevision',{branchId:s.branch,objectId:s.objectId,revisionId:s.candidate.revisionId,expectedSelection:0,baseline:'current',reason:'此候选不合适'});
 if(change==='takeover')s.control('setUserOverride',{text:'本人接手',scope:{branchId:s.branch,documentIds:[s.objectId],responsibility:'image'},mode:'takeover',rule:null,expiresAt:null,supersedes:[],startRevisionId:null});
 assert.throws(()=>s.edit('recordMediaUse',s.usePayload),/AUTHORIZATION_REVOKED|MEDIA_REQUEST_STOPPED|MEDIA_INPUT_REJECTED|CONTROL_NOT_CURRENT/);assert.equal(s.query('mediaUses',{branchId:s.branch}).length,0);
});

test('later source heads and adopted versions do not retarget the frozen media request or corrupt its historical backup',async t=>{
 const s=await produced(t),use=s.edit('recordMediaUse',s.usePayload),oldText=s.query('revision',{revisionId:s.script.revisionId}).content.text;
 const next=s.revision(s.script.objectId,'此后的人工作品',[s.script.revisionId]);await s.adopt(s.script.objectId,next.revisionId);
 const view=s.query('mediaRequest',{requestId:s.request.requestId});assert.ok(view.intent.inputs.some(i=>i.revisionId===s.script.revisionId));assert.equal(s.query('revision',{revisionId:s.script.revisionId}).content.text,oldText);
 s.edit('recordMediaUse',{...s.usePayload,expectedUseId:use.useId,origin:'human',candidateId:null,authorizationId:null});
 const b=join(s.root,'later-backup');createBackup({root:s.root,projectId:s.projectId,destination:b});restoreBackup({backup:b,destination:join(s.root,'later-restore')});
});

test('manual use can choose an exact historical candidate for a later request while automatic use cannot borrow its authority',async t=>{
 const s=await produced(t),next=s.record();
 assert.throws(()=>s.edit('recordMediaUse',{...s.usePayload,requestId:next.requestId}),/MEDIA_CANDIDATE_MISMATCH|MEDIA_REQUIREMENT_SCOPE/);
 const chosen=s.edit('recordMediaUse',{...s.usePayload,requestId:next.requestId,origin:'human',candidateId:null,authorizationId:null});
 assert.equal(s.query('mediaRequest',{requestId:next.requestId}).uses[0].intent.source.requestId,s.request.requestId);
 assert.equal(s.query('branchObject',{branchId:s.branch,objectId:s.objectId}).selection,null);assert.ok(chosen.useId);
 createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'historical-choice')});
});

test('new-mode human review reports explicitly rejected frozen sources and requires retain instead of hiding the rejection',async t=>{
 const s=await produced(t);
 await s.human('rejectRevision',{branchId:s.branch,objectId:s.script.objectId,revisionId:s.script.revisionId,expectedSelection:0,baseline:'current',reason:'后来明确拒用原剧本'});
 await assert.rejects(()=>s.adopt(s.objectId,s.candidate.revisionId),/STALE_INPUTS/);
 await s.adopt(s.objectId,s.candidate.revisionId,s.branch,0,'retain');
 assert.equal(s.query('branchObject',{branchId:s.branch,objectId:s.objectId}).selection,s.candidate.revisionId);
 createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'retained-review')});
});

test('a later lock fences new use and current review, while accurate old use remains independently restorable',async t=>{
 const s=await produced(t);s.edit('recordMediaUse',s.usePayload);const next=s.revision(s.script.objectId,'后来的明确人工作品',[s.script.revisionId]);await s.adopt(s.script.objectId,next.revisionId);
 await s.human('setLock',{branchId:s.branch,objectId:s.script.objectId,revisionId:next.revisionId,expectedSelection:1,locked:true,reason:'锁定新的明确范围'});
 const use=s.query('mediaRequest',{requestId:s.request.requestId}).uses[0];assert.throws(()=>s.edit('recordMediaUse',{...s.usePayload,expectedUseId:use.requestId}),/SELECTION_LOCKED/);await assert.rejects(()=>s.adopt(s.objectId,s.candidate.revisionId),/STALE_INPUTS/);await s.adopt(s.objectId,s.candidate.revisionId,s.branch,0,'retain');
 const backup=join(s.root,'later-lock-backup');createBackup({root:s.root,projectId:s.projectId,destination:backup});restoreBackup({backup,destination:join(s.root,'later-lock-restore')});
});

test('historical use rejects forged origin, predecessor, input closure and post-revocation automatic use without consulting current state',async t=>{
 const s=await produced(t);const use=s.edit('recordMediaUse',s.usePayload);s.control('revokeProductionAuthorization',{text:'选用之后撤销',authorizationId:s.policy.authorizationId});
 const directory=join(s.root,s.projectId),original=facts(directory),blobs=contentBytes(directory),bytes=h=>Buffer.from(blobs[h],'base64');validateMediaInputFacts(original,s.projectId,bytes);
 for(const mutate of [
  rows=>{const row=rows.creation_requests.find(r=>r.id===use.requestId),p=JSON.parse(row.intent);p.source.requestId=newId();row.intent=canonical(p);},
  rows=>{const row=rows.creation_requests.find(r=>r.id===use.requestId),p=JSON.parse(row.intent);p.expectedUseId=newId();row.intent=canonical(p);const {schema,usedAt,source,requirementId,medium,contentHash,...payload}=p;rows.receipts.find(r=>r.command_id===row.id).fingerprint=hash(canonical({fingerprint:hash(canonical({...s.command('recordMediaUse',payload),commandId:row.id})),actorId:s.members[0].actorId,mode:'human-edit'}));},
  rows=>{const row=rows.creation_requests.find(r=>r.id===s.request.requestId),p=JSON.parse(row.intent);p.inputs=p.inputs.slice(1);row.intent=canonical(p);},
  rows=>{const revoke=rows.control_records.find(r=>r.kind==='revokeProductionAuthorization'),event=rows.events.find(e=>e.command_id===revoke.id),useEvent=rows.events.find(e=>e.command_id===use.requestId);[event.sequence,useEvent.sequence]=[useEvent.sequence,event.sequence];}
 ]){const rows=structuredClone(original);mutate(rows);assert.throws(()=>validateMediaInputFacts(rows,s.projectId,bytes),/MEDIA_INPUT_RELATION_MISMATCH/);}
 createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'later-revocation-backup')});
});

test('a later expired authorization preserves accepted use history and restoration grants no renewed automatic use',async t=>{
 const expiresAt=Date.now()+60000,s=await produced(t,expiresAt),use=s.edit('recordMediaUse',s.usePayload),clock=Date.now;
 try{Date.now=()=>expiresAt+1;assert.throws(()=>s.edit('recordMediaUse',{...s.usePayload,expectedUseId:use.useId}),/AUTHORIZATION_EXPIRED/);
  const backup=join(s.root,'expired-backup');createBackup({root:s.root,projectId:s.projectId,destination:backup});const restored=join(s.root,'expired-restore');restoreBackup({backup,destination:restored});const core=new Core(restored,{members:s.members,confirm:async(_view,challenge)=>challenge}),session=core.openReviewSession(s.projectId,s.members[0].actorId);
  assert.equal(core.query({projectId:s.projectId,type:'mediaRequest',requestId:s.request.requestId}).uses[0].requestId,use.useId);
  assert.throws(()=>core.executeHumanRevision(s.command('recordMediaUse',{...s.usePayload,expectedUseId:use.useId}),session),/AUTHORIZATION_EXPIRED/);
 }finally{Date.now=clock;}
});
