import {canonical,fail,keys} from './contracts.mjs';
import {openAIImageAdapter} from './openai-image-adapter.mjs';
import {openAIImageConfig,openAIImageOptions} from './openai-image-config.mjs';
import {bailianWanAdapter} from './bailian-wan-adapter.mjs';
import {bailianQwenSpeech} from './bailian-qwen-speech.mjs';
import {imageLimit} from './shot-visual.mjs';
import {wanConfig,videoOptions,wanVideoOptions} from './bailian-contract.mjs';
import {qwenSpeechConfig,qwenSpeechVoice} from './qwen-speech-contract.mjs';
import {bailianImageAdapter} from './bailian-image-adapter.mjs';
import {bailianImageConfig,registeredOpenAIImageConfig,imageProviderOptions} from './image-provider-config.mjs';

const slots={image:{id:'openai-image',label:'OpenAI 图片',factory:openAIImageAdapter},video:{id:'wan-video',label:'Wan 视频',factory:bailianWanAdapter},audio:{id:'qwen-voice',label:'Qwen 人声',factory:bailianQwenSpeech}};
const notice='按本次选择，将文字、勾选的图片或台词发给对应服务。';
const takeLimits=(medium,options)=>medium==='video'?{video:wanVideoOptions,maxReferences:imageLimit('wan3.0-video')}:
 medium==='image'?{referenceLimits:Object.fromEntries(options.models.map(m=>[m.id,imageLimit(m.id)]))}:{};
const videoFields=['strategy','resolution','ratio','duration'];
const videoDetails=['默认 5 秒 · 480P · 视频不带原声','做这一镜时可以选时长、清晰度、画幅、参考图和首尾帧'];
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
 if(Object.hasOwn(configuration,'registry'))return registeredRuntime(configuration);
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
  keys(choice.options,medium==='image'?['model','size','quality','background']:medium==='video'?videoFields:[],[],'INVALID_MEDIA_CONFIGURATION');
  const host=configuration[medium]??{},available=host.allowNetwork===true&&typeof host.getApiKey==='function'&&(medium==='image'||typeof host.workspaceId==='string');
  const config=medium==='image'?openAIImageConfig(choice.options):medium==='video'?wanConfig(host.workspaceId??'not-configured',choice.options.strategy,choice.options):qwenSpeechConfig(host.workspaceId??'not-configured');
  return {medium,profileId:slot.id,configuration:{profileId:slot.id,options:medium==='image'?{model:config.model,size:`${config.parameters.width}x${config.parameters.height}`,quality:config.parameters.quality,background:config.parameters.background}:medium==='video'?videoOptions(config):{}},config,available,external:true,voice:medium==='audio'?{id:qwenSpeechVoice,label:'谢舒柔'}:null,reason:available?null:'MEDIA_RUNTIME_NOT_CONFIGURED'};
 }
 function describe(){return {profiles:Object.entries(slots).map(([medium,slot])=>{
  const defaults=medium==='image'?imageDefaults():{},r=resolve({medium,configuration:{profileId:slot.id,options:defaults}});
  const p=r.config.parameters,details=medium==='video'?videoDetails:medium==='audio'?[`固定声音：${r.voice.label}`,`${p.sampleRate} Hz，${p.channels} 声道，PCM WAV`,`单段最长 ${r.config.maxDurationMs/1000} 秒；仅准确对白或旁白`]:['每项生成一张 PNG；尺寸、精细程度与背景按本次选择','可以选图作为参考'];
  return {id:slot.id,medium,...takeLimits(medium,openAIImageOptions),label:slot.label,model:r.config.model,configured:r.available,available:r.available,reason:r.reason,defaults,details,description:details.join('；'),options:medium==='image'?{model:openAIImageOptions.models.map(m=>({value:m.id,label:m.label})),size:openAIImageOptions.sizes.map(s=>({value:`${s.width}x${s.height}`,label:s.label})),quality:openAIImageOptions.qualities.map(value=>({value,label:({low:'标准',medium:'精细',high:'高精细'})[value]})),background:openAIImageOptions.backgrounds.map(value=>({value,label:value==='transparent'?'透明':'不透明'}))}:{},voice:r.voice};
 }),cost:{amountGuaranteed:false,message:'供应商实际费用未知；调用次数有上限，金额没有硬封顶。'},externalMaterialNotice:notice};}
 function executor(frozen){
  const r=resolve({medium:frozen.medium,configuration:frozen.configuration});
  if(!r.available)fail('MEDIA_RUNTIME_NOT_CONFIGURED');
  if(frozen.profileId!==r.profileId||canonical(frozen.config)!==canonical(r.config))fail('MEDIA_CONFIGURATION_MISMATCH');
  const key=canonical([r.medium,r.config]);
  if(!cache.has(key))cache.set(key,slots[r.medium].factory({...configuration[r.medium],config:r.config}));
  return cache.get(key);
 }
 return Object.freeze({describe,resolve,executor,queryPolicy:medium=>medium==='video'?{automatic:true,maxQueries:120,intervalMs:5000}:{automatic:false,maxQueries:0,intervalMs:0}});
}

function registeredRuntime(configuration){
 keys(configuration,['registry','actorId','allowNetwork','transports'],['registry'],'INVALID_MEDIA_RUNTIME');
 const {registry,actorId,allowNetwork=false,transports={}}=configuration;
 if(!registry||typeof registry.read!=='function'||typeof registry.resolve!=='function'||typeof allowNetwork!=='boolean'||actorId!==undefined&&(typeof actorId!=='string'||!actorId))fail('INVALID_MEDIA_RUNTIME');
 keys(transports,['openai','bailian'],[],'INVALID_MEDIA_RUNTIME');for(const t of Object.values(transports))if(typeof t!=='function')fail('INVALID_MEDIA_RUNTIME');
 const cache=new Map(),actors=new Map();
 const profileId=(s,medium)=>`service:${s.id}:${s.revision}:${medium}`;
 const region=s=>({beijing:'cn-beijing',singapore:'ap-southeast-1'})[s.region]??s.region;
 const mediaFor=s=>s.provider==='openai'?['image']:s.provider==='bailian'?(region(s)==='cn-beijing'?['image','video','audio']:['image']):[];
 function parse(profile){const m=/^service:([a-zA-Z0-9._-]{1,100}):([1-9][0-9]*):(image|video|audio)$/.exec(profile??'');if(!m||!Number.isSafeInteger(Number(m[2])))fail('MEDIA_CONFIGURATION_MISMATCH');return {serviceId:m[1],revision:Number(m[2]),medium:m[3]};}
 function configFor(s,medium,options){
  if(!mediaFor(s).includes(medium))fail('MEDIA_CONFIGURATION_MISMATCH');
  if(medium==='image'){
   if(s.provider==='openai')return registeredOpenAIImageConfig(options,{id:s.id,revision:s.revision});
   keys(options,['model','size','seed','promptExtend','watermark'],[],'INVALID_MEDIA_CONFIGURATION');
   return bailianImageConfig({region:region(s),workspaceId:s.workspaceId,...options},{id:s.id,revision:s.revision});
  }
  keys(options,medium==='video'?videoFields:[],[],'INVALID_MEDIA_CONFIGURATION');return medium==='video'?wanConfig(s.workspaceId,options.strategy,options):qwenSpeechConfig(s.workspaceId);
 }
 const choiceFor=(config,medium)=>medium==='video'?videoOptions(config):medium!=='image'?{}:config.provider==='openai-images'?{model:config.model,size:`${config.parameters.width}x${config.parameters.height}`,quality:config.parameters.quality,background:config.parameters.background}:{model:config.model,size:`${config.parameters.width}x${config.parameters.height}`,seed:config.parameters.seed,promptExtend:config.parameters.promptExtend,watermark:config.parameters.watermark};
 function resolve({medium,configuration:choice,historical=false}){
  if(!actorId)fail('MEDIA_RUNTIME_NOT_CONFIGURED');
  if(!slots[medium])fail('INVALID_MEDIA_MEDIUM');
  keys(choice,['profileId','options'],['profileId','options'],'INVALID_MEDIA_CONFIGURATION');
  const pin=parse(choice.profileId);if(pin.medium!==medium)fail('MEDIA_CONFIGURATION_MISMATCH');
  const resolved=registry.resolve({actorId,serviceId:pin.serviceId,...(historical?{revision:pin.revision}:{})}),s=resolved.service;
  if(s.revision!==pin.revision||!historical&&(!s.enabled||!s.hasSecret))fail('MEDIA_CONFIGURATION_MISMATCH');
  const config=configFor(s,medium,choice.options),available=(allowNetwork||typeof transports[s.provider]==='function')&&s.hasSecret&&typeof resolved.getApiKey==='function';
  return {medium,profileId:choice.profileId,configuration:{profileId:choice.profileId,options:choiceFor(config,medium)},config,available,external:true,voice:medium==='audio'?{id:qwenSpeechVoice,label:'谢舒柔'}:null,reason:available?null:'MEDIA_RUNTIME_NOT_CONFIGURED'};
 }
 function describe(){
  const state=actorId?registry.read({actorId}):{services:[],defaults:{}},profiles=[];
  for(const s of state.services)for(const medium of mediaFor(s)){
   const base=medium==='image'?imageProviderOptions(s.provider).defaults:{},defaults={...base,...s.defaults?.[medium]},options=medium==='image'?imageProviderOptions(s.provider):null;
   let config,reason=null;try{config=configFor(s,medium,defaults);}catch{reason='MEDIA_CONFIGURATION_MISMATCH';}
   const available=!reason&&s.enabled&&s.hasSecret&&(allowNetwork||typeof transports[s.provider]==='function');
   const details=medium==='image'?['文字或参考图生成，每次调用一张 PNG',s.provider==='bailian'?'异步提交并按原任务查询；返回图片保存为实际字节':'OpenAI 原生 Images；精细程度与背景按本次选择']:medium==='video'?videoDetails:['固定声音：谢舒柔','22050 Hz，单声道，PCM WAV；仅北京业务空间'];
   const model=config?.model??defaults.model;
   profiles.push({id:profileId(s,medium),medium,...takeLimits(medium,options),label:s.name+' · '+({image:'图片',video:'视频',audio:'人声'})[medium],serviceId:s.id,serviceRevision:s.revision,provider:s.provider,model,configured:available,available,reason:reason??(available?null:'MEDIA_RUNTIME_NOT_CONFIGURED'),defaults:config?choiceFor(config,medium):defaults,details,description:details.join('；'),options:options?{...options.options,size:options.sizes.filter(size=>!options.models.find(m=>m.id===model)?.sizes||options.models.find(m=>m.id===model).sizes.includes(size.id)).map(size=>({value:size.id,label:size.label}))}:{},modelSizes:options?Object.fromEntries(options.models.map(m=>[m.id,options.sizes.filter(z=>!m.sizes||m.sizes.includes(z.id)).map(z=>({value:z.id,label:z.label}))])):{},voice:medium==='audio'?{id:qwenSpeechVoice,label:'谢舒柔'}:null});
  }
  const defaults={image:null,video:null,audio:null},defaultProfileIds={};
  for(const medium of Object.keys(defaults)){
   const choice=state.defaults?.[medium],p=choice&&profiles.find(p=>p.medium===medium&&p.id===`service:${choice.serviceId}:${choice.revision}:${medium}`&&p.available);
   if(choice)defaultProfileIds[medium]=`service:${choice.serviceId}:${choice.revision}:${medium}`;
   if(p){const options={...p.defaults,...choice.options,model:choice.model};try{const r=resolve({medium,configuration:{profileId:p.id,options:medium==='image'?options:{}}});defaults[medium]=r.configuration;defaultProfileIds[medium]=p.id;}catch{}}
  }
  return {profiles,defaults,defaultProfileIds,cost:{amountGuaranteed:false,message:'供应商实际费用未知；调用次数有上限，金额没有硬封顶。'},externalMaterialNotice:notice};
 }
 function executor(frozen){
  const r=resolve({medium:frozen.medium,configuration:frozen.configuration,historical:true});
  if(!r.available)fail('MEDIA_RUNTIME_NOT_CONFIGURED');
  if(frozen.profileId!==r.profileId||canonical(frozen.config)!==canonical(r.config))fail('MEDIA_CONFIGURATION_MISMATCH');
  const key=canonical([r.profileId,r.config]);
  if(!cache.has(key)){
   const pin=parse(r.profileId),resolved=registry.resolve({actorId,serviceId:pin.serviceId,revision:pin.revision}),s=resolved.service;
   const factory=r.medium==='image'?(s.provider==='openai'?openAIImageAdapter:bailianImageAdapter):slots[r.medium].factory;
   cache.set(key,factory({config:r.config,allowNetwork,getApiKey:resolved.getApiKey,...(r.medium!=='image'?{workspaceId:s.workspaceId}:{}),...(transports[s.provider]?{transport:transports[s.provider]}:{})}));
  }
  return cache.get(key);
 }
 return Object.freeze({describe,resolve,executor,forActor:id=>{if(!actors.has(id))actors.set(id,registeredRuntime({...configuration,actorId:id}));return actors.get(id);},queryPolicy:(medium,choice)=>({automatic:medium==='video'||medium==='image'&&(!choice||parse(choice.profileId).medium==='image'&&registry.resolve({actorId,serviceId:parse(choice.profileId).serviceId,revision:parse(choice.profileId).revision}).service.provider==='bailian'),maxQueries:120,intervalMs:5000})});
}
