import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync,writeFileSync,unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { spawn } from 'node:child_process';
import { finalizeCosyWav,originalCosyWav } from '../src/cosy-wav.mjs';
import { inspectAudio } from '../src/audio-codec.mjs';
import { bailianCosyAdapter } from '../src/bailian-cosy-adapter.mjs';
import { bailianFixture,fakeSocket,probeWorkspace } from './bailian-fixture.mjs';
import { createBackup,restoreBackup } from '../src/backup.mjs';
import { Core,newId } from '../src/core.mjs';
import { hash } from '../src/contracts.mjs';

export function streamingWav(){
 const b=Buffer.alloc(44+512*2);b.write('RIFF');b.writeUInt32LE(0x7fffffbf,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(22050,24);b.writeUInt32LE(44100,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(0x7fffff9b,40);for(let i=44;i<b.length;i+=2)b.writeInt16LE(i%200-100,i);return b;
}
test('Cosy completed stream changes only the two observed length words and preserves all PCM',()=>{
 const b=streamingWav(),before=Buffer.from(b);assert.throws(()=>inspectAudio(b),{code:'INVALID_AUDIO_BYTES'});
 const r=finalizeCosyWav(b,{completed:true});assert.equal(r.actual.sampleFrames,512);assert.equal(r.actual.sampleRate,22050);assert.equal(r.actual.channels,1);
 assert.deepEqual(b,before);assert.deepEqual(r.bytes.subarray(44),b.subarray(44));assert.equal(r.packaging.originalContentHash,hash(b));assert.deepEqual(originalCosyWav(r.bytes,r.packaging),b);
 assert.equal(r.bytes.readUInt32LE(4),b.length-8);assert.equal(r.bytes.readUInt32LE(40),b.length-44);
 assert.deepEqual(r.bytes.subarray(8,40),b.subarray(8,40));assert.equal(finalizeCosyWav(r.bytes,{completed:true}).packaging,null);
});
for(const mode of ['unfinished','odd','empty','one-sentinel','other-sentinel','fmt-size','stereo','sample-rate','byte-rate','codec','oversize','duration'])test('stream packaging rejects '+mode,()=>{
 let b=streamingWav(),options={completed:true};
 if(mode==='unfinished')options.completed=false;if(mode==='odd')b=b.subarray(0,-1);if(mode==='empty')b=b.subarray(0,44);
 if(mode==='one-sentinel')b.writeUInt32LE(b.length-8,4);if(mode==='other-sentinel')b.writeUInt32LE(0xffffffff,40);if(mode==='fmt-size')b.writeUInt32LE(18,16);
 if(mode==='stereo')b.writeUInt16LE(2,22);if(mode==='sample-rate')b.writeUInt32LE(24000,24);if(mode==='byte-rate')b.writeUInt32LE(1,28);if(mode==='codec')b.writeUInt16LE(3,20);
 if(mode==='oversize')options.maxBytes=50;if(mode==='duration')options.maxDurationMs=1;
 assert.throws(()=>finalizeCosyWav(b,options));
});
for(const serial of [false,true])test('completed Cosy packaging retains original, candidate provenance and independent review through backup '+serial,async t=>{
 const s=await bailianFixture(t,'audio',serial),run=s.prepare(),original=streamingWav(),fake=fakeSocket(original),artifacts=[];
 const result=await s.run(run.workId,s.policy,bailianCosyAdapter({workspaceId:probeWorkspace,getApiKey:()=> 'synthetic-only',transport:fake.transport,onArtifact:a=>artifacts.push(a)}));
 assert.equal(result.received.status,'succeeded');assert.equal(fake.connections,1);assert.equal(artifacts.length,2);
 const target=s.query('audioTarget',{objectId:s.batch.targets[0].objectId}),m=target.receipts[0];
 assert.equal(target.candidates.length,1);assert.equal(target.reviews.length,0);assert.equal(target.state.selection,null);
 assert.equal(m.packaging.originalContentHash,hash(original));assert.equal(m.remoteId,result.attempt);assert.deepEqual(m.voice,target.request.cue.voice);
 const directory=join(s.root,s.projectId);assert.deepEqual(readFileSync(join(directory,'blobs',m.packaging.originalContentHash)),original);
 const backup=join(s.root,'backup');const summary=createBackup({root:s.root,projectId:s.projectId,destination:backup});
 assert.equal(summary.blobs.find(b=>b.sha256===hash(original)).kind,'referenced');
 const restored=join(s.root,'restored');restoreBackup({backup,destination:restored});assert.deepEqual(new Core(restored).query({projectId:s.projectId,type:'audioBytes',attemptId:result.attempt}),s.query('audioBytes',{attemptId:result.attempt}));
 // Without the original blob, a normal receive/read or backup must not pass.
 unlinkSync(join(directory,'blobs',hash(original)));assert.throws(()=>s.query('audioBytes',{attemptId:result.attempt}),{code:'MISSING_CONTENT'});assert.throws(()=>createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'missing-backup')}),{code:'MISSING_BACKUP_CONTENT'});
});
for(const mode of ['disconnect','failure','timeout'])test('unfinished streaming sentinel bytes do not become a candidate '+mode,async t=>{
 const s=await bailianFixture(t,'audio'),run=s.prepare(),fake=fakeSocket(streamingWav(),{mode});
 const r=await s.run(run.workId,s.policy,bailianCosyAdapter({workspaceId:probeWorkspace,getApiKey:()=> 'synthetic-only',transport:fake.transport,timeoutMs:100}));
 assert.notEqual(r.received.status,'succeeded');assert.equal(s.query('audioTarget',{objectId:s.batch.targets[0].objectId}).candidates.length,0);
});
for(const mode of ['no-finished','wrong-original-hash','changed-pcm','omitted-packaging','receipt-failure','event-failure'])test('trusted reception verifies packaging evidence and rolls back '+mode,async t=>{
 const s=await bailianFixture(t,'audio'),run=s.prepare(),fake=fakeSocket(streamingWav());let saved,claim;
 const native=bailianCosyAdapter({workspaceId:probeWorkspace,getApiKey:()=> 'synthetic-only',transport:fake.transport});
 const adapter={prepare:native.prepare,launch:(p,o)=>{
  const h=native.launch(p,{onEvent:e=>{if(mode==='no-finished'&&e.bailian?.stage==='task-finished')return;o.onEvent(e);}});
  return {...h,completion:h.completion.then(r=>{saved=r;if(mode==='omitted-packaging'){const m=JSON.parse(r.output.text);delete m.packaging;r.output.text=JSON.stringify(m);}if(mode==='wrong-original-hash'){const m=JSON.parse(r.output.text);m.packaging.originalContentHash='0'.repeat(64);r.output.text=JSON.stringify(m);}if(mode==='changed-pcm'){r.bytes=Buffer.from(r.bytes);r.bytes[50]^=1;const m=JSON.parse(r.output.text);m.contentHash=hash(r.bytes);r.output.text=JSON.stringify(m);}return r;})};
 }};
 const db=new DatabaseSync(join(s.root,s.projectId,'metadata.sqlite'));
 const fault=mode.endsWith('-failure');if(fault)db.exec(`CREATE TRIGGER packaging_failure BEFORE INSERT ON ${mode==='receipt-failure'?'audio_receipts':'execution_dispatch_events'} ${mode==='event-failure'?"WHEN NEW.kind='observeControlledResult'":''} BEGIN SELECT RAISE(ABORT,'packaging-rollback'); END;`);
 try{const call=()=>s.run(run.workId,s.policy,adapter,{onClaim:a=>claim=a});if(fault)await assert.rejects(call,/packaging-rollback/);else if(mode==='no-finished')await assert.rejects(call,/MEDIA_STREAM_COMPLETION_REQUIRED/);else await call();
  const target=s.query('audioTarget',{objectId:s.batch.targets[0].objectId});assert.equal(target.candidates.length,0);assert.equal(target.receipts.length,0);assert.equal(target.state.selection,null);
  if(fault){db.exec('DROP TRIGGER packaging_failure');const attempt=s.query('executionRun',{runId:run.runId}).workItems[0].attempts[0],host=s.core.controlledExecutionHost(s.policy),payload={attemptId:claim.attemptId,workerId:attempt.workerId,output:saved.output,usage:null,provenance:saved.provenance,sources:s.query('executionRun',{runId:run.runId}).workItems[0].sources};
   const command={projectId:s.projectId,commandId:newId(),type:'observeControlledResult',expectedVersion:null,payload};host.observeMedia(command,saved.bytes);host.observeMedia(command,saved.bytes);const received=host.execute({...command,commandId:newId(),type:'receiveControlledResult'});assert.equal(received.late,true);assert.equal(s.query('audioTarget',{objectId:target.objectId}).candidates.length,0);createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'recovered-backup')});
  }
 }finally{db.close();}
});

test('eight independent packaging observation replays retain one candidate and both hashes',async t=>{
 const s=await bailianFixture(t,'audio'),run=s.prepare(),fake=fakeSocket(streamingWav());
 const r=await s.run(run.workId,s.policy,bailianCosyAdapter({workspaceId:probeWorkspace,getApiKey:()=> 'synthetic-only',transport:fake.transport}));
 const attempt=s.query('executionRun',{runId:run.runId}).workItems[0].attempts[0],p={root:s.root,policy:s.policy,bytes:r.observed.bytes.toString('base64'),command:{projectId:s.projectId,commandId:newId(),type:'observeControlledResult',expectedVersion:null,payload:attempt.runtime.observation}};
 const worker=()=>new Promise((resolve,reject)=>{const child=spawn(process.execPath,[new URL('./cosy-wav-worker.mjs',import.meta.url).pathname],{env:{PATH:process.env.PATH}});let text='';child.stdout.on('data',b=>text+=b);child.stderr.resume();child.on('error',reject);child.on('close',status=>resolve({status,body:JSON.parse(text)}));child.stdin.end(JSON.stringify(p));});
 const replies=await Promise.all(Array.from({length:8},worker));assert.ok(replies.every(x=>x.status===0&&x.body.ok));
 const target=s.query('audioTarget',{objectId:s.batch.targets[0].objectId});assert.equal(target.receipts.length,1);assert.equal(target.candidates.length,1);assert.equal(target.reviews.length,0);assert.equal(target.state.selection,null);assert.equal(fake.connections,1);
 createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'parallel-backup')});
});
