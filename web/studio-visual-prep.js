const el=(tag,text,attrs={})=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);return n;};
const btn=(label,action,primary=false)=>{const b=el('button',label,{type:'button',class:'btn btn-sm '+(primary?'btn-primary':'btn-secondary')});b.onclick=action;return b;};
const label=role=>role==='character'?'定妆照':'场景图';
const err=e=>({VISUAL_PREP_OUTDATED:'分镜已有新版。请先切回最新方案，旧照片和清单都保留了。',VISUAL_PREP_CHANGED:'有人更新了参考图。重新打开核对后再保存。',VISUAL_PREP_SCOPE:'这张图不属于当前人物、地点或镜头。',ACTION_NOT_ALLOWED:'当前成员只能查看。',INVALID_VISUAL_PREP_IMAGE:'这张图片无法保存，请换一张图片。',INVALID_IMAGE_BYTES:'图片损坏或太大，请换一张。',UNSUPPORTED_IMAGE_FORMAT:'无法读取这种图片，请换一张 PNG、JPG 或 WebP。'}[e.code]??(e.code?'暂时没能完成，请重试。':e.message));
export async function png(file){
 if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>24*1024*1024)throw Error('请选择 24 MB 以内的 PNG、JPG 或 WebP。');
 const bitmap=await createImageBitmap(file).catch(()=>{throw Error('打不开这张图片，请换一张。');});
 try{
  const canvas=el('canvas'),scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
  canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
  const base64=canvas.toDataURL('image/png').split(',')[1];
  return {base64,filename:file.name.replace(/[\\/\u0000-\u001f]/g,'_').slice(0,155),width:canvas.width,height:canvas.height};
 }finally{bitmap.close();}
}
export function createVisualPrep({invoke,dialog,notify,canEdit,render,active}){
 const dataScope=w=>({projectId:w.projectId,handoffId:w.buffer.value.id,version:w.buffer.value.version});
 const mountable=w=>w.buffer.value?.id&&!w.buffer.dirty&&!w.buffer.pending;
 const editable=(w,state)=>state.latest&&canEdit(w);
 const load=w=>invoke('readVisualPrep',dataScope(w));
 const refresh=w=>{w.visualPrep=null;if(active(w))render(w);};
 function withState(w,region,populate){
  if(!mountable(w)){region.append(el('p','先保存制作方案，照片和清单才会关联到正确的镜头。',{class:'production-help'}));return;}
  const key=JSON.stringify(dataScope(w));
  const state=w.visualPrep?.key===key?w.visualPrep.promise:load(w);
  w.visualPrep={key,promise:state};
  region.append(el('p','正在读取参考图…',{class:'production-help'}));
  state.then(value=>{if(active(w)&&region.isConnected){region.replaceChildren();populate(value);}}).catch(()=>{
   if(w.visualPrep?.promise===state)w.visualPrep=null;
   if(active(w)&&region.isConnected)region.replaceChildren(el('p','没能读到参考图。',{class:'production-help'}),btn('重新读取',()=>refresh(w)));
  });
 }
 function thumb(w,image,title,poster=false,scope=dataScope(w)){
  const holder=el('div',null,{class:'visual-prep-thumb'+(poster?' visual-prep-poster':'')});
  if(!image){holder.append(el('span','还没有照片'));return holder;}
  const img=el('img',null,{alt:title,loading:'lazy'});holder.append(img);
  const begin=async()=>{
   try{
    if(!holder.isConnected)return;
    const {base64}=await invoke('readVisualPrepImage',{...scope,imageId:image.id});
    if(!holder.isConnected)return;
    const url=URL.createObjectURL(new Blob([Uint8Array.from(atob(base64),x=>x.charCodeAt(0))],{type:'image/png'}));
    img.addEventListener('load',()=>URL.revokeObjectURL(url),{once:true});img.addEventListener('error',()=>URL.revokeObjectURL(url),{once:true});img.src=url;
   }catch{if(holder.isConnected)holder.replaceChildren(el('span','照片暂不可读'));}
  };
  if(typeof IntersectionObserver==='undefined')queueMicrotask(begin);
  else{
   queueMicrotask(()=>{if(!holder.isConnected)return;const observer=new IntersectionObserver((entries)=>{if(entries.some(e=>e.isIntersecting)){observer.disconnect();void begin();}},{rootMargin:'100px'});observer.observe(holder);
     // A tab switch can remove a thumbnail before it comes into view.
     const cleanup=new MutationObserver(()=>{if(!holder.isConnected){observer.disconnect();cleanup.disconnect();}});cleanup.observe(holder.closest('.studio-body')??document.body,{childList:true,subtree:true});
     const detach=()=>cleanup.disconnect();img.addEventListener('load',detach,{once:true});img.addEventListener('error',detach,{once:true});
   });
  }
  return holder;
 }
 function pick(w,state,entity,shot,reference){
  const scope=dataScope(w),title=shot?entity.name+' · 只换这一镜':entity.name+' · '+label(entity.role);
  const d=dialog(w,title,{id:'visual-prep-picker',wide:true});
  d.body.append(el('p',shot?'只影响镜头 '+shot.number+'，其他镜头仍用原参考。':'在这份作品中，引用同一人物或地点的镜头默认用这张图。已保存的拍摄清单不变。',{class:'production-help'}));
  const gallery=el('div',null,{class:'visual-prep-gallery'});d.body.append(gallery);
  let pending=false,selected=null,commandId=null,epoch=0;d.beforeClose(()=>!pending);
  const status=el('p',null,{role:'status',class:'visual-prep-feedback'}),file=el('input',null,{type:'file',accept:'image/png,image/jpeg,image/webp','aria-label':'选择本机图片'});
  const input=el('label','从本机选一张图',{class:'visual-prep-upload'});input.append(file);
  const preview=el('div',null,{class:'visual-prep-upload-preview'});d.body.append(input,preview,status);
  const submit=btn(shot?'只在这一镜使用':'设为'+label(entity.role),save,true);submit.disabled=true;
  d.foot.append(btn('取消',()=>{if(!pending)void d.close();}),submit);
  function select(value){selected=value;commandId=crypto.randomUUID();submit.disabled=pending;}
  function decorate(chosen){for(const b of gallery.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b===chosen));}
  for(const photo of entity.images){
   const used=reference?.image?.id===photo.id||!shot&&entity.mainImage?.id===photo.id;
   const tile=btn(photo.filename,()=>{if(pending)return;select({imageId:photo.id});decorate(tile);preview.replaceChildren();file.value='';status.textContent='';});
   tile.className='visual-prep-photo-option';tile.prepend(thumb(w,photo,entity.name+' · '+photo.filename));if(used)tile.append(el('small','正在用'));tile.setAttribute('aria-pressed','false');gallery.append(tile);
  }
  if(shot&&reference?.source==='shot'){
   const inherit=btn('恢复沿用筹备图',()=>{if(pending)return;select({imageId:null});decorate(inherit);file.value='';preview.replaceChildren();status.textContent='';});
   inherit.setAttribute('aria-pressed','false');gallery.append(inherit);
  }
  file.onchange=async()=>{
   const ticket=++epoch;submit.disabled=true;selected=null;decorate(null);preview.replaceChildren();const picked=file.files[0];if(!picked)return;
   status.textContent='正在读取这张图…';
   try{const value=await png(picked);if(ticket!==epoch||!file.isConnected)return;
    const url=URL.createObjectURL(picked),img=el('img',null,{alt:'待使用的图片'});img.onload=img.onerror=()=>URL.revokeObjectURL(url);img.src=url;
    preview.append(img,el('span',picked.name));select({upload:{filename:value.filename,base64:value.base64}});status.textContent='';
   }catch(e){if(ticket===epoch)status.textContent=err(e);}
  };
  async function save(){
   if(pending||!selected)return;pending=true;file.disabled=true;submit.disabled=true;status.textContent='正在保存…';
   try{
    const target={...scope,commandId,entityId:entity.entityId,...(shot?{shotId:shot.shotId}:{})};
    if(selected.upload)await invoke('saveVisualPrepImage',{...target,...selected.upload});
    else await invoke('chooseVisualPrepImage',{...target,imageId:selected.imageId});
    pending=false;await d.close();
    if(active(w)){notify(shot?'只换了这一镜的参考图。':label(entity.role)+'已保存，镜头会沿用。');refresh(w);}
   }catch(e){if(status.isConnected)status.textContent=err(e);}
   finally{pending=false;file.disabled=false;submit.disabled=false;}
  }
 }
 function labels(reference){
  return reference.source==='shot'?'这一镜单独选用':reference.source==='prep'?'沿用筹备图':'还没定图';
 }
 function entityCard(w,entity,target){
  const region=el('div',null,{class:'visual-prep-entity'});target.append(region);
  if(!entity.reference?.objectId){region.append(el('p','保存后可为'+entity.name+'选'+label(entity.kind==='Character'?'character':'location')+'。',{class:'production-help'}));return;}
  withState(w,region,state=>{
   const e=state.entities.find(x=>x.entityId===entity.reference.objectId);if(!e)return;
   region.append(thumb(w,e.mainImage,e.name+' · '+label(e.role),true));
   const caption=el('div',null,{class:'visual-prep-entity-caption'});caption.append(el('strong',label(e.role)),el('small',e.mainImage?.filename??'引用这个'+(e.role==='character'?'人物':'地点')+'的镜头会自动沿用'));
   if(editable(w,state))caption.append(btn(e.mainImage?'换一张':'选一张图',()=>pick(w,state,e),!e.mainImage));
   region.append(caption);
  });
 }
 function renderReference(w,ref,{state,shot,scope}={}){
  const box=el('div',null,{class:'visual-prep-ref','data-prep-source':ref.source});box.append(thumb(w,ref.image,ref.name+' · '+label(ref.role),false,scope));
  const text=el('div',null,{class:'visual-prep-ref-label'});text.append(el('strong',ref.name),el('small',labels(ref)),...(ref.image?[el('small',ref.image.filename)]:[]));
  if(state&&editable(w,state)){
   const entity=state.entities.find(e=>e.entityId===ref.entityId);
   if(entity)text.append(btn(ref.image?'只换这一镜':'为这一镜选图',()=>pick(w,state,entity,shot,ref)));
  }
  box.append(text);return box;
 }
 function shotPanel(w,shot,target,onPrep){
  const sec=el('section',null,{class:'visual-prep-shot'}),row=el('div',null,{class:'production-section-toolbar'});
  row.append(el('h3','这镜用哪些参考图'),btn('去定妆定景',onPrep));sec.append(row);
  const region=el('div',null,{class:'visual-prep-refs'});sec.append(region);target.append(sec);
  withState(w,region,state=>{
   const s=state.shots.find(x=>x.shotKey===shot.key);
   if(!s?.references.length){region.append(el('p','先在上面勾选出场人物或地点，再保存分镜。',{class:'production-help'}));return;}
   for(const ref of s.references)region.append(renderReference(w,ref,{state,shot:s}));
  });
 }
 async function openSheet(w,keys=[]){
  if(!mountable(w)){notify('请先保存分镜，再核对拍摄清单。',true);return;}
  const scope=dataScope(w);let state;try{state=await load(w);}catch(e){notify(err(e),true);return;}
  if(!active(w)||JSON.stringify(scope)!==JSON.stringify(dataScope(w)))return;
  const selected=new Set(keys),visible=w.buffer.value.draft.shots.filter(s=>s.sourceKey===w.sourceKey).map(s=>s.key);
  const shots=state.shots.filter(s=>(selected.size?selected:new Set(visible)).has(s.shotKey));
  let pending=false,requestId=crypto.randomUUID();
  const d=dialog(w,'拍摄清单',{id:'visual-prep-sheet',wide:true}),status=el('p',null,{role:'status',class:'visual-prep-feedback'});
  d.beforeClose(()=>!pending);
  const toggle=el('select',null,{'aria-label':'查看哪次拍摄清单'});toggle.append(el('option','当前参考图',{value:''}));
  for(const [i,sheet] of state.sheets.entries()) toggle.append(el('option','已存清单 '+(state.sheets.length-i)+' · 分镜第 '+sheet.version+' 版 · '+sheet.shots.length+' 镜',{value:sheet.id}));
  const current=el('div',null,{class:'visual-prep-sheet-list'});d.body.append(el('p','在这里核对照片和镜头说明。保存清单不会发送图片。回到镜头，点「做这一镜」就能带图生成或指定首尾帧。',{class:'production-help'}),toggle,current,status);
  const save=btn('保存这份清单',async()=>{
   if(pending||!shots.length||toggle.value)return;pending=true;save.disabled=true;toggle.disabled=true;status.textContent='正在保存…';
   try{
    const sheet=await invoke('saveVisualPrepSheet',{...scope,commandId:requestId,expectedHash:state.previewHash,shotIds:shots.map(s=>s.shotId)});
    if(!status.isConnected)return;
    state.sheets.unshift(sheet);const option=el('option','刚保存 · '+sheet.shots.length+' 镜',{value:sheet.id});toggle.append(option);toggle.value=sheet.id;requestId=crypto.randomUUID();status.textContent='这份清单已保存。之后换图不影响它。';draw();
   }catch(e){if(status.isConnected)status.textContent=err(e);}
   finally{pending=false;toggle.disabled=false;save.disabled=!!toggle.value||!state.latest||!shots.length;}
  },true);
  function draw(){
   const saved=state.sheets.find(x=>x.id===toggle.value),rows=saved?.shots??shots;save.hidden=!!saved||!editable(w,state);
   current.replaceChildren();if(!rows.length)current.append(el('p','这个范围还没有镜头。'));
   for(const shot of rows){
    const section=el('section',null,{class:'visual-prep-sheet-shot'});
    section.append(el('h3','镜头 '+shot.number+(shot.scene?' · '+shot.scene:'')),el('p',shot.description,{class:'visual-prep-shot-description'}));
    const refs=el('div',null,{class:'visual-prep-refs'});for(const r of shot.references)refs.append(renderReference(w,r,{scope}));if(!shot.references.length)refs.append(el('p','这镜未指定人物或地点。',{class:'production-help'}));
    const prompts=el('div',null,{class:'visual-prep-prompts'});prompts.append(el('strong','视频提示词'));
    if(shot.prompts.length)for(const text of shot.prompts)prompts.append(el('p',text));else prompts.append(el('p','还没填写视频提示词。可在这镜的「图片、视频与声音素材」里补。',{class:'production-help'}));
    section.append(refs,prompts);current.append(section);
   }
  }
  toggle.onchange=()=>{status.textContent='';draw();};d.foot.append(btn('关闭',()=>{if(!pending)void d.close();}),save);draw();
 }
 return {entityCard,shotPanel,openSheet};
}
