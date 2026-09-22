import { mkdirSync, lstatSync, readFileSync, writeFileSync, renameSync, openSync, fsyncSync, closeSync } from 'node:fs';
import { join } from 'node:path';
import { fail, hash, newId } from './contracts.mjs';
const stores = new WeakMap();
export function bindStore(db, directory) { stores.set(db, directory); }
function check(path, directory = false) {
  try {
    const s=lstatSync(path);
    if(s.isSymbolicLink() || (directory ? !s.isDirectory() : !s.isFile())) fail('UNSAFE_STORAGE_PATH');
    return true;
  } catch(e) { if(e.code==='ENOENT') return false; throw e; }
}
function location(db, digest) {
  if(!/^[a-f0-9]{64}$/.test(digest)) fail('CORRUPT_CONTENT');
  const root=stores.get(db); if(!root) fail('CONTENT_STORE_UNAVAILABLE');
  check(root,true); return {root,path:join(root,digest)};
}
export function readContent(db,digest) {
  const {path}=location(db,digest);
  if(!check(path)) fail('MISSING_CONTENT',{contentHash:digest});
  const bytes=readFileSync(path);
  if(hash(bytes)!==digest) fail('CORRUPT_CONTENT',{contentHash:digest});
  try { return JSON.parse(bytes.toString('utf8')); } catch { fail('CORRUPT_CONTENT'); }
}
export function writeContent(db,content) {
  const digest=hash(content), {root,path}=location(db,digest);
  mkdirSync(root,{recursive:true});
  if(check(path)) { readContent(db,digest); return digest; }
  const temporary=join(root,`.pending-${newId()}`);
  writeFileSync(temporary,content,{encoding:'utf8',flag:'wx',mode:0o600});
  const fd=openSync(temporary,'r'); try { fsyncSync(fd); } finally { closeSync(fd); }
  // Writers are serialized by the project transaction; the same content is reused.
  renameSync(temporary,path);
  const dirfd=openSync(root,'r'); try { fsyncSync(dirfd); } finally { closeSync(dirfd); }
  readContent(db,digest); return digest;
}
