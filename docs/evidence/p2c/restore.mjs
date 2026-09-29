import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { restoreBackup } from '../../../src/backup.mjs';
import { Core } from '../../../src/core.mjs';
import { runMockStep } from '../../../src/mock-executor.mjs';
import { syntheticExecutionControl } from '../../../tests/execution-fixture.mjs';
import { facts,contentBytes } from '../../../tests/p0d-support.mjs';
const [backup,destination,original,expectedFile]=process.argv.slice(2);
assert.throws(()=>readFileSync(join(original,'metadata.sqlite')),e=>['EPERM','EACCES'].includes(e.code));
const denied=await new Promise(resolve=>{const server=createServer();server.once('error',e=>resolve(['EPERM','EACCES'].includes(e.code)));server.listen(0,'127.0.0.1',()=>server.close(()=>resolve(false)));});
assert.equal(denied,true);
const expected=JSON.parse(readFileSync(expectedFile,'utf8')),restored=restoreBackup({backup,destination});
assert.deepEqual(facts(restored.projectDirectory),expected.tables);assert.deepEqual(contentBytes(restored.projectDirectory),expected.blobs);
const core=new Core(destination),host=core.executionHost(syntheticExecutionControl);
for(const {query,result}of expected.queries)assert.deepEqual(core.query(query),result);
for(const r of expected.tables.revisions)core.query({projectId:expected.projectId,type:'revision',revisionId:r.id});
for(const run of core.query({projectId:expected.projectId,type:'executionRuns'})) {
  const before=core.query({projectId:expected.projectId,type:'executionRun',runId:run.runId});
  if(run.status==='completed')assert.deepEqual(runMockStep({core,host,projectId:expected.projectId,runId:run.runId,workerId:'restored-no-op'}),before);
}
assert.deepEqual(facts(restored.projectDirectory),expected.tables);assert.deepEqual(contentBytes(restored.projectDirectory),expected.blobs);
console.log(JSON.stringify({passed:true,originalReadDenied:true,networkDenied:true,allFactsAndBytesEqual:true,
  tableCounts:Object.fromEntries(Object.entries(expected.tables).map(([k,v])=>[k,v.length])),blobCount:Object.keys(expected.blobs).length,
  formalQueriesEqual:expected.queries.length,completedRunsNotRedispatched:true,unfinishedAttemptsNotResumedByRead:true}));
