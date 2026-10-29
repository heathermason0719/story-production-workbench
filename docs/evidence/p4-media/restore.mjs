import assert from 'node:assert/strict';
import {existsSync,readFileSync,readdirSync} from 'node:fs';
import {basename,dirname,join} from 'node:path';
import {createConnection,createServer} from 'node:net';
import {Core,newId} from '../../../src/core.mjs';
import {restoreBackup} from '../../../src/backup.mjs';
import {createWorkspaceApplication} from '../../../src/workspace-application.mjs';
import {createMediaService} from '../../../src/media-service.mjs';
import {createMediaRuntime} from '../../../src/media-runtime.mjs';
import {startWorkspace} from '../../../src/workspace.mjs';
import {facts,contentBytes} from '../../../tests/p0d-support.mjs';
import {mediaRelations} from './oracle.mjs';

const [backup,destination,source,file,mode]=process.argv.slice(2),expected=JSON.parse(readFileSync(file));assert.ok(['offline','localhost'].includes(mode));
const denied=error=>['EPERM','EACCES'].includes(error.code);
assert.throws(()=>readFileSync(join(source,'metadata.sqlite')),denied,'original project is inaccessible');for(const directory of expected.deniedDirectories)assert.throws(()=>readdirSync(directory),denied,'private/source root inaccessible');
assert.equal(await new Promise(resolve=>{const socket=createConnection({host:'192.0.2.1',port:9});socket.setTimeout(1000,()=>{socket.destroy();resolve(false);});socket.once('error',error=>{socket.destroy();resolve(denied(error));});socket.once('connect',()=>{socket.destroy();resolve(false);});}),true,'OS denies external networking');
if(mode==='offline')assert.equal(await new Promise(resolve=>{const server=createServer();server.once('error',error=>resolve(denied(error)));server.listen(0,'127.0.0.1',()=>server.close(()=>resolve(false)));}),true,'OS also denies localhost while offline');
const corruptions=[];for(const [index,c]of expected.negativeCases.entries()){
 let failure=null;try{restoreBackup({backup:c.backup,destination:join(dirname(destination),basename(destination)+'-bad-'+index)});}catch(error){failure=error;}
 assert.ok(failure,'corrupt restore rejected: '+c.name);assert.notEqual(failure.code,'BACKUP_CHECKSUM_MISMATCH','outer checksums were recomputed');corruptions.push({name:c.name,rejected:true,code:failure.code??failure.name,envelopeRehashed:c.envelopeRehashed});
}
const restored=restoreBackup({backup,destination});assert.deepEqual(facts(restored.projectDirectory),expected.tables,'all restored business facts');assert.deepEqual(contentBytes(restored.projectDirectory),expected.blobs,'all exact original bytes');assert.equal(existsSync(join(destination,'private')),false);assert.deepEqual(mediaRelations(facts(restored.projectDirectory),contentBytes(restored.projectDirectory)),expected.relations);
const core=new Core(destination,{members:[expected.member],confirm:async(_view,challenge)=>challenge}),projectId=expected.projectId,branchId=expected.branchId,query=(type,input={})=>core.query({projectId,type,...input});
assert.throws(()=>core.queryForMember({projectId,type:'project'},expected.oldSession),/INVALID_MEMBER_SESSION/,'backup cannot revive old session');
const actions=['edit','organize','createWriting','controlAgent','executeAgent','approveRevision','adoptRevision'],entry={projectId,branchId,actorId:expected.member.actorId,members:[expected.member],actions,session:core.openReviewSession(projectId,expected.member.actorId)};
let executorCalls=0,launchCalls=0,queryCalls=0;const disabled=createMediaRuntime(),runtime={describe:disabled.describe,resolve:disabled.resolve,queryPolicy:()=>({automatic:false,maxQueries:0,intervalMs:0}),executor:()=>{executorCalls++;return {prepare(){throw Error('restore cannot prepare execution');},launch(){launchCalls++;throw Error('restore cannot launch execution');},query(){queryCalls++;throw Error('restore cannot query a supplier');}};}};
let server,app,media,call;
try{
 if(mode==='offline'){
  media=createMediaService({core,runtime});app=createWorkspaceApplication({core,mediaService:media,reviewHost:()=>core});const context=app.createContext({actorId:entry.actorId,entries:new Map([[projectId,entry]])});call=(method,input={})=>app.invoke(context,{version:'workbench/writing/v1',method,input:method==='answerReview'?input:{projectId,...input}});
 }else{
  // Explicit disabled runtime prevents the legacy default fake worker from
  // owning any restored media target. This matches the original writer host.
  server=await startWorkspace({root:destination,mediaRuntime:runtime,policy:{actorIds:[entry.actorId],projects:[{projectId,branchId,members:entry.members,access:[{actorId:entry.actorId,actions}]}]}});
  const url=new URL(server.url),origin=url.origin,response=await fetch(origin+'/api/connect',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({key:url.hash.slice(1)})});assert.equal(response.ok,true);const cookie=response.headers.get('set-cookie').split(';')[0];
  call=async(method,input={})=>{const response=await fetch(origin+'/api/v1',{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify({version:'workbench/writing/v1',method,input:method==='answerReview'?input:{projectId,...input}})}),value=await response.json();assert.ok(value.ok,JSON.stringify(value.error));return value.result;};
 }
 const beforeReads=facts(restored.projectDirectory),initial=await call('readMediaState');assert.deepEqual(JSON.parse(JSON.stringify(initial)),expected.state,'same exact media projection without provider');
 const configuration=await call('readMediaConfiguration');assert.ok(configuration.profiles.every(p=>!p.available));const log=await call('readMediaLog');assert.equal(log.entries.length,initial.operations.length);
 const operations=[];for(const op of initial.operations){const value=await call('readMediaOperation',{requestId:op.requestId});assert.deepEqual(value,op);operations.push(value);}
 let continuation=null,readable=0;
 for(const reference of expected.relations.materialReferences){const target=query('mediaRequest',{requestId:reference.requestId}),scope={planId:target.intent.planId,planRevisionId:target.intent.planRevisionId,requirementId:reference.requirementId},catalog=await call('readMediaMaterials',scope),candidate=catalog.candidates.find(c=>c.objectId===reference.objectId&&c.revisionId===reference.revisionId);assert.ok(candidate?.readable,'restored candidate remains readable');const value=await call('readMediaBytes',{...scope,objectId:reference.objectId,revisionId:reference.revisionId});assert.equal(value.base64,expected.blobs[reference.contentHash]);readable++;
  const stopRows=[...target.stops,...(target.intent.groupId?query('mediaGroup',{requestId:target.intent.groupId}).stops:[])],stopped=stopRows.some(s=>s.intent.objectIds==null||s.intent.objectIds.includes(reference.objectId)),review=query('reviewHistory',{branchId,objectId:reference.objectId}),decision=review.filter(d=>d.revisionId===reference.revisionId&&['approveRevision','rejectRevision'].includes(d.action)).at(-1),state=query('branchObject',{branchId,objectId:reference.objectId});
  if(!continuation&&!stopped&&decision?.action!=='rejectRevision'&&(!state.locked||state.selection===reference.revisionId))continuation={...reference,request:target,state};
 }
 assert.ok(readable>0);assert.deepEqual(facts(restored.projectDirectory),beforeReads,'all ordinary reads have zero writes');assert.deepEqual(contentBytes(restored.projectDirectory),expected.blobs);assert.equal(executorCalls,0);
 assert.ok(continuation,'a readable unstopped candidate supports explicit continuation');const c=continuation,priorUses=c.request.uses.filter(u=>u.intent.requirementId===c.requirementId),useCommand=newId(),input={commandId:useCommand,requestId:c.requestId,objectId:c.objectId,revisionId:c.revisionId,expectedUseId:priorUses.at(-1)?.requestId??null,reason:'隔离恢复后人工明确选用准确素材'};
 const beforeManual=facts(restored.projectDirectory),selected=await call('selectMedia',input);assert.equal(selected.objectId,c.objectId);assert.equal(selected.revisionId,c.revisionId);assert.deepEqual(await call('selectMedia',input),selected,'original selection command is idempotent');const afterManual=facts(restored.projectDirectory);for(const table of ['decisions','selection_history'])assert.deepEqual(afterManual[table],beforeManual[table],'task choice leaves human review independent');
 const current=query('mediaRequest',{requestId:c.requestId}).uses.filter(u=>u.intent.requirementId===c.requirementId).at(-1);assert.equal(current.requestId,selected.useId);assert.equal(current.intent.origin,'human');assert.equal(current.intent.expectedUseId,input.expectedUseId);
 const review=await call('prepareReview',{commandId:newId(),objectId:c.objectId,revisionId:c.revisionId,expectedSelection:c.state.selectionVersion,action:'approveRevision',baseline:'retain',reason:'隔离恢复后独立审阅这一准确媒体版本'});await call('answerReview',{reviewId:review.reviewId,answer:review.challenge});assert.ok(query('reviewHistory',{branchId,objectId:c.objectId}).some(d=>d.revisionId===c.revisionId&&d.action==='approveRevision'));assert.equal(query('branchObject',{branchId,objectId:c.objectId}).selection,c.state.selection,'approval alone does not adopt');
 const tables=facts(restored.projectDirectory),blobs=contentBytes(restored.projectDirectory);for(const table of ['context_snapshots','execution_runs','execution_work_items','execution_attempts','execution_artifacts','execution_dispatches','execution_dispatch_events','execution_deliveries','agent_candidates','production_authorizations','control_records','image_batches','image_targets','media_receipts','video_batches','video_targets','video_receipts','audio_batches','audio_targets','audio_receipts','local_image_targets','local_image_receipts','local_audio_targets','local_audio_receipts','reused_media_targets','reused_media_receipts'])assert.deepEqual(tables[table],expected.tables[table],table+' preserved through restore and manual continuation');for(const [name,body]of Object.entries(expected.blobs))assert.equal(blobs[name],body,'old bytes preserved');
 for(const row of expected.tables.creation_requests)assert.ok(tables.creation_requests.some(r=>r.id===row.id&&r.intent===row.intent&&r.actor_id===row.actor_id),'all original request/use/stop facts preserved');mediaRelations(tables,blobs);assert.deepEqual({executorCalls,launchCalls,queryCalls},{executorCalls:0,launchCalls:0,queryCalls:0});
 console.log(JSON.stringify({ok:true,mode,format:expected.format,allInitialFactsAndBytesEqual:true,originalAndPrivateReadsDenied:true,externalNetworkDenied:true,localhostDenied:mode==='offline',oldSessionRejected:true,projectionAndOriginalHistoryEqual:true,readableMediaVersions:readable,manualTaskSelectionAndIndependentReview:true,executionFactsUnchanged:true,originalFactsAndBytesPreserved:true,automaticModelStarts:0,executorCalls,launchCalls,queryCalls,corruptions,relations:expected.relations}));
}finally{await app?.close();await media?.close();await server?.close();}
