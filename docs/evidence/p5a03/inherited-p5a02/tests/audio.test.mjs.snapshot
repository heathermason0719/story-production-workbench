import test from 'node:test';
import { assert } from './support.mjs';
import { newId } from '../src/core.mjs';
import { avFixture } from './av-fixture.mjs';
const config={provider:'fake-audio',adapterVersion:'1',model:'system-speech-fixture',parameters:{voice:'Tingting',rate:160,variation:10,sampleRate:22050,channels:1,outputFormat:'wav'},maxBytes:4*1024*1024,maxDurationMs:30000};
for(const serial of [false,true])test(`audio ${serial?'serial':'zero Episode'} freezes exact repeated dialogue, voice revision and cross-shot cue`,async t=>{
 const s=avFixture(t,serial),plan=s.create('声音方案'),body=s.proposal();
 body.cues[0].shotIds=s.shots.map(x=>x.objectId);
 body.requirements=body.cues.map((c,i)=>({requirementId:newId(),targetType:'cue',targetId:c.cueId,medium:'audio',description:'第'+i+'句',references:[]}));
 const rev=s.save(plan.objectId,body);for(const i of rev.inputs)await s.adopt(i.objectId,i.revisionId);await s.adopt(plan.objectId,rev.revisionId);
 const c=s.command('createAudioBatch',{branchId:s.branch,planId:plan.objectId,revisionId:rev.revisionId,targets:body.requirements.map((r,i)=>({requirementId:r.requirementId,timing:{anchorShotId:s.shots[i].objectId,startMs:i*1200,intendedDurationMs:1500}})),config});
 const batch=s.core.execute(c);assert.equal(batch.targets.length,2);assert.deepEqual(s.core.execute(c),batch);
 const views=batch.targets.map(x=>s.query('audioTarget',{objectId:x.objectId}));
 assert.deepEqual(views.map(v=>v.request.cue.source.start),[0,3]);
 assert.deepEqual(views.map(v=>v.request.cue.voice.revisionId),[s.voice.revisionId,s.otherVoice.revisionId]);
 assert.deepEqual(views[0].request.cue.shotIds,s.shots.map(x=>x.objectId));assert.equal(views[1].request.timing.startMs,1200);
 assert.equal(views[0].request.planRevisionId,rev.revisionId);assert.equal(views[0].state.selection,null);assert.equal(s.query('executionRuns').length,0);
});
