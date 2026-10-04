import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { restoreBackup, verifyBackup } from '../../../src/backup.mjs';
import { Core } from '../../../src/core.mjs';
import { facts, contentBytes } from '../../../tests/p0d-support.mjs';

const [backup,destination,original,expectedPath]=process.argv.slice(2);
assert.throws(()=>readFileSync(join(original,'metadata.sqlite')),error=>['EPERM','EACCES'].includes(error.code));
const networkDenied=await new Promise(resolve=>{
  const server=createServer();
  server.once('error',error=>resolve(['EPERM','EACCES'].includes(error.code)));
  server.listen(0,'127.0.0.1',()=>server.close(()=>resolve(false)));
});
assert.equal(networkDenied,true,'restore must run without network access');
const expected=JSON.parse(readFileSync(expectedPath,'utf8'));
const manifest=verifyBackup(backup);
const restored=restoreBackup({backup,destination});
assert.equal(restored.projectId,expected.projectId);
assert.deepEqual(facts(restored.projectDirectory),expected.tables);
assert.deepEqual(contentBytes(restored.projectDirectory),expected.blobs);
const core=new Core(destination);
for(const {query,result} of expected.queries)assert.deepEqual(core.query(query),result);
console.log(JSON.stringify({passed:true,originalReadDenied:true,networkDenied:true,
  factsAndBytesEqual:true,queryCount:expected.queries.length,tableCount:Object.keys(expected.tables).length,
  blobCount:manifest.blobs.length,schemaVersion:manifest.schemaVersion}));
