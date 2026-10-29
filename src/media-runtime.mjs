import {canonical,fail,keys} from './contracts.mjs';
import {openAIImageAdapter} from './openai-image-adapter.mjs';
import {openAIImageConfig,openAIImageOptions} from './openai-image-config.mjs';
import {bailianWanAdapter} from './bailian-wan-adapter.mjs';
import {bailianQwenSpeech} from './bailian-qwen-speech.mjs';
import {wanConfig} from './bailian-contract.mjs';
import {qwenSpeechConfig,qwenSpeechVoice} from './qwen-speech-contract.mjs';

const slots={image:{id:'openai-image',label:'OpenAI 图片',factory:openAIImageAdapter},video:{id:'wan-video',label:'Wan 视频',factory:bailianWanAdapter},audio:{id:'qwen-voice',label:'Qwen 人声',factory:bailianQwenSpeech}};
const notice='生成会将本次准确方案、相关文字与所选声音台词发送给选定供应商。';
const imageDefaults=()=>{const c=openAIImageConfig();return {model:c.model,size:`${c.parameters.width}x${c.parameters.height}`,quality:c.parameters.quality,background:c.parameters.background};};

// This is called only by the explicitly launched native host. The flags are
// nonsecret opt-ins; no credential value is read until an admitted submission.
// Passing an object makes the launcher contract testable without process.env.
export function createMediaRuntimeFromEnvironment(environment){
 if(environment?.STORY_MEDIA_NETWORK!=='1')return createMediaRuntime();
 const configuration={};
 if(environment.STORY_MEDIA_OPENAI==='1')configuration.image={allowNetwork:true,getApiKey:()=>environment.STORY_OPENAI_API_KEY};
 const workspaceId=environment.STORY_MEDIA_BAILIAN_WORKSPACE;
 if(environment.STORY_MEDIA_WAN==='1')configuration.video={allowNetwork:true,workspaceId,getApiKey:()=>environment.STORY_BAILIAN_API_KEY};
 if(environment.STORY_MEDIA_QWEN==='1')configuration.audio={allowNetwork:true,workspaceId,getApiKey:()=>environment.STORY_BAILIAN_API_KEY};
 return createMediaRuntime(configuration);
}

// Private host composition only. This module does not inspect environment,
// keychains, files or remote catalogs. Normal app assembly leaves it disabled.
// Synthetic runtimes are supplied by test hosts, never selected by HTTP input.
export function createMediaRuntime(configuration={}){
 keys(configuration,['image','video','audio'],[],'INVALID_MEDIA_RUNTIME');
 for(const [medium,host]of Object.entries(configuration)){
  keys(host,medium==='image'?['allowNetwork','getApiKey']:['allowNetwork','getApiKey','workspaceId'],[],'INVALID_MEDIA_RUNTIME');
  if(host.allowNetwork!==undefined&&typeof host.allowNetwork!=='boolean'||host.getApiKey!==undefined&&typeof host.getApiKey!=='function')fail('INVALID_MEDIA_RUNTIME');
  if(medium!=='image'&&host.workspaceId!==undefined)wanConfig(host.workspaceId);
 }
 const cache=new Map();
 function resolve({medium,configuration:choice}){
  const slot=slots[medium];if(!slot)fail('INVALID_MEDIA_MEDIUM');
  keys(choice,['profileId','options'],['profileId','options'],'INVALID_MEDIA_CONFIGURATION');
  if(choice.profileId!==slot.id)fail('MEDIA_CONFIGURATION_MISMATCH');
  keys(choice.options,medium==='image'?['model','size','quality','background']:[],[],'INVALID_MEDIA_CONFIGURATION');
  const host=configuration[medium]??{},available=host.allowNetwork===true&&typeof host.getApiKey==='function'&&(medium==='image'||typeof host.workspaceId==='string');
  const config=medium==='image'?openAIImageConfig(choice.options):medium==='video'?wanConfig(host.workspaceId??'not-configured'):qwenSpeechConfig(host.workspaceId??'not-configured');
  return {medium,profileId:slot.id,configuration:{profileId:slot.id,options:medium==='image'?{model:config.model,size:`${config.parameters.width}x${config.parameters.height}`,quality:config.parameters.quality,background:config.parameters.background}:{}},config,available,external:true,voice:medium==='audio'?{id:qwenSpeechVoice,label:'谢舒柔'}:null,reason:available?null:'MEDIA_RUNTIME_NOT_CONFIGURED'};
 }
 function describe(){return {profiles:Object.entries(slots).map(([medium,slot])=>{
  const defaults=medium==='image'?imageDefaults():{},r=resolve({medium,configuration:{profileId:slot.id,options:defaults}});
  const p=r.config.parameters,details=medium==='video'?[`固定 ${p.resolution}，画幅 ${p.ratio}，时长 ${p.duration} 秒`,p.audio?'视频包含声音':'视频不含声音','仅文字生成视频；首尾帧暂未接入']:medium==='audio'?[`固定声音：${r.voice.label}`,`${p.sampleRate} Hz，${p.channels} 声道，PCM WAV`,`单段最长 ${r.config.maxDurationMs/1000} 秒；仅准确对白或旁白`]:['每项生成一张 PNG；尺寸、精细程度与背景按本次选择','不自动编辑或上传参考图片'];
  return {id:slot.id,medium,label:slot.label,model:r.config.model,configured:r.available,available:r.available,reason:r.reason,defaults,details,description:details.join('；'),options:medium==='image'?{model:openAIImageOptions.models.map(m=>({value:m.id,label:m.label})),size:openAIImageOptions.sizes.map(s=>({value:`${s.width}x${s.height}`,label:s.label})),quality:openAIImageOptions.qualities.map(value=>({value,label:({low:'标准',medium:'精细',high:'高精细'})[value]})),background:openAIImageOptions.backgrounds.map(value=>({value,label:value==='transparent'?'透明':'不透明'}))}:{},voice:r.voice};
 }),cost:{amountGuaranteed:false,message:'供应商实际费用未知；调用次数有上限，金额没有硬封顶。'},externalMaterialNotice:notice};}
 function executor(frozen){
  const r=resolve({medium:frozen.medium,configuration:frozen.configuration});
  if(!r.available)fail('MEDIA_RUNTIME_NOT_CONFIGURED');
  if(frozen.profileId!==r.profileId||canonical(frozen.config)!==canonical(r.config))fail('MEDIA_CONFIGURATION_MISMATCH');
  const key=canonical([r.medium,r.config]);
  if(!cache.has(key))cache.set(key,slots[r.medium].factory({...configuration[r.medium],config:r.config}));
  return cache.get(key);
 }
 return Object.freeze({describe,resolve,executor,queryPolicy:medium=>medium==='video'?{automatic:true,maxQueries:20,intervalMs:3000}:{automatic:false,maxQueries:0,intervalMs:0}});
}
