import { canonical,hash,fail } from './contracts.mjs';
import { bailianService,bailianOrigin,safeIdentity } from './bailian-contract.mjs';
import { designBody,cosy35Model,designedVoiceId,validateDesignedVoice } from './cosy-design-contract.mjs';
import { inspectAudio } from './audio-codec.mjs';
import { bailianHTTP } from './bailian-transport.mjs';
// Trusted provisioning only, separate from a Cue synthesis and its grant. No
// audio upload, automatic retry, list/delete, TTS connection or human authority.
export function bailianVoiceDesign({workspaceId,getApiKey,allowNetwork=false,transport,timeoutMs=60000,onArtifact=()=>{},onEvent=()=>{}}={}){
 if(!transport&&!allowNetwork)fail('REAL_BAILIAN_AUTHORIZATION_REQUIRED');
 if(typeof getApiKey!=='function')fail('BAILIAN_CREDENTIAL_HOST_REQUIRED');
 const service=bailianService(workspaceId),url=bailianOrigin(service)+'/api/v1/services/audio/tts/customization',send=transport??bailianHTTP;let used=false;
 return {capabilities:{create:true,readinessQuery:true,remoteCancel:false,retry:false,amount:null},async create(){
  if(used)fail('BAILIAN_DUPLICATE_SUBMISSION');used=true;
  const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),timeoutMs);let observedVoiceId=null,createRequestId=null,stage='create',preview=null;
  const emit=x=>onEvent({path:'cosy-design',...x});
  const call=async body=>{const key=getApiKey();if(typeof key!=='string'||!key.trim()||/[\r\n]/.test(key))fail('BAILIAN_CREDENTIAL_UNAVAILABLE');
   emit({stage:body.input.action+'-intent'});const response=await send({url,method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body,maxBytes:6*1024*1024,signal:abort.signal});
   if(response.bytes.length>6*1024*1024)fail('BAILIAN_RESPONSE_LIMIT');
   let data;try{data=JSON.parse(response.bytes.toString('utf8'));}catch{fail('BAILIAN_RESPONSE_UNCONFIRMED');}
   emit({stage:body.input.action+'-response',httpStatus:response.status,requestId:safeIdentity(data.request_id),code:safeIdentity(data.code)});
   if(response.status!==200||data.code){const e=Error('safe');e.definiteFailure=stage==='create'&&response.status>=400&&response.status<500;throw e;}return data;
  };
  try{
   const request=designBody(),r=await call(request),o=r.output;createRequestId=safeIdentity(r.request_id);observedVoiceId=safeIdentity(o?.voice_id);
   emit({stage:'voice-returned',voiceId:observedVoiceId,requestId:createRequestId});
   if(!createRequestId||!designedVoiceId(observedVoiceId)||o.target_model!==cosy35Model)fail('BAILIAN_DESIGN_IDENTITY');
   const a=o.preview_audio;if(a?.sample_rate!==24000||a.response_format!=='wav'||typeof a.data!=='string'||a.data.length>5592408||!a.data.length||a.data.length%4||!/^[A-Za-z0-9+/]*={0,2}$/.test(a.data))fail('BAILIAN_DESIGN_PREVIEW');
   const bytes=Buffer.from(a.data,'base64');if(bytes.toString('base64')!==a.data)fail('BAILIAN_DESIGN_PREVIEW');
   onArtifact({kind:'design-preview',bytes,contentHash:hash(bytes),transformation:'base64-decode-provider-preview'});
   const actual=inspectAudio(bytes,{maxBytes:4*1024*1024,maxDurationMs:30000});if(actual.sampleRate!==24000||actual.channels!==1||!actual.nonSilentFrames)fail('BAILIAN_DESIGN_PREVIEW');
   preview={contentHash:hash(bytes),...Object.fromEntries(['byteLength','sampleRate','channels','bitsPerSample','sampleFrames','durationMs'].map(k=>[k,actual[k]]))};
   stage='query';const q=await call({model:'voice-enrollment',input:{action:'query_voice',voice_id:observedVoiceId}}),v=q.output;
   const queryRequestId=safeIdentity(q.request_id);emit({stage:'voice-status',voiceId:observedVoiceId,status:safeIdentity(v?.status),requestId:queryRequestId});
   if(!queryRequestId||v?.voice_id!==observedVoiceId||v.target_model!==cosy35Model||v.voice_prompt!==request.input.voice_prompt||v.preview_text!==request.input.preview_text)fail('BAILIAN_DESIGN_IDENTITY');
   if(v.status!=='OK')return {status:v.status==='UNDEPLOYED'?'failed':'unknown',diagnostic:'BAILIAN_DESIGN_NOT_READY',observedVoiceId,createRequestId,preview,receipt:null,amount:null};
   const receipt={schema:'cosyvoice-designed-voice/v1',kind:'text-design',service,request,createRequestId,queryRequestId,voiceId:observedVoiceId,targetModel:cosy35Model,status:'OK',preview,usage:{createCount:r.usage?.count===1?1:null,queryCount:q.usage?.count===1?1:null}};
   validateDesignedVoice(receipt,workspaceId);return {status:'succeeded',receipt,receiptHash:hash(canonical(receipt)),amount:null};
  }catch(e){return {status:e.definiteFailure?'failed':'unknown',diagnostic:'BAILIAN_DESIGN_UNCONFIRMED',observedVoiceId,createRequestId,preview,receipt:null,amount:null};}
  finally{clearTimeout(timer);}
 }};
}
