import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { restoreBackup, verifyBackup } from '../src/backup.mjs';
import { facts, contentBytes } from './p0d-support.mjs';
import { Core } from '../src/core.mjs';
const [backup,destination,original,expectedFile]=process.argv.slice(2);
assert.throws(()=>readFileSync(join(original,'metadata.sqlite')),e=>e.code==='EPERM'||e.code==='EACCES');
const denied=await new Promise(resolve=>{
  const server=createServer();server.once('error',e=>resolve(e.code==='EPERM'||e.code==='EACCES'));
  server.listen(0,'127.0.0.1',()=>server.close(()=>resolve(false)));
});
assert.equal(denied,true,'network sandbox must block sockets');
const expected=JSON.parse(readFileSync(expectedFile,'utf8'));
const manifest=verifyBackup(backup), restored=restoreBackup({backup,destination});
assert.equal(restored.projectId,expected.projectId);
assert.deepEqual(facts(restored.projectDirectory),expected.tables);
assert.deepEqual(contentBytes(restored.projectDirectory),expected.blobs);
const core=new Core(destination);
assert.equal(core.query({projectId:expected.projectId,type:'project'}).projectId,expected.projectId);
for(const revision of expected.tables.revisions) core.query({projectId:expected.projectId,type:'revision',revisionId:revision.id});
for(const receipt of expected.tables.import_receipts) assert.deepEqual(core.query({projectId:expected.projectId,type:'importReceipt',receiptId:receipt.id}),JSON.parse(receipt.result));
for(const item of expected.queries??[]) assert.deepEqual(core.query(item.query),item.result);
console.log(JSON.stringify({passed:true,originalReadDenied:true,networkDenied:true,projectId:restored.projectId,
  formalQueriesEqual:(expected.queries??[]).length,
  tableCounts:Object.fromEntries(Object.entries(expected.tables).map(([k,v])=>[k,v.length])),blobCount:manifest.blobs.length,
  contentSha256:manifest.blobs.map(b=>({path:b.path,sha256:b.sha256,kind:b.kind})),allFactsAndBytesEqual:true}));
