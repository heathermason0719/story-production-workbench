import test from 'node:test';
import { assert } from './support.mjs';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { readFileSync,writeFileSync,unlinkSync } from 'node:fs';
import { Core,newId } from '../src/core.mjs';
import { canonical,hash } from '../src/contracts.mjs';
import { videoFixture } from './video-fixture.mjs';
import { fakeVideoProvider } from '../src/fake-video-provider.mjs';
import { reconcileVideo } from '../src/video-runner.mjs';
import { inspectVideo,syntheticVideo } from '../src/video-codec.mjs';
import { createBackup,restoreBackup } from '../src/backup.mjs';

import { avFixture } from './av-fixture.mjs';
const config = {provider:'fake-video',adapterVersion:'1',model:'synthetic-h264',strategy:'text-to-video',parameters:{width:64,height:48,fps:4,frameCount:8,seed:1,outputFormat:'mp4'},maxBytes:1024*1024};
for (const serial of [false,true]) test(`video ${serial?'serial scope':'zero Episode'} freezes an adopted Shot requirement without an image prerequisite`, async t => {
  const s=avFixture(t,serial),plan=s.create(),body=s.proposal();
  body.requirements[0].medium='video';
  const revision=s.save(plan.objectId,body);
  for(const input of revision.inputs) await s.adopt(input.objectId,input.revisionId);
  await s.adopt(plan.objectId,revision.revisionId);
  const command=s.command('createVideoBatch',{branchId:s.branch,planId:plan.objectId,revisionId:revision.revisionId,requirementIds:[body.requirements[0].requirementId],config});
  const batch=s.core.execute(command);
  assert.equal(batch.targets.length,1);
  assert.deepEqual(s.core.execute(command),batch);
  const target=s.query('videoTarget',{objectId:batch.targets[0].objectId});
  assert.equal(target.request.planRevisionId,revision.revisionId);
  assert.equal(target.request.requirement.targetId,s.shots[0].objectId);
  assert.equal(target.request.config.strategy,'text-to-video');
  assert.equal(target.state.selection,null);
  assert.equal(s.query('executionRuns').length,0);
  assert.equal(s.query('imageBatches',{branchId:s.branch}).length,0);
  const frozen=structuredClone(target.request);
  s.core.execute(s.command('renameObject',{objectId:s.shots[0].objectId,name:'改名不会重绑来源'},{expectedVersion:s.query('object',{objectId:s.shots[0].objectId}).version}));
  s.revision(s.script.objectId,'新 head 尚未采用',[s.script.revisionId]);
  assert.deepEqual(s.query('videoTarget',{objectId:batch.targets[0].objectId}).request,frozen);
});
test('video batch pins adopted requirements; decoded MP4 candidates, preview, approval, adoption and local redo stay independent',async t=>{
 const s=await videoFixture(t),id=s.batch.targets[0].objectId;
 assert.deepEqual(s.core.execute(s.batchCommand),s.batch);
 assert.equal(s.query('videoTarget',{objectId:id}).state.selection,null);
 const one=s.prepare(),a=await s.run(one.workId);assert.equal(a.received.status,'succeeded');
 const first=s.query('videoTarget',{objectId:id}).candidates[0];assert.equal(first.revisionId,a.received.revisionId);
 const m=JSON.parse(first.output.text),bytes=Buffer.from(s.query('videoBytes',{attemptId:m.requestId}).base64,'base64');assert.equal(hash(bytes),m.contentHash);assert.equal(inspectVideo(bytes).durationMs,2000);assert.equal(inspectVideo(bytes).frameCount,8);assert.equal(inspectVideo(bytes).streams[0].codec,'h264');
 assert.equal(s.query('videoTarget',{objectId:id}).state.selection,null);
 s.core.execute(s.command('previewRevision',{branchId:s.branch,objectId:id,revisionId:first.revisionId}));assert.equal(s.query('videoTarget',{objectId:id}).state.selection,null);
 await s.adopt(id,first.revisionId);
 const p=await s.authorize([id]),redo=s.prepare(id,p),b=await s.run(redo.workId,p);assert.equal(b.received.status,'succeeded');
 const view=s.query('videoTarget',{objectId:id});assert.equal(view.candidates.length,2);assert.equal(view.state.selection,first.revisionId);assert.notEqual(view.receipts[0].contentHash,view.receipts[1].contentHash);
 const review={branchId:s.branch,objectId:id,revisionId:b.received.revisionId,expectedSelection:view.state.selectionVersion,baseline:'current',reason:'只拒用第二候选'};
 await s.human('rejectRevision',review);await assert.rejects(s.human('adoptRevision',review),/REVISION_NOT_APPROVED/);
 assert.equal(s.query('videoTarget',{objectId:id}).state.selection,first.revisionId);
 await s.human('approveRevision',review);assert.equal(s.query('videoTarget',{objectId:id}).state.selection,first.revisionId);
 await s.human('adoptRevision',review);assert.equal(s.query('videoTarget',{objectId:id}).state.selection,b.received.revisionId);
 assert.equal(s.query('selectionHistory',{objectId:id,branchId:s.branch})[0].revisionId,first.revisionId);
 assert.equal(s.query('videoTarget',{objectId:s.batch.targets[1].objectId}).candidates.length,0);
 assert.equal(s.adapter.ledger().length,2);assert.ok(s.adapter.ledger().every(x=>x.submissions===1));
 const reopened=new Core(s.root);assert.deepEqual(reopened.query({projectId:s.projectId,type:'videoTarget',objectId:id}),s.query('videoTarget',{objectId:id}));
 const backup=createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'backup')});assert.ok(backup);
});

test('video production rejects stale adopted inputs, out of scope references and changed configuration',async t=>{
 const s=await videoFixture(t),id=s.batch.targets[0].objectId;
 for(const change of [p=>p.requirementIds=[newId()],p=>p.revisionId=s.script.revisionId,p=>p.config.parameters.extra='credential']){const c=structuredClone(s.batchCommand);c.commandId=newId();change(c.payload);assert.throws(()=>s.core.execute(c));}
 const r=s.prepare(),host=s.core.controlledExecutionHost({...s.policy,executor:{...s.policy.executor,model:'changed'}});assert.throws(()=>host.execute(s.command('claimExecutionWork',{workId:r.workId,workerId:'x',leaseMs:1000})),/MEDIA_EXECUTOR_MISMATCH|AUTHORIZATION_EXECUTOR_MISMATCH/);
 const run=s.query('executionRun',{runId:r.runId}),request=structuredClone(s.query('contextSnapshot',{snapshotId:run.spec.binding.snapshotId}).request);request.tools.text=canonical({...JSON.parse(request.tools.text),config:{...s.batchCommand.payload.config,parameters:{...s.batchCommand.payload.config.parameters,seed:999}}});
 const changed=s.core.execute(s.command('createContextSnapshot',request));assert.throws(()=>s.core.controlledExecutionHost(s.policy).execute(s.command('createExecutionRun',{...run.spec,binding:{...run.spec.binding,snapshotId:changed.snapshotId,inputHash:changed.inputHash}})),/MEDIA_INPUT_MISMATCH/);
 const next=s.revision(s.script.objectId,'新的已采用剧本',[s.script.revisionId]);await s.adopt(s.script.objectId,next.revisionId);
 assert.throws(()=>s.core.execute({...s.batchCommand,commandId:newId()}),/STALE_EXECUTION_INPUT/);
 assert.throws(()=>s.core.controlledExecutionHost(s.policy).execute(s.command('claimExecutionWork',{workId:r.workId,workerId:'x',leaseMs:1000})),/STALE_EXECUTION_INPUT/);
 assert.equal(s.adapter.ledger().length,0);
 assert.throws(()=>s.revision(id,'伪造图片清单'),/INVALID_MEDIA|MEDIA_RECEIPT/);
});

for(const fault of ['bytes','hash','dimensions','duration','streams','provenance','config'])test('media observation rejects '+fault+' before any usable receipt or candidate',async t=>{
 const s=await videoFixture(t),one=s.prepare(),base=s.adapter;
 const adapter={prepare:base.prepare,launch:(input,options)=>{const h=base.launch(input,options);return {...h,completion:h.completion.then(r=>{const m=JSON.parse(r.output.text);if(fault==='bytes')r.bytes=Buffer.from('fake PNG');if(fault==='duration')m.durationMs=1000;if(fault==='streams')m.streams=[];if(fault==='hash')m.contentHash='0'.repeat(64);if(fault==='config')m.model='wrong-model';if(fault==='dimensions'){r.bytes=syntheticVideo({width:128,height:48});Object.assign(m,inspectVideo(r.bytes),{contentHash:hash(r.bytes)});}if(fault==='provenance')m.remoteId='wrong_remote';r.output.text=canonical(m);return r;})};}};
 const r=await s.run(one.workId,s.policy,adapter);assert.equal(r.received.status,'failed');const target=s.query('videoTarget',{objectId:s.batch.targets[0].objectId});assert.equal(target.receipts.length,0);assert.equal(target.candidates.length,0);assert.equal(target.state.selection,null);assert.equal(s.adapter.ledger()[0].submissions,1);
});

test('media receipt history is immutable and generic revision writes cannot mint media candidates',async t=>{
 const s=await videoFixture(t),one=s.prepare(),r=await s.run(one.workId),target=s.query('videoTarget',{objectId:s.batch.targets[0].objectId}),candidate=target.candidates[0];
 assert.throws(()=>s.revision(target.objectId,candidate.output.text,[candidate.revisionId],target.request.inputs),/MEDIA_RECEIPT_REQUIRED/);
 const db=new DatabaseSync(join(s.root,s.projectId,'metadata.sqlite'));
 try{for(const table of ['video_receipts','video_targets','video_batches']){assert.throws(()=>db.exec(`DELETE FROM ${table}`),/immutable/);const col={video_receipts:'content_hash',video_targets:'request_hash',video_batches:'payload'}[table];assert.throws(()=>db.exec(`UPDATE ${table} SET ${col}=${col}`),/immutable/);}}finally{db.close();}
 assert.equal(r.received.status,'succeeded');
});

test('accepted response loss keeps unknown and shared cap=1 occupied; reconciliation never resubmits',async t=>{
 const s=await videoFixture(t),lost=fakeVideoProvider(join(s.root,'fake-ledger.sqlite'),{mode:'lost-response'}),one=s.prepare(),two=s.prepare(s.batch.targets[1].objectId);let claim;
 const r=await s.run(one.workId,s.policy,lost,{onClaim:a=>claim=a});assert.equal(r.received.status,'unknown');
 await assert.rejects(s.run(two.workId),/CONCURRENCY_CAP_EXHAUSTED/);
 await assert.rejects(s.run(one.workId),/EXECUTION_RECONCILIATION_REQUIRED/);
 const unknown=fakeVideoProvider(join(s.root,'fake-ledger.sqlite'),{mode:'unknown'});await reconcileVideo({core:s.core,projectId:s.projectId,runId:one.runId,attemptId:claim.attemptId,adapter:unknown});assert.equal(lost.ledger()[0].submissions,1);
 const recovered=await reconcileVideo({core:s.core,projectId:s.projectId,runId:one.runId,attemptId:claim.attemptId,adapter:s.adapter,leaseKey:claim.leaseKey});assert.equal(recovered.status,'succeeded');
 await reconcileVideo({core:s.core,projectId:s.projectId,runId:one.runId,attemptId:claim.attemptId,adapter:s.adapter});assert.equal(lost.ledger()[0].submissions,1);
 assert.equal((await s.run(two.workId)).received.status,'succeeded');assert.ok(lost.ledger().every(r=>r.submissions===1));
});

test('takeover fences unsubmitted work and late video stays durable without a candidate or adoption',async t=>{
 const s=await videoFixture(t),id=s.batch.targets[0].objectId,one=s.prepare(),two=s.prepare(s.batch.targets[1].objectId);
 const late=fakeVideoProvider(join(s.root,'fake-ledger.sqlite'),{mode:'late',delayMs:60,onSubmit:()=>{}});
 const job=s.run(one.workId,s.policy,late,{pollMs:10});
 s.control('setUserOverride',{text:'接管整批',scope:{branchId:s.branch,documentIds:s.batch.targets.map(t=>t.objectId),responsibility:'video'},mode:'takeover',rule:null,expiresAt:null,supersedes:[],startRevisionId:null});
 const result=await job;assert.equal(result.received.status,'late');assert.equal(result.cancelSent,true);
 const view=s.query('videoTarget',{objectId:id});assert.equal(view.receipts.length,1);assert.equal(view.candidates.length,0);assert.equal(view.state.selection,null);assert.ok(s.query('videoBytes',{attemptId:view.receipts[0].requestId}).base64);
 await assert.rejects(s.run(two.workId),/CONTROL_NOT_CURRENT/);assert.equal(late.ledger().length,1);
 createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'late-backup')});
});

test('video narrowing after claim cancels reservation and prevents the external launch callback',async t=>{
 const s=await videoFixture(t),one=s.prepare(),objectId=s.batch.targets[0].objectId,host=s.core.controlledExecutionHost(s.policy),a=host.execute(s.command('claimExecutionWork',{workId:one.workId,workerId:'narrow-test',leaseMs:30000}));
 const current=s.query('effectiveControl',{branchId:s.branch,documentId:objectId,responsibility:'video'}),scope={branchId:s.branch,documentIds:[objectId],responsibility:'video'};
 s.control('setUserOverride',{text:'只保留读取图像依据',scope,mode:'narrow',rule:{...current.rule,...scope,actions:['readContext']},expiresAt:null,supersedes:[],startRevisionId:null});let launches=0;
 assert.throws(()=>host.submit(s.command('admitControlledSubmission',{attemptId:a.attemptId,workerId:'narrow-test'}),a.leaseKey,()=>{launches++;return {processId:process.pid};}),/CONTROL_NOT_CURRENT|CONTROL_ACTION_DENIED/);assert.equal(launches,0);assert.equal(s.adapter.ledger().length,0);assert.equal(s.query('executionRun',{runId:one.runId}).workItems[0].attempts[0].runtime.status,'cancelled');
});

test('binary ingest and candidate transaction failures roll back success and retain a recoverable observation',async t=>{
 const s=await videoFixture(t),one=s.prepare(),path=join(s.root,s.projectId,'metadata.sqlite');
 const db=new DatabaseSync(path);db.exec("CREATE TRIGGER fail_video_receipt BEFORE INSERT ON video_receipts BEGIN SELECT RAISE(ABORT,'synthetic-ingest-fault'); END;");db.close();
 await assert.rejects(s.run(one.workId),/synthetic-ingest-fault/);
 let run=s.query('executionRun',{runId:one.runId}),a=run.workItems[0].attempts[0];assert.equal(a.runtime.status,'submitted');assert.equal(s.query('videoTarget',{objectId:s.batch.targets[0].objectId}).receipts.length,0);
 const db2=new DatabaseSync(path);db2.exec('DROP TRIGGER fail_video_receipt');db2.close();
 const late=await reconcileVideo({core:s.core,projectId:s.projectId,runId:one.runId,attemptId:a.attemptId,adapter:s.adapter});assert.equal(late.status,'late');assert.equal(s.adapter.ledger()[0].submissions,1);
 const other=s.prepare(s.batch.targets[1].objectId);let claim;
 await assert.rejects(s.run(other.workId,s.policy,s.adapter,{onClaim:x=>claim=x,onObserved:()=>{const db=new DatabaseSync(path);db.exec("CREATE TRIGGER fail_candidate BEFORE INSERT ON agent_candidates BEGIN SELECT RAISE(ABORT,'synthetic-candidate-fault'); END;");db.close();}}),/synthetic-candidate-fault/);
 a=s.query('executionRun',{runId:other.runId}).workItems[0].attempts[0];assert.equal(a.runtime.status,'submitted');assert.ok(a.runtime.observation);assert.equal(a.runtime.delivery,null);
 const db3=new DatabaseSync(path);db3.exec('DROP TRIGGER fail_candidate');db3.close();
 const done=await reconcileVideo({core:s.core,projectId:s.projectId,runId:other.runId,attemptId:a.attemptId,adapter:s.adapter,leaseKey:claim.leaseKey});assert.equal(done.status,'succeeded');
});

test('media backup requires actual bytes and rejects missing or corrupt video closure',async t=>{
 const s=await videoFixture(t),one=s.prepare(),r=await s.run(one.workId),m=s.query('videoTarget',{objectId:s.batch.targets[0].objectId}).receipts[0];
 const path=join(s.root,s.projectId,'blobs',m.contentHash),bytes=readFileSync(path);unlinkSync(path);
 assert.throws(()=>createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'missing')}),/MISSING_BACKUP_CONTENT/);
 writeFileSync(path,'corrupt');assert.throws(()=>createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'corrupt')}),/CORRUPT_BACKUP_CONTENT/);writeFileSync(path,bytes);
 const destination=join(s.root,'valid');createBackup({root:s.root,projectId:s.projectId,destination});
 const db=new DatabaseSync(join(s.root,s.projectId,'metadata.sqlite')),trigger=db.prepare("SELECT sql FROM sqlite_master WHERE name='immutable_video_receipts_delete'").get().sql;db.exec('DROP TRIGGER immutable_video_receipts_delete; DELETE FROM video_receipts;');db.exec(trigger);db.close();
 assert.throws(()=>createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'missing-receipt')}),/MEDIA_RELATION_MISMATCH/);
 assert.equal(r.received.status,'succeeded');
});
