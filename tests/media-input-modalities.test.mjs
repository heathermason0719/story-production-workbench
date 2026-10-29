import test from 'node:test';
import {assert} from './support.mjs';
import {avFixture} from './av-fixture.mjs';
import {newId} from '../src/core.mjs';
import {canonical,hash} from '../src/contracts.mjs';
import {fakeVideoConfig,fakeVideoProvider} from '../src/fake-video-provider.mjs';
import {fakeAudioConfig,fakeAudioProvider} from '../src/fake-audio-provider.mjs';
import * as video from '../src/video-runner.mjs';
import * as audio from '../src/audio-runner.mjs';
import {syntheticPNG} from '../src/image-codec.mjs';
import {syntheticNonvoice} from './audio-legacy-fixture.mjs';
import {qwenSpeechConfig} from '../src/qwen-speech-contract.mjs';
import {createBackup,restoreBackup} from '../src/backup.mjs';
import {loadReuseSource} from '../src/media-reuse-source.mjs';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';

const limits={maxCalls:2,maxConcurrent:1,maxInputBytes:2097152,maxOutputBytes:16384,maxAmount:null};
function setup(t,medium,{config=medium==='video'?fakeVideoConfig:medium==='audio'?fakeAudioConfig:null,nonvoice=false,voiceAssignments=false}={}){
 const s=avFixture(t),plan=s.create(),body=s.proposal();
 if(nonvoice)body.cues=[{cueId:newId(),kind:'ambience',shotIds:[s.shots[0].objectId],source:null,voice:null,instruction:'海风'}];
 body.requirements=[{requirementId:newId(),targetType:medium==='audio'?'cue':'shot',targetId:medium==='audio'?body.cues[0].cueId:s.shots[0].objectId,medium,description:'合成媒体目标',references:[]}];
 const revision=s.save(plan.objectId,body),session=s.core.openReviewSession(s.projectId,s.members[0].actorId),edit=(type,payload)=>s.core.executeHumanRevision(s.command(type,payload),session);
 const payload={branchId:s.branch,planId:plan.objectId,planRevisionId:revision.revisionId,requirementIds:body.requirements.map(r=>r.requirementId),medium,selectionMode:'automatic',reason:'准确媒体用途',intent:canonical({schema:'media-operation/v1'}),config,limits:config?limits:null,externalMaterialsAllowed:!!(config&&!config.provider.startsWith('fake-')),...(voiceAssignments?{voiceAssignments:[{requirementId:body.requirements[0].requirementId,provider:config.provider,model:config.model,voice:config.parameters.voice}]}:{})};
 const request=edit('recordMediaRequest',payload),timing={anchorShotId:s.shots[0].objectId,startMs:0,intendedDurationMs:1000};
 const control=(type,payload)=>s.core.controlHost([{actorId:s.members[0].actorId,actions:['contract','override','authorize','revoke']}]).execute(s.command(type,payload,{expectedVersion:s.query('projectControl').version}),session);
 return {...s,medium,config,plan,body,planRevision:revision,session,edit,request,payload,timing,control};
}
async function generated(s){
 const isVideo=s.medium==='video',executor=(isVideo?video.videoExecutor:audio.audioExecutor)(s.config),getMaterials=isVideo?video.videoMaterials:audio.audioMaterials,prepare=isVideo?video.prepareVideoRun:audio.prepareAudioRun,step=isVideo?video.runVideoStep:audio.runAudioStep;
 const b=s.edit(isVideo?'createVideoBatch':'createAudioBatch',{branchId:s.branch,planId:s.plan.objectId,revisionId:s.planRevision.revisionId,...(isVideo?{requirementIds:s.payload.requirementIds}:{targets:[{requirementId:s.payload.requirementIds[0],timing:s.timing}]}),config:s.config,inputMode:s.request.inputMode});
 const objectId=b.targets[0].objectId,scope={branchId:s.branch,documentIds:[objectId],responsibility:s.medium},materials=getMaterials(s.core,s.projectId,objectId);
 s.control('setCreationContract',{text:'合成原执行链',rules:[{...scope,materials,actions:['readContext','candidateResult','submitCandidate','execute'],maxIterations:1}],restoredFrom:null});
 const allowance=s.control('authorizeProduction',{text:'原共享额度',scope,materials,controlHashes:[{documentId:objectId,controlHash:s.query('effectiveControl',{branchId:s.branch,documentId:objectId,responsibility:s.medium}).controlHash}],executor,limits,expiresAt:null,derivation:'none',media:{schema:'media-authorization/v1',requestId:s.request.requestId}});
 const policy={authorizationId:allowance.id,responsibility:s.medium,executor},run=prepare({core:s.core,projectId:s.projectId,objectId,authorizationId:allowance.id}),adapter=(isVideo?fakeVideoProvider:fakeAudioProvider)(join(s.root,'modality-ledger.sqlite'));
 const done=await step({core:s.core,projectId:s.projectId,workId:run.workId,policy,executor:adapter,workerId:'media-test'});assert.equal(done.received.status,'succeeded');
 const target=s.query(isVideo?'videoTarget':'audioTarget',{objectId}),candidate=target.candidates[0];
 s.edit('recordMediaUse',{branchId:s.branch,requestId:s.request.requestId,objectId,revisionId:candidate.revisionId,expectedUseId:null,origin:'automatic',reason:'准确字节已接收',candidateId:candidate.candidateId,authorizationId:policy.authorizationId});
 return {...s,objectId,candidate,target,done};
}

for(const medium of ['video','audio'])test('unadopted '+medium+' produces exact bytes, independent review and archived reuse into another unadopted plan',async t=>{
 const origin=await generated(setup(t,medium)),m=origin.target.receipts[0],bytes=Buffer.from(origin.query(medium==='video'?'videoBytes':'audioBytes',{attemptId:m.requestId}).base64,'base64');
 assert.equal(hash(bytes),m.contentHash);assert.equal(origin.query('reviewHistory',{branchId:origin.branch,objectId:origin.objectId}).length,0);assert.equal(origin.query('branchObject',{branchId:origin.branch,objectId:origin.plan.objectId}).selection,null);
 if(medium==='audio'){assert.equal(m.voice.revisionId,origin.voice.revisionId);assert.equal(m.spokenTextHash,hash('你好。'));}
 await origin.adopt(origin.objectId,origin.candidate.revisionId);
 const backup=join(origin.root,'origin-backup');createBackup({root:origin.root,projectId:origin.projectId,destination:backup});restoreBackup({backup,destination:join(origin.root,'origin-restore')});
 const qualification=join(origin.root,'synthetic.json');writeFileSync(qualification,JSON.stringify({synthetic:true,noRealSupplierCall:true}));
 const source=loadReuseSource({backup,backupManifestHash:hash(readFileSync(join(backup,'manifest.json'))),qualification,qualificationHash:hash(readFileSync(qualification)),permission:'合成准确归档复用',kind:medium,revisionId:origin.candidate.revisionId});
 const s=setup(t,medium,{config:null}),r=s.core.receiveReusedMedia(s.command('receiveReusedMedia',{branchId:s.branch,planId:s.plan.objectId,planRevisionId:s.planRevision.revisionId,requirementId:s.payload.requirementIds[0],objectId:null,expectedHead:null,originHash:source.originHash,usage:'本次准确复用',timing:medium==='audio'?s.timing:null,inputMode:s.request.inputMode}),s.session,source);
 assert.equal(r.manifest.contentHash,source.contentHash);assert.equal(r.manifest.externalCallMade,false);assert.equal(s.query('projectControl').authorizations.length,0);
 s.edit('recordMediaUse',{branchId:s.branch,requestId:s.request.requestId,objectId:r.objectId,revisionId:r.revisionId,expectedUseId:null,origin:'human',reason:'明确选用源字节',candidateId:null,authorizationId:null});
 const b=join(s.root,'reuse-backup');createBackup({root:s.root,projectId:s.projectId,destination:b});restoreBackup({backup:b,destination:join(s.root,'reuse-restore')});
});

test('explicit Qwen mapping preserves ordinary P3c VoiceProfile and missing/guessed mappings are rejected',t=>{
 const config=qwenSpeechConfig('synthetic-p4-workspace'),s=setup(t,'audio',{config,voiceAssignments:true}),original=s.query('revision',{revisionId:s.voice.revisionId}).content.text;
 const payload={branchId:s.branch,planId:s.plan.objectId,revisionId:s.planRevision.revisionId,targets:[{requirementId:s.payload.requirementIds[0],timing:s.timing}],config,inputMode:s.request.inputMode};
 const batch=s.edit('createAudioBatch',payload),r=s.query('audioTarget',{objectId:batch.targets[0].objectId}).request;
 assert.equal(r.voiceAssignment.voice,'xieshurou_v3.1');assert.equal(r.cue.voice.revisionId,s.voice.revisionId);assert.equal(s.query('revision',{revisionId:s.voice.revisionId}).content.text,original);
 const noMapping=s.edit('recordMediaRequest',{...s.payload,voiceAssignments:[]});assert.throws(()=>s.edit('createAudioBatch',{...payload,inputMode:noMapping.inputMode}),/VOICE_PROFILE_SYSTEM_MISMATCH/);
 assert.throws(()=>s.edit('recordMediaRequest',{...s.payload,voiceAssignments:[{...s.payload.voiceAssignments[0],voice:'guessed-voice'}]}),/MEDIA_INPUT_RELATION_MISMATCH/);
 createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'mapping-backup')});
});

test('an explicit provider voice mapping does not grant permission to send frozen materials externally',t=>{
 const s=setup(t,'audio',{config:qwenSpeechConfig('synthetic-p4-workspace'),voiceAssignments:true}),request=s.edit('recordMediaRequest',{...s.payload,externalMaterialsAllowed:false}),batch=s.edit('createAudioBatch',{branchId:s.branch,planId:s.plan.objectId,revisionId:s.planRevision.revisionId,targets:[{requirementId:s.payload.requirementIds[0],timing:s.timing}],config:s.config,inputMode:request.inputMode}),objectId=batch.targets[0].objectId,materials=audio.audioMaterials(s.core,s.projectId,objectId),scope={branchId:s.branch,documentIds:[objectId],responsibility:'audio'};
 s.control('setCreationContract',{text:'只准备准确范围；尚未允许外发',rules:[{...scope,materials,actions:['readContext','candidateResult','submitCandidate','execute'],maxIterations:1}],restoredFrom:null});
 assert.throws(()=>s.control('authorizeProduction',{text:'不得绕过冻结外发选择',scope,materials,controlHashes:[{documentId:objectId,controlHash:s.query('effectiveControl',{branchId:s.branch,documentId:objectId,responsibility:'audio'}).controlHash}],executor:audio.audioExecutor(s.config),limits,expiresAt:null,derivation:'none',media:{schema:'media-authorization/v1',requestId:request.requestId}}),/MEDIA_EXTERNAL_MATERIALS_NOT_ALLOWED/);
 assert.equal(s.query('projectControl').authorizations.length,0);assert.equal(s.query('executionRuns').length,0);
});

for(const medium of ['image','audio'])test('local '+medium+' receives exact bytes without adopted inputs and retains receipt CAS',async t=>{
 const s=setup(t,medium,{config:null,nonvoice:medium==='audio'}),bytes=medium==='image'?syntheticPNG():syntheticNonvoice(),type=medium==='image'?'receiveLocalImage':'receiveLocalAudio',receive=medium==='image'?s.core.receiveLocalImage.bind(s.core):s.core.receiveLocalAudio.bind(s.core);
 const payload={branchId:s.branch,planId:s.plan.objectId,planRevisionId:s.planRevision.revisionId,requirementId:s.payload.requirementIds[0],objectId:null,expectedHead:null,contentHash:hash(bytes),source:{description:'独立合成文件',creator:null,origin:null,permission:'本地合成验证'},inputMode:s.request.inputMode,...(medium==='audio'?{timing:s.timing}:{})},command=s.command(type,payload),r=receive(command,s.session,bytes);
 assert.deepEqual(receive(command,s.session,bytes),r);assert.throws(()=>receive(s.command(type,{...payload,objectId:r.objectId,expectedHead:null}),s.session,bytes),/HEAD_CONFLICT/);assert.throws(()=>receive(s.command(type,{...payload,contentHash:'a'.repeat(64)}),s.session,bytes),/MEDIA_CONTENT_MISMATCH/);
 const use=s.edit('recordMediaUse',{branchId:s.branch,requestId:s.request.requestId,objectId:r.objectId,revisionId:r.revisionId,expectedUseId:null,origin:'human',reason:'本人按原文件选用',candidateId:null,authorizationId:null});assert.ok(use.useId);
 await s.adopt(r.objectId,r.revisionId);assert.equal(s.query('branchObject',{branchId:s.branch,objectId:s.plan.objectId}).selection,null);
 const secondRequest=s.edit('recordMediaRequest',s.payload),next=receive(s.command(type,{...payload,inputMode:secondRequest.inputMode,objectId:r.objectId,expectedHead:r.revisionId}),s.session,bytes);
 assert.equal(next.objectId,r.objectId);assert.notEqual(next.revisionId,r.revisionId);assert.equal(next.manifest.inputMode.requestId,secondRequest.requestId);
 assert.throws(()=>receive(s.command(type,{...payload,inputMode:secondRequest.inputMode,objectId:r.objectId,expectedHead:r.revisionId}),s.session,bytes),/HEAD_CONFLICT/);
 assert.equal(s.query('branchObject',{branchId:s.branch,objectId:r.objectId}).selection,r.revisionId);
 const b=join(s.root,'local-backup');createBackup({root:s.root,projectId:s.projectId,destination:b});restoreBackup({backup:b,destination:join(s.root,'local-restore')});
});
