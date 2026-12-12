import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uid} from 'node:crypto';
import {syntheticPNG} from '../src/image-codec.mjs';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createBackup,verifyBackup,restoreBackup} from '../src/backup.mjs';
import {prepFixture} from './visual-prep-support.mjs';

test('定妆定景跨镜继承，单镜换图和换主图不改写已存清单',async()=>{
 const f=await prepFixture();try{
 const scope={handoffId:f.saved.handoffId,version:f.saved.version};
 const call=(m,p={})=>f.call(m,{...scope,...p});
 const add=(entity,n,shotId,commandId=uid())=>call('saveVisualPrepImage',{commandId,entityId:entity.reference.objectId,filename:'参考照片.png',base64:syntheticPNG(20,20,n).toString('base64'),...(shotId?{shotId}:{})});
 const empty=await call('readVisualPrep');assert.equal(empty.shots[0].references.filter(x=>!x.image).length,2);
 const requestId=uid(),a=await add(f.person,20,null,requestId),room=await add(f.room,40);
 assert.deepEqual(await add(f.person,20,null,requestId),a);
 const both=await call('readVisualPrep');assert.equal(both.shots[0].references.find(x=>x.role==='character').image.id,a.id);
 assert.equal(both.shots[1].references.find(x=>x.role==='location').image.id,room.id);
 const second=both.shots[1],b=await add(f.person,70,second.shotId);
 const scoped=await call('readVisualPrep');assert.equal(scoped.shots[0].references.find(x=>x.role==='character').image.id,a.id);
 assert.equal(scoped.shots[1].references.find(x=>x.role==='character').image.id,b.id);
 const freeze=()=>call('saveVisualPrepSheet',{commandId:uid(),expectedHash:scoped.previewHash,shotIds:scoped.shots.slice(0,2).map(x=>x.shotId)});
 const locked=await freeze();assert.ok(locked.id);
 const c=await add(f.person,99);
 const latest=await call('readVisualPrep');assert.equal(latest.shots[0].references.find(x=>x.role==='character').image.id,c.id);
 assert.equal(latest.sheets[0].shots[0].references.find(x=>x.role==='character').image.id,a.id);
 await assert.rejects(freeze,{code:'VISUAL_PREP_CHANGED'});
 assert.equal((await call('readVisualPrepImage',{imageId:a.id})).base64,syntheticPNG(20,20,20).toString('base64'));
 await assert.rejects(()=>add(f.person,20,uid()),{code:'VISUAL_PREP_SCOPE'});
 await assert.rejects(()=>call('chooseVisualPrepImage',{commandId:uid(),entityId:f.person.reference.objectId,imageId:room.id}),{code:'VISUAL_PREP_SCOPE'});
 }finally{await f.close();}
});

test('筹备图片与冻结清单跟随原项目备份和还原',async()=>{
 const f=await prepFixture();try{
  const scope={handoffId:f.saved.handoffId,version:f.saved.version},bytes=syntheticPNG(32,24,38);
  const pic=await f.call('saveVisualPrepImage',{...scope,commandId:uid(),entityId:f.person.reference.objectId,filename:'定妆照.png',base64:bytes.toString('base64')});
  const state=await f.call('readVisualPrep',scope);
  const sheet=await f.call('saveVisualPrepSheet',{...scope,commandId:uid(),expectedHash:state.previewHash,shotIds:[state.shots[0].shotId]});
  const backup=join(f.directory,'backup'),destination=join(f.directory,'restored');
  createBackup({root:f.host.root,projectId:f.projectId,destination:backup});
  const manifest=verifyBackup(backup);
  assert.ok(manifest.blobs.some(b=>b.sha256===pic.image.contentHash&&b.references.some(r=>r.table==='visual_prep_records')));
  const restored=restoreBackup({backup,destination}),db=new DatabaseSync(join(restored.projectDirectory,'metadata.sqlite'),{readOnly:true});
  try{assert.deepEqual(JSON.parse(db.prepare('SELECT payload FROM visual_prep_records WHERE id=?').get(sheet.id).payload),sheet);}
  finally{db.close();}
  assert.deepEqual(readFileSync(join(restored.projectDirectory,'blobs',pic.image.contentHash)),bytes);
 }finally{await f.close();}
});
