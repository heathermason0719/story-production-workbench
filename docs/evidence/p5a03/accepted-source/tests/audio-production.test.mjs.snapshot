import test from 'node:test';
import { assert } from './support.mjs';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { readFileSync,writeFileSync,unlinkSync } from 'node:fs';
import { Core,newId } from '../src/core.mjs';
import { canonical,hash } from '../src/contracts.mjs';
import { audioFixture } from './audio-fixture.mjs';
import { fakeAudioProvider } from '../src/fake-audio-provider.mjs';
import { reconcileAudio } from '../src/audio-runner.mjs';
import { inspectAudio } from '../src/audio-codec.mjs';
import { createBackup } from '../src/backup.mjs';
test('audio batch pins adopted requirements; decoded WAV candidates, preview, approval, adoption and local redo stay independent',async t=>{
 const s=await audioFixture(t),id=s.batch.targets[0].objectId;
 assert.deepEqual(s.core.execute(s.batchCommand),s.batch);
 assert.equal(s.query('audioTarget',{objectId:id}).state.selection,null);
 const one=s.prepare(),a=await s.run(one.workId);assert.equal(a.received.status,'succeeded');
 const first=s.query('audioTarget',{objectId:id}).candidates[0];assert.equal(first.revisionId,a.received.revisionId);
 const m=JSON.parse(first.output.text),bytes=Buffer.from(s.query('audioBytes',{attemptId:m.requestId}).base64,'base64');assert.equal(hash(bytes),m.contentHash);assert.equal(inspectAudio(bytes).channels,1);assert.equal(inspectAudio(bytes).sampleRate,22050);assert.equal(inspectAudio(bytes).codec,'pcm_s16le');
 assert.equal(s.query('audioTarget',{objectId:id}).state.selection,null);
 s.core.execute(s.command('previewRevision',{branchId:s.branch,objectId:id,revisionId:first.revisionId}));assert.equal(s.query('audioTarget',{objectId:id}).state.selection,null);
 await s.adopt(id,first.revisionId);
 const p=await s.authorize([id]),redo=s.prepare(id,p),b=await s.run(redo.workId,p);assert.equal(b.received.status,'succeeded');
 const view=s.query('audioTarget',{objectId:id});assert.equal(view.candidates.length,2);assert.equal(view.state.selection,first.revisionId);assert.notEqual(view.receipts[0].contentHash,view.receipts[1].contentHash);
 const review={branchId:s.branch,objectId:id,revisionId:b.received.revisionId,expectedSelection:view.state.selectionVersion,baseline:'current',reason:'只拒用第二候选'};
 await s.human('rejectRevision',review);await assert.rejects(s.human('adoptRevision',review),/REVISION_NOT_APPROVED/);
 assert.equal(s.query('audioTarget',{objectId:id}).state.selection,first.revisionId);
 await s.human('approveRevision',review);assert.equal(s.query('audioTarget',{objectId:id}).state.selection,first.revisionId);
 await s.human('adoptRevision',review);assert.equal(s.query('audioTarget',{objectId:id}).state.selection,b.received.revisionId);
 assert.equal(s.query('selectionHistory',{objectId:id,branchId:s.branch})[0].revisionId,first.revisionId);
 assert.equal(s.query('audioTarget',{objectId:s.batch.targets[1].objectId}).candidates.length,0);
 assert.equal(s.adapter.ledger().length,2);assert.ok(s.adapter.ledger().every(x=>x.submissions===1));
 const reopened=new Core(s.root);assert.deepEqual(reopened.query({projectId:s.projectId,type:'audioTarget',objectId:id}),s.query('audioTarget',{objectId:id}));
 const backup=createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'backup')});assert.ok(backup);
});

test('audio production rejects stale adopted inputs, out of scope references and changed configuration',async t=>{
 const s=await audioFixture(t),id=s.batch.targets[0].objectId;
 for(const change of [p=>p.targets[0].requirementId=newId(),p=>p.revisionId=s.script.revisionId,p=>p.config.parameters.extra='credential']){const c=structuredClone(s.batchCommand);c.commandId=newId();change(c.payload);assert.throws(()=>s.core.execute(c));}
 const r=s.prepare(),host=s.core.controlledExecutionHost({...s.policy,executor:{...s.policy.executor,model:'changed'}});assert.throws(()=>host.execute(s.command('claimExecutionWork',{workId:r.workId,workerId:'x',leaseMs:1000})),/MEDIA_EXECUTOR_MISMATCH|AUTHORIZATION_EXECUTOR_MISMATCH/);
 const run=s.query('executionRun',{runId:r.runId}),request=structuredClone(s.query('contextSnapshot',{snapshotId:run.spec.binding.snapshotId}).request);request.tools.text=canonical({...JSON.parse(request.tools.text),config:{...s.batchCommand.payload.config,parameters:{...s.batchCommand.payload.config.parameters,rate:200}}});
 const changed=s.core.execute(s.command('createContextSnapshot',request));assert.throws(()=>s.core.controlledExecutionHost(s.policy).execute(s.command('createExecutionRun',{...run.spec,binding:{...run.spec.binding,snapshotId:changed.snapshotId,inputHash:changed.inputHash}})),/MEDIA_INPUT_MISMATCH/);
 const next=s.revision(s.script.objectId,'新的已采用剧本',[s.script.revisionId]);await s.adopt(s.script.objectId,next.revisionId);
 assert.throws(()=>s.core.execute({...s.batchCommand,commandId:newId()}),/STALE_EXECUTION_INPUT/);
 assert.throws(()=>s.core.controlledExecutionHost(s.policy).execute(s.command('claimExecutionWork',{workId:r.workId,workerId:'x',leaseMs:1000})),/STALE_EXECUTION_INPUT/);
 assert.equal(s.adapter.ledger().length,0);
 assert.throws(()=>s.revision(id,'伪造图片清单'),/INVALID_MEDIA|MEDIA_RECEIPT/);
});

for(const fault of ['bytes','hash','sampleRate','duration','voice','cue','text','placement','provenance','config'])test('media observation rejects '+fault+' before any usable receipt or candidate',async t=>{
 const s=await audioFixture(t),one=s.prepare(),base=s.adapter;
 const adapter={prepare:base.prepare,launch:(input,options)=>{const h=base.launch(input,options);return {...h,completion:h.completion.then(r=>{const m=JSON.parse(r.output.text);if(fault==='bytes')r.bytes=Buffer.from('fake PNG');if(fault==='duration')m.durationMs=1000;if(fault==='voice')m.voice.revisionId=newId();if(fault==='cue')m.cueIdentity.cueId=newId();if(fault==='text')m.spokenTextHash='f'.repeat(64);if(fault==='placement')m.placement.startMs+=1;if(fault==='hash')m.contentHash='0'.repeat(64);if(fault==='config')m.model='wrong-model';if(fault==='sampleRate')m.sampleRate=48000;if(fault==='provenance')m.remoteId='wrong_remote';r.output.text=canonical(m);return r;})};}};
 const r=await s.run(one.workId,s.policy,adapter);assert.equal(r.received.status,'failed');const target=s.query('audioTarget',{objectId:s.batch.targets[0].objectId});assert.equal(target.receipts.length,0);assert.equal(target.candidates.length,0);assert.equal(target.state.selection,null);assert.equal(s.adapter.ledger()[0].submissions,1);
});

test('media receipt history is immutable and generic revision writes cannot mint media candidates',async t=>{
 const s=await audioFixture(t),one=s.prepare(),r=await s.run(one.workId),target=s.query('audioTarget',{objectId:s.batch.targets[0].objectId}),candidate=target.candidates[0];
 assert.throws(()=>s.revision(target.objectId,candidate.output.text,[candidate.revisionId],target.request.inputs),/MEDIA_RECEIPT_REQUIRED/);
 const db=new DatabaseSync(join(s.root,s.projectId,'metadata.sqlite'));
 try{for(const table of ['audio_receipts','audio_targets','audio_batches']){assert.throws(()=>db.exec(`DELETE FROM ${table}`),/immutable/);const col={audio_receipts:'content_hash',audio_targets:'request_hash',audio_batches:'payload'}[table];assert.throws(()=>db.exec(`UPDATE ${table} SET ${col}=${col}`),/immutable/);}}finally{db.close();}
 assert.equal(r.received.status,'succeeded');
});

test('accepted response loss keeps unknown and shared cap=1 occupied; reconciliation never resubmits',async t=>{
 const s=await audioFixture(t),lost=fakeAudioProvider(join(s.root,'fake-ledger.sqlite'),{mode:'lost-response'}),one=s.prepare(),two=s.prepare(s.batch.targets[1].objectId);let claim;
 const r=await s.run(one.workId,s.policy,lost,{onClaim:a=>claim=a});assert.equal(r.received.status,'unknown');
 await assert.rejects(s.run(two.workId),/CONCURRENCY_CAP_EXHAUSTED/);
 await assert.rejects(s.run(one.workId),/EXECUTION_RECONCILIATION_REQUIRED/);
 const unknown=fakeAudioProvider(join(s.root,'fake-ledger.sqlite'),{mode:'unknown'});await reconcileAudio({core:s.core,projectId:s.projectId,runId:one.runId,attemptId:claim.attemptId,adapter:unknown});assert.equal(lost.ledger()[0].submissions,1);
 const recovered=await reconcileAudio({core:s.core,projectId:s.projectId,runId:one.runId,attemptId:claim.attemptId,adapter:s.adapter,leaseKey:claim.leaseKey});assert.equal(recovered.status,'succeeded');
 await reconcileAudio({core:s.core,projectId:s.projectId,runId:one.runId,attemptId:claim.attemptId,adapter:s.adapter});assert.equal(lost.ledger()[0].submissions,1);
 assert.equal((await s.run(two.workId)).received.status,'succeeded');assert.ok(lost.ledger().every(r=>r.submissions===1));
});

test('takeover fences unsubmitted work and late audio stays durable without a candidate or adoption',async t=>{
 const s=await audioFixture(t),id=s.batch.targets[0].objectId,one=s.prepare(),two=s.prepare(s.batch.targets[1].objectId);
 const late=fakeAudioProvider(join(s.root,'fake-ledger.sqlite'),{mode:'late',delayMs:60,onSubmit:()=>{}});
 const job=s.run(one.workId,s.policy,late,{pollMs:10});
 s.control('setUserOverride',{text:'接管整批',scope:{branchId:s.branch,documentIds:s.batch.targets.map(t=>t.objectId),responsibility:'audio'},mode:'takeover',rule:null,expiresAt:null,supersedes:[],startRevisionId:null});
 const result=await job;assert.equal(result.received.status,'late');assert.equal(result.cancelSent,true);
 const view=s.query('audioTarget',{objectId:id});assert.equal(view.receipts.length,1);assert.equal(view.candidates.length,0);assert.equal(view.state.selection,null);assert.ok(s.query('audioBytes',{attemptId:view.receipts[0].requestId}).base64);
 await assert.rejects(s.run(two.workId),/CONTROL_NOT_CURRENT/);assert.equal(late.ledger().length,1);
 createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'late-backup')});
});

test('audio narrowing after claim cancels reservation and prevents the external launch callback',async t=>{
 const s=await audioFixture(t),one=s.prepare(),objectId=s.batch.targets[0].objectId,host=s.core.controlledExecutionHost(s.policy),a=host.execute(s.command('claimExecutionWork',{workId:one.workId,workerId:'narrow-test',leaseMs:30000}));
 const current=s.query('effectiveControl',{branchId:s.branch,documentId:objectId,responsibility:'audio'}),scope={branchId:s.branch,documentIds:[objectId],responsibility:'audio'};
 s.control('setUserOverride',{text:'只保留读取图像依据',scope,mode:'narrow',rule:{...current.rule,...scope,actions:['readContext']},expiresAt:null,supersedes:[],startRevisionId:null});let launches=0;
 assert.throws(()=>host.submit(s.command('admitControlledSubmission',{attemptId:a.attemptId,workerId:'narrow-test'}),a.leaseKey,()=>{launches++;return {processId:process.pid};}),/CONTROL_NOT_CURRENT|CONTROL_ACTION_DENIED/);assert.equal(launches,0);assert.equal(s.adapter.ledger().length,0);assert.equal(s.query('executionRun',{runId:one.runId}).workItems[0].attempts[0].runtime.status,'cancelled');
});

test('binary ingest and candidate transaction failures roll back success and retain a recoverable observation',async t=>{
 const s=await audioFixture(t),one=s.prepare(),path=join(s.root,s.projectId,'metadata.sqlite');
 const db=new DatabaseSync(path);db.exec("CREATE TRIGGER fail_audio_receipt BEFORE INSERT ON audio_receipts BEGIN SELECT RAISE(ABORT,'synthetic-ingest-fault'); END;");db.close();
 await assert.rejects(s.run(one.workId),/synthetic-ingest-fault/);
 let run=s.query('executionRun',{runId:one.runId}),a=run.workItems[0].attempts[0];assert.equal(a.runtime.status,'submitted');assert.equal(s.query('audioTarget',{objectId:s.batch.targets[0].objectId}).receipts.length,0);
 const db2=new DatabaseSync(path);db2.exec('DROP TRIGGER fail_audio_receipt');db2.close();
 const late=await reconcileAudio({core:s.core,projectId:s.projectId,runId:one.runId,attemptId:a.attemptId,adapter:s.adapter});assert.equal(late.status,'late');assert.equal(s.adapter.ledger()[0].submissions,1);
 const other=s.prepare(s.batch.targets[1].objectId);let claim;
 await assert.rejects(s.run(other.workId,s.policy,s.adapter,{onClaim:x=>claim=x,onObserved:()=>{const db=new DatabaseSync(path);db.exec("CREATE TRIGGER fail_candidate BEFORE INSERT ON agent_candidates BEGIN SELECT RAISE(ABORT,'synthetic-candidate-fault'); END;");db.close();}}),/synthetic-candidate-fault/);
 a=s.query('executionRun',{runId:other.runId}).workItems[0].attempts[0];assert.equal(a.runtime.status,'submitted');assert.ok(a.runtime.observation);assert.equal(a.runtime.delivery,null);
 const db3=new DatabaseSync(path);db3.exec('DROP TRIGGER fail_candidate');db3.close();
 const done=await reconcileAudio({core:s.core,projectId:s.projectId,runId:other.runId,attemptId:a.attemptId,adapter:s.adapter,leaseKey:claim.leaseKey});assert.equal(done.status,'succeeded');
});

test('media backup requires actual bytes and rejects missing or corrupt audio closure',async t=>{
 const s=await audioFixture(t),one=s.prepare(),r=await s.run(one.workId),m=s.query('audioTarget',{objectId:s.batch.targets[0].objectId}).receipts[0];
 const path=join(s.root,s.projectId,'blobs',m.contentHash),bytes=readFileSync(path);unlinkSync(path);
 assert.throws(()=>createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'missing')}),/MISSING_BACKUP_CONTENT/);
 writeFileSync(path,'corrupt');assert.throws(()=>createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'corrupt')}),/CORRUPT_BACKUP_CONTENT/);writeFileSync(path,bytes);
 const destination=join(s.root,'valid');createBackup({root:s.root,projectId:s.projectId,destination});
 const db=new DatabaseSync(join(s.root,s.projectId,'metadata.sqlite')),trigger=db.prepare("SELECT sql FROM sqlite_master WHERE name='immutable_audio_receipts_delete'").get().sql;db.exec('DROP TRIGGER immutable_audio_receipts_delete; DELETE FROM audio_receipts;');db.exec(trigger);db.close();
 assert.throws(()=>createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'missing-receipt')}),/AUDIO_RELATION_MISMATCH/);
 assert.equal(r.received.status,'succeeded');
});

test('audio confirmed failure releases cap for a same authorization retry; submission loss remains unknown',async t=>{
 const s=await audioFixture(t),one=s.prepare(),failed=fakeAudioProvider(join(s.root,'fake-ledger.sqlite'),{mode:'failed'});
 const result=await s.run(one.workId,s.policy,failed);assert.equal(result.received.status,'failed');assert.equal(s.query('audioTarget',{objectId:s.batch.targets[0].objectId}).candidates.length,0);
 const retry=await s.run(one.workId);assert.equal(retry.received.status,'succeeded');assert.equal(s.adapter.ledger().length,2);assert.ok(s.adapter.ledger().every(r=>r.submissions===1));
 const two=s.prepare(s.batch.targets[1].objectId),lost=fakeAudioProvider(join(s.root,'fake-ledger.sqlite'),{mode:'throw-after-accept'});await assert.rejects(s.run(two.workId,s.policy,lost),/synthetic accepted response lost/);await assert.rejects(s.run(two.workId),/EXECUTION_RECONCILIATION_REQUIRED/);assert.equal(s.query('executionRun',{runId:two.runId}).workItems[0].attempts[0].runtime.status,'unknown');
});

test('audio impact distinguishes exact voice/Cue changes, preserves old baseline candidates, and fences another episode/project',async t=>{
 const s=await audioFixture(t,true),ids=s.batch.targets.map(t=>t.objectId),one=s.prepare(),done=await s.run(one.workId);await s.adopt(ids[0],done.received.revisionId);
 const before=s.query('audioTarget',{objectId:ids[0]}),next=s.revision(s.voice.objectId,'新的声音身份说明',[s.voice.revisionId]);await s.adopt(s.voice.objectId,next.revisionId);
 const a=s.query('audioTarget',{objectId:ids[0]}),b=s.query('audioTarget',{objectId:ids[1]});assert.deepEqual(a.request,before.request);assert.equal(a.affected.length,1);assert.equal(a.affected[0].objectId,s.voice.objectId);assert.equal(b.affected.length,0);assert.ok(b.productionBlockers.length);assert.equal(a.state.selection,done.received.revisionId);
 assert.deepEqual(s.query('audioImpact',{revisionId:s.voice.revisionId}).map(x=>x.objectId),[ids[0]]);
 await s.adopt(ids[0],done.received.revisionId,s.branch,0,'retain');assert.equal(s.query('audioTarget',{objectId:ids[0]}).state.selection,done.received.revisionId);
 const otherEpisode=s.core.execute(s.command('createEpisode',{name:'相邻集同名',position:13})),otherDoc=s.core.execute(s.command('createDocument',{name:'同台词',purpose:'script',episodeId:otherEpisode.objectId})),otherRevision=s.revision(otherDoc.objectId,'你好。');
 const otherShot=s.core.execute(s.shotCommand({episodeId:otherEpisode.objectId},{documentId:otherDoc.objectId,documentVersion:otherDoc.version,revisionId:otherRevision.revisionId,contentHash:otherRevision.contentHash,start:0,end:3,text:'你好。'}));
 const command=structuredClone(s.batchCommand);command.commandId=newId();command.payload.targets[0].timing.anchorShotId=otherShot.objectId;assert.throws(()=>s.core.execute(command),/AUDIO_CUE_SCOPE/);
 const foreign=newId();s.core.execute({projectId:foreign,commandId:newId(),type:'createProject',expectedVersion:null,payload:{name:'其他作品'}});assert.throws(()=>s.core.query({projectId:foreign,type:'audioTarget',objectId:ids[0]}),/MEDIA_NOT_FOUND/);
});
