import {providerImages} from './shot-visual.mjs';
import { canonical,hash,fail } from './contracts.mjs';
import { prepareVideoSubmission,videoExecutor } from './video-runner.mjs';
import { inspectConfiguredVideo } from './video-codec.mjs';
import { wanConfig,validateBailianConfig,bailianOrigin,safeIdentity,protocolFacts } from './bailian-contract.mjs';
import { bailianHTTP } from './bailian-transport.mjs';

const outcome=(status,diagnostic)=>({status,diagnostic,output:null,usage:null});
export function bailianWanAdapter({workspaceId,config=wanConfig(workspaceId),getApiKey,allowNetwork=false,transport,timeoutMs=30000,onArtifact=()=>{}}={}){
 if(!transport&&!allowNetwork)fail('REAL_BAILIAN_AUTHORIZATION_REQUIRED');
 if(typeof getApiKey!=='function')fail('BAILIAN_CREDENTIAL_HOST_REQUIRED');
 validateBailianConfig(config,'video');
 if(config.service.workspaceId!==workspaceId)fail('INVALID_BAILIAN_CONFIG');
 const origin=bailianOrigin(config.service),executor=videoExecutor(config),send=transport??bailianHTTP,used=new Set();
 const emit=(onEvent,data)=>onEvent({bailian:{path:'wan',...data}});
 const headers=()=>{const key=getApiKey();if(typeof key!=='string'||!key.trim()||/[\r\n]/.test(key))fail('BAILIAN_CREDENTIAL_UNAVAILABLE');return {Authorization:'Bearer '+key,'Content-Type':'application/json'};};
 function facts(r,onEvent,stage){
  const o=r.output??{};
  emit(onEvent,{stage,requestId:safeIdentity(r.request_id),taskId:safeIdentity(o.task_id),code:safeIdentity(o.code??r.code)});
  for(const k of ['video_count','duration','input_video_duration','output_video_duration','fps','SR'])if(Number.isFinite(r.usage?.[k]))emit(onEvent,{stage:'usage',[k]:r.usage[k]});
 }
 async function json(request,onEvent){const r=await send({...request,maxBytes:65536});emit(onEvent,{stage:'http',httpStatus:r.status});if(r.bytes.length>65536)fail('BAILIAN_RESPONSE_LIMIT');if(r.status!==200){try{facts(JSON.parse(r.bytes.toString('utf8')),onEvent,'http-error');}catch{}return {failure:outcome(r.status>=400&&r.status<500?'failed':'unknown','BAILIAN_HTTP_'+r.status)};}return {data:JSON.parse(r.bytes.toString('utf8'))};}
 function result(submission,remoteId,bytes){
  const actual=inspectConfiguredVideo(bytes,config);
  const m={schema:'video-result/v1',requestHash:submission.requestHash,requestId:submission.requestId,remoteId,contentHash:hash(bytes),...actual,provider:executor.id,model:executor.model,adapterVersion:executor.version};
  return {status:'succeeded',output:{schema:'text/v1',text:canonical(m)},bytes,usage:null,provenance:{executorId:executor.id,adapterVersion:executor.version,cliVersion:executor.version,model:executor.model,sessionId:remoteId}};
 }
 return {capabilities:{submit:true,query:true,cancel:'local-only',idempotency:'no-remote-guarantee',amount:null},
  prepare(input){const submission=prepareVideoSubmission(input,executor);if(canonical(submission.request.config)!==canonical(config))fail('MEDIA_EXECUTOR_MISMATCH');
   const media=providerImages(input,submission,'video');
   const prompt=submission.request.visual?.prompt??submission.request.requirement.description;if(typeof prompt!=='string'||!prompt.trim()||[...prompt].length>20000)fail('BAILIAN_PROMPT_LIMIT');
   return {submission,body:{model:config.model,input:{prompt,...(media.length?{media}:{})},parameters:{...config.parameters}}};
  },
  launch({submission,body},{onEvent=()=>{}}={}){
   if(used.has(submission.requestId))fail('BAILIAN_DUPLICATE_SUBMISSION');used.add(submission.requestId);
   const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),timeoutMs);
   const completion=(async()=>{try{
    // Defer until the durable launch transaction has returned.
    await Promise.resolve();const h=headers();
    emit(onEvent,{stage:'submit-intent'});
    const r=await json({url:origin+'/api/v1/services/aigc/video-generation/video-synthesis',method:'POST',headers:{...h,'X-DashScope-Async':'enable'},body,signal:abort.signal},onEvent);
    if(r.failure)return r.failure;facts(r.data,onEvent,'submitted');
    const task=safeIdentity(r.data.output?.task_id),status=r.data.output?.task_status;
    if(!task)return outcome(r.data.code?'failed':'unknown','BAILIAN_SUBMIT_UNCONFIRMED');
    emit(onEvent,{stage:status,taskId:task});
    return outcome(status==='FAILED'?'failed':'unknown','BAILIAN_QUERY_REQUIRED');
   }catch{return outcome('unknown','BAILIAN_SUBMIT_UNCONFIRMED');}finally{clearTimeout(timer);}})();
   return {processId:process.pid,completion,cancel:()=>abort.abort()};
  },
  async query({requestId,media,events,onEvent=()=>{}}){
   const tasks=[...new Set(protocolFacts(events).filter(e=>e.path==='wan'&&e.stage==='submitted').map(e=>e.taskId).filter(Boolean))];
   if(tasks.length!==1)return outcome('unknown','BAILIAN_TASK_ID_UNAVAILABLE');
   if(!media||canonical(media.request.config)!==canonical(config))fail('MEDIA_EXECUTOR_MISMATCH');
   const task=tasks[0],abort=new AbortController(),timer=setTimeout(()=>abort.abort(),timeoutMs);
   try{
    const r=await json({url:origin+'/api/v1/tasks/'+encodeURIComponent(task),headers:headers(),signal:abort.signal},onEvent);
    // Query rejection cannot prove that the original generation failed.
    if(r.failure)return outcome('unknown','BAILIAN_QUERY_UNCONFIRMED');
    facts(r.data,onEvent,'query');const o=r.data.output;
    if(o?.task_id!==task)return outcome('unknown','BAILIAN_TASK_ID_MISMATCH');
    emit(onEvent,{stage:o.task_status,taskId:task});
    if(o.task_status==='FAILED')return outcome('failed','BAILIAN_REMOTE_FAILED');
    if(o.task_status==='CANCELED')return outcome('cancelled','BAILIAN_REMOTE_CANCELLED');
    if(o.task_status!=='SUCCEEDED')return outcome('unknown','BAILIAN_REMOTE_PENDING_OR_UNKNOWN');
    const u=new URL(o.video_url);
    if(u.protocol!=='https:'||u.username||u.password||u.port||!(/(^|\.)oss-cn-beijing\.aliyuncs\.com$/.test(u.hostname)||u.hostname==='dashscope-a717.oss-accelerate.aliyuncs.com'))fail('BAILIAN_DOWNLOAD_ORIGIN');
    // Never send the API credential to the signed artifact URL.
    const download=await send({url:u.href,method:'GET',headers:{},signal:abort.signal,maxBytes:config.maxBytes});
    if(download.status!==200||download.bytes.length>config.maxBytes)fail('BAILIAN_DOWNLOAD_FAILED');
    const bytes=Buffer.from(download.bytes);onArtifact({kind:'video',requestId,remoteId:task,bytes,contentHash:hash(bytes),transformation:'none'});
    emit(onEvent,{stage:'original-bytes',taskId:task,streamHash:hash(bytes),streamBytes:bytes.length});
    return result({requestId,...media},task,bytes);
   }catch(error){return outcome('unknown',/^INVALID_VIDEO|^UNSUPPORTED_VIDEO|^VIDEO_BOUNDS/.test(error.code??'')?'BAILIAN_MEDIA_INCOMPATIBLE':'BAILIAN_QUERY_UNCONFIRMED');}finally{clearTimeout(timer);}
  }
 };
}
