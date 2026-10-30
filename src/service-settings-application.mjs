import {fail,keys} from './contracts.mjs';
import {imageProviderOptions,bailianImageConfig} from './image-provider-config.mjs';
import {openAIImageConfig} from './openai-image-config.mjs';

export const serviceSettingsMethods=Object.freeze(['readServiceSettings','saveServiceProfile','removeServiceProfile','setServiceDefault','checkServiceConnection','readServiceOperation','readServiceLog']);
const mutations=new Set(['saveServiceProfile','removeServiceProfile','setServiceDefault','checkServiceConnection']);
const safeCode=e=>/^[A-Z][A-Z0-9_]{0,99}$/.test(e?.code??'')?e.code:'SERVICE_CONNECTION_FAILED';
// Only the trusted local host constructs this facade. Identity comes from the
// unforgeable application context; neither HTTP nor Agent tools supply it.
export function createServiceSettingsApplication({registry,mediaRuntime,checkTransport}={}){
 const checks=new Map(),logs=new Map(),active=new Set();
 const scoped=actorId=>mediaRuntime.forActor?.(actorId)??mediaRuntime;
 const log=(actorId,value)=>{const rows=logs.get(actorId)??[];rows.push({...value,at:new Date().toISOString()});logs.set(actorId,rows.slice(-100));};
 function validateService(s){
  if(s.provider==='openai'){
   if(s.region!==undefined||s.workspaceId!==undefined||s.defaults?.video||s.defaults?.audio)fail('INVALID_SERVICE_CONFIG');
   openAIImageConfig(s.defaults?.image??{});
  }else if(s.provider==='bailian'){
   if(s.defaults?.image)keys(s.defaults.image,['model','size','seed','promptExtend','watermark'],[],'INVALID_IMAGE_PROVIDER_CONFIG');
   const region={beijing:'cn-beijing',singapore:'ap-southeast-1'}[s.region];
   bailianImageConfig({region,workspaceId:s.workspaceId,...s.defaults?.image});
   for(const medium of ['video','audio'])if(s.defaults?.[medium]&&Object.keys(s.defaults[medium]).length)fail('INVALID_SERVICE_CONFIG');
   if(region!=='cn-beijing'&&(s.defaults?.video||s.defaults?.audio))fail('INVALID_SERVICE_CONFIG');
  }else fail('INVALID_SERVICE_CONFIG');
 }
 async function authenticationCheck(secret){
  const request={url:'https://api.openai.com/v1/models',method:'GET',headers:{Authorization:'Bearer '+secret},maxBytes:1048576,signal:AbortSignal.timeout(15000)};
  if(checkTransport)return checkTransport(request);
  const response=await fetch(request.url,{method:'GET',headers:request.headers,signal:request.signal,redirect:'error'}),chunks=[];let size=0;
  for await(const chunk of response.body??[]){size+=chunk.length;if(size>request.maxBytes)fail('SERVICE_RESPONSE_INVALID');chunks.push(chunk);}
  return {status:response.status,bytes:Buffer.concat(chunks)};
 }
 async function invoke(method,p,identity){
  if(!serviceSettingsMethods.includes(method))fail('NOT_FOUND');
  if(!identity?.actorId)fail('TRUSTED_CONTEXT_REQUIRED');
  if(mutations.has(method)&&identity.operator!==true)fail('SERVICE_CONFIGURATION_DENIED');
  const {actorId}=identity;
  if(method==='readServiceSettings'){keys(p,[],[]);const state=registry.read({actorId});return {...state,mediaConfiguration:scoped(actorId).describe(),imageOptions:{openai:imageProviderOptions('openai'),bailian:imageProviderOptions('bailian')},checks:state.services.flatMap(s=>{const c=checks.get(actorId+'/'+s.id);return c?.revision===s.revision?[c]:[];})};}
  if(method==='readServiceOperation'){keys(p,['commandId'],['commandId']);return registry.outcome({actorId,...p});}
  if(method==='readServiceLog'){keys(p,[],[]);return {entries:structuredClone(logs.get(actorId)??[])};}
  if(method==='saveServiceProfile'){
   keys(p,['commandId','expectedVersion','service','secret'],['commandId','expectedVersion','service']);
   // Resolve an acknowledged original command before checking the current
   // profile. An uncertain save never changes its identity or secret intent.
   validateService(p.service);const result=registry.save({actorId,...p});log(actorId,{action:'save',serviceId:result.serviceId,revision:result.revision});return result;
  }
  if(method==='removeServiceProfile'){keys(p,['commandId','expectedVersion','serviceId'],['commandId','expectedVersion','serviceId']);const result=registry.remove({actorId,...p});log(actorId,{action:'remove',serviceId:p.serviceId});return result;}
  if(method==='setServiceDefault'){
   keys(p,['commandId','expectedVersion','capability','selection'],['commandId','expectedVersion','capability','selection']);
   const old=registry.outcome({actorId,commandId:p.commandId});
   // Registry still verifies the exact original intent for idempotent replay.
   if(old.status!=='applied'&&p.selection&&p.capability!=='text'){
    const s=p.selection,runtime=scoped(actorId),profileId=`service:${s.serviceId}:${s.revision}:${p.capability}`,profile=runtime.describe().profiles.find(x=>x.id===profileId&&x.medium===p.capability);
    if(!profile)fail('MEDIA_CONFIGURATION_MISMATCH');
    const options=p.capability==='image'?{...profile.defaults,...s.options,model:s.model}:{};
    const frozen=runtime.resolve({medium:p.capability,configuration:{profileId,options}});
    if(frozen.config.model!==s.model)fail('MEDIA_CONFIGURATION_MISMATCH');
   }
   const result=registry.setDefault({actorId,...p});log(actorId,{action:'default',capability:p.capability});return result;
  }
  keys(p,['serviceId','revision'],['serviceId','revision']);
  const resolved=registry.resolve({actorId,serviceId:p.serviceId}),s=resolved.service;
  if(s.revision!==p.revision)fail('SERVICE_CONFIG_CHANGED');
  validateService(s);const key=actorId+'/'+s.id;if(active.has(key))fail('SERVICE_CHECK_BUSY');active.add(key);
  let result;
  try{
   if(s.provider==='bailian')result={ok:true,scope:'configuration',message:'已核对地域、业务空间和模型参数；未联网，密钥和模型权限需试生成核验。'};
   else{
    const response=await authenticationCheck(resolved.getApiKey());
    if(!response||!Number.isInteger(response.status)||response.bytes?.length>1048576)fail('SERVICE_RESPONSE_INVALID');
    if(response.status!==200)fail(response.status===401||response.status===403?'SERVICE_AUTHENTICATION_FAILED':response.status===429?'SERVICE_RATE_LIMITED':'SERVICE_CONNECTION_FAILED');
    let body;try{body=JSON.parse(Buffer.from(response.bytes).toString('utf8'));}catch{fail('SERVICE_RESPONSE_INVALID');}
    if(!Array.isArray(body.data))fail('SERVICE_RESPONSE_INVALID');
    result={ok:true,scope:'authentication',message:'账号认证请求已通过；未生成图片，图片权限、余额和质量仍需试生成核验。'};
   }
  }catch(error){result={ok:false,scope:s.provider==='bailian'?'configuration':'authentication',code:safeCode(error),message:'检查未通过，请核对账号、网络和服务设置。'};}
  finally{active.delete(key);}
  result={serviceId:s.id,revision:s.revision,...result};checks.set(key,result);log(actorId,{action:'check',serviceId:s.id,revision:s.revision,scope:result.scope,ok:result.ok,...(result.code?{code:result.code}:{})});return result;
 }
 return Object.freeze({invoke});
}
