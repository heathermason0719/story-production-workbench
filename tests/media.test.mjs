import test from 'node:test';
import { assert } from './support.mjs';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { readFileSync,writeFileSync,unlinkSync } from 'node:fs';
import { Core,newId } from '../src/core.mjs';
import { canonical,hash } from '../src/contracts.mjs';
import { mediaFixture } from './media-fixture.mjs';
import { fakeImageProvider } from '../src/fake-image-provider.mjs';
import { reconcileImage } from '../src/image-runner.mjs';
import { inspectPNG,syntheticPNG,crc32 } from '../src/image-codec.mjs';
import { createBackup,restoreBackup } from '../src/backup.mjs';

test('image batch pins adopted requirements; PNG candidates, preview, approval, adoption and local redo stay independent',async t=>{
 const s=await mediaFixture(t),id=s.batch.targets[0].objectId;
 assert.deepEqual(s.core.execute(s.batchCommand),s.batch);
 assert.equal(s.query('imageTarget',{objectId:id}).state.selection,null);
 // Two explicit images: the procedural RGB pattern repeats every 256 seeds,
 // so two independent random request IDs can legitimately yield identical bytes.
 const take=seed=>fakeImageProvider(join(s.root,'fake-ledger.sqlite'),{fixtureSeed:seed});
 const one=s.prepare(),a=await s.run(one.workId,s.policy,take(28));assert.equal(a.received.status,'succeeded');
 const first=s.query('imageTarget',{objectId:id}).candidates[0];assert.equal(first.revisionId,a.received.revisionId);
 const m=JSON.parse(first.output.text),bytes=Buffer.from(s.query('imageBytes',{attemptId:m.requestId}).base64,'base64');assert.equal(hash(bytes),m.contentHash);assert.deepEqual(inspectPNG(bytes),{mimeType:'image/png',width:32,height:32,byteLength:bytes.length});
 assert.deepEqual(bytes,syntheticPNG(32,32,28));
 assert.equal(s.query('imageTarget',{objectId:id}).state.selection,null);
 s.core.execute(s.command('previewRevision',{branchId:s.branch,objectId:id,revisionId:first.revisionId}));assert.equal(s.query('imageTarget',{objectId:id}).state.selection,null);
 await s.adopt(id,first.revisionId);
 const p=await s.authorize([id]),redo=s.prepare(id,p),b=await s.run(redo.workId,p,take(29));assert.equal(b.received.status,'succeeded');
 const view=s.query('imageTarget',{objectId:id});assert.equal(view.candidates.length,2);assert.equal(view.state.selection,first.revisionId);assert.notEqual(view.receipts[0].contentHash,view.receipts[1].contentHash);
 const redoReceipt=JSON.parse(view.candidates.find(c=>c.revisionId===b.received.revisionId).output.text);
 assert.notEqual(redoReceipt.requestId,m.requestId);
 assert.deepEqual(Buffer.from(s.query('imageBytes',{attemptId:redoReceipt.requestId}).base64,'base64'),syntheticPNG(32,32,29));
 assert.equal(s.query('imageTarget',{objectId:s.batch.targets[1].objectId}).candidates.length,0);
 assert.equal(s.adapter.ledger().length,2);assert.ok(s.adapter.ledger().every(x=>x.submissions===1));
 const reopened=new Core(s.root);assert.deepEqual(reopened.query({projectId:s.projectId,type:'imageTarget',objectId:id}),view);
 const backup=createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'backup')});assert.ok(backup);
});

test('image production rejects stale adopted inputs, out of scope references and changed configuration',async t=>{
 const s=await mediaFixture(t),id=s.batch.targets[0].objectId;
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

test('PNG receiver rejects disguised, corrupt, truncated, trailing, unsupported and undecodable bytes',()=>{
 const good=syntheticPNG();assert.equal(inspectPNG(good).width,32);
 for(const bytes of [Buffer.from('image/png'),Buffer.from('GIF89a'),good.subarray(0,-1),Buffer.concat([good,Buffer.from('x')]),Buffer.from(good)]){if(bytes.length===good.length)bytes[45]^=1;assert.throws(()=>inspectPNG(bytes));}
 const invalid=Buffer.from(good);invalid[28]=1;invalid.writeUInt32BE(crc32(invalid.subarray(12,29)),29);assert.throws(()=>inspectPNG(invalid),/UNSUPPORTED_IMAGE_FORMAT/);
 const badCRC=Buffer.from(good);badCRC[32]^=1;assert.throws(()=>inspectPNG(badCRC),/INVALID_IMAGE_BYTES/);
 assert.throws(()=>inspectPNG(good,{maxBytes:10}));
});

for(const fault of ['bytes','hash','dimensions','provenance','config'])test('media observation rejects '+fault+' before any usable receipt or candidate',async t=>{
 const s=await mediaFixture(t),one=s.prepare(),base=s.adapter;
 const adapter={prepare:base.prepare,launch:(input,options)=>{const h=base.launch(input,options);return {...h,completion:h.completion.then(r=>{const m=JSON.parse(r.output.text);if(fault==='bytes')r.bytes=Buffer.from('fake PNG');if(fault==='hash')m.contentHash='0'.repeat(64);if(fault==='config')m.model='wrong-model';if(fault==='dimensions'){r.bytes=syntheticPNG(64,32);Object.assign(m,inspectPNG(r.bytes),{contentHash:hash(r.bytes)});}if(fault==='provenance')m.remoteId='wrong_remote';r.output.text=canonical(m);return r;})};}};
 const r=await s.run(one.workId,s.policy,adapter);assert.equal(r.received.status,'failed');const target=s.query('imageTarget',{objectId:s.batch.targets[0].objectId});assert.equal(target.receipts.length,0);assert.equal(target.candidates.length,0);assert.equal(target.state.selection,null);assert.equal(s.adapter.ledger()[0].submissions,1);
});

test('media receipt history is immutable and generic revision writes cannot mint media candidates',async t=>{
 const s=await mediaFixture(t),one=s.prepare(),r=await s.run(one.workId),target=s.query('imageTarget',{objectId:s.batch.targets[0].objectId}),candidate=target.candidates[0];
 assert.throws(()=>s.revision(target.objectId,candidate.output.text,[candidate.revisionId],target.request.inputs),/MEDIA_RECEIPT_REQUIRED/);
 const db=new DatabaseSync(join(s.root,s.projectId,'metadata.sqlite'));
 try{for(const table of ['media_receipts','image_targets','image_batches']){assert.throws(()=>db.exec(`DELETE FROM ${table}`),/immutable/);const col={media_receipts:'content_hash',image_targets:'request_hash',image_batches:'payload'}[table];assert.throws(()=>db.exec(`UPDATE ${table} SET ${col}=${col}`),/immutable/);}}finally{db.close();}
 assert.equal(r.received.status,'succeeded');
});

test('accepted response loss keeps unknown and shared cap=1 occupied; reconciliation never resubmits',async t=>{
 const s=await mediaFixture(t),lost=fakeImageProvider(join(s.root,'fake-ledger.sqlite'),{mode:'lost-response'}),one=s.prepare(),two=s.prepare(s.batch.targets[1].objectId);let claim;
 const r=await s.run(one.workId,s.policy,lost,{onClaim:a=>claim=a});assert.equal(r.received.status,'unknown');
 await assert.rejects(s.run(two.workId),/CONCURRENCY_CAP_EXHAUSTED/);
 await assert.rejects(s.run(one.workId),/EXECUTION_RECONCILIATION_REQUIRED/);
 const unknown=fakeImageProvider(join(s.root,'fake-ledger.sqlite'),{mode:'unknown'});await reconcileImage({core:s.core,projectId:s.projectId,runId:one.runId,attemptId:claim.attemptId,adapter:unknown});assert.equal(lost.ledger()[0].submissions,1);
 const recovered=await reconcileImage({core:s.core,projectId:s.projectId,runId:one.runId,attemptId:claim.attemptId,adapter:s.adapter,leaseKey:claim.leaseKey});assert.equal(recovered.status,'succeeded');
 await reconcileImage({core:s.core,projectId:s.projectId,runId:one.runId,attemptId:claim.attemptId,adapter:s.adapter});assert.equal(lost.ledger()[0].submissions,1);
 assert.equal((await s.run(two.workId)).received.status,'succeeded');assert.ok(lost.ledger().every(r=>r.submissions===1));
});

test('takeover fences unsubmitted work and late image stays durable without a candidate or adoption',async t=>{
 const s=await mediaFixture(t),id=s.batch.targets[0].objectId,one=s.prepare(),two=s.prepare(s.batch.targets[1].objectId);
 const late=fakeImageProvider(join(s.root,'fake-ledger.sqlite'),{mode:'late',delayMs:60,onSubmit:()=>{}});
 const job=s.run(one.workId,s.policy,late,{pollMs:10});
 s.control('setUserOverride',{text:'接管整批',scope:{branchId:s.branch,documentIds:s.batch.targets.map(t=>t.objectId),responsibility:'image'},mode:'takeover',rule:null,expiresAt:null,supersedes:[],startRevisionId:null});
 const result=await job;assert.equal(result.received.status,'late');assert.equal(result.cancelSent,true);
 const view=s.query('imageTarget',{objectId:id});assert.equal(view.receipts.length,1);assert.equal(view.candidates.length,0);assert.equal(view.state.selection,null);assert.ok(s.query('imageBytes',{attemptId:view.receipts[0].requestId}).base64);
 await assert.rejects(s.run(two.workId),/CONTROL_NOT_CURRENT/);assert.equal(late.ledger().length,1);
 createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'late-backup')});
});

test('image narrowing after claim cancels reservation and prevents the external launch callback',async t=>{
 const s=await mediaFixture(t),one=s.prepare(),objectId=s.batch.targets[0].objectId,host=s.core.controlledExecutionHost(s.policy),a=host.execute(s.command('claimExecutionWork',{workId:one.workId,workerId:'narrow-test',leaseMs:30000}));
 const current=s.query('effectiveControl',{branchId:s.branch,documentId:objectId,responsibility:'image'}),scope={branchId:s.branch,documentIds:[objectId],responsibility:'image'};
 s.control('setUserOverride',{text:'只保留读取图像依据',scope,mode:'narrow',rule:{...current.rule,...scope,actions:['readContext']},expiresAt:null,supersedes:[],startRevisionId:null});let launches=0;
 assert.throws(()=>host.submit(s.command('admitControlledSubmission',{attemptId:a.attemptId,workerId:'narrow-test'}),a.leaseKey,()=>{launches++;return {processId:process.pid};}),/CONTROL_NOT_CURRENT|CONTROL_ACTION_DENIED/);assert.equal(launches,0);assert.equal(s.adapter.ledger().length,0);assert.equal(s.query('executionRun',{runId:one.runId}).workItems[0].attempts[0].runtime.status,'cancelled');
});

test('binary ingest and candidate transaction failures roll back success and retain a recoverable observation',async t=>{
 const s=await mediaFixture(t),one=s.prepare(),path=join(s.root,s.projectId,'metadata.sqlite');
 const db=new DatabaseSync(path);db.exec("CREATE TRIGGER fail_image_receipt BEFORE INSERT ON media_receipts BEGIN SELECT RAISE(ABORT,'synthetic-ingest-fault'); END;");db.close();
 await assert.rejects(s.run(one.workId),/synthetic-ingest-fault/);
 let run=s.query('executionRun',{runId:one.runId}),a=run.workItems[0].attempts[0];assert.equal(a.runtime.status,'submitted');assert.equal(s.query('imageTarget',{objectId:s.batch.targets[0].objectId}).receipts.length,0);
 const db2=new DatabaseSync(path);db2.exec('DROP TRIGGER fail_image_receipt');db2.close();
 const late=await reconcileImage({core:s.core,projectId:s.projectId,runId:one.runId,attemptId:a.attemptId,adapter:s.adapter});assert.equal(late.status,'late');assert.equal(s.adapter.ledger()[0].submissions,1);
 const other=s.prepare(s.batch.targets[1].objectId);let claim;
 await assert.rejects(s.run(other.workId,s.policy,s.adapter,{onClaim:x=>claim=x,onObserved:()=>{const db=new DatabaseSync(path);db.exec("CREATE TRIGGER fail_candidate BEFORE INSERT ON agent_candidates BEGIN SELECT RAISE(ABORT,'synthetic-candidate-fault'); END;");db.close();}}),/synthetic-candidate-fault/);
 a=s.query('executionRun',{runId:other.runId}).workItems[0].attempts[0];assert.equal(a.runtime.status,'submitted');assert.ok(a.runtime.observation);assert.equal(a.runtime.delivery,null);
 const db3=new DatabaseSync(path);db3.exec('DROP TRIGGER fail_candidate');db3.close();
 const done=await reconcileImage({core:s.core,projectId:s.projectId,runId:other.runId,attemptId:a.attemptId,adapter:s.adapter,leaseKey:claim.leaseKey});assert.equal(done.status,'succeeded');
});

test('media backup requires actual bytes and rejects missing or corrupt image closure',async t=>{
 const s=await mediaFixture(t),one=s.prepare(),r=await s.run(one.workId),m=s.query('imageTarget',{objectId:s.batch.targets[0].objectId}).receipts[0];
 const path=join(s.root,s.projectId,'blobs',m.contentHash),bytes=readFileSync(path);unlinkSync(path);
 assert.throws(()=>createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'missing')}),/MISSING_BACKUP_CONTENT/);
 writeFileSync(path,'corrupt');assert.throws(()=>createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'corrupt')}),/CORRUPT_BACKUP_CONTENT/);writeFileSync(path,bytes);
 const destination=join(s.root,'valid');createBackup({root:s.root,projectId:s.projectId,destination});
 const db=new DatabaseSync(join(s.root,s.projectId,'metadata.sqlite')),trigger=db.prepare("SELECT sql FROM sqlite_master WHERE name='immutable_media_receipts_delete'").get().sql;db.exec('DROP TRIGGER immutable_media_receipts_delete; DELETE FROM media_receipts;');db.exec(trigger);db.close();
 assert.throws(()=>createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'missing-receipt')}),/MEDIA_RELATION_MISMATCH/);
 assert.equal(r.received.status,'succeeded');
});
