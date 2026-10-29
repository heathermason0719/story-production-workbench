import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {setup} from './p0b-support.mjs';
import {facts,contentBytes} from './p0d-support.mjs';
import {newId} from '../src/core.mjs';
import {createMediaService} from '../src/media-service.mjs';
import {syntheticMediaRuntime} from './media-service-fixture.mjs';
import {fakeAudioConfig} from '../src/fake-audio-provider.mjs';
import {syntheticPNG} from '../src/image-codec.mjs';
import {mediaRelations,mediaCorruptions,mediaChildId,stable} from '../docs/evidence/p4-media/oracle.mjs';

function fixture(t){
 const parent=resolve('tmp/u2/p4-media/oracle-unit');mkdirSync(parent,{recursive:true});const s=setup(t,parent),actorId=s.members[0].actorId,session=s.core.openReviewSession(s.projectId,actorId);
 const entry={projectId:s.projectId,branchId:s.branch,actorId,actions:['edit','organize','createWriting','controlAgent','executeAgent','approveRevision','adoptRevision'],members:s.members,session};
 const runtime=syntheticMediaRuntime(s.root),service=createMediaService({core:s.core,runtime});t.after(()=>service.close());
 const call=(method,input={})=>service.invoke(method,{projectId:s.projectId,...input},entry),edit=(type,payload)=>s.core.executeHumanRevision(s.command(type,payload),session);
 function plan(){
  const d=s.core.execute(s.command('createDocument',{name:'独立 oracle 合成剧本',purpose:'script',episodeId:null})),v=s.revision(d.objectId,'你好。'),shot=s.core.execute(s.command('createShot',{name:'合成镜头',displayNumber:1,episodeId:null,position:1,source:{documentId:d.objectId,documentVersion:d.version,revisionId:v.revisionId,contentHash:v.contentHash,start:0,end:3,text:'你好。'}}));
  const ch=s.core.execute(s.command('createAVReference',{kind:'Character',name:'合成人物',parentId:null,text:'合成人物描述',branchId:s.branch})),voice=s.core.execute(s.command('createAVReference',{kind:'VoiceProfile',name:'合成声音',parentId:ch.objectId,text:'准确声音身份',branchId:s.branch}));
  const cueId=newId(),image=newId(),audio=newId(),body={schema:'av-plan/v1',projectId:s.projectId,episodeId:null,shots:[{shotId:shot.objectId,description:'准确画面',references:[]}],cues:[{cueId,kind:'dialogue',shotIds:[shot.objectId],source:{shotId:shot.objectId,start:0,end:3,text:'你好。'},voice:{objectId:voice.objectId,revisionId:voice.revisionId,contentHash:voice.contentHash},instruction:'自然说话'}],requirements:[{requirementId:image,targetType:'shot',targetId:shot.objectId,medium:'image',description:'准确图片',references:[]},{requirementId:audio,targetType:'cue',targetId:cueId,medium:'audio',description:'准确对白',references:[]}]};
  const p=s.core.execute(s.command('createAVPlan',{name:'合成方案',branchId:s.branch,episodeId:null,shotIds:[shot.objectId]})),r=s.core.execute(s.command('saveAVRevision',{objectId:p.objectId,branchId:s.branch,expectedHead:null,proposal:body}));return {planId:p.objectId,planRevisionId:r.revisionId,requirementIds:[image],image,audio,shotId:shot.objectId};
 }
 return {...s,session,entry,call,edit,plan,read:()=>({tables:facts(join(s.root,s.projectId)),blobs:contentBytes(join(s.root,s.projectId))})};
}
async function finished(s,id){for(let i=0;i<200;i++){const op=await s.call('readMediaOperation',{requestId:id});if(op.status==='complete')return op;await new Promise(r=>setTimeout(r,20));}throw Error('synthetic image operation timed out');}

test('media oracle permits an intermediate fixture before media requests exist',t=>{
 const s=fixture(t);s.plan();const {tables,blobs}=s.read();assert.equal(mediaRelations(tables,blobs).requests,0);
});

test('independent oracle preserves history, original media execution and catches detached corruption',async t=>{
 const s=fixture(t),first=s.plan(),second=s.plan(),scopes=[first,second].map(({planId,planRevisionId,requirementIds})=>({planId,planRevisionId,requirementIds}));
 const prepared=await s.call('prepareMedia',{scopes,medium:'image',configuration:{profileId:'openai-image',options:{}},selectionMode:'automatic',maxCalls:2,maxConcurrent:1,externalMaterialsAllowed:false}),requestId=newId();assert.equal(prepared.ready,true);
 await s.call('startMedia',{commandId:requestId,request:prepared.request,preparationHash:prepared.preparationHash});const done=await finished(s,requestId),target=done.targets[0];
 const child=s.query('mediaRequest',{requestId:target.mediaRequestId}),oldUse=child.uses.find(u=>u.intent.requirementId===target.requirementId);
 await s.call('selectMedia',{commandId:newId(),requestId,objectId:target.objectId,revisionId:target.revisionId,expectedUseId:oldUse.requestId,reason:'独立人工选用'});
 await s.adopt(target.objectId,target.revisionId); // A later human decision must not invalidate the historical automatic use.
 const localScope={planId:first.planId,planRevisionId:first.planRevisionId,requirementId:first.image,medium:'image',base64:syntheticPNG(4,4,1).toString('base64')},preview=await s.call('previewMediaFile',localScope);
 const source={description:'明确合成 PNG',creator:null,origin:null,permission:'工程测试'},local=await s.call('importMediaFile',{...localScope,commandId:newId(),previewHash:preview.previewHash,source});
 await s.call('selectMedia',{commandId:newId(),requestId:local.requestId,objectId:local.objectId,revisionId:local.revisionId,expectedUseId:null,reason:'第一次本地准确选用'});
 const laterScope={...localScope,base64:syntheticPNG(4,4,2).toString('base64')},laterPreview=await s.call('previewMediaFile',laterScope),later=await s.call('importMediaFile',{...laterScope,commandId:newId(),previewHash:laterPreview.previewHash,source});assert.equal(later.objectId,local.objectId);assert.notEqual(later.revisionId,local.revisionId);
 await s.call('selectMedia',{commandId:newId(),requestId:later.requestId,objectId:local.objectId,revisionId:local.revisionId,expectedUseId:null,reason:'新请求人工选用准确旧候选，保留旧来源'});
 const speech=s.edit('recordMediaRequest',{branchId:s.branch,planId:first.planId,planRevisionId:first.planRevisionId,requirementIds:[first.audio],medium:'audio',selectionMode:'manual',reason:'仅准备合成声音范围',intent:stable({schema:'oracle-audio-fixture/v1'}),config:fakeAudioConfig,limits:{maxCalls:1,maxConcurrent:1,maxInputBytes:2097152,maxOutputBytes:16384,maxAmount:null},externalMaterialsAllowed:false});
 s.edit('createAudioBatch',{branchId:s.branch,planId:first.planId,revisionId:first.planRevisionId,targets:[{requirementId:first.audio,timing:{anchorShotId:first.shotId,startMs:0,intendedDurationMs:1000}}],config:fakeAudioConfig,inputMode:speech.inputMode});
 s.edit('recordMediaStop',{branchId:s.branch,requestId:speech.requestId,objectIds:null,reason:'合成声音准备后明确停止'});
 s.core.executeHumanRevision({...s.command('recordMediaGroupStop',{branchId:s.branch,requestId,reason:'原组完成后明确停止后续消费',mode:'stop'}),commandId:mediaChildId(requestId,'stop')},s.session);
 const original=s.read(),relations=mediaRelations(original.tables,original.blobs);assert.equal(relations.groups,1);assert.equal(relations.generatedCandidates,2);assert.equal(relations.automaticUses,2);assert.equal(relations.humanUses,3);assert.equal(relations.receipts.localImage,2);assert.equal(relations.stops,1);
 const cases=mediaCorruptions(original.tables,original.blobs);assert.ok(cases.length>=11);
 for(const c of cases)await t.test(c.name,()=>{const tables=structuredClone(original.tables),blobs=structuredClone(original.blobs);c.mutate(tables,blobs);assert.throws(()=>mediaRelations(tables,blobs),undefined,c.name);});
 assert.deepEqual(s.read(),original,'negative checks never alter the live synthetic fixture');
});
