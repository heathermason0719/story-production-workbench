import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {fixture} from './shot-take-support.mjs';
import {newId} from '../src/contracts.mjs';
import {Core} from '../src/core.mjs';
import {createBackup,restoreBackup,verifyBackup} from '../src/backup.mjs';

test('定妆照出四张，离开后回来挑首帧，继续做片并保存可重开的试映',async t=>{
  const s=await fixture(t),op=await s.start(),{requestId}=op;
  const choosing=await op.until('picking');
  assert.equal(choosing.calls,4);assert.equal(choosing.done,4);
  assert.equal(new Set(choosing.steps.slice(0,4).map(s=>s.revisionId)).size,4);
  assert.equal(choosing.steps[4].status,'waiting');assert.equal(choosing.picks.length,0);
  await s.add(6);
  await s.reopen();
  const [again]=await s.call('listShotTakes',{planRevisionIds:[s.planRevisionId]});
  const [summary]=await s.call('listShotTakes',{planRevisionIds:[s.planRevisionId],summary:true});
  assert.equal(summary.status,'picking');assert.equal(summary.requestId,requestId);
  assert.equal(summary.request.shots[0].shotId,again.shotId);
  assert.equal(summary.shotId,again.shotId);
  assert.equal(summary.request.shots[0].direction,Array.from(again.request.shots[0].direction).slice(0,24).join(''));
  assert.equal('steps'in summary,false);assert.equal('services'in summary.request,false);
  assert.equal('references'in summary.request.shots[0],false);
  assert.equal(again.status,'picking');assert.deepEqual(again.request.shots[0].references,[s.ref]);
  assert.equal((await op.start()).calls,4);
  const {shotId,revisionId}=again.steps[2],pick={requestId,shotId,revisionId};
  await assert.rejects(s.call('chooseShotFrame',{...pick,revisionId:newId()}),/SHOT_FRAME_REQUIRED/);
  await s.call('chooseShotFrame',pick);await s.call('chooseShotFrame',pick);
  await assert.rejects(s.call('chooseShotFrame',{...pick,revisionId:again.steps[1].revisionId}),/SHOT_FRAME_ALREADY_FIXED/);
  const result=await op.until('complete');
  assert.equal(result.picks[0].revisionId,revisionId);assert.equal(result.picks[0].origin,'human');
  assert.equal(result.calls,result.request.maxCalls);
  assert.equal(result.cuts.length,1);
  const cut=await s.call('readShotScreening',{requestId,planId:s.planId});
  assert.equal(cut.ready,true);assert.equal(cut.clips.length,1);assert.equal(cut.clips[0].kind,'video');
  assert.ok(cut.sounds.length>0);assert.equal(cut.sounds.length,result.request.shots[0].voices.length);
  assert.equal((await op.start()).calls,result.calls);
  const destination=join(s.directory,'backup');
  createBackup({root:join(s.directory,'library'),projectId:s.projectId,destination});
  verifyBackup(destination);
  const restored=join(s.directory,'restored');
  restoreBackup({backup:destination,destination:restored});
  const restoredCore=new Core(restored),progress=restoredCore.query({type:'shotTake',projectId:s.projectId,requestId});
  assert.deepEqual(progress.cuts,result.cuts);assert.deepEqual(progress.picks,result.picks);
  assert.deepEqual(progress.steps,result.steps);
  const preview=restoredCore.query({type:'editPlayback',projectId:s.projectId,branchId:progress.branchId,
    objectId:cut.objectId,revisionId:cut.revisionId,mode:'preview'});
  assert.ok(preview.clips.every(c=>c.readable)&&preview.sounds.every(c=>c.readable));
});

test('自动委派两镜，不等人签字，读和重复开始都不重发',async t=>{
  const f=await fixture(t);
  const op=await f.start({...f.input,shots:f.shots.slice(0,2),count:1,pick:'automatic',speech:false});
  const result=await op.until('complete');
  assert.equal(result.calls,4);assert.equal(result.picks.length,2);
  assert.ok(result.picks.every(p=>p.origin==='automatic'));
  const screen=await f.call('readShotScreening',{requestId:result.requestId,planId:f.planId});
  assert.deepEqual(screen.clips.map(c=>c.shotId),f.shots.slice(0,2).map(s=>s.shotId));
  assert.equal((await op.start()).calls,4);
});

test('同一开始请求不能改写张数、目标或授权，拒绝换图和越界请求',async t=>{
  const f=await fixture(t),input={...f.input,goal:'images',count:1,speech:false};
  await assert.rejects(f.start({...input,externalMaterialsAllowed:false}),/MEDIA_EXTERNAL_PERMISSION_REQUIRED/);
  await assert.rejects(f.start({...input,shots:[{...input.shots[0],references:[{...f.ref,contentHash:'0'.repeat(64)}]}]}),/SHOT_IMAGE_CHANGED/);
  await assert.rejects(f.start({...input,shots:[{...input.shots[0],shotId:newId()}]}),/MEDIA_REQUIREMENT_SCOPE/);
  assert.deepEqual(await f.call('listShotTakes',{planRevisionIds:[f.planRevisionId]}),[]);
  const {preparationHash}=await f.call('prepareShotTake',{input});
  await assert.rejects(f.call('startShotTake',{input:{...input,count:2},commandId:newId(),preparationHash}),/MEDIA_PREPARATION_CHANGED/);
  const job=await f.start(input),item=await job.until('complete');
  for(const change of [{count:2},{externalMaterialsAllowed:false},{goal:'preview'}]){
    await assert.rejects(f.call('startShotTake',{input:{...input,...change},commandId:item.requestId,preparationHash:job.preparationHash}),/IDEMPOTENCY_CONFLICT/);
  }
  assert.equal((await job.start()).calls,1);
});

test('拍到一半接手，已经发出的结果即使迟到也不再触发后续制作',async t=>{
  let release,entered;
  const pause=new Promise(resolve=>release=resolve),started=new Promise(resolve=>entered=resolve);
  let calls=0;
  const f=await fixture(t,{image:{hold:async()=>{calls++;entered();await pause;}}});
  const job=await f.start({...f.input,pick:'automatic'});
  const p={requestId:job.requestId};
  try{
    await started;
    const stop=await f.call('stopShotTake',p);
    assert.equal(stop.status,'stopped');assert.equal(stop.calls,1);
    assert.equal((await f.call('stopShotTake',p)).status,'stopped');
  }finally{release();}
  await f.reopen();
  assert.equal((await job.start()).status,'stopped');
  assert.equal((await f.call('continueShotTake',p)).status,'stopped');
  assert.equal(calls,1);
  const result=await job.read();
  assert.equal(result.picks.length,0);assert.equal(result.cuts.length,0);
  assert.ok(result.steps.slice(1).every(x=>x.status==='waiting'));
  const destination=join(f.directory,'backup');
  createBackup({root:join(f.directory,'library'),projectId:f.projectId,destination});verifyBackup(destination);
});

test('未知结果不会自动重发，按原服务记录查到后继续，无需重新生成',async t=>{
  let count=0;
  const f=await fixture(t,{image:{transform:r=>{
    count++;
    return count===1?{status:'unknown',diagnostic:'IMAGE_SUBMIT_UNCONFIRMED',output:null,usage:null}:r;
  }}});
  const job=await f.start({...f.input,count:2,pick:'automatic',goal:'images',speech:false});
  const pending=await job.until('checking');
  assert.equal(pending.following,false);assert.equal(pending.calls,1);
  await f.reopen();assert.equal((await job.read()).status,'checking');
  assert.equal((await job.start()).calls,1);
  await f.call('continueShotTake',{requestId:job.requestId});
  const result=await job.until('complete');assert.equal(result.calls,2);assert.equal(count,2);
  assert.equal(result.steps[0].attemptId,pending.steps[0].attemptId);
});

test('等待挑图时撤销权限，再赋权也不能复活原委派',async t=>{
  const f=await fixture(t),job=await f.start({...f.input,count:1});
  const waiting=await job.until('picking');
  const {actorId}=f.host.owner,core=new Core(f.host.root,{members:[f.host.owner],confirm:()=>assert.fail("No human approvals")});
  const session=core.openReviewSession(f.projectId,actorId),operator=core.controlHost([{actorId,actions:['permissions']}]);
  const change=actions=>operator.execute({type:'setMemberPermissions',projectId:f.projectId,commandId:newId(),
    expectedVersion:core.query({projectId:f.projectId,type:'projectControl'}).version,payload:{actorId,actions}},session);
  const pick={requestId:job.requestId,shotId:waiting.shotId,revisionId:waiting.steps[0].revisionId};
  change(['edit']);
  await assert.rejects(f.call('chooseShotFrame',pick),/ACTION_NOT_ALLOWED/);
  change(['edit','controlAgent','executeAgent']);
  await assert.rejects(f.call('chooseShotFrame',pick),/SHOT_TAKE_REVOKED/);
  const after=await job.read();assert.equal(after.status,'blocked');assert.equal(after.reason,'SHOT_TAKE_REVOKED');
  await f.reopen();
  assert.equal((await f.call('continueShotTake',{requestId:job.requestId})).reason,'SHOT_TAKE_REVOKED');
  assert.equal((await job.read()).calls,1);
});
