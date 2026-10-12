import { mkdtempSync, writeFileSync, readFileSync, statSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fail } from './contracts.mjs';

const fileLimit=16*1024*1024,durationLimit=60000;
const sampleRates=new Set([8000,16000,22050,24000,32000,44100,48000]);
const voices=new Set(['Tingting','Meijia','Samantha']);
export const audioTools=Object.freeze({say:'/usr/bin/say'});

// Decode original PCM directly. No tolerant demuxer salvage or conversion can
// turn a malformed file into a different accepted artifact.
export function inspectAudio(value,{maxBytes=fileLimit,maxDurationMs=durationLimit}={}) {
  if(!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>fileLimit||!Number.isFinite(maxDurationMs)||maxDurationMs<=0||maxDurationMs>durationLimit)fail('AUDIO_BOUNDS_EXCEEDED');
  if(!(value instanceof Uint8Array))fail('INVALID_AUDIO_BYTES');
  if(value.byteLength>maxBytes)fail('AUDIO_BOUNDS_EXCEEDED');
  const bytes=Buffer.from(value);
  if(bytes.length<44||bytes.toString('latin1',0,4)!=='RIFF'||bytes.toString('latin1',8,12)!=='WAVE'||bytes.readUInt32LE(4)!==bytes.length-8)fail('INVALID_AUDIO_BYTES');
  let fmt=null,data=null,offset=12,metadataBytes=0,chunks=0;
  while(offset<bytes.length) {
    if(bytes.length-offset<8||++chunks>32)fail('INVALID_AUDIO_BYTES');
    const id=bytes.toString('latin1',offset,offset+4),size=bytes.readUInt32LE(offset+4),start=offset+8,end=start+size,padded=end+(size%2);
    if(padded>bytes.length||(size%2&&bytes[end]!==0))fail('INVALID_AUDIO_BYTES');
    if(id==='fmt ') {
      if(fmt||data)fail('INVALID_AUDIO_BYTES');
      if(size!==16)fail('UNSUPPORTED_AUDIO_FORMAT');
      const encoding=bytes.readUInt16LE(start),channels=bytes.readUInt16LE(start+2),sampleRate=bytes.readUInt32LE(start+4),byteRate=bytes.readUInt32LE(start+8),blockAlign=bytes.readUInt16LE(start+12),bits=bytes.readUInt16LE(start+14);
      if(encoding!==1||bits!==16||![1,2].includes(channels)||!sampleRates.has(sampleRate))fail('UNSUPPORTED_AUDIO_FORMAT');
      if(blockAlign!==channels*2||byteRate!==sampleRate*blockAlign)fail('INVALID_AUDIO_BYTES');
      fmt={channels,sampleRate,blockAlign};
    } else if(id==='data') {
      if(!fmt||data||!size||size%fmt.blockAlign)fail('INVALID_AUDIO_BYTES');
      data={start,size};
    } else {
      if(!['FLLR','JUNK','LIST'].includes(id))fail('UNSUPPORTED_AUDIO_FORMAT');
      metadataBytes+=size;if(size>65536||metadataBytes>262144)fail('AUDIO_BOUNDS_EXCEEDED');
    }
    offset=padded;
  }
  if(!fmt||!data)fail('INVALID_AUDIO_BYTES');
  const {channels,sampleRate,blockAlign}=fmt,sampleFrames=data.size/blockAlign,durationMs=sampleFrames*1000/sampleRate;
  if(durationMs>maxDurationMs)fail('AUDIO_BOUNDS_EXCEEDED');
  let nonSilentFrames=0;
  for(let frame=0;frame<sampleFrames;frame++) {
    let audible=false;
    for(let channel=0;channel<channels;channel++)if(Math.abs(bytes.readInt16LE(data.start+frame*blockAlign+channel*2))>32)audible=true;
    if(audible)nonSilentFrames++;
  }
  return {mimeType:'audio/wav',byteLength:bytes.length,codec:'pcm_s16le',sampleRate,channels,bitsPerSample:16,sampleFrames,durationMs,timeBase:{numerator:1,denominator:sampleRate},nonSilentFrames};
}

// Offline fixture synthesis with already installed macOS voices.
// Freeze native 22050 Hz: other say output rates crash or truncate on the target
// host. Receiving PCM at other supported rates remains a separate contract. Untrusted text
// is a private UTF-8 file, never command arguments or speech-engine controls.
export function syntheticSpeech(request={}) {
  if(!request||typeof request!=='object'||Array.isArray(request))fail('INVALID_SPEECH_REQUEST');
  const {text,voice='Tingting',rate=160,sampleRate=22050}=request;
  if(typeof text!=='string'||!text.trim()||[...text].length>4000||text.includes('[[')||text.includes(']]')||/[\u0000-\u0008\u000b-\u001f\u007f]/u.test(text)||!text.isWellFormed()||!voices.has(voice)||!Number.isInteger(rate)||rate<80||rate>300||sampleRate!==22050)fail('INVALID_SPEECH_REQUEST');
  const directory=mkdtempSync(join(tmpdir(),'workbench-speech-'));
  try {
    const input=join(directory,'text.txt'),output=join(directory,'speech.wav');
    writeFileSync(input,text,{flag:'wx',mode:0o600});
    const r=spawnSync(audioTools.say,['-v',voice,'-r',String(rate),'-o',output,'--file-format=WAVE',`--data-format=LEI16@${sampleRate}`,'-f',input],{timeout:30000,maxBuffer:65536});
    if(r.error?.code==='ENOENT')fail('SPEECH_TOOL_UNAVAILABLE');
    if(r.error||r.status!==0)fail('SPEECH_SYNTHESIS_FAILED');
    let bytes;
    try {
      if(statSync(output).size>fileLimit)fail('AUDIO_BOUNDS_EXCEEDED');
      bytes=readFileSync(output);
    } catch(e) {if(e.code==='AUDIO_BOUNDS_EXCEEDED')throw e;fail('SPEECH_SYNTHESIS_FAILED');}
    const info=inspectAudio(bytes);
    if(info.sampleRate!==sampleRate||info.channels!==1||!info.nonSilentFrames)fail('SPEECH_SYNTHESIS_FAILED');
    return bytes;
  } finally {rmSync(directory,{recursive:true,force:true});}
}
