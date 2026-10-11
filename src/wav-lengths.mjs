import { canonical,fail,hash,keys } from './contracts.mjs';
import { inspectAudio } from './audio-codec.mjs';

// Observed 44-byte PCM header in completed CosyVoice v1 and Qwen Flash output. No general WAV salvage, resampling,
// chunk insertion or tolerance in inspectAudio. Only these two sentinel words.
const riffSentinel=0x7fffffbf,dataSentinel=0x7fffff9b;
export function finalizeObservedWav(value,{completed=false,maxBytes=4*1024*1024,maxDurationMs=30000}={}){
 if(completed!==true)fail('INVALID_AUDIO_STREAM_COMPLETION');
 if(!(value instanceof Uint8Array))fail('INVALID_AUDIO_BYTES');
 const bytes=Buffer.from(value);let packaging=null;
 if(bytes.length>=44&&bytes.toString('latin1',0,4)==='RIFF'&&bytes.toString('latin1',8,16)==='WAVEfmt '&&bytes.readUInt32LE(16)===16&&bytes.toString('latin1',36,40)==='data'&&bytes.readUInt32LE(4)===riffSentinel&&bytes.readUInt32LE(40)===dataSentinel){
  if(bytes.length>maxBytes||bytes.length<=44||(bytes.length-44)%2)fail('INVALID_AUDIO_BYTES');
  // The supported evidence is specifically mono PCM16 / 22050 Hz.
  if(bytes.readUInt16LE(20)!==1||bytes.readUInt16LE(22)!==1||bytes.readUInt32LE(24)!==22050||bytes.readUInt16LE(34)!==16)fail('UNSUPPORTED_AUDIO_FORMAT');
  packaging={originalContentHash:hash(bytes),originalByteLength:bytes.length,pcmContentHash:hash(bytes.subarray(44)),riffSizeBefore:riffSentinel,dataSizeBefore:dataSentinel};
  bytes.writeUInt32LE(bytes.length-8,4);bytes.writeUInt32LE(bytes.length-44,40);
 }
 const actual=inspectAudio(bytes,{maxBytes,maxDurationMs});
 return {bytes,actual,packaging};
}

// An invertible two-word edit retains every original byte without passing extra
// arbitrary files through the trusted media API. Reception also stores this
// verified reconstruction as an independent content-addressed original blob.
export function originalObservedWav(bytes,p,schema){
 const fields=['schema','originalContentHash','originalByteLength','pcmContentHash','riffSizeBefore','dataSizeBefore'];
 keys(p,fields,fields,'INVALID_MEDIA_PACKAGING');
 if(p.schema!==schema||p.riffSizeBefore!==riffSentinel||p.dataSizeBefore!==dataSentinel||bytes.length!==p.originalByteLength||bytes.length<44)fail('INVALID_MEDIA_PACKAGING');
 const original=Buffer.from(bytes);original.writeUInt32LE(riffSentinel,4);original.writeUInt32LE(dataSentinel,40);
 const result=finalizeObservedWav(original,{completed:true});
 if(!result.bytes.equals(bytes)||canonical({...result.packaging,schema})!==canonical(p))fail('MEDIA_CONTENT_MISMATCH');
 return original;
}

