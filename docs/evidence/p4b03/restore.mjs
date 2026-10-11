import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { Core,newId } from '../../../src/core.mjs';
import { restoreBackup } from '../../../src/backup.mjs';
import { facts,contentBytes } from '../../../tests/p0d-support.mjs';
import { startWorkspace } from '../../../src/workspace.mjs';
import { client } from '../../../tests/collaboration-fixture.mjs';
const [backup,destination,original,file,mode]=process.argv.slice(2),e=JSON.parse(readFileSync(file,'utf8'));
assert.throws(()=>readFileSync(join(original,'metadata.sqlite')),x=>['EPERM','EACCES'].includes(x.code));
if(mode==='offline')assert.equal(await new Promise(resolve=>{const s=createServer();s.once('error',x=>resolve(['EPERM','EACCES'].includes(x.code)));s.listen(0,'127.0.0.1',()=>s.close(()=>resolve(false)));}),true);
const restored=restoreBackup({backup,destination});assert.deepEqual(facts(restored.projectDirectory),e.tables);assert.deepEqual(contentBytes(restored.projectDirectory),e.blobs);
const core=new Core(destination,{members:e.policy.projects[0].members,confirm:async(_v,c)=>c});
for(const item of e.queries)assert.deepEqual(JSON.parse(JSON.stringify(core.query(item.query))),item.result);
if(mode==='workspace'||mode==='preview'){
 const host=await startWorkspace({root:destination,policy:e.policy});
 try{const c=await client(host.url);for(const t of e.targets){
  const p={projectId:e.projectId,objectId:t.objectId},before=core.query({...p,type:t.kind+'Target'});assert.equal(before.state.selection,null);
  const bytes=await c.call(t.kind+'-bytes',{...p,attemptId:t.attemptId});assert.equal(bytes.ok,true);assert.equal(bytes.result.manifest.requestId,t.attemptId);
  const preview=await c.call(t.kind+'-preview',{...p,revisionId:t.revisionId,commandId:newId()});assert.equal(preview.ok,true);assert.equal(core.query({...p,type:t.kind+'Target'}).state.selection,null);
  // Synthetic restoration only: explicit independent review actions, not part
  // of the real probe (which never calls these).
  if(mode==='workspace'){
   assert.notEqual(e.real,true);
   for(const action of ['approveRevision','adoptRevision']){const review=await c.call('review',{...p,revisionId:t.revisionId,expectedSelection:before.state.selectionVersion,reason:'合成恢复验证，独立人审动作',action});assert.equal(review.ok,true);assert.equal((await c.call('confirm',{reviewId:review.result.reviewId,answer:review.result.challenge})).ok,true);}
   assert.equal(core.query({...p,type:t.kind+'Target'}).state.selection,t.revisionId);
  }else{const after=core.query({...p,type:t.kind+'Target'});assert.equal(after.state.selection,null);assert.equal(after.reviews.length,0);}
 }}finally{await host.close();}
}
for(const [digest,bytes] of Object.entries(e.blobs))assert.equal(contentBytes(restored.projectDirectory)[digest],bytes);
console.log(JSON.stringify({passed:true,mode,originalReadDenied:true,network:mode==='offline'?'denied':'localhost-only',tables:Object.keys(e.tables).length,blobs:Object.keys(e.blobs).length,allOriginalFactsAndBytesEqual:true,providerEventsRestored:true,mediaPreview:mode!=='offline',mediaPreviewAndSeparateReview:mode==='workspace',syntheticOnly:!e.real}));
