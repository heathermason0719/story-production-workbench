import { canonical,fail,keys } from './contracts.mjs';
import { cosy35Model,validateDesignedVoice } from './cosy-design-contract.mjs';

export const wanProvider='bailian-wan',cosyProvider='bailian-cosyvoice';
export function bailianService(workspaceId){
 const service={region:'cn-beijing',workspaceId};validateBailianService(service);return service;
}
export function validateBailianService(s){
 keys(s,['region','workspaceId'],['region','workspaceId'],'INVALID_BAILIAN_CONFIG');
 if(s.region!=='cn-beijing'||typeof s.workspaceId!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9-]{0,62}$/.test(s.workspaceId))fail('INVALID_BAILIAN_CONFIG');
}
export const wanParameters=Object.freeze({resolution:'480P',ratio:'1:1',duration:5,audio:false,prompt_extend:false,seed:1,watermark:false});
export const cosyParameters=Object.freeze({voice:'longxiaobai',rate:1,pitch:1,volume:50,sampleRate:22050,channels:1,outputFormat:'wav'});
export const wanVideoOptions=Object.freeze({
 resolutions:Object.freeze(['480P','720P','1080P']),
 ratios:Object.freeze(['adaptive','21:9','16:9','4:3','1:1','3:4','9:16']),
 minDuration:2,maxDuration:30
});
export function videoOptions(config){
 const strategy=config.strategy==='text-to-video'?{}:{strategy:config.strategy};
 if(config.adapterVersion==='1')return strategy;
 const {duration,ratio,resolution}=config.parameters;
 return {...strategy,duration,ratio,resolution};
}
export function wanConfig(workspaceId,strategy='text-to-video',options={}){
 if(!['text-to-video','first-frame','first-last-frame','reference-to-video'].includes(strategy))fail('INVALID_BAILIAN_CONFIG');
 keys(options,['strategy','ratio','duration','resolution'],[],'INVALID_BAILIAN_CONFIG');
 if(options.strategy!==undefined&&strategy!==options.strategy)fail('INVALID_BAILIAN_CONFIG');
 const parameters={...wanParameters};
 if(strategy!=='text-to-video')parameters.ratio='adaptive';
 // Unmodified older settings keep the exact same hashes and defaults.
 const custom=['resolution','duration','ratio'].some(k=>Object.hasOwn(options,k));
 if(custom){
  const {resolution='480P',duration=5,ratio=parameters.ratio}=options;
  if(!wanVideoOptions.resolutions.includes(resolution)||!wanVideoOptions.ratios.includes(ratio)||
    !Number.isSafeInteger(duration)||duration<wanVideoOptions.minDuration||duration>wanVideoOptions.maxDuration)fail('INVALID_BAILIAN_CONFIG');
  Object.assign(parameters,{resolution,duration,ratio,seed:-1});
 }
 return {provider:wanProvider,adapterVersion:custom?'2':'1',model:'wan3.0-video',service:bailianService(workspaceId),strategy,parameters,maxBytes:(custom?64:16)*1024*1024};
}
export const cosyConfig=workspaceId=>({provider:cosyProvider,adapterVersion:'1',model:'cosyvoice-v1',service:bailianService(workspaceId),parameters:{...cosyParameters},maxBytes:4*1024*1024,maxDurationMs:30000});
export function cosy35Config(workspaceId,voiceDesign){validateDesignedVoice(voiceDesign,workspaceId);return {...cosyConfig(workspaceId),adapterVersion:'2',model:cosy35Model,parameters:{...cosyParameters,voice:voiceDesign.voiceId},voiceDesign:structuredClone(voiceDesign)};}
export function validateBailianConfig(c,kind){
 validateBailianService(c.service);
 const expected=kind==='video'?wanConfig(c.service.workspaceId,c.strategy,videoOptions(c)):c.model===cosy35Model?cosy35Config(c.service.workspaceId,c.voiceDesign):cosyConfig(c.service.workspaceId);
 if(canonical(c)!==canonical(expected))fail('INVALID_BAILIAN_CONFIG');
}
export const bailianOrigin=s=>{validateBailianService(s);return `https://${s.workspaceId}.cn-beijing.maas.aliyuncs.com`;};
export const safeIdentity=s=>typeof s==='string'&&/^[a-zA-Z0-9._-]{1,160}$/.test(s)?s:null;
// Persist only bounded allowlisted protocol facts. Never persist response text,
// request headers, signed URLs, arbitrary error messages or provider JSON.
export function bailianEvent(e){
 const data=e?.bailian;
 if(!data||!['wan','cosy','qwen-speech'].includes(data.path))return null;
 const out={path:data.path};
 for(const k of ['stage','taskId','requestId','code','streamHash','audioId','sourceHash','downloadHash'])if(safeIdentity(data[k]))out[k]=data[k];
 for(const k of ['httpStatus','duration','output_video_duration','input_video_duration','video_count','fps','SR','characters','streamBytes','input_tokens','output_tokens','total_tokens','httpsUpgrade'])if(Number.isFinite(data[k])&&data[k]>=0&&data[k]<=1e9)out[k]=data[k];
 const message=canonical(out);if(message.length>500)fail('INVALID_BAILIAN_EVENT');
 return {type:'bailian.'+out.path,message,sessionId:out.taskId??null};
}
export const protocolFacts=events=>(events??[]).flatMap(e=>{const v=e.payload?.event;if(!/^bailian\.(wan|cosy|qwen-speech)$/.test(v?.type??''))return [];try{return [JSON.parse(v.message)];}catch{return [];}});
