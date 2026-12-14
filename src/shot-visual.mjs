import {canonical,fail,hash,id,keys,name} from './contracts.mjs';
import {readBytes} from './content-store.mjs';
import {inspectPNG,opaquePNG} from './image-codec.mjs';

// Requests contain exact local identities and digests. Only the trusted launch
// path materializes bytes, never the journal, worker input, log or HTTP client.
export function imageLimit(model) {
  if(model.startsWith('gpt-image-'))return 16;
  if(model.startsWith('qwen-image-3.'))return 3;
  if(model.startsWith('qwen-image-2.'))return 10;
  if(model.startsWith('wan2.7-image'))return 9;
  return 10;
}
export function checkImageRef(ref){
  const fields=ref?.imageId?['imageId','contentHash']:['objectId','revisionId','contentHash'];
  keys(ref,ref?.imageId?[...fields,'subject']:fields,fields,'INVALID_SHOT_IMAGE');
  if('subject'in ref){
    keys(ref.subject,['kind','name'],['kind','name'],'INVALID_SHOT_IMAGE');
    if(!['character','location'].includes(ref.subject.kind))fail('INVALID_SHOT_IMAGE');
    name(ref.subject.name,'INVALID_SHOT_IMAGE');
  }
  for(const k of fields.slice(0,-1))id(ref[k],'INVALID_SHOT_IMAGE');
  if(typeof ref.contentHash!=='string'||!/^[a-f0-9]{64}$/.test(ref.contentHash))fail('INVALID_SHOT_IMAGE');
}
export function videoStrategy(images){
  return !images.length?'text-to-video':images[0].role==='reference_image'?'reference-to-video':
    images.length===2?'first-last-frame':'first-frame';
}
export function validateVisualLayout(v,medium,config){
  keys(v,['prompt','images'],['prompt','images'],'INVALID_SHOT_IMAGES');
  if(!['image','video'].includes(medium)||typeof v.prompt!=='string'||!v.prompt.trim()||Array.from(v.prompt).length>5000||
      !Array.isArray(v.images)||v.images.length>imageLimit(config.model))fail('INVALID_SHOT_IMAGES');
  const roles=v.images.map(i=>i?.role);
  if(!roles.every(r=>r==='reference_image')&&
    !(medium==='video'&&['first_frame','first_frame,last_frame'].includes(roles.join(','))))fail('INVALID_SHOT_FRAMES');
  if(v.images.length&&config.model.startsWith('wan2.7-image')&&config.parameters.width*config.parameters.height>2048**2)fail('SHOT_IMAGE_SIZE');
}
export function validateVisual(v,medium,config){
  validateVisualLayout(v,medium,config);
  for(const item of v.images){
    keys(item,['role','ref'],['role','ref'],'INVALID_SHOT_IMAGES');
    checkImageRef(item.ref);
  }
  if(medium==='video'&&config.provider==='bailian-wan'&&config.strategy!==videoStrategy(v.images))fail('INVALID_SHOT_FRAMES');
}
export function validateReferenceSize(config,{width,height,byteLength}){
  if(config.model.startsWith('qwen-image')&&byteLength>10*1024*1024)fail('SHOT_IMAGE_SIZE');
  if(config.model.startsWith('wan')&&(Math.min(width,height)<240||Math.max(width,height)>8000||byteLength>20*1024*1024))fail('SHOT_IMAGE_SIZE');
  if(config.provider.startsWith('bailian')&&Math.max(width,height)>8*Math.min(width,height))fail('SHOT_IMAGE_SIZE');
}
export function shotSubmission(db,row){
  if(!row)return null;
  const request=JSON.parse(row.request);
  const submission={request,requestHash:row.request_hash};
  if(request.visual)submission.pictures=request.visual.images.map(({ref})=>readBytes(db,ref.contentHash));
  return submission;
}
export function providerImages(input,submission,medium){
  const {request,requestHash}=submission,pictures=input.media?.pictures??[];
  if(!request.visual){
    if(pictures.length||medium==='video'&&request.config.provider==='bailian-wan'&&request.config.strategy!=='text-to-video')fail('INVALID_SHOT_IMAGES');
    return [];
  }
  const v=request.visual;
  validateVisual(v,medium,request.config);
  if(hash(canonical(request))!==requestHash||!Array.isArray(pictures)||pictures.length!==v.images.length)fail('SHOT_IMAGE_CHANGED');
  return v.images.map(({ref,role},i)=>{
    const bytes=pictures[i];
    if(!Buffer.isBuffer(bytes)||hash(bytes)!==ref.contentHash)fail('SHOT_IMAGE_CHANGED');
    validateReferenceSize(request.config,inspectPNG(bytes));
    // Wan video requires opaque images. The original is kept untouched.
    const png=medium==='video'?opaquePNG(bytes):bytes;
    if(medium==='video'&&png.length>20*1024*1024)fail('SHOT_IMAGE_SIZE');
    return {type:role,url:'data:image/png;base64,'+png.toString('base64')};
  });
}
