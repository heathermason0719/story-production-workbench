import { readFileSync,lstatSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { verifyBackup } from './backup.mjs';
import { canonical,hash,fail } from './contracts.mjs';
import { sealReuseSource } from './media-reuse.mjs';

// Only explicitly named, pinned, credential-disabled backup files are read.
// Never open the original Core: even a normal Core query may upgrade its DB.
export function loadReuseSource({backup,backupManifestHash,qualification,qualificationHash,revisionId,kind,permission}){
 const read=p=>{const s=lstatSync(p);if(!s.isFile()||s.isSymbolicLink())fail('UNSAFE_REUSE_SOURCE');return readFileSync(p);};
 const manifest=read(join(backup,'manifest.json')),qual=read(qualification);if(hash(manifest)!==backupManifestHash||hash(qual)!==qualificationHash)fail('REUSE_SOURCE_PIN_MISMATCH');
 verifyBackup(backup);const m=JSON.parse(manifest),db=new DatabaseSync(join(backup,'metadata.sqlite'),{readOnly:true});let rows;try{rows=Object.fromEntries(db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map(({name})=>[name,db.prepare('SELECT * FROM "'+name+'"').all().map(r=>({...r}))]));}finally{db.close();}
 const blobs=new Map(m.blobs.map(b=>[b.sha256,read(join(backup,b.path))])),v=rows.revisions.find(r=>r.id===revisionId);if(!v)fail('REVISION_NOT_FOUND');const sourceManifest=JSON.parse(JSON.parse(blobs.get(v.content_hash)).text);
 const retain=b=>{const h=hash(b);blobs.set(h,b);return h;},sourceRowsHash=retain(Buffer.from(canonical({schema:'text/v1',text:canonical(rows)}))),archiveHashes=[retain(Buffer.from(canonical({schema:'text/v1',text:manifest.toString('utf8')}))),retain(read(join(backup,'schema.json'))),retain(read(join(backup,'metadata.sqlite'))),retain(Buffer.from(canonical({schema:'text/v1',text:qual.toString('utf8')}))),...m.blobs.map(b=>b.sha256)];
 return sealReuseSource({schema:'media-reuse-origin/v1',kind,sourceProjectId:m.projectId,sourceRevisionId:revisionId,sourceManifest,sourceRowsHash,archiveHashes:[...new Set(archiveHashes)].sort(),qualificationHash,backupManifestHash,permission},blobs);
}
