import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {setup} from './p0b-support.mjs';
import {newId} from '../src/core.mjs';
import {createWorkspaceApplication} from '../src/workspace-application.mjs';
import {createWritingService} from '../src/writing-service.mjs';
import {controlledCreator,creatorCommandId} from '../src/controlled-creator.mjs';
import {createBackup,restoreBackup} from '../src/backup.mjs';
import {validateStoryRouteFacts} from '../src/story-routes.mjs';
import {facts,contentBytes} from './p0d-support.mjs';

const parent=resolve('tmp/u2/sm/unit');mkdirSync(parent,{recursive:true});
const executor={id:'codex-cli',version:'synthetic',model:'synthetic-story-creation'};
function fixture(t){
  const s=setup(t,parent),session=s.core.openReviewSession(s.projectId,s.members[0].actorId),records=[];
  const start=async({core,projectId,policy,binding,commandId})=>{
    const command=(type,payload,key=newId())=>({projectId,commandId:key,type,expectedVersion:null,payload}),host=core.controlledExecutionHost(policy);
    const run=host.execute(command('createExecutionRun',{responsibility:'writing',binding,maxIterations:1,maxAttempts:1},commandId)),workerId='synthetic-story-creation';
    const lease=host.execute(command('claimExecutionWork',{workId:run.workId,workerId,leaseMs:60000}));host.submit(command('admitControlledSubmission',{attemptId:lease.attemptId,workerId}),lease.leaseKey,()=>({processId:process.pid}));
    const port=controlledCreator({core,projectId,policy,runId:run.runId,...lease,workerId,provenance:{executorId:executor.id,adapterVersion:'fixture',cliVersion:executor.version,model:executor.model,sessionId:'synthetic-only'}}),context=await port.call({tool:'readContext',arguments:{}}),snapshot=core.query({projectId,type:'contextSnapshot',snapshotId:binding.snapshotId});
    records.push({authorizationId:policy.authorizationId,targetId:snapshot.request.creation.targetId,binding,snapshot});
    const operation=JSON.parse(snapshot.request.tools.text).operation,text=operation?.schema==='story-rewrite/v1'?JSON.stringify({schema:'story-rewrite-result/v1',replacement:'新主角🌧'}):'合成成果 '+snapshot.request.creation.targetId+'\n'+snapshot.materials.map(m=>m.text).join('\n')+'\n人物行动与对白。';
    const completion=port.call({tool:'submitCandidate',arguments:{requestId:context.requestId,output:{schema:'text/v1',text},sources:context.sources}});
    return {runId:run.runId,completion};
  };
  const writing=createWritingService({core:s.core,runtime:{executor},start}),app=createWorkspaceApplication({core:s.core,writingService:writing,reviewHost:()=>s.core});t.after(async()=>{await writing.close();app.close();});
  const entry={actorId:s.members[0].actorId,projectId:s.projectId,branchId:s.branch,session,actions:['edit','organize','createWriting','controlAgent','executeAgent','approveRevision','adoptRevision'],members:s.members},context=app.createContext({actorId:entry.actorId,entries:new Map([[s.projectId,entry]])});
  const call=(method,input)=>app.invoke(context,{version:'workbench/writing/v1',method,input:{projectId:s.projectId,...input}}),routeRead=(type,p={})=>s.core.queryForMember({projectId:s.projectId,type,homeBranchId:s.branch,...p},session),edit=(type,p,key=newId())=>s.core.executeHumanRevision(s.command(type,{homeBranchId:s.branch,...p},{commandId:key}),session);
  const basisId=s.core.execute(s.command('createDocument',{name:'A 总纲',purpose:'outline',episodeId:null})).objectId,basis=s.revision(basisId,'合成设定：女儿第一集误信来信，第二集决定查明真相。');
  s.core.executeHumanRevision(s.command('saveDraft',{homeBranchId:s.branch,branchId:s.branch,objectId:basisId,baseRevisionId:basis.revisionId,expectedDraftVersion:0,text:'A 线未留版的人工内容'}),session);
  const episodes=[1,2].map(n=>s.core.execute(s.command('createEpisode',{name:'第 '+n+' 集',position:n})).objectId),a=routeRead('storyRoute',{routeId:routeRead('storyRoutes').routes[0].routeId}),b=edit('forkStoryRoute',{routeId:a.routeId,expectedVersion:a.version,expectedToken:a.token,name:'B 故事'});
  const organize={routeId:b.routeId,commandId:newId(),title:'B 两集创作',instruction:'完成两集大纲与剧本，后继准确承接前稿。',basis:{objectId:basisId,revisionId:basis.revisionId,branchId:s.branch},episodeIds:episodes,output:'script',existing:[]};
  const read=planId=>call('readCreationPlan',{routeId:b.routeId,planId}),wait=async(planId,predicate)=>{const deadline=Date.now()+8000;while(Date.now()<deadline){const p=await read(planId);if(predicate(p))return p;await new Promise(resolve=>setTimeout(resolve,10));}assert.fail('story creation did not reach expected state: '+JSON.stringify(await read(planId)));};
  return {...s,session,call,routeRead,edit,records,a,b,basisId,basis,episodes,organize,read,wait};
}

test('B owns blank future manuscripts and regenerates only actual successors after an exact human outline attachment',async t=>{
  const s=fixture(t),aBefore=s.routeRead('storyRoute',{routeId:s.a.routeId}),aDraft=s.core.queryForMember({projectId:s.projectId,type:'workspaceDocument',branchId:s.branch,objectId:s.basisId},s.session).directions[0].draft;
  const organized=await s.call('organizeCreation',s.organize);assert.deepEqual(await s.call('organizeCreation',s.organize),organized);
  let plan=await s.read(organized.planId);
  assert.equal(plan.targets.length,5);assert.equal(s.routeRead('storyPlans',{routeId:s.b.routeId}).length,1);assert.deepEqual(s.routeRead('storyPlans',{routeId:s.a.routeId}),[]);
  for(const target of plan.targets.filter(t=>t.role!=='basis')){
    assert.notEqual(target.branchId,s.branch);assert.equal(target.currentHead,null);assert.equal(target.binding,null);assert.equal(s.query('revisions',{objectId:target.objectId}).length,0);
    assert.ok(s.routeRead('storyHistory',{routeId:s.b.routeId,objectId:target.objectId,offset:0,limit:10}).directions.some(d=>d.branchId===target.branchId));
  }
  const request={routeId:s.b.routeId,commandId:newId(),planId:plan.planId,expectedPlanVersion:1,selection:null,maxCalls:4,expiresAt:null};
  await s.call('startCreation',request);plan=await s.wait(plan.planId,p=>p.delivery.ready);
  assert.deepEqual(s.records.map(r=>r.targetId),['1-outline','1-script','2-outline','2-script']);
  assert.equal(new Set(s.records.map(r=>r.authorizationId)).size,1);
  const outline=plan.targets.find(t=>t.id==='1-outline'),choice=s.routeRead('storyRoute',{routeId:s.b.routeId}).documents.find(d=>d.objectId===outline.objectId),direction=s.edit('selectStoryRevision',{routeId:s.b.routeId,objectId:outline.objectId,revisionId:outline.binding.revisionId,expectedDocumentVersion:choice.routeVersion,carryReferences:true});
  s.core.executeHumanRevision(s.command('saveDraft',{homeBranchId:s.branch,branchId:direction.branchId,objectId:outline.objectId,baseRevisionId:outline.binding.revisionId,expectedDraftVersion:1,text:'B 人工新大纲：女儿已经知道写信人，后继必须据此改变。'}),s.session);
  const retained=s.core.executeHumanRevision(s.command('saveDraftVersion',{homeBranchId:s.branch,branchId:direction.branchId,objectId:outline.objectId,expectedDraftVersion:2}),s.session);
  const attach={routeId:s.b.routeId,commandId:newId(),planId:plan.planId,expectedPlanVersion:1,targetId:outline.id,reference:{objectId:outline.objectId,revisionId:retained.revisionId,branchId:direction.branchId}};
  const attached=await s.call('attachCreationResult',attach);assert.deepEqual(await s.call('attachCreationResult',attach),attached);
  await s.call('recoverCreation',{routeId:s.b.routeId,planId:plan.planId});await new Promise(resolve=>setTimeout(resolve,30));assert.equal(s.records.length,4,'old authorization cannot follow changed human source');
  plan=await s.read(plan.planId);assert.deepEqual(plan.generationTargetIds,['1-script','2-outline','2-script']);
  const fresh=await s.call('startCreation',{...request,commandId:newId(),expectedPlanVersion:plan.version,maxCalls:3});plan=await s.wait(plan.planId,p=>p.delivery.ready);
  assert.deepEqual(s.records.slice(4).map(r=>r.targetId),['1-script','2-outline','2-script']);assert.ok(s.records.slice(4).every(r=>r.authorizationId===fresh.authorizationId));
  const firstScript=plan.targets.find(t=>t.id==='1-script'),secondOutline=plan.targets.find(t=>t.id==='2-outline'),secondScript=plan.targets.find(t=>t.id==='2-script');
  assert.ok(firstScript.revision.inputs.some(i=>i.revisionId===retained.revisionId));assert.match(firstScript.revision.content.text,/女儿已经知道写信人/);
  assert.ok(secondOutline.revision.inputs.some(i=>i.revisionId===firstScript.binding.revisionId));assert.ok(secondScript.revision.inputs.some(i=>i.revisionId===secondOutline.binding.revisionId));assert.match(secondScript.revision.content.text,/女儿已经知道写信人/);
  assert.deepEqual(s.routeRead('storyRoute',{routeId:s.a.routeId}),aBefore);assert.deepEqual(s.core.queryForMember({projectId:s.projectId,type:'workspaceDocument',branchId:s.branch,objectId:s.basisId},s.session).directions[0].draft,aDraft);
  for(const method of ['readCreationPlan','readScreenplayOutput','recoverCreation'])await assert.rejects(()=>s.call(method,{routeId:s.a.routeId,planId:plan.planId}),/STORY_PLAN_MISMATCH/);
  await assert.rejects(()=>s.call('startCreation',{...request,routeId:s.a.routeId,commandId:newId()}),/STORY_PLAN_MISMATCH/);
  await assert.rejects(()=>s.call('startCreation',Object.fromEntries(Object.entries({...request,commandId:newId()}).filter(([k])=>k!=='routeId'))),/STORY_PLAN_MISMATCH/);
  assert.deepEqual(await s.call('listCreationPlans',{routeId:s.a.routeId}),[]);assert.deepEqual((await s.call('listCreationPlans',{routeId:s.b.routeId})).map(p=>p.planId),[plan.planId]);
  const before=facts(join(s.root,s.projectId)),bytes=contentBytes(join(s.root,s.projectId)),backup=join(s.root,'backup');createBackup({root:s.root,projectId:s.projectId,destination:backup});const restored=restoreBackup({backup,destination:join(s.root,'restored')});assert.deepEqual(facts(restored.projectDirectory),before);assert.deepEqual(contentBytes(restored.projectDirectory),bytes);
  const forged=structuredClone(before),version=forged.creation_plan_versions.find(v=>v.plan_id===plan.planId),payload=JSON.parse(version.payload);payload.targets.find(t=>t.id==='1-outline').branchId=s.branch;version.payload=JSON.stringify(payload);assert.throws(()=>validateStoryRouteFacts(forged,s.projectId),/BACKUP_STORY_RELATION_MISMATCH/);
});

test('partial route organization preserves reserved ownership and original child receipts after direction and plan failures',async t=>{
  const s=fixture(t),db=new DatabaseSync(join(s.root,s.projectId,'metadata.sqlite'));t.after(()=>db.close());
  const planId=creatorCommandId(s.organize.commandId,'plan');db.exec("CREATE TRIGGER story_link_fault BEFORE INSERT ON story_route_plans BEGIN SELECT RAISE(ABORT,'synthetic link failure'); END;");
  await assert.rejects(()=>s.call('organizeCreation',s.organize),/synthetic link failure/);assert.equal(s.query('documents').length,1);assert.equal(s.query('creationPlans',{branchId:s.branch}).length,0);
  const start={commandId:newId(),planId,expectedPlanVersion:1,selection:null,maxCalls:4,expiresAt:null};await assert.rejects(()=>s.call('startCreation',{...start,routeId:s.b.routeId}),/STORY_PLAN_MISMATCH/);await assert.rejects(()=>s.call('startCreation',start),/CREATION_PLAN_NOT_FOUND/);assert.equal(s.query('projectControl').authorizations.length,0);db.exec('DROP TRIGGER story_link_fault');
  db.exec("CREATE TRIGGER story_direction_fault BEFORE INSERT ON story_route_directions WHEN NEW.branch_id<> '"+s.branch+"' BEGIN SELECT RAISE(ABORT,'synthetic direction failure'); END;");
  await assert.rejects(()=>s.call('organizeCreation',s.organize),/synthetic direction failure/);
  assert.equal(s.routeRead('storyPlan',{planId}).routeId,s.b.routeId);const documents=s.query('documents').length;
  assert.equal(s.query('projectControl').authorizations.length,0);db.exec('DROP TRIGGER story_direction_fault');
  db.exec("CREATE TRIGGER story_plan_fault BEFORE INSERT ON creation_plan_versions BEGIN SELECT RAISE(ABORT,'synthetic plan failure'); END;");
  await assert.rejects(()=>s.call('organizeCreation',s.organize),/synthetic plan failure/);assert.ok(s.query('documents').length>=documents);
  const afterTargets=facts(join(s.root,s.projectId)),branches=afterTargets.branches.length,documentCount=s.query('documents').length;db.exec('DROP TRIGGER story_plan_fault');
  s.core.execute(s.command('renameObject',{objectId:s.episodes[0],name:'改名后的第一集'},{expectedVersion:s.query('episode',{objectId:s.episodes[0]}).version}));
  const result=await s.call('organizeCreation',s.organize);assert.equal(result.planId,planId);assert.equal(s.query('documents').length,documentCount);assert.equal(facts(join(s.root,s.projectId)).branches.length,branches);
  assert.match((await s.read(planId)).targets.find(t=>t.id==='1-outline').instruction,/第 1 集的完整大纲/);
  await assert.rejects(()=>s.call('organizeCreation',{...s.organize,title:'同键换意图'}),/IDEMPOTENCY_CONFLICT/);
  assert.deepEqual(await s.call('organizeCreation',s.organize),result);
});

test('a shared exact existing outline becomes a B-owned writable target without inheriting the A draft',async t=>{
  const s=fixture(t),objectId=s.core.execute(s.command('createDocument',{name:'A 手写第一集大纲',purpose:'outline',episodeId:s.episodes[0]})).objectId,r=s.revision(objectId,'A 已保存大纲，B 明确复用这个准确版本。');
  s.core.executeHumanRevision(s.command('saveDraft',{homeBranchId:s.branch,branchId:s.branch,objectId,baseRevisionId:r.revisionId,expectedDraftVersion:0,text:'A 尚未留版的不同结局'}),s.session);
  const aBefore=s.routeRead('storyRoute',{routeId:s.a.routeId}),input={...s.organize,existing:[{episodeId:s.episodes[0],role:'outline',objectId,revisionId:r.revisionId,branchId:s.branch}]},organized=await s.call('organizeCreation',input),plan=await s.read(organized.planId),outline=plan.targets.find(t=>t.id==='1-outline');
  assert.notEqual(outline.branchId,s.branch);assert.equal(outline.binding.revisionId,r.revisionId);const document=s.core.queryForMember({projectId:s.projectId,type:'workspaceDocument',branchId:s.branch,objectId},s.session);assert.equal(document.directions.find(d=>d.branchId===outline.branchId).draft.text,'A 已保存大纲，B 明确复用这个准确版本。');assert.equal(document.directions.find(d=>d.branchId===s.branch).draft.text,'A 尚未留版的不同结局');
  await s.call('startCreation',{routeId:s.b.routeId,commandId:newId(),planId:plan.planId,expectedPlanVersion:1,selection:null,maxCalls:3,expiresAt:null});await s.wait(plan.planId,p=>p.delivery.ready);assert.deepEqual(s.records.map(r=>r.targetId),['1-script','2-outline','2-script']);assert.deepEqual(s.routeRead('storyRoute',{routeId:s.a.routeId}),aBefore);
  await assert.rejects(()=>s.call('attachCreationResult',{routeId:s.b.routeId,commandId:newId(),planId:plan.planId,expectedPlanVersion:1,targetId:'1-outline',reference:{objectId,revisionId:r.revisionId,branchId:s.branch}}),/STORY_PLAN_TARGET_MISMATCH/);
  const {planId,branchId,title,instruction,targets}=plan;assert.throws(()=>s.core.executeHumanRevision(s.command('saveCreationPlan',{planId,branchId,expectedPlanVersion:1,title,instruction,targets:targets.map(({id,objectId,branchId,episodeId,role,dependsOn,output,instruction})=>({id,objectId,branchId:id==='1-outline'?s.branch:branchId,episodeId,role,dependsOn,output,instruction}))}),s.session),/STORY_PLAN_TARGET_MISMATCH/);assert.equal((await s.read(plan.planId)).version,1);
});

test('a same-document single rewrite retains both source bindings while loading the exact body once',async t=>{
  const s=fixture(t),before=s.routeRead('storyRoute',{routeId:s.b.routeId}),document=before.documents.find(d=>d.objectId===s.basisId),prepared=await s.call('prepareStoryDraft',{routeId:s.b.routeId,objectId:s.basisId,commandId:newId(),expectedDocumentVersion:document.routeVersion,sourceRevisionId:s.basis.revisionId,instruction:'只替换明确选中的人物称呼。',materials:[],range:{start:5,length:2,quote:'女儿'}});
  const plan=await s.read(prepared.planId),source=plan.bindings.find(b=>b.targetId==='source'),start=plan.bindings.find(b=>b.targetId==='draft');assert.ok(source&&start);assert.notEqual(source.bindingId,start.bindingId);
  await s.call('startCreation',{routeId:s.b.routeId,commandId:newId(),planId:plan.planId,expectedPlanVersion:1,selection:null,maxCalls:1,expiresAt:null,targetIds:['draft']});const finished=await s.wait(plan.planId,p=>p.targets.find(t=>t.id==='draft').binding.origin==='automatic'),result=finished.targets.find(t=>t.id==='draft');
  assert.equal(s.records.length,1);assert.deepEqual(new Set(s.records[0].snapshot.request.creation.bindingIds),new Set([source.bindingId,start.bindingId]));assert.equal(s.records[0].snapshot.materials.length,1);
  assert.equal(result.revision.content.text,'合成设定：新主角🌧第一集误信来信，第二集决定查明真相。');assert.equal(s.query('revision',{revisionId:s.basis.revisionId}).content.text,'合成设定：女儿第一集误信来信，第二集决定查明真相。');assert.deepEqual(s.routeRead('storyRoute',{routeId:s.b.routeId}),before);
  assert.equal(s.query('candidateForRevision',{revisionId:result.binding.revisionId}).schema,'agent-candidate/v2');assert.equal(s.routeRead('storyRevision',{objectId:s.basisId,revisionId:result.binding.revisionId}).aiOrdinal,1);
  const stored=facts(join(s.root,s.projectId)),bytes=contentBytes(join(s.root,s.projectId)),backup=join(s.root,'single-backup');createBackup({root:s.root,projectId:s.projectId,destination:backup});const restored=restoreBackup({backup,destination:join(s.root,'single-restored')});assert.deepEqual(facts(restored.projectDirectory),stored);assert.deepEqual(contentBytes(restored.projectDirectory),bytes);
});

test('an explicitly linked empty single draft can generate without a fabricated source revision',async t=>{
  const s=fixture(t),document=s.edit('createStoryDocument',{routeId:s.b.routeId,name:'从空白开始',purpose:'script',episodeId:null}),choice=s.routeRead('storyRoute',{routeId:s.b.routeId}).documents.find(d=>d.objectId===document.objectId),prepared=await s.call('prepareStoryDraft',{routeId:s.b.routeId,objectId:document.objectId,commandId:newId(),expectedDocumentVersion:choice.routeVersion,sourceRevisionId:null,instruction:'从这一句想法开始写完整短片。',materials:[],range:null});
  assert.equal(s.query('revisions',{objectId:document.objectId}).length,0);assert.equal((await s.read(prepared.planId)).bindings.length,0);
  await s.call('startCreation',{routeId:s.b.routeId,commandId:newId(),planId:prepared.planId,expectedPlanVersion:1,selection:null,maxCalls:1,expiresAt:null,targetIds:['draft']});const finished=await s.wait(prepared.planId,p=>p.delivery.ready);
  assert.equal(s.records.length,1);assert.equal(s.records[0].binding.expectedHead,null);assert.deepEqual(s.records[0].snapshot.materials,[]);assert.deepEqual(s.records[0].snapshot.request.creation.bindingIds,[]);assert.ok(finished.targets[0].revision.content.text.trim());assert.equal(s.query('revisions',{objectId:document.objectId}).length,1);
  assert.equal(s.routeRead('storyRevision',{objectId:document.objectId,revisionId:finished.targets[0].binding.revisionId}).aiOrdinal,1);
  const stored=facts(join(s.root,s.projectId)),bytes=contentBytes(join(s.root,s.projectId)),backup=join(s.root,'empty-backup');createBackup({root:s.root,projectId:s.projectId,destination:backup});const restored=restoreBackup({backup,destination:join(s.root,'empty-restored')});assert.deepEqual(facts(restored.projectDirectory),stored);assert.deepEqual(contentBytes(restored.projectDirectory),bytes);
});

test('the explicit default route continues unlinked legacy arrangements without relinking them into B',async t=>{
  const s=fixture(t),{routeId,...legacy}=s.organize,organized=await s.call('organizeCreation',legacy);
  assert.equal(s.routeRead('storyPlan',{planId:organized.planId}),null);assert.deepEqual((await s.call('listCreationPlans',{routeId:s.a.routeId})).map(p=>p.planId),[organized.planId]);assert.deepEqual(await s.call('listCreationPlans',{routeId:s.b.routeId}),[]);
  assert.equal((await s.call('readCreationPlan',{routeId:s.a.routeId,planId:organized.planId})).planId,organized.planId);assert.equal((await s.call('readCreationOperation',{routeId:s.a.routeId,commandId:legacy.commandId})).savedPlan.planId,organized.planId);
  const request={routeId:s.a.routeId,commandId:newId(),planId:organized.planId,expectedPlanVersion:1,selection:null,maxCalls:4,expiresAt:null};await assert.rejects(()=>s.call('startCreation',{...request,routeId:s.b.routeId}),/STORY_PLAN_MISMATCH/);
  await s.call('startCreation',request);const deadline=Date.now()+8000;let plan;do{plan=await s.call('readCreationPlan',{routeId:s.a.routeId,planId:organized.planId});if(plan.delivery.ready)break;await new Promise(resolve=>setTimeout(resolve,10));}while(Date.now()<deadline);assert.equal(plan.delivery.ready,true);assert.equal(s.records.length,4);assert.equal(s.routeRead('storyPlan',{planId:organized.planId}),null);
});

test('source transfer writes only a B-owned brief and resumes the same saved draft after a partial retain failure',async t=>{
  const s=fixture(t),aBefore=s.routeRead('storyRoute',{routeId:s.a.routeId}),source={kind:'idea',text:'B 的明确新想法：末班车错过以后，两人决定走路回家。'},before=facts(join(s.root,s.projectId)),preview=await s.call('previewCreationSource',{routeId:s.b.routeId,source});assert.deepEqual(facts(join(s.root,s.projectId)),before);
  const input={routeId:s.b.routeId,commandId:newId(),source,previewHash:preview.previewHash,name:'B 创作简报',purpose:'intent',episodeId:null},db=new DatabaseSync(join(s.root,s.projectId,'metadata.sqlite'));t.after(()=>db.close());db.exec("CREATE TRIGGER story_transfer_fault BEFORE INSERT ON revisions BEGIN SELECT RAISE(ABORT,'synthetic retained transfer failure'); END;");
  await assert.rejects(()=>s.call('transferCreationSource',input),/synthetic retained transfer failure/);const partial=s.routeRead('storyRoute',{routeId:s.b.routeId}).documents.find(d=>d.name==='B 创作简报');assert.ok(partial);assert.notEqual(partial.branchId,s.branch);assert.equal(partial.revisionId,null);assert.equal(s.query('revisions',{objectId:partial.objectId}).length,0);assert.equal((await s.call('readCreationOperation',{routeId:s.b.routeId,commandId:input.commandId})).createdDocuments,1);db.exec('DROP TRIGGER story_transfer_fault');
  const transferred=await s.call('transferCreationSource',input);assert.equal(transferred.objectId,partial.objectId);assert.equal(transferred.branchId,partial.branchId);assert.deepEqual(await s.call('transferCreationSource',input),transferred);assert.equal(s.query('revision',{revisionId:transferred.revisionId}).content.text,source.text);
  const draft=s.core.queryForMember({projectId:s.projectId,type:'workspaceDocument',branchId:s.branch,objectId:transferred.objectId},s.session).directions.find(d=>d.branchId===transferred.branchId).draft,target={objectId:transferred.objectId,branchId:transferred.branchId,revisionId:transferred.revisionId,expectedDraftVersion:draft.version},extra={kind:'idea',text:'只在 B 简报中补充的结尾。'};
  await assert.rejects(()=>s.call('previewCreationSource',{routeId:s.a.routeId,source:extra,target}),/STORY_DOCUMENT_NOT_FOUND|STORY_PLAN_TARGET_MISMATCH/);
  const appendPreview=await s.call('previewCreationSource',{routeId:s.b.routeId,source:extra,target}),appended=await s.call('transferCreationSource',{...input,commandId:newId(),source:extra,target,previewHash:appendPreview.previewHash});assert.equal(appended.objectId,transferred.objectId);assert.equal(s.query('revision',{revisionId:appended.revisionId}).content.text,source.text+'\n\n'+extra.text);assert.deepEqual(s.routeRead('storyRoute',{routeId:s.a.routeId}),aBefore);
  const stored=facts(join(s.root,s.projectId)),bytes=contentBytes(join(s.root,s.projectId)),backup=join(s.root,'transfer-backup');createBackup({root:s.root,projectId:s.projectId,destination:backup});const restored=restoreBackup({backup,destination:join(s.root,'transfer-restored')});assert.deepEqual(facts(restored.projectDirectory),stored);assert.deepEqual(contentBytes(restored.projectDirectory),bytes);
});
