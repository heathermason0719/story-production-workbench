import test from 'node:test';
import { assert,invoke } from './support.mjs';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { audioFixture } from './audio-fixture.mjs';
import { addVideoFixture } from './video-fixture.mjs';
import { avFixture } from './av-fixture.mjs';
import { facts,contentBytes } from './p0d-support.mjs';
import { createBackup,restoreBackup } from '../src/backup.mjs';
import { reconcileAudio } from '../src/audio-runner.mjs';
import { newId } from '../src/core.mjs';
import { videoLegacyFixture } from './video-legacy-fixture.mjs';
import { dropStoryRouteSchema } from './schema-fixture.mjs';
const dropAudio=dropStoryRouteSchema + 'ALTER TABLE working_drafts DROP COLUMN source_inputs; ALTER TABLE edit_conflicts DROP COLUMN source_inputs; DROP TABLE creation_issue_actions; DROP TABLE creation_issues; DROP TABLE creation_plan_executions; DROP TABLE creation_transfers; DROP TABLE creation_plan_bindings; DROP TABLE creation_plan_versions; DROP TABLE creation_requests; DROP TABLE revision_names; DROP TABLE discussion_turns; DROP TABLE discussion_threads; DROP TABLE reused_media_receipts; DROP TABLE reused_media_targets; DROP TABLE edit_documents; DROP TABLE local_audio_receipts; DROP TABLE local_audio_targets; DROP TABLE audio_receipts; DROP TABLE audio_targets; DROP TABLE audio_batches; ';
const worker=p=>new Promise((resolve,reject)=>{const child=spawn(process.execPath,[new URL('./audio-worker.mjs',import.meta.url).pathname],{env:{PATH:process.env.PATH}});let out='';child.stdout.on('data',b=>out+=b);child.stderr.resume();child.on('error',reject);child.on('close',(status,signal)=>resolve({status,signal,result:out?JSON.parse(out):null}));child.stdin.end(JSON.stringify(p));});

test('audio two workers and eight concurrent result replays commit one submission and one candidate',async t=>{
 const s=await audioFixture(t),one=s.prepare(),base={root:s.root,projectId:s.projectId,policy:s.policy,workId:one.workId};
 const results=await Promise.all([worker(base),worker(base)]);assert.deepEqual(results.map(x=>x.status).sort(),[0,1]);assert.equal(s.adapter.ledger().length,1);assert.equal(s.adapter.ledger()[0].submissions,1);
 const a=s.query('executionRun',{runId:one.runId}).workItems[0].attempts[0];
 const replies=await Promise.all(Array.from({length:8},()=>worker({...base,mode:'reconcile',runId:one.runId,attemptId:a.attemptId})));assert.ok(replies.every(r=>r.status===0));assert.equal(s.query('audioTarget',{objectId:s.batch.targets[0].objectId}).candidates.length,1);assert.equal(s.adapter.ledger()[0].submissions,1);
 createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'race-backup')});
});

test('audio v16 four first opens preserve populated v15 images, video, human review, unknown and cancellation',async t=>{
 const legacy=await videoLegacyFixture(t,true),s=await addVideoFixture(legacy,undefined,{ledgerName:'migration-video-ledger.sqlite'}),one=s.prepare(),done=await s.run(one.workId);await s.adopt(s.batch.targets[0].objectId,done.received.revisionId);
 const directory=join(s.root,s.projectId),db=new DatabaseSync(join(directory,'metadata.sqlite'));db.exec(dropAudio+'PRAGMA user_version=15;');db.close();
 const before=facts(directory),blobs=contentBytes(directory),backup=join(s.root,'populated-v15');assert.equal(createBackup({root:s.root,projectId:s.projectId,destination:backup}).schemaVersion,15);assert.deepEqual(facts(restoreBackup({backup,destination:join(s.root,'restored-v15')}).projectDirectory),before);
 const opens=await Promise.all(Array.from({length:4},()=>invoke(s.root,'query',{projectId:s.projectId,type:'audioBatches',branchId:s.branch})));assert.ok(opens.every(r=>r.status===0),JSON.stringify(opens));for(const [table,rows]of Object.entries(before))assert.deepEqual(facts(directory)[table],rows);assert.deepEqual(contentBytes(directory),blobs);
 assert.equal(s.query('executionRun',{runId:s.legacy.unknownRunId}).workItems[0].attempts[0].runtime.status,'unknown');assert.equal(s.query('executionRun',{runId:s.legacy.cancelRunId}).workItems[0].attempts[0].runtime.status,'cancel_requested');assert.equal(s.query('localImageTarget',{objectId:s.legacy.localObjectId}).candidates.length,2);assert.equal(s.query('videoTarget',{objectId:s.batch.targets[0].objectId}).state.selection,done.received.revisionId);assert.equal(s.query('audioBatches',{branchId:s.branch}).length,0);
 createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'upgraded-v16')});
});
test('audio process death after supplier acceptance preserves unknown and recovery never submits again',async t=>{
 const s=await audioFixture(t),one=s.prepare();const killed=await worker({root:s.root,projectId:s.projectId,policy:s.policy,workId:one.workId,crash:true});assert.equal(killed.signal,'SIGKILL');
 const a=s.query('executionRun',{runId:one.runId}).workItems[0].attempts[0];assert.equal(a.runtime.status,'unknown');assert.equal(s.adapter.ledger()[0].submissions,1);
 await assert.rejects(s.run(one.workId),/EXECUTION_RECONCILIATION_REQUIRED/);
 const recovered=await reconcileAudio({core:s.core,projectId:s.projectId,runId:one.runId,attemptId:a.attemptId,adapter:s.adapter});assert.equal(recovered.status,'late');assert.equal(s.query('audioTarget',{objectId:s.batch.targets[0].objectId}).candidates.length,0);assert.equal(s.adapter.ledger()[0].submissions,1);
 createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'crash-backup')});
});
test('audio five-table DDL failures are atomic; four concurrent first opens preserve predecessor facts',async t=>{
 for(const table of ['audio_batches','audio_targets','audio_receipts','local_audio_targets','local_audio_receipts']){
  const s=avFixture(t),p=s.create();s.save(p.objectId,s.proposal());const dir=join(s.root,s.projectId),db=new DatabaseSync(join(dir,'metadata.sqlite'));db.exec(dropAudio+'PRAGMA user_version=15;');const before=facts(dir);
  db.exec(`CREATE TABLE ${table}(fault TEXT) STRICT;`);const fault=facts(dir);assert.throws(()=>s.query('audioBatches',{branchId:s.branch}),/already exists/);assert.deepEqual(facts(dir),fault);assert.equal(db.prepare('PRAGMA user_version').get().user_version,15);db.exec(`DROP TABLE ${table}`);db.close();
  const replies=await Promise.all(Array.from({length:4},()=>invoke(s.root,'query',{projectId:s.projectId,type:'audioBatches',branchId:s.branch})));assert.ok(replies.every(r=>r.status===0));for(const [k,v]of Object.entries(before))assert.deepEqual(facts(dir)[k],v);
 }
});
test('audio batch transaction seams roll back and eight command replays create one batch',async t=>{
 const s=await audioFixture(t),command={...s.batchCommand,commandId:newId()},dir=join(s.root,s.projectId),db=new DatabaseSync(join(dir,'metadata.sqlite'));
 try {for(const table of ['audio_batches','audio_targets','revisions','receipts','events']){const before=facts(dir);db.exec(`CREATE TRIGGER audio_batch_failure BEFORE INSERT ON ${table} BEGIN SELECT RAISE(ABORT,'synthetic-batch-rollback'); END;`);try{assert.throws(()=>s.core.execute(command),/synthetic-batch-rollback/);assert.deepEqual(facts(dir),before);}finally{db.exec('DROP TRIGGER audio_batch_failure');}}}finally{db.close();}
 const requests=await Promise.all(Array.from({length:8},()=>invoke(s.root,'command',command)));assert.ok(requests.every(r=>r.status===0));for(const r of requests)assert.deepEqual(r.body,requests[0].body);assert.equal(s.query('audioBatches',{branchId:s.branch}).length,2);
});

test('audio receipt and observation event failures leave no partial success and recover without submission',async t=>{
 for(const [table,when] of [['audio_receipts',''],['execution_dispatch_events',"WHEN NEW.kind='observeControlledResult'"],['events',"WHEN NEW.type='observeControlledResult'"]]){
  const s=await audioFixture(t),one=s.prepare(),dir=join(s.root,s.projectId),dbPath=join(dir,'metadata.sqlite');
  const inject=new DatabaseSync(dbPath);inject.exec(`CREATE TRIGGER audio_observation_failure BEFORE INSERT ON ${table} ${when} BEGIN SELECT RAISE(ABORT,'synthetic-observation-fault'); END;`);inject.close();
  await assert.rejects(s.run(one.workId),/synthetic-observation-fault/);
  const a=s.query('executionRun',{runId:one.runId}).workItems[0].attempts[0],view=s.query('audioTarget',{objectId:s.batch.targets[0].objectId}),rows=facts(dir);assert.equal(a.runtime.status,'submitted');assert.equal(view.receipts.length,0);assert.equal(view.candidates.length,0);assert.equal(view.state.selection,null);assert.equal(rows.execution_dispatch_events.filter(e=>e.kind==='observeControlledResult').length,0);assert.equal(rows.events.filter(e=>e.type==='observeControlledResult').length,0);assert.equal(s.adapter.ledger()[0].submissions,1);
  const db=new DatabaseSync(dbPath);db.exec('DROP TRIGGER audio_observation_failure');db.close();const recovered=await reconcileAudio({core:s.core,projectId:s.projectId,runId:one.runId,attemptId:a.attemptId,adapter:s.adapter});assert.equal(recovered.status,'late');assert.equal(s.adapter.ledger()[0].submissions,1);assert.equal(s.query('audioTarget',{objectId:s.batch.targets[0].objectId}).candidates.length,0);createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'observation-recovery')});
 }
});
