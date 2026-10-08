import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { inspectAudio, syntheticSpeech } from '../src/audio-codec.mjs';

function chunk(id, body) {
  const b=Buffer.alloc(8+body.length+(body.length%2));b.write(id);b.writeUInt32LE(body.length,4);body.copy(b,8);return b;
}
function wav({channels=1,sampleRate=8000,samples=[0,32,-33,300],encoding=1,bits=16,extras=[]}={}) {
  const fmt=Buffer.alloc(16);fmt.writeUInt16LE(encoding);fmt.writeUInt16LE(channels,2);fmt.writeUInt32LE(sampleRate,4);fmt.writeUInt32LE(sampleRate*channels*2,8);fmt.writeUInt16LE(channels*2,12);fmt.writeUInt16LE(bits,14);
  const raw=Buffer.alloc(samples.length*2);samples.forEach((v,i)=>raw.writeInt16LE(v,i*2));
  return riff([chunk('fmt ',fmt),...extras,chunk('data',raw)]);
}
function riff(chunks){const b=Buffer.concat([Buffer.from('RIFF\0\0\0\0WAVE','binary'),...chunks]);b.writeUInt32LE(b.length-8,4);return b;}
const rejects=(fn,code)=>assert.throws(fn,e=>e.code===code);

test('PCM16 mono and stereo report exact sample timing and threshold frame counts',()=>{
  assert.deepEqual(inspectAudio(wav()),{mimeType:'audio/wav',byteLength:52,codec:'pcm_s16le',sampleRate:8000,channels:1,bitsPerSample:16,sampleFrames:4,durationMs:0.5,timeBase:{numerator:1,denominator:8000},nonSilentFrames:2});
  const info=inspectAudio(wav({channels:2,samples:[0,33,-32768,0,32,-32]}));
  assert.equal(info.sampleFrames,3);assert.equal(info.nonSilentFrames,2);assert.equal(info.durationMs,0.375);
  assert.equal(inspectAudio(wav({samples:[0,0,0,0]})).nonSilentFrames,0);
});
test('bounded native metadata chunks and correctly padded odd lengths are accepted',()=>{
  const bytes=wav({extras:['FLLR','JUNK','LIST'].map(id=>chunk(id,Buffer.from('abc')))});assert.equal(inspectAudio(bytes).sampleFrames,4);
});
test('wrong containers and unsupported encodings cannot masquerade as WAV',()=>{
  for(const b of [Buffer.from('PNG'),Buffer.from('{"audio":true}'),Buffer.from('0000ftypmp42')]) rejects(()=>inspectAudio(b),'INVALID_AUDIO_BYTES');
  for(const options of [{encoding:3},{bits:8},{channels:3},{sampleRate:11025}]) rejects(()=>inspectAudio(wav(options)),'UNSUPPORTED_AUDIO_FORMAT');
  rejects(()=>inspectAudio(wav({extras:[chunk('url ',Buffer.from('https://invalid'))]})),'UNSUPPORTED_AUDIO_FORMAT');
});
test('truncation, trailing garbage, duplicate required chunks and invalid layout are rejected',()=>{
  const b=wav();for(const bad of [b.subarray(0,-1),Buffer.concat([b,Buffer.alloc(1)]),riff([chunk('fmt ',b.subarray(20,36)),chunk('fmt ',b.subarray(20,36)),chunk('data',b.subarray(44))]),riff([chunk('data',b.subarray(44)),chunk('fmt ',b.subarray(20,36))]),riff([chunk('fmt ',b.subarray(20,36)),chunk('data',Buffer.alloc(3))]),wav({samples:[]})])rejects(()=>inspectAudio(bad),'INVALID_AUDIO_BYTES');
  for(const [offset,value,method] of [[28,123,'writeUInt32LE'],[32,4,'writeUInt16LE'],[40,999,'writeUInt32LE']]) {const bad=Buffer.from(b);bad[method](value,offset);rejects(()=>inspectAudio(bad),'INVALID_AUDIO_BYTES');}
});
test('required chunks, literal FourCC bytes and padding are checked without salvage',()=>{
  const b=wav(),fmt=chunk('fmt ',b.subarray(20,36)),data=chunk('data',b.subarray(44));
  for(const bad of [riff([fmt,data,data]),riff([fmt]),riff([data]),riff([chunk('fmt ',Buffer.alloc(18)),data])])assert.throws(()=>inspectAudio(bad));
  const magic=Buffer.from(b);magic[0]|=128;rejects(()=>inspectAudio(magic),'INVALID_AUDIO_BYTES');
  const padded=wav({extras:[chunk('JUNK',Buffer.from('a'))]});padded[45]=1;rejects(()=>inspectAudio(padded),'INVALID_AUDIO_BYTES');
  const disguised=wav({extras:[chunk('JUNK',Buffer.alloc(0))]});disguised[36]|=128;rejects(()=>inspectAudio(disguised),'UNSUPPORTED_AUDIO_FORMAT');
});
test('all receiving rates preserve raw sample count and duration without conversion',()=>{
  for(const rate of [8000,16000,22050,24000,32000,44100,48000]){const info=inspectAudio(wav({sampleRate:rate}));assert.equal(info.sampleRate,rate);assert.equal(info.sampleFrames,4);assert.equal(info.durationMs,4000/rate);}
});
test('byte, duration and metadata limits cannot be widened by caller options',()=>{
  rejects(()=>inspectAudio(wav(),{maxBytes:51}),'AUDIO_BOUNDS_EXCEEDED');
  rejects(()=>inspectAudio(wav(),{maxDurationMs:0.49}),'AUDIO_BOUNDS_EXCEEDED');
  rejects(()=>inspectAudio(Buffer.alloc(16*1024*1024+1)),'AUDIO_BOUNDS_EXCEEDED');
  rejects(()=>inspectAudio(wav({samples:Array(8000*60+1).fill(0)})),'AUDIO_BOUNDS_EXCEEDED');
  rejects(()=>inspectAudio(wav(),{maxDurationMs:60001}),'AUDIO_BOUNDS_EXCEEDED');
  rejects(()=>inspectAudio(wav({extras:[chunk('JUNK',Buffer.alloc(65537))]})),'AUDIO_BOUNDS_EXCEEDED');
});
test('speech requests reject voice/path injection, control markup and invalid bounds before synthesis',()=>{
  for(const req of [{text:''},{text:' '},{text:'x'.repeat(4001)},{text:'你好[[volm 0]]'},{text:'x\0y'},{text:'x',voice:'/tmp/voice'},{text:'x',rate:79},{text:'x',rate:301},{text:'x',sampleRate:11025},{text:'x',sampleRate:16000},null])rejects(()=>syntheticSpeech(req),'INVALID_SPEECH_REQUEST');
});
test('Chinese local speech independently decodes to varied nonzero PCM with exact timing',()=>{
  const bytes=syntheticSpeech({text:'这是合成验收。请在下一站下车。'}),info=inspectAudio(bytes),dir=mkdtempSync(join(tmpdir(),'audio-test-'));
  try {
    const file=join(dir,'speech.wav');writeFileSync(file,bytes);
    const r=spawnSync(process.env.WORKBENCH_FFMPEG||'ffmpeg',['-v','error','-nostdin','-xerror','-f','wav','-i',file,'-map','0:a:0','-c:a','pcm_s16le','-f','s16le','pipe:1'],{timeout:15000,maxBuffer:16*1024*1024});
    assert.equal(r.status,0,String(r.stderr));assert.equal(r.stdout.length,info.sampleFrames*info.channels*2);
    const values=new Set();let nonzero=0;for(let i=0;i<r.stdout.length;i+=2){const sample=r.stdout.readInt16LE(i);values.add(sample);if(Math.abs(sample)>32)nonzero++;}
    assert.ok(values.size>1000);assert.equal(info.nonSilentFrames,nonzero);assert.ok(info.durationMs>1000&&info.durationMs<15000);assert.equal(info.sampleRate,22050);assert.equal(info.durationMs,r.stdout.length/2/22050*1000);
  } finally {rmSync(dir,{recursive:true,force:true});}
});
test('installed English voice synthesizes actual speech in the native fixed profile',()=>{
  const info=inspectAudio(syntheticSpeech({text:'This is a synthetic acceptance sample.',voice:'Samantha',rate:180,sampleRate:22050}));assert.equal(info.sampleRate,22050);assert.ok(info.nonSilentFrames>1000);
});
