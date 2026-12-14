import { lstatSync,chmodSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { canonical,hash,fail } from './contracts.mjs';
import { syntheticPNG,inspectPNG } from './image-codec.mjs';
import { prepareImageSubmission } from './image-runner.mjs';

export const fakeImageConfig=Object.freeze({provider:'fake-image',adapterVersion:'1',model:'synthetic-png',parameters:{width:32,height:32,seed:1,quality:'low',background:'opaque',outputFormat:'png'},maxBytes:1024*1024});
// This database is a synthetic supplier's call ledger, not workbench state.
// Reopen/query it independently to simulate an external service surviving a
// crashed worker. It is never read by Core or used as task authority.
export function fakeImageProvider(path,{mode='normal',delayMs=0,onSubmit=()=>{},fixtureSeed}={}){
  const open=()=>{for(const suffix of ['', '-wal','-shm','-journal']){try{const stat=lstatSync(path+suffix);if(stat.isSymbolicLink()||!stat.isFile())fail('UNSAFE_STORAGE_PATH');}catch(e){if(e.code!=='ENOENT')throw e;}}const db=new DatabaseSync(path);chmodSync(path,0o600);db.exec('PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS calls(request_id TEXT PRIMARY KEY, request_hash TEXT NOT NULL, remote_id TEXT NOT NULL, request TEXT NOT NULL, bytes BLOB NOT NULL, submissions INTEGER NOT NULL) STRICT;');return db;};
  open().close();
  const result=row=>{const r=JSON.parse(row.request),bytes=Buffer.from(row.bytes),m={schema:'image-result/v1',requestHash:r.requestHash,requestId:row.request_id,remoteId:row.remote_id,contentHash:hash(bytes),...inspectPNG(bytes),provider:r.request.config.provider,model:r.request.config.model,adapterVersion:r.request.config.adapterVersion};return {status:'succeeded',output:{schema:'text/v1',text:canonical(m)},bytes,usage:null,provenance:{executorId:m.provider,model:m.model,adapterVersion:m.adapterVersion,cliVersion:m.adapterVersion,sessionId:m.remoteId}};};
  return {
    prepare:input=>prepareImageSubmission(input,{id:'fake-image',version:'1',model:'synthetic-png'}),
    launch:(input)=>{
      const db=open();let row;
      try{db.exec('BEGIN IMMEDIATE');row=db.prepare('SELECT * FROM calls WHERE request_id=?').get(input.requestId);if(row){if(row.request_hash!==hash(canonical(input)))fail('FAKE_REQUEST_CONFLICT');db.prepare('UPDATE calls SET submissions=submissions+1 WHERE request_id=?').run(input.requestId);}else{
        const p=input.request.config.parameters;
        const seed=fixtureSeed??((p.seed+parseInt(hash(input.requestId).slice(0,6),16))%10000);
        const bytes=syntheticPNG(p.width,p.height,seed);
        db.prepare('INSERT INTO calls VALUES (?,?,?,?,?,1)').run(input.requestId,hash(canonical(input)),'fake-'+input.requestId,canonical(input),bytes);
      }row=db.prepare('SELECT * FROM calls WHERE request_id=?').get(input.requestId);db.exec('COMMIT');}finally{db.close();}
      onSubmit(input);
      if(mode==='throw-after-accept')throw Object.assign(new Error('synthetic accepted response lost'),{code:'FAKE_RESPONSE_LOST'});
      let resolve;const completion=new Promise(r=>resolve=r),timer=setTimeout(()=>resolve(mode==='lost-response'?{status:'unknown',output:null,usage:null,diagnostic:'FAKE_RESPONSE_LOST'}:result(row)),delayMs);
      return {processId:process.pid,completion,cancel:()=>{if(mode==='late')return;clearTimeout(timer);resolve({status:'unknown',output:null,usage:null,diagnostic:'FAKE_CANCEL_UNCONFIRMED'});}};
    },
    query:({requestId})=>{const db=open();try{const row=db.prepare('SELECT * FROM calls WHERE request_id=?').get(requestId);return mode==='unknown'||!row?{status:'unknown'}:result(row);}finally{db.close();}},
    ledger:()=>{const db=open();try{return db.prepare('SELECT request_id,remote_id,submissions FROM calls ORDER BY request_id').all();}finally{db.close();}}
  };
}
