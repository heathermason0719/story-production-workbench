import test from 'node:test';
import { assert } from './support.mjs';
import { spawnSync } from 'node:child_process';
import { mkdtempSync,writeFileSync,readFileSync,rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { inspectVideo,syntheticVideo,videoTools } from '../src/video-codec.mjs';
import { syntheticPNG } from '../src/image-codec.mjs';

// These checks would reject a header-only or probe-only implementation: the
// video packet payload is damaged without altering the MP4 box structure.
test('video receiver fully decodes moving frames and records actual timing and streams',()=>{
  const bytes=syntheticVideo(),media=inspectVideo(bytes);
  assert.equal(media.mimeType,'video/mp4');assert.equal(media.width,64);assert.equal(media.height,48);
  assert.equal(media.frameCount,8);assert.equal(media.fps,4);assert.equal(media.durationMs,2000);
  assert.equal(media.streams.length,1);assert.equal(media.streams[0].codec,'h264');
  assert.equal(media.byteLength,bytes.length);
  const dir=mkdtempSync(join(tmpdir(),'video-independent-'));
  try {
    const path=join(dir,'candidate.mp4');writeFileSync(path,bytes);
    const decoded=spawnSync(videoTools.ffmpeg,['-v','error','-i',path,'-pix_fmt','rgb24','-f','rawvideo','pipe:1'],{maxBuffer:1024*1024});
    assert.equal(decoded.status,0);assert.equal(decoded.stdout.length,64*48*3*8);
    assert.notDeepEqual(decoded.stdout.subarray(0,64*48*3),decoded.stdout.subarray(-64*48*3));
  } finally {rmSync(dir,{recursive:true,force:true});}
});

test('video receiver rejects forged containers, PNG as MP4, empty tracks, truncation and broken packet data',()=>{
  const good=syntheticVideo();
  const damaged=Buffer.from(good);
  let offset=0;
  while(offset<damaged.length){const size=damaged.readUInt32BE(offset);if(damaged.toString('ascii',offset+4,offset+8)==='mdat'){damaged.fill(0,offset+8,offset+size);break;}offset+=size;}
  const fake=Buffer.alloc(32);fake.writeUInt32BE(32);fake.write('ftypisom',4);
  for(const bad of [Buffer.alloc(0),fake,syntheticPNG(),good.subarray(0,-1),good.subarray(0,Math.floor(good.length/2)),Buffer.concat([good,Buffer.from('junk')]),damaged])assert.throws(()=>inspectVideo(bad));
  const dir=mkdtempSync(join(tmpdir(),'video-empty-'));
  try {
    const path=join(dir,'empty.mp4'),r=spawnSync(videoTools.ffmpeg,['-v','error','-f','lavfi','-i','color=size=64x48:rate=4','-frames:v','0','-c:v','libx264',path]);
    assert.equal(r.status,0);assert.throws(()=>inspectVideo(readFileSync(path)));
  } finally {rmSync(dir,{recursive:true,force:true});}
  assert.throws(()=>inspectVideo(good,{maxBytes:good.length-1}));
});

test('video profile rejects audio, excessive dimensions/duration and unsupported codecs without silent conversion',()=>{
  const dir=mkdtempSync(join(tmpdir(),'video-profile-'));
  try {
    const cases=[
      ['audio',['-f','lavfi','-i','color=size=64x48:rate=4','-f','lavfi','-i','sine=frequency=1000','-t','1','-c:v','libx264','-c:a','aac']],
      ['large',['-f','lavfi','-i','color=size=642x48:rate=4','-t','1','-c:v','libx264']],
      ['long',['-f','lavfi','-i','color=size=64x48:rate=4','-t','11','-c:v','libx264']],
      ['codec',['-f','lavfi','-i','color=size=64x48:rate=4','-t','1','-c:v','mpeg4']]
    ];
    for(const [name,args] of cases){const path=join(dir,name+'.mp4'),r=spawnSync(videoTools.ffmpeg,['-v','error',...args,'-threads','1',path]);assert.equal(r.status,0);assert.throws(()=>inspectVideo(readFileSync(path)));}
  } finally {rmSync(dir,{recursive:true,force:true});}
});
