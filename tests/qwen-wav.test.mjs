import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync,unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { Core,newId } from '../src/core.mjs';
import { hash } from '../src/contracts.mjs';
import { inspectAudio } from '../src/audio-codec.mjs';
import { finalizeQwenWav,originalQwenWav } from '../src/qwen-wav.mjs';
import { originalCosyWav } from '../src/cosy-wav.mjs';
import { requireQwenCompletion } from '../src/qwen-speech-contract.mjs';
import { bailianQwenSpeech } from '../src/bailian-qwen-speech.mjs';
import { createBackup,restoreBackup } from '../src/backup.mjs';
import { qwenFixture,qwenTransport,qwenWorkspace,qwenPlaceholderWav } from './qwen-speech-fixture.mjs';
const auth={workspaceId:qwenWorkspace,getApiKey:()=> 'offline-only'};
test('Qwen two-word packaging is invertible and keeps its own provider identity',()=>{
 const raw=qwenPlaceholderWav(),before=Buffer.from(raw);assert.throws(()=>inspectAudio(raw),{code:'INVALID_AUDIO_BYTES'});
 const r=finalizeQwenWav(raw,{completed:true});assert.deepEqual(raw,before);assert.equal(r.packaging.schema,'qwen-tts-wav-lengths/v1');
 assert.equal(r.packaging.originalContentHash,hash(raw));assert.equal(r.packaging.pcmContentHash,hash(raw.subarray(44)));assert.deepEqual(originalQwenWav(r.bytes,r.packaging),raw);
 assert.deepEqual(r.bytes.subarray(44),raw.subarray(44));assert.deepEqual(r.bytes.subarray(8,40),raw.subarray(8,40));assert.equal(finalizeQwenWav(r.bytes,{completed:true}).packaging,null);
 assert.throws(()=>originalCosyWav(r.bytes,r.packaging),{code:'INVALID_MEDIA_PACKAGING'});
});
for(const mode of ['unfinished','odd','empty','one-sentinel','other-sentinel','fmt-size','stereo','sample-rate','byte-rate','block-align','codec','oversize','duration','data-id'])test('Qwen placeholder rejects '+mode,()=>{
 let b=qwenPlaceholderWav(),o={completed:true};if(mode==='unfinished')o.completed=false;if(mode==='odd')b=b.subarray(0,-1);if(mode==='empty')b=b.subarray(0,44);
 if(mode==='one-sentinel')b.writeUInt32LE(b.length-8,4);if(mode==='other-sentinel')b.writeUInt32LE(0x7fffff9a,40);if(mode==='fmt-size')b.writeUInt32LE(18,16);
 if(mode==='stereo')b.writeUInt16LE(2,22);if(mode==='sample-rate')b.writeUInt32LE(24000,24);if(mode==='byte-rate')b.writeUInt32LE(1,28);if(mode==='block-align')b.writeUInt16LE(4,32);
 if(mode==='codec')b.writeUInt16LE(3,20);if(mode==='oversize')o.maxBytes=50;if(mode==='duration')o.maxDurationMs=1;if(mode==='data-id')b.write('JUNK',36);
 assert.throws(()=>finalizeQwenWav(b,o));
});
for(const serial of [false,true])test('Qwen raw and derived candidate remains unapproved through backup '+serial,async t=>{
 const s=await qwenFixture(t,serial),run=s.prepare(),raw=qwenPlaceholderWav(),calls=[],artifacts=[];
 const r=await s.run(run.workId,s.policy,bailianQwenSpeech({...auth,transport:qwenTransport({bytes:raw,calls}),onArtifact:a=>artifacts.push(a)}));
 assert.equal(r.received.status,'succeeded');assert.equal(calls.filter(c=>c.method==='POST').length,1);assert.equal(artifacts.length,2);assert.deepEqual(artifacts[0].bytes,raw);assert.equal(artifacts[1].transformation,'qwen-tts-wav-lengths/v1');
 const target=s.query('audioTarget',{objectId:s.batch.targets[0].objectId}),m=target.receipts[0];assert.equal(target.candidates.length,1);assert.equal(target.reviews.length,0);assert.equal(target.state.selection,null);
 assert.equal(m.remoteId,'qwen-request');assert.equal(m.voice.revisionId,s.systemVoice.revisionId);assert.equal(m.packaging.originalContentHash,hash(raw));
 const events=s.query('executionRun',{runId:run.runId}).workItems[0].attempts[0].runtime.events;requireQwenCompletion(events,m);
 const directory=join(s.root,s.projectId);assert.deepEqual(readFileSync(join(directory,'blobs',hash(raw))),raw);
 createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'backup')});restoreBackup({backup:join(s.root,'backup'),destination:join(s.root,'restored')});
 const core=new Core(join(s.root,'restored'));assert.deepEqual(core.query({projectId:s.projectId,type:'audioBytes',attemptId:r.attempt}),s.query('audioBytes',{attemptId:r.attempt}));
 unlinkSync(join(s.root,'restored',s.projectId,'blobs',hash(raw)));assert.throws(()=>core.query({projectId:s.projectId,type:'audioBytes',attemptId:r.attempt}),{code:'MISSING_CONTENT'});
 assert.throws(()=>createBackup({root:join(s.root,'restored'),projectId:s.projectId,destination:join(s.root,'missing-source')}),{code:'MISSING_BACKUP_CONTENT'});
 // Synthetic review only: ordinary entry cannot sign a human decision.
 assert.throws(()=>s.core.execute(s.command('adoptRevision',{branchId:s.branch,objectId:target.objectId,revisionId:r.received.revisionId,expectedSelection:0,baseline:'current',reason:'unsigned'})));
 await s.adopt(target.objectId,r.received.revisionId);createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'reviewed')});restoreBackup({backup:join(s.root,'reviewed'),destination:join(s.root,'review-restored')});
 assert.equal(new Core(join(s.root,'review-restored')).query({projectId:s.projectId,type:'audioTarget',objectId:target.objectId}).state.selection,r.received.revisionId);
 // Historical codec failure after full download is compatible only with this
 // verified packaging; all actual failure/stop evidence still closes the gate.
 const error=code=>({payload:{event:{type:'bailian.qwen-speech',message:JSON.stringify({path:'qwen-speech',taskId:m.requestId,stage:'transport-error',code})}}});
 requireQwenCompletion([...events,error('INVALID_AUDIO_BYTES')],m);
 for(const code of ['TIMEOUT','UNCONFIRMED'])assert.throws(()=>requireQwenCompletion([...events,error(code)],m),{code:'MEDIA_HTTP_COMPLETION_REQUIRED'});
 assert.throws(()=>requireQwenCompletion([error('INVALID_AUDIO_BYTES'),...events],m),{code:'MEDIA_HTTP_COMPLETION_REQUIRED'});
 assert.throws(()=>requireQwenCompletion([...events,error('INVALID_AUDIO_BYTES'),error('INVALID_AUDIO_BYTES')],m),{code:'MEDIA_HTTP_COMPLETION_REQUIRED'});
});
for(const mode of ['no-http','no-complete','wrong-source','changed-pcm','changed-length','omitted-packaging','cosy-schema','receipt-failure','event-failure'])test('Qwen packaging provenance or transaction fault '+mode,async t=>{
 const s=await qwenFixture(t),run=s.prepare(),native=bailianQwenSpeech({...auth,transport:qwenTransport({bytes:qwenPlaceholderWav()})});let saved,claim;
 const adapter={...native,launch(p,c){const h=native.launch(p,{onEvent:e=>{if(e.bailian.stage===(mode==='no-http'?'http-response':mode==='no-complete'?'response-complete':'-'))return;c.onEvent(e);}});return {...h,completion:h.completion.then(r=>{
  saved=r;const m=JSON.parse(r.output.text);if(mode==='wrong-source')m.packaging.originalContentHash='0'.repeat(64);if(mode==='changed-pcm'){r.bytes=Buffer.from(r.bytes);r.bytes[50]^=1;m.contentHash=hash(r.bytes);}if(mode==='changed-length')m.packaging.originalByteLength+=2;if(mode==='omitted-packaging')delete m.packaging;if(mode==='cosy-schema')m.packaging.schema='cosyvoice-wav-lengths/v1';r.output.text=JSON.stringify(m);return r;
 })};}};
 const db=new DatabaseSync(join(s.root,s.projectId,'metadata.sqlite')),fault=mode.endsWith('-failure');if(fault)db.exec(`CREATE TRIGGER qwen_pack_fault BEFORE INSERT ON ${mode==='receipt-failure'?'audio_receipts':'execution_dispatch_events'} ${mode==='event-failure'?"WHEN NEW.kind='observeControlledResult'":''} BEGIN SELECT RAISE(ABORT,'qwen-pack-rollback'); END;`);
 try{
  const call=()=>s.run(run.workId,s.policy,adapter,{onClaim:a=>claim=a});if(fault)await assert.rejects(call,/qwen-pack-rollback/);else if(mode.startsWith('no-'))await assert.rejects(call,{code:'MEDIA_HTTP_COMPLETION_REQUIRED'});else await call();
  const target=s.query('audioTarget',{objectId:s.batch.targets[0].objectId});assert.equal(target.receipts.length,0);assert.equal(target.candidates.length,0);assert.equal(target.state.selection,null);
  if(fault){db.exec('DROP TRIGGER qwen_pack_fault');const work=s.query('executionRun',{runId:run.runId}).workItems[0],attempt=work.attempts[0],host=s.core.controlledExecutionHost(s.policy),command=s.command('observeControlledResult',{attemptId:claim.attemptId,workerId:attempt.workerId,output:saved.output,usage:null,provenance:saved.provenance,sources:work.sources});
   host.observeMedia(command,saved.bytes);host.observeMedia(command,saved.bytes);assert.equal(host.execute({...command,commandId:newId(),type:'receiveControlledResult'}).late,true);createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'fault-recovered')});
  }
 }finally{db.close();}
});
test('eight Qwen packaging replays use the existing observation worker and preserve both hashes',async t=>{
 const s=await qwenFixture(t),run=s.prepare(),calls=[];const r=await s.run(run.workId,s.policy,bailianQwenSpeech({...auth,transport:qwenTransport({bytes:qwenPlaceholderWav(),calls})}));
 const attempt=s.query('executionRun',{runId:run.runId}).workItems[0].attempts[0],p={root:s.root,policy:s.policy,bytes:r.observed.bytes.toString('base64'),command:s.command('observeControlledResult',attempt.runtime.observation)};
 const worker=()=>new Promise((resolve,reject)=>{const c=spawn(process.execPath,[new URL('./cosy-wav-worker.mjs',import.meta.url).pathname],{env:{PATH:process.env.PATH}});let out='',err='';c.stdout.on('data',b=>out+=b);c.stderr.on('data',b=>err+=b);c.on('error',reject);c.on('close',status=>resolve({status,out,err}));c.stdin.end(JSON.stringify(p));});
 const replies=await Promise.all(Array.from({length:8},worker));for(const r of replies){assert.equal(r.status,0,r.err);assert.equal(JSON.parse(r.out).ok,true);}
 const target=s.query('audioTarget',{objectId:s.batch.targets[0].objectId});assert.equal(target.receipts.length,1);assert.equal(target.candidates.length,1);assert.equal(target.reviews.length,0);assert.equal(target.state.selection,null);assert.equal(calls.filter(c=>c.method==='POST').length,1);
 createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'parallel-backup')});
});
