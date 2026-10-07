import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { restoreBackup } from '../../../src/backup.mjs';
import { Core,newId } from '../../../src/core.mjs';
import { facts,contentBytes } from '../../../tests/p0d-support.mjs';
import { startWorkspace } from '../../../src/workspace.mjs';
import { client } from '../../../tests/collaboration-fixture.mjs';
const [backup,destination,original,file,mode]=process.argv.slice(2),e=JSON.parse(readFileSync(file,'utf8'));
assert.throws(()=>readFileSync(join(original,'metadata.sqlite')),x=>['EPERM','EACCES'].includes(x.code));
if(mode==='offline')assert.equal(await new Promise(resolve=>{const s=createServer();s.once('error',x=>resolve(['EPERM','EACCES'].includes(x.code)));s.listen(0,'127.0.0.1',()=>s.close(()=>resolve(false)));}),true);
const out=restoreBackup({backup,destination});assert.deepEqual(facts(out.projectDirectory),e.tables);assert.deepEqual(contentBytes(out.projectDirectory),e.blobs);
const core=new Core(destination);for(const item of e.queries)assert.deepEqual(JSON.parse(JSON.stringify(core.query(item.query))),item.result);
let continued;
if(mode==='offline'){const p=structuredClone(e.proposal);p.shots[0].description='离线恢复后继续';const c={projectId:e.projectId,commandId:newId(),type:'saveAVRevision',expectedVersion:null,payload:{objectId:e.planId,branchId:e.branchId,expectedHead:e.head,proposal:p}};const r=core.execute(c);assert.deepEqual(core.execute(c),r);assert.equal(core.query({projectId:e.projectId,type:'avPlan',objectId:e.planId,branchId:e.branchId}).state.selection,e.selection);continued='Core save/replay/reopen';}
else {const host=await startWorkspace({root:destination,policy:e.policy});try{const c=await client(host.url),p=structuredClone(e.proposal);p.shots[0].description='恢复的工作区继续编辑';const request={projectId:e.projectId,objectId:e.planId,commandId:newId(),expectedHead:e.head,proposal:p};const r=await c.call('av-save',request);assert.equal(r.ok,true);assert.deepEqual(await c.call('av-save',request),r);for(const action of ['approveRevision','adoptRevision']){const review=await c.call('review',{projectId:e.projectId,objectId:e.planId,revisionId:r.result.revisionId,expectedSelection:e.selectionVersion,reason:'恢复后明确人审',action,baseline:'retain'});assert.equal(review.ok,true);assert.equal((await c.call('confirm',{reviewId:review.result.reviewId,answer:review.result.challenge})).ok,true);}continued='workspace edit/replay/approve/adopt';}finally{await host.close();}}
const after=facts(out.projectDirectory);for(const table of ['import_receipts','import_mappings','control_records','execution_runs','execution_attempts','shot_sources'])assert.deepEqual(after[table],e.tables[table]);
console.log(JSON.stringify({passed:true,mode,originalReadDenied:true,network:mode==='offline'?'denied':'localhost-only',tables:Object.keys(e.tables).length,blobs:Object.keys(e.blobs).length,queries:e.queries.length,allFactsAndBytesEqual:true,continued}));
