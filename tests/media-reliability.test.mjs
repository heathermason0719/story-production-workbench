import test from 'node:test';
import { assert,invoke } from './support.mjs';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { mediaFixture } from './media-fixture.mjs';
import { avFixture } from './av-fixture.mjs';
import { facts,contentBytes } from './p0d-support.mjs';
import { createBackup,restoreBackup } from '../src/backup.mjs';
import { reconcileImage } from '../src/image-runner.mjs';
import { newId } from '../src/core.mjs';
import { dropStoryRouteSchema } from './schema-fixture.mjs';
const worker=p=>new Promise((resolve,reject)=>{const child=spawn(process.execPath,[new URL('./media-worker.mjs',import.meta.url).pathname],{env:{PATH:process.env.PATH}});let out='';child.stdout.on('data',b=>out+=b);child.stderr.resume();child.on('error',reject);child.on('close',(status,signal)=>resolve({status,signal,result:out?JSON.parse(out):null}));child.stdin.end(JSON.stringify(p));});

test('image two workers and eight concurrent result replays commit one submission and one candidate',async t=>{
 const s=await mediaFixture(t),one=s.prepare(),base={root:s.root,projectId:s.projectId,policy:s.policy,workId:one.workId};
 const results=await Promise.all([worker(base),worker(base)]);assert.deepEqual(results.map(x=>x.status).sort(),[0,1]);assert.equal(s.adapter.ledger().length,1);assert.equal(s.adapter.ledger()[0].submissions,1);
 const a=s.query('executionRun',{runId:one.runId}).workItems[0].attempts[0];
 const replies=await Promise.all(Array.from({length:8},()=>worker({...base,mode:'reconcile',runId:one.runId,attemptId:a.attemptId})));assert.ok(replies.every(r=>r.status===0));assert.equal(s.query('imageTarget',{objectId:s.batch.targets[0].objectId}).candidates.length,1);assert.equal(s.adapter.ledger()[0].submissions,1);
 createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'race-backup')});
});
test('image process death after supplier acceptance preserves unknown and recovery never submits again',async t=>{
 const s=await mediaFixture(t),one=s.prepare();const killed=await worker({root:s.root,projectId:s.projectId,policy:s.policy,workId:one.workId,crash:true});assert.equal(killed.signal,'SIGKILL');
 const a=s.query('executionRun',{runId:one.runId}).workItems[0].attempts[0];assert.equal(a.runtime.status,'unknown');assert.equal(s.adapter.ledger()[0].submissions,1);
 await assert.rejects(s.run(one.workId),/EXECUTION_RECONCILIATION_REQUIRED/);
 const recovered=await reconcileImage({core:s.core,projectId:s.projectId,runId:one.runId,attemptId:a.attemptId,adapter:s.adapter});assert.equal(recovered.status,'late');assert.equal(s.query('imageTarget',{objectId:s.batch.targets[0].objectId}).candidates.length,0);assert.equal(s.adapter.ledger()[0].submissions,1);
 createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'crash-backup')});
});
test('image v12 populated migration, four concurrent first opens, DDL and batch rollback preserve old facts',async t=>{
 const s=avFixture(t),p=s.create(),r=s.save(p.objectId,s.proposal()),dir=join(s.root,s.projectId),db=new DatabaseSync(join(dir,'metadata.sqlite'));
 db.exec(dropStoryRouteSchema + 'ALTER TABLE working_drafts DROP COLUMN source_inputs; ALTER TABLE edit_conflicts DROP COLUMN source_inputs; DROP TABLE creation_issue_actions; DROP TABLE creation_issues; DROP TABLE creation_plan_executions; DROP TABLE creation_transfers; DROP TABLE creation_plan_bindings; DROP TABLE creation_plan_versions; DROP TABLE creation_requests; DROP TABLE revision_names; DROP TABLE discussion_turns; DROP TABLE discussion_threads; DROP TABLE reused_media_receipts; DROP TABLE reused_media_targets; DROP TABLE edit_documents; DROP TABLE local_audio_receipts; DROP TABLE local_audio_targets; DROP TABLE audio_receipts; DROP TABLE audio_targets; DROP TABLE audio_batches; DROP TABLE video_receipts; DROP TABLE video_targets; DROP TABLE video_batches; DROP TABLE local_image_receipts; DROP TABLE local_image_targets; DROP TABLE media_receipts; DROP TABLE image_targets; DROP TABLE image_batches; PRAGMA user_version=12;');
 const before=facts(dir),backup=join(s.root,'v12-backup');assert.equal(createBackup({root:s.root,projectId:s.projectId,destination:backup}).schemaVersion,12);assert.deepEqual(facts(restoreBackup({backup,destination:join(s.root,'old-restored')}).projectDirectory),before);
 db.exec('CREATE TABLE image_targets(fault TEXT) STRICT;');const fault=facts(dir);assert.throws(()=>s.query('imageBatches',{branchId:s.branch}),/already exists/);assert.deepEqual(facts(dir),fault);assert.equal(db.prepare('PRAGMA user_version').get().user_version,12);db.exec('DROP TABLE image_targets');db.close();
 const replies=await Promise.all(Array.from({length:4},()=>invoke(s.root,'query',{projectId:s.projectId,type:'imageBatches',branchId:s.branch})));assert.ok(replies.every(r=>r.status===0));for(const [k,v] of Object.entries(before))assert.deepEqual(facts(dir)[k],v);
 for(const i of r.inputs)await s.adopt(i.objectId,i.revisionId);await s.adopt(p.objectId,r.revisionId);
 const f=await mediaFixture(t),command={...f.batchCommand,commandId:newId()},fdir=join(f.root,f.projectId),d=new DatabaseSync(join(fdir,'metadata.sqlite'));
 for(const table of ['image_batches','image_targets','revisions','receipts','events']){const old=facts(fdir);d.exec(`CREATE TRIGGER synthetic_failure BEFORE INSERT ON ${table} BEGIN SELECT RAISE(ABORT,'synthetic-batch-rollback'); END;`);assert.throws(()=>f.core.execute(command),/synthetic-batch-rollback/);assert.deepEqual(facts(fdir),old);d.exec('DROP TRIGGER synthetic_failure');}
 const requests=await Promise.all(Array.from({length:8},()=>invoke(f.root,'command',command)));assert.ok(requests.every(r=>r.status===0));for(const r of requests)assert.deepEqual(r.body,requests[0].body);d.close();
});
