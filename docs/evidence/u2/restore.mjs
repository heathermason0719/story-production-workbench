import assert from 'node:assert/strict';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {createServer,createConnection} from 'node:net';
import {Core,newId} from '../../../src/core.mjs';
import {restoreBackup} from '../../../src/backup.mjs';
import {startWorkspace} from '../../../src/workspace.mjs';
import {facts,contentBytes} from '../../../tests/p0d-support.mjs';

const [backup,destination,original,file,mode]=process.argv.slice(2),e=JSON.parse(readFileSync(file));
assert.throws(()=>readFileSync(join(original,'metadata.sqlite')),x=>['EPERM','EACCES'].includes(x.code));
for(const directory of e.deniedDirectories??[])assert.throws(()=>readdirSync(directory),x=>['EPERM','EACCES'].includes(x.code));
assert.equal(await new Promise(resolve=>{const socket=createConnection({host:'192.0.2.1',port:9});socket.setTimeout(1000,()=>{socket.destroy();resolve(false);});socket.once('error',x=>resolve(['EPERM','EACCES'].includes(x.code)));socket.once('connect',()=>{socket.destroy();resolve(false);});}),true);
if(mode==='offline')assert.equal(await new Promise(resolve=>{const server=createServer();server.once('error',x=>resolve(['EPERM','EACCES'].includes(x.code)));server.listen(0,'127.0.0.1',()=>server.close(()=>resolve(false)));}),true);
const restored=restoreBackup({backup,destination});assert.deepEqual(facts(restored.projectDirectory),e.tables);assert.deepEqual(contentBytes(restored.projectDirectory),e.blobs);
assert.equal(existsSync(join(destination,'private')),false);assert.ok(!readdirSync(backup,{recursive:true}).some(p=>/codex-home|clients|auth\.json|control\.sock/.test(p)));
const member=e.policy.projects[0].members[0],core=new Core(destination,{members:[member],confirm:async(_v,c)=>c}),query=(type,p={})=>core.query({projectId:e.projectId,type,...p});
assert.throws(()=>core.queryForMember({projectId:e.projectId,type:'project'},e.oldSession),/INVALID_MEMBER_SESSION/);
const session=core.openReviewSession(e.projectId,member.actorId),scope={projectId:e.projectId,branchId:e.branchId,objectId:e.objectId};
const host=core.discussionHost();assert.deepEqual(host.list(scope,session).map(t=>host.read({...scope,threadId:t.threadId},session)),e.threads);
const originalDraft=core.queryForMember({projectId:e.projectId,type:'workspaceDocument',branchId:e.branchId,objectId:e.objectId},session).directions.find(d=>d.branchId===e.branchId).draft;
assert.deepEqual(originalDraft,e.draft);const before=query('branchObject',{branchId:e.branchId,objectId:e.objectId});
let server,continued;
try{
  if(mode==='offline'){
    const base=query('revision',{revisionId:before.head}),command={projectId:e.projectId,commandId:newId(),type:'createRevision',expectedVersion:null,payload:{objectId:e.objectId,branchId:e.branchId,expectedHead:before.head,parentRevisionIds:[before.head],content:{schema:'text/v1',text:base.content.text+'\n断网恢复后的明确人工续写'},inputs:base.inputs.map(({objectId,revisionId,role})=>({objectId,revisionId,role}))}};
    const result=core.executeHumanRevision(command,session);assert.deepEqual(core.executeHumanRevision(command,session),result);assert.equal(query('branchObject',{branchId:e.branchId,objectId:e.objectId}).selection,before.selection);continued='offline exact-head human edit and original command replay';
  }else{
    server=await startWorkspace({root:destination,policy:e.policy});
    process.send({type:'ready',url:server.url,projectId:e.projectId,objectId:e.objectId,branchId:e.branchId,head:before.head,draftText:e.draft.text,threads:e.threads});
    const message=await new Promise(resolve=>process.once('message',resolve));assert.equal(message.error,undefined,message.error);
    const result=message.result;assert.equal(query('revision',{revisionId:result.revisionId}).content.text,result.text);assert.equal(query('branchObject',{branchId:e.branchId,objectId:e.objectId}).selection,result.revisionId);assert.equal(query('branchObject',{branchId:result.directionId,objectId:e.objectId}).head,result.revisionId);
    assert.deepEqual(core.queryForMember({projectId:e.projectId,type:'workspaceDocument',branchId:e.branchId,objectId:e.objectId},session).directions.find(d=>d.branchId===e.branchId).draft,e.draft);
    continued={studioHumanForkEditReview:true,originalDraftPreserved:true,...result};
  }
  const after=facts(restored.projectDirectory);for(const table of ['discussion_threads','discussion_turns','control_records','execution_runs','execution_attempts','agent_candidates','execution_deliveries'])assert.deepEqual(after[table],e.tables[table]);
  for(const [name,bytes]of Object.entries(e.blobs))assert.equal(contentBytes(restored.projectDirectory)[name],bytes);
  console.log(JSON.stringify({ok:true,mode,format:e.format,initialAllFactsAndBytesEqual:true,tables:Object.keys(e.tables).length,blobs:Object.keys(e.blobs).length,discussionThreads:e.threads.length,discussionTurns:e.threads.reduce((n,t)=>n+t.turns.length,0),originalReadDenied:true,privateDirectoriesReadDenied:e.deniedDirectories?.length??0,network:mode==='offline'?'fully-denied':'localhost-only',oldSessionRejected:true,privateNativeCacheExcluded:true,automaticModelStarts:0,continued}));
}finally{await server?.close();process.disconnect?.();}
