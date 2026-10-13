import { canonical,hash,fail } from './contracts.mjs';
import { prepareAudioSubmission,audioExecutor } from './audio-runner.mjs';
import { audioCueIdentity } from './audio.mjs';
import { audioPlacement } from './audio-basis.mjs';
import { finalizeCosyWav } from './cosy-wav.mjs';
import { cosyConfig,bailianOrigin,safeIdentity,validateBailianConfig } from './bailian-contract.mjs';
import { inspectAudio } from './audio-codec.mjs';
import { bailianSocket } from './bailian-transport.mjs';

const outcome=(status,diagnostic)=>({status,diagnostic,output:null,usage:null});
export function bailianCosyAdapter({workspaceId,config:suppliedConfig,getApiKey,allowNetwork=false,transport,timeoutMs=60000,onArtifact=()=>{}}={}){
 if(!transport&&!allowNetwork)fail('REAL_BAILIAN_AUTHORIZATION_REQUIRED');
 if(typeof getApiKey!=='function')fail('BAILIAN_CREDENTIAL_HOST_REQUIRED');
 const config=structuredClone(suppliedConfig??cosyConfig(workspaceId));validateBailianConfig(config,'audio');if(config.service.workspaceId!==workspaceId)fail('MEDIA_EXECUTOR_MISMATCH');
 const executor=audioExecutor(config),connect=transport??bailianSocket,used=new Set();
 const url=bailianOrigin(config.service).replace('https:','wss:')+'/api-ws/v1/inference';
 return {capabilities:{submit:true,query:false,cancel:'local-only',idempotency:'no-remote-guarantee',amount:null},
  prepare(input){const submission=prepareAudioSubmission(input,executor);if(canonical(submission.request.config)!==canonical(config))fail('MEDIA_EXECUTOR_MISMATCH');
   const text=submission.request.cue.source.text;if(typeof text!=='string'||!text.trim()||[...text].length>500||/[<>\u0000-\u001f]/u.test(text))fail('BAILIAN_SPEECH_TEXT_LIMIT');
   const p=config.parameters;return {submission,text,parameters:{text_type:'PlainText',voice:p.voice,format:'wav',sample_rate:p.sampleRate,volume:p.volume,rate:p.rate,pitch:p.pitch}};
  },
  launch({submission,text,parameters},{onEvent=()=>{}}={}){
   const taskId=submission.requestId;if(used.has(taskId))fail('BAILIAN_DUPLICATE_SUBMISSION');used.add(taskId);
   let socket,done=false,phase='connecting',length=0,count=0;const chunks=[],abort=new AbortController();let resolve;
   const completion=new Promise(r=>resolve=r),emit=data=>onEvent({bailian:{path:'cosy',taskId,...data}});
   function finish(result){if(done)return;done=true;clearTimeout(timer);socket?.close();resolve(result);}
   const timer=setTimeout(()=>finish(outcome('unknown','BAILIAN_STREAM_TIMEOUT')),timeoutMs);
   const message=(action,payload)=>({header:{action,task_id:taskId,streaming:'duplex'},payload});
   queueMicrotask(()=>{if(done)return;try{
    const key=getApiKey();if(typeof key!=='string'||!key.trim()||/[\r\n]/.test(key))return finish(outcome('failed','BAILIAN_CREDENTIAL_UNAVAILABLE'));
    socket=connect({url,headers:{Authorization:'Bearer '+key,'X-DashScope-WorkSpace':workspaceId},signal:abort.signal,maxBytes:config.maxBytes,
     onOpen(){if(done)return;phase='starting';emit({stage:'run-task'});socket.send(message('run-task',{task_group:'audio',task:'tts',function:'SpeechSynthesizer',model:config.model,parameters,input:{}}));},
     onMessage(data,binary){if(done)return;try{
      if(++count>10000)fail('BAILIAN_STREAM_LIMIT');
      if(binary){if(phase!=='streaming')fail('BAILIAN_STREAM_ORDER');length+=data.length;if(length>config.maxBytes)fail('BAILIAN_STREAM_LIMIT');chunks.push(Buffer.from(data));return;}
      if(typeof data!=='string'||Buffer.byteLength(data)>65536)fail('BAILIAN_MESSAGE_LIMIT');
      const e=JSON.parse(data),h=e.header;if(h?.task_id!==taskId)fail('BAILIAN_TASK_ID_MISMATCH');
      if(h.event==='task-started'){
       if(phase!=='starting')fail('BAILIAN_STREAM_ORDER');emit({stage:'task-started'});phase='streaming';
       socket.send(message('continue-task',{input:{text}}));socket.send(message('finish-task',{input:{}}));return;
      }
      if(h.event==='task-failed'){emit({stage:'task-failed',code:safeIdentity(h.error_code)});return finish(outcome('failed','BAILIAN_REMOTE_FAILED'));}
      if(phase!=='streaming')fail('BAILIAN_STREAM_ORDER');
      if(h.event==='result-generated'){
       const characters=e.payload?.usage?.characters;if(Number.isSafeInteger(characters)&&characters>=0)emit({stage:'usage',characters});return;
      }
      if(h.event!=='task-finished')fail('BAILIAN_STREAM_EVENT');
      const finalCharacters=e.payload?.usage?.characters;if(Number.isSafeInteger(finalCharacters)&&finalCharacters>=0)emit({stage:'usage',characters:finalCharacters});
      emit({stage:'task-finished',requestId:safeIdentity(h.attributes?.request_uuid)});const original=Buffer.concat(chunks);
      onArtifact({kind:'audio',requestId:taskId,remoteId:taskId,bytes:original,contentHash:hash(original),transformation:'concatenate-websocket-binary-frames'});
      emit({stage:'original-bytes',streamHash:hash(original),streamBytes:original.length});
      const result=cosyCompletedAudioResult(submission,original),m=JSON.parse(result.output.text);
      if(m.packaging){onArtifact({kind:'audio',requestId:taskId,remoteId:taskId,bytes:result.bytes,contentHash:m.contentHash,transformation:'cosyvoice-wav-lengths/v1',packaging:m.packaging});emit({stage:'wav-lengths-finalized',streamHash:m.contentHash,streamBytes:result.bytes.length});}
      finish(result);
     }catch(error){finish(outcome('unknown',/^INVALID_AUDIO|^UNSUPPORTED_AUDIO|^AUDIO_BOUNDS/.test(error.code??'')?'BAILIAN_MEDIA_INCOMPATIBLE':'BAILIAN_STREAM_UNCONFIRMED'));}},
     onError(e){emit({stage:'connection-error',code:safeIdentity(e.code)});finish(outcome(e.code==='BAILIAN_AUTH_REJECTED'&&phase==='connecting'?'failed':'unknown','BAILIAN_CONNECTION_UNCONFIRMED'));},
     onClose(){finish(outcome('unknown','BAILIAN_STREAM_INTERRUPTED'));}
    });
   }catch{finish(outcome('unknown','BAILIAN_CONNECTION_UNCONFIRMED'));}});
   return {processId:process.pid,completion,cancel(){emit({stage:'local-stop'});finish(outcome('unknown','BAILIAN_LOCAL_STOP_REMOTE_UNKNOWN'));abort.abort();}};
  },
  async query(){return outcome('unknown','BAILIAN_QUERY_UNSUPPORTED');}
 };
}

// Completion must already be established by the trusted protocol host. A
// packaged result is independently bound to persisted completion/hash events
// again by receiveAudio; this helper has no Core or network capability.
export function cosyCompletedAudioResult(submission,original){
 const {requestId:taskId,request:r}=submission,config=r.config,executor=audioExecutor(config),parameters=config.parameters;
 validateBailianConfig(config,'audio');
 // Only v1 has observed evidence for the sentinel-length edit. New model WAV
 // must pass unchanged; an incompatible stream is retained, never guessed.
 const {bytes,actual,packaging}=config.model==='cosyvoice-v1'?finalizeCosyWav(original,{completed:true,maxBytes:config.maxBytes,maxDurationMs:config.maxDurationMs}):{bytes:Buffer.from(original),actual:inspectAudio(original,{maxBytes:config.maxBytes,maxDurationMs:config.maxDurationMs}),packaging:null};
 const m={schema:'audio-result/v1',requestHash:submission.requestHash,requestId:taskId,remoteId:taskId,contentHash:hash(bytes),...actual,provider:executor.id,model:executor.model,adapterVersion:executor.version,cueIdentity:audioCueIdentity(r),voice:r.cue.voice,spokenTextHash:hash(r.cue.source.text),rendering:{voice:parameters.voice,rate:parameters.rate,pitch:parameters.pitch,volume:parameters.volume},placement:audioPlacement(r,actual),...(packaging?{packaging}: {})};
 return {status:'succeeded',output:{schema:'text/v1',text:canonical(m)},bytes,usage:null,provenance:{executorId:executor.id,adapterVersion:executor.version,cliVersion:executor.version,model:executor.model,sessionId:taskId}};
}
