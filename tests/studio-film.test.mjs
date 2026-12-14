import test from 'node:test';
import assert from 'node:assert/strict';
import {newId} from '../src/contracts.mjs';
import {versionName,quickDraftName,changedTextRanges} from '../web/studio-presentation.js';
import * as studio from '../web/studio-state.js';

test('a name chosen by the director wins over the machine lineage and generated defaults',()=>{
  assert.equal(versionName({displayName:'基于第 6 稿 · AI-3',versionName:'木板结尾',nameVersion:1,versionNumber:8}),'木板结尾');
  assert.equal(versionName({displayName:'基于第 6 稿 · AI-3',versionName:'版本 8',nameVersion:0,versionNumber:8,aiOrdinal:3}),'助手稿 3');
  assert.equal(versionName({versionName:'版本 2',versionNumber:2,nameVersion:0}),'第 2 稿');
  assert.equal(versionName({versionName:'版本 2',versionNumber:2,nameVersion:1}),'版本 2');
});
test('opening an editable manuscript remembers its location, not a frozen historical revision',()=>{
  const projectId=newId(),routeId=newId(),objectId=newId(),directionId=newId(),revisionId=newId();
  const position={projectId,routeId,episode:'all',panel:'script',objectId,directionId,revisionId};
  const kept=studio.resumeLocation(position);
  assert.deepEqual(kept,{projectId,routeId,episode:'all',panel:'script',objectId});
  assert.equal(position.revisionId,revisionId);
  assert.deepEqual(studio.resumeLocation({...position,panel:'materials'}),{...position,panel:'materials'});
});
test('an actor remembers a different creative position for each film and no provisional text',()=>{
  const values=new Map(),storage={getItem:key=>values.get(key),setItem:(key,v)=>values.set(key,v)};
  const a=newId(),b=newId(),p1=newId(),p2=newId(),r1=newId(),r2=newId(),d=newId();
  let prefs=studio.readPreferences(storage,a);
  for(const pos of [{projectId:p1,routeId:r1,panel:'script',objectId:d,text:'private draft'},{projectId:p2,routeId:r2,panel:'production'}, {projectId:p1,routeId:r1,panel:'overview'}])
    studio.rememberPlace(prefs,pos);
  studio.writePreferences(storage,a,prefs);
  prefs=studio.readPreferences(storage,a);
  assert.equal(studio.filmPlace(prefs,p1).objectId,d);
  assert.equal(studio.filmPlace(prefs,p2).panel,'production');
  assert.equal(studio.filmPlace(prefs,p1,r2),null);
  assert.equal(studio.filmPlace(studio.readPreferences(storage,b),p1),null);
  assert.doesNotMatch([...values.values()].join(),/private draft/);
});

test('quick script labels quote the changed action, without guessing an interpretation',()=>{
 const scene='第一场 内景·理发店 夜\n△她关了灯。\n△镜子里，空椅子高了一截。';
 assert.equal(quickDraftName(scene),'「镜子里，空椅子高了一截」');
 assert.equal(quickDraftName(scene+' 她又回来了。',scene),'「她又回来了」');
 assert.equal(quickDraftName(scene.replace('关了灯','拿起木板'),scene),'「她拿起木板」');
 assert.equal(quickDraftName(' \n '),undefined);
 assert.equal(quickDraftName(scene,scene),undefined);
 const family='👩‍👧‍👧';
 assert.equal(quickDraftName(family.repeat(50)).replaceAll(family,''),'「…」');
});
test('a comparison distinguishes exact changes, including graphemes, insertions and a long shared passage',()=>{
 const changed=(a,b)=>changedTextRanges(a,b).map(([start,end])=>a.slice(start,end));
 assert.deepEqual(changed('她没有回头。 她关了灯。','她没有回头。'),[' 她关了灯。']);
 assert.deepEqual(changed('她没有回头。','她没有回头。 她关了灯。'),[]);
 assert.deepEqual(changed('甲🌧️乙👩‍👧丙','甲☀️乙👩‍👧‍👧丙'),['🌧️','👩‍👧']);
 assert.deepEqual(changed('推门。夜。灯灭了。','开门。夜。灯亮了。'),['推','灭']);
 const long='门外有风。\n'.repeat(2500);
 assert.deepEqual(changed(long+'她没有回头。',long+'她回头。'),['没有']);
});

test('a new ending quotes the last image, while a one-line change keeps the changed line',()=>{
 const opening='第一场 内景·老理发店 夜\n阿棠回过头。\n';
 const old=opening+'她从镜框里抽出照片，塞进外套。\n卷帘门落下来。';
 const today=opening+'柜门打开。她抽出一块窄木板，搭在扶手上。\n她拉灭灯。\n镜子里，空椅子高了一截。';
 assert.equal(quickDraftName(today,old),'「镜子里，空椅子高了一截」');
 assert.equal(quickDraftName(today.replace('窄木板','旧木板'),today),'「她抽出一块旧木板，搭在扶手上」');
});
