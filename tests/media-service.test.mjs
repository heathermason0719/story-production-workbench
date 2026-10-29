import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {setup} from './p0b-support.mjs';
import {newId} from '../src/core.mjs';
import {createMediaService} from '../src/media-service.mjs';
import {createWorkspaceApplication,WRITING_API_VERSION} from '../src/workspace-application.mjs';
import {syntheticMediaRuntime} from './media-service-fixture.mjs';
import {syntheticPNG} from '../src/image-codec.mjs';
import {startWorkspace} from '../src/workspace.mjs';
import {client} from './collaboration-fixture.mjs';
import {createBackup} from '../src/backup.mjs';
import {loadReuseSource} from '../src/media-reuse-source.mjs';
import {hash} from '../src/contracts.mjs';
import {createMediaRuntime} from '../src/media-runtime.mjs';

function fixture(t,options={},disabled=false){
 const parent=resolve('tmp/u2/p4-media/unit');mkdirSync(parent,{recursive:true});const s=setup(t,parent),actorId=s.members[0].actorId;
 const actions=['edit','organize','createWriting','approveRevision','adoptRevision','controlAgent','executeAgent'],entry={projectId:s.projectId,branchId:s.branch,actorId,actions,members:s.members,session:s.core.openReviewSession(s.projectId,actorId)};
 function createPlan(label='准确方案'){
  const document=s.core.execute(s.command('createDocument',{name:label+'剧本',purpose:'script',episodeId:null})),script=s.revision(document.objectId,'你好。再见。'),points=[...script.content.text];
  const shots=[0,3].map(start=>s.core.execute(s.command('createShot',{name:label+'镜头',displayNumber:start/3+1,episodeId:null,position:start/3+1,source:{documentId:document.objectId,documentVersion:document.version,revisionId:script.revisionId,contentHash:script.contentHash,start,end:start+3,text:points.slice(start,start+3).join('')}})));
  const character=s.core.execute(s.command('createAVReference',{kind:'Character',name:label+'人物',parentId:null,text:'合成人物',branchId:s.branch})),voice=s.core.execute(s.command('createAVReference',{kind:'VoiceProfile',name:label+'声音',parentId:character.objectId,text:'原角色声音描述',branchId:s.branch}));
  const cueId=newId(),ambientId=newId(),ref=r=>({objectId:r.objectId,revisionId:r.revisionId,contentHash:r.contentHash}),proposal={schema:'av-plan/v1',projectId:s.projectId,episodeId:null,shots:shots.map(x=>({shotId:x.objectId,description:'稳定镜头画面',references:[]})),cues:[{cueId,kind:'dialogue',shotIds:[shots[0].objectId],source:{shotId:shots[0].objectId,start:0,end:3,text:'你好。'},voice:ref(voice),instruction:'自然说话'},{cueId:ambientId,kind:'ambience',shotIds:[shots[0].objectId],source:null,voice:null,instruction:'雨声'}],requirements:[...shots.map(x=>({requirementId:newId(),targetType:'shot',targetId:x.objectId,medium:'image',description:'准确图片',references:[]})),{requirementId:newId(),targetType:'shot',targetId:shots[0].objectId,medium:'video',description:'准确视频',references:[]},{requirementId:newId(),targetType:'cue',targetId:cueId,medium:'audio',description:'准确对白',references:[]},{requirementId:newId(),targetType:'cue',targetId:ambientId,medium:'audio',description:'准确环境声',references:[]}]};
  const plan=s.core.execute(s.command('createAVPlan',{name:label,branchId:s.branch,episodeId:null,shotIds:shots.map(x=>x.objectId)})),revision=s.core.execute(s.command('saveAVRevision',{objectId:plan.objectId,branchId:s.branch,expectedHead:null,proposal}));return {plan,revision,proposal,script,document,voice,shots};
 }
 const selected=createPlan(),runtime=disabled?undefined:syntheticMediaRuntime(s.root,options),service=createMediaService({core:s.core,...(runtime?{runtime}:{})});t.after(()=>service.close());
 const call=(method,input={})=>service.invoke(method,{projectId:s.projectId,...input},entry);
 const input=(medium='image',plan=selected)=>({planId:plan.plan.objectId,planRevisionId:plan.revision.revisionId,requirementIds:plan.proposal.requirements.filter(r=>r.medium===medium&&(medium!=='audio'||r.description==='准确对白')).map(r=>r.requirementId),medium,configuration:{profileId:{image:'openai-image',video:'wan-video',audio:'qwen-voice'}[medium],options:{}},selectionMode:'automatic',maxCalls:medium==='image'?2:1,maxConcurrent:1,externalMaterialsAllowed:false});
 return {...s,...selected,entry,runtime,service,call,input,createPlan};
}
async function until(fn,predicate,timeout=8000){const start=Date.now();for(;;){const value=await fn();if(predicate(value))return value;if(Date.now()-start>timeout)throw Error('timed out: '+JSON.stringify(value));await new Promise(r=>setTimeout(r,25));}}
async function start(s,input=s.input()){const prepared=await s.call('prepareMedia',input),commandId=newId();assert.equal(prepared.ready,true,JSON.stringify(prepared.blockers));const request={commandId,preparationHash:prepared.preparationHash,request:prepared.request};await s.call('startMedia',request);return {request,read:()=>s.call('readMediaOperation',{requestId:commandId})};}

test('original application exposes pure media reads and rejects disabled start before any write',async t=>{
 const s=fixture(t,{},true),app=createWorkspaceApplication({core:s.core,mediaService:s.service,reviewHost:()=>s.core}),context=app.createContext({actorId:s.entry.actorId,entries:new Map([[s.projectId,s.entry]])});t.after(()=>app.close());
 const call=(method,input={})=>app.invoke(context,{version:WRITING_API_VERSION,method,input:{projectId:s.projectId,...input}}),before=s.query('events',{after:0,limit:200});
 const state=await call('readMediaState');assert.equal(state.plans.length,1);assert.equal(state.operations.length,0);
 const prepared=await call('prepareMedia',s.input());assert.equal(prepared.ready,false);assert.equal(prepared.blockers[0].code,'MEDIA_RUNTIME_NOT_CONFIGURED');
 await assert.rejects(()=>call('startMedia',{commandId:newId(),preparationHash:prepared.preparationHash,request:prepared.request}),/MEDIA_RUNTIME_NOT_CONFIGURED/);
 assert.deepEqual(s.query('events',{after:0,limit:200}),before);
});

test('pure preparation presents explicit Qwen voice assignment and blocks unsupported nonvoice generation',async t=>{
 const s=fixture(t),runtime=createMediaRuntime({audio:{allowNetwork:true,workspaceId:'synthetic-no-network',getApiKey:()=>{throw Error('must remain unread');}}}),service=createMediaService({core:s.core,runtime});t.after(()=>service.close());
 const input={projectId:s.projectId,...s.input('audio'),externalMaterialsAllowed:true},before=s.query('events',{after:0,limit:200}),missing=await service.invoke('prepareMedia',input,s.entry);
 assert.equal(missing.ready,false);assert.ok(missing.blockers.some(b=>b.code==='MEDIA_VOICE_ASSIGNMENT_REQUIRED'));
 const mapped=await service.invoke('prepareMedia',{...input,voiceAssignments:[{requirementId:input.requirementIds[0],voice:'xieshurou_v3.1'}]},s.entry);assert.equal(mapped.ready,true);assert.equal(mapped.request.config.parameters.voice,'xieshurou_v3.1');
 const nonvoice=await s.call('prepareMedia',{...s.input('audio'),requirementIds:[s.proposal.requirements.at(-1).requirementId]});assert.equal(nonvoice.ready,false);assert.ok(nonvoice.blockers.some(b=>b.code==='AUDIO_SOURCE_KIND'));assert.deepEqual(s.query('events',{after:0,limit:200}),before);
});

for(const medium of ['video','audio'])test('application '+medium+' uses original execution, readable bytes and restricted archived reuse without adopted inputs',async t=>{
 const s=fixture(t),op=await start(s,s.input(medium)),done=await until(op.read,x=>x.status==='complete'),target=done.targets[0],scope={planId:s.plan.objectId,planRevisionId:s.revision.revisionId,requirementId:target.requirementId};
 assert.equal(done.usage.calls,1);assert.equal(s.runtime.adapters[medium].ledger()[0].submissions,1);const bytes=await s.call('readMediaBytes',{...scope,objectId:target.objectId,revisionId:target.revisionId});assert.equal(bytes.manifest.mimeType,medium==='video'?'video/mp4':'audio/wav');if(medium==='audio')assert.equal(bytes.manifest.voice.revisionId,s.voice.revisionId);
 assert.equal(s.query('branchObject',{branchId:s.branch,objectId:s.plan.objectId}).selection,null);await s.adopt(target.objectId,target.revisionId);
 const backup=join(s.root,'source-backup');createBackup({root:s.root,projectId:s.projectId,destination:backup});const qualification=join(s.root,'synthetic-qualification.json');writeFileSync(qualification,JSON.stringify({synthetic:true,noRealSupplierCall:true}));
 const source=loadReuseSource({backup,backupManifestHash:hash(readFileSync(join(backup,'manifest.json'))),qualification,qualificationHash:hash(readFileSync(qualification)),permission:'合成准确归档复用',kind:medium,revisionId:target.revisionId}),service=createMediaService({core:s.core,runtime:s.runtime,reuseSources:[source]});t.after(()=>service.close());
 const call=(method,p)=>service.invoke(method,{projectId:s.projectId,...p},s.entry),input={...scope,commandId:newId(),originHash:source.originHash,usage:'本人明确复用合成来源'};
 const reused=await call('reuseMedia',input);assert.equal(reused.manifest.externalCallMade,false);assert.equal(reused.manifest.contentHash,bytes.manifest.contentHash);assert.deepEqual(await call('reuseMedia',input),reused);
 const second=await call('reuseMedia',{...input,commandId:newId(),usage:'同需求第二份明确复用候选'});assert.equal(second.objectId,reused.objectId);assert.notEqual(second.revisionId,reused.revisionId);assert.equal((await call('readMediaOperation',{requestId:input.commandId})).result.revisionId,reused.revisionId);assert.equal(s.runtime.adapters[medium].ledger().length,1);
});

test('explicit image start completes without page reads and duplicate original key does not submit again or approve',async t=>{
 const s=fixture(t),beforeScript=s.query('revision',{revisionId:s.script.revisionId}),op=await start(s);
 await new Promise(r=>setTimeout(r,450));
 const complete=await until(op.read,x=>x.status==='complete');assert.equal(complete.targets.length,2);assert.equal(complete.usage.calls,2);
 await s.call('startMedia',op.request);await s.call('continueMedia',{requestId:op.request.commandId});
 assert.equal(s.runtime.adapters.image.ledger().length,2);assert.ok(s.runtime.adapters.image.ledger().every(x=>x.submissions===1));
 assert.equal(s.query('mediaUses',{branchId:s.branch}).length,2);
 assert.equal(s.query('branchObject',{branchId:s.branch,objectId:s.plan.objectId}).selection,null);
 for(const target of complete.targets){assert.equal(s.query('reviewHistory',{branchId:s.branch,objectId:target.objectId}).length,0);const materials=await s.call('readMediaMaterials',{planId:s.plan.objectId,planRevisionId:s.revision.revisionId,requirementId:target.requirementId});assert.equal(materials.candidates[0].readable,true);assert.equal(materials.candidates[0].taskSelection.uses[0].origin,'automatic');}
 assert.deepEqual(s.query('revision',{revisionId:s.script.revisionId}),beforeScript);
});

for(const recovery of ['continue','reopen','group-reopen'])test('received automatic result with interrupted use append remains unfinished and '+recovery+' repairs only the original use',async t=>{
 const s=fixture(t),execute=s.core.executeHumanRevision.bind(s.core);let interrupt=true;
 s.core.executeHumanRevision=(command,...rest)=>{if(interrupt&&command.type==='recordMediaUse'&&command.payload.origin==='automatic')throw Object.assign(Error('synthetic use append interrupted'),{code:'SYNTHETIC_USE_APPEND_INTERRUPTED'});return execute(command,...rest);};
 const op=recovery==='group-reopen'?await groupStart(s):await start(s,{...s.input(),requirementIds:[s.proposal.requirements[0].requirementId],maxCalls:1});
 const received=await until(op.read,x=>x.targets.length===x.requirementIds.length&&x.targets.every(t=>t.status==='succeeded'&&t.revisionId));
 assert.notEqual(received.status,'complete');assert.equal(received.canContinue,true);assert.equal(s.query('mediaUses',{branchId:s.branch}).length,0);
 const runs=s.query('executionRuns'),authorizations=s.query('projectControl').authorizations,ledger=s.runtime.adapters.image.ledger();assert.equal(received.usage.calls,ledger.length);
 interrupt=false;let read=op.read;
 if(recovery==='continue')await s.call('continueMedia',{requestId:op.request.commandId});
 else{await s.service.close();const service=createMediaService({core:s.core});t.after(()=>service.close());read=()=>service.invoke('readMediaOperation',{projectId:s.projectId,requestId:op.request.commandId},s.entry);const reopened=await read();assert.notEqual(reopened.status,'complete');assert.equal(reopened.canContinue,true);assert.equal(s.query('mediaUses',{branchId:s.branch}).length,0);service.resume([s.entry]);}
 const complete=await until(read,x=>x.status==='complete');assert.equal(complete.canContinue,false);assert.equal(complete.targets.some(t=>t.diagnostic==='SYNTHETIC_USE_APPEND_INTERRUPTED'),false);assert.deepEqual(s.query('executionRuns'),runs);assert.deepEqual(s.query('projectControl').authorizations,authorizations);assert.deepEqual(s.runtime.adapters.image.ledger(),ledger);
 const uses=s.query('mediaUses',{branchId:s.branch});assert.equal(uses.length,received.targets.length);for(const target of received.targets){const use=uses.find(u=>u.intent.objectId===target.objectId);assert.equal(use.intent.revisionId,target.revisionId);assert.equal(use.intent.origin,'automatic');assert.equal(s.query('reviewHistory',{branchId:s.branch,objectId:target.objectId}).length,0);}
});

for(const intervention of ['stop','revoke','manual'])test('pending automatic use recovery preserves '+intervention+' priority without provider resubmission',async t=>{
 const s=fixture(t),execute=s.core.executeHumanRevision.bind(s.core);let interrupt=true;
 s.core.executeHumanRevision=(command,...rest)=>{if(interrupt&&command.type==='recordMediaUse'&&command.payload.origin==='automatic')throw Object.assign(Error('synthetic use append interrupted'),{code:'SYNTHETIC_USE_APPEND_INTERRUPTED'});return execute(command,...rest);};
 const prior=intervention==='manual'?await s.call('importMediaFile',await localInput(s)):null,op=await start(s,{...s.input(),requirementIds:[s.proposal.requirements[0].requirementId],maxCalls:1}),received=await until(op.read,x=>x.targets[0]?.status==='succeeded'&&x.targets[0]?.revisionId);
 assert.notEqual(received.status,'complete');
 if(intervention==='stop')await s.call('stopMedia',{commandId:newId(),requestId:op.request.commandId,objectIds:null,reason:'结果已经返回，本人停止自动选用',mode:'takeover'});
 if(intervention==='revoke'){const authorizationId=s.query('projectControl').authorizations[0].id;s.core.controlHost([{actorId:s.entry.actorId,actions:['revoke']}]).execute(s.command('revokeProductionAuthorization',{text:'撤销本次自动职责',authorizationId},{expectedVersion:s.query('projectControl').version}),s.entry.session);}
 if(intervention==='manual')await s.call('selectMedia',{commandId:newId(),requestId:op.request.commandId,objectId:prior.objectId,revisionId:prior.revisionId,expectedUseId:null,reason:'本人改选之前导入的候选'});
 await s.service.close();interrupt=false;const service=createMediaService({core:s.core});t.after(()=>service.close());service.resume([s.entry]);await new Promise(r=>setTimeout(r,100));
 const after=await service.invoke('readMediaOperation',{projectId:s.projectId,requestId:op.request.commandId},s.entry),uses=s.query('mediaUses',{branchId:s.branch});assert.equal(s.runtime.adapters.image.ledger()[0].submissions,1);assert.equal(after.usage.calls,1);
 if(intervention==='manual'){assert.equal(after.status,'complete');assert.equal(uses.length,1);assert.equal(uses[0].intent.origin,'human');assert.equal(uses[0].intent.revisionId,prior.revisionId);}
 else{assert.equal(uses.length,0);assert.notEqual(after.status,'complete');if(intervention==='stop')assert.equal(after.stopped,true);else assert.equal(after.targets[0].diagnostic,'AUTHORIZATION_REVOKED');}
});

test('two exact plans share one bounded user action and one in-flight slot',async t=>{
 const s=fixture(t,{image:{delayMs:100}}),second=s.createPlan('第二集方案'),base=s.input(),scopes=[s.input(),s.input('image',second)].map(({planId,planRevisionId,requirementIds})=>({planId,planRevisionId,requirementIds})),{planId,planRevisionId,requirementIds,...rest}=base;
 const op=await start(s,{...rest,scopes,maxCalls:4,maxConcurrent:1});let maxActive=0;
 const done=await until(async()=>{const v=await op.read();maxActive=Math.max(maxActive,v.usage.active);return v;},x=>x.status==='complete');
 assert.equal(done.children.length,2);assert.equal(done.usage.calls,4);assert.equal(maxActive,1);assert.equal(s.runtime.adapters.image.ledger().length,4);
});

test('unknown never resubmits on read, continue or original retry and original reconciliation preserves outcome',async t=>{
 const s=fixture(t,{image:{mode:'lost-response'}}),input={...s.input(),requirementIds:[s.proposal.requirements[0].requirementId],maxCalls:1},op=await start(s,input);
 const uncertain=await until(op.read,x=>x.status==='unknown');await s.call('continueMedia',{requestId:op.request.commandId});await s.call('startMedia',op.request);
 assert.equal(s.runtime.adapters.image.ledger()[0].submissions,1);
 const result=await s.call('reconcileMedia',{requestId:op.request.commandId,objectId:uncertain.targets[0].objectId});assert.equal(result.status,'complete');assert.equal(s.runtime.adapters.image.ledger()[0].submissions,1);
});

test('a throw after supplier acceptance is unknown and never turns an original-key retry into another submission',async t=>{
 const s=fixture(t,{image:{mode:'throw-after-accept'}}),op=await start(s,{...s.input(),requirementIds:[s.proposal.requirements[0].requirementId],maxCalls:1});
 const unknown=await until(op.read,x=>x.status==='unknown');assert.equal(unknown.canContinue,false);await s.call('continueMedia',{requestId:op.request.commandId});assert.equal(s.runtime.adapters.image.ledger()[0].submissions,1);
 assert.equal((await s.call('reconcileMedia',{requestId:op.request.commandId,objectId:unknown.targets[0].objectId})).status,'complete');assert.equal(s.runtime.adapters.image.ledger()[0].submissions,1);
});

test('service construction and reads after reopening do not dispatch; explicit host resume uses original ready runs',async t=>{
 const s=fixture(t),prepared=await s.call('prepareMedia',s.input()),commandId=newId(),accepted=s.call('startMedia',{commandId,request:prepared.request,preparationHash:prepared.preparationHash});await s.service.close();await accepted;assert.equal(s.runtime.adapters.image.ledger().length,0);
 const service=createMediaService({core:s.core,runtime:s.runtime});t.after(()=>service.close());const read=()=>service.invoke('readMediaOperation',{projectId:s.projectId,requestId:commandId},s.entry);assert.equal((await read()).usage.calls,0);await service.invoke('readMediaState',{projectId:s.projectId},s.entry);assert.equal(s.runtime.adapters.image.ledger().length,0);
 service.resume([s.entry]);const done=await until(read,x=>x.status==='complete');assert.equal(done.usage.calls,2);assert.equal(s.query('mediaRequests',{branchId:s.branch}).length,1);assert.equal(s.runtime.adapters.image.ledger().length,2);
});

test('local PNG preview/cancel is read-only and accepted original import is recoverable and manually selected',async t=>{
 const s=fixture(t),scope={planId:s.plan.objectId,planRevisionId:s.revision.revisionId,requirementId:s.proposal.requirements[0].requirementId,medium:'image',base64:syntheticPNG(8,8,6).toString('base64')},before=s.query('events',{after:0,limit:200}),preview=await s.call('previewMediaFile',scope);
 assert.deepEqual(s.query('events',{after:0,limit:200}),before);
 const input={...scope,commandId:newId(),previewHash:preview.previewHash,source:{description:'合成 PNG',creator:null,origin:null,permission:'合成验收专用'}};
 const received=await s.call('importMediaFile',input);assert.deepEqual(await s.call('importMediaFile',input),received);
 const operation=await s.call('readMediaOperation',{requestId:input.commandId});assert.equal(operation.status,'complete');assert.equal(operation.result.revisionId,received.revisionId);
 await s.call('selectMedia',{commandId:newId(),requestId:input.commandId,objectId:received.objectId,revisionId:received.revisionId,expectedUseId:null,reason:'本人本次选用'});
 assert.equal(s.query('branchObject',{branchId:s.branch,objectId:received.objectId}).selection,null);
});

async function localInput(s,colour=6){const scope={planId:s.plan.objectId,planRevisionId:s.revision.revisionId,requirementId:s.proposal.requirements[0].requirementId,medium:'image',base64:syntheticPNG(8,8,colour).toString('base64')},preview=await s.call('previewMediaFile',scope);return {...scope,commandId:newId(),previewHash:preview.previewHash,source:{description:'合成候选 '+colour,creator:null,origin:null,permission:'合成验收专用'}};}

test('second local import creates a comparable revision and each lost reply resolves its original bytes',async t=>{
 const s=fixture(t),firstInput=await localInput(s,6),first=await s.call('importMediaFile',firstInput),secondInput=await localInput(s,9),second=await s.call('importMediaFile',secondInput);
 assert.equal(first.objectId,second.objectId);assert.notEqual(first.revisionId,second.revisionId);
 for(const [input,received] of [[firstInput,first],[secondInput,second]]){assert.deepEqual(await s.call('importMediaFile',input),received);const operation=await s.call('readMediaOperation',{requestId:input.commandId});assert.equal(operation.status,'complete');assert.equal(operation.result.revisionId,received.revisionId);const bytes=await s.call('readMediaBytes',{planId:input.planId,planRevisionId:input.planRevisionId,requirementId:input.requirementId,objectId:received.objectId,revisionId:received.revisionId});assert.equal(bytes.base64,input.base64);assert.equal(bytes.manifest.inputMode.requestId,input.commandId);}
 const materials=await s.call('readMediaMaterials',{planId:firstInput.planId,planRevisionId:firstInput.planRevisionId,requirementId:firstInput.requirementId});assert.equal(materials.candidates.length,2);
 const selected=await s.call('selectMedia',{commandId:newId(),requestId:secondInput.commandId,objectId:first.objectId,revisionId:first.revisionId,expectedUseId:null,reason:'比较后选择较早的候选'});assert.equal(selected.mediaRequestId,secondInput.commandId);assert.equal(s.query('mediaUses',{branchId:s.branch})[0].intent.source.requestId,firstInput.commandId);
});

test('local import freezes its preview and accepted head across an interrupted receive',async t=>{
 const s=fixture(t),first=await s.call('importMediaFile',await localInput(s,6)),stalePreview=await localInput(s,7),pending=await localInput(s,8),receive=s.core.receiveLocalImage.bind(s.core);let interrupt=true;
 s.core.receiveLocalImage=(...args)=>{if(interrupt){interrupt=false;throw Object.assign(Error('synthetic interrupted receive'),{code:'SYNTHETIC_RECEIVE_INTERRUPTED'});}return receive(...args);};
 await assert.rejects(()=>s.call('importMediaFile',pending),/synthetic interrupted receive/);
 const newer=await s.call('importMediaFile',await localInput(s,9));assert.equal(newer.objectId,first.objectId);
 await assert.rejects(()=>s.call('importMediaFile',stalePreview),/MEDIA_PREPARATION_CHANGED/);assert.equal((await s.call('readMediaOperation',{requestId:stalePreview.commandId})).status,'absent');
 await assert.rejects(()=>s.call('importMediaFile',pending),/HEAD_CONFLICT/);assert.equal(s.query('branchObject',{branchId:s.branch,objectId:first.objectId}).head,newer.revisionId);
 const materials=await s.call('readMediaMaterials',{planId:pending.planId,planRevisionId:pending.planRevisionId,requirementId:pending.requirementId});assert.equal(materials.candidates.length,2);
});

test('manual comparison can choose an exact earlier generated candidate in a newer request',async t=>{
 const s=fixture(t),input={...s.input(),requirementIds:[s.proposal.requirements[0].requirementId],maxCalls:1,selectionMode:'manual'},first=await start(s,input),old=await until(first.read,x=>x.status==='complete'),second=await start(s,input);await until(second.read,x=>x.status==='complete');
 const selected=await s.call('selectMedia',{commandId:newId(),requestId:second.request.commandId,objectId:old.targets[0].objectId,revisionId:old.targets[0].revisionId,expectedUseId:null,reason:'比较后手动选用前次结果'});assert.equal(selected.mediaRequestId,second.request.commandId);assert.equal(s.query('mediaUses',{branchId:s.branch})[0].intent.source.requestId,first.request.commandId);assert.equal(s.query('reviewHistory',{branchId:s.branch,objectId:old.targets[0].objectId}).length,0);
});

async function groupStart(s){const second=s.createPlan('第二份方案'),{planId,planRevisionId,requirementIds,...rest}=s.input(),scopes=[s.input(),s.input('image',second)].map(({planId,planRevisionId,requirementIds})=>({planId,planRevisionId,requirementIds}));return start(s,{...rest,scopes,maxCalls:4,maxConcurrent:1});}

test('typed multi-plan history preserves scoped and whole stop command receipts across lost replies',async t=>{
 const s=fixture(t,{image:{delayMs:80}}),op=await groupStart(s),done=await until(op.read,x=>x.status==='complete'),scoped={commandId:newId(),requestId:op.request.commandId,objectIds:[done.targets[0].objectId],reason:'本人只接手这个目标',mode:'takeover'};
 assert.equal(s.query('mediaGroups',{branchId:s.branch}).length,1);for(const child of s.query('mediaRequests',{branchId:s.branch}))assert.equal(child.intent.groupId,op.request.commandId);
 await s.call('stopMedia',scoped);const receipt=await s.call('readMediaOperation',{requestId:scoped.commandId});assert.equal(receipt.status,'complete');assert.equal(receipt.result.mediaRequestId,op.request.commandId);
 const events=s.query('events',{after:0,limit:200}).length;await s.call('stopMedia',scoped);assert.equal(s.query('events',{after:0,limit:200}).length,events);
 const partial=await op.read();assert.equal(partial.stopped,false);assert.equal(partial.targets.filter(t=>t.status==='stopped').length,1);
 const stop={...scoped,commandId:newId(),objectIds:null,mode:'stop'};await s.call('stopMedia',stop);assert.equal((await s.call('readMediaOperation',{requestId:stop.commandId})).status,'complete');assert.equal((await op.read()).stopped,true);assert.equal(s.runtime.adapters.image.ledger().length,4);
});

test('partially applied stop is read as accepted and resumes its frozen mode using the original key',async t=>{
 const s=fixture(t),op=await start(s),done=await until(op.read,x=>x.status==='complete'),host=s.core.controlHost.bind(s.core);let interrupt=true;
 s.core.controlHost=(...args)=>{const h=host(...args),execute=h.execute.bind(h);return {...h,execute:(command,...rest)=>{if(interrupt&&command.type==='setUserOverride'&&command.payload.mode==='takeover'){interrupt=false;throw Object.assign(Error('synthetic interrupted stop control'),{code:'SYNTHETIC_STOP_INTERRUPTED'});}return execute(command,...rest);}};};
 const stop={commandId:newId(),requestId:op.request.commandId,objectIds:[done.targets[0].objectId],reason:'本人接手准确目标',mode:'takeover'};await assert.rejects(()=>s.call('stopMedia',stop),/synthetic interrupted stop control/);
 const accepted=await s.call('readMediaOperation',{requestId:stop.commandId});assert.equal(accepted.status,'pending');assert.equal(accepted.canContinue,true);assert.equal((await op.read()).targets.find(t=>t.objectId===stop.objectIds[0]).status,'stopped');
 await assert.rejects(()=>s.call('stopMedia',{...stop,mode:'stop'}),/IDEMPOTENCY_CONFLICT/);await s.call('continueMedia',{requestId:stop.commandId});assert.equal((await s.call('readMediaOperation',{requestId:stop.commandId})).status,'complete');
});

test('multi-plan partial preparation keeps the group scope and offers continuation for missing preparations',async t=>{
 const s=fixture(t),execute=s.core.executeHumanRevision.bind(s.core);let batches=0;
 s.core.executeHumanRevision=(command,session)=>{if(command.type==='createImageBatch'&&++batches===2)throw Object.assign(Error('synthetic second child interruption'),{code:'SYNTHETIC_PREPARATION_INTERRUPTED'});return execute(command,session);};
 const second=s.createPlan('第二份方案'),{planId,planRevisionId,requirementIds,...rest}=s.input(),prepared=await s.call('prepareMedia',{...rest,scopes:[s.input(),s.input('image',second)].map(({planId,planRevisionId,requirementIds})=>({planId,planRevisionId,requirementIds})),maxCalls:4}),commandId=newId();
 await assert.rejects(()=>s.call('startMedia',{commandId,request:prepared.request,preparationHash:prepared.preparationHash}),/synthetic second child interruption/);const pending=await s.call('readMediaOperation',{requestId:commandId});assert.equal(pending.canContinue,true);assert.equal(pending.usage.calls,0);
 await s.call('continueMedia',{requestId:commandId});const complete=await until(()=>s.call('readMediaOperation',{requestId:commandId}),x=>x.status==='complete');assert.equal(complete.usage.calls,4);assert.equal(s.query('mediaGroups',{branchId:s.branch}).length,1);
});

test('HTTP accepts bounded PCM files above one MiB only through explicit media file methods',async t=>{
 const s=fixture(t),host=await startWorkspace({root:s.root,policy:{actorIds:[s.entry.actorId],projects:[{projectId:s.projectId,branchId:s.branch,members:s.members,access:[{actorId:s.entry.actorId,actions:s.entry.actions}]}]},mediaRuntime:s.runtime});t.after(()=>host.close());const c=await client(host.url),call=(method,input)=>c.call('v1',{version:WRITING_API_VERSION,method,input:{projectId:s.projectId,...input}});
 const sampleRate=22050,frames=sampleRate*26,bytes=Buffer.alloc(44+frames*2);bytes.write('RIFF');bytes.writeUInt32LE(bytes.length-8,4);bytes.write('WAVEfmt ',8);bytes.writeUInt32LE(16,16);bytes.writeUInt16LE(1,20);bytes.writeUInt16LE(1,22);bytes.writeUInt32LE(sampleRate,24);bytes.writeUInt32LE(sampleRate*2,28);bytes.writeUInt16LE(2,32);bytes.writeUInt16LE(16,34);bytes.write('data',36);bytes.writeUInt32LE(frames*2,40);for(let i=0;i<frames;i++)bytes.writeInt16LE(Math.round(1000*Math.sin(i/12)),44+i*2);
 assert.ok(bytes.length>1024*1024);const scope={planId:s.plan.objectId,planRevisionId:s.revision.revisionId,requirementId:s.proposal.requirements.at(-1).requirementId,medium:'audio',base64:bytes.toString('base64')};
 const preview=await call('previewMediaFile',scope);assert.equal(preview.ok,true,JSON.stringify(preview.error));
 const imported=await call('importMediaFile',{...scope,commandId:newId(),previewHash:preview.result.previewHash,source:{description:'合成26秒环境音',creator:null,origin:null,permission:'合成验收专用'}});assert.equal(imported.ok,true,JSON.stringify(imported.error));
 const bad=await call('readMediaState',{unexpected:scope.base64});assert.equal(bad.error.code,'REQUEST_TOO_LARGE');
 const fetched=await call('readMediaBytes',{planId:scope.planId,planRevisionId:scope.planRevisionId,requirementId:scope.requirementId,objectId:imported.result.objectId,revisionId:imported.result.revisionId});assert.equal(fetched.result.base64,scope.base64);
});

test('known partial preparation retains one original request and exposes a safe continue action',async t=>{
 const s=fixture(t),original=s.core.executeHumanRevision.bind(s.core);let interrupted=true;
 s.core.executeHumanRevision=(command,session)=>{if(command.type==='createImageBatch'&&interrupted){interrupted=false;throw Object.assign(Error('synthetic preparation interruption'),{code:'SYNTHETIC_PREPARATION_INTERRUPTED'});}return original(command,session);};
 const prepared=await s.call('prepareMedia',s.input()),commandId=newId(),request={commandId,request:prepared.request,preparationHash:prepared.preparationHash};
 await assert.rejects(()=>s.call('startMedia',request),/synthetic preparation interruption/);
 const before=await s.call('readMediaOperation',{requestId:commandId});assert.equal(before.status,'blocked');assert.equal(before.canContinue,true);assert.equal(before.usage.calls,0);assert.equal(s.query('mediaRequests',{branchId:s.branch}).length,1);
 await s.call('continueMedia',{requestId:commandId});const done=await until(()=>s.call('readMediaOperation',{requestId:commandId}),x=>x.status==='complete');assert.equal(done.usage.calls,2);assert.equal(s.query('mediaRequests',{branchId:s.branch}).length,1);
});

test('host automatic query checks the original accepted request and completes without a page-dependent coordinator',async t=>{
 const s=fixture(t,{image:{mode:'lost-response'}});s.runtime.queryPolicy=()=>({automatic:true,maxQueries:2,intervalMs:20});
 const op=await start(s,{...s.input(),requirementIds:[s.proposal.requirements[0].requirementId],maxCalls:1});
 await new Promise(r=>setTimeout(r,600));const done=await op.read();assert.equal(done.status,'complete');assert.equal(done.usage.calls,1);assert.equal(s.runtime.adapters.image.ledger()[0].submissions,1);
});

test('scoped stop and explicit redo leave the other target and saved human buffer intact',async t=>{
 const s=fixture(t,{image:{delayMs:180}}),draft={homeBranchId:s.branch,branchId:s.branch,objectId:s.document.objectId,baseRevisionId:s.script.revisionId,expectedDraftVersion:0,text:'人工作者尚未留版的准确缓冲'};
 s.core.executeHumanRevision(s.command('saveDraft',draft),s.entry.session);
 const op=await start(s),running=await until(op.read,x=>x.targets.some(t=>t.status==='submitted')),first=running.targets.find(t=>t.status==='submitted'),other=running.targets.find(t=>t.objectId!==first.objectId),stopId=newId();
 await s.call('stopMedia',{commandId:stopId,requestId:op.request.commandId,objectIds:[other.objectId],reason:'只停止另一个镜头',mode:'stop'});
 const partial=await until(op.read,x=>x.targets.find(t=>t.objectId===first.objectId)?.status==='succeeded');assert.equal(partial.targets.find(t=>t.objectId===other.objectId).status,'stopped');assert.equal(s.runtime.adapters.image.ledger().length,1);
 const redo=await start(s,{...s.input(),requirementIds:[other.requirementId],maxCalls:1});await until(redo.read,x=>x.status==='complete');assert.equal(s.runtime.adapters.image.ledger().length,2);
 assert.equal((await op.read()).targets.find(t=>t.objectId===first.objectId).revisionId,partial.targets.find(t=>t.objectId===first.objectId).revisionId);
 const doc=s.core.queryForMember({projectId:s.projectId,type:'workspaceDocument',branchId:s.branch,objectId:s.document.objectId},s.entry.session);assert.equal(doc.directions.find(d=>d.branchId===s.branch).draft.text,draft.text);
});

test('malformed provider bytes become a recorded failed attempt and never a candidate or automatic choice',async t=>{
 const s=fixture(t,{image:{transform:r=>({...r,bytes:Buffer.from('not PNG')})}}),op=await start(s,{...s.input(),requirementIds:[s.proposal.requirements[0].requirementId],maxCalls:1});
 const failed=await until(op.read,x=>x.status==='partial');assert.equal(failed.targets[0].status,'failed');assert.equal(failed.targets[0].revisionId,null);assert.equal(s.query('mediaUses',{branchId:s.branch}).length,0);
});

for(const mode of ['takeover','permission'])test('in-flight '+mode+' keeps late bytes without automatic choice or new submission',async t=>{
 const s=fixture(t,{image:{mode:'late',delayMs:180}}),op=await start(s,{...s.input(),requirementIds:[s.proposal.requirements[0].requirementId],maxCalls:1});await until(op.read,x=>x.targets[0]?.status==='submitted');
 if(mode==='takeover')await s.call('stopMedia',{commandId:newId(),requestId:op.request.commandId,objectIds:null,reason:'本人接手',mode:'takeover'});
 else s.core.controlHost([{actorId:s.entry.actorId,actions:['permissions']}]).execute(s.command('setMemberPermissions',{actorId:s.entry.actorId,actions:['edit','controlAgent','approveRevision','adoptRevision']},{expectedVersion:s.query('projectControl').version}),s.entry.session);
 await new Promise(r=>setTimeout(r,450));const current=await op.read();assert.ok(['stopped','partial'].includes(current.status));assert.equal(s.query('mediaUses',{branchId:s.branch}).length,0);assert.equal(s.runtime.adapters.image.ledger()[0].submissions,1);
});
