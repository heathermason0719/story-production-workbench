import { test } from 'node:test';
import { assert } from './support.mjs';
import { Core, newId } from '../src/core.mjs';
import { executionFixture, syntheticExecutionControl } from './execution-fixture.mjs';
import { runMockStep } from '../src/mock-executor.mjs';
import { createBackup, restoreBackup } from '../src/backup.mjs';
import { facts, contentBytes } from './p0d-support.mjs';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';
import { canonical, hash } from '../src/contracts.mjs';
import { dropStoryRouteSchema } from './schema-fixture.mjs';
const workerPath=new URL('./execution-worker.mjs',import.meta.url);
export function worker(p) {
  return new Promise((resolve,reject)=>{
    const child=spawn(process.execPath,[workerPath.pathname],{env:{PATH:process.env.PATH}});let stdout='',stderr='';
    child.stdout.on('data',x=>stdout+=x);child.stderr.on('data',x=>stderr+=x);child.on('error',reject);
    child.on('close',exitCode=>{try{resolve({exitCode,body:JSON.parse(stdout),stderr});}catch(e){reject(Error(stdout+stderr));}});
    child.stdin.end(JSON.stringify(p));
  });
}
function open(s,t) {const db=new DatabaseSync(join(s.root,s.projectId,'metadata.sqlite'));t.after(()=>db.close());return db;}
function stableCreatorFacts(s) {const f=facts(join(s.root,s.projectId));return Object.fromEntries(['working_drafts','edit_conflicts','decisions','selection_history','review_members'].map(k=>[k,f[k]]));}

test('execution durable success requires a real validated registered artifact and keeps creator facts separate',async t=>{
  const s=await executionFixture(t),r=s.start(),a=s.claim(r.workId);
  assert.equal(a.status,'running');
  assert.throws(()=>s.complete(a),{code:'EXECUTION_ARTIFACT_REQUIRED'});
  assert.equal(s.run(r.runId).workItems[0].status,'running');
  s.stage(a);const done=s.complete(a);
  assert.equal(done.status,'succeeded');
  const v=s.run(r.runId),rev=s.query('revision',{revisionId:done.revisionId});
  assert.equal(v.workItems[0].attempts.length,1);
  assert.deepEqual(rev.parentRevisionIds,[s.candidate.revisionId]);
  assert.equal(rev.author.kind,'tool');
  assert.equal(s.query('branchObject',{branchId:s.branch,objectId:s.binding.documentId}).selection,s.selected[0].revisionId);
  assert.deepEqual(new Core(s.root).query({type:'executionRun',projectId:s.projectId,runId:r.runId}),v);
});

test('execution validates bytes and sources, rejects fake completion fields and never completes a missing or corrupt artifact',async t=>{
  const s=await executionFixture(t),r=s.start(),a=s.claim(r.workId),before=stableCreatorFacts(s);
  const ownership={attemptId:a.attemptId,workerId:a.workerId};
  for(const output of [{schema:'text/v1',text:''},{schema:'text/v9',text:'bad'},{schema:'text/v1',text:'x',status:'succeeded'}])
    assert.throws(()=>s.call('stageExecutionArtifact',{...ownership,output,sources:s.sources}),{code:'INVALID_CANDIDATE_OUTPUT'});
  assert.throws(()=>s.call('completeExecutionAttempt',{...ownership,status:'succeeded',exitCode:0}),{code:'INVALID_EXECUTION_COMMAND'});
  assert.throws(()=>s.call('stageExecutionArtifact',{...ownership,output:{schema:'text/v1',text:'x'},sources:[]}),{code:'CANDIDATE_SOURCE_MISMATCH'});
  const staged=s.stage(a),path=join(s.root,s.projectId,'blobs',staged.contentHash),bytes=readFileSync(path);
  writeFileSync(path,'corrupt');assert.throws(()=>s.complete(a),{code:'CORRUPT_CONTENT'});
  unlinkSync(path);assert.throws(()=>s.complete(a),{code:'MISSING_CONTENT'});writeFileSync(path,bytes);
  assert.equal(facts(join(s.root,s.projectId)).agent_candidates.length,0);
  assert.throws(()=>s.stage(a,'different'),{code:'EXECUTION_ARTIFACT_CONFLICT'});
  assert.equal(s.complete(a).status,'succeeded');assert.deepEqual(stableCreatorFacts(s),before);
});

test('execution retries add independent Attempts; expired and wrong ownership are fenced, bounded retries never restart success',async t=>{
  const s=await executionFixture(t),r=s.start(),a=s.claim(r.workId,'worker-a');s.stage(a,'失败时仍保留的真实产物');
  s.call('failExecutionAttempt',{attemptId:a.attemptId,workerId:a.workerId,reason:'synthetic failure'});
  const b=s.claim(r.workId,'worker-b',50);assert.notEqual(a.attemptId,b.attemptId);
  assert.throws(()=>s.complete(a),{code:'STALE_EXECUTION_LEASE'});
  assert.throws(()=>s.stage({...b,workerId:'worker-c'}),{code:'INVALID_EXECUTION_OWNERSHIP'});
  await delay(65);assert.throws(()=>s.stage(b),{code:'STALE_EXECUTION_LEASE'});
  const c=s.claim(r.workId,'worker-c');assert.notEqual(b.attemptId,c.attemptId);s.stage(c);
  const done=s.complete(c);assert.equal(done.status,'succeeded');
  assert.deepEqual(s.run(r.runId).workItems[0].attempts.map(x=>x.status),['failed','interrupted','succeeded']);
  assert.ok(s.run(r.runId).workItems[0].attempts[0].artifact.output.text.includes('失败'));
  assert.throws(()=>s.claim(r.workId),{code:'EXECUTION_TERMINAL'});
  assert.throws(()=>s.complete(b),{code:'STALE_EXECUTION_LEASE'});
  assert.equal(facts(join(s.root,s.projectId)).agent_candidates.length,1);
  const limited=await executionFixture(t);limited.spec.maxAttempts=1;const l=limited.start(),la=limited.claim(l.workId);
  limited.call('failExecutionAttempt',{attemptId:la.attemptId,workerId:la.workerId,reason:'stop'});
  assert.throws(()=>limited.claim(l.workId),{code:'EXECUTION_BOUND_EXHAUSTED'});
});

test('execution two workers race, duplicate claims and result submissions produce one effective owner and one candidate',async t=>{
  const s=await executionFixture(t),r=s.start();
  const claims=['one','two'].map(workerId=>s.command('claimExecutionWork',{workId:r.workId,workerId,leaseMs:30000}));
  const replies=await Promise.all(claims.map(command=>worker({root:s.root,command})));
  assert.deepEqual(replies.map(r=>r.exitCode).sort(),[0,1]);
  assert.equal(replies.find(r=>r.exitCode===1).body.error,'EXECUTION_BUSY');
  const a=replies.find(r=>r.exitCode===0).body.result,winningCommand=claims.find(c=>c.payload.workerId===a.workerId);
  assert.equal(s.host.execute(winningCommand).leaseKey,null);
  assert.deepEqual(s.host.execute(winningCommand,a.leaseKey),a);
  assert.throws(()=>s.host.execute({...winningCommand,payload:{...winningCommand.payload,workerId:'changed'}}),{code:'IDEMPOTENCY_CONFLICT'});
  s.stage(a);const complete=s.command('completeExecutionAttempt',{attemptId:a.attemptId,workerId:a.workerId});
  const submissions=await Promise.all(Array.from({length:8},(_,i)=>worker({root:s.root,leaseKey:a.leaseKey,command:i<4?complete:{...complete,commandId:newId()}})));
  submissions.forEach(r=>{assert.equal(r.exitCode,0);assert.deepEqual(r.body.result,submissions[0].body.result);});
  assert.equal(s.run(r.runId).workItems[0].attempts.length,1);
  assert.equal(facts(join(s.root,s.projectId)).agent_candidates.length,1);
  assert.equal(s.query('revisions',{objectId:s.binding.documentId}).length,3);
});

test('execution registration, projection, receipt and event faults roll back all success facts together',async t=>{
  const s=await executionFixture(t),r=s.start(),a=s.claim(r.workId);s.stage(a);const db=open(s,t);
  for(const [table,operation]of [['agent_candidates','INSERT'],['execution_attempts','UPDATE'],['execution_work_items','UPDATE'],['execution_events','INSERT'],['receipts','INSERT'],['events','INSERT']]) {
    const before=facts(join(s.root,s.projectId));
    db.exec(`CREATE TRIGGER execution_fault BEFORE ${operation} ON ${table} BEGIN SELECT RAISE(ABORT,'synthetic execution fault'); END;`);
    assert.throws(()=>s.complete(a),/synthetic execution fault/);db.exec('DROP TRIGGER execution_fault');
    assert.deepEqual(facts(join(s.root,s.projectId)),before);
  }
  assert.equal(s.complete(a).status,'succeeded');
  assert.throws(()=>db.exec("UPDATE execution_attempts SET status='running'"),/terminal execution attempt/);
  assert.throws(()=>db.exec("UPDATE execution_attempts SET worker_id='forged'"),/terminal execution attempt|immutable execution owner/);
  assert.throws(()=>db.exec('DELETE FROM execution_artifacts'),/retain execution history/);
});

test('execution two mock iterations in fresh processes bind predecessor and refreshed upstream snapshot within one responsibility',async t=>{
  const s=await executionFixture(t),r=s.start(),before=stableCreatorFacts(s);
  const first=await worker({mode:'step',root:s.root,projectId:s.projectId,runId:r.runId,workerId:'fresh-process-one'});
  assert.equal(first.exitCode,0);const w1=first.body.result.workItems[0],candidate=s.query('agentCandidate',{candidateId:w1.candidateId});
  const updated=s.revision(s.importedRevision.objectId,'上游参考已经改变，第二次必须读到我',[s.importedRevision.revisionId]);
  const second=await worker({mode:'step',root:s.root,projectId:s.projectId,runId:r.runId,workerId:'fresh-process-two'});
  assert.equal(second.exitCode,0);const view=second.body.result,w2=view.workItems[1];
  assert.equal(view.workItems.length,2);
  assert.equal(view.status,'completed');assert.equal(view.spec.responsibility,s.spec.responsibility);
  assert.equal(w2.predecessorCandidateId,w1.candidateId);assert.equal(w2.binding.expectedHead,candidate.revisionId);
  assert.notEqual(w1.binding.snapshotId,w2.binding.snapshotId);assert.notEqual(w1.binding.inputHash,w2.binding.inputHash);
  const input=s.query('contextSnapshot',{snapshotId:w2.binding.snapshotId});
  assert.ok(input.materials.some(m=>m.reference.revisionId===updated.revisionId&&m.text.includes('第二次必须读到我')));
  assert.ok(input.materials.some(m=>m.reference.revisionId===candidate.revisionId&&m.text.includes('第1次迭代')));
  assert.equal(s.query('contextSnapshot',{snapshotId:w1.binding.snapshotId}).input,s.snapshot.input);
  const factsBefore=facts(join(s.root,s.projectId));
  assert.deepEqual(runMockStep({core:s.core,host:s.host,projectId:s.projectId,runId:r.runId,workerId:'third'}),view);
  assert.deepEqual(facts(join(s.root,s.projectId)),factsBefore);assert.deepEqual(stableCreatorFacts(s),before);
});

test('execution stale queued inputs stop dispatch; target competition preserves explicit P2b conflict without success or adoption',async t=>{
  const s=await executionFixture(t),r=s.start();s.revision(s.importedRevision.objectId,'changed upstream',[s.importedRevision.revisionId]);
  assert.throws(()=>s.claim(r.workId),{code:'STALE_EXECUTION_INPUT'});
  assert.equal(s.run(r.runId).workItems[0].attempts.length,0);
  const c=await executionFixture(t),cr=c.start(),a=c.claim(cr.workId);c.stage(a,'需保全的竞争产物');
  const rival=c.revision(c.binding.documentId,'人工另一路候选',[c.candidate.revisionId]);
  const done=c.complete(a);assert.equal(done.status,'conflict');assert.equal(done.revisionId,null);
  assert.equal(c.query('agentCandidate',{candidateId:done.candidateId}).output.text,'需保全的竞争产物');
  assert.equal(c.query('branchObject',{branchId:c.branch,objectId:c.binding.documentId}).head,rival.revisionId);
  assert.equal(c.run(cr.runId).status,'open');
  assert.throws(()=>c.claim(cr.workId),{code:'EXECUTION_TERMINAL'});
  assert.equal(c.call('advanceExecutionRun',{runId:cr.runId}).workId,cr.workId);
});

test('execution trusted control is checked on every operation and replay, scope and public tool paths cannot self authorize',async t=>{
  const s=await executionFixture(t);let allowed=true;
  const host=s.core.executionHost(q=>allowed?syntheticExecutionControl(q):null),cmd=s.command('createExecutionRun',s.spec);
  const r=host.execute(cmd);allowed=false;
  assert.throws(()=>host.execute(cmd),{code:'INVALID_EXECUTION_CONTROL'});
  assert.throws(()=>s.core.execute(cmd),{code:'TRUSTED_EXECUTION_HOST_REQUIRED'});
  const wrong=s.core.executionHost(q=>({...syntheticExecutionControl(q),scope:{...q.scope,specHash:'0'.repeat(64)}}));
  assert.throws(()=>wrong.execute(s.command('claimExecutionWork',{workId:r.workId,workerId:'x',leaseMs:1000})),{code:'EXECUTION_SCOPE_MISMATCH'});
  const nonSynthetic=s.core.executionHost(q=>({...syntheticExecutionControl(q),synthetic:false}));
  assert.throws(()=>nonSynthetic.execute(cmd),{code:'SYNTHETIC_CONTROL_REQUIRED'});
  assert.throws(()=>s.core.agentTools(s.binding,()=>s.basis).call({tool:'claimExecutionWork',arguments:{workId:r.workId}}),{code:'TOOL_NOT_ALLOWED'});
  assert.equal(s.run(r.runId).workItems[0].attempts.length,0);
});

test('execution SIGKILL after persisted artifact keeps unfinished facts and retries with a new fenced Attempt',async t=>{
  const s=await executionFixture(t),r=s.start(),a=s.claim(r.workId,'killed',1500);
  const command=s.command('stageExecutionArtifact',{attemptId:a.attemptId,workerId:a.workerId,output:{schema:'text/v1',text:'kill 后保留产物'},sources:s.sources});
  const child=spawn(process.execPath,[workerPath.pathname],{env:{PATH:process.env.PATH}});t.after(()=>child.kill('SIGKILL'));
  const closed=new Promise(resolve=>child.on('close',(code,signal)=>resolve({code,signal})));
  child.stdin.end(JSON.stringify({root:s.root,command,leaseKey:a.leaseKey,hold:true}));
  await new Promise((resolve,reject)=>{let out='';child.stdout.on('data',x=>{out+=x;if(out.includes('\n')){const r=JSON.parse(out);r.error?reject(Error(r.error)):resolve();}});child.on('error',reject);child.on('exit',()=>reject(Error('worker exited early')));});
  child.kill('SIGKILL');assert.equal((await closed).signal,'SIGKILL');
  const read=await worker({mode:'query',root:s.root,query:{projectId:s.projectId,type:'executionRun',runId:r.runId}});
  assert.equal(read.body.result.workItems[0].status,'running');assert.equal(read.body.result.workItems[0].attempts[0].artifact.output.text,'kill 后保留产物');
  assert.equal(facts(join(s.root,s.projectId)).agent_candidates.length,0);
  await delay(Math.max(1,a.leaseUntil-Date.now()+30));const next=s.claim(r.workId,'replacement');assert.notEqual(next.attemptId,a.attemptId);
  assert.throws(()=>s.complete(a),{code:'STALE_EXECUTION_LEASE'});s.stage(next);s.complete(next);
  assert.deepEqual(s.run(r.runId).workItems[0].attempts.map(a=>a.status),['interrupted','succeeded']);
});

test('execution populated v8 upgrade and complete v9 restore preserve creator, candidate and unfinished attempt facts',async t=>{
  const s=await executionFixture(t),db=open(s,t),directory=join(s.root,s.projectId);
  const candidate=s.core.agentTools(s.binding,()=>s.basis).call(s.submission('升级前已成立候选'));
  db.exec('ALTER TABLE working_drafts DROP COLUMN source_inputs; ALTER TABLE edit_conflicts DROP COLUMN source_inputs');
  db.exec(dropStoryRouteSchema + 'DROP TABLE creation_issue_actions; DROP TABLE creation_issues; DROP TABLE creation_plan_executions; DROP TABLE creation_transfers; DROP TABLE creation_plan_bindings; DROP TABLE creation_plan_versions; DROP TABLE creation_requests; ');
  for(const table of ['revision_names','discussion_turns','discussion_threads','reused_media_receipts','reused_media_targets','edit_documents','local_audio_receipts','local_audio_targets','audio_receipts','audio_targets','audio_batches','video_receipts','video_targets','video_batches','local_image_receipts','local_image_targets','media_receipts','image_targets','image_batches','av_documents','shot_sources','shot_positions','execution_deliveries','execution_dispatch_events','execution_dispatches','production_authorizations','control_conflicts','control_records','execution_events','execution_artifacts','execution_attempts','execution_work_items','execution_runs'])db.exec(`DROP TABLE ${table}`);
  db.exec('PRAGMA user_version=8');const before=facts(directory),bytes=contentBytes(directory),old=join(s.root,'v8-backup');
  assert.equal(createBackup({root:s.root,projectId:s.projectId,destination:old}).schemaVersion,8);
  assert.deepEqual(facts(restoreBackup({backup:old,destination:join(s.root,'old-restore')}).projectDirectory),before);
  assert.deepEqual(s.query('agentCandidate',{candidateId:candidate.candidateId}).output.text,'升级前已成立候选');
  assert.equal(db.prepare('PRAGMA user_version').get().user_version,24);
  for(const [table,rows]of Object.entries(before))assert.deepEqual(facts(directory)[table],rows);
  assert.deepEqual(contentBytes(directory),bytes);
  // A fresh run fixture carries all P0/P1 draft/conflict/human/selection facts.
  const fresh=await executionFixture(t),r=fresh.start(),a=fresh.claim(r.workId);fresh.stage(a);
  const source=join(fresh.root,fresh.projectId),expected=facts(source),blobs=contentBytes(source),view=fresh.run(r.runId),backup=join(fresh.root,'v9-backup');
  assert.equal(createBackup({root:fresh.root,projectId:fresh.projectId,destination:backup}).schemaVersion,24);
  const restored=restoreBackup({backup,destination:join(fresh.root,'restored')});
  assert.deepEqual(facts(restored.projectDirectory),expected);assert.deepEqual(contentBytes(restored.projectDirectory),blobs);
  assert.deepEqual(new Core(join(fresh.root,'restored')).query({projectId:fresh.projectId,type:'executionRun',runId:r.runId}),view);
  assert.equal(facts(restored.projectDirectory).agent_candidates.length,0);
  const restoredHost=new Core(join(fresh.root,'restored')).executionHost(syntheticExecutionControl);
  assert.throws(()=>restoredHost.execute(fresh.command('completeExecutionAttempt',{attemptId:a.attemptId,workerId:a.workerId}),a.leaseKey),{code:'INVALID_EXECUTION_OWNERSHIP'});
  const backupDb=new DatabaseSync(join(backup,'metadata.sqlite'),{readOnly:true});
  assert.equal(backupDb.prepare('SELECT lease_key_hash FROM execution_attempts').get().lease_key_hash,'backup-disabled:attempt-'+a.attemptId);backupDb.close();
});

test('execution identical worker labels and visible IDs cannot reuse a claim without its private capability',async t=>{
  const s=await executionFixture(t),r=s.start(),a=s.claim(r.workId,'shared-label');
  const cmd=s.command('stageExecutionArtifact',{attemptId:a.attemptId,workerId:a.workerId,output:{schema:'text/v1',text:'unclaimed'},sources:s.sources});
  const unclaimed=await worker({root:s.root,command:cmd});
  assert.equal(unclaimed.exitCode,1);assert.equal(unclaimed.body.error,'INVALID_EXECUTION_OWNERSHIP');
  assert.throws(()=>s.host.execute(cmd,'0'.repeat(64)),{code:'INVALID_EXECUTION_OWNERSHIP'});
  const view=JSON.stringify(s.run(r.runId));assert.equal(view.includes(a.leaseKey),false);
  const db=open(s,t);
  for(const table of ['receipts','events','execution_events'])assert.equal(JSON.stringify(db.prepare(`SELECT * FROM ${table}`).all()).includes(a.leaseKey),false);
  s.stage(a);const done=s.complete(a);assert.equal(done.status,'succeeded');
  assert.throws(()=>new Core(s.root).executionHost(syntheticExecutionControl).execute(s.command('completeExecutionAttempt',{attemptId:a.attemptId,workerId:a.workerId})),{code:'INVALID_EXECUTION_OWNERSHIP'});
});

test('execution disk delay crossing lease expiry rolls back staged facts; explicit expiry reconciliation never redispatches',async t=>{
  const s=await executionFixture(t),r=s.start(),a=s.claim(r.workId,'slow',50),before=facts(join(s.root,s.projectId));
  const original=fs.fsyncSync;
  fs.fsyncSync=(...args)=>{Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,80);return original(...args);};syncBuiltinESMExports();
  try {assert.throws(()=>s.stage(a),{code:'STALE_EXECUTION_LEASE'});}finally {fs.fsyncSync=original;syncBuiltinESMExports();}
  assert.deepEqual(facts(join(s.root,s.projectId)),before);
  const reconciled=s.call('reconcileExecutionWork',{workId:r.workId});assert.equal(reconciled.status,'interrupted');
  assert.equal(s.run(r.runId).workItems[0].attempts.length,1);assert.equal(s.run(r.runId).workItems[0].attempts[0].artifact,null);
  assert.equal(s.call('reconcileExecutionWork',{workId:r.workId}).status,'interrupted');
  const backup=join(s.root,'reconciled-backup');assert.equal(createBackup({root:s.root,projectId:s.projectId,destination:backup}).schemaVersion,24);
});

test('execution backup rejects unrecorded failed and interrupted transitions',async t=>{
  for(const status of ['failed','interrupted']) {
    const s=await executionFixture(t),r=s.start(),a=s.claim(r.workId),db=open(s,t);
    db.prepare('UPDATE execution_attempts SET status=?,ended_at=?,error=? WHERE id=?').run(status,a.leaseUntil,'lease-expired',a.attemptId);
    db.prepare('UPDATE execution_work_items SET status=? WHERE id=?').run(status,r.workId);
    assert.throws(()=>createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'forged-terminal')}),{code:'EXECUTION_RELATION_MISMATCH'});
  }
});

test('execution new Attempt always gets a fresh capability even if caller supplies a previous lease key',async t=>{
  const s=await executionFixture(t),r=s.start(),a=s.claim(r.workId,'same-worker');
  s.call('failExecutionAttempt',{attemptId:a.attemptId,workerId:a.workerId,reason:'synthetic retry'});
  const cmd=s.command('claimExecutionWork',{workId:r.workId,workerId:a.workerId,leaseMs:30000});
  const b=s.host.execute(cmd,a.leaseKey);
  assert.equal(a.leaseKey===b.leaseKey,false);
  assert.throws(()=>s.host.execute(s.command('appendExecutionEvent',{attemptId:b.attemptId,workerId:b.workerId,message:'old key'}),a.leaseKey),{code:'INVALID_EXECUTION_OWNERSHIP'});
  assert.deepEqual(new Core(s.root).executionHost(syntheticExecutionControl).execute(cmd,b.leaseKey),b);
  s.stage(b);assert.equal(s.complete(b).status,'succeeded');
});

test('execution scheduler reconciles expired exhausted Attempt before refusing another attempt',async t=>{
  const s=await executionFixture(t);s.spec.maxAttempts=1;
  const r=s.start(),a=s.claim(r.workId,'lost-process',50);await delay(65);
  assert.throws(()=>runMockStep({core:s.core,host:s.host,projectId:s.projectId,runId:r.runId,workerId:'new-process'}),{code:'EXECUTION_BOUND_EXHAUSTED'});
  const work=s.run(r.runId).workItems[0];assert.equal(work.status,'interrupted');
  assert.equal(work.attempts.length,1);assert.equal(work.attempts[0].attemptId,a.attemptId);
  assert.equal(facts(join(s.root,s.projectId)).agent_candidates.length,0);
  assert.equal(createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'exhausted-backup')}).schemaVersion,24);
});

test('execution backup rejects false success, wrong provenance and broken event or artifact relationships',async t=>{
  const s=await executionFixture(t),r=s.start(),a=s.claim(r.workId);s.stage(a);s.complete(a);const db=open(s,t);
  const backup=()=>createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,newId())});
  const row=db.prepare('SELECT * FROM execution_artifacts').get();
  const trigger=db.prepare("SELECT sql FROM sqlite_master WHERE name='immutable_execution_artifacts'").get().sql;
  db.exec('DROP TRIGGER immutable_execution_artifacts');db.prepare('UPDATE execution_artifacts SET content_hash=?').run('0'.repeat(64));db.exec(trigger);
  assert.throws(backup,{code:'EXECUTION_RELATION_MISMATCH'});
  db.exec('DROP TRIGGER immutable_execution_artifacts');db.prepare('UPDATE execution_artifacts SET content_hash=?').run(row.content_hash);db.exec(trigger);
  db.exec("UPDATE execution_runs SET status='completed'");assert.throws(backup,{code:'EXECUTION_RELATION_MISMATCH'});db.exec("UPDATE execution_runs SET status='open'");
  const et=db.prepare("SELECT sql FROM sqlite_master WHERE name='immutable_execution_events'").get().sql;
  const er=db.prepare('SELECT * FROM execution_events LIMIT 1').get(),p=JSON.parse(er.payload);p.result.status='succeeded';
  db.exec('DROP TRIGGER immutable_execution_events');db.prepare('UPDATE execution_events SET payload=? WHERE sequence=?').run(canonical(p),er.sequence);db.exec(et);
  assert.throws(backup,{code:'EXECUTION_RELATION_MISMATCH'});
});

test('execution trusted control validates persistent historical run scope as well as synthetic scope',async t=>{
  const {controlledFixture}=await import('./control-fixture.mjs'),{validateExecutionFacts}=await import('../src/execution.mjs');
  const s=controlledFixture(t),r=s.start();s.claim(r);
  const db=new DatabaseSync(join(s.root,s.projectId,'metadata.sqlite'),{readOnly:true});
  const rows=Object.fromEntries(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(({name})=>[name,db.prepare(`SELECT * FROM "${name}"`).all()]));db.close();
  assert.doesNotThrow(()=>validateExecutionFacts(rows,s.projectId));
  const other=newId();
  for(const a of rows.execution_attempts){const b=JSON.parse(a.basis);b.scope.runId=other;a.basis=canonical(b);}
  for(const e of rows.execution_events){const p=JSON.parse(e.payload);p.basis.scope.runId=other;e.payload=canonical(p);}
  assert.throws(()=>validateExecutionFacts(rows,s.projectId),{code:'EXECUTION_SCOPE_MISMATCH'});
});
