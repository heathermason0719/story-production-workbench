import { videoLegacyFixture } from './video-legacy-fixture.mjs';
import { addVideoFixture } from './video-fixture.mjs';
import { addAudioFixture } from './audio-fixture.mjs';
import { fakeVideoConfig } from '../src/fake-video-provider.mjs';
import { fakeAudioConfig } from '../src/fake-audio-provider.mjs';
import { newId } from '../src/core.mjs';
import { hash } from '../src/contracts.mjs';

export function syntheticNonvoice(seed=1){
 const bytes=Buffer.alloc(16044);bytes.write('RIFF');bytes.writeUInt32LE(16036,4);bytes.write('WAVEfmt ',8);bytes.writeUInt32LE(16,16);bytes.writeUInt16LE(1,20);bytes.writeUInt16LE(1,22);bytes.writeUInt32LE(8000,24);bytes.writeUInt32LE(16000,28);bytes.writeUInt16LE(2,32);bytes.writeUInt16LE(16,34);bytes.write('data',36);bytes.writeUInt32LE(16000,40);
 for(let i=0;i<8000;i++)bytes.writeInt16LE(Math.round(1000*Math.sin(i*seed/12)),44+i*2);return bytes;
}
export async function audioLegacyFixture(t,serial=false){
 const images=await videoLegacyFixture(t,serial),video=await addVideoFixture(images,fakeVideoConfig,{ledgerName:'fake-video-ledger.sqlite'}),targetId=video.batch.targets[0].objectId;
 const first=video.prepare(),done=await video.run(first.workId);await video.adopt(targetId,done.received.revisionId);
 const secondPolicy=await video.authorize([targetId]),second=video.prepare(targetId,secondPolicy),redo=await video.run(second.workId,secondPolicy);
 await video.human('rejectRevision',{branchId:video.branch,objectId:targetId,revisionId:redo.received.revisionId,expectedSelection:1,baseline:'current',reason:'旧视频拒用保全'});
 const oldMediaQueries=[{type:'imageBatches',branchId:video.branch},{type:'localImageTargets',branchId:video.branch},{type:'videoBatches',branchId:video.branch}].map(q=>({query:{projectId:video.projectId,...q},result:video.core.query({projectId:video.projectId,...q})}));
 const s=await addAudioFixture(video,fakeAudioConfig,{ledgerName:'fake-audio-ledger.sqlite'}),plan=s.create('正式非人声素材方案'),body=s.proposal();
 body.cues=['music','effect','ambience'].map(kind=>({cueId:newId(),kind,shotIds:[s.shots[0].objectId],source:null,voice:null,instruction:'合成'+kind}));
 body.requirements=body.cues.map(c=>({requirementId:newId(),targetType:'cue',targetId:c.cueId,medium:'audio',description:c.instruction,references:[]}));
 const revision=s.save(plan.objectId,body);for(const i of revision.inputs)await s.adopt(i.objectId,i.revisionId);await s.adopt(plan.objectId,revision.revisionId);
 const session=s.core.openReviewSession(s.projectId,s.members[0].actorId),source={description:'本机合成非人声WAV',creator:null,origin:null,permission:'仅合成工程验证，无真实素材许可声称'},timing={anchorShotId:s.shots[0].objectId,startMs:1200,intendedDurationMs:1500};
 const receive=(seed,requirementId,objectId=null,expectedHead=null)=>{const bytes=syntheticNonvoice(seed);return s.core.receiveLocalAudio(s.command('receiveLocalAudio',{branchId:s.branch,planId:plan.objectId,planRevisionId:revision.revisionId,requirementId,objectId,expectedHead,contentHash:hash(bytes),source,timing}),session,bytes);};
 const firstLocal=receive(1,body.requirements[0].requirementId),secondLocal=receive(2,body.requirements[0].requirementId,firstLocal.objectId,firstLocal.revisionId);await s.adopt(firstLocal.objectId,firstLocal.revisionId);
 await s.human('rejectRevision',{branchId:s.branch,objectId:firstLocal.objectId,revisionId:secondLocal.revisionId,expectedSelection:1,baseline:'current',reason:'保留旧非人声采用与拒用候选'});
 for(let i=1;i<body.requirements.length;i++)receive(i+3,body.requirements[i].requirementId);
 return {...s,oldMediaQueries,local:{objectId:firstLocal.objectId,selection:firstLocal.revisionId,planId:plan.objectId,planRevisionId:revision.revisionId,requirementId:body.requirements[0].requirementId,source,timing},oldVideo:{objectId:targetId,selection:done.received.revisionId}};
}
