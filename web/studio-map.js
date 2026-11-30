import {groupCreationDocuments} from './studio-state.js';

const PAGE_SIZE=30;
const purposeNames={intent:'创作意图',reference:'文字资料',setting:'人物与设定',outline:'大纲',script:'剧本',unspecified:'文稿'};
const revisionName=r=>r?.displayName??r?.versionName??(r?.versionNumber?'第 '+r.versionNumber+' 稿':'未命名稿');
const identity=p=>JSON.stringify([p?.projectId,p?.routeId,p?.objectId,p?.directionId,p?.revisionId]);
const el=(tag,text,attrs={})=>{const n=document.createElement(tag);if(text!==undefined&&text!==null)n.textContent=text;for(const [key,value]of Object.entries(attrs))if(value!==undefined&&value!==null)n.setAttribute(key,String(value));return n;};
const option=(value,label)=>el('option',label,{value});
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const number=(value,fallback=0)=>Number.isFinite(value)?value:fallback;
const refKey=ref=>ref?.kind==='draft'?'draft/'+ref.objectId+'/'+ref.branchId:'revision/'+ref?.objectId+'/'+ref?.revisionId;
const exactRef=ref=>ref?.objectId&&ref?.revisionId?{objectId:ref.objectId,revisionId:ref.revisionId}:null;
const refsOf=value=>(value?.inputs??[]).filter(exactRef);

export function storyDocumentPanel(document={}){
  if(['intent','reference'].includes(document.purpose))return 'creative';
  if(document.purpose==='outline')return document.episodeId?'episodes':'outline';
  if(document.purpose==='setting')return 'outline';
  return document.purpose==='script'?'script':'overview';
}

// The shared material lane remains available when an episode is selected.
// Names are labels only: grouping, filtering and links always keep object IDs.
export function groupStoryDocuments(documents=[],episodes=[],{query='',episodeId='all',processIds=[]}={}){
  const search=String(query).trim().toLocaleLowerCase(),process=new Set(processIds),episodeMap=new Map(episodes.map(e=>[e.objectId,e]));
  const groups=new Map(),all=[...episodes].sort((a,b)=>(a.position??Infinity)-(b.position??Infinity));
  groups.set('project',{id:'project',name:'公共资料与全片文稿',documents:[]});
  for(const e of all)groups.set(e.objectId,{id:e.objectId,name:e.name,documents:[]});
  const materials=[];
  for(const d of documents){
    if(d.trashed)continue;
    if(episodeId!=='all'&&d.episodeId&&d.episodeId!==episodeId)continue;
    if(episodeId==='project'&&d.episodeId)continue;
    const episode=episodeMap.get(d.episodeId),label=[d.name,episode?.name,purposeNames[d.purpose]].filter(Boolean).join(' ').toLocaleLowerCase();
    if(search&&!label.includes(search))continue;
    if(process.has(d.objectId)){materials.push(d);continue;}
    const key=d.episodeId??'project';
    if(!groups.has(key))groups.set(key,{id:key,name:'其他分集',documents:[]});
    groups.get(key).documents.push(d);
  }
  return {groups:[...groups.values()].filter(g=>g.documents.length),process:materials};
}

export function storyHistoryPage(total,offset=0,limit=PAGE_SIZE){
  total=Math.max(0,Math.floor(number(total)));limit=clamp(Math.floor(number(limit,PAGE_SIZE)),1,100);
  const last=total?Math.floor((total-1)/limit)*limit:0;
  offset=clamp(Math.floor(Math.max(0,number(offset))/limit)*limit,0,last);
  return {offset,limit,previous:offset?Math.max(0,offset-limit):null,next:offset+limit<total?offset+limit:null,start:total?offset+1:0,end:Math.min(total,offset+limit),total};
}

// Only draw a reference when the displayed source is the exact saved revision.
// A historical source must not be drawn as a link to a newer route selection.
export function storyReferenceEdges(documents=[]){
  const selected=new Map(documents.map(d=>[d.objectId,d.revisionId])),seen=new Set(),edges=[];
  for(const target of documents)for(const source of refsOf(target.inputs?target:target.revision)){
    if(source.objectId===target.objectId||selected.get(source.objectId)!==source.revisionId)continue;
    const key=source.objectId+'/'+target.objectId+'/'+source.revisionId;
    if(!seen.has(key)){seen.add(key);edges.push({from:source.objectId,to:target.objectId,revisionId:source.revisionId});}
  }
  return edges;
}

const errors={
  STORY_ROUTE_CONFLICT:'这条故事刚有新的选稿或版本。请重新读取地图，核对后再确认。',
  STORY_DOCUMENT_CONFLICT:'这篇文稿的写作位置刚有变化。请重新读取，再选择要继续的稿件。',
  VERSION_CONFLICT:'名称或文稿位置刚有变化。请重新读取后再改名。',
  REVISION_NAME_CONFLICT:'版本名称刚被修改。请重新读取后再命名。',
  STORY_DOCUMENT_NOT_FOUND:'这条故事中暂时没有这篇文稿。可以返回总览查看。',
  STORY_ROUTE_NOT_FOUND:'这条故事暂时无法读取。请重新读取故事列表。',
  STORY_DIRECTION_MISMATCH:'这份写法不属于当前故事，请返回历程重新选择。',
  STORY_DRAFT_NOT_FOUND:'这份写法目前没有可读取的人工草稿，保存版本仍可回看。',
  DOCUMENT_TRASHED:'这篇文稿已移到项目回收站，准确历史仍可阅读。恢复后才能继续写。',
  ACTION_NOT_ALLOWED:'当前成员没有修改文稿的权限，仍可回看已保存的稿件。',
  DRAFT_CONFLICT:'正在写的文字需要先核对另一份修改。关闭地图后可在原编辑器处理。',
  HEAD_CONFLICT:'正在写的稿件有新版本。关闭地图后核对原编辑器，再继续。',
  CONNECTION_UNCERTAIN:'连接中断，结果还未确认。再次确认会核对原请求，不会重复操作。',
  FORBIDDEN:'当前会话不能完成此操作。原稿与浏览位置仍保留。',
  INVALID_MEMBER_SESSION:'当前会话需要重新进入工作台。原稿与历史仍保留。',
};

export function createStudioMap({client,getView,notify=()=>{},guard=async()=>{},navigate,renderDocument,renderComparison,host=document.body,getDraft=()=>null,onOpen=()=>{},onReference,onReview,onClose=({restoreFocus,opener})=>{if(restoreFocus&&opener?.isConnected)opener.focus({preventScroll:true});}}){
  let dialog=null,actionDialog=null,body=null,status=null,routeSelect=null,returnFocus=null,epoch=0,busy=false,reading=false,destroyed=false,scrollTimer=null,viewport=null,world=null,worldFrame=null,returnScroll=0;
  let state=null,routes=[],route=null,history=null,reader=null,comparison=null,origin='',trail=[];
  const cache=new Map();
  const view=()=>getView?.();
  const activeRoute=()=>view()?.position.routeId??view()?.catalog.storyRoute?.routeId;
  const allowed=()=>view()?.catalog.actions?.includes('edit')===true;
  const sameProject=()=>Boolean(dialog&&state?.projectId===view()?.position.projectId);
  const valid=ticket=>sameProject()&&ticket===epoch&&identity(view()?.position)===origin;
  const routeDoc=(id=state?.objectId)=>route?.documents?.find(d=>d.objectId===id);
  const doc=(id=state?.objectId)=>routeDoc(id)??view()?.listing.documents?.find(d=>d.objectId===id);
  const documentName=id=>doc(id)?.name??(reader?.objectId===id?reader.documentName:null)??'来源文稿';
  const invoke=(method,input)=>client.invoke(method,{projectId:state.projectId,...input});
  const message=(error,reading=false)=>errors[error?.code]??(reading?'这次读取没有完成。请确认工作台仍在运行，再重新读取。':'操作暂未完成。原稿与其他写法仍保留，请重试核对结果。');
  const btn=(id,label,fn,{primary=false,quiet=false,disabled=false,mutation=false,title}={})=>{
    const b=el('button',label,{id:id?'studio-map-'+id:undefined,type:'button',class:'sm-button'+(primary?' sm-primary':'')+(quiet?' sm-quiet':''),title,'aria-label':['−','＋'].includes(label)?title:undefined});
    b.disabled=disabled||(mutation&&(busy||reading));b._mapDisabled=disabled;if(mutation)b.dataset.mutation='true';b.onclick=fn;return b;
  };
  const pill=(text,accent=false)=>el('span',text,{class:'sm-pill'+(accent?' sm-accent':'')});
  const prose=(target,text)=>{if(renderDocument)renderDocument(target,text??'');else target.textContent=text??'';};
  const key=routeId=>'studio-map/'+state.projectId+(routeId?'/'+routeId:'');
  function persisted(){
    if(!state)return null;
    return {version:1,routeId:state.routeId,objectId:state.objectId,level:state.level,offset:state.offset,query:state.query,episodeId:state.episodeId,processOpen:state.processOpen,readerRef:state.readerRef,compareRefs:state.compareRefs,canvas:state.canvas};
  }
  function remember(){if(!state)return;captureScroll();const p=persisted();client.put?.(key(),p);if(state.routeId)client.put?.(key(state.routeId),p);}
  function clean(value={}){
    const refs=(value.compareRefs??[]).filter(r=>r?.objectId&&(r.revisionId||r.branchId)).slice(0,2).map(r=>r.kind==='draft'?{kind:'draft',objectId:r.objectId,branchId:r.branchId}:{kind:'revision',objectId:r.objectId,revisionId:r.revisionId});
    return {objectId:value.objectId??null,level:['overview','history','read','compare'].includes(value.level)?value.level:'overview',offset:Math.max(0,Math.floor(number(value.offset)/PAGE_SIZE)*PAGE_SIZE),query:typeof value.query==='string'?value.query.slice(0,160):'',episodeId:typeof value.episodeId==='string'?value.episodeId:'all',processOpen:value.processOpen===true,readerRef:value.readerRef?.objectId&&(value.readerRef.revisionId||value.readerRef.branchId)?(value.readerRef.kind==='draft'?{kind:'draft',objectId:value.readerRef.objectId,branchId:value.readerRef.branchId}:{kind:'revision',objectId:value.readerRef.objectId,revisionId:value.readerRef.revisionId}):null,compareRefs:refs,canvas:Object.fromEntries(['overview','history'].map(k=>[k,{zoom:clamp(number(value.canvas?.[k]?.zoom,1),.65,1.5),left:Math.max(0,number(value.canvas?.[k]?.left)),top:Math.max(0,number(value.canvas?.[k]?.top))}]))};
  }
  function captureScroll(){if(viewport&&state?.canvas[state.level]){state.canvas[state.level].left=viewport.scrollLeft;state.canvas[state.level].top=viewport.scrollTop;}}
  function clearCanvas(){clearTimeout(scrollTimer);viewport=null;world=null;worldFrame=null;}
  function setStatus(text='',error=false){if(status){status.textContent=text;status.classList.toggle('sm-error',error);status.setAttribute('role',error?'alert':'status');}}
  function mapControls(){for(const n of dialog?.querySelectorAll('[data-mutation]')??[])n.disabled=n._mapDisabled||busy||reading;}
  function setBusy(value){busy=value;dialog?.setAttribute('aria-busy',String(value||reading));mapControls();if(actionDialog)for(const n of actionDialog.querySelectorAll('button,input,select'))n.disabled=value;}
  function closeAction(){if(actionDialog){const previous=actionDialog._returnFocus;actionDialog.close();actionDialog.remove();actionDialog=null;if(previous?.isConnected)previous.focus({preventScroll:true});}}
  function dismiss(){if(!busy)close();}
  function close({restoreFocus=true}={}){
    if(!dialog)return;remember();epoch++;clearCanvas();closeAction();dialog.remove();dialog=null;
    cache.clear();reader=null;comparison=null;history=null;busy=false;reading=false;
    onClose({restoreFocus,opener:returnFocus});returnFocus=null;
  }
  function openAction(title){
    closeAction();const box=el('dialog',null,{id:'studio-map-action-dialog',class:'sm-action-dialog','aria-labelledby':'studio-map-action-title'}),form=el('form',null,{id:'studio-map-action-form'}),heading=el('h2',title,{id:'studio-map-action-title'}),error=el('p','',{id:'studio-map-action-error',class:'sm-form-error',role:'alert'});
    box._returnFocus=document.activeElement;form.append(heading);box.append(form);document.body.append(box);actionDialog=box;box.oncancel=e=>{e.preventDefault();if(!busy)closeAction();};box.showModal();return {box,form,error};
  }
  function operationKey(method,input){return ['story-map',state.projectId,method,input.routeId??'',input.objectId??'',input.revisionId??'',input.branchId??''].join('/');}
  async function mutation(method,input,onSuccess,formError){
    if(busy||reading||!sameProject()||!allowed())return false;
    const ticket=epoch,requestKey=operationKey(method,input),pending=client.get?.('request/'+requestKey),frozen=pending?.input??{projectId:state.projectId,commandId:client.uid(),...input};
    setBusy(true);setStatus('正在确认…');
    try{
      if(await guard()===false||!valid(ticket))return false;
      const result=await client.operation(requestKey,method,frozen);
      if(!valid(ticket))return false;
      closeAction();setBusy(false);setStatus();await onSuccess(result,frozen);return true;
    }catch(error){if(valid(ticket)){const text=message(error);if(formError)formError.textContent=text;setStatus(text,true);notify(text,true);}return false;}
    finally{if(dialog){setBusy(false);if(actionDialog&&client.get?.('request/'+requestKey)){for(const n of actionDialog.querySelectorAll('input,select'))n.disabled=true;const confirm=actionDialog.querySelector('#studio-map-action-confirm');if(confirm)confirm.textContent='核对上次操作';}}}
  }
  async function travel(position){
    if(busy||reading||!sameProject())return false;const ticket=epoch;setBusy(true);
    try{if(await guard()===false||!valid(ticket))return false;const target=dialog,result=await navigate(position);if(result===true&&dialog===target)close();return result===true;}
    catch(error){if(valid(ticket))setStatus(message(error),true);return false;}finally{if(dialog)setBusy(false);}
  }
  const positionFor=(d,extra={})=>({projectId:state.projectId,routeId:state.routeId,objectId:d?.objectId??null,directionId:d?.branchId??null,revisionId:null,episode:d?.episodeId??'project',panel:storyDocumentPanel(d),...extra});
  async function external(callback,payload,mutating=false){
    if(!callback||busy||reading||!sameProject())return;const ticket=epoch;
    if(mutating)setBusy(true);
    try{if(mutating&&(await guard()===false||!valid(ticket)))return;const target=dialog,result=await callback(payload);if(result===true&&dialog===target)close();}
    catch(error){if(valid(ticket))setStatus(message(error,!mutating),true);}
    finally{if(mutating&&dialog)setBusy(false);}
  }
  function renderShell(){
    const focused=dialog.contains(document.activeElement);
    clearCanvas();dialog.replaceChildren();const header=el('header',null,{class:'sm-header'}),brand=el('div',null,{class:'sm-brand'});
    if(trail.length)brand.append(btn('header-back','返回',back,{quiet:true}));
    brand.append(el('h2','故事地图',{id:'studio-map-title',tabindex:'-1'}));
    const controls=el('div',null,{class:'sm-header-actions'}),routeField=el('label',null,{class:'sm-route-field',for:'studio-map-route'});routeField.append(el('span','查看故事路线'));
    routeSelect=el('select',null,{id:'studio-map-route','aria-label':'查看故事路线'});for(const r of routes)routeSelect.append(option(r.routeId,r.name+(r.routeId===activeRoute()?' · 正在写':'')));routeSelect.value=state.routeId??'';routeSelect.onchange=()=>browseRoute(routeSelect.value);routeField.append(routeSelect);
    controls.append(routeField,btn('close','返回写作',dismiss,{primary:true,title:'返回写作（Esc）'}));header.append(brand,controls);
    const toolbar=el('nav',null,{class:'sm-toolbar','aria-label':'故事地图视图'}),tabs=el('div',null,{class:'sm-tabs'});
    for(const [level,label]of [['overview','故事稿件'],['history','稿件历程']]){const b=btn('tab-'+level,label,()=>level==='overview'?browseOverview():showHistory(state.objectId,0,{allRoutes:true,push:true}),{quiet:true,disabled:level==='history'&&!state.objectId});b.setAttribute('aria-current',state.level===level?'page':'false');tabs.append(b);}
    const actions=el('div',null,{class:'sm-row'});actions.append(btn('new-route','另开一条故事',()=>nameForm('fork'),{disabled:!allowed()||!route,mutation:true}));
    const manage=el('details',null,{class:'sm-manage'});manage.append(el('summary','整理故事'));
    const menu=el('div',null,{class:'sm-menu'});menu.append(btn('rename-route','给故事改名',()=>nameForm('route'),{disabled:!allowed()||!route,mutation:true}));
    menu.append(btn('refresh','重新读取',refresh,{quiet:true}));manage.append(menu);actions.append(manage);toolbar.append(tabs,actions);
    body=el('div',null,{id:'studio-map-body',class:'sm-body', 'data-map-level':state.level});status=el('p','',{id:'studio-map-status',class:'sm-status',role:'status','aria-live':'polite'});
    const footer=el('footer',null,{class:'sm-footer'});footer.append(el('span','回看与比较不会改变写作位置'),status);
    dialog.append(header,toolbar,body,footer);
    if(focused)brand.querySelector('h2').focus({preventScroll:true});
  }
  function loading(text){reading=true;if(!body)renderShell();body.setAttribute('aria-busy','true');mapControls();setStatus(text);}
  function readError(error,retry,ticket){if(!valid(ticket))return;reading=false;mapControls();dialog?.setAttribute('aria-busy',String(busy));body.setAttribute('aria-busy','false');setStatus(message(error,true),true);const box=el('div',null,{class:'sm-empty'});box.append(el('h3','暂时没有读完'),el('p',message(error,true)),btn('retry','重新读取',retry));body.replaceChildren(box);}
  function finishRender(){reading=false;mapControls();dialog?.setAttribute('aria-busy',String(busy));body?.setAttribute('aria-busy','false');setStatus();if(returnScroll){body.scrollTop=returnScroll;returnScroll=0;}remember();}
  async function loadRoute(routeId,settings){
    if(!sameProject())return;const ticket=++epoch;loading('正在读取故事稿件…');
    try{
      const listed=await invoke('listStoryRoutes',{});if(!valid(ticket))return;routes=Array.isArray(listed)?listed:listed.routes??[];
      const chosen=routes.find(r=>r.routeId===routeId)??routes.find(r=>r.routeId===activeRoute())??routes.find(r=>r.isDefault)??routes[0];
      if(!chosen){route=null;renderShell();body.append(el('div','还没有可查看的故事路线。',{class:'sm-empty'}));finishRender();return;}
      const loaded=await invoke('readStoryRoute',{routeId:chosen.routeId});if(!valid(ticket))return;
      route=loaded;state.routeId=chosen.routeId;history=null;reader=null;comparison=null;
      Object.assign(state,settings);
      state.objectId=routeDoc(state.objectId)?.objectId??routeDoc(view()?.position.objectId)?.objectId??route.documents.find(d=>!d.trashed&&d.purpose==='script')?.objectId??route.documents.find(d=>!d.trashed)?.objectId??null;
      renderShell();await showSavedLevel();
    }catch(error){readError(error,()=>loadRoute(routeId,settings),ticket);}
  }
  async function showSavedLevel(){
    if(state.level==='read'&&state.readerRef)return showReader(state.readerRef,false);
    if(state.level==='compare'&&state.compareRefs.length===2)return showCompare(state.compareRefs,false);
    if(state.level==='history'&&state.objectId)return showHistory(state.objectId,state.offset,{allRoutes:state.allRoutes});
    showOverview();
  }
  async function browseRoute(routeId){
    if(busy)return;
    const focused=document.activeElement===routeSelect;
    remember();trail=[];returnScroll=0;
    const settings=clean(client.get?.(key(routeId))??{});
    await loadRoute(routeId,{...settings,level:'overview',objectId:null});
    if(focused&&dialog)routeSelect.focus({preventScroll:true});
  }
  function browseOverview(){
    if(state.level==='overview'||busy)return;
    pushLocation();showOverview();
  }
  async function back(){
    if(busy)return;
    const previous=trail.pop();
    if(!previous){showOverview();return;}
    returnScroll=previous.scroll;
    Object.assign(state,previous);
    await showSavedLevel();
  }
  function pushLocation(){trail.push({level:state.level,objectId:state.objectId,offset:state.offset,readerRef:state.readerRef,compareRefs:state.compareRefs,allRoutes:state.allRoutes,scroll:body?.scrollTop??0});if(trail.length>20)trail.shift();}
  function heading(title,subtitle){const row=el('div',null,{class:'sm-title-row'}),titles=el('div');titles.append(el('h3',title),el('p',subtitle,{class:'sm-muted'}));row.append(titles);return row;}
  function canvasControls(){
    const row=el('div',null,{class:'sm-canvas-tools'});row.append(el('span','拖动空白处平移 · Ctrl / ⌘ + 滚轮缩放',{class:'sm-pan-hint'}),btn('zoom-out','−',()=>zoomBy(-.1),{title:'缩小地图'}),el('output',Math.round(state.canvas[state.level].zoom*100)+'%',{id:'studio-map-zoom','aria-label':'地图缩放'}),btn('zoom-in','＋',()=>zoomBy(.1),{title:'放大地图'}),btn('reset','适合窗口',resetCanvas,{quiet:true}),btn('locate','定位正在写',locateCurrent,{quiet:true}));return row;
  }
  function canvas(width,height){
    viewport=el('div',null,{id:'studio-map-canvas',class:'sm-canvas',tabindex:'0',role:'region','aria-label':'故事地图画布，可用方向键平移，加减号缩放，Home 重置'});
    worldFrame=el('div',null,{class:'sm-world-frame'});world=el('div',null,{class:'sm-world'});world.style.width=width+'px';world.style.height=height+'px';worldFrame.append(world);viewport.append(worldFrame);body.append(viewport);
    const saved=state.canvas[state.level];applyZoom(saved.zoom);viewport.scrollLeft=saved.left;viewport.scrollTop=saved.top;
    viewport.addEventListener('scroll',()=>{captureScroll();clearTimeout(scrollTimer);scrollTimer=setTimeout(remember,150);},{passive:true});
    let pan=null;viewport.addEventListener('pointerdown',e=>{if(e.button!==0||e.target.closest('button,a,input,select,summary'))return;pan={id:e.pointerId,x:e.clientX,y:e.clientY,left:viewport.scrollLeft,top:viewport.scrollTop};viewport.setPointerCapture(e.pointerId);viewport.classList.add('sm-panning');});
    viewport.addEventListener('pointermove',e=>{if(!pan||e.pointerId!==pan.id)return;viewport.scrollLeft=pan.left-(e.clientX-pan.x);viewport.scrollTop=pan.top-(e.clientY-pan.y);});
    const stop=()=>{pan=null;viewport?.classList.remove('sm-panning');};viewport.addEventListener('pointerup',stop);viewport.addEventListener('pointercancel',stop);
    viewport.addEventListener('wheel',e=>{if(!e.ctrlKey&&!e.metaKey)return;e.preventDefault();zoomBy(e.deltaY<0?.08:-.08);},{passive:false});
    viewport.onkeydown=e=>{if(e.target!==viewport)return;if(['+','=','-','0','Home'].includes(e.key)){e.preventDefault();e.key==='Home'||e.key==='0'?resetCanvas():zoomBy(e.key==='-'?-.1:.1);}else if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();viewport.scrollLeft+=(e.key==='ArrowRight'?80:e.key==='ArrowLeft'?-80:0);viewport.scrollTop+=(e.key==='ArrowDown'?80:e.key==='ArrowUp'?-80:0);}};
    return world;
  }
  function applyZoom(value){if(!world||!viewport)return;const p=state.canvas[state.level];p.zoom=clamp(value,.65,1.5);world.style.transform='scale('+p.zoom+')';worldFrame.style.width=(parseFloat(world.style.width)*p.zoom)+'px';worldFrame.style.height=(parseFloat(world.style.height)*p.zoom)+'px';const output=dialog.querySelector('#studio-map-zoom');if(output)output.textContent=Math.round(p.zoom*100)+'%';}
  function zoomBy(change){if(!viewport)return;const before=state.canvas[state.level].zoom,cx=(viewport.scrollLeft+viewport.clientWidth/2)/before,cy=(viewport.scrollTop+viewport.clientHeight/2)/before;applyZoom(before+change);const after=state.canvas[state.level].zoom;viewport.scrollLeft=cx*after-viewport.clientWidth/2;viewport.scrollTop=cy*after-viewport.clientHeight/2;remember();}
  function resetCanvas(){
    if(!viewport||!world)return;
    applyZoom(Math.min(1,viewport.clientWidth/parseFloat(world.style.width)));
    viewport.scrollLeft=0;viewport.scrollTop=0;remember();
  }
  function locateCurrent(){
    if(state.routeId!==activeRoute()){browseRoute(activeRoute());return;}
    const id=view()?.position.objectId;if(!id)return;
    if(state.level==='history'&&state.objectId!==id){showHistory(id,0);return;}
    if(state.level==='overview'&&(state.query||state.episodeId!=='all')){state.query='';state.episodeId='all';showOverview();}
    const nodes=[...dialog.querySelectorAll('[data-map-object]')],target=nodes.find(n=>n.dataset.mapObject===id&&n.dataset.mapCurrent==='true')??nodes.find(n=>n.dataset.mapObject===id);
    target?.scrollIntoView({block:'center',inline:'center'});target?.querySelector('button')?.focus({preventScroll:true});
  }
  function lineLayer(positions,edges,width,height){
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('class','sm-links');svg.setAttribute('viewBox',`0 0 ${width} ${height}`);svg.setAttribute('width',width);svg.setAttribute('height',height);svg.setAttribute('aria-hidden','true');
    for(const edge of edges){const a=positions.get(edge.from),b=positions.get(edge.to);if(!a||!b)continue;const x=a.x+a.w,y=a.y+a.h/2,toX=b.x,toY=b.y+b.h/2,mid=(x+toX)/2;const path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d',`M${x} ${y} H${mid} V${toY} H${toX}`);if(edge.active)path.setAttribute('class','sm-active-line');svg.append(path);}world.prepend(svg);
  }
  function draftExcerpt(text){
    const lines=(text??'').trimEnd().split('\n').map(line=>line.trim()).filter(Boolean);
    return lines.slice(-3).join('\n').slice(-280);
  }
  function documentCard(d,p,focus=false){
    const current=d.objectId===view()?.position.objectId&&state.routeId===activeRoute();
    const card=el('article',null,{class:'sm-document-card'+(focus?' sm-focus-card':'')+(current?' sm-current-card':''),'data-map-object':d.objectId,'data-map-current':current});
    Object.assign(card.style,{left:p.x+'px',top:p.y+'px',width:p.w+'px',minHeight:p.h+'px'});
    const meta=el('div',null,{class:'sm-card-meta'});
    const label=focus?(current?'正在写 · ':'这条故事写到这里 · ')+d.name:d.name;
    meta.append(el('span',label));card.append(meta);
    const saved=d.revision,number=saved?.versionNumber,designation=number?'第 '+number+' 稿':revisionName(saved);
    const browse=()=>showReader({kind:'revision',objectId:d.objectId,revisionId:d.revisionId});
    if(focus){
      card.append(el('h3',saved?revisionName(saved):d.name));
      const excerpt=current?draftExcerpt(getDraft()?.text):'';
      if(excerpt)card.append(el('p',excerpt,{class:'sm-draft-excerpt'}));
      card.append(el('p',saved?(current?'接着':'')+designation+(d.hasDraft?' · 有工作草稿':''):'尚未留稿',{class:'sm-muted'}));
    }else{
      const title=d.revisionId?btn(null,revisionName(saved),browse,{quiet:true,title:'回看 '+d.name+' · '+designation}):el('h4','尚未留稿');
      title.classList.add('sm-card-version');card.append(title);
      if(number)card.append(el('small',designation+(d.hasDraft?' · 有工作草稿':''),{class:'sm-muted'}));
    }
    const actions=el('div',null,{class:'sm-card-actions'});
    if(current)actions.append(btn(null,'接着写',dismiss,{primary:true}));
    if(focus&&d.revisionId){const read=btn(null,'回看'+designation,browse,{quiet:true});read.classList.add('sm-card-version');actions.append(read);}
    actions.append(btn(null,focus?'这篇稿的历程':'稿件历程',()=>showHistory(d.objectId,0,{allRoutes:false,push:true}),{quiet:true}));
    card.append(actions);return card;
  }
  function showOverview(){
    if(!route||!sameProject()||busy)return;captureScroll();epoch++;state.level='overview';reader=null;comparison=null;renderShell();
    const filters=el('div',null,{class:'sm-filters'}),search=el('input',null,{id:'studio-map-search',type:'search',placeholder:'查找文稿或分集…','aria-label':'查找文稿或分集'}),episodes=el('select',null,{id:'studio-map-episode','aria-label':'按分集查看'});search.value=state.query;
    episodes.append(option('all','全部分集与公共资料'),option('project','只看公共资料与全片'));for(const e of view()?.listing.episodes??[])episodes.append(option(e.objectId,e.name));episodes.value=state.episodeId;
    filters.append(search);if(view()?.listing.episodes?.length)filters.append(episodes);body.append(filters);
    const canvasArea=el('div',null,{class:'sm-canvas-area'});body.append(canvasArea);
    const paint=()=>{
      captureScroll();clearCanvas();canvasArea.replaceChildren();
      const grouped=groupCreationDocuments(route.documents,view()?.creationPlans??[]),{groups,process}=groupStoryDocuments(route.documents,view()?.listing.episodes??[],{query:state.query,episodeId:state.episodeId,processIds:grouped.process.map(d=>d.objectId)});
      const shown=groups.flatMap(g=>g.documents),active=state.routeId===activeRoute(),id=active?view()?.position.objectId:state.objectId;
      const featured=shown.find(d=>d.objectId===id)??shown.find(d=>d.purpose==='script')??shown[0];
      const original=body;body=canvasArea;
      if(!featured){
        body.append(el('div',process.length?'匹配的稿件在下方“创作过程材料”中。':'没有找到匹配的文稿。可以换个名称，或清除筛选。',{class:'sm-empty'}));
      }else{
        const compact=dialog.clientWidth<640;
        const width=compact?Math.max(285,dialog.clientWidth-34):1060;
        const featuredGroup=groups.find(g=>g.id===(featured.episodeId??'project'));
        const common=groups.find(g=>g.id==='project');
        const surrounding=[...featuredGroup.documents,...(common&&common!==featuredGroup?common.documents:[])].filter(d=>d!==featured).slice(0,3);
        const remainder=groups.map(g=>({...g,documents:g.documents.filter(d=>d!==featured&&!surrounding.includes(d))})).filter(g=>g.documents.length);
        const columns=compact?1:4;
        let nextY=compact?365+surrounding.length*145:481;
        const sections=remainder.map(g=>{const y=nextY;nextY+=42+Math.ceil(g.documents.length/columns)*151;return {...g,y};});
        canvas(width,Math.max(compact?430:470,nextY));viewport.classList.add('sm-desk');
        const intro=el('div',null,{class:'sm-map-intro'});Object.assign(intro.style,{left:(compact?16:48)+'px',top:'24px'});
        intro.append(el('h3',route.name),el('p',active?'当前正在写的故事':'正在回看另一条故事',{class:'sm-muted'}));world.append(intro);
        const focus={x:compact?16:350,y:compact?93:112,w:compact?width-32:360,h:244};world.append(documentCard(featured,focus,true));
        if(surrounding.length&&!compact){
          const label=el('span','故事里的其他稿件',{class:'sm-lane-label sm-muted'});
          Object.assign(label.style,{left:'48px',top:'109px'});world.append(label);
        }
        surrounding.forEach((d,i)=>{
          const p=compact?{x:16,y:365+i*145,w:width-32,h:120}:{x:i===0?48:788,y:i===2?309:143,w:224,h:116};
          world.append(documentCard(d,p));
        });
        for(const g of sections){
          const label=el('div',g.name,{class:'sm-lane-label'});Object.assign(label.style,{left:(compact?16:48)+'px',top:g.y+'px'});world.append(label);
          g.documents.forEach((d,i)=>world.append(documentCard(d,{x:compact?16:48+i%columns*244,y:g.y+27+Math.floor(i/columns)*151,w:compact?width-32:224,h:120})));
        }
        if(!state.canvas.overview.left&&state.canvas.overview.zoom===1&&!compact&&viewport.clientWidth<width)applyZoom(Math.max(.65,viewport.clientWidth/width));
        body.append(canvasControls());
      }
      if(process.length){const details=el('details',null,{id:'studio-map-process',class:'sm-process'});details.open=state.processOpen;details.ontoggle=()=>{state.processOpen=details.open;remember();};details.append(el('summary','创作过程材料 · '+process.length));const list=el('div',null,{class:'sm-process-grid'});for(const d of process){const row=el('div',null,{class:'sm-process-row'});row.append(el('strong',d.name),btn(null,'查看历程',()=>showHistory(d.objectId,0,{allRoutes:false,push:true}),{quiet:true}));list.append(row);}details.append(list);body.append(details);}
      body=original;remember();
    };
    const resetFilter=()=>{if(viewport){viewport.scrollLeft=0;viewport.scrollTop=0;}state.canvas.overview.left=0;state.canvas.overview.top=0;paint();};
    search.oninput=()=>{state.query=search.value;resetFilter();};episodes.onchange=()=>{state.episodeId=episodes.value;resetFilter();};paint();finishRender();
  }
  async function showHistory(objectId,offset=0,{allRoutes=state.allRoutes,push=false}={}){
    if(!objectId||!sameProject()||busy)return;if(push)pushLocation();captureScroll();state.allRoutes=allRoutes;state.level='history';state.objectId=objectId;state.offset=offset;state.readerRef=null;const ticket=++epoch;renderShell();loading('正在读取稿件历程…');
    try{
      let loaded=await invoke('readStoryHistory',{routeId:state.routeId,objectId,offset,limit:PAGE_SIZE});if(!valid(ticket))return;
      const page=storyHistoryPage(loaded.total,offset);if(page.offset!==offset){loaded=await invoke('readStoryHistory',{routeId:state.routeId,objectId,offset:page.offset,limit:PAGE_SIZE});if(!valid(ticket))return;state.offset=page.offset;}
      history=loaded;
      if(allRoutes){
        const others=await Promise.allSettled(routes.filter(r=>r.routeId!==state.routeId).map(r=>invoke('readStoryRoute',{routeId:r.routeId})));
        if(!valid(ticket))return;
        history.otherRoutes=others.flatMap(result=>result.status==='fulfilled'?[result.value]:[]);
        history.partialRoutes=others.some(result=>result.status==='rejected');
      }
      reader=null;comparison=null;renderHistory();finishRender();
      if(loaded.partialRoutes)setStatus('部分路线暂未读到，可以重新读取。',true);
    }catch(error){readError(error,()=>showHistory(objectId,offset),ticket);}
  }
  function renderHistory(){
    body.replaceChildren();const d=doc(),head=heading(d?.name??'文稿历程','保存稿与各份工作草稿分别保留；点击只回看。'),tools=el('div',null,{class:'sm-row'}),picker=el('select',null,{id:'studio-map-document','aria-label':'查看哪篇文稿的历程'});
    for(const d of route.documents.filter(d=>!d.trashed))picker.append(option(d.objectId,d.name));picker.value=state.objectId;picker.onchange=()=>showHistory(picker.value,0);tools.append(picker);
    if(routes.length>1)tools.append(btn('history-scope',state.allRoutes?'只看这条故事':'查看所有故事',()=>showHistory(state.objectId,state.offset,{allRoutes:!state.allRoutes}),{quiet:true}));
    head.append(tools);body.append(head);
    const page=storyHistoryPage(history.total,state.offset),paging=el('div',null,{class:'sm-pagination'});paging.append(el('span',page.total?'已保存 '+page.total+' 稿 · 本页 '+page.start+'—'+page.end:'还没有保存稿',{class:'sm-muted'}),btn('page-previous','上一页',()=>showHistory(state.objectId,page.previous),{disabled:page.previous===null}),btn('page-next','下一页',()=>showHistory(state.objectId,page.next),{disabled:page.next===null}));body.append(paging);
    const revisions=history.revisions??[],directions=history.directions??[],byId=new Map(revisions.map(r=>[r.revisionId,r]));
    function ancestry(id){
      const seen=new Set();
      function visit(key){
        if(seen.has(key)||!byId.has(key))return;
        seen.add(key);
        for(const parent of byId.get(key).parentRevisionIds??[])visit(parent);
      }
      visit(id);return seen;
    }
    const selected=ancestry(d?.revisionId);
    const otherPaths=(history.otherRoutes??[]).flatMap(other=>{
      const row=other.documents.find(item=>item.objectId===state.objectId&&!item.trashed);
      return row?[{name:other.name,head:row.revisionId,routeId:other.routeId}]:[];
    });
    const paths=[{name:route.name,head:d?.revisionId,routeId:route.routeId,branchId:d?.branchId},...otherPaths,
      ...directions.filter(direction=>direction.branchId!==d?.branchId).map(direction=>({...direction,head:direction.head??direction.sourceRevisionId})),
      ...[...new Set(revisions.map(r=>r.branchId))].map(branchId=>({branchId,name:'以前写过的稿件',head:revisions.find(r=>r.branchId===branchId)?.revisionId}))];
    const positions=new Map(),edges=[],lanes=[],depth=new Map();
    function column(revision){
      if(!depth.has(revision.revisionId))depth.set(revision.revisionId,Math.max(0,...(revision.parentRevisionIds??[]).filter(id=>byId.has(id)).map(id=>column(byId.get(id))+1)));
      return depth.get(revision.revisionId);
    }
    let width=720;
    function place(path,ids,draft){
      const at=lanes.length,y=78+at*155,used=new Set(),newPositions=[];
      for(const revision of ids){
        if(positions.has(revision.revisionId))continue;
        let col=column(revision);while(used.has(col))col++;used.add(col);
        const p={x:32+col*206,y,w:164,h:96};positions.set(revision.revisionId,p);newPositions.push(p);width=Math.max(width,p.x+p.w+32);
      }
      if(!newPositions.length&&!draft&&!path.routeId)return;
      const anchor=positions.get(path.head);
      const x=newPositions[0]?.x??(anchor?anchor.x+206:32);
      const draftPos=draft?{x:Math.max(x,anchor?anchor.x+206:32),y,w:192,h:96}:null;
      if(draftPos){positions.set(path.branchId,draftPos);width=Math.max(width,draftPos.x+draftPos.w+32);if(anchor)edges.push({from:path.head,to:path.branchId,active:at===0});}
      if(path.routeId&&at>0&&!newPositions.length&&!draft&&anchor){const endpoint={x,y,w:1,h:70};positions.set(path.routeId,endpoint);edges.push({from:path.head,to:path.routeId});}
      if(path.routeId&&at>0&&!newPositions.length&&!draft)width=Math.max(width,x+225);
      lanes.push({path,x,y,draft,draftPos,active:at===0});
    }
    const ordered=[...revisions].reverse();
    const focusedDraft=d?.branchId&&(directions.find(item=>item.branchId===d.branchId)?.hasDraft||state.routeId===activeRoute()&&d.objectId===view()?.position.objectId&&getDraft());
    paths.forEach((path,index)=>{
      const chain=ancestry(path.head),ids=ordered.filter(r=>chain.has(r.revisionId)||path.branchId&&r.branchId===path.branchId&&(index===0?!selected.size:!path.routeId));
      const draft=index===0?focusedDraft:path.hasDraft;
      place(path,ids,draft);
    });
    for(const r of revisions)for(const id of r.parentRevisionIds??[])if(byId.has(id))edges.push({from:id,to:r.revisionId,active:selected.has(id)&&selected.has(r.revisionId)});
    const height=Math.max(300,lanes.length*155+25);canvas(width,height);
    lineLayer(positions,edges,width,height);
    for(const {path,x,y,draft,draftPos,active}of lanes){
      const lane=el('div',null,{class:'sm-lane-label'+(active?' sm-lane-current':'')});Object.assign(lane.style,{left:x+'px',top:(y-32)+'px'});
      lane.append(path.routeId&&!active?btn(null,path.name,()=>browseRoute(path.routeId),{quiet:true}):el('strong',path.name));world.append(lane);
      if(!draft)continue;
      const writing=state.routeId===activeRoute()&&state.objectId===view()?.position.objectId&&path.branchId===view()?.position.directionId;
      const card=el('article',null,{class:'sm-draft-card'+(writing?' sm-current-draft':''),'data-map-object':state.objectId,'data-map-direction':path.branchId,'data-map-current':writing});
      Object.assign(card.style,{left:draftPos.x+'px',top:draftPos.y+'px',width:draftPos.w+'px'});
      card.append(el('strong',writing?'正在这里写':'保留的工作草稿'));
      const excerpt=writing?draftExcerpt(getDraft()?.text):'';
      if(excerpt)card.append(el('p',excerpt,{class:'sm-draft-excerpt'}));
      if(writing)card.append(btn(null,'返回写作',dismiss,{quiet:true}));
      else card.append(btn(null,'查看完整草稿',()=>showReader({kind:'draft',objectId:state.objectId,branchId:path.branchId}),{quiet:true}));
      if(writing&&directions.find(item=>item.branchId===path.branchId)?.hasDraft)card.append(btn(null,'查看完整草稿',()=>showReader({kind:'draft',objectId:state.objectId,branchId:path.branchId}),{quiet:true}));
      world.append(card);
    }
    for(const r of revisions){
      const p=positions.get(r.revisionId);if(!p)continue;
      const card=el('article',null,{class:'sm-revision-card'+(selected.has(r.revisionId)?' sm-selected-revision':''),'data-map-revision':r.revisionId,'data-map-object':r.objectId,'data-map-current':r.revisionId===d?.revisionId});
      Object.assign(card.style,{left:p.x+'px',top:p.y+'px',width:p.w+'px'});
      const detail=[r.versionNumber?'第 '+r.versionNumber+' 稿':'',r.author?.kind==='human'?'':'AI 来稿'].filter(Boolean).join(' · ');
      card.append(el('small',detail),btn(null,revisionName(r),()=>showReader({kind:'revision',objectId:r.objectId,revisionId:r.revisionId}),{quiet:true}));
      if(r.revisionId===d?.state?.selection)card.append(el('small','正式采用'));
      world.append(card);
    }
    if(!revisions.length&&!focusedDraft)world.append(el('div','留一稿后，就能在这里查看稿件历程。',{class:'sm-empty'}));
    if(state.canvas.history.zoom===1&&viewport.clientWidth<width&&dialog.clientWidth>=640)applyZoom(Math.max(.65,viewport.clientWidth/width));
    body.append(canvasControls());
  }
  async function fetchRef(ref){
    const ticket=epoch,cacheKey=refKey(ref);if(ref.kind!=='draft'&&cache.has(cacheKey))return cache.get(cacheKey);
    if(ref.kind==='draft'){
      const active=view()?.position,live=getDraft();
      if(state.routeId===active?.routeId&&ref.objectId===active.objectId&&ref.branchId===active.directionId&&live){
        const name=view()?.document?.directions.find(d=>d.branchId===ref.branchId)?.name;
        return {...ref,content:{text:live.text},inputs:live.inputs,baseRevisionId:live.baseRevisionId,displayName:name??'正在写的草稿',documentName:documentName(ref.objectId)};
      }
      const loaded=await invoke('readStoryDocument',{routeId:state.routeId,objectId:ref.objectId,directionId:ref.branchId,revisionId:null}),direction=loaded.directions?.find(d=>d.branchId===ref.branchId),draft=direction?.draft??loaded.draft;
      if(!draft||typeof draft.text!=='string')throw Object.assign(Error('STORY_DRAFT_NOT_FOUND'),{code:'STORY_DRAFT_NOT_FOUND'});
      return {kind:'draft',objectId:ref.objectId,branchId:ref.branchId,content:{text:draft.text},inputs:draft.inputs??[],baseRevisionId:draft.baseRevisionId??direction?.head??null,displayName:direction?.name??'保留的工作草稿',documentName:loaded.document?.name,draftVersion:draft.version};
    }
    const loaded=await invoke('readStoryRevision',{objectId:ref.objectId,revisionId:ref.revisionId}),r={...(loaded.revision??loaded),kind:'revision'};if(valid(ticket))cache.set(cacheKey,r);return r;
  }
  async function showReader(ref,rememberTrail=true){
    if(!sameProject())return;if(rememberTrail)pushLocation();captureScroll();state.level='read';state.readerRef={...ref};const ticket=++epoch;renderShell();loading('正在读取准确稿件…');
    try{const loaded=await fetchRef(ref);if(!valid(ticket))return;reader=loaded;comparison=null;renderReader();finishRender();}
    catch(error){readError(error,()=>showReader(ref,false),ticket);}
  }
  function referenceLabel(ref){const selected=doc(ref.objectId),name=ref.documentName??ref.name??selected?.name??'来源文稿',r=cache.get(refKey(ref))??ref;return name+' · '+(r.displayName??r.versionName??(r.versionNumber?'第 '+r.versionNumber+' 稿':'当时的准确稿件'));}
  function referenceSection(value){
    const section=el('section',null,{class:'sm-reference-section'});section.append(el('h4',value.kind==='draft'?'这份草稿的参考':'这稿当时的参考'));
    const refs=refsOf(value);if(!refs.length)section.append(el('p','没有记录其他文稿的参考。',{class:'sm-muted'}));
    for(const ref of refs){const item=el('div',null,{class:'sm-reference-item'}),selected=doc(ref.objectId),different=selected?.revisionId&&selected.revisionId!==ref.revisionId;item.append(btn(null,referenceLabel(ref),()=>showReader({kind:'revision',...exactRef(ref)}),{quiet:true}));if(different)item.append(el('small','历史参考 · 这条故事现在选的是另一稿'));else if(selected?.revisionId===ref.revisionId)item.append(el('small','也是这条故事目前选用的稿'));section.append(item);}return section;
  }
  function readerActions(value){
    const row=el('div',null,{class:'sm-reader-actions'}),selected=routeDoc(value.objectId),writable=selected&&!selected.trashed&&allowed();
    if(value.kind==='draft')row.append(btn('resume-direction','接着这份草稿写',()=>resumeForm(value),{primary:true,disabled:!writable,mutation:true}));
    else row.append(btn('continue','另写一稿 / 用这份继续写',()=>continueForm(value),{primary:true,disabled:!writable,mutation:true}));
    row.append(btn('compare','比较两稿',()=>beginCompare(value)));
    if(value.kind!=='draft'&&onReference)row.append(btn('reference','写作时并排参考',()=>external(onReference,{objectId:value.objectId,revisionId:value.revisionId})));
        if(value.kind!=='draft'&&onReview&&selected&&!selected.trashed)row.append(btn('review','审阅这份准确稿件',()=>reviewForm(value,selected),{mutation:true,disabled:!canReview()}));
    if(value.kind!=='draft')row.append(btn('rename-version','改版本名',()=>nameForm('revision',value),{quiet:true,disabled:!allowed(),mutation:true}));return row;
  }
  function canReview(){
    return view()?.catalog.actions?.some(action=>['approveRevision','adoptRevision'].includes(action));
  }
  function reviewForm(value,selected){
    const {form,error}=openAction('审阅 · '+revisionName(value));
    const actions=view().catalog.actions;
    const baseline=el('input',null,{id:'studio-map-review-retain',type:'checkbox'});
    const choice=el('label',null,{class:'sm-check'});choice.append(baseline,el('span','保留这稿当时的参考'));
    form.append(choice);
    const row=el('div',null,{class:'sm-form-actions'});
    for(const [action,label]of [['rejectRevision','暂不使用'],['approveRevision','批准这稿'],['adoptRevision','正式采用']]){
      if(!actions.includes(action==='rejectRevision'?'approveRevision':action))continue;
      row.append(btn('review-'+action,label,async()=>{
        const ticket=epoch;setBusy(true);
        try{
          await guard();
          if(!valid(ticket))return;
          const target={projectId:state.projectId,objectId:value.objectId,revisionId:value.revisionId,expectedSelection:selected.state.selectionVersion,baseline:baseline.checked?'retain':'current',name:revisionName(value),documentName:selected.name};
          closeAction();
          await onReview(action,target);
        }catch(e){error.textContent=message(e);setStatus(message(e),true);}
        finally{if(dialog)setBusy(false);}
      }));
    }
    row.append(btn('review-cancel','取消',closeAction,{quiet:true}));form.append(row,error);
  }
  function renderReader(){
    body.replaceChildren();body.append(btn('back',trail.at(-1)?.level==='history'?'← 返回稿件历程':'← 返回地图',back,{quiet:true}));const current=doc(reader.objectId)?.revisionId===reader.revisionId&&reader.kind!=='draft',head=heading(revisionName(reader),documentName(reader.objectId)+' · '+(reader.kind==='draft'?'工作草稿，只读回看':'保存版本，只读回看'));head.append(pill(current?'这条故事目前选用':'历史稿件',current));body.append(head,readerActions(reader));
    const layout=el('div',null,{class:'sm-reader-layout'}),main=el('div'),text=el('article',null,{id:'studio-map-reader',class:'sm-prose markdown-body','data-object-id':reader.objectId,'data-revision-id':reader.revisionId??'','data-direction-id':reader.branchId??''});prose(text,reader.content?.text);main.append(text);const aside=el('aside',null,{class:'sm-reader-aside'});aside.append(referenceSection(reader));
    const parents=reader.kind==='draft'?[reader.baseRevisionId].filter(Boolean):reader.parentRevisionIds??[];if(parents.length){const source=el('section');source.append(el('h4','从这里写过来'));for(const id of parents){const r=history?.revisions?.find(r=>r.revisionId===id)??cache.get(refKey({objectId:reader.objectId,revisionId:id}));source.append(btn(null,r?revisionName(r):'打开准确前稿',()=>showReader({kind:'revision',objectId:reader.objectId,revisionId:id}),{quiet:true}));}aside.append(source);}
    aside.append(el('p','回看不会替换编辑器中的文字。只有明确继续写作，才会改变这条故事的写作位置。',{class:'sm-reading-note'}));layout.append(main,aside);body.append(layout);
  }
  async function ensureHistory(objectId,ticket){if(history?.objectId===objectId||history?.revisions?.some(r=>r.objectId===objectId))return;const h=await invoke('readStoryHistory',{routeId:state.routeId,objectId,offset:state.objectId===objectId?state.offset:0,limit:PAGE_SIZE});if(valid(ticket))history={...h,objectId};}
  async function beginCompare(value){
    const ticket=epoch;try{await ensureHistory(value.objectId,ticket);if(!valid(ticket))return;const current={kind:value.kind,objectId:value.objectId,...(value.kind==='draft'?{branchId:value.branchId}:{revisionId:value.revisionId})},other=(history?.revisions??[]).find(r=>r.revisionId!==value.revisionId);
      if(other)return showCompare([{kind:'revision',objectId:value.objectId,revisionId:other.revisionId},current]);
      const draft=(history?.directions??[]).find(d=>d.hasDraft&&d.branchId!==value.branchId);if(draft)return showCompare([{kind:'draft',objectId:value.objectId,branchId:draft.branchId},current]);
      setStatus('这篇文稿目前只有这一份可读稿件。有另一份保存稿或工作草稿后，就能并排比较。');
    }catch(error){if(valid(ticket))setStatus(message(error,true),true);}
  }
  function compareChoices(objectId,selected){
    const choices=new Map();for(const r of history?.revisions??[])if(r.objectId===objectId)choices.set(refKey(r),{kind:'revision',objectId,revisionId:r.revisionId,label:revisionName(r)});
    for(const d of history?.directions??[])if(d.hasDraft)choices.set(refKey({kind:'draft',objectId,branchId:d.branchId}),{kind:'draft',objectId,branchId:d.branchId,label:d.name+' · 工作草稿'});
    for(const [i,r]of state.compareRefs.entries())if(r.objectId===objectId&&!choices.has(refKey(r)))choices.set(refKey(r),{...r,label:revisionName(comparison?.[i]??cache.get(refKey(r)))});
    if(!choices.has(refKey(selected)))choices.set(refKey(selected),{...selected,label:'选中的准确稿件'});return [...choices.values()];
  }
  async function showCompare(refs,rememberTrail=true){
    if(!sameProject())return;if(rememberTrail)pushLocation();captureScroll();state.level='compare';state.compareRefs=refs.map(r=>({...r}));if(state.objectId!==refs[1].objectId){state.objectId=refs[1].objectId;state.offset=0;}const ticket=++epoch;renderShell();loading('正在读取两份准确稿件…');
    try{const loaded=await Promise.all(refs.map(fetchRef));if(!valid(ticket))return;comparison=loaded;await ensureHistory(refs[1].objectId,ticket);if(!valid(ticket))return;renderCompare();finishRender();}
    catch(error){readError(error,()=>showCompare(refs,false),ticket);}
  }
  function renderCompare(){
    body.replaceChildren();body.append(btn('back','← 返回阅读',back,{quiet:true}),heading('看看改了什么','并排比较准确全文；标记不同的文字，保留原稿。'));
    const page=storyHistoryPage(history?.total??0,history?.offset??state.offset),paging=el('div',null,{class:'sm-pagination'});paging.append(el('span',page.total?'可选保存稿 '+page.start+'—'+page.end+' / '+page.total:'可比较保留的工作草稿',{class:'sm-muted'}),btn('compare-page-previous','更新的稿',()=>loadComparePage(page.previous),{disabled:page.previous===null}),btn('compare-page-next','更早的稿',()=>loadComparePage(page.next),{disabled:page.next===null}));body.append(paging);
    const grid=el('div',null,{class:'sm-comparison'});
    comparison.forEach((value,i)=>{const col=el('section',null,{class:'sm-compare-column'}),label=el('label',i?'正在看的这一稿':'拿这稿来对照',{for:'studio-map-compare-'+i}),select=el('select',null,{id:'studio-map-compare-'+i}),choices=compareChoices(value.objectId,state.compareRefs[i]);for(const r of choices)select.append(option(refKey(r),r.label));select.value=refKey(state.compareRefs[i]);select.onchange=()=>{const next=choices.find(r=>refKey(r)===select.value),refs=state.compareRefs.map(r=>({...r}));refs[i]=next.kind==='draft'?{kind:'draft',objectId:next.objectId,branchId:next.branchId}:{kind:'revision',objectId:next.objectId,revisionId:next.revisionId};showCompare(refs,false);};
      const text=el('article',null,{id:'studio-map-compare-text-'+i,class:'sm-prose sm-comparison-text markdown-body','data-object-id':value.objectId,'data-revision-id':value.revisionId??''});if(renderComparison)renderComparison(text,value.content?.text??'',comparison[1-i].content?.text??'');else prose(text,value.content?.text);col.append(label,select,text,referenceSection(value));if(i)col.append(readerActions(value));grid.append(col);});body.append(grid);
  }
  async function loadComparePage(offset){
    if(offset===null||busy||!sameProject())return;const ticket=++epoch;loading('正在读取可比较的版本名称…');
    try{const loaded=await invoke('readStoryHistory',{routeId:state.routeId,objectId:state.compareRefs[1].objectId,offset,limit:PAGE_SIZE});if(!valid(ticket))return;history=loaded;state.offset=offset;renderCompare();finishRender();}
    catch(error){readError(error,()=>loadComparePage(offset),ticket);}
  }
  function formActions(form,error,label,submit){const actions=el('div',null,{class:'sm-form-actions'}),cancel=btn('action-cancel','取消',closeAction),confirm=btn('action-confirm',label,null,{primary:true});confirm.type='submit';actions.append(cancel,confirm);form.append(error,actions);form.onsubmit=async e=>{e.preventDefault();if(!busy)await submit();};return confirm;}
  function nameForm(kind,value=reader){
    if(!allowed()||busy||reading||!route)return;const spec={fork:{title:'另开一条故事',label:'新故事的名字',initial:route.name+' · 另一种可能',submit:'创建故事',help:'从当前展示的保存稿开始。原故事的草稿留在原处；新故事可以选择自己的写法。'},route:{title:'给这条故事改名',label:'故事叫什么？',initial:route.name,submit:'保存名字',help:'名称改变，稿件、草稿和各条故事的选择都保留。'},revision:{title:'给这一稿改名',label:'版本名称',initial:revisionName(value),submit:'保存版本名',help:'只修改这份准确稿件的显示名称，正文、历史参考和已有审阅保持。'}}[kind];
    if(!spec)return;
    const method={fork:'forkStoryRoute',route:'renameStoryRoute',revision:'renameRevision'}[kind],base=kind==='fork'?{routeId:state.routeId,expectedVersion:route.version,expectedToken:route.token}:kind==='route'?{routeId:state.routeId,expectedVersion:route.version}:{objectId:value.objectId,revisionId:value.revisionId,expectedNameVersion:value.nameVersion};
    const pending=client.get?.('request/'+operationKey(method,base)),{form,error}=openAction(spec.title),label=el('label',spec.label,{class:'sm-field',for:'studio-map-name'}),input=el('input',null,{id:'studio-map-name',name:'name',required:'',maxlength:'120',autocomplete:'off'});input.value=pending?.input.versionName??pending?.input.name??spec.initial??'';label.append(input);form.append(el('p',spec.help,{class:'sm-muted'}),label);
    if(pending){input.disabled=true;form.append(el('p','上次操作的结果还待确认；再次保存会先核对同一次请求。',{class:'sm-form-note'}));}
    formActions(form,error,pending?'核对上次操作':spec.submit,async()=>{const name=input.value.trim();if(!name||Array.from(name).length>120||/\p{Cc}/u.test(name)){error.textContent='请填写 1 至 120 字的名称。';input.focus();return;}await mutation(method,{...base,[kind==='revision'?'versionName':'name']:name},async(result,frozen)=>{
        if(kind==='fork'){notify('已创建「'+(result.name??frozen.name)+'」。可从作品菜单的项目文件选择这条故事。');await loadRoute(result.routeId,clean({level:'overview',objectId:state.objectId}));}
        else{if(kind==='revision')cache.delete(refKey(value));notify('名字已保存。');await refresh();}
      },error);});input.focus();input.select();
  }
  function continueForm(value){
    const d=routeDoc(value.objectId);if(!d||d.trashed||!allowed()||busy||reading)return;const selectedRoute={routeId:state.routeId,name:route.name},base={routeId:state.routeId,objectId:value.objectId,revisionId:value.revisionId,expectedDocumentVersion:d.routeVersion,carryReferences:true},pending=client.get?.('request/'+operationKey('selectStoryRevision',base)),{form,error}=openAction('用这份继续写');
    form.append(el('p','在「'+selectedRoute.name+'」中，从「'+revisionName(value)+'」另开一份写法。',{class:'sm-form-lead'}),el('p','原来的工作草稿和以前写过的稿件都保留；其他故事路线的选稿保持原样。',{class:'sm-muted'}));
    const label=el('label',null,{class:'sm-check'}),check=el('input',null,{id:'studio-map-carry-references',type:'checkbox'});check.checked=pending?.input.carryReferences??true;check.disabled=Boolean(pending);label.append(check,el('span','带上旧参考'));form.append(label);
    form.append(el('p','勾选会沿用这稿当时记录的准确参考。取消后，从这稿继续但不带旧参考，可在写作时重新选择材料。',{class:'sm-muted'}));
    const refs=refsOf(value),references=el('div',null,{class:'sm-form-references'});references.append(el('h4','这稿当时的准确参考'));if(!refs.length)references.append(el('p','这稿没有记录其他文稿的参考。',{class:'sm-muted'}));
    for(const ref of refs){const row=el('details',null,{class:'sm-inline-reference'}),summary=el('summary',referenceLabel(ref));row.append(summary);let loaded=false;row.ontoggle=async()=>{if(!row.open||loaded)return;loaded=true;row.querySelector('article')?.remove();const target=actionDialog,ticket=epoch,content=el('article','正在读取准确参考…',{class:'sm-prose'});row.append(content);try{const r=await fetchRef({kind:'revision',...exactRef(ref)});if(target!==actionDialog||!valid(ticket))return;prose(content,r.content?.text);}catch(error){if(target===actionDialog&&valid(ticket)){loaded=false;content.textContent=message(error,true);}}};references.append(row);}form.append(references);
    formActions(form,error,pending?'核对上次操作':'用这份继续写',()=>mutation('selectStoryRevision',{...base,carryReferences:check.checked},async(result,frozen)=>{
      notify('已另开写法，原来的草稿和其他故事选稿保留。');await enterSavedDirection(positionFor(d,{routeId:selectedRoute.routeId,directionId:result.branchId,revisionId:frozen.revisionId}));
    },error));
  }
  function resumeForm(value){
    const d=routeDoc(value.objectId);if(!d||d.trashed||!allowed()||busy||reading)return;const {form,error}=openAction('接着这份草稿写');form.append(el('p','继续「'+revisionName(value)+'」。这条故事当前的其他草稿仍会保留在稿件历程里。',{class:'sm-form-lead'}));const preview=el('article',null,{class:'sm-prose sm-form-preview'});prose(preview,value.content?.text);form.append(preview);
    formActions(form,error,'接着这份草稿写',()=>mutation('resumeStoryDirection',{routeId:state.routeId,objectId:value.objectId,branchId:value.branchId,expectedDocumentVersion:d.routeVersion},async result=>enterSavedDirection(positionFor(d,{directionId:result.branchId,revisionId:null})),error));
  }
  async function enterSavedDirection(position){
    const target=dialog;let success=false;
    try{success=await navigate(position);}catch{/* The route mutation has already succeeded; do not offer a second write. */}
    if(dialog!==target)return;
    if(success===true){close();return;}
    await refresh();setStatus('写作位置已保存，编辑器尚未打开。',true);status.append(btn('retry-writing','重试打开写作',()=>travel(position),{quiet:true}));
  }
  async function refresh(){
    if(!dialog)return;if(!sameProject()){close();return;}if(busy)return;origin=identity(view()?.position);const saved=clean(persisted());cache.clear();await loadRoute(state.routeId,saved);
  }
  async function open(options={}){
    if(destroyed)return;const current=view();if(!current?.position.projectId)return;
    if(dialog){if(options.objectId){state.objectId=options.objectId;state.level=options.level??'history';state.offset=0;}else if(options.level)state.level=options.level;if(options.level==='read'&&options.objectId&&options.revisionId)state.readerRef={kind:'revision',objectId:options.objectId,revisionId:options.revisionId};await refresh();return;}
    const projectId=current.position.projectId,routeId=current.position.routeId??current.catalog.storyRoute?.routeId;
    const preferences=clean(client.get?.('studio-map/'+projectId+'/'+routeId)??{});
    state={...preferences,projectId,routeId,objectId:current.position.objectId,level:'overview',episodeId:'all',query:'',allRoutes:false};
    if(!options.level||options.level==='overview')state.canvas.overview={zoom:1,left:0,top:0};
    if(options.objectId){state.objectId=options.objectId;state.level=options.level??'history';state.offset=0;state.readerRef=null;}else if(options.level)state.level=options.level;
    if(options.level==='read'&&options.objectId&&options.revisionId)state.readerRef={kind:'revision',objectId:options.objectId,revisionId:options.revisionId};
    state.objectId??=current.position.objectId??null;origin=identity(current.position);trail=[];returnScroll=0;returnFocus=document.activeElement;
    dialog=el('section',null,{id:'studio-story-map',class:'sm-view','aria-labelledby':'studio-map-title'});
    host.append(dialog);onOpen();renderShell();await loadRoute(state.routeId,clean(state));
    if(dialog&&!dialog.contains(document.activeElement))dialog.querySelector('#studio-map-title')?.focus({preventScroll:true});
  }
  return {open,close,dismiss,refresh,destroy(){close({restoreFocus:false});destroyed=true;},get isOpen(){return Boolean(dialog);}};
}
