import { fail,keys } from './contracts.mjs';

const freeze=value=>{if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
// Bounded public choices, never a live account catalog or a price promise.
// https://developers.openai.com/api/reference/resources/images/methods/generate/
export const openAIImageOptions=freeze({
  provider:'openai-images',adapterVersion:'2',
  models:[
    {id:'gpt-image-2.5-sunburst-2026-09-08',label:'GPT Image 2.5 Sunburst'},
    {id:'gpt-image-2.5-flare-2026-09-08',label:'GPT Image 2.5 Flare'}
  ],
  sizes:[
    {id:'1024x1024',width:1024,height:1024,label:'正方形 · 1024 × 1024'},
    {id:'1536x1024',width:1536,height:1024,label:'横向 · 1536 × 1024'},
    {id:'1024x1536',width:1024,height:1536,label:'纵向 · 1024 × 1536'},
    {id:'1536x864',width:1536,height:864,label:'横屏 16:9 · 1536 × 864'},
    {id:'864x1536',width:864,height:1536,label:'竖屏 9:16 · 864 × 1536'}
  ],
  qualities:['low','medium','high'],backgrounds:['opaque','transparent'],outputFormat:'png',maxBytes:16777216
});

export function validateOpenAIImageConfig(config){
  const error='INVALID_OPENAI_IMAGE_CONFIG';
  keys(config,['provider','adapterVersion','model','parameters','maxBytes'],['provider','adapterVersion','model','parameters','maxBytes'],error);
  keys(config.parameters,['width','height','seed','quality','background','outputFormat'],['width','height','seed','quality','background','outputFormat'],error);
  const p=config.parameters;
  if(config.provider!==openAIImageOptions.provider||config.adapterVersion!==openAIImageOptions.adapterVersion||
    !openAIImageOptions.models.some(m=>m.id===config.model)||config.maxBytes!==openAIImageOptions.maxBytes||
    !openAIImageOptions.sizes.some(s=>s.width===p.width&&s.height===p.height)||p.seed!==null||
    !openAIImageOptions.qualities.includes(p.quality)||!openAIImageOptions.backgrounds.includes(p.background)||p.outputFormat!==openAIImageOptions.outputFormat)fail(error);
  return config;
}

export function openAIImageConfig(options={}){
  keys(options,['model','size','quality','background'],[],'INVALID_OPENAI_IMAGE_CONFIG');
  const {model=openAIImageOptions.models[0].id,size='1024x1024',quality='low',background='opaque'}=options;
  const dimensions=openAIImageOptions.sizes.find(s=>s.id===size);
  if(!dimensions)fail('INVALID_OPENAI_IMAGE_CONFIG');
  const config={provider:openAIImageOptions.provider,adapterVersion:openAIImageOptions.adapterVersion,model,
    parameters:{width:dimensions.width,height:dimensions.height,seed:null,quality,background,outputFormat:'png'},maxBytes:openAIImageOptions.maxBytes};
  validateOpenAIImageConfig(config);
  return freeze(config);
}
