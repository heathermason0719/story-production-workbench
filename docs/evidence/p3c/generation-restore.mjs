import assert from 'node:assert/strict';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {createConnection,createServer} from 'node:net';
import {Core,newId} from '../../../src/core.mjs';
import {restoreBackup} from '../../../src/backup.mjs';
import {startWorkspace} from '../../../src/workspace.mjs';
import {createWorkspaceApplication} from '../../../src/workspace-application.mjs';
import {facts,contentBytes} from '../../../tests/p0d-support.mjs';
import {generationRelations as productionRelations} from './generation-oracle.mjs';

const [backup,destination,source,file,mode]=process.argv.slice(2),expected=JSON.parse(readFileSync(file));
assert.ok(['offline','localhost'].includes(mode));
assert.throws(()=>readFileSync(join(source,'metadata.sqlite')),e=>['EPERM','EACCES'].includes(e.code));
for(const directory of expected.deniedDirectories)assert.throws(()=>readdirSync(directory),e=>['EPERM','EACCES'].includes(e.code));
assert.equal(await new Promise(resolve=>{const socket=createConnection({host:'192.0.2.1',port:9});socket.setTimeout(1000,()=>{socket.destroy();resolve(false);});socket.once('error',e=>resolve(['EPERM','EACCES'].includes(e.code)));socket.once('connect',()=>{socket.destroy();resolve(false);});}),true);
if(mode==='offline')assert.equal(await new Promise(resolve=>{const server=createServer();server.once('error',e=>resolve(['EPERM','EACCES'].includes(e.code)));server.listen(0,'127.0.0.1',()=>server.close(()=>resolve(false)));}),true);
const restored=restoreBackup({backup,destination});assert.deepEqual(facts(restored.projectDirectory),expected.tables);assert.deepEqual(contentBytes(restored.projectDirectory),expected.blobs);assert.equal(existsSync(join(destination,'private')),false);
const core=new Core(destination,{members:[expected.member],confirm:async(_view,challenge)=>challenge}),projectId=expected.projectId,query=(type,input={})=>core.query({projectId,type,...input});
assert.throws(()=>core.queryForMember({projectId,type:'project'},expected.oldSession),/INVALID_MEMBER_SESSION/);
assert.deepEqual(productionRelations(expected.tables,expected.blobs),expected.relations);
const actions=['edit','organize','createWriting','controlAgent','executeAgent','approveRevision','adoptRevision'];
const entry={projectId,branchId:expected.branchId,actorId:expected.member.actorId,members:[expected.member],session:core.openReviewSession(projectId,expected.member.actorId),actions};
let server,app,call;
try{
 if(mode==='offline'){
  app=createWorkspaceApplication({core,reviewHost:()=>core});const context=app.createContext({actorId:entry.actorId,entries:new Map([[projectId,entry]])});
  call=(method,input={})=>app.invoke(context,{version:'workbench/writing/v1',method,input:method==='answerReview'?input:{projectId,...input}});
 }else{
  server=await startWorkspace({root:destination,policy:{actorIds:[entry.actorId],projects:[{projectId,branchId:entry.branchId,members:entry.members,access:[{actorId:entry.actorId,actions}]}]}});
  const url=new URL(server.url),origin=url.origin,response=await fetch(origin+'/api/connect',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({key:url.hash.slice(1)})}),cookie=response.headers.get('set-cookie').split(';')[0];
  call=async(method,input={})=>{const r=await fetch(origin+'/api/v1',{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify({version:'workbench/writing/v1',method,input:method==='answerReview'?input:{projectId,...input}})}),d=await r.json();assert.ok(d.ok,JSON.stringify(d.error));return d.result;};
 }
 const initial=await call('readProduction',{handoffId:expected.handoffId});assert.deepEqual(JSON.parse(JSON.stringify(initial)),expected.projection);
 const generations=await call('listProductionGenerations');assert.ok(generations.some(g=>g.status==='complete'));for(const g of generations){const exact=await call('readProductionGeneration',{commandId:g.requestId});assert.equal(exact.status,g.status);assert.deepEqual(exact.result,g.result);}const catalog=await call('readProductionState');assert.equal(catalog.operations.length,0);for(const stopped of catalog.stoppedOperations){const outcome=await call('readProductionOperation',{commandId:stopped.commandId});assert.equal(outcome.status,'cancelled');assert.ok(outcome.input.draft.shots.length);}

 for(const history of initial.history){const old=await call('readProduction',{handoffId:initial.id,version:history.version});assert.equal(old.version,history.version);assert.ok(old.inspection.ok);}
 const draft=structuredClone(initial.draft),shot=draft.shots.find(s=>s.cues.length===0)??draft.shots[0];shot.description+='（镜头缓缓推进，保留原动作）';
 const changed=await call('reviseProduction',{commandId:newId(),handoffId:initial.id,expectedVersion:initial.version,draft,reason:'隔离恢复后在原动作上调整画面表现。'});assert.equal(changed.version,initial.version+1);
 const after=await call('readProduction',{handoffId:initial.id});assert.equal(after.draft.shots.find(s=>s.key===shot.key).description,shot.description);assert.equal(after.inspection.ok,true);
 const plan=after.plans.find(p=>p.sourceKey===shot.sourceKey),review=await call('prepareReview',{commandId:newId(),objectId:plan.objectId,revisionId:plan.revisionId,expectedSelection:plan.state.selectionVersion,action:'approveRevision',baseline:'retain',reason:'隔离恢复后明确审阅这一份方案'});
 await call('answerReview',{reviewId:review.reviewId,answer:review.challenge});assert.ok((await call('readProduction',{handoffId:initial.id})).plans.find(p=>p.objectId===plan.objectId).review.some(r=>r.action==='approveRevision'));
 const tables=facts(restored.projectDirectory),bytes=contentBytes(restored.projectDirectory);
 for(const table of ['context_snapshots','execution_runs','execution_work_items','execution_attempts','execution_artifacts','execution_dispatches','execution_dispatch_events','execution_deliveries','agent_candidates','production_authorizations','creation_plan_executions','creation_plan_bindings'])assert.deepEqual(tables[table],expected.tables[table],table+' cannot change during local restoration');
 for(const [name,body]of Object.entries(expected.blobs))assert.equal(bytes[name],body,'all old bytes preserved');
 productionRelations(tables,bytes);
 console.log(JSON.stringify({ok:true,mode,format:expected.format,allInitialFactsAndBytesEqual:true,accurateProjectionAndHistoryEqual:true,originalAndPrivateReadsDenied:true,externalNetworkDenied:true,oldSessionRejected:true,localRepairAndIndependentReview:true,generationHistoryReadableWithoutExecutor:true,executionFactsUnchanged:true,automaticModelStarts:0,relations:expected.relations}));
}finally{app?.close();await server?.close();}
