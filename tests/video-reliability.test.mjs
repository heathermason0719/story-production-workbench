import test from 'node:test';
import { assert,invoke } from './support.mjs';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { videoFixture } from './video-fixture.mjs';
import { avFixture } from './av-fixture.mjs';
import { facts,contentBytes } from './p0d-support.mjs';
import { createBackup,restoreBackup } from '../src/backup.mjs';
import { reconcileVideo } from '../src/video-runner.mjs';
import { newId } from '../src/core.mjs';
import { videoLegacyFixture } from './video-legacy-fixture.mjs';
import { dropStoryRouteSchema } from './schema-fixture.mjs';
const worker=p=>new Promise((resolve,reject)=>{const child=spawn(process.execPath,[new URL('./video-worker.mjs',import.meta.url).pathname],{env:{PATH:process.env.PATH}});let out='';child.stdout.on('data',b=>out+=b);child.stderr.resume();child.on('error',reject);child.on('close',(status,signal)=>resolve({status,signal,result:out?JSON.parse(out):null}));child.stdin.end(JSON.stringify(p));});

test('video two workers and eight concurrent result replays commit one submission and one candidate',async t=>{
 const s=await videoFixture(t),one=s.prepare(),base={root:s.root,projectId:s.projectId,policy:s.policy,workId:one.workId};
 const results=await Promise.all([worker(base),worker(base)]);assert.deepEqual(results.map(x=>x.status).sort(),[0,1]);assert.equal(s.adapter.ledger().length,1);assert.equal(s.adapter.ledger()[0].submissions,1);
 const a=s.query('executionRun',{runId:one.runId}).workItems[0].attempts[0];
 const replies=await Promise.all(Array.from({length:8},()=>worker({...base,mode:'reconcile',runId:one.runId,attemptId:a.attemptId})));assert.ok(replies.every(r=>r.status===0));assert.equal(s.query('videoTarget',{objectId:s.batch.targets[0].objectId}).candidates.length,1);assert.equal(s.adapter.ledger()[0].submissions,1);
 createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'race-backup')});
});

test('video v15 upgrade preserves populated v14 generated and local images, reviews, unknown and cancellation',async t=>{
 const s=await videoLegacyFixture(t,true),directory=join(s.root,s.projectId),db=new DatabaseSync(join(directory,'metadata.sqlite'));
 db.exec(dropStoryRouteSchema + 'ALTER TABLE working_drafts DROP COLUMN source_inputs; ALTER TABLE edit_conflicts DROP COLUMN source_inputs; DROP TABLE creation_issue_actions; DROP TABLE creation_issues; DROP TABLE creation_plan_executions; DROP TABLE creation_transfers; DROP TABLE creation_plan_bindings; DROP TABLE creation_plan_versions; DROP TABLE creation_requests; DROP TABLE revision_names; DROP TABLE discussion_turns; DROP TABLE discussion_threads; DROP TABLE reused_media_receipts; DROP TABLE reused_media_targets; DROP TABLE edit_documents; DROP TABLE local_audio_receipts; DROP TABLE local_audio_targets; DROP TABLE audio_receipts; DROP TABLE audio_targets; DROP TABLE audio_batches; DROP TABLE video_receipts; DROP TABLE video_targets; DROP TABLE video_batches; PRAGMA user_version=14;');db.close();
 const before=facts(directory),blobs=contentBytes(directory),backup=join(s.root,'populated-v14');
 assert.equal(createBackup({root:s.root,projectId:s.projectId,destination:backup}).schemaVersion,14);
 assert.deepEqual(facts(restoreBackup({backup,destination:join(s.root,'restored-v14')}).projectDirectory),before);
 const opens=await Promise.all(Array.from({length:4},()=>invoke(s.root,'query',{projectId:s.projectId,type:'videoBatches',branchId:s.branch})));
 assert.ok(opens.every(r=>r.status===0));for(const [table,rows] of Object.entries(before))assert.deepEqual(facts(directory)[table],rows);
 assert.deepEqual(contentBytes(directory),blobs);
 assert.equal(s.query('executionRun',{runId:s.legacy.unknownRunId}).workItems[0].attempts[0].runtime.status,'unknown');
 assert.equal(s.query('executionRun',{runId:s.legacy.cancelRunId}).workItems[0].attempts[0].runtime.status,'cancel_requested');
 assert.equal(s.query('localImageTarget',{objectId:s.legacy.localObjectId}).candidates.length,2);
});
test('video process death after supplier acceptance preserves unknown and recovery never submits again',async t=>{
 const s=await videoFixture(t),one=s.prepare();const killed=await worker({root:s.root,projectId:s.projectId,policy:s.policy,workId:one.workId,crash:true});assert.equal(killed.signal,'SIGKILL');
 const a=s.query('executionRun',{runId:one.runId}).workItems[0].attempts[0];assert.equal(a.runtime.status,'unknown');assert.equal(s.adapter.ledger()[0].submissions,1);
 await assert.rejects(s.run(one.workId),/EXECUTION_RECONCILIATION_REQUIRED/);
 const recovered=await reconcileVideo({core:s.core,projectId:s.projectId,runId:one.runId,attemptId:a.attemptId,adapter:s.adapter});assert.equal(recovered.status,'late');assert.equal(s.query('videoTarget',{objectId:s.batch.targets[0].objectId}).candidates.length,0);assert.equal(s.adapter.ledger()[0].submissions,1);
 createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'crash-backup')});
});
test('video v14 populated migration, four concurrent first opens, DDL and batch rollback preserve old facts',async t=>{
 const s=avFixture(t),p=s.create(),r=s.save(p.objectId,s.proposal()),dir=join(s.root,s.projectId),db=new DatabaseSync(join(dir,'metadata.sqlite'));
 db.exec(dropStoryRouteSchema + 'ALTER TABLE working_drafts DROP COLUMN source_inputs; ALTER TABLE edit_conflicts DROP COLUMN source_inputs; DROP TABLE creation_issue_actions; DROP TABLE creation_issues; DROP TABLE creation_plan_executions; DROP TABLE creation_transfers; DROP TABLE creation_plan_bindings; DROP TABLE creation_plan_versions; DROP TABLE creation_requests; DROP TABLE revision_names; DROP TABLE discussion_turns; DROP TABLE discussion_threads; DROP TABLE reused_media_receipts; DROP TABLE reused_media_targets; DROP TABLE edit_documents; DROP TABLE local_audio_receipts; DROP TABLE local_audio_targets; DROP TABLE audio_receipts; DROP TABLE audio_targets; DROP TABLE audio_batches; DROP TABLE video_receipts; DROP TABLE video_targets; DROP TABLE video_batches; PRAGMA user_version=14;');
 const before=facts(dir),backup=join(s.root,'v14-backup');assert.equal(createBackup({root:s.root,projectId:s.projectId,destination:backup}).schemaVersion,14);assert.deepEqual(facts(restoreBackup({backup,destination:join(s.root,'old-restored')}).projectDirectory),before);
 db.exec('CREATE TABLE video_targets(fault TEXT) STRICT;');const fault=facts(dir);assert.throws(()=>s.query('videoBatches',{branchId:s.branch}),/already exists/);assert.deepEqual(facts(dir),fault);assert.equal(db.prepare('PRAGMA user_version').get().user_version,14);db.exec('DROP TABLE video_targets');db.close();
 const replies=await Promise.all(Array.from({length:4},()=>invoke(s.root,'query',{projectId:s.projectId,type:'videoBatches',branchId:s.branch})));assert.ok(replies.every(r=>r.status===0));for(const [k,v] of Object.entries(before))assert.deepEqual(facts(dir)[k],v);
 for(const i of r.inputs)await s.adopt(i.objectId,i.revisionId);await s.adopt(p.objectId,r.revisionId);
 const f=await videoFixture(t),command={...f.batchCommand,commandId:newId()},fdir=join(f.root,f.projectId),d=new DatabaseSync(join(fdir,'metadata.sqlite'));
 for(const table of ['video_batches','video_targets','revisions','receipts','events']){const old=facts(fdir);d.exec(`CREATE TRIGGER synthetic_failure BEFORE INSERT ON ${table} BEGIN SELECT RAISE(ABORT,'synthetic-batch-rollback'); END;`);assert.throws(()=>f.core.execute(command),/synthetic-batch-rollback/);assert.deepEqual(facts(fdir),old);d.exec('DROP TRIGGER synthetic_failure');}
 const requests=await Promise.all(Array.from({length:8},()=>invoke(f.root,'command',command)));assert.ok(requests.every(r=>r.status===0));for(const r of requests)assert.deepEqual(r.body,requests[0].body);d.close();
});
