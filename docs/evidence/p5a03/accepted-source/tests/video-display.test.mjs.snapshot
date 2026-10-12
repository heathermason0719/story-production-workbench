import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync,readFileSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { inspectVideo,nativeVideoDisplay,videoTools } from '../src/video-codec.mjs';
const dir=mkdtempSync(join(tmpdir(),'native-display-'));let missing,nonSquare;
test.before(()=>{for(const sar of [0,2]){const file=join(dir,sar+'.mp4'),r=spawnSync(videoTools.ffmpeg,['-v','error','-f','lavfi','-i','testsrc2=size=64x48:rate=4','-t','2','-vf','setsar='+sar,'-c:v','libx264','-threads','1',file]);assert.equal(r.status,0);if(sar===0)missing=readFileSync(file);else nonSquare=readFileSync(file);}});
test.after(()=>rmSync(dir,{recursive:true,force:true}));
test('undeclared SAR needs native container geometry and full frame decode, without rewriting bytes',()=>{const before=Buffer.from(missing),m=inspectVideo(missing);assert.equal(m.frameCount,8);assert.equal(m.width,64);assert.equal(nativeVideoDisplay(missing,64,48).declaredSAR,null);assert.deepEqual(missing,before);assert.throws(()=>inspectVideo(nonSquare),{code:'UNSUPPORTED_VIDEO_FORMAT'});});
for(const mode of ['track-width','track-height','track-matrix','movie-matrix','sample-width','pasp','clap','unknown-extension','entry-count','tkhd-version','truncated-box','duplicate-avcC','track-aperture'])test('undeclared SAR rejects ambiguous/conflicting container '+mode,()=>{
 const b=Buffer.from(missing),at=type=>{const p=b.indexOf(Buffer.from(type));assert.ok(p>0);return p-4;};
 if(mode==='track-width')b.writeUInt32BE(128*65536,at('tkhd')+84);
 if(mode==='track-height')b.writeUInt32BE(96*65536,at('tkhd')+88);
 if(mode==='track-matrix')b.writeUInt32BE(32768,at('tkhd')+48);
 if(mode==='movie-matrix')b.writeUInt32BE(32768,at('mvhd')+44);
 if(mode==='sample-width'){const stsd=at('stsd');b.writeUInt16BE(128,stsd+16+32);}
 if(['pasp','clap','unknown-extension','duplicate-avcC'].includes(mode))b.write(mode==='unknown-extension'?'zzzz':mode==='duplicate-avcC'?'avcC':mode,at('btrt')+4);
 if(mode==='entry-count')b.writeUInt32BE(2,at('stsd')+12);
 if(mode==='tkhd-version')b[at('tkhd')+8]=1;
 if(mode==='truncated-box')b.writeUInt32BE(0xffffffff,at('btrt'));
 if(mode==='track-aperture')b.write('tapt',at('edts')+4);
 assert.throws(()=>nativeVideoDisplay(b,64,48),{code:'UNSUPPORTED_VIDEO_FORMAT'});
 assert.throws(()=>inspectVideo(b));
});
test('undeclared SAR still rejects damaged packet payload and truncated media',()=>{const b=Buffer.from(missing),at=b.indexOf(Buffer.from('mdat'))-4;b.fill(0,at+8,at+b.readUInt32BE(at));assert.throws(()=>inspectVideo(b));assert.throws(()=>inspectVideo(missing.subarray(0,-1)));});
