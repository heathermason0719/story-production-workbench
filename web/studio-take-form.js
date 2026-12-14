import {png} from './studio-visual-prep.js';

export const node=(tag,cls='',text)=>{
  const n=document.createElement(tag);n.className=cls;if(text!=null)n.textContent=text;return n;
};
export const control=(label,click,cls='take-link')=>{
  const b=node('button',cls,label);b.type='button';b.onclick=click;return b;
};
const label=(title,input)=>{
  const l=node('label','take-field');l.append(node('span','',title),input);return l;
};
const group=(title,values,current,change)=>{
  const list=node('div','take-tabs');list.setAttribute('role','group');list.setAttribute('aria-label',title);
  for(const [id,text] of values){
    const b=control(text,()=>change(id),'take-tab');
    b.setAttribute('aria-pressed',String(id===current));list.append(b);
  }
  return list;
};
const select=(name,options,value,change)=>{
  const el=node('select');el.setAttribute('aria-label',name);
  for(const [id,text]of options)el.append(new Option(text,id));
  el.value=value;el.onchange=()=>change(el.value);return label(name,el);
};
const names={image:'图片',video:'视频',audio:'配音'};
function portrait({name,role,image},selected){
  return {label:name+' · '+(role==='character'?'定妆':'场景'),selected,
    ref:{imageId:image.id,contentHash:image.contentHash,subject:{name,kind:role}}};
}
export function takeLocations(cut){
  const perSource=new Map(),plans=new Map(cut.plans.map(p=>[p.sourceKey,p]));
  return cut.shots.map((s,i)=>{
    const index=perSource.get(s.sourceKey)??0,plan=plans.get(s.sourceKey);
    perSource.set(s.sourceKey,index+1);
    return {s,plan,shot:plan?.proposal?.shots[index],label:'第 '+(i+1)+' 镜'};
  });
}
export function newTakeForm(cut,keys,prep,config){
  const shots=[];
  for(const {s,plan,shot,label}of takeLocations(cut)){
    if(!keys.includes(s.key))continue;
    const av=plan?.proposal;
    if(!shot||shot.description!==s.description)throw Error('分镜有了变化，请重新打开这一镜。');
    const photo=prep.shots.find(x=>x.shotId===shot.shotId);
    const pictures=(photo?.references??[]).filter(x=>x.image).map(x=>portrait(x,true));
    const sound=av.cues.filter(c=>c.shotIds[0]===shot.shotId);
    shots.push({planId:plan.objectId,planRevisionId:plan.revisionId,shotId:shot.shotId,
      imageId:av.requirements.find(r=>r.targetId===shot.shotId&&r.medium==='image')?.requirementId,
      videoId:av.requirements.find(r=>r.targetId===shot.shotId&&r.medium==='video')?.requirementId,
      label,description:s.description,scene:photo?.scene??'',pictures,direction:'',
      speech:sound.filter(c=>['dialogue','narration'].includes(c.kind)),other:sound.filter(c=>!['dialogue','narration'].includes(c.kind)),
      first:null,last:null});
  }
  if(!shots.length||shots.length!==new Set(keys).size)throw Error('请先打开要制作的镜头。');
  const choices={};
  for(const medium of Object.keys(names)){
    const def=config.defaults?.[medium],p=config.profiles?.find(p=>p.available&&p.id===def?.profileId)??
      config.profiles?.find(p=>p.available&&p.medium===medium);
    if(p)choices[medium]={profileId:p.id,options:{...p.defaults,...(def?.profileId===p.id?def.options:{})}};
  }
  const canDraw=shots.every(s=>s.imageId);
  const library=(prep.entities??[]).flatMap(({name,role,images})=>images.map(image=>({name,role,image})));
  return {shots,index:0,choices,config,library,count:1,goal:canDraw?'images':'video',mode:canDraw?'generate':'text',
    speech:true,pick:'automatic',chosePick:false,optionsOpen:false};
}

const selectedService=(form,medium)=>form.config.profiles?.find(p=>p.id===form.choices[medium]?.profileId);
const videoProfile=form=>selectedService(form,'video')?.video;
function pictureLimit(form,mode){
  return mode==='reference'?selectedService(form,'video')?.maxReferences:
    selectedService(form,'image')?.referenceLimits?.[form.choices.image?.options.model];
}
function modelLabel(profile,id){
  if(profile.medium==='audio')return profile.voice?.label??'配音';
  if(profile.medium==='video'&&id==='wan3.0-video')return '万相 3.0';
  const label=profile.options?.model?.find(o=>o.value===id)?.label??id;
  return label?.replace(/^qwen-image-/,'千问图像 ').replace(/^wan2.7-image/,'万相 2.7')
    .replace(/-pro$/,' Pro').replace(/-turbo$/,' 快速版');
}
const optionText={low:'标准',medium:'精细',high:'高精细',auto:'自动',opaque:'不透明',transparent:'透明'};
function camera(form,mode){
  return {resolution:'480P',duration:5,ratio:mode==='text'?'1:1':'adaptive',...form.choices.video?.options};
}
export function takeInput(form){
  const {goal,shots}=form,mode=goal==='images'?'generate':form.mode;
  const count=mode==='generate'?form.count:0;
  const services=structuredClone(form.choices),speech=goal==='preview'&&form.speech&&shots.some(s=>s.speech.length);
  if(!count)delete services.image;
  if(!speech)delete services.audio;
  if(goal==='images')delete services.video;
  else if(videoProfile(form))services.video.options=camera(form,mode);
  return {goal,mode,count,pick:form.pick,speech,
    shots:shots.map(s=>({planId:s.planId,planRevisionId:s.planRevisionId,shotId:s.shotId,direction:s.direction,
      references:['generate','reference'].includes(mode)?s.pictures.filter(x=>x.selected).map(x=>x.ref):[],
      firstFrame:mode==='frames'?s.first?.ref??null:null,
      lastFrame:goal!=='images'&&['frames','generate'].includes(mode)?s.last?.ref??null:null})),
    services,externalMaterialsAllowed:true};
}

// Reuse the materials the director actually used, even if a character's
// current portrait has since changed. Starting again still requires a click.
export function repeatTake(form,request,projectId){
  form.mode=request.mode;form.goal=request.goal;form.count=request.count||1;
  form.pick=request.pick;form.chosePick=request.mode==='generate'&&request.goal!=='images';
  if(request.goal==='preview')form.speech=request.speech;
  for(const [medium,{configuration}]of Object.entries(request.services)){
    if(form.config.profiles?.some(p=>p.id===configuration.profileId&&p.available))
      form.choices[medium]=structuredClone(configuration);
  }
  for(const s of form.shots){
    const prev=request.shots.find(x=>x.shotId===s.shotId);
    if(!prev)continue;
    s.direction=prev.direction;
    const available=s.pictures;
    s.pictures=[];
    function add(ref,label){
      if(!ref)return null;
      const match=x=>x.ref.contentHash===ref.contentHash&&x.ref.imageId===ref.imageId&&x.ref.revisionId===ref.revisionId;
      const found=s.pictures.find(match);if(found)return found;
      const scope={projectId,planId:s.planId,planRevisionId:s.planRevisionId,requirementId:s.imageId};
      const existing=available.find(match);
      const pic=existing??{label:ref.subject?.name??label,ref,scope,selected:false};
      pic.ref=ref;
      s.pictures.push(pic);return pic;
    }
    prev.references.forEach((ref,i)=>{add(ref,'上次参考 '+(i+1)).selected=true;});
    s.first=add(prev.firstFrame,'上次首帧');s.last=add(prev.lastFrame,'上次尾帧');
    for(const pic of available)if(!s.pictures.includes(pic)){pic.selected=false;s.pictures.push(pic);}
  }
  return form;
}

function requirements(form){
  const {shots}=form,input=takeInput(form),amounts={image:input.count*shots.length,video:input.goal==='images'?0:shots.length,
    audio:input.speech?shots.reduce((n,s)=>n+s.speech.length,0):0};
  const total=Object.values(amounts).reduce((a,b)=>a+b,0),needed=Object.keys(amounts).filter(m=>amounts[m]>0);
  const first=shots.find(s=>input.mode==='frames'&&!s.first||
    input.mode==='reference'&&!s.pictures.some(x=>x.selected));
  const limit=shots.find(s=>input.count&&!s.imageId||amounts.video&&!s.videoId);
  const missing=needed.filter(m=>!form.choices[m]);
  let problem=missing.length?'还没连接'+missing.map(m=>names[m]).join('、')+'服务。':'';
  const max=pictureLimit(form,input.mode),overflow=input.shots.findIndex(s=>s.references.length>max);
  if(overflow>=0)problem=shots[overflow].label+'参考图太多。这个模型每镜最多用 '+max+' 张，请取消几张或换模型。';
  if(first)problem=first.label+'还没选'+(input.mode==='frames'?'首帧。':'参考图。');
  if(limit)problem=limit.label+'还没有相应的图片或视频需求。请在分镜里补上。';
  if(input.mode==='generate'&&(!Number.isSafeInteger(input.count)||input.count<1))problem='请填写每镜要出的张数。';
  const limits=videoProfile(form),duration=input.services.video?.options.duration;
  if(limits&&amounts.video&&(!Number.isSafeInteger(duration)||duration<limits.minDuration||duration>limits.maxDuration))
    problem='每镜时长可以选 '+limits.minDuration+' 到 '+limits.maxDuration+' 秒，请填整数。';
  if(shots.length>100)problem='一次最多做 100 镜。请先在分镜里选出一组。';
  if(total>1000)problem='这一批超过 1000 次调用，请减少镜头或张数。';
  return {input,needed,amounts,total,problem,missing};
}
function settings(form,needed,render,openSettings){
  const box=node('details','take-options');box.open=form.optionsOpen;
  box.ontoggle=()=>{if(box.isConnected)form.optionsOpen=box.open;};
  const summary=node('summary','',needed.map(m=>{
    const choice=form.choices[m],profile=form.config.profiles?.find(p=>p.id===choice?.profileId);
    if(!profile)return '连接'+names[m]+'服务';
    const title=modelLabel(profile,choice.options.model??profile.model);
    const service=profile.serviceId?profile.label.replace(/ · (图片|视频|人声)$/,''):names[m];
    return title?service+' · '+title:profile.label;
  }).join('　')||'选择服务');
  box.append(summary);
  for(const m of needed){
    const choices=form.config.profiles?.filter(p=>p.medium===m&&p.available)??[],c=form.choices[m];
    if(!c)continue;
    const profile=choices.find(p=>p.id===c.profileId);
    if(!profile)continue;
    const row=node('div','take-prefs');
    row.append(select(names[m]+'服务',choices.map(p=>[p.id,p.label]),c.profileId,id=>{
      const p=choices.find(p=>p.id===id);form.choices[m]={profileId:id,options:{...p.defaults}};render();
    }));
    for(const [key,title]of Object.entries({model:'模型',size:'画幅',quality:'精细度',background:'背景'})){
      const opts=key==='size'&&profile.modelSizes?profile.modelSizes[c.options.model]:profile.options?.[key];
      if(!opts?.length)continue;
      row.append(select(title,opts.map(o=>[o.value,key==='model'?modelLabel(profile,o.value):optionText[o.value]??o.label]),c.options[key],value=>{
        c.options[key]=value;
        if(key==='model'){
          const sizes=profile.modelSizes?.[value];
          if(sizes?.length&&!sizes.some(o=>o.value===c.options.size))c.options.size=sizes[0].value;
          if(value.startsWith('wan'))c.options.promptExtend=false;
        }
        render();
      }));
    }
    if(profile.voice)row.append(node('span','take-hint',profile.voice.label));
    box.append(row);
  }
  box.append(control('管理服务',openSettings));return box;
}

export function renderTakeForm(form,tools){
  const {body,foot,render,start,run,openSettings,projectId,invoke,asset,changed}=tools;
  const {shots,index,goal}=form,shot=shots[index],{input,needed}=requirements(form);
  const section=node('div','take-setup'),left=node('section','take-art'),right=node('section','take-direct');
  const switchTo=i=>{form.index=i;form.picking=null;render();};
  if(shots.length>1){
    const strip=node('nav','take-strip');strip.setAttribute('aria-label','这一组镜头');
    for(const [i,s]of shots.entries()){
      const b=control(s.label,()=>switchTo(i),'take-pill');b.title=s.description;b.setAttribute('aria-pressed',String(index===i));
      strip.append(b);
      if(index===i)queueMicrotask(()=>{strip.scrollLeft=Math.max(0,b.offsetLeft-strip.clientWidth/2);});
    }
    body.append(strip);
  }
  left.append(node('p','take-kicker',shot.label+(shot.scene?'　'+shot.scene:'')),node('h3','take-shot',shot.description));
  const note=node('textarea','take-note');note.rows=2;note.value=shot.direction;note.maxLength=2000;
  note.placeholder='比如，人物靠左，门外的月光落在信封上…';note.setAttribute('aria-label','补充镜头要求');note.oninput=()=>shot.direction=note.value;
  left.append(note);
  const scope={projectId,planId:shot.planId,planRevisionId:shot.planRevisionId,requirementId:shot.imageId};
  const references=['generate','reference'].includes(input.mode);
  const frames=goal!=='images'&&['frames','generate'].includes(input.mode);
  const grid=node('div','take-photos'),picking=form.picking;
  function addPicture(x,target=grid){
    const b=control('',()=>{
      if(target!==grid)shot.pictures.push(x);
      if(picking){shot[picking]=x;form.picking=null;}
      else if(references)x.selected=!x.selected;
      else if(frames){shot.first=x;}
      render();
    },'take-photo');
    b.setAttribute('aria-pressed',String(!picking&&(references?x.selected:x===shot.first)));
    b.setAttribute('aria-label',x.label);b.title=x.label;
    b.append(asset(x),node('span','',x.label));target.append(b);
  }
  if(references||frames){
    const heading=node('div','take-between');
    heading.append(node('h4','',picking?'选择'+(picking==='first'?'首帧':'尾帧'):references?'参考图':'可用图片'));
    if(picking)heading.append(control('取消选图',()=>{form.picking=null;render();}));
    else if(references){
      const max=pictureLimit(form,input.mode);
      heading.append(node('small','take-hint',max?'已选 '+input.shots[index].references.length+' / '+max+' 张':'只发送勾选的图片'));
    }
    left.append(heading,grid);
    for(const x of shot.pictures)addPicture(x);
    const onSet=new Set(shot.pictures.map(x=>x.ref.imageId));
    const otherPhotos=form.library.filter(x=>!onSet.has(x.image.id));
    if(otherPhotos.length){
      const library=node('details','take-options take-library'),tiles=node('div','take-photos');
      library.append(node('summary','','从定妆照和场景图里选'),node('p','take-hint','只用在这次拍摄，其他镜头的照片不变。'),tiles);
      let next=0;
      const more=control('再看一些',loadMore);
      function loadMore(){
        for(const entry of otherPhotos.slice(next,next+9)){
          const photo=portrait(entry,false);
          photo.label+=' · '+entry.image.filename;
          addPicture(photo,tiles);next++;
        }
        if(next<otherPhotos.length)library.append(more);else more.remove();
      }
      library.ontoggle=()=>{if(library.open&&!next)loadMore();};
      left.append(library);
    }
    const file=node('input');file.type='file';file.accept='image/png,image/jpeg,image/webp';file.hidden=true;file.setAttribute('aria-label','导入本机图片');
    file.multiple=references&&!picking;
    async function addFile(chosen){
      const {base64,filename}=await png(chosen),params={...scope,medium:'image',base64};
      const {previewHash,contentHash}=await invoke('previewMediaFile',params);
      const received=await invoke('importMediaFile',{...params,previewHash,commandId:crypto.randomUUID(),
        source:{description:filename,creator:null,origin:'本机导入',permission:'仅存入作品作参考，发送给服务按本次制作决定'}});
      const x={ref:{objectId:received.objectId,revisionId:received.revisionId,contentHash},scope,label:filename,selected:!picking&&references};
      shot.pictures.push(x);changed();
      if(picking)shot[picking]=x;else if(!references)shot.first=x;
    }
    file.onchange=()=>run(async()=>{
      const files=Array.from(file.files??[]);
      if(!files.length)return;
      try{
        for(const item of files)await addFile(item);
      }finally{form.picking=null;render();}
    });
    if(shot.imageId){
      grid.append(file,control('＋ 导入图片',()=>file.click(),'take-upload'));
      const more=control('从这一镜的素材中选',()=>run(async()=>{
        const data=await invoke('readMediaMaterials',scope);
        const pics=data.candidates.filter(c=>c.readable&&c.exactPlan!==false&&c.review!=='rejected');
        for(const [i,c]of pics.entries())if(!shot.pictures.some(x=>x.ref.revisionId===c.revisionId)){
          shot.pictures.push({scope,label:'画面 '+(i+1),ref:{objectId:c.objectId,revisionId:c.revisionId,contentHash:c.manifest.contentHash},selected:false});
        }
        shot.loaded=pics.length;render();
      }));
      if(shot.loaded==null)left.append(more);
      else if(shot.loaded===0)left.append(node('span','take-hint','这一镜还没有其他图片。'));
    }
  }
  if(frames){
    const row=node('div','take-frames');
    for(const [key,title]of [['first','首帧'],['last','尾帧']]){
      const auto=key==='first'&&input.mode==='generate';
      const part=node('div','take-frame');
      const action=control('',()=>{form.picking=key;render();},'take-frame-pick');
      if(!auto&&shot[key])action.append(asset(shot[key]));
      const caption=auto?'用新构图':shot[key]?'换一张':key==='last'?'可选':'点这里选图';
      action.append(node('span','',title+' · '+caption));action.disabled=auto;action.setAttribute('aria-pressed',String(key===picking));part.append(action);
      if(!auto&&shot[key])part.append(control('移除'+title,()=>{shot[key]=null;render();}));
      row.append(part);
    }
    left.append(row);
  }
  const updateChoice=(k,v)=>{
    form[k]=v;form.picking=null;
    if(k==='pick')form.chosePick=true;
    if(k==='count'&&!form.chosePick)form.pick=v>1?'manual':'automatic';
    render();
  };
  right.append(node('h4','','想做到哪一步？'),group('要做的内容',[['images','只出图'],['video','做视频'],['preview','做到试映']],goal,v=>updateChoice('goal',v)));
  if(goal!=='images'){
    right.append(select('怎么拍',[['generate','先出构图，再让画面动起来'],['frames','指定首帧或首尾帧'],['reference','直接用参考图拍'],['text','只用文字拍']],form.mode,v=>updateChoice('mode',v)));
    const profile=videoProfile(form);
    if(profile){
      const box=node('details','take-camera');box.open=!!form.cameraOpen;
      box.ontoggle=()=>{if(box.isConnected)form.cameraOpen=box.open;};
      const value=input.services.video.options,options=form.choices.video.options;
      const ratioLabel=r=>r==='adaptive'?'自动画幅':r;
      const caption=node('summary');
      const describe=()=>{const v=camera(form,input.mode);caption.textContent='每镜 '+(Number.isInteger(v.duration)?v.duration:'…')+' 秒 · '+v.resolution+' · '+ratioLabel(v.ratio);};
      const edit=node('div','take-camera-settings'),duration=node('input');duration.type='number';duration.value=value.duration;
      duration.min=profile.minDuration;duration.max=profile.maxDuration;duration.setAttribute('aria-label','每镜时长（秒）');
      duration.oninput=()=>{options.duration=duration.valueAsNumber;describe();updateFooter();};
      const change=key=>v=>{options[key]=v;describe();updateFooter();};
      edit.append(label('每镜秒数',duration),select('清晰度',profile.resolutions.map(r=>[r,r]),value.resolution,change('resolution')),
        select('画幅',profile.ratios.map(r=>[r,ratioLabel(r)]),value.ratio,change('ratio')));
      describe();box.append(caption,edit,node('small','take-hint','视频不带原声。时长和清晰度会影响费用。'));right.append(box);
    }else if(form.choices.video)right.append(node('small','take-hint','视频不带原声'));
  }
  if(input.mode==='generate'){
    const options=node('div','take-count'),count=node('input');count.type='number';count.min=1;count.max=1000;count.placeholder='自定';count.value=[1,2,4,8].includes(form.count)?'':String(form.count);
    count.setAttribute('aria-label','每镜张数');
    options.append(node('span','','每镜出图'));
    for(const n of [1,2,4,8]){
      const b=control(n+' 张',()=>updateChoice('count',n),'take-pill');b.setAttribute('aria-pressed',String(n===form.count));options.append(b);
    }
    count.oninput=()=>{
      form.count=count.valueAsNumber;
      if(!form.chosePick){
        form.pick=form.count>1?'manual':'automatic';
        const picks=right.querySelector('[aria-label="谁挑首帧"]')?.querySelectorAll('button');
        picks?.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===(form.pick==='manual'?0:1))));
      }
      updateFooter();
      for(const b of options.querySelectorAll('button'))b.setAttribute('aria-pressed',String(parseInt(b.textContent)===form.count));
    };
    options.append(count);right.append(options);
    if(goal!=='images')right.append(group('谁挑首帧',[['manual','我来挑首帧'],['automatic','自动选第一张']],form.pick,v=>updateChoice('pick',v)));
  }
  if(goal==='preview'){
    const voice=shots.reduce((n,s)=>n+s.speech.length,0),other=shots.reduce((n,s)=>n+s.other.length,0);
    if(voice){
      const toggle=node('input');toggle.type='checkbox';toggle.checked=form.speech;toggle.onchange=()=>updateChoice('speech',toggle.checked);
      const l=node('label','take-voice');l.append(toggle,node('span','','给 '+voice+' 句对白和旁白配音'));right.append(l);
    }
    right.append(node('small','take-hint','按分镜顺序剪在一起。'+(other?'未配的音乐和音效留白。':'')+(input.speech?'会发送对应台词。':'')));
  }
  right.append(settings(form,needed,render,openSettings));
  section.append(left,right);body.append(section);
  function updateFooter(){
    const {problem,missing,amounts,total,input}=requirements(form);
    const explain=node('div','take-budget');
    const countText=[amounts.image&&amounts.image+' 张图',amounts.video&&amounts.video+' 段视频',amounts.audio&&amounts.audio+' 句配音'].filter(Boolean).join('、');
    const external=input.shots.some(s=>s.references.length||s.firstFrame||s.lastFrame)||input.count&&amounts.video;
    const refs=input.shots.reduce((n,s)=>n+s.references.length+Number(!!s.firstFrame)+Number(!!s.lastFrame),0);
    const hint=refs?'共带入 '+refs+' 张图片。':'';
    const cameraSetting=input.services.video?.options;
    const footage=cameraSetting?.duration?('视频共 '+cameraSetting.duration*amounts.video+' 秒。'):'';
    explain.append(node('strong','',problem||countText+' · 最多调用 '+total+' 次'),
      node('small','take-hint',hint+footage+(external?'开始后会发送所选文字和图片，按服务实际用量计费。':'开始后会发送所选文字，按服务实际用量计费。')));
    const action=control(missing.length?'连接服务':input.goal==='images'?'生成 '+amounts.image+' 张图':input.goal==='video'?'开始拍摄':'开始制作',
      ()=>missing.length?openSettings():run(()=>start(takeInput(form))),'btn btn-primary take-start');
    action.disabled=!!problem&&!missing.length;
    foot.replaceChildren(explain,action);
  }
  updateFooter();
}
