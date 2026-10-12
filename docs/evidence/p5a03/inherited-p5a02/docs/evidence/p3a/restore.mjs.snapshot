import strict from 'node:assert/strict';
let assertions=0;
const assert=new Proxy(strict,{get:(target,key)=>typeof target[key]==='function'?(...args)=>{assertions++;return target[key](...args);}:target[key]});
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { restoreBackup } from '../../../src/backup.mjs';
import { Core, newId } from '../../../src/core.mjs';
import { facts, contentBytes } from '../../../tests/p0d-support.mjs';

const [backup,destination,original,expectedFile]=process.argv.slice(2);
assert.throws(()=>readFileSync(join(original,'metadata.sqlite')),e=>['EPERM','EACCES'].includes(e.code));
assert.equal(await new Promise(resolve=>{const server=createServer();server.once('error',e=>resolve(['EPERM','EACCES'].includes(e.code)));server.listen(0,'127.0.0.1',()=>server.close(()=>resolve(false)));}),true);
const expected=JSON.parse(readFileSync(expectedFile,'utf8'));
const restored=restoreBackup({backup,destination});
assert.deepEqual(facts(restored.projectDirectory),expected.tables);
assert.deepEqual(contentBytes(restored.projectDirectory),expected.blobs);
const core=new Core(destination);
for(const {query,result} of expected.queries) assert.deepEqual(core.query(query),result);
const command=expected.continueCommand;
const created=core.execute(command);assert.deepEqual(core.execute(command),created);
assert.deepEqual(core.query({projectId:expected.projectId,type:'shot',objectId:created.objectId}).source,created.source);
const ordered=core.execute({projectId:expected.projectId,commandId:newId(),type:'orderShot',expectedVersion:created.version,payload:{objectId:created.objectId,position:88}});
assert.equal(ordered.position,88);assert.deepEqual(ordered.source,created.source);
if(expected.legacyShotId) {
const bound=core.execute({projectId:expected.projectId,commandId:newId(),type:'bindShotSource',expectedVersion:1,payload:{objectId:expected.legacyShotId,source:command.payload.source}});
assert.equal(bound.sourceStatus,'bound');
}
const rev=core.query({projectId:expected.projectId,type:'revision',revisionId:created.source.revisionId});
const newer=core.execute({projectId:expected.projectId,commandId:newId(),type:'createRevision',expectedVersion:null,payload:{objectId:rev.objectId,branchId:expected.branchId,expectedHead:expected.head,parentRevisionIds:[expected.head],content:{schema:'text/v1',text:'恢复后继续创作的合成剧本'},inputs:[]}});
assert.notEqual(newer.revisionId,rev.revisionId);
assert.deepEqual(new Core(destination).query({projectId:expected.projectId,type:'shot',objectId:created.objectId}),ordered);
// Continuation must not reinterpret old import/review/control/task history.
const after=facts(restored.projectDirectory);
for(const table of ['decisions','selection_history','import_mappings','import_receipts','control_records','production_authorizations','execution_runs','execution_attempts','execution_deliveries']) assert.deepEqual(after[table],expected.tables[table]);
console.log(JSON.stringify({passed:true,assertions,originalReadDenied:true,networkDenied:true,allFactsAndBytesEqual:true,tableCount:Object.keys(expected.tables).length,blobCount:Object.keys(expected.blobs).length,queryCount:expected.queries.length,continued:['createShot','replay','orderShot',...(expected.legacyShotId?['bindShotSource']:[]),'createRevision','reopen'],newShotId:created.objectId}));
