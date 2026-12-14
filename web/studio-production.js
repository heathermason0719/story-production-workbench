const {createVisualPrep}=await import('./studio-visual-prep.js').catch(()=>({createVisualPrep:()=>null}));
import {createStudioProductionGeneration,generationCanInstall} from './studio-production-generation.js';
// P3c uses the existing workspace and immutable production records. The layout
// follows the reference workbench's episode -> scene -> expandable shot flow;
// neither its mutable backend nor its whole-page replacement controller is used.
const copy=value=>structuredClone(value);
const codepoints=text=>Array.from(text??'');
const excerpt=(source,start,end)=>codepoints(source?.text).slice(start,end).join('');
export function addProductionVideoRequirements(draft,keys,keyFactory=()=>crypto.randomUUID()){if(!keys.length)throw Error('请先选择需要视频的镜头。');const selected=new Set(keys),next=copy(draft);for(const shot of next.shots)if(selected.has(shot.key)&&!shot.requirements.some(r=>r.medium==='video'))shot.requirements.push({key:keyFactory(),medium:'video',description:shot.description||'按本镜头的画面与动作制作视频',cueKey:null});return next;}
export function productionLines(text){let offset=0;return (text.match(/[^\n]*\n|[^\n]+$/g)??[]).map((raw,index)=>{const start=offset;offset+=codepoints(raw).length;return {index,start,end:offset,text:raw.replace(/\r?\n$/,''),raw};});}
export function productionCheckMessage(issue,source,episodes=[],issues=[]){
 if(issue.code!=='EPISODE_BOUNDARY_MISMATCH'||!source)return {title:issue.message,explanation:''};
 const marker=entry=>excerpt(source,entry.start,entry.end).trim().replace(/^#{1,6}\s*/,'').replace(/^\*\*(.*?)\*\*$/,'$1').replace(/^【(.*)】$/,'$1'),label=marker(issue)||'另一集',several=new Set(issues.filter(i=>i.code===issue.code&&i.sourceKey===source.key).map(marker)).size>1;
 const episode=episodes.find(e=>e.objectId===source.episodeId)?.name??source.episodeName??'原先的分集';
 const title=source.episodeId?(several?'同一份剧本写了多集，不能都放在「'+episode+'」':'这份剧本放在「'+episode+'」，这里写的是「'+label+'」'):episodes.length?'这份剧本放在「不分集」，原文却写了「'+label+'」':'作品还没有分集，但这份剧本写了「'+label+'」';
 const explanation='如果准备做分集故事，先建立需要的分集，再把各集剧本分别保存到对应分集；原稿会保留。若标题写错，打开原稿修改。'+(episodes.length?'如果这篇稿只写一集，也可用「更改所在分集」放到已有分集。':'');
 return {title,explanation};
}
export function productionSourceChoice(choices,source){return [...choices.filter(s=>s.objectId!==source.objectId),copy(source)];}
export function mapProductionIdentity(draft,key,reference){const next=copy(draft),entity=next.entities.find(e=>e.key===key);if(!entity)throw Error('这个身份已改变，请重新选择。');const changed=JSON.stringify(entity.reference)!==JSON.stringify(reference);entity.reference=copy(reference);if(changed&&entity.kind==='Character')for(const voice of next.entities.filter(e=>e.kind==='VoiceProfile'&&e.parentKey===key))voice.reference=null;return next;}
export function productionReferencePresentation(reference){
  const text=typeof reference?.text==='string'?reference.text:'';let content=null;try{content=JSON.parse(text);}catch{}
  const known=content&&typeof content==='object'&&!Array.isArray(content)&&typeof content.name==='string'&&(!('aliases' in content)||Array.isArray(content.aliases)&&content.aliases.every(s=>typeof s==='string'))&&Object.keys(content).every(k=>['name','aliases','description','notes'].includes(k))&&['description','notes'].every(k=>!(k in content)||typeof content[k]==='string');
  const kind={Character:'人物',Location:'地点',VoiceProfile:'声音身份'}[reference?.kind]??'身份';
  // Decode this project's saved identity structure for reading only. The exact
  // reference, its source bytes, and manually authored prose are left intact.
  const aliases=known?(content.aliases??[]):[],detail=known?[kind+'：'+content.name,'别名：'+(aliases.length?aliases.join('、'):'未登记'),...(content.description?['说明：'+content.description]:[]),...(content.notes?['备注：'+content.notes]:[])].join('\n'):text;
  const summary=known?(aliases.length?'别名：'+aliases.join('、'):content.name!==reference.name?content.name:'已保存'+kind+'资料'):text.replace(/\s+/g,' ').slice(0,34);
  return {label:[reference?.name??'未命名资料',reference?.versionName??summary].filter(Boolean).join(' · '),text:detail};
}
export function createProductionBuffer(){
  let value=null,dirty=false,ticket=0,serial=0,pending=null;
  return {get sourceSignature(){return value?.draft?.sources?JSON.stringify(value.draft.sources.map(s=>[s.documentId,s.documentVersion,s.revisionId,s.contentHash,s.episodeId,s.branchId,s.start,s.end])):null;},matchesSource({handoffId,version,sourceSignature}){return Boolean(value&&(handoffId?value.id===handoffId&&value.version===version:sourceSignature&&sourceSignature===this.sourceSignature));},get value(){return value;},get dirty(){return dirty;},get pending(){return pending;},get serial(){return serial;},
    beginLoad(){return ++ticket;},accept(id,next){if(id!==ticket||dirty||pending)return false;value=copy(next);serial++;return true;},
    replace(next,changed=false){ticket++;value=copy(next);dirty=changed;serial++;pending=null;},
    edit(change){if(!value?.draft)return;change(value.draft);dirty=true;serial++;value.inspection=null;},
    inspected(inspection,at){if(at!==serial)return false;value.inspection=copy(inspection);return true;},
    freeze(method,input){return pending??=(Object.freeze({method,input:copy(input),serial}));},
    clearPending(){pending=null;},
    acknowledge(next){const preserve=pending&&serial!==pending.serial,edited=preserve?copy(value.draft):null;value=copy(next);if(edited)value.draft=edited;dirty=Boolean(preserve);pending=null;serial++;ticket++;},
  };
}
const shotOf=(draft,key)=>{const shot=draft.shots.find(s=>s.key===key);if(!shot)throw Error('这个镜头已改变，请重新选择。');return shot;};
const uniqueKey=(draft,prefix)=>{const used=new Set(draft.shots.flatMap(s=>[s.key,...s.cues.map(c=>c.key),...s.requirements.map(r=>r.key)]));let n=1;while(used.has(prefix+n))n++;return prefix+n;};
// A quick sound note owns its own audio request. Respect an independently
// edited request rather than resetting it when the instruction changes.
export function addShotSound(draft,shot){
  const key=uniqueKey(draft,'sound-');
  shot.cues.push({key,kind:'effect',start:null,end:null,text:null,speakerKey:null,voiceKey:null,instruction:''});
  shot.requirements.push({key:uniqueKey(draft,'audio-'),medium:'audio',cueKey:key,description:''});
  return key;
}
export function changeSoundNote(shot,key,value){
  const cue=shot.cues.find(c=>c.key===key);
  for(const need of shot.requirements)if(need.medium==='audio'&&need.cueKey===key&&need.description===cue.instruction)need.description=value;
  cue.instruction=value;
}
export function shotRevisionTitle(seed,draft){
  if(!seed||!draft||seed.shots.length!==draft.shots.length)return null;
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),{shots:old,diagnostics:_,...prev}=seed,{shots,diagnostics:__,...next}=draft;
  if(!same(prev,next))return null;
  const changed=[];let picture=false,sound=false;
  for(const [i,s] of shots.entries()){
    const {description,cues,requirements,...identity}=s;
    const before=old[i],{description:original,cues:voices,requirements:needs,...who}=before;
    if(!same(identity,who)||!same(requirements.filter(n=>n.medium!=='audio'),needs.filter(n=>n.medium!=='audio')))return null;
    if(description!==original||!same(cues,voices)||!same(requirements,needs)){
      changed.push(i+1);picture||=description!==original;sound||=!same(cues,voices)||!same(requirements,needs);
    }
  }
  if(!changed.length)return null;
  const range=changed.length>5?changed.length+' 个镜头':'第 '+changed.join('、')+' 镜';
  return range+' · 调整'+[picture&&'画面',sound&&'声音'].filter(Boolean).join('和');
}
export function splitProductionShot(draft,key,at,sources){
  const next=copy(draft),shot=shotOf(next,key);if(!Number.isInteger(at)||at<=shot.start||at>=shot.end)throw Error('请选择镜头原文中间的一行。');
  if(shot.cues.some(c=>c.start!==null&&c.end!==null&&c.start<at&&c.end>at))throw Error('不能从一句台词或声音内容中间拆开，请选择完整句子的边界。');
  if(shot.requirements.some(r=>r.medium==='audio'&&!shot.cues.some(c=>c.key===r.cueKey)))throw Error('请先为声音素材选择对应的对白或声音，再拆分镜头。');
  const source=sources.find(s=>s.key===shot.sourceKey),edited=shot.description.trim()!==excerpt(source,shot.start,shot.end).trim(),other=copy(shot);other.key=uniqueKey(next,'shot-split-');other.start=at;other.description=excerpt(source,at,shot.end);other.cues=shot.cues.filter(c=>c.start!==null&&c.start>=at);
  const laterCues=new Set(other.cues.map(c=>c.key));other.requirements=shot.requirements.filter(r=>r.medium!=='audio'||laterCues.has(r.cueKey)).map((r,i)=>r.medium==='audio'?copy(r):{...r,key:other.key+'-need-'+i});
  shot.end=at;if(!edited)shot.description=excerpt(source,shot.start,at);shot.cues=shot.cues.filter(c=>c.start===null||c.start<at);const earlierCues=new Set(shot.cues.map(c=>c.key));shot.requirements=shot.requirements.filter(r=>r.medium!=='audio'||earlierCues.has(r.cueKey));next.shots.splice(next.shots.indexOf(shot)+1,0,other);return next;
}
export function mergeProductionShots(draft,keys,sources){
  const next=copy(draft),rows=next.shots.filter(s=>keys.includes(s.key));if(rows.length<2)throw Error('请至少选择两个相邻镜头。');
  const original=sources.find(s=>s.key===rows[0].sourceKey);
  if(rows.some((s,i)=>s.sourceKey!==rows[0].sourceKey||s.sceneKey!==rows[0].sceneKey||(i&&(rows[i-1].end>s.start||excerpt(original,rows[i-1].end,s.start).trim()))||i&&next.shots.indexOf(s)!==next.shots.indexOf(rows[i-1])+1))throw Error('只能合并同一场内、原文连续且相邻的镜头。');
  const first=rows[0],source=sources.find(s=>s.key===first.sourceKey),edited=rows.some(s=>s.description.trim()!==excerpt(source,s.start,s.end).trim()),description=rows.map(s=>s.description).join('\n');first.end=rows.at(-1).end;first.description=edited?description:excerpt(source,first.start,first.end);first.entityKeys=[...new Set(rows.flatMap(s=>s.entityKeys))];first.cues=rows.flatMap(s=>s.cues);first.requirements=rows.flatMap(s=>s.requirements);next.shots=next.shots.filter(s=>s===first||!keys.includes(s.key));return next;
}
export function moveProductionShot(draft,key,direction,reason){const next=copy(draft),shot=shotOf(next,key),index=next.shots.indexOf(shot),neighbor=next.shots[index+direction];if(!neighbor||neighbor.sceneKey!==shot.sceneKey||neighbor.sourceKey!==shot.sourceKey)throw Error('镜头只能在当前场次内调整顺序。');if(!reason?.trim())throw Error('请说明调整叙事顺序的原因。');next.shots[index]=neighbor;next.shots[index+direction]=shot;next.adaptations.push({sourceKey:shot.sourceKey,start:Math.min(shot.start,neighbor.start),end:Math.max(shot.end,neighbor.end),reason:reason.trim()});return next;}

const labels={Character:'人物',Location:'地点',VoiceProfile:'声音身份',dialogue:'对白',narration:'旁白',music:'音乐',effect:'音效',ambience:'环境声',image:'图片',video:'视频',audio:'声音'};
export function readProductionReview(view,expected){
  const invalid=()=>{throw Error('暂时打不开要审阅的那版分镜。请关掉窗口再试。');},target=view?.target;
  if(!target||target.objectId!==expected.objectId||target.revisionId!==expected.revisionId||view.projectId!==expected.projectId||target.content?.schema!=='text/v1'||typeof target.content.text!=='string')invalid();
  let proposal;try{proposal=JSON.parse(target.content.text);}catch{invalid();}
  if(!proposal||proposal.schema!=='av-plan/v1'||proposal.projectId!==expected.projectId||!Array.isArray(proposal.shots)||!proposal.shots.length||!Array.isArray(proposal.cues)||!Array.isArray(proposal.requirements)||proposal.shots.some(s=>!s||typeof s.description!=='string')||proposal.cues.some(c=>!c||!['dialogue','narration','music','effect','ambience'].includes(c.kind)||typeof c.instruction!=='string'||c.source!=null&&typeof c.source.text!=='string')||proposal.requirements.some(r=>!r||!['image','video','audio'].includes(r.medium)||typeof r.description!=='string'))invalid();return proposal;
}
export function productionPlanText(proposal){return [...proposal.shots.map((s,i)=>'镜头 '+(i+1)+'\n'+s.description),...proposal.cues.map((c,i)=>'声音 '+(i+1)+' · '+(labels[c.kind]??'声音')+'\n'+(c.source?.text??'')+'\n'+c.instruction),...proposal.requirements.map(r=>(labels[r.medium]??'素材')+'需求：'+r.description)].join('\n\n');}
const node=(tag,text,attrs={})=>{const n=document.createElement(tag);if(text!==null&&text!==undefined)n.textContent=text;for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);return n;};
const opt=(value,text)=>node('option',text,{value});
const failText=e=>({PRODUCTION_DRAFT_INVALID:'还有原文或声音问题需要处理，请在「检查」中定位修改。',PRODUCTION_VERSION_CONFLICT:'另一个页面已保存了新版本。本页修改已保留，请查看历史后再决定。',PRODUCTION_SOURCE_CHANGED:'选用的剧本范围发生变化，请重新核对来源版本。',PRODUCTION_PREVIEW_MISMATCH:'选稿预览已变化，请重新检查后保存。',ACTION_NOT_ALLOWED:'当前成员没有执行这项操作的权限。',FORBIDDEN:'当前成员不能执行这项操作，未保存修改已保留。',CONNECTION_UNCERTAIN:'还没确认是否保存成功。请点「核对上次保存」，避免重复保存。',REVIEW_ALREADY_APPLIED:'这次审阅已记录，请重新读取核对。',HEAD_CONFLICT:'当前版本已有后续修改，请查看历史后继续。',REVIEW_NOT_PENDING:'审阅窗口已失效，请重新打开要审阅的版本。'}[e.code]??(!e.code&&/^[\u3400-\u9fff]/.test(e.message)?e.message:'这次操作暂未完成，当前编辑已保留。请重试或查看工程日志。'));
const sourceIdentity=s=>(s.documentId??s.objectId)+'/'+s.revisionId;

export function productionRequestIdentity({pending,request,cancellation,operations=[]},cancellationFor=()=>null){
  const commandId=pending?.input.commandId??cancellation?.requestId??request?.commandId??operations[0]?.commandId;
  const scoped=commandId?cancellationFor(commandId):null;
  return {commandId,cancellation:scoped?.requestId===commandId?scoped:cancellation?.requestId===commandId?cancellation:null};
}
export function clearProductionRequest(client,projectId,commandId){
  for(const [key,field]of [['production-request/'+projectId,'commandId'],['production-cancel/'+projectId,'requestId'],['production-cancel/'+projectId+'/'+commandId,'requestId']]){const original=client.get(key);if(original?.[field]===commandId)client.removeIf(key,original);}
}

// Mount a read-only lens on the saved shot. None of these calls selects,
// adopts, imports, or dispatches media. The existing media panel handles writes.
const shotMediaName={image:'画面',video:'视频',audio:'声音'};
const shotMime={image:'image/png',video:'video/mp4',audio:'audio/wav'};
function shotCandidateLabel(c){
  if(c.review==='rejected')return '已拒用';
  if(c.adopted)return '已正式采用';
  if(c.taskSelection?.uses?.some(u=>u.current!==false))return '本次选用';
  return '有候选';
}
function shotMediaRank(c){const label=shotCandidateLabel(c);return label==='已正式采用'?2:label==='本次选用'?1:0;}
function shotCandidates(data){return data.candidates.filter(c=>c.readable&&c.exactPlan!==false&&c.review!=='rejected').sort((a,b)=>shotMediaRank(b)-shotMediaRank(a));}
function shotMediaRows(value,shot,projectId){
  const plan=value?.plans?.find(p=>p.sourceKey===shot.sourceKey),saved=value?.shots?.find(s=>s.key===shot.key&&s.sourceKey===shot.sourceKey);
  if(!value?.id||!plan||!saved)return [];
  const savedShots=value.shots.filter(s=>s.sourceKey===shot.sourceKey), avShot=plan.proposal.shots[savedShots.indexOf(saved)];
  if(savedShots.length!==plan.proposal.shots.length||avShot?.description!==saved.description)return [];
  const shotId=avShot.shotId,cues=new Set(plan.proposal.cues.filter(c=>c.shotIds.includes(shotId)).map(c=>c.cueId));
  const needs=plan.proposal.requirements.filter(r=>r.targetType==='shot'?r.targetId===shotId:cues.has(r.targetId));
  const originals=saved.requirements??[];
  // The public handoff retains the ordered shot needs, while the matching
  // immutable AV plan holds their IDs. Never fall back to another revision.
  if(needs.length!==originals.length||needs.some((r,i)=>r.medium!==originals[i].medium||r.description!==originals[i].description))return [];
  return needs.flatMap((r,i)=>shot.requirements.some(x=>x.key===originals[i].key&&x.medium===r.medium)?[{
    key:originals[i].key,kind:r.medium,title:r.description,scope:{projectId,planId:plan.objectId,planRevisionId:plan.revisionId,requirementId:r.requirementId},
  }]:[]);
}

function createShotDesk(invoke,root){
  let closed=false,running=0;const queue=[],requests=new Map(),assets=new Map(),urls=new Set();
  const pump=()=>{while(!closed&&running<4&&queue.length){const {task,resolve,reject}=queue.shift();running++;Promise.resolve().then(task).then(resolve,reject).finally(()=>{running--;pump();});}};
  const fetch=(method,input)=>new Promise((resolve,reject)=>{if(closed){reject(Error('Desk closed'));return;}queue.push({task:()=>invoke(method,input),resolve,reject});pump();});
  const load=({scope})=>{const k=scope.requirementId;if(!requests.has(k))requests.set(k,fetch('readMediaMaterials',scope).then(shotCandidates).catch(e=>{requests.delete(k);throw e;}));return requests.get(k);};
  const observed=new WeakMap();
  const observer=typeof IntersectionObserver==='undefined'?null:new IntersectionObserver(entries=>{
    for(const entry of entries)if(entry.isIntersecting){observer.unobserve(entry.target);observed.get(entry.target)?.();}
  },{root,rootMargin:'100px 0px'});
  function visible(el,fn){if(observer){observed.set(el,fn);observer.observe(el);}else queueMicrotask(fn);}
  function url(scope,c){
    const key=c.objectId+'/'+c.revisionId;
    if(!assets.has(key))assets.set(key,fetch('readMediaBytes',{...scope,objectId:c.objectId,revisionId:c.revisionId}).then(({base64})=>{
      if(closed)throw Error('Desk closed');
      const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(base64):Uint8Array.from(atob(base64),x=>x.charCodeAt(0)),u=URL.createObjectURL(new Blob([bytes],{type:shotMime[c.medium]}));urls.add(u);return u;
    }).catch(e=>{assets.delete(key);throw e;}));
    return assets.get(key);
  }
  async function mountAsset(el,row,c,alt){
    try{
      const source=await url(row.scope,c);
      if(closed||!el.isConnected)return;
      const media=node(c.medium==='image'?'img':c.medium);
      media.src=source;
      if(c.medium==='image'){media.alt=alt;media.decoding='async';}
      else{media.controls=true;media.preload='metadata';media.setAttribute('aria-label',alt);media.onplay=()=>{for(const other of root.querySelectorAll('audio,video'))if(other!==media)other.pause();};}
      media.onerror=()=>{if(media.isConnected)el.replaceChildren(node('span','素材暂时无法预览'));};
      el.replaceChildren(media);
    }catch{if(!closed&&el.isConnected)el.replaceChildren(node('span','素材暂时无法预览'));}
  }
  function cover(plate,badge,rows,n,mode='picture'){
    const audio=mode==='audio',picture=rows.filter(r=>audio?r.kind==='audio':r.kind!=='audio');
    if(!picture.length){plate.textContent=audio?'':'无画面素材';badge.textContent='';return;}
    visible(plate,async()=>{
      try{
        const candidates=(await Promise.all(picture.map(async row=>(await load(row)).map(c=>({row,c}))))).flat().sort((a,b)=>shotMediaRank(b.c)-shotMediaRank(a.c)||Number(b.c.medium==='image')-Number(a.c.medium==='image'));
        if(closed||!plate.isConnected)return;
        const match=candidates[0];
        if(!match){
          plate.dataset.preview='empty';
          plate.textContent=plate.dataset.emptyLabel??(audio?'':'还没有画面');badge.textContent=audio?'':'待准备';
          return;
        }
        const {row,c}=match;
        const selected=shotMediaRank(c)>0;
        badge.textContent=selected?shotCandidateLabel(c):'备选';
        badge.dataset.pick=selected?'selected':'candidate';
        if(c.medium==='video'&&mode!=='player')plate.textContent='▶ 视频';
        else await mountAsset(plate,row,c,'镜头 '+n+(audio?' 的声音':' 的画面'));
      }catch{if(!closed&&plate.isConnected){plate.dataset.preview='unavailable';plate.textContent=audio?'声音暂未读到':'画面暂未读到';badge.textContent='';}}
    });
  }
  function detail(box,rows){
    if(!rows.length)return;
    const panel=node('section',null,{class:'shot-desk-media','aria-label':'本镜画面和声音'});panel.append(node('h3','本镜画面与声音'));box.append(panel);
    for(const row of rows){
      const section=node('article',null,{class:'shot-desk-asset'}),cap=node('header',null,{class:'shot-desk-asset-caption'}),content=node('div','正在读取…',{class:'shot-desk-asset-body'});
      cap.append(node('strong',shotMediaName[row.kind]),node('span',row.title));section.append(cap,content);panel.append(section);
      async function show(){
        try{
          const list=await load(row);if(closed||!content.isConnected)return;
          if(!list.length){content.textContent='尚无可预览素材';return;}
          const tags=node('div',null,{class:'shot-desk-asset-tools'}),stage=node('div'),preview=(compare=false,second=1)=>{
            const group=node('div',null,{class:compare?'shot-desk-compare':'shot-desk-single'});
            for(const i of compare?[0,second]:[0]){
              const c=list[i],frame=node('figure',null,{class:'shot-desk-frame'}),media=node('div','读取中…',{class:'shot-desk-player'}),tag=shotCandidateLabel(c);
              frame.append(media,node('figcaption',tag==='有候选'?'候选 '+(i+1):tag+' · 第 '+(i+1)+' 份'));group.append(frame);
              queueMicrotask(()=>mountAsset(media,row,c,shotMediaName[row.kind]+'候选 '+(i+1)));
            }
            stage.replaceChildren(group);
          };
          if(list.length>1){
            const choose=node('select',null,{'aria-label':'选择另一份'+shotMediaName[row.kind]+'候选',hidden:''}),compare=node('button','并排比较',{type:'button',class:'btn btn-sm btn-secondary','aria-expanded':'false'});
            for(let i=1;i<list.length;i++)choose.append(opt(String(i),'候选 '+(i+1)));
            compare.onclick=()=>{const expanded=choose.hidden;choose.hidden=!expanded;compare.textContent=expanded?'收起比较':'并排比较';compare.setAttribute('aria-expanded',String(expanded));preview(expanded,Number(choose.value));};
            choose.onchange=()=>preview(true,Number(choose.value));tags.append(node('span',list.length+' 份候选'),compare,choose);
          }
          content.replaceChildren(stage);if(tags.childNodes.length)content.append(tags);preview();
        }catch{if(!closed&&content.isConnected){const retry=node('button','重新读取素材',{type:'button',class:'btn btn-sm btn-secondary'});retry.onclick=show;content.replaceChildren(node('span','本镜素材暂未读到。'),retry);}}
      }
      show();
    }
  }
  return {cover,detail,close(){closed=true;observer?.disconnect();for(const job of queue.splice(0))job.reject(Error('Desk closed'));for(const u of urls)URL.revokeObjectURL(u);urls.clear();}};
}

export function createStudioProduction({client,renderShotFocus,notify=()=>{},onSaved=()=>{},media=null,onOpenSettings=()=>{},onOpenSource=()=>{},onOrganizeSource=()=>{}}){
  const workspaces=new Map(),dialogs=new Set();let current=null,view=null,mountEpoch=0,scopeEpoch=0,composing=false;
  const invoke=(method,input)=>client.invoke(method,input);
  const prep=createVisualPrep({invoke,dialog,notify,canEdit:w=>permission(w,'edit'),render,active:w=>active(w)});
  async function makeTake(w,keys,goal){
    if(w.busy||w.buffer.pending||!active(w))return;
    const {openShotTake}=await import('./studio-takes.js');
    if(!active(w))return;
    if(w.buffer.dirty||!w.buffer.value?.id)await save(w);
    if(!active(w)||w.buffer.dirty||w.buffer.pending||!w.buffer.value?.id)return;
    const cut=w.buffer.value;
    const selected=keys??cut.shots.filter(s=>s.sourceKey===w.sourceKey&&(!w.selected.size||w.selected.has(s.key))).map(s=>s.key);
    return openShotTake({client,projectId:w.projectId,cut,keys:selected,goal,notify,onOpenSettings,
      refresh:()=>{if(active(w)&&!w.buffer.dirty&&w.buffer.value===cut)render(w);}});
  }
  const catalogScope=w=>({projectId:w.projectId,...(w.routeId===undefined?{}:{routeId:w.routeId})});
  const active=w=>current===w&&w.root?.isConnected;
  const permission=(w,action='edit')=>w.actions.includes(action);
  const generationBaseline=w=>({projectId:w.projectId,mount:mountEpoch,serial:w.buffer.serial,handoffId:w.buffer.value?.id??null,version:w.buffer.value?.version??null,dirty:w.buffer.dirty,pending:Boolean(w.buffer.pending),active:active(w)});
  const generation=createStudioProductionGeneration({client,notify,dialog,button,active,baseline:generationBaseline,ask,onChange:updateStatus,onResult:async(w,result,start)=>{
    if(start&&!generationCanInstall(start,generationBaseline(w)))return false;
    if(!start&&!await canReplace(w))return false;
    const opened=start??generationBaseline(w),next=await invoke('readProduction',{projectId:w.projectId,handoffId:result.handoffId,version:result.version}),catalog=await invoke('readProductionState',catalogScope(w));
    if(!generationCanInstall(opened,generationBaseline(w),{discardConfirmed:!start})){if(!start&&active(w))notify('当前编辑已改变，先保留这些修改。生成方案仍可从「生成记录」打开。');return false;}
    w.catalog=catalog;install(w,next);if(active(w))render(w);await onSaved({projectId:w.projectId});return true;
  }});
  // Persist only the exact saved shot identity. Never use its display number as an ID.
  const placeKey=(projectId,routeId)=>'film-cut/'+projectId+'/'+routeId;
  function shotIdFor(value,shot){
    if(!shot||!value?.id)return null;
    const plan=value.plans?.find(p=>p.sourceKey===shot.sourceKey);
    const i=value.shots.filter(s=>s.sourceKey===shot.sourceKey).findIndex(s=>s.key===shot.key);
    return plan?.proposal.shots[i]?.shotId??null;
  }
  function historical(w){
    const v=w?.buffer.value;
    return Boolean(v?.id&&w.catalog.handoffs.some(h=>h.id===v.id&&h.version>v.version));
  }
  function placeShot(w,shotKey){
    const v=w.buffer.value;if(!v)return;
    const shot=v.draft.shots.find(s=>s.key===shotKey);
    w.lastShotKey=shot?.key??null;
    if(v.id&&w.routeId&&!historical(w))client.put(placeKey(w.projectId,w.routeId),{handoffId:v.id,shotId:shotIdFor(v,shot)});
  }
  function storedShot(v,saved){
    if(!saved?.shotId||saved.handoffId!==v?.id)return null;
    return v.draft.shots.find(s=>shotIdFor(v,s)===saved.shotId)?.key??null;
  }
  // Two story routes can refer to the same saved shots. Keep the unfinished
  // edit, selection and preview separate even in that case.
  function workspace(projectId,routeId){
    const key=placeKey(projectId,routeId);
    if(!workspaces.has(key))workspaces.set(key,{
      projectId,routeId,buffer:createProductionBuffer(),catalog:{sources:[],handoffs:[],references:[]},
      sources:[],seed:null,sourceKey:null,tab:'shots',expanded:new Set(),selected:new Set(),released:[],
      busy:false,loaded:false,loadError:false,epoch:0,root:null,actions:[],pendingReview:null,
    });
    return workspaces.get(key);
  }
  function button(w,text,action,{id,mutate=false,primary=false,className='',permission:actionPermission='edit'}={}){const b=node('button',text,{type:'button',class:'btn btn-sm '+(primary?'btn-primary':'btn-secondary')+' '+className});if(id)b.id=id;if(mutate){b.dataset.mutate='true';b.dataset.permission=actionPermission;b.disabled=w.busy||Boolean(w.buffer.pending)||!permission(w,actionPermission);}b.onclick=async()=>{if(b.dataset.running==='true')return;b.dataset.running='true';b.disabled=true;try{return await run(w,action);}finally{b.dataset.running='false';if(b.isConnected){b.disabled=false;updateStatus(w);}}};return b;}
  async function run(w,action){try{return await action();}catch(e){if(active(w))notify(failText(e),true);}}
  function field(w,parent,label,value,change,{id,options,rows=3,readOnly=false}={}){const wrap=node('label',label,{class:'production-field'}),input=node(options?'select':'textarea',null);if(options)for(const [key,text] of options)input.append(opt(key,text));else input.rows=rows;input.value=value??'';if(id){input.id=id;input.dataset.focus=id;}input.dataset.mutate='true';if(readOnly)input.dataset.readOnly='true';input.disabled=readOnly||w.busy||Boolean(w.buffer.pending)||!permission(w);input.addEventListener('compositionstart',()=>composing=true);input.addEventListener('compositionend',()=>composing=false);input[options?'onchange':'oninput']=()=>{change(input.value);updateStatus(w);};wrap.append(input);parent.append(wrap);return input;}
  function edit(w,change){if(w.busy||w.buffer.pending)return;w.buffer.edit(change);updateStatus(w);}
  function setDraft(w,draft){edit(w,current=>{for(const k of Object.keys(current))delete current[k];Object.assign(current,draft);});render(w);}
  function sourceName(w,key){const s=w.sources.find(s=>s.key===key)??w.buffer.value?.draft.sources.find(s=>s.key===key);return s?.name??'剧本';}
  function episodeName(w,episodeId){return w.episodes?.find(e=>e.objectId===episodeId)?.name??(episodeId?'分集剧本':'不分集');}
  function sourceLabel(w,s){const episode=s.episodeId===null?'不分集':s.episodeName??episodeName(w,s.episodeId);return s.name.startsWith(episode)?s.name:episode+' · '+s.name;}
  function enrichSources(w,sources){return sources.map(s=>({...w.catalog.sources.find(c=>sourceIdentity(c)===sourceIdentity(s)),...s}));}
  function updateStatus(w){if(!w.root)return;const b=w.buffer,v=b.value,d=v?.draft;
    const status=w.root.querySelector('[data-production-status]');
    const edition=v?.id&&!w.focus&&v.history?.length>1?' · 第 '+v.version+' 版':'';
    if(status)status.textContent=w.busy?(b.pending?'正在保存…':'正在整理…'):b.pending?'保存待核对':b.dirty?'有修改，尚未保存':v?.id?(historical(w)?'正在看旧分镜':'已保存')+edition:'先选择剧本与范围';
    const count=w.root.querySelector('[data-production-count]');if(count)count.textContent=d?`${d.scenes.length} 场 · ${d.shots.length} 镜 · ${d.shots.reduce((n,s)=>n+s.cues.length,0)} 项声音`:'从剧本安排镜头、对白与素材需求';
    for(const n of w.root.querySelectorAll('[data-mutate]'))n.disabled=n.dataset.readOnly==='true'||n.dataset.running==='true'||w.busy||Boolean(b.pending)||!permission(w,n.dataset.permission??'edit');
    const save=w.root.querySelector('#production-save');if(save)save.disabled=w.busy||!d||(!b.dirty&&Boolean(v?.id))||Boolean(b.pending)||!permission(w);
    const make=w.root.querySelector('#production-take-group');
    if(make)make.textContent=w.selected.size?'做选中的 '+w.selected.size+' 镜':'做整组分镜';
    const addVideo=w.root.querySelector('#production-add-video');if(addVideo)addVideo.disabled=w.busy||Boolean(b.pending)||!w.selected.size||!permission(w);
    const review=w.root.querySelector('#production-review');if(review)review.disabled=w.busy||!v?.id||b.dirty;
    const unresolved=Boolean(b.pending||client.get('production-request/'+w.projectId)||w.catalog.operations?.length||client.get('production-cancel/'+w.projectId));for(const id of ['production-reconcile','production-stop']){const control=w.root.querySelector('#'+id);if(control){control.hidden=!unresolved;control.disabled=w.busy||(id==='production-stop'&&!permission(w));}}
    for(const generationButton of w.root.querySelectorAll('#production-generate,#production-empty-generate'))generationButton.disabled=w.busy||Boolean(b.pending)||!generation.canGenerate(w);
    const repair=w.root.querySelector('#production-ai-repair');if(repair)repair.disabled=w.busy||Boolean(b.pending)||b.dirty||!v?.id||!w.selected.size||!generation.canGenerate(w);
    const history=w.root.querySelector('#production-generation-history');if(history){history.textContent=generation.summary(w);history.title='查看模型生成进度、停止或打开已保存方案';}
    const badge=w.root.querySelector('#production-check-tab');if(badge){const errors=v?.inspection?.issues?.filter(i=>i.severity==='error').length;badge.textContent='检查'+(errors?' · '+errors:'');}
  }
  function captureFocus(w){const n=document.activeElement;return w.root?.contains(n)?{key:n.dataset.focus,start:n.selectionStart,end:n.selectionEnd,top:w.root.querySelector('.production-content')?.scrollTop}:null;}
  function restoreFocus(w,s){if(!s)return;const n=[...w.root.querySelectorAll('[data-focus]')].find(n=>n.dataset.focus===s.key);n?.focus({preventScroll:true});if(n?.setSelectionRange&&Number.isInteger(s.start))n.setSelectionRange(s.start,s.end);const body=w.root.querySelector('.production-content');if(body&&s.top!==undefined)body.scrollTop=s.top;}
  function dialog(w,title,{id='production-dialog',wide=false}={}){const previous=document.activeElement,d=node('dialog',null,{id,class:'studio-dialog production-dialog'+(wide?' production-dialog-wide':'')}),head=node('div',null,{class:'production-dialog-head'}),body=node('div',null,{class:'production-dialog-body'}),foot=node('div',null,{class:'production-dialog-actions'});head.append(node('h2',title));d.append(head,body,foot);document.body.append(d);dialogs.add(d);let closed=false,closing=null,beforeClose=null;
    const close=async()=>{if(closed||await beforeClose?.()===false)return;closed=true;await closing?.();d.close();d.remove();dialogs.delete(d);if(previous?.isConnected)previous.focus({preventScroll:true});};
    const closeButton=button(w,'关闭',close,{id:id+'-close'});closeButton.setAttribute('aria-label','关闭'+title);head.append(closeButton);d.oncancel=e=>{e.preventDefault();run(w,close);};d.showModal();return {element:d,body,foot,close,onClose:fn=>closing=fn,beforeClose:fn=>beforeClose=fn};
  }
  async function ask(w,title,message,{confirm='继续',reason=false}={}){const d=dialog(w,title,{id:'production-confirm-dialog'});d.body.append(node('p',message));let text=null;if(reason){text=node('textarea',null,{id:'production-confirm-reason',rows:'3','aria-label':'修改说明'});d.body.append(text);}return new Promise(resolve=>{let result=null;d.onClose(()=>resolve(result));d.foot.append(button(w,'取消',()=>d.close(),{id:'production-confirm-cancel'}),button(w,confirm,async()=>{if(reason&&!text.value.trim()){text.setCustomValidity('请填写修改说明');text.reportValidity();return;}result=reason?text.value.trim():true;await d.close();},{id:'production-confirm-accept',primary:true}));});}
  async function canReplace(w){if(w.busy||w.buffer.pending)throw Error('请先核对当前保存，再切换制作方案。');if(!w.buffer.dirty)return true;return Boolean(await ask(w,'保留当前修改','当前修改还未保存。放弃后会回到已保存内容；也可以取消，先保存再继续。',{confirm:'放弃这些修改'}));}
  async function loadCatalog(w){const epoch=++w.epoch,work=(async()=>{try{const data=await invoke('readProductionState',catalogScope(w));if(epoch!==w.epoch)return;w.catalog=data;w.loaded=true;w.loadError=false;if(!w.buffer.value&&data.handoffs.length){const saved=client.get(placeKey(w.projectId,w.routeId)),preferred=data.handoffs.find(h=>h.id===saved?.handoffId);
      const result=await invoke('readProduction',{projectId:w.projectId,handoffId:(preferred??data.handoffs[0]).id});if(epoch!==w.epoch||w.buffer.dirty)return;install(w,result);}if(active(w))render(w);}catch(e){if(epoch!==w.epoch)return;w.loaded=true;w.loadError=true;if(active(w)){render(w);notify('制作内容暂未读取成功。当前修改仍保留，可重新读取。',true);}}})();w.loading=work;try{await work;}finally{if(w.loading===work)w.loading=null;}}
  function install(w,result,changed=false){w.recoveryRequestId=null;w.buffer.replace(result,changed);w.sources=enrichSources(w,result.sources??result.draft.sources);w.seed=copy(result.draft);w.sourceKey=result.draft.sources[0]?.key??null;w.expanded.clear();w.selected.clear();w.released=[];
    w.focus=null;w.lastShotKey=storedShot(result,client.get(placeKey(w.projectId,w.routeId)));
    w.openShotEdits=new Set();
    if(w.lastShotKey){
      w.sourceKey=shotOf(result.draft,w.lastShotKey).sourceKey;
      w.expanded.add(w.lastShotKey);
    }
    if(active(w)&&result.id)placeShot(w,w.lastShotKey);
  }
  async function openSaved(w,id,version){if(!await canReplace(w))return;w.busy=true;updateStatus(w);try{const result=await invoke('readProduction',{projectId:w.projectId,handoffId:id,...(version?{version}:{})});install(w,result);if(active(w))render(w);}finally{w.busy=false;updateStatus(w);}}
  function showShot(w,shot,mode='shots',cueKey){
    if(!shot||composing)return;
    w.tab='shots';w.sourceKey=shot.sourceKey;placeShot(w,shot.key);
    w.focus={key:shot.key,mode};render(w);
    const target=mode==='sound'?document.getElementById('production-cue-instruction-'+(cueKey??shot.cues[0]?.key))
      ??w.root.querySelector('.production-add-cue'):document.getElementById('production-description-'+shot.key);
    if(target&&w.root.contains(target))target.focus({preventScroll:true});
  }
  function shotReason(w,parent,shot,label){
    const here=a=>a.sourceKey===shot.sourceKey&&a.start===shot.start&&a.end===shot.end;
    const existing=w.buffer.value.draft.adaptations.filter(here);
    return field(w,parent,label,existing.map(a=>a.reason).join('\n'),value=>edit(w,d=>{
      d.adaptations=d.adaptations.filter(a=>!here(a));
      if(value.trim())d.adaptations.push({sourceKey:shot.sourceKey,start:shot.start,end:shot.end,reason:value.trim()});
    }),{id:'production-adaptation-'+shot.key,rows:2});
  }
  function focusDesk(w,shot){
    const {mode}=w.focus,v=w.buffer.value;
    const source=w.sources.find(s=>s.key===shot.sourceKey);
    w.desk=createShotDesk(invoke,w.root);
    renderShotFocus({
      root:w.root,draft:v.draft,shot,mode,storyboard:v.id,dirty:w.buffer.dirty,
      source:excerpt(source,shot.start,shot.end),
      control:(label,action,options)=>button(w,label,action,options),
      field:(...args)=>field(w,...args),edit:change=>edit(w,d=>change(shotOf(d,shot.key))),
      makeShot:()=>makeTake(w,[shot.key]),desk:w.desk,rows:shot=>shotMediaRows(v,shot,w.projectId),
      open:shot=>showShot(w,shot,mode),save:()=>save(w),
      addCue:()=>{
        let key;
        edit(w,d=>{key=addShotSound(d,shotOf(d,shot.key));});
        showShot(w,shot,'sound',key);
      },
      updateCue:(cue,value)=>edit(w,d=>changeSoundNote(shotOf(d,shot.key),cue.key,value)),
      undoCue:cue=>{
        if(w.seed?.shots.some(s=>s.cues.some(c=>c.key===cue.key)))return;
        edit(w,d=>{
          const target=shotOf(d,shot.key);
          target.cues=target.cues.filter(c=>c.key!==cue.key);
          target.requirements=target.requirements.filter(r=>r.cueKey!==cue.key);
        });
        showShot(w,shot,mode);
      },
      added:cue=>cue.start===null&&!w.seed?.shots.some(s=>s.cues.some(c=>c.key===cue.key)),
      reason:parent=>{
        const changed=v.draft.adaptations.some(a=>a.sourceKey===shot.sourceKey&&a.start===shot.start&&a.end===shot.end);
        if(w.focus.adaptation||changed)shotReason(w,parent,shot,'这里和剧本不同，想让观众感受到什么？');
      },
      full:expand=>{
        w.focus=null;
        if(expand){w.expanded.add(shot.key);(w.openShotEdits??=new Set()).add(shot.key);}
        render(w);
        const row=expand?document.getElementById('production-description-'+shot.key)
          :[...w.root.querySelectorAll('[data-shot-key]')].find(n=>n.dataset.shotKey===shot.key);
        row?.scrollIntoView({block:'center'});
      },
    });
    updateStatus(w);
  }
  function render(w){if(!active(w)||composing)return;w.desk?.close();w.desk=null;if(w.tab!=='media')media?.unmount();w.root.dataset.productionTab=w.tab;const focus=captureFocus(w),scroll=w.root.querySelector('.production-content')?.scrollTop,v=w.buffer.value,draft=v?.draft;w.root.replaceChildren();
    const focused=w.tab==='shots'&&!w.buffer.pending&&draft?.shots.find(s=>s.key===w.focus?.key);
    if(focused){focusDesk(w,focused);return;}
    w.focus=null;
    const header=node('header',null,{class:'production-header'}),heading=node('div',null,{class:'production-heading'});heading.append(node('h1',draft?.title??'镜头与声音'),node('p',null,{'data-production-count':''}));
    const tools=node('div',null,{class:'production-toolbar'});const more=node('details',null,{class:'shot-desk-more'}),extras=node('div',null,{class:'shot-desk-tools'});more.append(node('summary','更多操作'),extras);
    // Returning from a dialog must uncover Save instead of leaving a menu
    // directly on top of it.
    extras.addEventListener('click',event=>{if(event.target.closest('button'))more.open=false;});
    more.addEventListener('keydown',event=>{
      if(event.key==='Escape'&&more.open){
        event.stopPropagation();event.preventDefault();more.open=false;more.querySelector('summary').focus();
      }
    });
    if(draft)extras.append(button(w,'重命名',()=>renameDialog(w),{id:'production-rename',mutate:true}));
    extras.append(button(w,'从剧本整理分镜',()=>sourceDialog(w),{id:'production-new',mutate:true}),button(w,'生成记录',()=>generation.records(w),{id:'production-generation-history'}),button(w,'历史版本',()=>historyDialog(w),{id:'production-history'}),button(w,'工程日志',()=>logDialog(w),{id:'production-log'}));
    tools.append(button(w,'生成分镜方案',()=>sourceDialog(w,true),{id:'production-generate',primary:true}),more);
    header.append(heading,tools);const savebar=node('div',null,{class:'production-savebar'}),left=node('div',null,{class:'production-plan-picker'});
    const saved=node('select',null,{id:'production-plan','aria-label':'当前制作方案'});saved.append(opt('',draft&&!v.id?'尚未保存的新方案':'选择已有制作方案'));for(const p of w.catalog.handoffs)saved.append(opt(p.id,p.title));saved.value=v?.id??'';saved.onchange=()=>run(w,async()=>{const id=saved.value;if(id)await openSaved(w,id);else saved.value=v?.id??'';});left.append(saved,node('span',null,{'data-production-status':'',class:'production-save-status'}));
    const actions=node('div',null,{class:'production-toolbar'}),pendingActions=node('div',null,{class:'production-pending-actions'});pendingActions.append(button(w,'核对保存',()=>reconcile(w),{id:'production-reconcile'}),button(w,'停止这次保存',()=>stopPending(w),{id:'production-stop'}));actions.append(pendingActions,button(w,'审阅与采用',()=>reviewList(w),{id:'production-review'}),button(w,'保存制作方案',()=>save(w),{id:'production-save',mutate:true,primary:true}));savebar.append(left,actions);w.root.append(header,savebar);
    const tabs=node('nav',null,{class:'production-tabs','aria-label':'制作内容'});for(const [tab,title] of [['shots','镜头与声音'],['entities','人物与地点'],['checks','检查'],['media','媒体准备']]){const b=button(w,title,()=>{w.tab=tab;render(w);},{id:tab==='checks'?'production-check-tab':'production-'+tab+'-tab'});b.setAttribute('aria-current',String(w.tab===tab));tabs.append(b);}w.root.append(tabs);
    const body=node('div',null,{class:'production-content'});w.root.append(body);
    if(!w.loaded){body.append(node('div','正在读取制作内容…',{class:'production-empty'}));}
    else if(w.loadError&&!draft){const empty=node('div',null,{class:'production-empty'});empty.append(node('h2','还没能读到制作内容'),button(w,'重新读取',()=>loadCatalog(w),{id:'production-reload'}));body.append(empty);}
    else if(!draft){const empty=node('div',null,{class:'production-empty'});empty.append(node('span','🎬',{class:'production-empty-icon'}),node('h2','从一份剧本开始制作'),node('p','选择已经保存的短片或分集剧本，确定本次场次，再逐镜安排画面、对白和素材。'),button(w,'生成分镜方案',()=>sourceDialog(w,true),{id:'production-empty-generate',mutate:true,permission:'executeAgent',primary:true}),button(w,'选择剧本与范围 · 本地整理',()=>sourceDialog(w),{id:'production-empty-start',mutate:true}),node('small','模型可以创作镜头与声音方案；本地整理可供你直接手工安排。两种方式都保留原剧本与独立审阅。'));body.append(empty);}
    else if(w.tab==='media'){body.classList.add('production-media-content');if(!v.id)body.append(node('p','先保存这份镜头与声音方案，再准备媒体。',{class:'production-empty'}));else if(!media)body.append(node('p','媒体准备模块尚未载入。现有镜头编辑仍可继续；从原入口更新服务后即可使用媒体准备。',{class:'production-empty'}));else{const mediaEpoch=w.mediaEpoch=(w.mediaEpoch??0)+1;body.append(node('p','正在打开已保存的分镜…',{class:'production-empty'}));invoke('readProduction',{projectId:w.projectId,handoffId:v.id,version:v.version}).then(saved=>{if(!active(w)||w.tab!=='media'||w.mediaEpoch!==mediaEpoch||!body.isConnected)return;return media.mount(view,body,{mode:'prepare',production:saved,sourceKey:w.sourceKey,selectedShotKeys:[...w.selected],dirty:w.buffer.dirty});}).catch(()=>{if(active(w)&&body.isConnected)notify('媒体准备尚未读取完成，镜头修改仍保留。请重新进入媒体准备重试。',true);});}}
    else {const sources=node('nav',null,{class:'production-source-tabs','aria-label':'制作分集范围'});for(const s of draft.sources){const b=button(w,sourceLabel(w,s),()=>{w.sourceKey=s.key;w.selected.clear();render(w);},{className:'production-source-tab'});b.dataset.sourceKey=s.key;b.setAttribute('aria-current',String(s.key===w.sourceKey));sources.append(b);}body.append(sources);if(w.tab==='shots')renderShots(w,body);if(w.tab==='entities')renderEntities(w,body);if(w.tab==='checks')renderChecks(w,body);}
    updateStatus(w);if(scroll)body.scrollTop=scroll;restoreFocus(w,focus);
  }
  async function sourceDialog(w,useModel=false,presets=[]){const sourceEpoch=w.sourceEpoch=(w.sourceEpoch??0)+1,opened=scopeEpoch,routeId=w.routeId,currentScope=()=>active(w)&&w.sourceEpoch===sourceEpoch&&opened===scopeEpoch&&w.routeId===routeId,catalog=await invoke('readProductionState',catalogScope(w));if(!currentScope())return false;w.catalog=catalog;if(useModel){if(w.busy||w.buffer.pending)throw Error('请先核对当前保存，再开始生成。');if(!generation.canGenerate(w))throw Error('当前成员没有开始分镜生成的权限。');}else if(!await canReplace(w))return false;if(!currentScope())return false;
    for(const preset of presets)if(preset.planId!==undefined||preset.bindingId!==undefined){const source=catalog.sources.find(s=>sourceIdentity(s)===sourceIdentity(preset));if(!source?.taskBindings?.some(b=>b.planId===preset.planId&&b.bindingId===preset.bindingId))throw Error('创作安排的选用稿已变化，请返回本次创作重新交接。');}
    const d=dialog(w,useModel?'生成分镜 · 选择剧本与范围':'选择剧本与范围',{id:'production-source-dialog',wide:true}),choices=new Map(),count=node('span','尚未选稿',{id:'production-source-count'});let working=false,preview,automatic,cancel;d.beforeClose(()=>!working);d.body.append(node('p',(catalog.route?'当前故事：'+catalog.route.name+'。':'')+'选一稿剧本，可以用整篇，也可以只选连续几场。原剧本和审阅结果都会保留。',{class:'production-help'}));
    const title=node('input',null,{id:'production-source-title',value:'镜头与声音方案','aria-label':'制作方案名称',maxlength:'120'});const titleLabel=node('label','方案名称',{class:'production-field'});titleLabel.append(title);d.body.append(titleLabel);
    const groups=Map.groupBy(w.catalog.sources,s=>s.objectId);if(!groups.size)d.body.append(node('p','还没有可选的已保存剧本。请先在「剧本」保存一个版本。'));
    for(const [documentId,versions] of groups){const box=node('section',null,{class:'production-source-choice','data-document-id':documentId}),row=node('label',null,{class:'production-choice-title'}),check=node('input',null,{type:'checkbox','aria-label':'选择'+versions[0].name}),name=node('strong',versions[0].name);row.append(check,name,node('small',episodeName(w,versions[0].episodeId)));box.append(row);
      const version=node('select',null,{'aria-label':versions[0].name+'的保存版本',class:'production-source-version'});versions.forEach((s,i)=>version.append(opt(String(i),(s.versionName??'保存稿 '+(versions.length-i))+(s.currentHead?' · '+(catalog.route?catalog.route.name+'当前选稿':'当前保存稿'):'')+(s.adopted?' · 已采用':''))));version.value=String(Math.max(0,versions.findIndex(s=>s.currentHead)));box.append(version);
      const binding=node('select',null,{'aria-label':'选用记录',class:'production-source-binding'}),range=node('div',null,{class:'production-range-controls'}),mode=node('select',null,{'aria-label':'剧本范围',class:'production-source-range-mode'});mode.append(opt('full','整篇剧本'),opt('part','选择连续片段'));const first=node('select',null,{'aria-label':'从哪一行开始',class:'production-range-start'}),last=node('select',null,{'aria-label':'到哪一行结束',class:'production-range-end'});range.append(mode,first,last);box.append(binding,range);const details=node('details'),summary=node('summary','查看所选原文'),pre=node('pre',null,{class:'production-source-text'});details.append(summary,pre);box.append(details);
      function populate(){const s=versions[Number(version.value)],lines=productionLines(s.text);binding.replaceChildren(opt('','直接选用这份保存稿'));for(const [i,b] of (s.taskBindings??[]).entries())binding.append(opt(String(i),(b.origin==='automatic'?'自动成果 · ':'人工选用 · ')+(b.title??'创作安排')));binding.hidden=!(s.taskBindings?.length);first.replaceChildren();last.replaceChildren();for(const l of lines){const label=(l.index+1)+' · '+(l.text.trim()||'空行').slice(0,70);first.append(opt(String(l.index),label));last.append(opt(String(l.index),label));}first.value='0';last.value=String(Math.max(0,lines.length-1));pre.textContent=s.text;update();}
      function update(){first.hidden=last.hidden=mode.value==='full';version.disabled=binding.disabled=mode.disabled=!check.checked||working;first.disabled=last.disabled=!check.checked||working;box.classList.toggle('selected',check.checked);if(!check.checked){choices.delete(documentId);updateCount();return;}const s=versions[Number(version.value)],lines=productionLines(s.text),selected={objectId:s.objectId,revisionId:s.revisionId};if(mode.value==='part'){const a=Number(first.value),z=Number(last.value);if(z<a)last.value=String(a);selected.start=lines[a]?.start??0;selected.end=lines[Number(last.value)]?.end??codepoints(s.text).length;}if(binding.value!==''){const b=s.taskBindings[Number(binding.value)];selected.planId=b.planId;selected.bindingId=b.bindingId;}choices.set(documentId,selected);updateCount();}
      check.onchange=update;version.onchange=populate;binding.onchange=mode.onchange=first.onchange=last.onchange=update;populate();
      const preset=presets.find(p=>(p.documentId??p.objectId)===documentId),index=preset?versions.findIndex(v=>v.revisionId===preset.revisionId):-1;
      if(index>=0){version.value=String(index);check.checked=true;populate();const lines=productionLines(versions[index].text);if(preset.planId!==undefined)binding.value=String(versions[index].taskBindings.findIndex(b=>b.planId===preset.planId&&b.bindingId===preset.bindingId));if(preset.start!==undefined){mode.value='part';first.value=String(Math.max(0,lines.findIndex(l=>l.end>preset.start)));last.value=String(Math.max(0,lines.findLastIndex(l=>l.start<preset.end)));}update();}d.body.append(box);
    }
    async function organize(autoSave){if(working||!choices.size||!currentScope())return;if(useModel){const sources=[...choices.values()],selectedTitle=title.value.trim()||'镜头与声音方案';await d.close();if(!currentScope())return;await generation.configure(w,{title:selectedTitle,sources,scopeLabel:sources.map(s=>{const entry=w.catalog.sources.find(c=>c.objectId===s.objectId&&c.revisionId===s.revisionId);return (entry?.name??'已保存剧本')+' · '+(entry?.versionName??'所选版本')+(s.start!==undefined?' · 选定片段':' · 整篇');}).join('；')});return;}working=true;preview.disabled=automatic.disabled=cancel.disabled=true;for(const n of d.body.querySelectorAll('input,select'))n.disabled=true;try{const result=await invoke('previewProduction',{projectId:w.projectId,title:title.value.trim()||'镜头与声音方案',sources:[...choices.values()]});if(!currentScope()){working=false;await d.close();return;}const sources=result.draft.sources.map(s=>({...w.catalog.sources.find(c=>sourceIdentity(c)===sourceIdentity(s)),...s}));install(w,{...result,sources},true);working=false;await d.close();if(active(w)){render(w);notify('本地整理完成。请逐镜核对画面与台词，修改后检查并保存。');}if(autoSave)await save(w);}finally{working=false;if(d.element.isConnected){preview.disabled=automatic.disabled=!choices.size;cancel.disabled=false;for(const n of d.body.querySelectorAll('input,select'))n.disabled=false;}}}
    preview=button(w,useModel?'下一步：生成设置':'先预览',()=>organize(false),{id:'production-preview',primary:useModel});automatic=button(w,'整理并保存',()=>organize(true),{id:'production-auto-save',primary:true});automatic.hidden=useModel;cancel=button(w,'取消',()=>d.close(),{id:'production-source-cancel'});
    function updateCount(){count.textContent='已选 '+choices.size+' 份剧本';if(preview)preview.disabled=!choices.size||working;if(automatic)automatic.disabled=!choices.size||working;}
    d.foot.append(count,cancel,preview,automatic);updateCount();return true;
  }
  function btnForPrep(w){
    const row=node('div',null,{class:'visual-prep-sheet-link take-toolbar'});
    row.append(button(w,w.selected.size?'做选中的镜头':'做整组分镜',()=>makeTake(w),{id:'production-take-group',primary:true}));
    if(prep)row.append(button(w,'拍摄清单',()=>prep.openSheet(w,[...w.selected]),{id:'production-prep-sheet'}));
    return row;
  }
  function renderShots(w,body){body.append(btnForPrep(w));const draft=w.buffer.value.draft,source=draft.sources.find(s=>s.key===w.sourceKey),full=w.sources.find(s=>s.key===w.sourceKey);if(!source)return;
    const tools=node('details',null,{class:'shot-desk-batch'});tools.append(node('summary','批量与分镜工具'));const bar=node('div',null,{class:'production-section-toolbar'});bar.append(node('span',(full?.versionName??source.versionName??'已保存的剧本')+(source.selection?.origin==='automatic'?' · 来自自动选用，尚需独立审阅':''),{class:'production-help'}),button(w,'全选镜头',()=>{draft.shots.filter(s=>s.sourceKey===w.sourceKey).forEach(s=>w.selected.add(s.key));render(w);},{id:'production-select-all'}),button(w,'补充视频需求',()=>{setDraft(w,addProductionVideoRequirements(draft,[...w.selected],()=>client.uid()));notify('已为选中镜头补充视频需求，请保存制作方案后进入媒体准备。');},{id:'production-add-video',mutate:true}),button(w,'合并选中镜头',()=>{setDraft(w,mergeProductionShots(draft,[...w.selected],w.sources));w.selected.clear();},{id:'production-merge',mutate:true}),button(w,'重做选中镜头',()=>repairGeneration(w),{id:'production-ai-repair'}),button(w,'检查剧本与分镜',()=>inspect(w,true),{id:'production-inspect'}));tools.append(bar);body.append(tools);w.desk=createShotDesk(invoke,body);
    for(const scene of draft.scenes.filter(s=>s.sourceKey===w.sourceKey)){const section=node('section',null,{class:'production-scene','data-scene-key':scene.key}),title=node('div',null,{class:'production-scene-heading'});title.append(node('h2',scene.title));const shots=draft.shots.filter(s=>s.sceneKey===scene.key);title.append(node('small',shots.length+' 镜'));section.append(title);
      for(const shot of shots){const index=draft.shots.indexOf(shot),row=node('div',null,{class:'production-shot-row'+(w.expanded.has(shot.key)?' expanded':''),'data-shot-key':shot.key}),check=node('input',null,{type:'checkbox','aria-label':'选择镜头 '+(index+1)});check.checked=w.selected.has(shot.key);check.onchange=()=>{check.checked?w.selected.add(shot.key):w.selected.delete(shot.key);row.classList.toggle('selected',check.checked);updateStatus(w);};
        const expand=button(w,'',()=>{placeShot(w,shot.key);w.expanded.has(shot.key)?w.expanded.delete(shot.key):w.expanded.add(shot.key);render(w);},{className:'production-shot-expand'});expand.setAttribute('aria-expanded',String(w.expanded.has(shot.key)));expand.setAttribute('aria-label','展开镜头 '+(index+1));const short=node('span',null,{class:'shot-desk-caption'}),meta=node('span',null,{class:'shot-desk-meta'}),badge=node('span',null,{class:'shot-desk-status'}),plate=node('span','',{'class':'shot-desk-cover'});
        const mediaRows=shotMediaRows(w.buffer.value,shot,w.projectId);
        meta.append(badge);if(shot.cues.length)meta.append(node('small','声音 '+shot.cues.length+' 项'));for(const e of draft.entities.filter(e=>shot.entityKeys.includes(e.key)&&e.kind!=='VoiceProfile').slice(0,3))meta.append(node('span',e.name,{class:'production-tag'}));
        short.append(node('span',shot.description||'待补充画面描述',{class:'production-shot-summary','data-shot-summary':shot.key}),meta);
        expand.append(node('span',String(index+1).padStart(2,'0'),{class:'production-shot-index'}),plate,short,node('span',w.expanded.has(shot.key)?'⌃':'⌄',{class:'shot-desk-chevron','aria-hidden':'true'}));row.append(check,expand);section.append(row);
        w.desk.cover(plate,badge,mediaRows,index+1);
        if(w.expanded.has(shot.key))section.append(shotDetail(w,shot,index,full,mediaRows));
      }body.append(section);
    }
    const original=node('details',null,{class:'production-original',id:'production-original'});original.append(node('summary','剧本原文 · '+source.name),node('pre',excerpt(full,source.start,source.end),{class:'production-source-text'}));body.append(original);
    const sourceMapView=node('details',null,{class:'production-source-map'});sourceMapView.append(node('summary','原文与镜头对应'));for(const l of productionLines(full?.text??'').filter(l=>l.start>=source.start&&l.start<source.end&&l.text.trim())){const related=draft.shots.filter(s=>s.sourceKey===source.key&&s.start<l.end&&s.end>l.start),row=node('div',null,{class:'production-source-map-line'});row.append(node('span',(l.index+1)+' · '+l.text));for(const shot of related)row.append(button(w,'镜头 '+(draft.shots.indexOf(shot)+1),()=>{w.expanded.add(shot.key);render(w);[...w.root.querySelectorAll('[data-shot-detail]')].find(n=>n.dataset.shotDetail===shot.key)?.scrollIntoView({block:'center'});}));if(!related.length)row.append(node('small','标题/说明或尚未分配；可在检查中核对'));sourceMapView.append(row);}body.append(sourceMapView);
    const released=w.released.filter(s=>s.sourceKey===w.sourceKey);if(released.length){const box=node('section',null,{class:'production-released'});box.append(node('h2','未分配的原文'));for(const shot of released){const row=node('div',null,{class:'production-released-row'});row.append(node('p',excerpt(full,shot.start,shot.end)),button(w,'恢复为镜头',()=>{edit(w,d=>{const before=d.shots.findIndex(s=>s.sourceKey===shot.sourceKey&&s.start>shot.start);d.shots.splice(before<0?d.shots.length:before,0,copy(shot));});w.released=w.released.filter(s=>s.key!==shot.key);render(w);},{mutate:true}));box.append(row);}body.append(box);}
  }
  async function repairGeneration(w){const current=w.buffer.value;if(w.busy||w.buffer.pending||w.buffer.dirty||!current?.id)throw Error('请先保存当前修改，再重做选中的镜头。');const shots=current.draft.shots.filter(s=>w.selected.has(s.key));if(!shots.length)throw Error('请先选择需要重做的镜头。');const keys=new Set(shots.map(s=>s.sourceKey)),sources=current.draft.sources.filter(s=>keys.has(s.key));await generation.configure(w,{title:current.draft.title,sources,repair:{handoffId:current.id,expectedVersion:current.version,shotKeys:shots.map(s=>s.key)},scopeLabel:`${current.draft.title} · 第 ${current.version} 版 · 只重做 ${shots.length} 个选中镜头`});}
  function shotDetail(w,shot,index,source,mediaRows){const draft=w.buffer.value.draft,detail=node('div',null,{class:'production-shot-detail','data-shot-detail':shot.key}),box=node('details',null,{class:'shot-desk-edit'}),toolbar=node('div',null,{class:'production-detail-toolbar'});
    detail.addEventListener('focusin',()=>{if(w.lastShotKey!==shot.key)placeShot(w,shot.key);});
    const intro=node('div',null,{class:'shot-desk-beat'});intro.append(node('p',shot.description||'待补充画面描述'));
    for(const cue of shot.cues){const label=labels[cue.kind]??'声音',line=cue.text??cue.instruction;if(line)intro.append(node('small',label+' · '+line));}
    intro.append(button(w,'做这一镜',()=>makeTake(w,[shot.key]),{className:'take-one',primary:true}));
    detail.append(intro);if(w.buffer.dirty&&mediaRows.length)detail.append(node('p','下方素材来自已保存的分镜。',{class:'production-help'}));
    w.desk.detail(detail,mediaRows);prep?.shotPanel(w,shot,detail,()=>{w.tab='entities';render(w);});
    const open=w.openShotEdits??=new Set();box.open=open.has(shot.key);
    box.ontoggle=()=>{if(box.isConnected){box.open?open.add(shot.key):open.delete(shot.key);}};box.append(node('summary','编辑这一镜的分镜与声音'));detail.append(box);
    toolbar.append(button(w,'拆成两个镜头',()=>splitDialog(w,shot),{mutate:true,className:'production-split'}),button(w,'上移',()=>moveDialog(w,shot,-1),{mutate:true,className:'production-move-up'}),button(w,'下移',()=>moveDialog(w,shot,1),{mutate:true,className:'production-move-down'}),button(w,'移回原文区',async()=>{if(!await ask(w,'移回原文区','这段原文和镜头编辑会保留，可在下方恢复。保存前需要重新安排这段原文。',{confirm:'移回原文区'}))return;w.released.push(copy(shot));edit(w,d=>d.shots=d.shots.filter(s=>s.key!==shot.key));w.expanded.delete(shot.key);render(w);},{mutate:true,className:'production-release'}));box.append(toolbar);
    const columns=node('div',null,{class:'production-shot-columns'}),visual=node('section',null,{class:'production-visual'}),original=node('section',null,{class:'production-exact-source'});visual.append(node('h3','画面与动作'));
    field(w,visual,'镜头描述',shot.description,value=>{edit(w,d=>shotOf(d,shot.key).description=value);const summary=[...w.root.querySelectorAll('[data-shot-summary]')].find(n=>n.dataset.shotSummary===shot.key);if(summary)summary.textContent=value||'待补充画面描述';},{id:'production-description-'+shot.key,rows:5});
    const refs=node('fieldset',null,{class:'production-entity-links'});refs.append(node('legend','出场人物与地点'));for(const entity of draft.entities.filter(e=>e.sourceKey===shot.sourceKey&&e.kind!=='VoiceProfile')){const label=node('label'),check=node('input',null,{type:'checkbox'});check.checked=shot.entityKeys.includes(entity.key);check.dataset.mutate='true';check.onchange=()=>edit(w,d=>{const target=shotOf(d,shot.key);target.entityKeys=check.checked?[...new Set([...target.entityKeys,entity.key])]:target.entityKeys.filter(k=>k!==entity.key);});label.append(check,node('span',entity.name));refs.append(label);}visual.append(refs);
    original.append(node('h3','对应剧本原文'),node('p',sourceName(w,shot.sourceKey),{class:'production-help'}),node('pre',excerpt(source,shot.start,shot.end),{class:'production-source-text'}),button(w,'调整对应原文',()=>rangeDialog(w,shot),{mutate:true,className:'production-adjust-source'}));columns.append(visual,original);box.append(columns);
    const sound=node('section',null,{class:'production-sounds'}),heading=node('div',null,{class:'production-section-toolbar'});heading.append(node('h3','对白与声音'),button(w,'＋ 声音需求',()=>{edit(w,d=>shotOf(d,shot.key).cues.push({key:uniqueKey(d,'sound-'),kind:'effect',start:null,end:null,text:null,speakerKey:null,voiceKey:null,instruction:''}));render(w);},{mutate:true,className:'production-add-cue'}));sound.append(heading);
    for(const cue of shot.cues){const card=node('div',null,{class:'production-cue','data-cue-key':cue.key}),row=node('div',null,{class:'production-field-grid'}),set=(key,value)=>edit(w,d=>{shotOf(d,shot.key).cues.find(c=>c.key===cue.key)[key]=value;});
      field(w,row,'声音类型',cue.kind,v=>{set('kind',v);render(w);},{id:'production-cue-kind-'+cue.key,options:Object.entries(labels).filter(([k])=>['dialogue','narration','music','effect','ambience'].includes(k))});
      field(w,row,'说话人物',cue.speakerKey,v=>{set('speakerKey',v||null);const voice=draft.entities.find(e=>e.kind==='VoiceProfile'&&e.parentKey===v&&e.sourceKey===shot.sourceKey);set('voiceKey',voice?.key??null);render(w);},{id:'production-speaker-'+cue.key,options:[['','无具体人物'],...draft.entities.filter(e=>e.kind==='Character'&&e.sourceKey===shot.sourceKey).map(e=>[e.key,e.name])]});
      field(w,row,'声音身份',cue.voiceKey,v=>set('voiceKey',v||null),{id:'production-voice-'+cue.key,options:[['','暂不指定'],...draft.entities.filter(e=>e.kind==='VoiceProfile'&&e.sourceKey===shot.sourceKey).map(e=>[e.key,e.name])]});card.append(row);
      if(cue.text!==null||['dialogue','narration'].includes(cue.kind)){const quote=node('div',null,{class:'production-cue-original'});quote.append(node('strong','原文台词 / 旁白'),node('p',cue.text??'尚未选择对应台词'));card.append(quote,button(w,'选择原文台词',()=>cueSourceDialog(w,shot,cue),{mutate:true,className:'production-cue-source'}));}
      field(w,card,'声音表达与表演说明（改编台词也写在这里）',cue.instruction,v=>set('instruction',v),{id:'production-cue-instruction-'+cue.key,rows:2});card.append(button(w,'移除此项声音',async()=>{if(!await ask(w,'移除声音','会同时移除此项声音的素材需求，已保存的历史版本保留。原有对白移除后，检查会要求说明如何处理对应原文。',{confirm:'移除声音'}))return;edit(w,d=>{const s=shotOf(d,shot.key);s.cues=s.cues.filter(c=>c.key!==cue.key);s.requirements=s.requirements.filter(r=>r.cueKey!==cue.key);});render(w);},{mutate:true,className:'production-remove-cue'}));sound.append(card);
    }if(!shot.cues.length)sound.append(node('p','这镜还没有声音安排。可以添加音乐、环境声、音效或有原文依据的对白。',{class:'production-help'}));box.append(sound);
    const needs=node('section',null,{class:'production-needs'}),needsHead=node('div',null,{class:'production-section-toolbar'});needsHead.append(node('h3','图片、视频与声音素材'),button(w,'＋ 素材需求',()=>{edit(w,d=>shotOf(d,shot.key).requirements.push({key:uniqueKey(d,'need-'),medium:'image',description:'',cueKey:null}));render(w);},{mutate:true,className:'production-add-need'}));needs.append(needsHead);
    for(const need of shot.requirements){const row=node('div',null,{class:'production-need','data-requirement-key':need.key});field(w,row,'素材类型',need.medium,v=>{edit(w,d=>{const target=shotOf(d,shot.key).requirements.find(r=>r.key===need.key);target.medium=v;target.cueKey=null;});render(w);},{id:'production-medium-'+need.key,options:[['image','图片'],['video','视频'],['audio','声音']]});if(need.medium==='audio'){row.classList.add('production-audio-need');field(w,row,'对应哪项对白或声音',need.cueKey??'',v=>edit(w,d=>shotOf(d,shot.key).requirements.find(r=>r.key===need.key).cueKey=v||null),{id:'production-need-cue-'+need.key,options:[['','请选择本镜头的一项声音'],...shot.cues.map((c,i)=>[c.key,(labels[c.kind]??'声音')+' '+(i+1)+' · '+(c.text??c.instruction??'待补充').slice(0,50)])]});}field(w,row,'需要制作什么',need.description,v=>edit(w,d=>shotOf(d,shot.key).requirements.find(r=>r.key===need.key).description=v),{id:'production-need-'+need.key,rows:2});row.append(button(w,'移除',()=>{edit(w,d=>{const s=shotOf(d,shot.key);s.requirements=s.requirements.filter(r=>r.key!==need.key);});render(w);},{mutate:true}));needs.append(row);}box.append(needs);
    const adapt=node('section',null,{class:'production-adaptation'});
    shotReason(w,adapt,shot,'这一镜的改编说明（与原文不同之处及原因）');box.append(adapt);return detail;
  }
  async function splitDialog(w,shot){const source=w.sources.find(s=>s.key===shot.sourceKey),lines=productionLines(source.text).filter(l=>l.start>shot.start&&l.start<shot.end);if(!lines.length)throw Error('这镜只有一行完整原文，无法按行拆分。');const d=dialog(w,'拆分镜头',{id:'production-split-dialog'});d.body.append(node('p','从选中的这一行开始拆出下一镜。台词会跟着对应的原文走。'));const choose=node('select',null,{id:'production-split-at','aria-label':'后一镜从哪一行开始'});for(const line of lines)choose.append(opt(String(line.start),(line.index+1)+' · '+line.text));d.body.append(choose);d.foot.append(button(w,'取消',()=>d.close()),button(w,'确认拆分',async()=>{const next=splitProductionShot(w.buffer.value.draft,shot.key,Number(choose.value),w.sources);setDraft(w,next);await d.close();},{id:'production-split-confirm',primary:true}));}
  async function moveDialog(w,shot,direction){const reason=await ask(w,'调整镜头顺序','调整只在当前场次内进行，原文不会改动。请说明新的叙事顺序。',{confirm:'调整顺序',reason:true});if(reason)setDraft(w,moveProductionShot(w.buffer.value.draft,shot.key,direction,reason));}
  async function rangeDialog(w,shot){const source=w.sources.find(s=>s.key===shot.sourceKey),scene=w.buffer.value.draft.scenes.find(s=>s.key===shot.sceneKey),lines=productionLines(source.text).filter(l=>l.end>scene.start&&l.start<scene.end),d=dialog(w,'调整对应原文',{id:'production-range-dialog',wide:true});d.body.append(node('p','选择本镜对应的连续原文。台词内容不会自动改写；调整后请检查覆盖和声音来源。'));const start=node('select',null,{id:'production-shot-range-start','aria-label':'原文起始行'}),end=node('select',null,{id:'production-shot-range-end','aria-label':'原文结束行'});for(const line of lines){start.append(opt(String(line.start),(line.index+1)+' · '+line.text));end.append(opt(String(line.end),(line.index+1)+' · '+line.text));}if(![...start.options].some(o=>o.value===String(shot.start)))start.append(opt(String(shot.start),'保留当前原文起点'));if(![...end.options].some(o=>o.value===String(shot.end)))end.append(opt(String(shot.end),'保留当前原文终点'));start.value=String(shot.start);end.value=String(shot.end);d.body.append(start,end,node('pre',excerpt(source,scene.start,scene.end),{class:'production-source-text'}));d.foot.append(button(w,'取消',()=>d.close()),button(w,'使用这段原文',async()=>{if(Number(start.value)>=Number(end.value))throw Error('结束位置需要在开始位置之后。');edit(w,data=>{const s=shotOf(data,shot.key);s.start=Number(start.value);s.end=Number(end.value);});await d.close();render(w);},{id:'production-range-confirm',primary:true}));}
  function renderEntities(w,body){const draft=w.buffer.value.draft;const toolbar=node('div',null,{class:'production-section-toolbar'});toolbar.append(node('h2',prep?'定妆定景':'人物与地点'));if(prep)toolbar.append(button(w,'拍摄清单',()=>prep.openSheet(w,[...w.selected]),{id:'production-prep-sheet'}));toolbar.append(button(w,'＋ 从剧本添加人物或地点',()=>entityDialog(w),{id:'production-add-entity',mutate:true}));body.append(toolbar);if(prep)body.append(node('p','给人物和地点各选一张图，引用它们的镜头会自动沿用。要换造型，可以只改一镜。',{class:'production-help'}));const grid=node('div',null,{class:'production-entity-grid'}),voiceGrid=node('div',null,{class:'production-entity-grid'});
    for(const entity of draft.entities.filter(e=>e.sourceKey===w.sourceKey).sort((a,b)=>Number(b.kind==='Character')-Number(a.kind==='Character'))){const card=node('section',null,{class:'production-entity-card','data-entity-key':entity.key}),heading=node('div',null,{class:'production-entity-heading'});heading.append(node('span',entity.kind==='Character'?'♙':entity.kind==='Location'?'⌂':'♫',{class:'production-entity-icon'}),node('h2',entity.name),node('small',labels[entity.kind]??'身份'));card.append(heading);if(entity.kind!=='VoiceProfile')prep?.entityCard(w,entity,card);const detail=prep?node('details',null,{class:'visual-prep-identity'}):card;if(prep){detail.append(node('summary',entity.kind==='VoiceProfile'?'编辑声音资料':'编辑剧本称呼与来源'));card.append(detail);}const change=(key,value)=>edit(w,d=>d.entities.find(e=>e.key===entity.key)[key]=value);
      field(w,detail,'剧本称呼',entity.name,v=>{change('name',v);heading.querySelector('h2').textContent=v;},{id:'production-entity-name-'+entity.key,rows:1});field(w,detail,'本稿别名（用顿号分隔）',entity.aliases.join('、'),v=>change('aliases',v.split(/[、,，]/).map(s=>s.trim()).filter(Boolean)),{id:'production-aliases-'+entity.key,rows:1});
      const parent=draft.entities.find(e=>e.key===entity.parentKey),references=w.catalog.references.filter(r=>r.kind===entity.kind&&(entity.kind!=='VoiceProfile'||r.parentId===(parent?.reference?.objectId??null))),presentations=references.map(productionReferencePresentation),choices=[['','建立独立身份，保留这份剧本的来源'],...presentations.map((r,i)=>[String(i),r.label])],selected=references.findIndex(r=>r.objectId===entity.reference?.objectId&&r.revisionId===entity.reference?.revisionId);
      const referenceSelect=field(w,detail,'关联'+labels[entity.kind]+'资料的版本',selected<0?'':String(selected),value=>{const reference=value===''?null:((r)=>({objectId:r.objectId,revisionId:r.revisionId,contentHash:r.contentHash}))(references[Number(value)]);setDraft(w,mapProductionIdentity(w.buffer.value.draft,entity.key,reference));if(entity.kind==='Character')notify('人物关联已更新，对应声音将按新人物重新建立或选择。');},{id:'production-entity-reference-'+entity.key,options:choices});
      if(entity.kind==='VoiceProfile')field(w,detail,'属于哪位人物',entity.parentKey??'',v=>change('parentKey',v||null),{id:'production-voice-parent-'+entity.key,options:[['','旁白或独立声音'],...draft.entities.filter(e=>e.kind==='Character'&&e.sourceKey===entity.sourceKey).map(e=>[e.key,e.name])]});
      const referenceView=node('details');referenceView.append(node('summary','查看关联资料'));const referenceText=node('pre',presentations[selected]?.text??'尚未关联已有资料，将独立保存此身份。',{class:'production-source-text'});referenceView.append(referenceText);detail.append(node('p','在这里核对剧本中的称呼与别名；已关联资料保留原版本。',{class:'production-help'}),referenceView);referenceSelect.addEventListener('change',()=>referenceText.textContent=referenceSelect.value===''?'尚未关联已有资料，将独立保存此身份。':presentations[Number(referenceSelect.value)].text);const source=w.sources.find(s=>s.key===entity.sourceKey);detail.append(node('p','来源 · '+sourceName(w,entity.sourceKey),{class:'production-help'}),node('blockquote',excerpt(source,entity.start,entity.end),{class:'production-entity-source'}));(prep&&entity.kind==='VoiceProfile'?voiceGrid:grid).append(card);
    }if(!grid.children.length)grid.append(node('p','所选剧本没有识别到明确人物或地点。可以从镜头中的原文确认后再补充身份。'));body.append(grid);if(voiceGrid.children.length){const voices=node('details',null,{class:'visual-prep-voices'});voices.append(node('summary','声音身份 · '+voiceGrid.children.length),voiceGrid);body.append(voices);}
  }
  async function renameDialog(w){const d=dialog(w,'制作方案名称',{id:'production-name-dialog'}),input=node('input',null,{id:'production-name',value:w.buffer.value.draft.title,maxlength:'120','aria-label':'方案名称'});d.body.append(input);d.foot.append(button(w,'取消',()=>d.close()),button(w,'确定',async()=>{if(!input.value.trim())throw Error('请填写方案名称。');edit(w,draft=>draft.title=input.value.trim());await d.close();render(w);},{id:'production-name-confirm',primary:true}));input.select();}
  async function cueSourceDialog(w,shot,cue){const source=w.sources.find(s=>s.key===shot.sourceKey),text=excerpt(source,shot.start,shot.end),d=dialog(w,'选择原文台词',{id:'production-cue-source-dialog',wide:true}),area=node('textarea',null,{id:'production-cue-source-text',rows:'8','aria-label':'在原文里选台词'});area.value=text;area.readOnly=true;d.body.append(node('p','选中角色说出口的话，通常不包括人物名、冒号和表演说明。同一句话出现多次时，选中要用的那一处。'),area);d.foot.append(button(w,'取消',()=>d.close()),button(w,'使用选中台词',async()=>{if(area.selectionEnd<=area.selectionStart)throw Error('请先在原文中选中一段台词。');const start=shot.start+codepoints(text.slice(0,area.selectionStart)).length,end=shot.start+codepoints(text.slice(0,area.selectionEnd)).length;edit(w,draft=>{const target=shotOf(draft,shot.key).cues.find(c=>c.key===cue.key);Object.assign(target,{start,end,text:excerpt(source,start,end)});});await d.close();render(w);},{id:'production-cue-source-confirm',primary:true}));}
  async function entityDialog(w){const draft=w.buffer.value.draft,source=w.sources.find(s=>s.key===w.sourceKey),range=draft.sources.find(s=>s.key===w.sourceKey);if(!source)return;const d=dialog(w,'从原文补充身份',{id:'production-entity-dialog',wide:true});d.body.append(node('p','明确选择来源原文后登记人物、地点或声音，不会按同名自动合并。'));const kind=node('select',null,{id:'production-entity-kind','aria-label':'身份类型'});for(const k of ['Character','Location','VoiceProfile'])kind.append(opt(k,labels[k]));const name=node('input',null,{id:'production-entity-new-name','aria-label':'身份名称',placeholder:'人物、地点或声音名称'}),parent=node('select',null,{id:'production-entity-parent','aria-label':'声音对应人物'});parent.append(opt('','旁白或独立声音'));for(const e of draft.entities.filter(e=>e.kind==='Character'&&e.sourceKey===w.sourceKey))parent.append(opt(e.key,e.name));parent.hidden=true;kind.onchange=()=>parent.hidden=kind.value!=='VoiceProfile';const line=node('select',null,{id:'production-entity-source-line','aria-label':'身份依据所在原文'});for(const l of productionLines(source.text).filter(l=>l.end>range.start&&l.start<range.end&&l.text.trim()))line.append(opt(String(l.index),(l.index+1)+' · '+l.text));d.body.append(kind,name,parent,line);d.foot.append(button(w,'取消',()=>d.close()),button(w,'补充身份',async()=>{if(!name.value.trim())throw Error('请填写身份名称。');const original=productionLines(source.text)[Number(line.value)];if(!original)throw Error('请明确选择原文依据。');let index=1;while(draft.entities.some(e=>e.key==='manual-identity-'+index))index++;edit(w,data=>data.entities.push({key:'manual-identity-'+index,kind:kind.value,name:name.value.trim(),aliases:[],parentKey:kind.value==='VoiceProfile'?(parent.value||null):null,sourceKey:w.sourceKey,start:Math.max(original.start,range.start),end:Math.min(original.end,range.end),reference:null}));await d.close();render(w);},{id:'production-entity-confirm',primary:true}));}
  async function inspect(w,show=false){if(!w.buffer.value)return;const at=w.buffer.serial,result=await invoke('inspectProduction',{projectId:w.projectId,draft:copy(w.buffer.value.draft),...(w.buffer.value.previewHash?{previewHash:w.buffer.value.previewHash}:{})});if(!w.buffer.inspected(result.inspection,at))return;if(result.previewHash)w.buffer.value.previewHash=result.previewHash;if(active(w)){if(show){w.tab='checks';render(w);}else updateStatus(w);if(!w.focus)notify(result.inspection.ok?'剧本与分镜检查完成，请核对提醒后独立审阅。':'检查发现需要修改的内容，已按原文位置列出。',!result.inspection.ok);}return result.inspection;}
  function renderChecks(w,body){const v=w.buffer.value,draft=v.draft,inspection=v.inspection,toolbar=node('div',null,{class:'production-section-toolbar'});toolbar.append(node('h2','剧本与分镜'),button(w,'重新检查',()=>inspect(w,true),{id:'production-reinspect',primary:true}));body.append(toolbar,node('p','检查有没有漏拍的原文、对错位置的台词，以及人物和场次是否对应。检查不会替你批准或正式采用。',{class:'production-help'}));
    if(!inspection){body.append(node('div','内容已有变化，检查结果需要更新。',{class:'production-check-summary'}));return;}const errors=inspection.issues.filter(i=>i.severity==='error'),warnings=inspection.issues.filter(i=>i.severity==='warning');body.append(node('div',(errors.length?errors.length+' 项需要修改':'没有发现阻止保存的问题')+' · '+warnings.length+' 项提醒',{class:'production-check-summary'+(errors.length?' needs-attention':'')}));
    const statsRows=inspection.coverage?.sources??[],capacityCards=[];
    for(const stats of statsRows){const over=stats.shots>100||stats.cues>100||stats.requirements>100,card=node('section',null,{class:'production-capacity'});card.append(node('h3',sourceName(w,stats.sourceKey)+(over?'：这次要整理的内容太多':'：这次要整理的内容')));const counts=node('ul');for(const [label,count,unit]of [['镜头',stats.shots,'个'],['声音',stats.cues,'项'],['待制作素材',stats.requirements,'项']])counts.append(node('li',label+' '+count+unit+'（最多100）'+(count>100?' · 超出'+(count-100)+unit:''),{class:count>100?'is-over':''}));card.append(counts,node('p','素材是待制作的图片、视频或声音项目；一个镜头可能需要多项素材。'));
      if(over){card.append(node('p','可只选一集或一段剧本重新整理，也可先合并能合并的相邻镜头。合镜不一定减少声音和素材，请再检查各项数量。'));const actions=node('div',null,{class:'production-issue-actions'});actions.append(button(w,'重选剧本或片段',()=>sourceDialog(w,false,draft.sources),{className:'production-capacity-range'}),button(w,'查看镜头清单',()=>{w.tab='shots';w.sourceKey=stats.sourceKey;render(w);},{className:'production-capacity-shots'}));card.append(actions);}capacityCards.push(card);}
    for(const [i,issue] of inspection.issues.entries()){if(issue.code==='PLAN_ITEM_LIMIT'&&statsRows.some(s=>s.sourceKey===issue.sourceKey))continue;const source=w.sources.find(s=>s.key===issue.sourceKey),message=productionCheckMessage(issue,source,w.episodes,inspection.issues),card=node('section',null,{class:'production-issue','data-issue-index':i}),title=node('h3',message.title);card.append(title);if(message.explanation)card.append(node('p',message.explanation,{class:'production-issue-explanation'}));const actions=node('div',null,{class:'production-issue-actions'});if(source){const line=productionLines(source.text).find(l=>l.end>issue.start);card.append(node('small',sourceName(w,issue.sourceKey)+' · '+(source.versionName??'所选保存稿')+' · '+(source.episodeId?episodeName(w,source.episodeId):'不分集')+(line?' · 第'+(line.index+1)+'行':'')));if(Number.isInteger(issue.start)&&Number.isInteger(issue.end))card.append(node('blockquote',excerpt(source,issue.start,issue.end)));
        const context={projectId:w.projectId,documentId:source.documentId,branchId:source.branchId,revisionId:source.revisionId,start:issue.start,end:issue.end,returnTo:{routeId:w.routeId,handoffId:v.id??null,version:v.version??null,sourceKey:source.key,sourceSignature:w.buffer.sourceSignature}};
        actions.append(button(w,issue.severity==='error'?'查看出错原文':'查看这段原文',()=>onOpenSource(context),{className:'production-issue-source'}));
        if(['EPISODE_BOUNDARY_MISMATCH','PLAN_ITEM_LIMIT','SOURCE_COVERAGE_GAP','SOURCE_IDENTITY_MISMATCH'].includes(issue.code))actions.append(button(w,'重选剧本或片段',()=>sourceDialog(w,false,draft.sources),{className:'production-issue-range'}));
        if(issue.code==='EPISODE_BOUNDARY_MISMATCH')actions.append(button(w,w.episodes?.length?'更改所在分集':'建立分集',()=>onOrganizeSource({...context,createEpisode:!w.episodes?.length}),{mutate:true,permission:w.episodes?.length?'organize':'createWriting',className:'production-issue-organize'}));
      }const shot=draft.shots.find(s=>s.key===issue.shotKey)??draft.shots.find(s=>s.sourceKey===issue.sourceKey&&s.start<issue.end&&s.end>issue.start);if(shot)actions.append(button(w,'修改这一镜',()=>{w.tab='shots';w.sourceKey=shot.sourceKey;w.expanded.add(shot.key);(w.openShotEdits??=new Set()).add(shot.key);render(w);const row=[...w.root.querySelectorAll('[data-shot-detail]')].find(n=>n.dataset.shotDetail===shot.key);row?.scrollIntoView({block:'start'});row?.querySelector('textarea')?.focus({preventScroll:true});},{className:'production-issue-edit'}));card.append(actions);body.append(card);}
    body.append(...capacityCards);
    if(draft.adaptations.length){const section=node('section',null,{class:'production-adaptation-list'});section.append(node('h3','已说明的改编'));for(const a of draft.adaptations)section.append(node('p',sourceName(w,a.sourceKey)+'：'+a.reason));body.append(section);}
    if(v.id){const next=node('section',null,{class:'production-readiness'});next.append(node('h3','交给下一步制作'),node('p','在这里安排每一镜要拍什么、听到什么。保存后可以继续准备图片、视频和声音。'));const links=node('div',null,{class:'production-toolbar'});for(const [path,title] of [['/images','图片制作'],['/videos','视频制作'],['/audio','声音制作']])links.append(node('a',title+' ↗',{class:'btn btn-sm btn-secondary',href:path+'?projectId='+encodeURIComponent(w.projectId)}));next.append(links);body.append(next);}
  }
  async function save(w){
    if(w.busy||w.buffer.pending||!w.buffer.value||composing)return;
    w.busy=true;updateStatus(w);
    let needsFocus=null;
    try{
      const inspection=await inspect(w);
      if(!inspection)return;
      const v=w.buffer.value;
      if(!inspection.ok){
        const errors=inspection.issues.filter(i=>i.severity==='error');
        if(w.focus&&errors.length&&errors.every(i=>i.code==='ADAPTATION_REASON_REQUIRED')){
          const shot=shotOf(v.draft,errors[0].shotKey);
          w.focus={key:shot.key,mode:'shots',adaptation:true};
          w.sourceKey=shot.sourceKey;placeShot(w,shot.key);
          needsFocus='production-adaptation-'+shot.key;
        }else if(w.focus&&v.draft.shots.some(s=>s.cues.some(c=>!c.instruction.trim()))){
          const shot=v.draft.shots.find(s=>s.cues.some(c=>!c.instruction.trim()));
          w.focus={key:shot.key,mode:'sound'};w.sourceKey=shot.sourceKey;placeShot(w,shot.key);
          needsFocus='production-cue-instruction-'+shot.cues.find(c=>!c.instruction.trim()).key;
          notify('写下想听到的声音，或撤回刚添加的这一条。',true);
        }else w.tab='checks';
        render(w);return;
      }
      const quick=w.focus&&shotRevisionTitle(w.seed,v.draft);
      const reason=v.id?quick||await ask(w,'保存新的制作版本','已保存版本与独立审阅都会保留。请简要说明本次调整。',{confirm:'保存新版本',reason:true}):null;
      if(v.id&&!reason)return;
      const input={projectId:w.projectId,commandId:client.uid(),draft:copy(v.draft),...(v.id?{handoffId:v.id,expectedVersion:v.version,reason}:{previewHash:v.previewHash})},pending=w.buffer.freeze(v.id?'reviseProduction':'saveProduction',input);client.put('production-request/'+w.projectId,{commandId:input.commandId});await sendPending(w,pending);
    }finally{
      w.busy=false;
      if(w.buffer.pending&&w.focus)render(w);
      updateStatus(w);
      if(needsFocus&&active(w))document.getElementById(needsFocus)?.focus();
    }
  }
  function requestIdentity(w){return productionRequestIdentity({pending:w.buffer.pending,request:client.get('production-request/'+w.projectId),cancellation:client.get('production-cancel/'+w.projectId),operations:w.catalog.operations},commandId=>client.get('production-cancel/'+w.projectId+'/'+commandId));}
  async function sendPending(w,pending){let result;try{result=await invoke(pending.method,copy(pending.input));}catch(e){if(e.code&&!['CONNECTION_UNCERTAIN','SESSION_EXPIRED','FORBIDDEN','INVALID_MEMBER_SESSION'].includes(e.code)){const outcome=await invoke('readProductionOperation',{projectId:w.projectId,commandId:pending.input.commandId}).catch(()=>null);if(outcome?.status==='absent')notAccepted(w,pending.input.commandId);if(outcome?.status==='complete'){await acknowledge(w,outcome.result,pending.input.commandId);return;}if(outcome?.status==='cancelled'){await cancelled(w,outcome);return;}}throw e;}await acknowledge(w,result,pending.input.commandId);}
  async function acknowledge(w,result,commandId){if(w.buffer.pending&&w.buffer.pending.input.commandId!==commandId)throw Error('请先核对上次是否保存成功。你的修改还在。');const snapshot=await invoke('readProduction',{projectId:w.projectId,handoffId:result.handoffId,version:result.version});w.buffer.acknowledge(snapshot);w.sources=enrichSources(w,snapshot.sources??w.sources);w.seed=copy(snapshot.draft);if(!snapshot.draft.sources.some(s=>s.key===w.sourceKey))w.sourceKey=snapshot.draft.sources[0]?.key??null;const keys=new Set(snapshot.draft.shots.map(s=>s.key));w.expanded=new Set([...w.expanded].filter(key=>keys.has(key)));w.selected=new Set([...w.selected].filter(key=>keys.has(key)));w.released=[];clearProductionRequest(client,w.projectId,commandId);const routeId=w.routeId,listing=await invoke('readProductionState',catalogScope(w));if(routeId===w.routeId)w.catalog=listing;if(active(w)){placeShot(w,w.lastShotKey);render(w);notify('分镜已保存。');}onSaved({projectId:w.projectId,...result});}
  function notAccepted(w,commandId){if(w.buffer.pending&&w.buffer.pending.input.commandId!==commandId)throw Error('这页又保存过了，请重新核对。');w.buffer.clearPending();clearProductionRequest(client,w.projectId,commandId);w.catalog.operations=(w.catalog.operations??[]).filter(r=>r.commandId!==commandId);if(active(w)){render(w);notify('已确认上次保存未被接收。当前内容保留，可以继续编辑后重新保存。');}}
  async function reconcile(w){if(w.busy)return;const pending=w.buffer.pending,{commandId,cancellation}=requestIdentity(w);if(!commandId)return;if(!pending&&w.buffer.dirty&&w.recoveryRequestId!==commandId)throw Error('本页还有未保存修改，请先保存或保留后再查看其他待核对请求。');w.busy=true;updateStatus(w);try{const result=await invoke('readProductionOperation',{projectId:w.projectId,commandId});if(result.status==='absent'){notAccepted(w,commandId);return;}if(result.status==='complete'){await acknowledge(w,result.result,commandId);return;}if(result.status==='cancelled'){await cancelled(w,result);return;}if(cancellation){await preservePendingDraft(w,result);const stopped=await invoke('cancelProduction',cancellation);await cancelled(w,{...result,result:stopped});return;}if(pending){await sendPending(w,pending);return;}if(result.input&&result.status==='pending'){const method=result.input.expectedVersion!==undefined?'reviseProduction':'saveProduction',frozen=w.buffer.freeze(method,{projectId:w.projectId,...result.input});await sendPending(w,frozen);return;}notify('上次保存仍在核对中，请稍后再次核对。');}finally{w.busy=false;updateStatus(w);}}
  async function preservePendingDraft(w,outcome,force=false){const input=outcome.input;if(!input?.draft)return;if(!force&&w.buffer.dirty){if(w.buffer.pending?.input.commandId===input.commandId)w.recoveryRequestId=input.commandId;return;}const base=input.handoffId?await invoke('readProduction',{projectId:w.projectId,handoffId:input.handoffId,version:input.expectedVersion}):{};install(w,{...base,draft:input.draft,previewHash:input.previewHash},true);w.recoveryRequestId=input.commandId;}
  async function cancelled(w,outcome){const commandId=outcome.input?.commandId??outcome.result?.requestId;if(!commandId||outcome.result?.requestId&&outcome.result.requestId!==commandId||w.buffer.pending&&w.buffer.pending.input.commandId!==commandId)throw Error('还没确认这次操作是否已停止。请再核对一次，手上的修改还在。');await preservePendingDraft(w,outcome);w.buffer.clearPending();clearProductionRequest(client,w.projectId,commandId);const routeId=w.routeId,catalog=await invoke('readProductionState',catalogScope(w));if(routeId===w.routeId)w.catalog=catalog;if(active(w)){render(w);notify('已停止这次保存。已保存的内容和本页修改都还在，需要时可以重新保存。');}}
  async function stopPending(w){if(w.busy)return;const {commandId:requestId,cancellation}=requestIdentity(w);if(cancellation)return reconcile(w);if(!requestId)return;if(!await ask(w,'停止这次保存，保留已有内容','只停止这次还没完成的保存。已保存的镜头、声音、资料、其他页面的新稿和本页修改都会保留。再点「保存」会开始一次新的保存。',{confirm:'停止这次保存'}))return;w.busy=true;updateStatus(w);try{const outcome=await invoke('readProductionOperation',{projectId:w.projectId,commandId:requestId});if(outcome.status==='absent'){notAccepted(w,requestId);return;}if(outcome.status==='complete'){if(!w.buffer.pending&&w.buffer.dirty)throw Error('这次保存已经完成。本页还有未保存修改，请先保留它们再打开结果。');await acknowledge(w,outcome.result,requestId);notify('保存已完成，已打开刚保存的版本。');return;}if(outcome.status==='cancelled'){await cancelled(w,outcome);return;}await preservePendingDraft(w,outcome);const input={projectId:w.projectId,commandId:client.uid(),requestId,reason:'创作者明确停止本次制作保存续办，保留已登记结果与本页编辑'};client.put('production-cancel/'+w.projectId+'/'+requestId,input);client.put('production-cancel/'+w.projectId,input);const result=await invoke('cancelProduction',input);await cancelled(w,{...outcome,result});}finally{w.busy=false;updateStatus(w);}}
  function historyDialog(w){const d=dialog(w,'分镜的历史版本',{id:'production-history-dialog'}),v=w.buffer.value;if(!v?.id)d.body.append(node('p','保存制作方案后，可以在这里查看每一版。'));else for(const item of [...(v.history??[])].reverse()){const row=node('div',null,{class:'production-history-row'});row.append(node('strong','第 '+item.version+' 版'),node('p',item.reason||'首次整理保存'),button(w,item.version===v.version?'正在查看':'查看这一版',async()=>{await d.close();await openSaved(w,v.id,item.version);},{className:'production-open-version'}));d.body.append(row);}if(w.catalog.stoppedOperations?.length){d.body.append(node('h3','已停止的保存'));for(const stopped of w.catalog.stoppedOperations){const row=node('div',null,{class:'production-history-row'});row.append(node('strong',stopped.title),node('p','已登记结果保留。取回编辑只供查看与修改，需要继续时再明确保存。'),button(w,'取回未完成编辑',async()=>{await d.close();if(!await canReplace(w))return;const outcome=await invoke('readProductionOperation',{projectId:w.projectId,commandId:stopped.commandId});if(outcome.status!=='cancelled')throw Error('这项操作的状态已改变，请重新读取后核对。');await preservePendingDraft(w,outcome,true);if(active(w)){render(w);notify('已取回停止前的编辑内容。请核对后再明确保存。');}},{className:'production-restore-stopped'}));d.body.append(row);}}}
  async function logDialog(w){const d=dialog(w,'工程日志',{id:'production-log-dialog',wide:true});d.body.append(node('p','这里只显示操作进度和查询编号，不包含密钥或剧本正文。',{class:'production-help'}));const log=node('pre','正在读取…',{id:'production-log-content',class:'production-log-content'});d.body.append(log);try{const result=await invoke('readProductionLog',{projectId:w.projectId,...(w.buffer.value?.id?{handoffId:w.buffer.value.id}:{})});if(!d.element.isConnected)return;log.textContent=result.entries.length?result.entries.map(e=>[e.action,e.status,e.version===undefined?null:'version '+e.version,e.requestId?'request '+e.requestId:null,e.planId?'plan '+e.planId:null,e.code?'code '+e.code:null].filter(Boolean).join(' · ')).join('\n'):'暂无工程记录。';}catch{log.textContent='暂时无法读取日志，请关闭后重试。';}}
  function planReadable(plan){return productionPlanText(plan.proposal);}
  function reviewList(w){const v=w.buffer.value;if(!v?.id||w.buffer.dirty)throw Error('请先保存修改，再审阅这版分镜。');const d=dialog(w,'审阅与采用',{id:'production-review-list',wide:true});d.body.append(node('p','批准表示你已审阅这份镜头与声音稿。正式采用单独确认，自动选用或保存都不会替你做出决定。'));for(const plan of v.plans??[]){const card=node('section',null,{class:'production-review-card'}),approved=(plan.review??[]).some(r=>r.action==='approveRevision'||r.type==='approveRevision'),adopted=plan.state.selection===plan.revisionId;card.append(node('h3',plan.name??v.title),node('span',adopted?'已正式采用':approved?'已批准，尚未采用':'尚未独立审阅',{class:'production-tag'}));const text=node('details');text.append(node('summary','查看分镜和声音'),node('pre',planReadable(plan),{class:'production-source-text'}));card.append(text);const actions=node('div',null,{class:'production-toolbar'});for(const [action,label] of [['approveRevision','批准这份方案'],['adoptRevision','正式采用']])actions.append(button(w,label,async()=>{await d.close();await prepareReview(w,plan,action);},{mutate:true,permission:action,className:action==='approveRevision'?'production-approve':'production-adopt'}));card.append(actions);d.body.append(card);}}
  async function prepareReview(w,plan,action){if(w.pendingReview)throw Error('请先核对上一次审阅结果。');const input={projectId:w.projectId,objectId:plan.objectId,revisionId:plan.revisionId,expectedSelection:plan.state.selectionVersion,commandId:client.uid(),reason:'创作者在统一工作台核对镜头与声音准确版本，并保留当时准确来源',action,baseline:'retain'},result=await invoke('prepareReview',input);let exactProposal;try{exactProposal=readProductionReview(result.view,input);}catch(error){await invoke('answerReview',{reviewId:result.reviewId,answer:''}).catch(()=>{});throw error;}const title=action==='approveRevision'?'批准这份方案':'正式采用',d=dialog(w,title,{id:'production-review-dialog',wide:true});let accepted=false,answered=false;d.body.append(node('p',plan.name??w.buffer.value.title),node('p',action==='approveRevision'?'请确认已看过这版分镜和声音。正式采用仍需另行确认。':'后续制作将以这版分镜为准，其他版本仍会保留。'),node('p','审阅时沿用排分镜时的剧本和人物等资料。即使后来采用了新版，也不会替换这里的原稿。',{class:'production-help'}),node('pre',productionPlanText(exactProposal),{class:'production-source-text'}));
    d.onClose(async()=>{if(answered)return;answered=true;try{await invoke('answerReview',{reviewId:result.reviewId,answer:''});}catch(e){if(e.code!=='REVIEW_DECLINED')throw e;}});
    d.foot.append(button(w,'取消',()=>d.close(),{id:'production-review-cancel'}),button(w,'确认'+title,async()=>{if(accepted)return;accepted=true;for(const b of d.element.querySelectorAll('button'))b.disabled=true;w.pendingReview=input;client.put('production-review/'+w.projectId,{projectId:input.projectId,objectId:input.objectId,revisionId:input.revisionId,commandId:input.commandId});try{answered=true;await invoke('answerReview',{reviewId:result.reviewId,answer:result.challenge});w.pendingReview=null;client.put('production-review/'+w.projectId,null);await d.close();const fresh=await invoke('readProduction',{projectId:w.projectId,handoffId:w.buffer.value.id,version:w.buffer.value.version});w.buffer.replace(fresh);if(active(w)){render(w);notify(title+'已记录。');}}catch(e){await d.close();throw e;}},{id:'production-review-confirm',primary:true}));}
  async function enterFromMap({projectId,routeId,cut,shotKey,entityKey,cueKey,stage='shots',source,title,makePreview=false}){
    const w=current,epoch=scopeEpoch,valid=()=>active(w)&&scopeEpoch===epoch&&w.routeId===routeId;
    if(!w||w.projectId!==projectId||!valid())return false;
    if(w.loading)await w.loading;
    if(!valid())return false;
    if(source){
      if(!permission(w))throw Error('当前只能查看分镜。');
      if(!await canReplace(w)||!valid())return false;
      const serial=w.buffer.serial;
      w.busy=true;updateStatus(w);
      try{
        const result=await invoke('previewProduction',{projectId,title,sources:[source]});
        if(!valid()||serial!==w.buffer.serial)return false;
        install(w,result,true);
        shotKey=result.draft.shots[0]?.key;
      }finally{w.busy=false;updateStatus(w);}
    }else if(cut?.id&&(w.buffer.value?.id!==cut.id||w.buffer.value?.version!==cut.version)){
      await openSaved(w,cut.id,cut.version);
      if(!valid()||w.buffer.value?.id!==cut.id||w.buffer.value?.version!==cut.version)return false;
    }else if(cut&&!cut.id&&cut!==w.buffer.value){
      throw Error('这份分镜刚刚有了变化，已保留当前修改。');
    }
    const v=w.buffer.value;
    if(!v)return false;
    const shot=v.draft.shots.find(s=>s.key===shotKey);
    const entity=v.draft.entities.find(e=>e.key===entityKey);
    if((shotKey&&!shot)||(entityKey&&!entity))throw Error('这里有了新改动，你之前写的还在。请从「作品首页」重新打开。');
    if(!makePreview&&shot&&['shots','sound'].includes(stage)){showShot(w,shot,stage,cueKey);return true;}
    w.focus=null;
    w.tab=stage==='entities'?'entities':stage==='media'?'media':'shots';
    w.sourceKey=shot?.sourceKey??entity?.sourceKey??w.sourceKey;
    if(shot){
      placeShot(w,shot.key);
      w.expanded.add(shot.key);
      (w.openShotEdits??=new Set()).add(shot.key);
    }
    render(w);
    const target=entity?document.getElementById('production-entity-name-'+entity.key)
      :shot?stage==='sound'?document.getElementById('production-cue-instruction-'+(cueKey??shot.cues[0]?.key))
          ??[...w.root.querySelectorAll('[data-shot-detail]')].find(n=>n.dataset.shotDetail===shot.key)?.querySelector('.production-add-cue')
        :document.getElementById('production-description-'+shot.key):null;
    if(target&&w.root.contains(target)){
      const disclosure=target.closest('details');if(disclosure)disclosure.open=true;
      target.focus({preventScroll:true});target.scrollIntoView({block:'center'});
    }
    if(makePreview)await makeTake(w,v.draft.shots.filter(s=>s.sourceKey===w.sourceKey).map(s=>s.key),'preview');
    return true;
  }
  return {
    enterFromMap,get composing(){return composing;},
    filmSnapshot(projectId,routeId){
      const key=placeKey(projectId,routeId),w=workspaces.get(key),saved=client.get(key);
      const value=w&&(w.buffer.dirty||w.buffer.pending||active(w)&&!historical(w))?w.buffer.value:null;
      return {value,dirty:Boolean(value&&w.buffer.dirty),handoffId:value?.id??saved?.handoffId,
        shotKey:value?w.lastShotKey:null,shotIdFor,storedShot:v=>storedShot(v,saved)};
    },
    createFilmReel(root,value,projectId){
      const desk=createShotDesk(invoke,root);
      return {close:desk.close,frame(plate,badge,shot,index,mode,requirement){
        let rows=shotMediaRows(value,shot,projectId);
        if(requirement)rows=rows.filter(r=>r.scope.requirementId===requirement);
        desk.cover(plate,badge,rows,index+1,mode);
      },rows:shot=>shotMediaRows(value,shot,projectId)};
    },
    async mount(next,root){
      view=next;
      const epoch=++mountEpoch,w=workspace(next.position.projectId,next.position.routeId??undefined);
      if(current!==w){
        scopeEpoch++;
        if(current){
          current.desk?.close();current.desk=null;media?.unmount();generation.unmount();composing=false;
          for(const d of dialogs)d.dispatchEvent(new Event('cancel',{cancelable:true}));
        }
      }
      current=w;w.actions=next.catalog.actions??[];w.episodes=next.catalog.episodes??[];if(!w.root)w.root=node('section',null,{class:'production-workspace',id:'studio-production','aria-label':'镜头与声音制作'});if(root.firstElementChild!==w.root)root.replaceChildren(w.root);if(!w.loaded){render(w);await(w.loading??loadCatalog(w));if(epoch!==mountEpoch)return;}else render(w);await generation.mount(w);if(epoch!==mountEpoch)return;const review=client.get('production-review/'+w.projectId);if(review){try{const outcome=await invoke('reviewOutcome',review);client.put('production-review/'+w.projectId,null);w.pendingReview=null;if(active(w))notify(outcome.applied?'已核对上次审阅，它已记录。':'上次的审阅结果没有保存。请再看一遍这版分镜，然后确认。');}catch{if(active(w))notify('上次审阅结果尚待核对，请重新读取。',true);}}},
    async openCreationSources({projectId,routeId,planId}){const w=workspace(projectId,routeId),opened=scopeEpoch,currentScope=()=>active(w)&&w.routeId===routeId&&scopeEpoch===opened;if(!currentScope())return false;if(w.loading)await w.loading;if(!currentScope())return false;const result=await invoke('readScreenplayOutput',{projectId,...(routeId===undefined?{}:{routeId}),planId});if(!currentScope())return false;const presets=result.outputs.filter(o=>o.status==='available').map(o=>({objectId:o.reference.objectId,revisionId:o.reference.revisionId,planId:result.planId,bindingId:o.taskSelection.bindingId}));if(!presets.length)throw Error('这份创作安排还没有可交接的已选用剧本。');return sourceDialog(w,false,presets);},
    async focusChecks(context){const {projectId,handoffId,version,sourceKey}=context,w=workspace(projectId,context.routeId);try{if(handoffId&&(w.buffer.value?.id!==handoffId||w.buffer.value?.version!==version))await openSaved(w,handoffId,version);if(!w.buffer.matchesSource(context)){notify('原检查使用的方案已被替换或不在本页。原文和本页修改都已保留，请选择要继续检查的方案。',true);return false;}w.tab='checks';if(sourceKey)w.sourceKey=sourceKey;if(active(w))render(w);return true;}catch(e){notify(failText(e),true);return false;}},
    unmount(){if(current){current.desk?.close();current.desk=null;media?.unmount();}generation.unmount();mountEpoch++;scopeEpoch++;current=null;composing=false;for(const d of dialogs){d.dispatchEvent(new Event('cancel',{cancelable:true}));}},
    async focusSaved({projectId,handoffId,version,shotIds=[],shotKeys=[],requirementId}){
      const w=current,epoch=scopeEpoch;
      if(!w||w.projectId!==projectId||!active(w))return;
      const same=()=>!handoffId||w.buffer.value?.id===handoffId&&w.buffer.value.version===version;
      if(!same())await openSaved(w,handoffId,version);
      if(!active(w)||epoch!==scopeEpoch||!same())return;
      const saved=w.buffer.value,keys=shotKeys.filter(s=>shotIds.includes(s.shotId)).map(s=>s.key);
      const shots=(saved?.draft.shots??[]).filter(s=>keys.includes(s.key));
      const shot=shots[0];
      if(shots.length===1&&shotIds.length===1){
        const row=shotMediaRows(saved,shot,projectId).find(r=>r.scope.requirementId===requirementId);
        const cue=shot.requirements.find(n=>n.key===row?.key)?.cueKey;
        showShot(w,shot,cue?'sound':'shots',cue);
        return;
      }
      w.focus=null;w.tab='shots';w.selected=new Set(shots.map(s=>s.key));w.expanded=new Set(w.selected);
      if(shot)w.sourceKey=shot.sourceKey;
      render(w);
    },
    beforeLeave(){media?.beforeLeave();if(composing)throw Error('请先完成正在输入的文字，再切换位置。');},
    get unsettled(){return [...workspaces.values()].some(w=>w.buffer.dirty||w.buffer.pending||w.pendingReview);},
    get busy(){return [...workspaces.values()].some(w=>w.busy);},
    destroy(){this.unmount();workspaces.clear();},
  };
}
