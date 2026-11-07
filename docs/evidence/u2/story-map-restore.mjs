import assert from 'node:assert/strict';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createConnection,createServer} from 'node:net';
import {DatabaseSync} from 'node:sqlite';
import {Core,newId} from '../../../src/core.mjs';
import {canonical,hash} from '../../../src/contracts.mjs';
import {restoreBackup} from '../../../src/backup.mjs';
import {createWorkspaceApplication} from '../../../src/workspace-application.mjs';
import {startWorkspace} from '../../../src/workspace.mjs';
import {createMediaRuntime} from '../../../src/media-runtime.mjs';
import {facts,contentBytes} from '../../../tests/p0d-support.mjs';

export const storyTables=['story_routes','story_route_documents','story_route_directions','story_route_plans','story_route_threads','story_ai_origins'];
export const actions=['edit','organize','createWriting','approveRevision','adoptRevision','controlAgent','executeAgent'];
const rows=(tables,name)=>{assert.ok(Array.isArray(tables[name]),'missing table '+name);return tables[name];};
const orderedEvents=tables=>rows(tables,'events').map(e=>({...e,value:JSON.parse(e.result)})).sort((a,b)=>a.sequence-b.sequence);
const body=(blobs,digest)=>{assert.equal(typeof blobs[digest],'string','missing blob '+digest);const bytes=Buffer.from(blobs[digest],'base64');assert.equal(hash(bytes),digest,'exact content digest');return JSON.parse(bytes);};
const revision=(tables,blobs,id)=>{const row=rows(tables,'revisions').find(r=>r.id===id);assert.ok(row,'missing Revision '+id);return {...row,content:body(blobs,row.content_hash)};};
const selectedRevision=(tables,choice)=>choice.branch_id?rows(tables,'branch_objects').find(s=>s.branch_id===choice.branch_id&&s.object_id===choice.object_id)?.head??null:choice.revision_id;
const handoff=(tables,handoffId)=>rows(tables,'creation_requests').map(r=>JSON.parse(r.intent)).filter(p=>p.schema==='production-handoff/v1'&&p.handoffId===handoffId).sort((a,b)=>a.version-b.version).at(-1);
const stable=values=>values.map(canonical).sort();

// Independent evidence oracle: use raw tables, original event receipts, recorded
// execution inputs and original blob bytes. No production route validator or
// text realizer is used to derive these expectations.
export function assertStoryRelations({tables,blobs,work,records=[]}){
 for(const table of storyTables)rows(tables,table);
 for(const [name,bytes]of Object.entries(blobs))if(/^[a-f0-9]{64}$/.test(name))assert.equal(hash(Buffer.from(bytes,'base64')),name,'blob '+name);
 const routes=new Map(tables.story_routes.map(r=>[r.id,r])),events=orderedEvents(tables),sequence=new Map(events.map(e=>[e.command_id,e.sequence]));
 const a=routes.get(work.routeA),b=routes.get(work.routeB);assert.equal(a?.is_default,1);assert.equal(b?.is_default,0);assert.equal(a.home_branch_id,work.branchId);assert.equal(b.home_branch_id,work.branchId);assert.equal(b.parent_route_id,a.id);
 const owned=(routeId,objectId,branchId)=>tables.story_route_directions.find(d=>d.route_id===routeId&&d.object_id===objectId&&d.branch_id===branchId);
 for(const d of tables.story_route_directions){assert.ok(routes.has(d.route_id));assert.ok(rows(tables,'objects').some(o=>o.id===d.object_id));assert.ok(rows(tables,'branches').some(r=>r.id===d.branch_id));if(d.source_revision_id)assert.equal(revision(tables,blobs,d.source_revision_id).object_id,d.object_id);}
 for(const d of tables.story_route_documents){
  const r=routes.get(d.route_id);assert.ok(r);if(d.branch_id)assert.ok(owned(r.id,d.object_id,d.branch_id),'selected route direction must be owned');const chosen=selectedRevision(tables,d);if(chosen)assert.equal(revision(tables,blobs,chosen).object_id,d.object_id);
  const selected=events.filter(e=>['ensureStoryDirection','selectStoryRevision','resumeStoryDirection'].includes(e.type)&&e.value.routeId===r.id&&e.value.objectId===d.object_id).at(-1);
  if(selected){assert.equal(d.branch_id,selected.value.branchId,'selected direction must match the last original selection receipt');assert.equal(d.version,selected.value.documentVersion,'selection version must match its original receipt');}
  else if(!r.is_default){assert.equal(d.branch_id,null);const fork=events.find(e=>e.type==='forkStoryRoute'&&e.value.routeId===r.id),start=fork?.value.choices?.find(c=>c.objectId===d.object_id);if(start)assert.equal(d.revision_id,start.revisionId,'inherited source keeps the fork exact version');}
 }
 for(const e of events.filter(e=>e.type==='linkStoryPlan'))assert.ok(tables.story_route_plans.some(p=>p.plan_id===e.value.planId&&p.route_id===e.value.routeId),'route plan association must retain its original link receipt');
 for(const p of tables.story_route_plans){
  assert.ok(routes.has(p.route_id));assert.ok(events.some(e=>e.type==='linkStoryPlan'&&e.value.planId===p.plan_id&&e.value.routeId===p.route_id));
  for(const v of rows(tables,'creation_plan_versions').filter(v=>v.plan_id===p.plan_id)){const payload=JSON.parse(v.payload);assert.equal(hash(canonical(payload)),v.payload_hash);for(const target of payload.targets.filter(t=>t.role!=='basis'))assert.ok(owned(p.route_id,target.objectId,target.branchId),'writable plan target keeps route ownership');}
  if(p.thread_id)assert.ok(tables.story_route_threads.some(t=>t.thread_id===p.thread_id&&t.route_id===p.route_id));
 }
 for(const link of tables.story_route_threads){const thread=rows(tables,'discussion_threads').find(t=>t.id===link.thread_id);assert.ok(thread);assert.equal(thread.actor_id,work.member.actorId);assert.equal(thread.branch_id,routes.get(link.route_id)?.home_branch_id);const first=rows(tables,'discussion_turns').filter(t=>t.thread_id===thread.id).sort((a,b)=>a.sequence-b.sequence)[0];assert.ok(first);assert.equal(JSON.parse(first.input).routeId,link.route_id);}
 const candidates=rows(tables,'agent_candidates'),origins=tables.story_ai_origins;assert.equal(origins.length,candidates.length,'every original Candidate has one origin association');
 const byObject=new Map();for(const raw of [...candidates].sort((a,b)=>(sequence.get(a.command_id)??0)-(sequence.get(b.command_id)??0))){
  const c=JSON.parse(raw.payload),origin=origins.find(o=>o.candidate_id===raw.id),number=(byObject.get(c.binding.documentId)??0)+1;byObject.set(c.binding.documentId,number);assert.ok(origin);assert.equal(origin.object_id,c.binding.documentId);assert.equal(origin.source_revision_id,c.binding.expectedHead??null);assert.equal(origin.revision_id,c.revisionId??null);assert.equal(origin.ordinal,number,'AI numbering follows original Candidate receipt order');assert.equal(hash(canonical(c.output)),c.outputHash);
  if(origin.source_revision_id)assert.equal(revision(tables,blobs,origin.source_revision_id).object_id,origin.object_id);
  if(c.revisionId){const r=revision(tables,blobs,c.revisionId);assert.equal(r.object_id,origin.object_id);assert.deepEqual(r.content,c.revisionOutput??c.output);}
 }
 let rawExecutionOutputs=0,lateExecutionOutputs=0,unicodeRewrites=0;
 for(const record of records){
  const snapshotRow=rows(tables,'context_snapshots').find(r=>r.id===record.binding.snapshotId);assert.ok(snapshotRow);const snapshot=JSON.parse(snapshotRow.payload);assert.equal(hash(canonical(snapshot)),snapshotRow.payload_hash);assert.deepEqual({...snapshot,payloadHash:snapshotRow.payload_hash},record.snapshot,'actual execution snapshot remains exact');
  const run=rows(tables,'execution_runs').find(r=>r.id===record.runId);assert.ok(run);assert.deepEqual(JSON.parse(run.spec).binding,record.binding);assert.equal(snapshot.request.creation.targetId,record.targetId);
  const workIds=new Set(rows(tables,'execution_work_items').filter(w=>w.run_id===run.id).map(w=>w.id)),attempts=rows(tables,'execution_attempts').filter(a=>workIds.has(a.work_id)),deliveries=rows(tables,'execution_deliveries').filter(d=>attempts.some(a=>a.id===d.attempt_id)&&body(blobs,d.content_hash).text===record.text);assert.equal(deliveries.length,1,'actual original Attempt delivery must be preserved exactly once');
  const delivery=deliveries[0],attempt=attempts.find(a=>a.id===delivery.attempt_id),dispatch=rows(tables,'execution_dispatches').find(d=>d.attempt_id===attempt.id);assert.ok(dispatch,'original output dispatch');const request=JSON.parse(dispatch.request);assert.equal(request.attemptId,attempt.id);assert.deepEqual(request.binding,record.binding,'original output binding');assert.equal(dispatch.authorization_id,record.authorizationId);assert.equal(body(blobs,delivery.content_hash).schema,'text/v1');
  assert.deepEqual(JSON.parse(delivery.sources),snapshot.materials.filter(m=>m.status==='included').map(m=>m.reference),'original delivered sources');const event=events.find(e=>e.command_id===delivery.command_id),receipt=rows(tables,'receipts').find(r=>r.command_id===delivery.command_id);assert.equal(event?.type,'receiveControlledResult');assert.ok(receipt);assert.deepEqual(JSON.parse(receipt.result),event.value);const result=event.value;assert.equal(result.attemptId,attempt.id);assert.equal(result.contentHash,delivery.content_hash);assert.equal(result.late,delivery.late===1);assert.equal(result.reason,delivery.reason);assert.deepEqual(result.provenance,JSON.parse(delivery.provenance));assert.equal(result.executionPermission,'none');
  const artifact=rows(tables,'execution_artifacts').find(a=>a.attempt_id===attempt.id);
  if(delivery.late){assert.equal(dispatch.status,'late');assert.equal(result.status,'late');assert.equal(attempt.candidate_id,null);assert.equal(artifact,undefined,'late output never becomes a normal artifact');assert.equal(candidates.some(c=>JSON.parse(c.payload).binding.snapshotId===record.binding.snapshotId),false,'late output never becomes a Candidate');assert.equal(rows(tables,'revisions').some(r=>r.content_hash===delivery.content_hash),false,'late output is not a saved Revision');lateExecutionOutputs++;}
  else{assert.ok(artifact,'accepted original Attempt artifact must be preserved');assert.equal(artifact.content_hash,delivery.content_hash);assert.equal(artifact.sources,delivery.sources);assert.equal(result.candidateId,attempt.candidate_id);assert.ok(candidates.some(c=>c.id===attempt.candidate_id));}
  rawExecutionOutputs++;
  const operation=JSON.parse(snapshot.request.tools.text).operation;if(operation?.schema==='story-rewrite/v1'){
   const candidate=candidates.map(r=>JSON.parse(r.payload)).find(c=>c.binding.snapshotId===record.binding.snapshotId&&c.revisionId);assert.ok(candidate);const source=revision(tables,blobs,record.binding.expectedHead),points=Array.from(source.content.text),range=operation.range,replacement=JSON.parse(record.text).replacement;assert.equal(points.slice(range.start,range.start+range.length).join(''),range.quote);assert.equal(revision(tables,blobs,candidate.revisionId).content.text,points.slice(0,range.start).join('')+replacement+points.slice(range.start+range.length).join(''),'unselected Unicode and formatting bytes remain exact');unicodeRewrites++;
  }
 }
 assert.ok(tables.story_route_plans.some(p=>p.route_id===work.routeB&&p.plan_id===work.planId));
 const frozenA=handoff(tables,work.originalProduction.handoffId);assert.ok(frozenA);for(const s of frozenA.sources){const r=revision(tables,blobs,s.revisionId);assert.equal(r.object_id,s.documentId);assert.equal(r.content_hash,s.contentHash);}
 if(work.format==='serial'){
  assert.equal(rows(tables,'episode_positions').length,2);assert.ok(tables.story_route_plans.some(p=>p.route_id===work.routeB&&p.plan_id===work.singlePlanId&&p.kind==='single'));assert.ok(tables.story_route_threads.some(p=>p.route_id===work.routeB));assert.ok(unicodeRewrites>0);assert.ok(rawExecutionOutputs>=8);
  assert.deepEqual(records.slice(0,7).map(r=>r.targetId),['1-outline','1-script','2-outline','2-script','1-script','2-outline','2-script']);
  assert.match(revision(tables,blobs,work.manualOutlineRevision).content.text,/B 人工已确认写信人/);
  const manual=rows(tables,'working_drafts').find(d=>d.object_id===work.preservedHuman.objectId&&d.branch_id===work.preservedHuman.branchId&&d.actor_id===work.member.actorId);assert.equal(manual?.text,work.preservedHuman.text,'final preserved full manual draft');
  const frozenB=handoff(tables,work.finalBProduction.handoffId);assert.ok(frozenB);assert.deepEqual(stable(frozenB.sources.map(s=>({objectId:s.documentId,revisionId:s.revisionId,selection:s.selection}))),stable(work.finalBProduction.sources));assert.ok(frozenB.sources.every(s=>s.selection.planId===work.planId));
 }else{assert.equal(rows(tables,'episode_positions').length,0);assert.equal(records.length,0);assert.equal(candidates.length,0);}
 return {routes:routes.size,directions:tables.story_route_directions.length,routeDocuments:tables.story_route_documents.length,planAssociations:tables.story_route_plans.length,threadAssociations:tables.story_route_threads.length,aiOrigins:origins.length,rawExecutionOutputs,lateExecutionOutputs,unicodeRewrites};
}

export function originalA(tables,work){return {route:tables.story_routes.filter(r=>r.id===work.routeA),documents:tables.story_route_documents.filter(r=>r.route_id===work.routeA),directions:tables.story_route_directions.filter(r=>r.route_id===work.routeA),formal:rows(tables,'branch_objects').filter(r=>r.branch_id===work.branchId),drafts:rows(tables,'working_drafts').filter(r=>r.branch_id===work.branchId),production:handoff(tables,work.originalProduction.handoffId)};}

const deniedRead=fn=>assert.throws(fn,error=>['EPERM','EACCES'].includes(error.code));
async function deniedExternalNetwork(){return new Promise(resolve=>{const socket=createConnection({host:'192.0.2.1',port:9});socket.setTimeout(1000,()=>{socket.destroy();resolve(false);});socket.once('error',error=>resolve(['EPERM','EACCES'].includes(error.code)));socket.once('connect',()=>{socket.destroy();resolve(false);});});}
async function deniedLocalListener(){return new Promise(resolve=>{const server=createServer();server.once('error',error=>resolve(['EPERM','EACCES'].includes(error.code)));server.listen(0,'127.0.0.1',()=>server.close(()=>resolve(false)));});}
function credentialState(directory){const db=new DatabaseSync(join(directory,'metadata.sqlite'),{readOnly:true});try{assert.equal(db.prepare('PRAGMA user_version').get().user_version,23);for(const r of db.prepare('SELECT token_hash FROM review_sessions').all())assert.ok(r.token_hash.startsWith('backup-disabled:'));for(const r of db.prepare('SELECT token_hash,session_hash FROM approval_grants').all()){assert.ok(r.token_hash.startsWith('backup-disabled:'));assert.ok(r.session_hash.startsWith('backup-disabled:'));}for(const r of db.prepare('SELECT lease_key_hash FROM execution_attempts').all())assert.ok(r.lease_key_hash.startsWith('backup-disabled:'));}finally{db.close();}}

function application(core,e){const app=createWorkspaceApplication({core,reviewHost:()=>core}),context=app.createContext({actorId:e.member.actorId,entries:new Map([[e.projectId,{projectId:e.projectId,branchId:e.branchId,actorId:e.member.actorId,members:[e.member],session:core.openReviewSession(e.projectId,e.member.actorId),actions}]])});return {call:(method,input={})=>app.invoke(context,{version:'workbench/writing/v1',method,input:method==='answerReview'?input:{projectId:e.projectId,...input}}),close:()=>app.close()};}

export async function restoreStory(backup,destination,expectedFile,mode){
 assert.ok(['offline','localhost'].includes(mode));const e=JSON.parse(readFileSync(expectedFile)),work=e.work;deniedRead(()=>readFileSync(join(e.original,work.projectId,'metadata.sqlite')));for(const path of e.deniedDirectories)deniedRead(()=>readdirSync(path));assert.equal(await deniedExternalNetwork(),true);if(mode==='offline')assert.equal(await deniedLocalListener(),true);
 const restored=restoreBackup({backup,destination});assert.deepEqual(facts(restored.projectDirectory),e.tables,'all initial SQLite facts');assert.deepEqual(contentBytes(restored.projectDirectory),e.blobs,'every original blob byte');credentialState(restored.projectDirectory);assert.equal(existsSync(join(destination,'private')),false);assert.deepEqual(assertStoryRelations({tables:facts(restored.projectDirectory),blobs:contentBytes(restored.projectDirectory),work,records:e.records}),e.semantic);
 const core=new Core(destination,{members:[work.member],confirm:async(_view,challenge)=>challenge});let app,host,call,starts=0,closed=false;
 const forbidStart=()=>{starts++;throw Error('restoration cannot start an executor');};
 try{
  if(mode==='offline'){app=application(core,work);call=app.call;}
  else{
   host=await startWorkspace({root:destination,policy:{actorIds:[work.member.actorId],projects:[{projectId:work.projectId,branchId:work.branchId,members:[work.member],access:[{actorId:work.member.actorId,actions}]}]},writingStart:forbidStart,discussionStart:forbidStart,mediaRuntime:createMediaRuntime()});
   const url=new URL(host.url),response=await fetch(url.origin+'/api/connect',{method:'POST',headers:{Origin:url.origin,'Content-Type':'application/json'},body:JSON.stringify({key:url.hash.slice(1)})}),cookie=response.headers.get('set-cookie')?.split(';')[0];assert.ok(cookie);call=async(method,input={})=>{const response=await fetch(url.origin+'/api/v1',{method:'POST',headers:{Origin:url.origin,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify({version:'workbench/writing/v1',method,input:method==='answerReview'?input:{projectId:work.projectId,...input}})}),value=await response.json();assert.ok(value.ok,method+': '+JSON.stringify(value.error));return value.result;};
  }
  const route=await call('readStoryRoute',{routeId:work.routeB}),choice=route.documents.find(d=>d.objectId===work.continuation.objectId);assert.ok(choice);const base=await call('readStoryRevision',{objectId:choice.objectId,revisionId:work.continuation.revisionId});assert.equal(base.content.text,work.continuation.text);
  const selected=await call('selectStoryRevision',{commandId:newId(),routeId:work.routeB,objectId:choice.objectId,revisionId:base.revisionId,expectedDocumentVersion:choice.routeVersion,carryReferences:true}),document=await call('readStoryDocument',{routeId:work.routeB,objectId:choice.objectId,directionId:selected.branchId,revisionId:null}),draft=document.directions.find(d=>d.branchId===selected.branchId).draft;
  assert.equal(draft.text,base.content.text);const text=base.content.text+'\n\n【'+(mode==='offline'?'完全断网':'仅本机网络')+'独立恢复后的人工续稿：保留原历史和准确来源。】\n',saved=await call('saveDraft',{commandId:newId(),objectId:choice.objectId,branchId:selected.branchId,baseRevisionId:base.revisionId,expectedDraftVersion:draft.version,text}),retained=await call('retainVersion',{commandId:newId(),objectId:choice.objectId,branchId:selected.branchId,expectedDraftVersion:saved.version,versionName:'独立恢复后人工续稿'});
  const retainedView=await call('readStoryRevision',{objectId:choice.objectId,revisionId:retained.revisionId});assert.equal(retainedView.content.text,text);assert.deepEqual(retainedView.inputs,base.inputs);assert.equal(retainedView.author.actorId,work.member.actorId);
  const formal=core.query({projectId:work.projectId,type:'branchObject',branchId:work.branchId,objectId:choice.objectId}),review=await call('prepareReview',{commandId:newId(),objectId:choice.objectId,revisionId:retained.revisionId,expectedSelection:formal.selectionVersion,reason:'在隔离恢复库阅读准确续稿后独立人工批准',action:'approveRevision',baseline:'retain'});assert.equal(review.view.target.content.text,text);await call('answerReview',{reviewId:review.reviewId,answer:review.challenge});
  const after=facts(restored.projectDirectory),afterBytes=contentBytes(restored.projectDirectory);assert.deepEqual(originalA(after,work),e.originalA,'A choices, drafts and prior production stay exact');assert.equal(starts,0);
  const allowedAdditions=new Set(['branches','branch_objects','working_drafts','creative_directions','story_route_directions','revisions','revision_names','events','receipts','review_sessions','approval_grants','decisions']);
  for(const [table,beforeRows]of Object.entries(e.tables)){
   const actual=after[table];assert.ok(Array.isArray(actual));
   if(table==='story_routes'){assert.equal(actual.length,beforeRows.length);for(const before of beforeRows){const next=actual.find(r=>r.id===before.id);assert.deepEqual(next,before.id===work.routeB?{...before,version:before.version+1}:before);}continue;}
   if(table==='story_route_documents'){assert.equal(actual.length,beforeRows.length);for(const before of beforeRows){const next=actual.find(r=>r.route_id===before.route_id&&r.object_id===before.object_id);assert.deepEqual(next,before.route_id===work.routeB&&before.object_id===choice.objectId?{...before,branch_id:selected.branchId,revision_id:base.revisionId,version:before.version+1}:before);}continue;}
   if(table==='sqlite_sequence'){assert.equal(actual.length,beforeRows.length);for(const before of beforeRows){const next=actual.find(r=>r.name===before.name);assert.deepEqual(next,before.name==='events'?{...before,seq:before.seq+4}:before);}continue;}
   for(const before of beforeRows)assert.ok(actual.some(row=>canonical(row)===canonical(before)),table+' original row remains exact');if(!allowedAdditions.has(table))assert.deepEqual(actual,beforeRows,table+' must not be regenerated or changed');
  }
  const oldEvents=new Set(e.tables.events.map(r=>r.command_id)),newEvents=after.events.filter(r=>!oldEvents.has(r.command_id));assert.deepEqual(newEvents.map(e=>e.type).sort(),['selectStoryRevision','saveDraft','saveDraftVersion','approveRevision'].sort(),'only explicit manual commands append events');
  assert.equal(after.revisions.length,e.tables.revisions.length+1);assert.equal(after.decisions.length,e.tables.decisions.length+1);assert.equal(after.story_route_directions.length,e.tables.story_route_directions.length+1);for(const [name,bytes]of Object.entries(e.blobs))assert.equal(afterBytes[name],bytes,'original body '+name);assert.deepEqual(Object.keys(afterBytes).filter(name=>!(name in e.blobs)),[retained.contentHash]);
  const current=await call('readStoryRoute',{routeId:work.routeB});assert.equal(current.documents.find(d=>d.objectId===choice.objectId).revisionId,retained.revisionId);assert.equal(core.query({projectId:work.projectId,type:'branchObject',branchId:work.branchId,objectId:choice.objectId}).selection,formal.selection);assert.ok(core.query({projectId:work.projectId,type:'reviewHistory',branchId:work.branchId,objectId:choice.objectId}).some(r=>r.revisionId===retained.revisionId&&r.action==='approveRevision'));
  app?.close();app=null;await host?.close();host=null;closed=true;
  return {ok:true,format:work.format,origin:work.origin,mode,allInitialFactsAndBytesEqual:true,storyTables:storyTables.length,semantic:e.semantic,originalSourceAndPrivateReadDenied:true,externalNetworkDenied:true,localhostDenied:mode==='offline',originalHttpContinuation:mode==='localhost',restoredCredentialsDisabled:true,manualNewDirectionRetainAndSeparateApproval:true,originalAUnchanged:true,originalExecutionAndAuthorizationFactsUnchanged:true,allOriginalRowsAndBytesPreserved:true,automaticModelStarts:starts,realModelCalls:0,resourcesClosed:closed};
 }finally{app?.close();await host?.close();}
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{console.log(JSON.stringify(await restoreStory(...process.argv.slice(2))));}catch(error){console.error(error.stack);process.exitCode=1;}
}
