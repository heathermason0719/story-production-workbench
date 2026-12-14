import {createWorkPoll} from './studio-state.js';
// Media preparation and candidate review in the original studio. The authority
// remains the existing media service, immutable revisions and trusted review.
const copy=value=>structuredClone(value);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const mediumNames={image:'图片',video:'视频',audio:'声音'};
const cueNames={dialogue:'对白',narration:'旁白',music:'音乐',effect:'音效',ambience:'环境声'};
export function createMediaViewState(){
  let projectId=null,epoch=0,data=null;const notesByProject=new Map();
  return {enter(id){if(id!==projectId){projectId=id;epoch++;data=null;}if(!notesByProject.has(id))notesByProject.set(id,new Map());},
    begin(scope){return {projectId,epoch:++epoch,scope};},accept(ticket,value){if(ticket.projectId!==projectId||ticket.epoch!==epoch)return false;data=value;return true;},
    invalidate(){epoch++;},note(key,text){notesByProject.get(projectId)?.set(key,text);},get notes(){return notesByProject.get(projectId)??new Map();},get data(){return data;},get projectId(){return projectId;}};
}
export function createMediaIntentStore(client){
  const memory=new Map(),key=(projectId,kind)=>'studio-media-intent/'+projectId+'/'+kind;
  const get=(p,k)=>{const name=key(p,k),saved=client.get(name),cached=memory.get(name);return saved?copy(cached?.input.commandId===saved.input.commandId?{...cached,phase:saved.phase}:saved):null;};
  return {get,freeze(p,k,input){const old=get(p,k);if(old)return old;const name=key(p,k),value={input:copy(input),phase:'sending'},saved=copy(value);if(k==='start'&&input.request){saved.preparationInput=mediaPreparationInput(input.projectId,input.request);delete saved.input.request;}client.put(name,saved);if(!same(client.get(name),saved))throw Object.assign(Error('MEDIA_INTENT_STORAGE_UNAVAILABLE'),{code:'MEDIA_INTENT_STORAGE_UNAVAILABLE'});memory.set(name,value);return copy(value);},
    uncertain(p,k){const old=client.get(key(p,k));if(old)client.put(key(p,k),{...old,phase:'unknown'});},clear(p,k,id){const name=key(p,k),old=client.get(name);if(old?.input.commandId===id){client.removeIf(name,old);memory.delete(name);}}};
}
export function mediaPreparationInput(projectId,request){return copy({projectId,scopes:request.scopes.map(({planId,planRevisionId,requirementIds})=>({planId,planRevisionId,requirementIds})),medium:request.medium,configuration:request.configuration,selectionMode:request.selectionMode,maxCalls:request.maxCalls,maxConcurrent:request.maxConcurrent,externalMaterialsAllowed:request.externalMaterialsAllowed,voiceAssignments:request.voiceAssignments??[]});}
export async function mediaResumeStartInput(record,prepare){if(record.input.request)return copy(record.input);const result=await prepare(copy(record.preparationInput));if(!result.ready||result.preparationHash!==record.input.preparationHash)throw Object.assign(Error('MEDIA_PREPARATION_CHANGED'),{code:'MEDIA_PREPARATION_CHANGED'});return {...copy(record.input),request:result.request};}
export function mediaSelectableRequests(operations,{planId,planRevisionId,requirementId}){const rows=operations.flatMap(o=>o.children??[o]);return rows.filter((o,index)=>o.planId===planId&&o.planRevisionId===planRevisionId&&o.requirementIds?.includes(requirementId)&&o.status!=='stopped'&&rows.findIndex(r=>r.requestId===o.requestId)===index);}
export function acknowledgeMediaNote(notes,saved,key,reason){const text=notes.get(key)??'';if(text.trim()===reason.trim())saved.set(key,text);}
export function hasUnsentMediaNotes(notes,saved){return [...notes].some(([key,text])=>text!==(saved.get(key)??''));}
export function mediaTargetLocation(view){const target=view.catalog?.target,location=target?.materialLocation;if(!location)return null;return {...copy(location),objectId:target.objectId,revisionId:view.position.revisionId??target.revisionId??null};}
export function filterMediaRequirements(rows,{shotIds,sceneKey,medium}={}){const shots=shotIds===undefined?null:new Set(shotIds);return rows.filter(r=>(!medium||r.medium===medium)&&(!sceneKey||r.sceneKey===sceneKey)&&(!shots||(r.shotIds??[]).some(id=>shots.has(id))));}
export function mediaCandidateStatus(candidate){return [candidate.taskUsed?'本次选用':null,candidate.review==='rejected'?(candidate.adopted?'已拒用 · 原采用保留':'已拒用'):candidate.adopted?'已正式采用':candidate.review==='approved'?'已批准 · 未正式采用':'尚未审阅',candidate.exactPlan===false?'来自历史方案':null,candidate.readable===false?'文件暂不可读':null].filter(Boolean).join(' · ');}
export function mediaErrorText(error){return ({
  MEDIA_INTENT_STORAGE_UNAVAILABLE:'浏览器存储暂不可用，本次尚未提交。当前填写内容仍在，请恢复存储后重试，或取消返回。',
  CONNECTION_UNCERTAIN:'连接中断。上次操作已保留，请先核对结果，避免重复开始。',
  ACTION_NOT_ALLOWED:'当前成员没有执行这项操作的权限。已有内容仍保留。',
  FORBIDDEN:'当前成员不能继续这项操作，请核对权限后再试。',
  MEDIA_RUNTIME_UNAVAILABLE:'当前尚未配置这项生成能力。可以查看已有素材，或明确导入支持的文件。',
  MEDIA_PROFILE_UNAVAILABLE:'所选生成配置目前不可用。请核对配置；这次没有改用其他提供方。',
  MEDIA_REQUIREMENT_SCOPE:'这份素材和选中的画面或声音对不上。请回到原镜头或重新选择。',
  MEDIA_INPUT_SCOPE:'所选范围已有变化，请重新读取后明确选择。',
  MEDIA_PREPARATION_CHANGED:'设置或资料已经变了，不能沿用之前的安排。请先结束尚未开始的操作，再重新准备。原记录会保留。',
  MEDIA_USE_CONFLICT:'本次选用已被另一项操作更新。已有素材保留，请重新读取并核对。',
  SELECTION_CONFLICT:'正式采用的素材变了。请刷新后再看一遍你选的素材。',
  MEDIA_PENDING:'上次操作已有记录。请先到「制作记录」核对结果。',
  MEDIA_SELECTION_PENDING:'素材已返回，本次自动选用尚未记录。继续原操作只补齐选用，不会再次生成。',
  MEDIA_STOPPED:'这次制作已停止。已有素材与未保存意见保留。',
  INVALID_MEMBER_SESSION:'本机连接已失效。请重新打开工作台，再核对上次操作。',
}[error?.code]??'操作还没完成，你的输入和上次操作都已保留。核对结果后再试，详情可在日志里查看。');}

export function mediaPlanRequirements(plan,version,production=null){
  const proposal=version?.proposal;if(!proposal)return [];
  return proposal.requirements.map(requirement=>{const cue=requirement.targetType==='cue'?proposal.cues.find(c=>c.cueId===requirement.targetId):null,shotIds=cue?cue.shotIds:[requirement.targetId],shots=shotIds.map(id=>proposal.shots.find(s=>s.shotId===id)).filter(Boolean),savedKey=version.production?.shotKeys?.find(s=>s.shotId===shotIds[0])?.key,saved=production?.shots?.find(s=>s.key===savedKey);
    return {...requirement,shotIds,cue,sceneKey:saved?.sceneKey??null,sceneTitle:production?.scenes?.find(s=>s.key===saved?.sceneKey)?.title??'镜头清单',targetName:cue?(cueNames[cue.kind]??'声音')+' · '+(cue.source?.text??cue.instruction??requirement.description):'镜头 '+(proposal.shots.findIndex(s=>s.shotId===requirement.targetId)+1),shots};});
}
const candidateKey=c=>c?c.objectId+'/'+c.revisionId:'';
const scopeKey=s=>[s.planId,s.planRevisionId,s.requirementId].join('/');
const operationText=status=>({succeeded:'素材已返回',reserved:'准备执行',submitted:'已经提交',failed:'本项未完成',late:'迟到结果已保留',conflict:'需核对冲突',cancel_requested:'已请求停止',pending:'正在准备',running:'正在制作',complete:'素材已返回',partial:'部分已完成',unknown:'提交结果待核对',blocked:'需要处理后继续',stopped:'已停止，保留结果',absent:'尚未受理'}[status]??'状态待核对');
const node=(tag,text,attrs={})=>{const n=document.createElement(tag);if(text!==undefined&&text!==null)n.textContent=text;for(const [k,v]of Object.entries(attrs))n.setAttribute(k,String(v));return n;};
const option=(value,label)=>node('option',label,{value});
const canResumeLocal=(kind,result)=>['import','reuse'].includes(kind)&&result.status==='pending'&&!result.stopped&&result.usage?.calls===0;
const sourceLabel=c=>({generated:'模型生成',local:'本地导入',reuse:'已有素材复用'}[c.source]??'已有素材');
export function mediaProviderLabel(value){return ({'openai-images':'OpenAI 图片','openai-image':'OpenAI 图片',openai:'OpenAI',wan:'通义万相','wan-video':'通义万相视频','dashscope-wan':'通义万相视频','qwen-voice':'通义千问配音','dashscope-qwen':'通义千问配音','bailian-qwen-speech':'通义千问配音','bailian-wan':'通义万相视频','fake-image':'合成图片验收','fake-video':'合成视频验收','fake-audio':'合成声音验收'}[value]??'开始制作时选的服务商');}
function candidateProvenance(c){const m=c.manifest??{},s=m.source??{};if(c.source==='local')return [s.description,s.creator&&'作者：'+s.creator,s.origin&&'来源：'+s.origin,s.permission&&'许可：'+s.permission].filter(Boolean).join(' · ')||'已显式导入本地文件';if(c.source==='reuse')return ['从已登记素材复用',c.origin?.permission&&'许可：'+c.origin.permission,m.usage&&'用途：'+m.usage].filter(Boolean).join(' · ');const model=m.model??c.basis?.config?.model;return [mediaProviderLabel(m.provider??c.basis?.config?.provider),model&&/fake|synthetic|fixture/i.test(model)?'合成验收模型':model].filter(Boolean).join(' · ');}
function dimensions(c){const m=c.manifest??{};if(c.medium==='image')return m.width+' × '+m.height;if(c.medium==='video')return [m.width+' × '+m.height,m.fps&&m.frameCount?(m.frameCount/m.fps).toFixed(2)+' 秒':null].filter(Boolean).join(' · ');return [m.sampleRate?m.sampleRate+' Hz':null,m.sampleRate&&m.sampleFrames?(m.sampleFrames/m.sampleRate).toFixed(2)+' 秒':null].filter(Boolean).join(' · ');}
function latestUse(c,requestId){return (c.taskSelection?.uses??[]).filter(u=>(u.mediaRequestId??u.requestId)===requestId&&u.current!==false).at(-1)??null;}
function currentUses(c){return (c.taskSelection?.uses??[]).filter(u=>u.current!==false);}
// Previewing is a read. Keep the chosen viewing position independent from a
// production's actual selection, including when the material list is refreshed.
export function mediaPreview(candidates,viewed=null,target=null){
  const explicit=candidates.find(c=>candidateKey(c)===viewed);
  if(explicit)return explicit;
  if(target?.revisionId)return candidates.find(c=>candidateKey(c)===candidateKey(target))??null;
  const available=candidates.filter(c=>c.readable&&c.exactPlan!==false&&c.review!=='rejected');
  return available.find(c=>c.adopted)??available.find(c=>currentUses(c).length)??available[0]??null;
}
function issueLabel(issue){return ({EDIT_STALE_INPUTS:'部分来源尚未正式采用，或当前已采用其他版本；本次素材仍固定原输入',EDIT_MEDIA_MISSING:'素材文件暂不可读',EDIT_MEDIA_CORRUPT:'素材文件未通过完整性核验',REVISION_LOCKED:'此版本已锁定',MEDIA_INPUT_STOPPED:'原制作已停止'}[issue.code]??'这份素材还有需要核对的条件');}

export function mediaInitialProfile(configuration,medium){const profiles=(configuration?.profiles??[]).filter(p=>p.medium===medium),saved=configuration?.defaults?.[medium],wanted=configuration?.defaultProfileIds?.[medium]??(typeof saved==='string'?saved:saved?.profileId);if(wanted)return profiles.some(p=>p.id===wanted)?wanted:'';return profiles[0]?.id??'';}

export function createStudioMedia({client,notify=()=>{},onReturn=async()=>{},onOpenMaterials=async()=>{},onOpenSettings=async()=>{}}){
  const workspaces=new Map(),intents=createMediaIntentStore(client),dialogs=new Set();let current=null,mountEpoch=0,composing=false;
  const invoke=(method,input)=>client.invoke(method,input);
  const active=w=>current===w&&w.root?.isConnected;
  const allowed=(w,action='edit')=>(w.catalog?.actions??w.actions??[]).includes(action);
  function workspace(projectId){if(!workspaces.has(projectId)){const location=client.get('studio-media-location/'+projectId)??{},readState=createMediaViewState();readState.enter(projectId);workspaces.set(projectId,{projectId,catalog:null,loaded:false,root:null,mode:'prepare',planId:location.planId??null,revisionId:location.revisionId??null,needId:location.needId??null,sceneKey:location.sceneKey??'',selected:new Set(location.selected??[]),expanded:new Set(),notes:readState.notes,savedNotes:new Map(),readState,materials:new Map(),urls:new Set(),loadEpoch:0,materialEpoch:0,previewEpoch:0,busy:false,production:null,productionDirty:false,selectedCandidate:location.selectedCandidate??null,comparedCandidate:location.comparedCandidate??null});}return workspaces.get(projectId);}
  function filmMaterial(w){
    const source=version(w)?.production,shots=need(w)?.shotIds??[];
    return {...scope(w),handoffId:source?.handoffId??null,shotId:shots.length===1?shots[0]:null};
  }
  function remember(w){
    if(w.mode==='review'&&w.routeId&&w.needId&&w.catalog&&!w.locationError)
      client.put('film-material/'+w.projectId+'/'+w.routeId,filmMaterial(w));
    client.put('studio-media-location/'+w.projectId,{planId:w.planId,revisionId:w.revisionId,needId:w.needId,sceneKey:w.sceneKey,selected:[...w.selected],selectedCandidate:w.selectedCandidate,comparedCandidate:w.comparedCandidate});}
  function report(w,text,bad=false){w.message=text;w.error=bad;if(active(w))notify(text,bad);}
  function act(w,text,fn,{id,primary=false,disabled=false,className=''}={}){const b=node('button',text,{type:'button',class:'btn btn-sm '+(primary?'btn-primary':'btn-secondary')+' '+className});if(id)b.id=id;b.disabled=disabled;b.onclick=async()=>{if(b.disabled||b.dataset.running==='true')return;b.dataset.running='true';b.disabled=true;try{await fn();}catch(e){report(w,mediaErrorText(e),true);}finally{b.dataset.running='false';if(b.isConnected)b.disabled=disabled||b.dataset.locked==='true';}};return b;}
  function field(parent,label,control){const wrap=node('label',label,{class:'media-field'});wrap.append(control);parent.append(wrap);return control;}
  function textInput(parent,label,value='',attrs={}){const control=node('input',null,{type:'text',...attrs});control.value=value;return field(parent,label,control);}
  function selectInput(parent,label,values,value,attrs={}){const control=node('select',null,attrs);for(const [id,name]of values)control.append(option(id,name));control.value=value;return field(parent,label,control);}
  function checkbox(parent,label,checked=false,attrs={}){const wrap=node('label',null,{class:'media-check'}),input=node('input',null,{type:'checkbox',...attrs});input.checked=checked;wrap.append(input,node('span',label));parent.append(wrap);return input;}
  function modal(w,title,{id='media-dialog',wide=false}={}){const before=document.activeElement,element=node('dialog',null,{id,class:'studio-dialog media-dialog'+(wide?' media-dialog-wide':'')}),head=node('header',null,{class:'media-dialog-head'}),body=node('div',null,{class:'media-dialog-body'}),foot=node('footer',null,{class:'media-dialog-foot'}),feedback=node('p','',{class:'media-dialog-feedback',role:'status','aria-live':'polite'}),disabledBefore=new Map();let busy=false,onClose=()=>{},closed=false;
    head.append(node('h2',title));element.append(head,body,feedback,foot);document.body.append(element);dialogs.add(element);
    const close=async()=>{if(busy||closed)return;closed=true;await onClose();element.close();element.remove();dialogs.delete(element);if(before?.isConnected)before.focus({preventScroll:true});};
    head.append(act(w,'关闭',close,{id:id+'-close'}));element.oncancel=e=>{e.preventDefault();close().catch(()=>{});};element.addEventListener('compositionstart',()=>composing=true);element.addEventListener('compositionend',()=>composing=false);element.showModal();
    return {element,body,foot,feedback,close,setBusy(value){if(busy===value)return;busy=value;for(const n of element.querySelectorAll('input,select,textarea,button')){if(value){disabledBefore.set(n,n.disabled);n.disabled=true;}else n.disabled=disabledBefore.get(n)??false;}if(!value)disabledBefore.clear();},onClose(fn){onClose=fn;},error(e){feedback.textContent=mediaErrorText(e);feedback.classList.add('is-error');},message(text){feedback.textContent=text;feedback.classList.remove('is-error');}};
  }
  function revoke(w){w.previewEpoch++;for(const observer of w.thumbnailObservers??[])observer.disconnect();w.thumbnailObservers?.clear();for(const media of w.root?.querySelectorAll('video,audio')??[])media.pause();for(const url of w.urls)URL.revokeObjectURL(url);w.urls.clear();}
  const plan=w=>w.catalog?.plans.find(p=>p.objectId===w.planId);
  const version=w=>plan(w)?.versions.find(v=>v.revisionId===w.revisionId);
  const requirements=w=>{const v=version(w),binding=v?.production;return mediaPlanRequirements(plan(w),v,!binding||w.productionKey===binding.handoffId+'/'+binding.version?w.production:null);};
  const scope=(w,id=w.needId)=>({projectId:w.projectId,planId:w.planId,planRevisionId:w.revisionId,requirementId:id});
  const need=w=>requirements(w).find(r=>r.requirementId===w.needId);
  function versionLabel(p,v){const i=p.versions.findIndex(x=>x.revisionId===v.revisionId);return '第 '+(i+1)+' 稿'+(p.state.selection===v.revisionId?' · 正式采用':p.state.head===v.revisionId?' · 最新':'');}
  function initialChoice(w){const target=w.navigationTarget;if(target&&w.planId===target.planId&&w.revisionId===target.planRevisionId&&!w.catalog.plans.find(p=>p.objectId===target.planId)?.versions.some(v=>v.revisionId===target.planRevisionId&&v.proposal.requirements.some(r=>r.requirementId===target.requirementId))){w.locationError=true;return;}w.locationError=false;const exact=w.production?.plans?.find(p=>w.sourceKey?p.sourceKey===w.sourceKey:true)??w.production?.plans?.[0],p=w.catalog.plans.find(p=>p.objectId===w.planId)??w.catalog.plans.find(p=>p.objectId===exact?.objectId)??w.catalog.plans[0];if(!p){w.planId=w.revisionId=w.needId=null;return;}w.planId=p.objectId;const wanted=w.revisionId??(exact?.objectId===p.objectId?exact.revisionId:null)??p.state.head;w.revisionId=p.versions.some(v=>v.revisionId===wanted)?wanted:p.versions.at(-1)?.revisionId;if(w.pendingShotKeys){w.selected=new Set((version(w)?.production?.shotKeys??[]).filter(s=>w.pendingShotKeys.includes(s.key)).map(s=>s.shotId));w.pendingShotKeys=null;}const rows=requirements(w);if(!rows.some(r=>r.requirementId===w.needId))w.needId=rows[0]?.requirementId??null;}
  async function refresh(w,{renderPage=true}={}){const ticket=++w.loadEpoch,readTicket=w.readState.begin('catalog'),recovering=w.loadError;try{const data=await invoke('readMediaState',{projectId:w.projectId});if(ticket!==w.loadEpoch||!w.readState.accept(readTicket,data))return;w.catalog=data;if(active(w))poll.sync();w.loaded=true;w.loadError=false;initialChoice(w);const binding=version(w)?.production;if(binding&&w.productionKey!==binding.handoffId+'/'+binding.version){const saved=await invoke('readProduction',{projectId:w.projectId,handoffId:binding.handoffId,version:binding.version});if(ticket!==w.loadEpoch)return;w.production=saved;w.productionKey=binding.handoffId+'/'+binding.version;}if(active(w)){if(renderPage)render(w);else updateOperations(w);if(recovering)report(w,'媒体连接已恢复，原制作记录已重新读取。');}return data;}catch(e){if(ticket!==w.loadEpoch)return;w.loadError=true;if(active(w)){if(!w.catalog)render(w);report(w,mediaErrorText(e),true);}throw e;}}
  function render(w){if(!active(w)||composing)return;remember(w);const top=w.root.querySelector('.media-content')?.scrollTop??0;revoke(w);w.root.replaceChildren();
    w.root.dataset.mode=w.mode;
    const head=node('header',null,{class:'media-header'}),heading=node('div'),tools=node('div',null,{class:'media-tools'});
    const reviewing=w.mode==='review',r=reviewing?need(w):null;
    const shot=r?.shots[0],number=shot?version(w).proposal.shots.findIndex(s=>s.shotId===shot.shotId)+1:0;
    heading.append(node('h1',r?[number?'第 '+number+' 镜':'',r.medium==='image'?'画面':mediumNames[r.medium]].filter(Boolean).join('  ·  '):reviewing?'挑选素材':'为分镜准备素材'));
    if(reviewing&&r)tools.append(act(w,'回到这一镜',()=>returnToProduction(w),{id:'media-return-source'}));
    tools.append(act(w,'制作记录',()=>operationsDialog(w),{id:'media-operations'}));
    if(!reviewing)tools.append(act(w,'挑选素材',()=>onOpenMaterials(scope(w)),{id:'media-open-materials'}));
    const options=node('details',null,{class:'media-options'}),optionsBody=node('div',null,{class:'media-tools'});
    options.append(node('summary','更多',{id:'media-more'}),optionsBody);
    optionsBody.append(act(w,'服务设置',()=>onOpenSettings({projectId:w.projectId}),{id:'media-service-settings'}),act(w,'查看日志',()=>logDialog(w),{id:'media-log'}));
    optionsBody.onclick=e=>{if(e.target.closest('button'))options.open=false;};
    options.onkeydown=e=>{if(e.key==='Escape'){options.open=false;e.stopPropagation();options.querySelector('summary').focus();}};
    tools.append(options);head.append(heading,tools);w.root.append(head);
    const body=node('div',null,{class:'media-content'});w.root.append(body);
    if(!w.catalog){const empty=node('div',null,{class:'media-empty'});empty.append(node('h2',w.loadError?'暂时没有读到制作内容':'正在读取素材需求…'));if(w.loadError)empty.append(act(w,'重新读取',()=>refresh(w),{id:'media-retry'}));body.append(empty);return;}
    if(w.locationError){body.append(node('p','暂时找不到这份素材对应的分镜，原来的位置已经保留。',{class:'media-callout'}),act(w,'再试一次',()=>refresh(w),{id:'media-retry'}));return;}
    if(!w.catalog.plans.length){body.append(node('div','还没有分镜。先从「作品首页」打开剧本，排好镜头再来选素材。',{class:'media-empty'}));return;}
    const selectors=node('div',null,{class:'media-selectors'}),p=plan(w),v=version(w),planPicker=selectInput(selectors,'分镜',w.catalog.plans.map(p=>[p.objectId,p.name]),w.planId,{id:'media-plan'}),versionPicker=selectInput(selectors,'分镜稿',p.versions.map(v=>[v.revisionId,versionLabel(p,v)]),w.revisionId,{id:'media-version'});
    async function changedPlan(){w.navigationTarget=null;w.selectedCandidate=w.comparedCandidate=null;w.needId=null;w.sceneKey='';w.selected.clear();initialChoice(w);render(w);await refresh(w);}
    planPicker.onchange=()=>{w.planId=planPicker.value;w.revisionId=null;changedPlan().catch(()=>{});};versionPicker.onchange=()=>{w.revisionId=versionPicker.value;changedPlan().catch(()=>{});};const drafts=node('details',null,{class:'media-choose-cut'}),summary=node('summary','切换分镜',{id:'media-change-cut'});
    drafts.append(summary,selectors);
    if(p.state.head!==v.revisionId)summary.textContent='正在看早先的分镜 · '+versionLabel(p,v);
    if(reviewing)optionsBody.prepend(drafts);else body.append(drafts);
    if(w.mode==='prepare'&&w.productionDirty)body.append(node('p','镜头页还有未保存修改。本页只使用这份已保存版本；如需制作新内容，请先返回保存。',{class:'media-callout'}));
    if(w.mode==='prepare')renderPreparation(w,body);else renderReview(w,body);
    body.scrollTop=top;updateOperations(w);
  }
  function updateOperations(w){const button=w.root?.querySelector('#media-operations');if(!button)return;const operations=w.catalog?.operations??[],pending=intents.get(w.projectId,'start'),running=operations.filter(o=>!['complete','stopped'].includes(o.status)).length;button.textContent=pending?'制作记录 · 待核对':running?'制作记录 · '+running+' 项':'制作记录';}
  function renderPreparation(w,body){const rows=requirements(w),p=plan(w),v=version(w),scenes=new Map(rows.filter(r=>r.sceneKey).map(r=>[r.sceneKey,r.sceneTitle])),bar=node('div',null,{class:'media-batchbar'}),scenesSelect=selectInput(bar,'场次范围',[['','当前方案全部场次'],...scenes],w.sceneKey,{id:'media-scene'});scenesSelect.onchange=()=>{w.sceneKey=scenesSelect.value;render(w);};const scopeRows=filterMediaRequirements(rows,{sceneKey:w.sceneKey||undefined});
    const selection=node('span','已选 '+w.selected.size+' 镜',{class:'media-selected-count',id:'media-selected-count'});bar.append(selection,act(w,'全选当前范围',()=>{for(const r of scopeRows)r.shotIds.forEach(id=>w.selected.add(id));render(w);},{id:'media-select-all'}),act(w,'清除选择',()=>{w.selected.clear();render(w);},{id:'media-clear-selection'}));body.append(bar);
    const batch=node('div',null,{class:'media-batch-actions'});for(const [medium,label]of Object.entries(mediumNames))batch.append(act(w,'制作'+label,()=>generationDialog(w,{medium}),{id:'media-generate-'+medium,primary:medium==='image',disabled:!allowed(w,'executeAgent')}));body.append(batch);
    const shownShots=v.proposal.shots.filter(s=>scopeRows.some(r=>r.shotIds.includes(s.shotId)));let scene=null,section=null;
    for(const [i,shot]of v.proposal.shots.entries()){if(!shownShots.includes(shot))continue;const shotRows=scopeRows.filter(r=>r.shotIds.includes(shot.shotId)),sceneName=shotRows[0]?.sceneTitle??'镜头清单';if(scene!==sceneName){scene=sceneName;section=node('section',null,{class:'media-scene'});section.append(node('h2',sceneName));body.append(section);}const row=node('div',null,{class:'media-shot-row'+(w.selected.has(shot.shotId)?' selected':''),'data-shot-id':shot.shotId}),check=node('input',null,{type:'checkbox','aria-label':'选择媒体镜头 '+(i+1)});check.checked=w.selected.has(shot.shotId);check.onchange=()=>{check.checked?w.selected.add(shot.shotId):w.selected.delete(shot.shotId);row.classList.toggle('selected',check.checked);selection.textContent='已选 '+w.selected.size+' 镜';remember(w);};const expand=act(w,'',()=>{w.expanded.has(shot.shotId)?w.expanded.delete(shot.shotId):w.expanded.add(shot.shotId);render(w);},{className:'media-shot-expand'});expand.setAttribute('aria-expanded',String(w.expanded.has(shot.shotId)));expand.setAttribute('aria-label','展开媒体镜头 '+(i+1));expand.append(node('span',String(i+1).padStart(2,'0'),{class:'media-shot-index'}),node('strong',shot.description),node('small',shotRows.length+' 项需求'));row.append(check,expand);section.append(row);
      if(w.expanded.has(shot.shotId)){const detail=node('div',null,{class:'media-shot-detail'}),left=node('section',null,{class:'media-shot-content'}),right=node('section',null,{class:'media-shot-materials'});left.append(node('h3','镜头内容'),node('p',shot.description,{class:'media-prose'}));for(const c of v.proposal.cues.filter(c=>c.shotIds.includes(shot.shotId)))left.append(node('h4',cueNames[c.kind]??'声音'),node('p',[c.source?.text,c.instruction].filter(Boolean).join('\n'),{class:'media-prose'}));const references=shot.references??[];left.append(node('h4','参考资料'),node('p',references.length?referenceNames(w,references):'这份镜头没有额外人物或地点参考。',{class:'media-help'}));right.append(node('h3','需要准备的素材'));for(const r of shotRows)right.append(requirementCard(w,r));detail.append(left,right);section.append(detail);}
    }
    for(const r of scopeRows.filter(r=>!r.shotIds.length))body.append(requirementCard(w,r));if(!rows.length)body.append(node('p','这份保存方案还没有媒体需求，请返回镜头与声音补充并保存。',{class:'media-empty'}));
    body.append(node('p','图片支持显式接收 PNG；音乐、音效和环境声支持 PCM WAV。生成能力及声音映射会在开始前逐项核对。',{class:'media-help'}));
  }
  function referenceNames(w,references){return references.map(ref=>w.production?.entities?.find(e=>e.reference?.objectId===ref.objectId&&e.reference?.revisionId===ref.revisionId)?.name??({character:'人物参考',location:'地点参考',voice:'声音身份'}[ref.role]??'已保存的参考资料')).join('、');}
  function requirementCard(w,r){const card=node('article',null,{class:'media-need','data-requirement-id':r.requirementId}),title=node('div',null,{class:'media-need-title'});title.append(node('span',mediumNames[r.medium],{class:'media-badge'}),node('strong',r.description));card.append(title);if(r.cue)card.append(node('p',(cueNames[r.cue.kind]??'声音')+' · '+(r.cue.source?.text??r.cue.instruction??''),{class:'media-help'}));const tools=node('div',null,{class:'media-tools'});tools.append(act(w,'查看候选',()=>openNeed(w,r.requirementId),{className:'media-view-candidates'}));if(r.medium==='image'||r.medium==='audio'&&!['dialogue','narration'].includes(r.cue?.kind))tools.append(act(w,'导入文件',()=>importDialog(w,r),{className:'media-import',disabled:!allowed(w)}));if(r.medium!=='audio'||['dialogue','narration'].includes(r.cue?.kind))tools.append(act(w,'制作这一项',()=>generationDialog(w,{medium:r.medium,requirements:[r]}),{className:'media-generate-one',disabled:!allowed(w,'executeAgent')}));else card.append(node('p','这类声音请明确导入本地 PCM WAV 文件。',{class:'media-help'}));if(r.medium==='video'||r.medium==='audio'&&['dialogue','narration'].includes(r.cue?.kind))tools.append(act(w,'复用已有素材',()=>reuseDialog(w,r),{className:'media-reuse',disabled:!allowed(w)}));card.append(tools);const nearby=node('details',null,{class:'media-nearby-candidates'});nearby.append(node('summary','已有候选与本次选用'));let loaded=false;nearby.ontoggle=async()=>{if(!nearby.open||loaded)return;loaded=true;const selectedScope=scope(w,r.requirementId),key=scopeKey(selectedScope),list=node('div',null,{class:'media-nearby-list'});nearby.append(list);list.append(node('p','正在找这一项的备选素材…'));try{const data=await invoke('readMediaMaterials',selectedScope);if(!active(w)||!nearby.isConnected||key!==scopeKey(scope(w,r.requirementId)))return;w.materials.set(key,data);list.replaceChildren();if(!data.candidates.length)list.append(node('p','这项需求还没有候选，可明确导入或制作。'));for(const c of data.candidates){const item=node('article',null,{class:'media-nearby-candidate'});item.append(node('p',mediaCandidateStatus({...c,taskUsed:currentUses(c).length>0})),act(w,'查看这份候选',()=>{w.needId=r.requirementId;w.selectedCandidate=candidateKey(c);w.mode='review';render(w);}));list.append(item);thumbnail(w,c,item,selectedScope);}}catch(e){loaded=false;list.replaceChildren(node('p',mediaErrorText(e)),act(w,'重试读取候选',()=>{list.remove();loaded=false;nearby.ontoggle();}));}};card.append(nearby);return card;}
  async function openNeed(w,id){w.needId=id;w.mode='review';w.selectedCandidate=w.comparedCandidate=null;render(w);}
  async function makeShot(w,r,goal,picture){
    const origin=version(w)?.production;
    const key=origin?.shotKeys.find(s=>s.shotId===r.shotIds[0])?.key;
    if(!key||!w.production||w.productionKey!==origin.handoffId+'/'+origin.version)
      return generationDialog(w,{medium:r.medium,requirements:[r]});
    const {openShotTake}=await import('./studio-takes.js');
    if(!active(w))return;
    return openShotTake({client,projectId:w.projectId,cut:w.production,keys:[key],goal,picture,notify,onOpenSettings,
      refresh:()=>{if(active(w))void refresh(w).catch(()=>{});}});
  }
  function renderReview(w,body){
    const rows=requirements(w),switcher=node('details',null,{class:'media-switcher'}),selectors=node('div',null,{class:'media-review-selector'});
    const pick=selectInput(selectors,'镜头和声音',rows.map(r=>[r.requirementId,mediumNames[r.medium]+' · '+r.targetName+(r.cue?'':' · '+r.description)]),w.needId,{id:'media-requirement'});
    function change(id){
      w.navigationTarget=null;w.needId=id;w.selectedCandidate=w.comparedCandidate=null;
      body.scrollTop=0;render(w);
    }
    pick.onchange=()=>change(pick.value);
    selectors.append(act(w,'准备整组素材',()=>{w.mode='prepare';render(w);},{id:'media-back-prepare'}));
    switcher.append(node('summary','换一镜',{id:'media-change-shot'}),selectors);
    if(!w.needId){body.append(node('p','还没有为这组分镜安排素材。'),switcher);return;}
    const r=need(w),context=node('div',null,{class:'media-review-context'}),label=node('div');
    const line=r.cue?r.cue.source?.text||r.cue.instruction:r.shots[0]?.description;
    label.append(node('h2',line||r.description));
    if(line&&r.description!==line&& !['为本镜头准备画面参考','按本镜头画面与动作准备视频'].includes(r.description))label.append(node('p',r.description,{class:'media-help'}));
    if(plan(w).state.head!==w.revisionId)label.append(node('p','这份素材来自早先的分镜。',{class:'media-help'}));
    const tools=node('div',null,{class:'media-tools'});
    tools.append(switcher);
    const localSound=r.medium==='audio'&&!['dialogue','narration'].includes(r.cue?.kind);
    if(r.medium==='image'||localSound)tools.append(act(w,localSound?'导入声音':'导入图片',()=>importDialog(w,r),{id:'media-review-import',disabled:!allowed(w),primary:true}));
    const direct=version(w)?.production&&['image','video'].includes(r.medium);
    if(!localSound)tools.append(act(w,direct?(r.medium==='image'?'用参考图出图':'做这一镜'):'生成'+mediumNames[r.medium],
      ()=>direct?makeShot(w,r,r.medium==='image'?'images':'video'):generationDialog(w,{medium:r.medium,requirements:[r]}),
      {id:'media-redo',disabled:!allowed(w,'executeAgent')}));
    tools.append(act(w,'刷新',()=>loadMaterials(w,{force:true}),{id:'media-refresh-candidates'}));
    context.append(label,tools);body.append(context);
    const layout=node('div',null,{class:'media-review-layout'}),library=node('section',null,{class:'media-candidate-library',id:'media-candidate-library'}),detail=node('div',null,{class:'media-candidate-work',id:'media-candidate-work'});
    layout.append(library,detail);body.append(layout);
    const cached=w.materials.get(scopeKey(scope(w)));
    if(cached)renderCandidates(w,cached,{cached:true});
    else detail.append(node('p','正在打开素材…',{class:'media-help'}));
    loadMaterials(w).catch(()=>{});
  }
  async function returnToProduction(w){const link=version(w)?.production??plan(w)?.production??(w.production?{handoffId:w.production.id,version:w.production.version}:null);if(!link){report(w,'这份方案来自已有镜头与声音记录，请在影视制作中选择对应方案。');await onReturn({projectId:w.projectId});return;}await onReturn({projectId:w.projectId,...link,requirementId:w.needId,shotIds:need(w)?.shotIds??[]});}
  async function loadMaterials(w,{force=false}={}){const selected=scope(w),key=scopeKey(selected),ticket=++w.materialEpoch;try{const result=await invoke('readMediaMaterials',selected);if(ticket!==w.materialEpoch||!active(w)||key!==scopeKey(scope(w))||w.mode!=='review')return;const unchanged=!force&&same(w.materials.get(key),result);w.materials.set(key,result);
    if(!unchanged)renderCandidates(w,result);if(force)report(w,'已读取当前候选，未保存的审阅意见仍保留。');}catch(e){if(ticket!==w.materialEpoch||!active(w))return;report(w,mediaErrorText(e),true);const library=w.root.querySelector('#media-candidate-library');if(library&&!w.materials.has(key))library.replaceChildren(node('p','暂时没有读到候选。'),act(w,'重试读取',()=>loadMaterials(w,{force:true})));throw e;}}
  function thumbnail(w,c,container,selectedScope){
    if(c.medium!=='image'||!c.readable)return;
    const box=node('div',null,{class:'media-thumbnail'});container.append(box);
    const load=()=>{if(box.isConnected&&active(w))previewCandidate(w,c,box,{selectedScope});};
    if(typeof IntersectionObserver==='undefined'){load();return;}
    const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){observer.disconnect();w.thumbnailObservers.delete(observer);load();}},{rootMargin:'100px'});
    (w.thumbnailObservers??=new Set()).add(observer);observer.observe(box);
  }
  function renderCandidates(w,data,{cached=false}={}){const library=w.root.querySelector('#media-candidate-library'),work=w.root.querySelector('#media-candidate-work');if(!library||!work)return;remember(w);const focused=document.activeElement,noteFocused=focused?.id==='media-review-note',start=focused?.selectionStart,end=focused?.selectionEnd,scroll=work.scrollTop;revoke(w);library.replaceChildren(node('h3','可比较的素材 · '+data.candidates.length));work.replaceChildren();
    const candidates=data.candidates.map(c=>({...c,taskUsed:currentUses(c).length>0}));
    const target=w.navigationTarget&&scopeKey(w.navigationTarget)===scopeKey(scope(w))?w.navigationTarget:null;
    if(!cached&&w.selectedCandidate&&!candidates.some(c=>candidateKey(c)===w.selectedCandidate)&&candidateKey(target)!==w.selectedCandidate)w.selectedCandidate=null;
    if(!cached&&w.comparedCandidate&&!candidates.some(c=>candidateKey(c)===w.comparedCandidate))w.comparedCandidate=null;
    const chosen=mediaPreview(candidates,w.selectedCandidate,target);
    library.hidden=!candidates.length||candidates.length===1&&Boolean(chosen);
    work.parentElement.dataset.single=String(library.hidden);
    const compared=candidates.find(c=>c!==chosen&&candidateKey(c)===w.comparedCandidate);
    if(need(w)?.medium==='image'&&chosen?.readable&&chosen.exactPlan!==false&&chosen.review!=='rejected'&&version(w)?.production){
      const picture={scope:scope(w),ref:{objectId:chosen.objectId,revisionId:chosen.revisionId,contentHash:chosen.manifest.contentHash},
        label:'这张画面',selected:false};
      work.append(act(w,'用这张做首帧',()=>makeShot(w,need(w),'video',picture),{id:'media-take-frame',primary:true,disabled:!allowed(w,'executeAgent')}));
    }
    for(const [i,c]of candidates.entries()){const card=node('article',null,{class:'media-candidate-card','data-revision-id':c.revisionId,'data-object-id':c.objectId});card.append(node('span',sourceLabel(c),{class:'media-badge'}),node('h4','候选 '+(i+1)),node('p',mediaCandidateStatus(c),{class:'media-help'}),node('p',dimensions(c),{class:'media-help'}));const tools=node('div',null,{class:'media-tools'}),view=act(w,chosen===c?'正在查看':'查看',()=>{w.selectedCandidate=candidateKey(c);if(w.comparedCandidate===w.selectedCandidate)w.comparedCandidate=null;renderCandidates(w,data);},{className:'media-candidate-open'}),compare=act(w,w.comparedCandidate===candidateKey(c)?'移出比较':'加入比较',()=>{if(!chosen)w.selectedCandidate=candidateKey(c);else if(chosen!==c){w.selectedCandidate=candidateKey(chosen);w.comparedCandidate=w.comparedCandidate===candidateKey(c)?null:candidateKey(c);}renderCandidates(w,data);},{className:'media-candidate-compare'});view.setAttribute('aria-pressed',String(chosen===c));card.dataset.preview=String(chosen===c);compare.setAttribute('aria-pressed',String(w.comparedCandidate===candidateKey(c)));tools.append(view,compare);card.append(tools);library.append(card);if(!library.hidden)thumbnail(w,c,card,scope(w));}
    if(!candidates.length){
      const hint=need(w)?.medium==='video'?'这一镜还没有视频。':need(w)?.medium==='audio'?'还没为这一镜配上声音。':'还没为这一镜选画面。';
      work.append(node('p',hint,{class:'media-empty media-no-take'}));return;
    }
    const comparison=node('div',null,{class:'media-comparison'});work.append(comparison);
    if(!chosen)work.append(node('p',target?.revisionId?'这份素材暂时没能打开，原位置已保留。':'点开一份素材，看看它用的是哪一组分镜。',{class:'media-empty'}));
    for(const [label,c]of [['正在查看',chosen],['并列比较',compared]]){if(!c)continue;const preview=node('article',null,{class:'media-preview'});preview.append(node('h3',chosen&&!compared?(c.manifest?.source?.description||sourceLabel(c)):label));preview.dataset.revisionId=c.revisionId;preview.append(node('p',mediaCandidateStatus(c),{class:'media-help'}));const player=node('div',null,{class:'media-player'});preview.append(player);previewCandidate(w,c,player);const details=node('details');details.append(node('summary','看来源和审阅记录'));details.append(node('p',candidateProvenance(c),{class:'media-help'}),node('p','来自'+data.plan.name+' · '+(c.exactPlan?'这组分镜':'早先的分镜')),node('p','需求：'+c.basis.requirement.description),node('p',referenceNames(w,c.inputs)),node('p',c.decisions?.length?'已有 '+c.decisions.length+' 条人工审阅记录':'尚无人工审阅记录'));for(const issue of c.issues??[])details.append(node('p',issueLabel(issue),{class:'media-help'}));if(c.usedBy?.length)details.append(node('p','此版本已被 '+c.usedBy.length+' 份看片计划固定引用；这里的决定不会改写这些旧计划。'));preview.append(details);comparison.append(preview);}
    if(chosen)renderDecision(w,work,data,chosen);work.scrollTop=scroll;if(noteFocused){const input=work.querySelector('#media-review-note');input?.focus({preventScroll:true});if(input&&Number.isInteger(start))input.setSelectionRange(start,end);}
  }
  async function previewCandidate(w,c,container,{urls=w.urls,selectedScope=scope(w)}={}){if(!c.readable){container.append(node('p','暂时打不开这份素材，请核对接收记录。'));return;}const epoch=w.previewEpoch,status=node('p','正在读取素材…',{class:'media-help'});container.append(status);try{const bytes=await invoke('readMediaBytes',{...selectedScope,objectId:c.objectId,revisionId:c.revisionId});if(epoch!==w.previewEpoch||!container.isConnected)return;const raw=Uint8Array.fromBase64?Uint8Array.fromBase64(bytes.base64):Uint8Array.from(atob(bytes.base64),c=>c.charCodeAt(0)),url=URL.createObjectURL(new Blob([raw],{type:{image:'image/png',video:'video/mp4',audio:'audio/wav'}[c.medium]}));urls.add(url);const media=node(c.medium==='image'?'img':c.medium,null);media.src=url;media.dataset.revisionId=c.revisionId;if(c.medium==='image')media.alt='备选图片预览';else{media.controls=true;media.preload='metadata';media.onplay=()=>{for(const other of document.querySelectorAll('video,audio'))if(other!==media)other.pause();};}media.onerror=()=>{status.textContent='浏览器暂时无法播放这份素材，原候选仍保留。';};status.textContent='';container.append(media);}catch(e){if(container.isConnected){status.textContent=mediaErrorText(e);container.append(act(w,'重试预览',()=>{container.replaceChildren();return previewCandidate(w,c,container,{urls,selectedScope});}));}}}
  function renderDecision(w,work,data,c){const box=node('section',null,{class:'media-decision'});box.append(node('h3','这份素材怎么用'),node('p','本次选用用于当前制作。批准记录你的审阅，正式采用另行确认。',{class:'media-help'}));const note=node('textarea',null,{id:'media-review-note',rows:'3',placeholder:'审阅或局部返修意见；仅明确确认后使用。'});note.value=w.notes.get(candidateKey(c))??'';note.oninput=()=>w.notes.set(candidateKey(c),note.value);note.addEventListener('compositionstart',()=>composing=true);note.addEventListener('compositionend',()=>composing=false);field(box,'审阅意见',note);const retain=checkbox(box,'保留制作这份素材时用的原稿和分镜',false,{id:'media-retain-inputs'});const tools=node('div',null,{class:'media-tools'});tools.append(act(w,'本次选用',()=>selectCandidate(w,data,c),{id:'media-select-use',primary:true,disabled:!allowed(w)||!c.readable||c.review==='rejected'}));for(const [action,label]of [['approveRevision','批准此候选'],['rejectRevision','拒用此候选'],['adoptRevision','正式采用']])tools.append(act(w,label,()=>reviewCandidate(w,c,action,retain.checked),{id:'media-'+action,disabled:!allowed(w,action==='rejectRevision'?'approveRevision':action)||!c.readable}));box.append(tools);if(c.adopted)box.append(node('p','已正式采用这份素材。其他画面和声音的选择不变。',{class:'media-help'}));work.append(box);}
  async function selectCandidate(w,data,c){
    if(intents.get(w.projectId,'select'))return operationsDialog(w);
    const d=modal(w,'本次制作选用',{id:'media-use-dialog'}),requests=mediaSelectableRequests(w.catalog.operations??[],{planId:data.plan.objectId,planRevisionId:data.plan.revisionId,requirementId:data.requirement.requirementId}),own=c.basis.inputMode?.requestId;
    if(own&&!requests.some(o=>o.requestId===own)&&!(w.catalog.operations??[]).flatMap(o=>o.children??[o]).some(o=>o.requestId===own&&o.status==='stopped'))requests.unshift({requestId:own,summary:{planName:data.plan.name},status:'complete'});
    if(!requests.length){d.body.append(node('p','这份历史素材没有可继续的本次制作记录。请先明确准备该需求；人工审阅仍可独立进行。'));return;}
    const choice=selectInput(d.body,'用于哪次制作',requests.map((r,i)=>[r.requestId,'制作 '+(i+1)+' · '+(r.summary?.planName??data.plan.name)+' · '+operationText(r.status)]),requests.at(-1).requestId,{id:'media-use-request'});
    d.body.append(node('p','只在这次制作中使用这份素材。不会替你批准或正式采用。'));const reason=textInput(d.body,'选用说明',w.notes.get(candidateKey(c))??'本次制作使用这份候选',{id:'media-use-reason'});
    d.foot.append(act(w,'取消',()=>d.close(),{id:'media-use-cancel'}),act(w,'确认本次选用',async()=>{d.setBusy(true);try{const use=data.candidates.flatMap(x=>x.taskSelection?.uses??[]).filter(u=>(u.mediaRequestId??u.requestId)===choice.value&&u.current!==false).at(-1);await performIntent(w,'select','selectMedia',{projectId:w.projectId,commandId:client.uid(),requestId:choice.value,objectId:c.objectId,revisionId:c.revisionId,expectedUseId:use?.useId??null,reason:reason.value.trim()||'本次制作明确选用'});d.setBusy(false);await d.close();await loadMaterials(w);report(w,'已记录本次选用。人工批准与正式采用保持独立。');}catch(e){d.setBusy(false);d.error(e);}},{id:'media-use-confirm',primary:true}));
  }
  async function reviewCandidate(w,c,action,retain){
    if(intents.get(w.projectId,'review'))return reviewRecovery(w);
    const reason=w.notes.get(candidateKey(c))?.trim()||'在工作台审阅这份准确素材',input={projectId:w.projectId,objectId:c.objectId,revisionId:c.revisionId,commandId:client.uid(),expectedSelection:c.state.selectionVersion,action,baseline:retain?'retain':'current',reason},prepared=await invoke('prepareReview',input);
    if(prepared.view?.target?.objectId!==c.objectId||prepared.view?.target?.revisionId!==c.revisionId){await invoke('answerReview',{reviewId:prepared.reviewId,answer:''}).catch(()=>{});throw Error('选中的素材变了，请重新查看');}
    const title={approveRevision:'批准此候选',rejectRevision:'拒用此候选',adoptRevision:'正式采用'}[action],d=modal(w,title,{id:'media-review-dialog',wide:true}),urls=new Set();let answered=false;
    d.body.append(node('p',title+'只对下方这份素材生效。'+(action==='adoptRevision'?'将更新这一项正式采用的素材。其他画面、声音和已保存的看片计划都不变。':action==='approveRevision'?'这不会自动正式采用。':'素材文件与已有历史都保留。')),node('p',retain?'这次沿用制作这份素材时的原始资料。':'按目前输入采用状态核对。',{class:'media-help'}),node('p','说明：'+reason));
    d.onClose(async()=>{for(const url of urls)URL.revokeObjectURL(url);if(!answered)await invoke('answerReview',{reviewId:prepared.reviewId,answer:''}).catch(()=>{});});
    const player=node('div',null,{class:'media-player'});d.body.append(player);await previewCandidate(w,c,player,{urls});if(!d.element.isConnected)return;
    d.foot.append(act(w,'取消',()=>d.close(),{id:'media-review-cancel'}),act(w,'确认'+title,async()=>{if(answered)return;let record;try{record=intents.freeze(w.projectId,'review',input);}catch(e){d.error(e);return;}d.element.querySelector('#media-review-confirm').dataset.locked='true';d.setBusy(true);try{answered=true;await invoke('answerReview',{reviewId:prepared.reviewId,answer:prepared.challenge});intents.clear(w.projectId,'review',record.input.commandId);acknowledgeMediaNote(w.notes,w.savedNotes,candidateKey(c),reason);d.setBusy(false);await d.close();if(active(w))await loadMaterials(w);report(w,title+'已记录。');}catch(e){intents.uncertain(w.projectId,'review');d.setBusy(false);d.error(e);d.foot.append(act(w,'核对上次审阅',async()=>{await reviewRecovery(w);await d.close();},{id:'media-review-reconcile'}));}},{id:'media-review-confirm',primary:true}));
  }
  async function reviewRecovery(w){const pending=intents.get(w.projectId,'review');if(!pending)return;const p=pending.input,result=await invoke('reviewOutcome',{projectId:w.projectId,objectId:p.objectId,revisionId:p.revisionId,commandId:p.commandId});intents.clear(w.projectId,'review',p.commandId);if(result.applied)acknowledgeMediaNote(w.notes,w.savedNotes,candidateKey(p),p.reason);if(active(w)&&w.mode==='review')await loadMaterials(w);report(w,result.applied?'已核对，原人工审阅已经记录。':'上次的审阅结果没有保存。请再看一遍这份素材，然后确认。');}
  function generationScopes(w,medium,range,explicit){
    const suitable=r=>r.medium===medium&&(medium!=='audio'||['dialogue','narration'].includes(r.cue?.kind));
    if(explicit)return [{planId:w.planId,planRevisionId:w.revisionId,requirementIds:explicit.map(r=>r.requirementId),rows:explicit}];
    if(range==='all-plans')return (w.production?.plans??[]).map(saved=>{const p=w.catalog.plans.find(p=>p.objectId===saved.objectId),v=p?.versions.find(v=>v.revisionId===saved.revisionId),rows=mediaPlanRequirements(p,v,w.production).filter(suitable);return {planId:saved.objectId,planRevisionId:saved.revisionId,requirementIds:rows.map(r=>r.requirementId),rows};}).filter(s=>s.requirementIds.length);
    const rows=filterMediaRequirements(requirements(w),{medium,sceneKey:range==='scene'?w.sceneKey||undefined:undefined,shotIds:range==='selected'?[...w.selected]:undefined}).filter(suitable);
    return rows.length?[{planId:w.planId,planRevisionId:w.revisionId,requirementIds:rows.map(r=>r.requirementId),rows}]:[];
  }
  async function generationDialog(w,{medium,requirements:explicit,testProfileId=null}={}){
    if(intents.get(w.projectId,'start'))return operationsDialog(w);
    const d=modal(w,'制作'+mediumNames[medium]+' · 核对本次范围',{id:'media-generation-dialog',wide:true}),configuration=w.catalog.configuration,profiles=configuration.profiles.filter(p=>p.medium===medium),rangeValues=explicit?[['one','只做这一项']]:[['scene',w.sceneKey?'当前场次':'当前方案全部镜头'],['selected','仅勾选的镜头'],...(w.production?.plans?.length>1?[['all-plans','当前制作安排的全部分集']]:[])],range=selectInput(d.body,'本次范围',rangeValues,explicit?'one':w.selected.size?'selected':'scene',{id:'media-generation-range'}),profile=selectInput(d.body,'服务与模型（仅本次）',[['','请选择本次服务'],...profiles.map(p=>[p.id,p.label+(p.available?'':' · 尚未配置')])],testProfileId??mediaInitialProfile(configuration,medium),{id:'media-generation-profile'}),availability=node('p','',{class:'media-callout',id:'media-generation-availability'}),options=node('div',null,{class:'media-option-grid'}),voiceBox=node('section',null,{class:'media-voices'}),rangePreview=node('div',null,{class:'media-range-preview'});
    d.body.append(node('p',testProfileId?'这次只试做选中的这张图，最多调用一次，可能计费。请确认下方资料和费用条件。':'默认来自服务设置。这里的修改只影响本次制作，不会改动全局默认或已开始的任务。',{class:'media-help'}),availability,options,rangePreview,voiceBox);
    d.body.append(act(w,'管理服务与默认',async()=>{await d.close();await onOpenSettings({projectId:w.projectId});},{id:'media-generation-settings'}));
    const limits=node('div',null,{class:'media-option-grid'}),calls=textInput(limits,'本次总调用上限','1',{id:'media-generation-calls',type:'number',min:'1',max:'20',step:'1'}),concurrent=textInput(limits,'最多同时进行','1',{id:'media-generation-concurrency',type:'number',min:'1',max:'4',step:'1'}),selection=selectInput(limits,'返回后怎么选用',[['manual','由我比较后选用'],['automatic','自动选用首份有效结果，保留所有候选']],'manual',{id:'media-generation-selection'});
    d.body.append(limits,node('p','自动选用用于本次制作，不表示你已批准或正式采用。每项共享本次额度，已完成与待核对项不会盲目重发。',{class:'media-help'}));
    const permission=checkbox(d.body,'允许把本次列出的剧本、镜头、台词及参考资料发送给所选服务商',false,{id:'media-generation-external'}),cost=checkbox(d.body,'我理解当前不能保证最终费用金额；本次按所选模型和总调用上限执行',false,{id:'media-generation-cost'});
    d.body.append(node('p',configuration.externalMaterialNotice??'你确认开始后，只会发送这次列出的资料。',{class:'media-help'}),node('p',configuration.cost?.message??'调用次数上限不等于费用金额上限。',{class:'media-help'}));
    const preparedBox=node('section',null,{class:'media-prepared-summary',id:'media-generation-preview'});d.body.append(preparedBox);let prepared=null,formEpoch=0,optionControls={},voiceControls=[],lastCount=0,submitted=false;
    const profileValue=()=>profiles.find(p=>p.id===profile.value);
    function invalidate(){formEpoch++;prepared=null;confirm.hidden=true;preparedBox.replaceChildren();}
    function updateAvailability(){const p=profileValue();availability.textContent=p?.available?'已启用此服务；凭据与实际调用结果在开始后核对。请确认本次材料、声音与调用条件。':'当前尚未配置这项生成能力。可继续浏览、比较或导入文件；此处不会模拟成功。';if(p?.details?.length)availability.textContent+=' '+p.details.join(' · ');preview.disabled=!p?.available||submitted;}
    function updateScope(){
      invalidate();const scopes=generationScopes(w,medium,range.value,explicit),rows=scopes.flatMap(s=>s.rows),count=rows.length;rangePreview.replaceChildren(node('h3','本次 '+scopes.length+' 份分镜方案 · '+count+' 项'+mediumNames[medium]));for(const scope of scopes){const p=w.catalog.plans.find(p=>p.objectId===scope.planId),v=p?.versions.find(v=>v.revisionId===scope.planRevisionId),group=node('section',null,{class:'media-range-plan','data-plan-id':scope.planId}),list=node('ul');group.append(node('h4',p.name+' · '+versionLabel(p,v)));for(const r of scope.rows)list.append(node('li',r.targetName+' · '+r.description));group.append(list);rangePreview.append(group);}if(Number(calls.value)===lastCount||lastCount===0)calls.value=String(Math.max(1,count));lastCount=count;if(testProfileId)calls.value='1';voiceBox.replaceChildren();voiceControls=[];
      if(medium==='audio'){for(const r of rows){const voice=profileValue()?.voice;voiceBox.append(node('p','原声音身份：'+(r.cue?.voice?referenceNames(w,[{...r.cue.voice,role:'voice'}]):'本稿尚未指定')+' · '+r.targetName,{class:'media-help'}));const control=selectInput(voiceBox,'映射到本次提供方声音',[['','请选择这句台词的声音'],...(voice?[[voice.id,voice.label]]:[])],'',{'data-requirement-id':r.requirementId,class:'media-voice-assignment'});control.onchange=invalidate;voiceControls.push({requirementId:r.requirementId,control});}voiceBox.append(node('p','这是本次提供方的配音选择，不会改写剧本中的人物或声音身份。音乐、音效、环境声请单独导入。',{class:'media-help'}));}updateAvailability();
    }
    function updateProfile(){invalidate();options.replaceChildren();optionControls={};const p=profileValue(),savedDefaults=configuration.defaults?.[medium],defaults={...p?.defaults,...(savedDefaults?.profileId===profile.value?savedDefaults.options:{})},labels={model:'模型',size:'画幅尺寸',quality:'质量',background:'背景'};for(const [name,sourceValues]of Object.entries(p?.options??{})){const values=name==='size'&&p.modelSizes?.[optionControls.model?.value]?p.modelSizes[optionControls.model.value]:sourceValues,choices=Array.isArray(values)?values.map(v=>typeof v==='object'?[v.value??v.id,v.label??v.name??v.value]:[v,String(v)]):Object.entries(values),control=selectInput(options,labels[name]??'生成选项',choices,defaults[name]??choices[0]?.[0],{'data-option':name});control.onchange=()=>{invalidate();if(name==='model'&&p.modelSizes&&optionControls.size){const size=optionControls.size,values=p.modelSizes[control.value]??[],old=size.value;size.replaceChildren(...values.map(v=>option(typeof v==='object'?v.value??v.id:v,typeof v==='object'?v.label??v.value??v.id:v)));size.value=values.some(v=>(typeof v==='object'?v.value??v.id:v)===old)?old:(typeof values[0]==='object'?values[0]?.value??values[0]?.id:values[0])??'';}};optionControls[name]=control;}updateScope();}
    const preview=act(w,'预览本次制作',async()=>{
      invalidate();const epoch=formEpoch,scopes=generationScopes(w,medium,range.value,explicit),rows=scopes.flatMap(s=>s.rows);
      if(!rows.length){d.message('请先勾选镜头或选择包含这类需求的范围。');return;}
      if(!Number.isInteger(Number(calls.value))||Number(calls.value)<rows.length||Number(calls.value)>20){d.message('总调用上限应覆盖本次 '+rows.length+' 项需求，并在 1–20 次内。');return;}
      if(!Number.isInteger(Number(concurrent.value))||Number(concurrent.value)<1||Number(concurrent.value)>4){d.message('同时进行的数量请填写 1–4。');return;}
      if(!permission.checked||!cost.checked){d.message('请明确核对材料外发与费用条件，再预览这次制作。');return;}
      if(voiceControls.some(v=>!v.control.value)){d.message('请逐项选择本次台词使用的提供方声音。');return;}
      d.setBusy(true);try{const input={projectId:w.projectId,scopes:scopes.map(({rows,...s})=>s),medium,configuration:{profileId:profile.value,options:Object.fromEntries(Object.entries(optionControls).map(([key,c])=>[key,c.value]))},selectionMode:selection.value,maxCalls:testProfileId?1:Number(calls.value),maxConcurrent:testProfileId?1:Number(concurrent.value),externalMaterialsAllowed:permission.checked,...(medium==='audio'?{voiceAssignments:voiceControls.map(({requirementId,control})=>({requirementId,voice:control.value}))}:{})},result=await invoke('prepareMedia',input);if(epoch!==formEpoch||!d.element.isConnected)return;prepared=result;preparedBox.replaceChildren(node('h3',result.ready?'准备已核对，请明确开始':'还缺少这些条件'));for(const blocker of result.blockers??[])preparedBox.append(node('p',blocker.message??mediaErrorText(blocker),{class:'media-callout'}));if(result.ready)preparedBox.append(node('p',rows.length+' 项'+mediumNames[medium]+' · '+(profileValue().label)+' · 最多 '+calls.value+' 次调用'),node('p','开始后，本次分镜、制作范围、声音、设置和允许发送的资料都不能更改。'));confirm.hidden=!result.ready;d.message(result.ready?'尚未开始。确认后才创建并执行本次制作。':'请处理所列条件，当前没有开始生成。');}catch(e){d.error(e);}finally{d.setBusy(false);updateAvailability();}
    },{id:'media-generation-preview-button'});
    const confirm=act(w,'确认并开始制作',async()=>{
      if(!prepared?.ready||submitted)return;let record;try{record=intents.freeze(w.projectId,'start',{projectId:w.projectId,commandId:client.uid(),preparationHash:prepared.preparationHash,request:prepared.request});}catch(e){d.error(e);return;}submitted=true;confirm.dataset.locked='true';d.setBusy(true);
      try{await invoke('startMedia',record.input);intents.clear(w.projectId,'start',record.input.commandId);d.setBusy(false);await d.close();await refresh(w,{renderPage:false});report(w,'制作已开始。可以继续编辑或离开此页，进度保留在制作记录。');}
      catch(e){intents.uncertain(w.projectId,'start');d.setBusy(false);confirm.disabled=preview.disabled=true;d.error(e);d.foot.append(act(w,'核对上次操作',async()=>{const result=await invoke('readMediaOperation',{projectId:w.projectId,requestId:record.input.commandId});if(result.status==='absent')d.message('已确认尚未受理。请到制作记录按原设置重试，不会扩大范围。');else{intents.clear(w.projectId,'start',record.input.commandId);await d.close();await refresh(w,{renderPage:false});report(w,'上次操作已核对 · '+operationText(result.status));}},{id:'media-generation-reconcile'}));}
    },{id:'media-generation-confirm',primary:true});
    if(testProfileId){calls.readOnly=true;concurrent.value='1';concurrent.disabled=true;profile.disabled=true;range.disabled=true;}
    confirm.hidden=true;d.foot.append(act(w,'取消',()=>d.close(),{id:'media-generation-cancel'}),preview,confirm);range.onchange=updateScope;profile.onchange=updateProfile;for(const control of [calls,concurrent,selection,permission,cost])control.addEventListener('input',invalidate);updateProfile();
  }
  async function performIntent(w,kind,method,input){
    const prior=intents.get(w.projectId,kind),record=intents.freeze(w.projectId,kind,input);
    if(prior){const outcome=await invoke('readMediaOperation',{projectId:w.projectId,requestId:record.input.commandId});if(outcome.status==='complete'){intents.clear(w.projectId,kind,record.input.commandId);return outcome.result??outcome;}if(outcome.status!=='absent'&&!canResumeLocal(kind,outcome))throw Object.assign(Error('MEDIA_PENDING'),{code:'MEDIA_PENDING'});}
    try{const result=await invoke(method,copy(record.input));intents.clear(w.projectId,kind,record.input.commandId);return result;}catch(e){intents.uncertain(w.projectId,kind);throw e;}
  }
  async function operationsDialog(w){
    const d=modal(w,'媒体制作记录',{id:'media-operations-dialog',wide:true}),list=node('div',null,{id:'media-operation-list'});d.body.append(node('p','离开页面后，已授权的制作会继续。停止后保留已收到的素材。核对结果不会重新制作。',{class:'media-help'}),list);
    for(const kind of ['start','select','stop','reuse','import']){const pending=intents.get(w.projectId,kind);if(!pending)continue;const card=node('article',null,{class:'media-operation-card','data-pending-kind':kind}),names={start:'开始制作',select:'本次选用',stop:'停止制作',reuse:'复用素材',import:'文件接收'};card.append(node('h3','上次'+names[kind]+'结果待核对'),node('p','上次的制作范围和要求已保留。请先核对，再继续。'));
      const retry=act(w,'按原设置重试',async()=>{d.setBusy(true);try{const result=await invoke('readMediaOperation',{projectId:w.projectId,requestId:pending.input.commandId});if(result.status==='complete'){intents.clear(w.projectId,kind,pending.input.commandId);card.remove();await fill();return;}if(kind==='stop'&&result.canContinue){const continued=await invoke('continueMedia',{projectId:w.projectId,requestId:pending.input.commandId});if(continued.status==='complete'){intents.clear(w.projectId,kind,pending.input.commandId);card.remove();}await fill();d.message('已继续停止上次选中的任务，请查看下方制作记录。');return;}if(result.status!=='absent'&&!canResumeLocal(kind,result)){d.message('已找到上次的记录。请在下方核对进度或继续。');return;}if(kind==='import'){d.setBusy(false);await d.close();const p=pending.input;w.planId=p.planId;w.revisionId=p.planRevisionId;w.needId=p.requirementId;const r=need(w);if(!r)throw Error('原需求暂不可读');await importDialog(w,r);return;}const methods={start:'startMedia',select:'selectMedia',stop:'stopMedia',reuse:'reuseMedia'},input=kind==='start'?await mediaResumeStartInput(pending,p=>invoke('prepareMedia',p)):copy(pending.input);await invoke(methods[kind],input);intents.clear(w.projectId,kind,pending.input.commandId);card.remove();await fill();}catch(e){intents.uncertain(w.projectId,kind);d.error(e);}finally{d.setBusy(false);}},{id:'media-pending-'+kind+'-retry'}),abandon=act(w,'取消尚未开始的操作',async()=>{const result=await invoke('readMediaOperation',{projectId:w.projectId,requestId:pending.input.commandId});if(result.status!=='absent'){d.message('这次操作已受理。请先核对记录。');return;}intents.clear(w.projectId,kind,pending.input.commandId);card.remove();},{id:'media-pending-'+kind+'-abandon'});retry.hidden=abandon.hidden=true;
      card.append(act(w,'核对上次'+names[kind],async()=>{const result=await invoke('readMediaOperation',{projectId:w.projectId,requestId:pending.input.commandId});if(result.status==='complete'){intents.clear(w.projectId,kind,pending.input.commandId);card.remove();await fill();d.message('上次操作已完成，没有重复提交。');}else if(result.status==='absent'){retry.hidden=abandon.hidden=false;d.message(kind==='import'?'还没有开始导入。请选回同一份文件继续，来源说明会保留。':'尚未受理。只有明确点击重试才会按原设置提交。');}else if(canResumeLocal(kind,result)){retry.textContent=kind==='import'?'选择原文件继续接收':'继续原素材复用';retry.hidden=false;abandon.hidden=true;d.message(kind==='import'?'上次导入完成了一部分，请选回同一文件继续。会沿用之前的说明和来源。':'原素材复用已部分记录。可按原来源继续，已有候选不会重复新增。');}else if(kind==='stop'&&result.canContinue){retry.textContent='继续停止剩余任务';retry.hidden=false;d.message('只停止了一部分，可以继续停止其余部分。不会另开一次制作。');}else if(kind==='start'){intents.clear(w.projectId,kind,pending.input.commandId);card.remove();await fill();d.message('已找到原制作记录。');}else d.message('上次操作已完成一部分。请先核对记录，再继续。');},{id:kind==='start'?'media-pending-check':'media-pending-'+kind+'-check'}),retry,abandon);d.body.prepend(card);
    }
    if(intents.get(w.projectId,'review'))d.body.prepend(act(w,'核对上次人工审阅',()=>reviewRecovery(w),{id:'media-review-reconcile'}));
    async function fill(){
      await refresh(w,{renderPage:false});if(!d.element.isConnected)return;list.replaceChildren();const rows=w.catalog.operations??[];if(!rows.length)list.append(node('p','还没有媒体制作记录。'));
      for(const [i,o]of [...rows].reverse().entries()){
        const card=node('article',null,{class:'media-operation-card','data-request-id':o.requestId}),title=node('div',null,{class:'media-operation-heading'});title.append(node('h3',(o.summary?.planName??mediumNames[o.medium]??'媒体')+' · 制作 '+(rows.length-i)),node('span',operationText(o.status),{class:'media-badge'}));card.append(title,node('p','调用 '+(o.usage?.calls??0)+' / '+(o.usage?.maxCalls??0)+' · 同时进行 '+(o.usage?.active??0)+' / '+(o.usage?.maxConcurrent??1),{class:'media-help'}));if(o.reason)card.append(node('p',mediaErrorText({code:o.reason}),{class:'media-help'}));const targets=node('div',null,{class:'media-operation-targets'}),checks=[];
        for(const [j,t]of(o.targets??[]).entries()){const wrap=node('div',null,{class:'media-operation-target'}),check=checkbox(wrap,'第 '+(j+1)+' 项 · '+operationText(t.status)+(t.selectionPending?' · 本次选用待补齐':''),false,{'data-object-id':t.objectId});checks.push({check,objectId:t.objectId});if(t.status==='unknown')wrap.append(act(w,'核对这一项',async()=>{await invoke('reconcileMedia',{projectId:w.projectId,requestId:o.requestId,objectId:t.objectId});await fill();},{className:'media-reconcile-target'}));targets.append(wrap);}card.append(targets);
        const tools=node('div',null,{class:'media-tools'});tools.append(act(w,'更新进度',fill,{className:'media-operation-refresh'}));if(o.canContinue)tools.append(act(w,o.targets?.some(t=>t.selectionPending)?'补齐本次选用':'继续原操作',async()=>{await invoke('continueMedia',{projectId:w.projectId,requestId:o.requestId});await fill();},{className:'media-operation-continue',disabled:!allowed(w,'executeAgent')}));
        if(!['stopped','complete'].includes(o.status)){tools.append(act(w,'停止这次制作',()=>stopOperation(w,o,null,d,fill),{className:'media-operation-stop',disabled:!allowed(w,'controlAgent')}),act(w,'接手勾选项',async()=>{const ids=checks.filter(x=>x.check.checked).map(x=>x.objectId);if(!ids.length){d.message('先勾选需要接手的制作项。');return;}await stopOperation(w,o,ids,d,fill,'takeover');},{className:'media-operation-takeover',disabled:!allowed(w,'controlAgent')}));}
        tools.append(act(w,'查看制作要求',async()=>{const child=o.children?.[0]??o;if(!child.planId)return;w.planId=child.planId;w.revisionId=child.planRevisionId;w.needId=child.requirementIds?.[0]??null;w.mode='review';await d.close();render(w);},{className:'media-operation-open'}));card.append(tools);list.append(card);
      }
    }
    await fill();d.foot.append(act(w,'重新读取进度',fill,{id:'media-operations-refresh'}),act(w,'关闭',()=>d.close(),{id:'media-operations-close'}));
  }
  async function stopOperation(w,operation,objectIds,parent,fill,mode='stop'){
    if(intents.get(w.projectId,'stop'))return operationsDialog(w);
    const d=modal(w,mode==='takeover'?'接手所选制作项':'停止这次制作',{id:'media-stop-dialog'});d.body.append(node('p',(objectIds?'只停止勾选的 '+objectIds.length+' 项。':'停止本次尚未提交的工作，并请求停止正在进行的工作。')+'已有素材、人工意见与其他制作都保留；已发生费用无法撤回。'));d.foot.append(act(w,'取消',()=>d.close(),{id:'media-stop-cancel'}),act(w,'确认停止',async()=>{d.setBusy(true);try{await performIntent(w,'stop','stopMedia',{projectId:w.projectId,commandId:client.uid(),requestId:operation.requestId,objectIds,reason:mode==='takeover'?'创作者接手所选媒体制作':'创作者停止本次媒体制作',mode});d.setBusy(false);await d.close();await fill();parent.message('停止已记录，已有结果保留。');}catch(e){d.setBusy(false);d.error(e);}},{id:'media-stop-confirm',primary:true}));
  }
  async function logDialog(w){const d=modal(w,'媒体工程日志',{id:'media-log-dialog',wide:true});d.body.append(node('p','这里只显示操作、进度和查询编号，不包含密钥、文件路径、剧本正文或服务商的原始回复。',{class:'media-help'}));const pre=node('pre','正在读取…',{class:'media-engineering-log'});d.body.append(pre);try{const result=await invoke('readMediaLog',{projectId:w.projectId});pre.textContent=result.entries.map(e=>[e.requestId,e.medium,e.status,'calls '+(e.usage?.calls??0)+'/'+(e.usage?.maxCalls??0),...(e.targets??[]).map(t=>[t.objectId,t.status,t.diagnostic].filter(x=>typeof x==='string'&&/^[\w.:-]+$/.test(x)).join(' '))].join('\n')).join('\n\n')||'暂无工程记录。';}catch{pre.textContent='暂时无法读取日志，请关闭后重试。';}}
  async function importDialog(w,r){
    const selected=scope(w,r.requirementId),old=intents.get(w.projectId,'import');if(old&&scopeKey(old.input)!==scopeKey(selected))return operationsDialog(w);
    const d=modal(w,'导入'+mediumNames[r.medium]+' · '+r.description,{id:'media-import-dialog',wide:true}),file=node('input',null,{type:'file',accept:r.medium==='image'?'.png,image/png':'.wav,audio/wav',id:'media-import-file'});field(d.body,'选择本地文件',file);d.body.append(node('p',r.medium==='image'?'支持 PNG，最大 16 MiB。预览与取消不会接收文件，也不会调用模型。':'支持音乐、音效、环境声的 PCM WAV，最大 16 MiB。这里不把录音伪装为人声生成。',{class:'media-help'}));
    if(old)d.body.append(node('p','上次的导入记录还在。请先核对，想继续导入时再选一次同一份文件。',{class:'media-callout'}));
    const previewBox=node('div',null,{class:'media-import-preview'}),sourceBox=node('div',null,{class:'media-option-grid'}),description=textInput(sourceBox,'素材说明',old?.input.source?.description??'',{id:'media-import-description'}),creator=textInput(sourceBox,'作者（可不填）',old?.input.source?.creator??'',{id:'media-import-creator'}),origin=textInput(sourceBox,'来源（可不填）',old?.input.source?.origin??'',{id:'media-import-origin'}),permission=textInput(sourceBox,'使用许可说明',old?.input.source?.permission??'',{id:'media-import-permission'});d.body.append(previewBox,sourceBox);
    let timing=null;if(r.medium==='audio'){const box=node('div',null,{class:'media-option-grid'}),anchor=selectInput(box,'相对镜头',r.shotIds.map((id,i)=>[id,'关联镜头 '+(i+1)]),old?.input.timing?.anchorShotId??r.shotIds[0]??'',{id:'media-import-anchor'}),start=textInput(box,'从镜头内第几毫秒开始',String(old?.input.timing?.startMs??0),{type:'number',min:'0',id:'media-import-start'}),duration=textInput(box,'计划使用时长（毫秒）',String(old?.input.timing?.intendedDurationMs??5000),{type:'number',min:'1',id:'media-import-duration'});timing={anchor,start,duration};d.body.append(box);}
    let preview=null,base64=null,fileEpoch=0,url=null,accepted=false;
    const setCanConfirm=()=>{confirm.dataset.locked=accepted?'true':'false';confirm.disabled=!preview||!permission.value.trim()||!description.value.trim()||accepted;};
    d.onClose(()=>{fileEpoch++;if(url)URL.revokeObjectURL(url);});
    async function acceptResult(result){intents.clear(w.projectId,'import',result.requestId??intents.get(w.projectId,'import')?.input.commandId);d.setBusy(false);await d.close();w.needId=r.requirementId;w.materials.delete(scopeKey(scope(w)));w.selectedCandidate=candidateKey(result);w.comparedCandidate=null;w.mode='review';await refresh(w,{renderPage:false});render(w);report(w,'素材已导入，可以先看看。');}
    async function reconcile(){const pending=intents.get(w.projectId,'import');if(!pending)return;const result=await invoke('readMediaOperation',{projectId:w.projectId,requestId:pending.input.commandId});if(result.status==='complete'&&result.result){await acceptResult({...result.result,requestId:pending.input.commandId});return true;}accepted=false;setCanConfirm();d.message(result.status==='absent'?'还没有导入。请选回同一份文件再重试。':'已找到上次导入的记录。选回同一文件可以接着导入，不会重复添加。');return false;}
    file.onchange=async()=>{const picked=file.files?.[0],ticket=++fileEpoch;preview=null;base64=null;setCanConfirm();previewBox.replaceChildren();if(url){URL.revokeObjectURL(url);url=null;}if(!picked)return;if(picked.size>16*1024*1024){d.message('当前接收上限为 16 MiB，请选择支持大小的文件。');return;}d.message('正在验证所选文件…');try{const bytes=new Uint8Array(await picked.arrayBuffer());if(ticket!==fileEpoch||!d.element.isConnected)return;let binary='';for(let at=0;at<bytes.length;at+=32768)binary+=String.fromCharCode(...bytes.subarray(at,at+32768));const encoded=btoa(binary),result=await invoke('previewMediaFile',{...selected,medium:r.medium,base64:encoded});if(ticket!==fileEpoch||!d.element.isConnected)return;const pending=intents.get(w.projectId,'import');if(pending&&pending.input.fileHash!==result.contentHash){d.message('这不是上次选的文件。请选回原文件，或先核对并结束还没开始的导入。');return;}preview=result;base64=encoded;url=URL.createObjectURL(picked);const media=node(r.medium==='image'?'img':'audio',null);media.src=url;if(r.medium==='image')media.alt='待导入图片预览';else media.controls=true;previewBox.append(media,node('p','文件已通过检查，等待明确接收。',{class:'media-help'}));if(!description.value)description.value=picked.name.replace(/\.[^.]+$/,'');d.message('仅已预览。填写来源许可并确认后，才保存为素材候选。');setCanConfirm();}catch(e){if(ticket===fileEpoch)d.error(e);}};
    const confirm=act(w,'确认接收这份文件',async()=>{
      if(!preview||accepted)return;const timingValue=timing?{anchorShotId:timing.anchor.value,startMs:Number(timing.start.value),intendedDurationMs:Number(timing.duration.value)}:null;if(timingValue&&(!Number.isSafeInteger(timingValue.startMs)||timingValue.startMs<0||!Number.isSafeInteger(timingValue.intendedDurationMs)||timingValue.intendedDurationMs<1)){d.message('请填写有效的镜头起点和使用时长。');return;}
      let record;try{record=intents.freeze(w.projectId,'import',{...selected,commandId:client.uid(),medium:r.medium,previewHash:preview.previewHash,fileHash:preview.contentHash,source:{description:description.value.trim(),creator:creator.value.trim()||null,origin:origin.value.trim()||null,permission:permission.value.trim()},...(timingValue?{timing:timingValue}:{})});}catch(e){d.error(e);return;}accepted=true;confirm.dataset.locked='true';d.setBusy(true);
      try{const check=await invoke('readMediaOperation',{projectId:w.projectId,requestId:record.input.commandId});if(check.status==='complete'&&check.result){await acceptResult({...check.result,requestId:record.input.commandId});return;}const {fileHash,...input}=record.input;if(fileHash!==preview.contentHash)throw Error('原文件不一致');const result=await invoke('importMediaFile',{...input,base64});await acceptResult(result);}catch(e){intents.uncertain(w.projectId,'import');d.setBusy(false);d.error(e);if(!d.element.querySelector('#media-import-reconcile'))d.foot.append(act(w,'核对这次接收',reconcile,{id:'media-import-reconcile'}));}
    },{id:'media-import-confirm',primary:true});confirm.disabled=true;
    for(const input of [description,permission])input.oninput=setCanConfirm;d.foot.append(act(w,'取消',()=>d.close(),{id:'media-import-cancel'}),confirm);if(old){d.foot.append(act(w,'核对这次接收',reconcile,{id:'media-import-reconcile'}));for(const control of sourceBox.querySelectorAll('input'))control.readOnly=true;}
  }
  async function reuseDialog(w,r){
    if(intents.get(w.projectId,'reuse'))return operationsDialog(w);
    const d=modal(w,'复用已获准的'+mediumNames[r.medium],{id:'media-reuse-dialog',wide:true}),sources=(w.catalog.reuseSources??[]).filter(s=>s.kind===r.medium&&(r.medium!=='audio'||s.spokenText===r.cue?.source?.text));
    d.body.append(node('p','这里只列本机已登记的视频或同台词配音来源。确认后新增当前需求的候选，并保留原素材及许可。',{class:'media-help'}));
    if(!sources.length){d.body.append(node('p','当前没有符合这项需求的已登记复用来源。可以关闭后明确准备新的'+mediumNames[r.medium]+'。',{class:'media-empty'}));return;}
    const choose=selectInput(d.body,'已登记来源',sources.map((s,i)=>[s.originHash,'来源 '+(i+1)+' · '+mediaProviderLabel(s.provider)]),sources[0].originHash,{id:'media-reuse-source'}),details=node('section',null,{class:'media-callout',id:'media-reuse-details'}),usage=textInput(d.body,'本次用途',r.description,{id:'media-reuse-usage'});d.body.append(details);
    function showSource(){const s=sources.find(s=>s.originHash===choose.value);details.replaceChildren(node('p','提供方：'+mediaProviderLabel(s.provider)),node('p','许可：'+s.permission));if(s.spokenText)details.append(node('p','台词原文 · '+s.spokenText),node('p','本次原声音身份：'+referenceNames(w,[{...r.cue.voice,role:'voice'}])),node('p','接收时还会逐字核对原声音资料；不会按名称猜配或更改人物声音。'));}
    choose.onchange=showSource;showSource();let timing=null;
    if(r.medium==='audio'){
      const material=await invoke('readMediaMaterials',scope(w,r.requirementId));if(!d.element.isConnected)return;const saved=material.candidates.find(c=>c.source==='reuse')?.basis?.timing,box=node('div',null,{class:'media-option-grid'}),anchor=selectInput(box,'相对镜头',r.shotIds.map((id,i)=>[id,'关联镜头 '+(i+1)]),saved?.anchorShotId??r.shotIds[0]??'',{id:'media-reuse-anchor'}),start=textInput(box,'从镜头内第几毫秒开始',String(saved?.startMs??0),{type:'number',min:'0',max:'3600000',id:'media-reuse-start'}),duration=textInput(box,'计划使用时长（毫秒）',String(saved?.intendedDurationMs??5000),{type:'number',min:'1',max:'60000',id:'media-reuse-duration'});timing={anchor,start,duration};d.body.append(box);if(saved){for(const control of [anchor,start,duration])control.disabled=true;d.body.append(node('p','此需求已有复用素材，追加候选保留原时间安排。',{class:'media-help'}));}
    }
    d.foot.append(act(w,'取消',()=>d.close(),{id:'media-reuse-cancel'}),act(w,'确认复用',async()=>{
      const timingValue=timing?{anchorShotId:timing.anchor.value,startMs:Number(timing.start.value),intendedDurationMs:Number(timing.duration.value)}:null;
      if(timingValue&&(!Number.isSafeInteger(timingValue.startMs)||timingValue.startMs<0||timingValue.startMs>3600000||!Number.isSafeInteger(timingValue.intendedDurationMs)||timingValue.intendedDurationMs<1||timingValue.intendedDurationMs>60000)){d.message('镜头起点须在 0–3600000 毫秒内，使用时长须在 1–60000 毫秒内。');return;}
      d.setBusy(true);try{const result=await performIntent(w,'reuse','reuseMedia',{...scope(w,r.requirementId),commandId:client.uid(),originHash:choose.value,usage:usage.value.trim()||r.description,...(timingValue?{timing:timingValue}:{})});d.setBusy(false);await d.close();w.needId=r.requirementId;w.materials.delete(scopeKey(scope(w)));w.selectedCandidate=candidateKey(result);w.comparedCandidate=null;w.mode='review';await refresh(w,{renderPage:false});render(w);report(w,'已复用为当前需求的新候选，原素材仍保留。');}catch(e){d.setBusy(false);d.error(e);}
    },{id:'media-reuse-confirm',primary:true}));
  }
  const poll=createWorkPoll({delay:2500,
    needed:()=>!!current&&active(current)&&(current.catalog?.operations??[]).some(op=>['pending','running'].includes(op.status)),
    read:()=>refresh(current,{renderPage:false})});
  return {
    async mount(view,host,{mode='review',production=null,sourceKey=null,selectedShotKeys=[],dirty=false}={}){
      const ticket=++mountEpoch,w=workspace(view.position.projectId),changed=current!==w,wasAttached=w.root?.isConnected;
      const target=mediaTargetLocation(view)??view.mediaTarget;
      const targetKey=target?scopeKey(target)+'/'+candidateKey(target):null;
      const retarget=targetKey!==w.navigationTargetKey||Boolean(target&&scopeKey(target)!==scopeKey(scope(w)));
      if(changed)poll.stop();current=w;w.routeId=view.position.routeId;if(wasAttached&&!changed&&!production&&!retarget&&w.mode===mode&&host.firstElementChild===w.root){poll.sync();return;}w.actions=view.catalog.actions??[];w.episodes=view.catalog.episodes??[];w.navigationTargetKey=targetKey;if(retarget){w.navigationTarget=target;if(target){w.planId=target.planId;w.revisionId=target.planRevisionId;w.needId=target.requirementId;w.selectedCandidate=target.revisionId?candidateKey(target):null;w.comparedCandidate=null;w.mode='review';}}
      if(production?.id){const incomingKey=production.id+'/'+production.version,sourceChanged=sourceKey&&sourceKey!==w.sourceKey;if(w.productionKey!==incomingKey||sourceChanged){w.production=copy(production);w.productionKey=incomingKey;const sourcePlan=production.plans?.find(p=>p.sourceKey===sourceKey);w.planId=sourcePlan?.objectId??null;w.revisionId=sourcePlan?.revisionId??null;w.needId=null;w.sceneKey='';w.selected.clear();}w.sourceKey=sourceKey;w.productionDirty=dirty;if(selectedShotKeys.length)w.pendingShotKeys=[...selectedShotKeys];}
      w.mode=target?'review':mode;if(!w.root)w.root=node('section',null,{id:'studio-media',class:'media-workspace','aria-label':'媒体制作与素材审阅'});if(host.firstElementChild!==w.root)host.replaceChildren(w.root);if(w.catalog)initialChoice(w);render(w);if(!w.loaded||!w.catalog){await refresh(w);if(ticket!==mountEpoch)return;}else if(production||retarget)await refresh(w);if(ticket!==mountEpoch)return;poll.sync();
    },
    lastMaterial(projectId,routeId){
      const w=workspaces.get(projectId);
      if(w?.mode==='review'&&w.needId&&w.routeId===routeId&&w.catalog&&!w.locationError)return filmMaterial(w);
      const saved=client.get('film-material/'+projectId+'/'+routeId);
      return saved?.projectId===projectId?saved:null;
    },
    async openImageTest({projectId,serviceId,revision}){const w=current;if(!w||w.projectId!==projectId){notify('请先在作品里选好要画哪一张图，再试生成。');return false;}await refresh(w,{renderPage:false});const r=need(w);if(!r||r.medium!=='image'){report(w,'请先在「素材」里选好要画哪一张图，再试生成。');return false;}const profileId='service:'+serviceId+':'+revision+':image';if(!w.catalog.configuration.profiles.some(p=>p.id===profileId&&p.available)){report(w,'这项服务的图片配置暂不可用，请重新读取服务设置。',true);return false;}await generationDialog(w,{medium:'image',requirements:[r],testProfileId:profileId});return true;},
    async refreshConfiguration(){if(current)await refresh(current);},
    unmount(){poll.stop();mountEpoch++;const w=current;if(w){w.loadEpoch++;w.readState.invalidate();w.materialEpoch++;revoke(w);}current=null;composing=false;for(const d of dialogs)d.dispatchEvent(new Event('cancel',{cancelable:true}));},
    beforeLeave(){if(composing)throw Error('请先完成正在输入的文字，再切换位置。');},
    get unsettled(){return [...workspaces.values()].some(w=>hasUnsentMediaNotes(w.notes,w.savedNotes)||['start','review','import','select','stop','reuse'].some(k=>intents.get(w.projectId,k)));},
    destroy(){this.unmount();workspaces.clear();},get current(){return current;}
  };
}
