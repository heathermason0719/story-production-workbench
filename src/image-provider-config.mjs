import {fail,keys} from './contracts.mjs';
import {openAIImageConfig,openAIImageOptions,validateOpenAIImageConfig} from './openai-image-config.mjs';

const freeze=value=>{if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
const error='INVALID_IMAGE_PROVIDER_CONFIG';
const models=['qwen-image-3.0-pro','qwen-image-3.0','qwen-image-2.1-pro','qwen-image-2.1-turbo','wan2.7-image-pro','wan2.7-image'];
const sizes=['1024x1024','1536x1024','1024x1536','1536x864','864x1536','2048x2048','4096x4096'];
export function validateServiceIdentity(identity){
 keys(identity,['id','revision'],['id','revision'],error);
 if(typeof identity.id!=='string'||!/^[a-zA-Z0-9._-]{1,100}$/.test(identity.id)||!Number.isSafeInteger(identity.revision)||identity.revision<1)fail(error);
 return identity;
}
export function imageProviderOptions(provider){
 if(provider==='openai')return freeze({...openAIImageOptions,defaults:{model:openAIImageOptions.models[0].id,size:'1024x1024',quality:'low',background:'opaque'},options:{model:openAIImageOptions.models.map(m=>({value:m.id,label:m.label})),size:openAIImageOptions.sizes.map(s=>({value:s.id,label:s.label})),quality:openAIImageOptions.qualities.map(value=>({value,label:value})),background:openAIImageOptions.backgrounds.map(value=>({value,label:value}))}});
 if(provider!=='bailian')fail(error);
 const modelChoices=models.map(id=>({id,label:id,sizes:sizes.filter(size=>{const [w,h]=size.split('x').map(Number);return dimensions(w,h,id);})})),sizeChoices=sizes.map(id=>{const [width,height]=id.split('x').map(Number);return {id,width,height,label:`${width} × ${height}`};});
 return freeze({provider:'bailian-image',adapterVersion:'1',models:modelChoices,sizes:sizeChoices,options:{model:modelChoices.map(m=>({value:m.id,label:m.label})),size:sizeChoices.filter(s=>modelChoices[0].sizes.includes(s.id)).map(s=>({value:s.id,label:s.label}))},defaults:{model:models[0],size:'1024x1024'},outputFormat:'png',maxBytes:16777216});
}
export function registeredOpenAIImageConfig(options,identity){
 validateServiceIdentity(identity);
 return freeze({...openAIImageConfig(options),adapterVersion:'3',serviceIdentity:structuredClone(identity)});
}
function bounds(model){return {min:model.startsWith('qwen-')?512**2:768**2,max:model==='wan2.7-image-pro'?4096**2:2048**2};}
function dimensions(width,height,model){
 const b=bounds(model);
 return Number.isSafeInteger(width)&&Number.isSafeInteger(height)&&width>=1&&height>=1&&width<=4096&&height<=4096&&width*height>=b.min&&width*height<=b.max&&width/height>=1/8&&width/height<=8;
}
export function bailianImageConfig(options={},identity){
 keys(options,['region','workspaceId','model','size','seed','promptExtend','watermark'],['region','workspaceId'],error);
 const {region,workspaceId,model=models[0],size='1024x1024',seed=null,promptExtend=false,watermark=false}=options;
 if(typeof size!=='string'||!/^\d{1,4}x\d{1,4}$/.test(size))fail(error);
 const [width,height]=size.split('x').map(Number);
 const config={provider:'bailian-image',adapterVersion:'1',model,service:{region,workspaceId},parameters:{width,height,seed,promptExtend,watermark,outputFormat:'png'},maxBytes:16777216,...(identity?{serviceIdentity:structuredClone(identity)}:{})};
 validateImageProviderConfig(config);return freeze(config);
}
export function validateImageProviderConfig(config){
 if(config?.provider==='openai-images'){
  if(config.adapterVersion==='3'){
   keys(config,['provider','adapterVersion','model','parameters','maxBytes','serviceIdentity'],['provider','adapterVersion','model','parameters','maxBytes','serviceIdentity'],error);
   validateServiceIdentity(config.serviceIdentity);const {serviceIdentity,...base}=config;validateOpenAIImageConfig({...base,adapterVersion:'2'});return config;
  }
  return validateOpenAIImageConfig(config);
 }
 keys(config,['provider','adapterVersion','model','service','parameters','maxBytes','serviceIdentity'],['provider','adapterVersion','model','service','parameters','maxBytes'],error);
 keys(config.service,['region','workspaceId'],['region','workspaceId'],error);
 keys(config.parameters,['width','height','seed','promptExtend','watermark','outputFormat'],['width','height','seed','promptExtend','watermark','outputFormat'],error);
 const s=config.service,p=config.parameters;
 if(config.provider!=='bailian-image'||config.adapterVersion!=='1'||!models.includes(config.model)||config.maxBytes!==16777216||!['cn-beijing','ap-southeast-1'].includes(s.region)||typeof s.workspaceId!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9-]{0,62}$/.test(s.workspaceId)||!dimensions(p.width,p.height,config.model)||p.outputFormat!=='png'||typeof p.promptExtend!=='boolean'||typeof p.watermark!=='boolean'||p.seed!==null&&(!Number.isSafeInteger(p.seed)||p.seed<0||p.seed>2147483647))fail(error);
 if(config.serviceIdentity)validateServiceIdentity(config.serviceIdentity);
 if(config.model.startsWith('wan')&&p.promptExtend!==false)fail(error);
 return config;
}
export function validateImageDimensions(actual,config){
 if(config.provider==='bailian-image'){
  validateImageProviderConfig(config);
  // Wan documents model-side resolution adjustment. Preserve the actual byte
  // dimensions and enforce the declared model's area/ratio/receiver envelope.
  if(!dimensions(actual.width,actual.height,config.model))fail('MEDIA_CONTENT_MISMATCH');
  if(config.model.startsWith('qwen-')&&(actual.width!==config.parameters.width||actual.height!==config.parameters.height))fail('MEDIA_CONTENT_MISMATCH');
 }else if(actual.width!==config.parameters.width||actual.height!==config.parameters.height)fail('MEDIA_CONTENT_MISMATCH');
 return actual;
}
export const bailianImageOrigin=config=>{validateImageProviderConfig(config);return `https://${config.service.workspaceId}.${config.service.region}.maas.aliyuncs.com`;};
