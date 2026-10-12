import { canonical,hash,fail } from './contracts.mjs';
import { prepareAudioSubmission,audioExecutor } from './audio-runner.mjs';
import { audioCueIdentity } from './audio.mjs';
import { audioPlacement } from './audio-basis.mjs';
import { finalizeQwenWav } from './qwen-wav.mjs';
import { safeIdentity } from './bailian-contract.mjs';
import { bailianHTTP } from './bailian-transport.mjs';
import { qwenSpeechConfig,validateQwenSpeechConfig,qwenSpeechEndpoint,qwenSpeechBody,qwenAudioDownload } from './qwen-speech-contract.mjs';
const outcome=(status,diagnostic)=>({status,diagnostic,output:null,usage:null});
export function bailianQwenSpeech({workspaceId,config:supplied,getApiKey,allowNetwork=false,transport,timeoutMs=60000,onArtifact=()=>{}}={}){
 if(!transport&&!allowNetwork)fail('REAL_BAILIAN_AUTHORIZATION_REQUIRED');if(typeof getApiKey!=='function')fail('BAILIAN_CREDENTIAL_HOST_REQUIRED');
 const config=structuredClone(supplied??qwenSpeechConfig(workspaceId));validateQwenSpeechConfig(config);if(config.service.workspaceId!==workspaceId)fail('MEDIA_EXECUTOR_MISMATCH');
 const executor=audioExecutor(config),send=transport??bailianHTTP,used=new Set();
 return {capabilities:{submit:true,query:false,cancel:'local-only',retry:false,amount:null},
  prepare(input){const submission=prepareAudioSubmission(input,executor);if(canonical(submission.request.config)!==canonical(config))fail('MEDIA_EXECUTOR_MISMATCH');const text=submission.request.cue.source.text;
   if(typeof text!=='string'||!text.trim()||[...text].length>500||/[<>\[\]\\\u0000-\u001f]/u.test(text))fail('BAILIAN_SPEECH_TEXT_LIMIT');return {submission,body:qwenSpeechBody(config,text)};
  },
  launch({submission,body},{onEvent=()=>{}}={}){
   if(used.has(submission.requestId))fail('BAILIAN_DUPLICATE_SUBMISSION');used.add(submission.requestId);
   let done=false,resolve;const abort=new AbortController(),completion=new Promise(r=>resolve=r),emit=data=>onEvent({bailian:{path:'qwen-speech',taskId:submission.requestId,...data}});
   const finish=result=>{if(done)return;done=true;clearTimeout(timer);abort.abort();resolve(result);};
   const timer=setTimeout(()=>{emit({stage:'transport-error',code:'TIMEOUT'});finish(outcome('unknown','QWEN_HTTP_TIMEOUT'));},timeoutMs);
   queueMicrotask(async()=>{try{
    if(done)return;const key=getApiKey();if(typeof key!=='string'||!key.trim()||/[\r\n]/.test(key))return finish(outcome('failed','BAILIAN_CREDENTIAL_UNAVAILABLE'));
    emit({stage:'submit-intent'});const response=await send({url:qwenSpeechEndpoint(config),method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body,signal:abort.signal,maxBytes:65536});if(done)return;
    let r;try{if(response.bytes.length>65536)fail('QWEN_RESPONSE_LIMIT');r=JSON.parse(response.bytes.toString('utf8'));}catch{fail('QWEN_RESPONSE_UNCONFIRMED');}
    const requestId=safeIdentity(r.request_id);emit({stage:'http-response',requestId,httpStatus:response.status,code:safeIdentity(r.code)});
    if(response.status!==200||r.code){const definite=response.status>=400&&response.status<500;emit({stage:definite?'remote-failed':'transport-error',requestId,code:safeIdentity(r.code)});return finish(outcome(definite?'failed':'unknown','QWEN_REMOTE_REJECTED'));}
    const audio=r.output?.audio,audioId=safeIdentity(audio?.id);if(!requestId||!audioId||r.output.finish_reason!=='stop'||(audio.data!==undefined&&audio.data!==null&&audio.data!==''))fail('QWEN_RESPONSE_UNCONFIRMED');
    emit({stage:'response-complete',requestId,audioId});
    const usage={};for(const k of ['input_tokens','output_tokens','total_tokens'])if(Number.isSafeInteger(r.usage?.[k])&&r.usage[k]>=0&&r.usage[k]<=1e9)usage[k]=r.usage[k];if(Object.keys(usage).length)emit({stage:'usage',requestId,...usage});
    const {url,...source}=qwenAudioDownload(audio.url);emit({stage:'download-source',requestId,...source});
    const media=await send({url,method:'GET',headers:{},signal:abort.signal,maxBytes:config.maxBytes});if(done)return;if(media.status!==200||media.bytes.length>config.maxBytes)fail('QWEN_DOWNLOAD_UNCONFIRMED');
    const bytes=Buffer.from(media.bytes);onArtifact({kind:'audio',requestId:submission.requestId,remoteId:requestId,bytes,contentHash:hash(bytes),transformation:'none'});emit({stage:'original-bytes',requestId,streamHash:hash(bytes),streamBytes:bytes.length});
    const result=qwenCompletedAudioResult(submission,bytes,requestId),m=JSON.parse(result.output.text);
    if(m.packaging){onArtifact({kind:'audio',requestId:submission.requestId,remoteId:requestId,bytes:result.bytes,contentHash:m.contentHash,transformation:m.packaging.schema,packaging:m.packaging});emit({stage:'wav-lengths-finalized',requestId,streamHash:m.contentHash,streamBytes:result.bytes.length});}
    finish(result);
   }catch(e){if(!done){emit({stage:'transport-error',code:/^[A-Z_]+$/.test(e.code??'')?e.code:'UNCONFIRMED'});finish(outcome('unknown','QWEN_RESULT_UNCONFIRMED'));}}});
   return {processId:process.pid,completion,cancel(){if(!done){emit({stage:'local-stop'});finish(outcome('unknown','QWEN_LOCAL_STOP_REMOTE_UNKNOWN'));}}};
  },async query(){return outcome('unknown','QWEN_QUERY_UNSUPPORTED');}
 };
}

// No network/Core authority. The receiving host also verifies persisted HTTP
// completion, download/original hashes and the separate raw/derived bytes.
export function qwenCompletedAudioResult(submission,original,remoteId){
 const r=submission.request,config=r.config;validateQwenSpeechConfig(config);
 if(!safeIdentity(remoteId))fail('QWEN_RESPONSE_UNCONFIRMED');
 const executor=audioExecutor(config),p=config.parameters;
 const {bytes,actual,packaging}=finalizeQwenWav(original,{completed:true,maxBytes:config.maxBytes,maxDurationMs:config.maxDurationMs});
 if(actual.sampleRate!==p.sampleRate||actual.channels!==p.channels||!actual.nonSilentFrames)fail('QWEN_MEDIA_INCOMPATIBLE');
 const m={schema:'audio-result/v1',requestHash:submission.requestHash,requestId:submission.requestId,remoteId,contentHash:hash(bytes),...actual,provider:executor.id,model:executor.model,adapterVersion:executor.version,cueIdentity:audioCueIdentity(r),voice:r.cue.voice,spokenTextHash:hash(r.cue.source.text),rendering:{voice:p.voice,rate:p.rate,pitch:p.pitch,volume:p.volume},placement:audioPlacement(r,actual),...(packaging?{packaging}:{})};
 return {status:'succeeded',output:{schema:'text/v1',text:canonical(m)},bytes,usage:null,provenance:{executorId:executor.id,adapterVersion:executor.version,cliVersion:executor.version,model:executor.model,sessionId:remoteId}};
}
