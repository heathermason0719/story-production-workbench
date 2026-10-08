import test from 'node:test';
import { assert } from './support.mjs';
import { videoFixture } from './video-fixture.mjs';
import { facts } from './p0d-support.mjs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { createBackup } from '../src/backup.mjs';

test('video content write fsync rename and observation transaction faults never publish partial success',async t=>{
 const s=await videoFixture(t),one=s.prepare(),host=s.core.controlledExecutionHost(s.policy),workerId='video-fault';
 const a=host.execute(s.command('claimExecutionWork',{workId:one.workId,workerId,leaseMs:180000}));let handle;
 host.submit(s.command('admitControlledSubmission',{attemptId:a.attemptId,workerId}),a.leaseKey,input=>{handle=s.adapter.launch(s.adapter.prepare(input));return {processId:handle.processId};});
 const observed=await handle.completion,run=s.query('executionRun',{runId:one.runId}),payload={attemptId:a.attemptId,workerId,output:observed.output,sources:run.workItems[0].sources,usage:observed.usage,provenance:observed.provenance};
 const command=s.command('observeControlledResult',payload),directory=join(s.root,s.projectId);
 for(const method of ['writeFileSync','fsyncSync','renameSync']){
  const before=facts(directory),original=fs[method],open=fs.openSync,close=fs.closeSync,fds=new Set();
  fs.openSync=(path,...args)=>{const fd=open(path,...args);if(String(path).includes('/blobs'))fds.add(fd);return fd;};
  fs.closeSync=(fd,...args)=>{fds.delete(fd);return close(fd,...args);};
  fs[method]=(...args)=>{if(method==='fsyncSync'?fds.has(args[0]):String(args[0]).includes('/blobs/'))throw Error('synthetic-video-file-failure');return original(...args);};
  syncBuiltinESMExports();
  try{assert.throws(()=>host.observeMedia(command,observed.bytes),/synthetic-video-file-failure/);}
  finally{fs[method]=original;fs.openSync=open;fs.closeSync=close;syncBuiltinESMExports();}
  assert.deepEqual(facts(directory),before);
 }
 const db=new DatabaseSync(join(directory,'metadata.sqlite'));
 try{for(const table of ['video_receipts','execution_dispatch_events','receipts','events']){
  const before=facts(directory);db.exec(`CREATE TRIGGER video_failure BEFORE INSERT ON ${table} BEGIN SELECT RAISE(ABORT,'synthetic-video-observation-failure'); END;`);
  assert.throws(()=>host.observeMedia(command,observed.bytes),/synthetic-video-observation-failure/);
  assert.deepEqual(facts(directory),before);db.exec('DROP TRIGGER video_failure');
 }}finally{db.close();}
 assert.equal(s.query('videoTarget',{objectId:s.batch.targets[0].objectId}).receipts.length,0);
 host.observeMedia(command,observed.bytes);
 assert.equal(host.execute(s.command('receiveControlledResult',payload),a.leaseKey).status,'succeeded');
 assert.equal(s.adapter.ledger()[0].submissions,1);
 createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'after-media-faults')});
});
