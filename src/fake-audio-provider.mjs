import { lstatSync,chmodSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { canonical,hash,fail } from './contracts.mjs';
import { syntheticSpeech,inspectAudio } from './audio-codec.mjs';
import { audioCueIdentity } from './audio.mjs';
import { audioPlacement } from './audio-basis.mjs';
import { prepareAudioSubmission } from './audio-runner.mjs';

export const fakeAudioConfig=Object.freeze({provider:'fake-audio',adapterVersion:'1',model:'system-speech-fixture',parameters:{voice:'Tingting',rate:160,variation:10,sampleRate:22050,channels:1,outputFormat:'wav'},maxBytes:4*1024*1024,maxDurationMs:30000});
// This database is a synthetic supplier's call ledger, not workbench state.
// Reopen/query it independently to simulate an external service surviving a
// crashed worker. It is never read by Core or used as task authority.
export function fakeAudioProvider(path,{mode='normal',delayMs=0,onSubmit=()=>{}}={}){
  const open=()=>{for(const suffix of ['', '-wal','-shm','-journal']){try{const stat=lstatSync(path+suffix);if(stat.isSymbolicLink()||!stat.isFile())fail('UNSAFE_STORAGE_PATH');}catch(e){if(e.code!=='ENOENT')throw e;}}const db=new DatabaseSync(path);chmodSync(path,0o600);db.exec('PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS calls(request_id TEXT PRIMARY KEY, request_hash TEXT NOT NULL, remote_id TEXT NOT NULL, request TEXT NOT NULL, bytes BLOB NOT NULL, rendering TEXT NOT NULL, submissions INTEGER NOT NULL) STRICT;');return db;};
  open().close();
  const rendering=(r,db)=>({voice:r.request.config.parameters.voice,rate:r.request.config.parameters.rate+((db.prepare("SELECT count(*) AS n FROM calls WHERE json_extract(request,'$.requestHash')=?").get(r.requestHash).n%2)*2-1)*r.request.config.parameters.variation});
  const result=row=>{const r=JSON.parse(row.request),bytes=Buffer.from(row.bytes),m={schema:'audio-result/v1',requestHash:r.requestHash,requestId:row.request_id,remoteId:row.remote_id,contentHash:hash(bytes),...inspectAudio(bytes),provider:r.request.config.provider,model:r.request.config.model,adapterVersion:r.request.config.adapterVersion,cueIdentity:audioCueIdentity(r.request),voice:r.request.cue.voice,spokenTextHash:hash(r.request.cue.source.text),rendering:JSON.parse(row.rendering),placement:audioPlacement(r.request,inspectAudio(bytes))};return {status:'succeeded',output:{schema:'text/v1',text:canonical(m)},bytes,usage:null,provenance:{executorId:m.provider,model:m.model,adapterVersion:m.adapterVersion,cliVersion:m.adapterVersion,sessionId:m.remoteId}};};
  return {
    prepare:input=>prepareAudioSubmission(input,{id:'fake-audio',version:'1',model:'system-speech-fixture'}),
    launch:(input)=>{
      const db=open();let row;
      try{db.exec('BEGIN IMMEDIATE');row=db.prepare('SELECT * FROM calls WHERE request_id=?').get(input.requestId);if(row){if(row.request_hash!==hash(canonical(input)))fail('FAKE_REQUEST_CONFLICT');db.prepare('UPDATE calls SET submissions=submissions+1 WHERE request_id=?').run(input.requestId);}else{const p=input.request.config.parameters,bytes=syntheticSpeech({text:input.request.cue.source.text,...rendering(input,db),sampleRate:p.sampleRate});db.prepare('INSERT INTO calls VALUES (?,?,?,?,?,?,1)').run(input.requestId,hash(canonical(input)),'fake-'+input.requestId,canonical(input),bytes,canonical(rendering(input,db)));}row=db.prepare('SELECT * FROM calls WHERE request_id=?').get(input.requestId);db.exec('COMMIT');}finally{db.close();}
      onSubmit(input);
      if(mode==='throw-after-accept')throw Object.assign(new Error('synthetic accepted response lost'),{code:'FAKE_RESPONSE_LOST'});
      let resolve;const completion=new Promise(r=>resolve=r),timer=setTimeout(()=>resolve(mode==='failed'?{status:'failed',output:null,usage:null,diagnostic:'FAKE_FAILURE'}:mode==='lost-response'?{status:'unknown',output:null,usage:null,diagnostic:'FAKE_RESPONSE_LOST'}:result(row)),delayMs);
      return {processId:process.pid,completion,cancel:()=>{if(mode==='late')return;clearTimeout(timer);resolve({status:'unknown',output:null,usage:null,diagnostic:'FAKE_CANCEL_UNCONFIRMED'});}};
    },
    query:({requestId})=>{const db=open();try{const row=db.prepare('SELECT * FROM calls WHERE request_id=?').get(requestId);return mode==='unknown'||!row?{status:'unknown'}:result(row);}finally{db.close();}},
    ledger:()=>{const db=open();try{return db.prepare('SELECT request_id,remote_id,submissions FROM calls ORDER BY request_id').all();}finally{db.close();}}
  };
}
