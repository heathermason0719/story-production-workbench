import test from 'node:test';
import assert from 'node:assert/strict';
import { controlledFixture } from './control-fixture.mjs';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { facts } from './p0d-support.mjs';
import { createBackup } from '../src/backup.mjs';

// Durable observation intentionally precedes the candidate transaction. Any
// failure below must roll back all candidate/revision/head/quota settlement.
for(const table of ['revisions','agent_candidates','execution_deliveries','receipts','events'])test('controlled candidate rollback at '+table,t=>{
  const s=controlledFixture(t),r=s.start(),a=s.claim(r);s.submit(a);s.call('observeControlledResult',s.result(a));
  const dir=join(s.root,s.projectId),db=new DatabaseSync(join(dir,'metadata.sqlite'));
  db.exec(`CREATE TRIGGER injection BEFORE INSERT ON ${table} BEGIN SELECT RAISE(ABORT,'controlled fault'); END;`);db.close();
  const before=facts(dir);assert.throws(()=>s.call('receiveControlledResult',s.result(a)),/controlled fault/);assert.deepEqual(facts(dir),before);
  const repaired=new DatabaseSync(join(dir,'metadata.sqlite'));repaired.exec('DROP TRIGGER injection');repaired.close();
  assert.equal(s.call('receiveControlledResult',s.result(a)).status,'succeeded');
});
test('control command and cancellation intents roll back together on event failure',t=>{
  const s=controlledFixture(t),r=s.start(),a=s.claim(r);s.submit(a);const dir=join(s.root,s.projectId),db=new DatabaseSync(join(dir,'metadata.sqlite'));
  db.exec("CREATE TRIGGER injection BEFORE INSERT ON events BEGIN SELECT RAISE(ABORT,'control event failed'); END;");db.close();
  const before=facts(dir);assert.throws(()=>s.override(),/control event failed/);assert.deepEqual(facts(dir),before);assert.equal(s.effective().allowed,true);
});
test('backup rejects drifted controlled status rather than interpreting unknown as retryable failure',t=>{
  const s=controlledFixture(t),r=s.start(),a=s.claim(r);s.submit(a);const db=new DatabaseSync(join(s.root,s.projectId,'metadata.sqlite'));
  db.prepare("UPDATE execution_dispatches SET status='failed',settled_at=? WHERE attempt_id=?").run(Date.now(),a.attemptId);db.close();
  assert.throws(()=>createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'invalid')}),{code:'CONTROLLED_EXECUTION_RELATION_MISMATCH'});
});
test('legacy synthetic failure reason beginning controlled remains valid backup history',async t=>{
 const {executionFixture}=await import('./execution-fixture.mjs');const s=await executionFixture(t),r=s.start(),a=s.claim(r.workId);
 s.call('failExecutionAttempt',{attemptId:a.attemptId,workerId:a.workerId,reason:'controlled-worker-failed'});
 assert.equal(createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'legacy-reason')}).schemaVersion,10);
});
