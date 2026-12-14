import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {Core} from '../src/core.mjs';
import {hash} from '../src/contracts.mjs';
import {fixture} from './shot-take-support.mjs';
import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {providers,dialogue} from './shot-provider-support.mjs';
import {videoTools} from '../src/video-codec.mjs';
import {createBackup,verifyBackup} from '../src/backup.mjs';

const digest=data=>{
  assert.ok(data.startsWith('data:image/png;base64,'));
  return hash(Buffer.from(data.split(',')[1],'base64'));
};
const choice=(provider,medium,options={})=>({profileId:'service:'+provider+':1:'+medium,options});
const services={image:choice('openai','image'),video:choice('bailian','video'),audio:choice('bailian','audio')};
test('正式适配器＋本机传输，照片到 OpenAI，准确的生成图和尾帧到 Wan，台词到 Qwen',async t=>{
  const {runtime,submissions,queries}=providers({pending:true}),f=await fixture(t,{},runtime);
  const lastFrame=await f.add(7);
  const portrait={...f.ref,subject:{kind:'character',name:'许宁'}};
  const op=await f.start({...f.input,count:1,services,pick:'automatic',shots:[{...f.input.shots[0],references:[portrait],lastFrame}]});
  const done=await op.until('complete');
  assert.equal(done.calls,3);assert.equal(submissions.length,3);
  const [image,wan,voice]=submissions;
  assert.equal(image.url,'https://api.openai.com/v1/images/edits');
  assert.equal(image.body.images.length,1);assert.equal(digest(image.body.images[0].image_url),f.ref.contentHash);
  assert.match(image.body.prompt,/门缝/);assert.match(image.body.prompt,/图1是「许宁」的定妆照/);
  assert.ok(!image.body.prompt.includes('定妆.png'));assert.doesNotMatch(wan.body.input.prompt,/定妆照/);assert.ok(!image.body.prompt.includes(f.projectId));
  assert.deepEqual(wan.body.input.media.map(x=>x.type),['first_frame','last_frame']);
  assert.deepEqual(wan.body.input.media.map(x=>digest(x.url)),[done.steps[0].contentHash,lastFrame.contentHash]);
  assert.equal(wan.body.parameters.ratio,'adaptive');assert.deepEqual(queries,['video-2','video-2']);
  assert.equal(voice.body.input.text,'谁？');assert.equal('media' in voice.body.input,false);
  const preview=await f.call('readShotScreening',{requestId:done.requestId,planId:f.planId});
  assert.equal(preview.sounds.length,1);assert.equal(preview.clips[0].material.revisionId,done.steps[1].revisionId);
  assert.ok(!JSON.stringify(done).includes('base64'));
  const destination=join(f.directory,'backup');createBackup({root:join(f.directory,'library'),projectId:f.projectId,destination});verifyBackup(destination);
});

test('百炼两张参考图按顺序传入图片和参考生视频，异步只查原任务',async t=>{
  const {runtime,submissions,queries}=providers(),f=await fixture(t,{},runtime),second=await f.add(8);
  const shots=[{...f.shots[0],references:[second,{...f.ref,subject:{kind:'character',name:'许宁'}}]}];
  for(const model of ['qwen-image-3.0','wan2.7-image']){
    const op=await f.start({...f.input,goal:'images',count:1,shots,speech:false,services:{image:choice('bailian','image',{model})}});
    assert.equal((await op.until('complete')).calls,1);
    const content=submissions.at(-1).body.input.messages[0].content;
    assert.deepEqual(content.slice(0,2).map(x=>digest(x.image)),[second.contentHash,f.ref.contentHash]);
    assert.match(content[2].text,/门缝/);assert.match(content[2].text,/图2是「许宁」的定妆照/);
  }
  const direct=await f.start({...f.input,goal:'video',mode:'reference',count:0,shots,speech:false,services});
  assert.equal((await direct.until('complete')).calls,1);
  const media=submissions.at(-1).body.input.media;
  assert.match(submissions.at(-1).body.input.prompt,/图2是「许宁」的定妆照/);
  assert.deepEqual(media.map(m=>m.type),['reference_image','reference_image']);
  assert.deepEqual(media.map(m=>digest(m.url)),[second.contentHash,f.ref.contentHash]);
  assert.equal(submissions.length,3);assert.deepEqual(queries,['image-1','image-2','video-3']);
});

const frames=(f,options)=>({...f.input,mode:'frames',count:0,speech:false,
  shots:[{...f.input.shots[0],references:[],firstFrame:f.ref}],services:{video:choice('bailian','video',options)}});
for(const [resolution,size,duration,ratio]of [['480P','640x480',4,'4:3'],['720P','1280x720',2,'16:9'],['1080P','1080x1920',2,'9:16']]){
  test('按所选画幅和时长收到 '+resolution+'，保存试映与备份，恢复只查已经提交的任务',async t=>{
    let http;
    const f=await fixture(t,{},directory=>{
      if(http)return http.runtime();
      const path=join(directory,'sample.mp4');
      execFileSync(videoTools.ffmpeg,['-v','error','-nostdin','-f','lavfi','-i','color=c=midnightblue:s='+size+':r=24:d='+duration,
      '-an','-c:v','libx264','-threads','1','-preset','ultrafast','-pix_fmt','yuv420p','-vf','setsar=1',path]);
      http=providers({footage:readFileSync(path),intervalMs:resolution==='480P'?700:30});
      return http.runtime();
    });
    const op=await f.start(frames(f,{duration,resolution,ratio}));
    if(resolution==='480P'){
      const checking=await op.until('checking');
      assert.equal(checking.following,true);
      assert.equal(http.submissions.length,1);
      assert.equal(readdirSync(join(f.directory,'private','shot-leases')).length,1);
      await f.reopen();
    }
    const done=await op.until('complete');
    assert.equal(http.submissions.length,1);assert.deepEqual(http.queries,['video-1']);
    assert.equal(done.calls,1);assert.equal(done.request.services.video.config.adapterVersion,'2');
    assert.deepEqual(http.submissions[0].body.parameters,{duration,resolution,ratio,audio:false,watermark:false,prompt_extend:false,seed:-1});
    assert.equal(http.submissions[0].body.input.media[0].type,'first_frame');
    const preview=await f.call('readShotScreening',{requestId:done.requestId,planId:f.planId});
    assert.equal(preview.durationTicks,duration*1000000);
    assert.equal(preview.clips[0].media.manifest.fps,24);
    assert.deepEqual(readdirSync(join(f.directory,'private','shot-leases')),[]);
    const destination=join(f.directory,'backup');createBackup({root:join(f.directory,'library'),projectId:f.projectId,destination});verifyBackup(destination);
  });
}

test('超出所选模型能力的张数、时长和画幅在制作前说明，不提交任何一镜',async t=>{
  const {runtime,submissions}=providers(),f=await fixture(t,{},runtime);
  for(const options of [{duration:1},{duration:31},{duration:3.5},{ratio:'4:7'},{resolution:'2160P'}]){
    await assert.rejects(f.call('prepareShotTake',{input:frames(f,options)}),{code:'INVALID_BAILIAN_CONFIG'});
  }
  const refs=await Promise.all([3,4,5,6].map(f.add));
  const input={...f.input,goal:'images',count:1,speech:false,shots:[f.shots[0],{...f.shots[1],references:refs}],
    services:{image:choice('bailian','image',{model:'qwen-image-3.0'})}};
  await assert.rejects(f.call('prepareShotTake',{input}),{code:'INVALID_SHOT_IMAGES'});
  assert.equal(submissions.length,0);
});

test('两句长对白各自说完再切镜，试映只停在末帧，保留真实剪辑时长',async t=>{
  const {runtime,submissions}=providers({speechBytes:dialogue(6)}),f=await fixture(t,{},runtime);
  const first=frames(f,{}),shots=[f.shots[1],f.shots[3]].map(s=>({...s,references:[],firstFrame:f.ref}));
  const op=await f.start({...first,shots,speech:true,services:{...first.services,audio:services.audio}});
  const done=await op.until('complete');
  assert.equal(submissions.length,4);
  const preview=await f.call('readShotScreening',{requestId:done.requestId,planId:f.planId});
  assert.equal(preview.durationTicks,12000000);
  assert.deepEqual(preview.clips.map(c=>[c.startTick,c.holdTicks,c.sourceOut]),[[0,1000000,150],[6000000,1000000,150]]);
  assert.deepEqual(preview.sounds.map(s=>[s.startTick,s.durationTicks]),[[0,6000000],[6000000,6000000]]);
  const core=new Core(join(f.directory,'library'));
  const original=core.query({type:'editPlayback',projectId:f.projectId,branchId:done.branchId,objectId:preview.objectId,revisionId:preview.revisionId,mode:'formal'});
  assert.equal(original.durationTicks,10000000);assert.equal(original.ready,false);
  assert.ok(original.issues.some(i=>i.code==='EDIT_SOUND_OUTSIDE_RANGE'));
});

test('无法保存重开凭据时，本次仍可收到原视频，不覆盖原文件或重复生成',async t=>{
  const {runtime,submissions}=providers(),f=await fixture(t,{},runtime);
  const marker=join(f.directory,'private','shot-leases');
  writeFileSync(marker,'existing',{flag:'wx'});
  const op=await f.start(frames(f,{}));
  assert.equal((await op.until('complete')).calls,1);
  assert.equal(submissions.length,1);assert.equal(readFileSync(marker,'utf8'),'existing');
});
