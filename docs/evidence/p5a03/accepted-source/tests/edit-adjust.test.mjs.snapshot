import test from 'node:test';
import { assert } from './support.mjs';
import { editFixture } from './edit-fixture.mjs';
import { adjustmentFields,adjustEdit,secondsToTicks } from '../src/edit-adjust.mjs';
for(const serial of [false,true])test(`Adjusted EditPlan ${serial?'Episode-local':'zero-Episode'} preserves exact history and frame/sample timing`,async t=>{
 const s=await editFixture(t,serial),first=s.create(),base=structuredClone(s.proposal),raw=adjustmentFields(base);
 base.clips.reverse();raw.clips[base.clips[0].shotId]={sourceIn:'2',sourceOut:'7'};raw.clips[base.clips[1].shotId]={sourceIn:'1',sourceOut:'7'};
 raw.sounds[base.sounds[0].cueId]={start:'1.5',sourceIn:'0',length:'2205',gain:'0'};
 raw.sounds[base.sounds[1].cueId]={start:'0.25',sourceIn:'1000',length:'4000',gain:'0.5'};
 const adjusted=adjustEdit(base,raw,s.materials);assert.equal(adjusted.clips[0].durationTicks,1250000);assert.equal(adjusted.clips[1].startTick,1250000);assert.equal(adjusted.sounds[1].durationTicks,500000);assert.equal(adjusted.sounds[1].startTick,250000);assert.equal(adjusted.sounds[1].gain,0.5);
 const c=s.command('saveEditRevision',{branchId:s.branch,objectId:first.objectId,expectedHead:first.revisionId,sourceRevisionId:first.revisionId,proposal:adjusted}),second=s.core.executeHumanRevision(c,s.session);assert.deepEqual(s.core.executeHumanRevision(c,s.session),second);
 const plan=s.query('editPlan',{branchId:s.branch,objectId:first.objectId});assert.deepEqual(plan.versions[0].proposal,s.proposal);assert.deepEqual(plan.versions[1].proposal,adjusted);assert.deepEqual(plan.versions[1].parents,[first.revisionId]);assert.deepEqual(adjusted.clips.map(c=>c.material),s.proposal.clips.map(c=>c.material).reverse());assert.equal(plan.episodeId,s.episode?.objectId??null);
 assert.equal(s.query('branchObject',{branchId:s.branch,objectId:first.objectId}).selection,null);const playback=s.query('editPlayback',{branchId:s.branch,objectId:first.objectId,revisionId:second.revisionId,mode:'preview'});assert.equal(playback.ready,true);assert.equal(playback.durationTicks,2750000);
 for(const mutate of [r=>r.clips[base.clips[0].shotId].sourceIn='1.5',r=>r.clips[base.clips[0].shotId].sourceOut='9',r=>r.sounds[base.sounds[1].cueId].length='8001',r=>r.sounds[base.sounds[1].cueId].gain='2.1',r=>r.sounds[base.sounds[1].cueId].start='0.0000001']){const bad=structuredClone(raw);mutate(bad);assert.throws(()=>adjustEdit(base,bad,s.materials));}
 const invalid=structuredClone(adjusted);invalid.clips[0].durationTicks++;assert.throws(()=>s.core.executeHumanRevision({...c,commandId:crypto.randomUUID(),payload:{...c.payload,expectedHead:second.revisionId,proposal:invalid}},s.session),/INVALID_EDIT_TIME/);
 const outside=structuredClone(adjusted);outside.sounds[1].startTick=2700000;const r=s.core.executeHumanRevision({...c,commandId:crypto.randomUUID(),payload:{...c.payload,expectedHead:second.revisionId,proposal:outside}},s.session);assert.ok(s.query('editPlayback',{branchId:s.branch,objectId:first.objectId,revisionId:r.revisionId,mode:'preview'}).issues.some(i=>i.code==='EDIT_SOUND_OUTSIDE_RANGE'));
});
test('Adjustment seconds retain exact microseconds and reject misleading representations',()=>{assert.equal(secondsToTicks('1.000001'),1000001);assert.throws(()=>secondsToTicks('-1'));assert.throws(()=>secondsToTicks('1e3'));assert.throws(()=>secondsToTicks('3601'));});
