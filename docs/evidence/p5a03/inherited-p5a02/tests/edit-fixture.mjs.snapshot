import { avFixture } from './av-fixture.mjs';
import { newId } from '../src/core.mjs';
import { hash } from '../src/contracts.mjs';
import { composeEdit } from '../src/edit-compose.mjs';
import { fakeVideoConfig,fakeVideoProvider } from '../src/fake-video-provider.mjs';
import { fakeAudioConfig,fakeAudioProvider } from '../src/fake-audio-provider.mjs';
import { videoMaterials,videoExecutor,prepareVideoRun,runVideoStep } from '../src/video-runner.mjs';
import { audioMaterials,audioExecutor,prepareAudioRun,runAudioStep } from '../src/audio-runner.mjs';
import { syntheticPNG } from '../src/image-codec.mjs';
import { join } from 'node:path';

export function editTone(){const frames=8000,b=Buffer.alloc(44+frames*2);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(8000,24);b.writeUInt32LE(16000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(frames*2,40);for(let i=0;i<frames;i++)b.writeInt16LE(Math.round(Math.sin(i*2*Math.PI*440/8000)*7000),44+i*2);return b;}
export async function editFixture(t,serial=false){
 const s=avFixture(t,serial),plan=s.create('合成三模态视听方案'),body=s.proposal();body.cues[1]={...body.cues[1],kind:'effect',source:null,voice:null,instruction:'第二镜头独立提示音'};
 const req=(medium,targetType,targetId)=>({requirementId:newId(),targetType,targetId,medium,description:'合成'+medium,references:[]});
 body.requirements=[...s.shots.map(x=>req('video','shot',x.objectId)),req('image','shot',s.shots[0].objectId),...body.cues.map(x=>req('audio','cue',x.cueId))];
 const planRevision=s.save(plan.objectId,body);for(const i of planRevision.inputs)await s.adopt(i.objectId,i.revisionId);await s.adopt(plan.objectId,planRevision.revisionId);
 const session=s.core.openReviewSession(s.projectId,s.members[0].actorId),control=(type,payload)=>s.core.controlHost([{actorId:s.members[0].actorId,actions:['contract','override','authorize','revoke']}]).execute(s.command(type,payload,{expectedVersion:s.query('projectControl').version}),session);
 control('setCreationContract',{text:'仅合成P5a测试',rules:[],restoredFrom:null});
 async function production(kind,ids,config){const materialFn=kind==='video'?videoMaterials:audioMaterials,executor=(kind==='video'?videoExecutor:audioExecutor)(config),materials=[...new Map(ids.flatMap(id=>materialFn(s.core,s.projectId,id)).map(m=>[m.documentId,m])).values()],scope={branchId:s.branch,documentIds:ids,responsibility:kind};
  for(const objectId of ids)control('setUserOverride',{text:'只委派本机合成',scope:{...scope,documentIds:[objectId]},mode:'delegate',rule:{...scope,documentIds:[objectId],materials,actions:['readContext','candidateResult','submitCandidate','execute'],maxIterations:1},expiresAt:null,supersedes:[],startRevisionId:s.query('branchObject',{branchId:s.branch,objectId}).head});
  const grant=control('authorizeProduction',{text:'只允许本机合成媒体，无外发',scope,materials,executor,controlHashes:ids.map(documentId=>({documentId,controlHash:s.query('effectiveControl',{branchId:s.branch,documentId,responsibility:kind}).controlHash})),expiresAt:Date.now()+3600000,limits:{maxCalls:ids.length,maxConcurrent:1,maxInputBytes:2097152,maxOutputBytes:16384,maxAmount:null},derivation:'none'}),policy={authorizationId:grant.id,responsibility:kind,executor};
  const adapter=(kind==='video'?fakeVideoProvider:fakeAudioProvider)(join(s.root,'fake-'+newId()+'.sqlite')),out=[];
  for(const objectId of ids){const run=(kind==='video'?prepareVideoRun:prepareAudioRun)({core:s.core,projectId:s.projectId,objectId,authorizationId:grant.id,commandId:newId()});const done=await(kind==='video'?runVideoStep:runAudioStep)({core:s.core,projectId:s.projectId,workId:run.workId,policy,executor:adapter,workerId:'edit-fixture'});if(!done.received?.revisionId)throw Error('synthetic production failed '+JSON.stringify(done));await s.adopt(objectId,done.received.revisionId);out.push(done.received);}
  return out;
 }
 const batch=s.core.execute(s.command('createVideoBatch',{branchId:s.branch,planId:plan.objectId,revisionId:planRevision.revisionId,requirementIds:body.requirements.filter(r=>r.medium==='video').map(r=>r.requirementId),config:structuredClone(fakeVideoConfig)}));
 const videos=await production('video',batch.targets.map(t=>t.objectId),fakeVideoConfig);
 const audioBatch=s.core.execute(s.command('createAudioBatch',{branchId:s.branch,planId:plan.objectId,revisionId:planRevision.revisionId,targets:[{requirementId:body.requirements[3].requirementId,timing:{anchorShotId:s.shots[0].objectId,startMs:500,intendedDurationMs:1000}}],config:structuredClone(fakeAudioConfig)}));
 const speech=(await production('audio',audioBatch.targets.map(t=>t.objectId),fakeAudioConfig))[0];
 const source={description:'明确合成素材',creator:'测试生成器',origin:'本机',permission:'仅隔离测试'},bytes=editTone(),tone=s.core.receiveLocalAudio(s.command('receiveLocalAudio',{branchId:s.branch,planId:plan.objectId,planRevisionId:planRevision.revisionId,requirementId:body.requirements[4].requirementId,objectId:null,expectedHead:null,contentHash:hash(bytes),source,timing:{anchorShotId:s.shots[1].objectId,startMs:250,intendedDurationMs:1000}}),session,bytes);await s.adopt(tone.objectId,tone.revisionId);
 const png=syntheticPNG(32,32,9),image=s.core.receiveLocalImage(s.command('receiveLocalImage',{branchId:s.branch,planId:plan.objectId,planRevisionId:planRevision.revisionId,requirementId:body.requirements[2].requirementId,objectId:null,expectedHead:null,contentHash:hash(png),source}),session,png);await s.adopt(image.objectId,image.revisionId);
 const materials=s.query('editMaterials',{branchId:s.branch,planId:plan.objectId,planRevisionId:planRevision.revisionId});
 const proposal=composeEdit({projectId:s.projectId,episodeId:s.episode?.objectId??null,plan:s.reference(planRevision),shotIds:s.shots.map(s=>s.objectId),visuals:s.shots.map((s,i)=>({shotId:s.objectId,kind:'video',materialRevisionId:videos[i].revisionId})),materials,sounds:[{cueId:body.cues[0].cueId,materialRevisionId:speech.revisionId},{cueId:body.cues[1].cueId,materialRevisionId:tone.revisionId}],cues:body.cues});
 const createCommand=s.command('createEditPlan',{name:'合成连续看片计划',branchId:s.branch,proposal});
 const create=(c=createCommand)=>s.core.executeHumanRevision(c,session);
 return {...s,planObject:plan,planRevision,body,materials,videos,speech,tone,image,proposal,createCommand,create,session,production,videoConfig:fakeVideoConfig};
}
