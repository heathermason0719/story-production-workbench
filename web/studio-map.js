import {groupCreationDocuments} from './studio-state.js';

const PAGE_SIZE=30;
const purposeNames={intent:'故事想法',reference:'参考资料',setting:'人物与设定',outline:'大纲',script:'剧本',unspecified:'文稿'};
import {versionName as revisionName} from './studio-presentation.js';
const identity=p=>JSON.stringify([p?.projectId,p?.routeId,p?.objectId,p?.directionId,p?.revisionId]);
const el=(tag,text,attrs={})=>{const n=document.createElement(tag);if(text!==undefined&&text!==null)n.textContent=text;for(const [key,value]of Object.entries(attrs))if(value!==undefined&&value!==null)n.setAttribute(key,String(value));return n;};
const option=(value,label)=>el('option',label,{value});
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const number=(value,fallback=0)=>Number.isFinite(value)?value:fallback;
const refKey=ref=>ref?.kind==='draft'?'draft/'+ref.objectId+'/'+ref.branchId:'revision/'+ref?.objectId+'/'+ref?.revisionId;
const exactRef=ref=>ref?.objectId&&ref?.revisionId?{objectId:ref.objectId,revisionId:ref.revisionId}:null;
const refsOf=value=>(value?.inputs??[]).filter(exactRef);

const glyphs={
  map:'M3 5l6-2 6 3 6-2v15l-6 2-6-3-6 2z M9 3v15m6-12v15',
  pages:'M7 4h12v16H7z M4 7v15h12 M10 9h6m-6 4h6',
  history:'M3 12h18 M7 12c5 0 3-7 9-7h4 M5 10v4m10-4v4',
  branch:'M5 4v7c0 5 8 1 11 7 M5 11v9m8-2h6m-3-3v6',
  edit:'M4 15l-1 6 6-2L20 8l-5-5z M13 5l5 5',
  search:'M16 16l5 5 M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
  back:'M20 12H4m6-6-6 6 6 6',
  locate:'M12 2v4m0 12v4M2 12h4m12 0h4 M19 12a7 7 0 1 1-14 0 7 7 0 0 1 14 0',
};
function svgTag(tag,attrs){
  const node=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [key,value] of Object.entries(attrs))node.setAttribute(key,String(value));
  return node;
}
function icon(name){
  const svg=svgTag('svg',{class:'sm-icon',viewBox:'0 0 24 24','aria-hidden':'true'});
  svg.append(svgTag('path',{d:glyphs[name]}));return svg;
}
function placeNode(node,box){
  Object.assign(node.style,{left:box.x+'px',top:box.y+'px',width:box.w+'px',height:box.h+'px'});
  return node;
}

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
  groups.set('project',{id:'project',name:'全片共用',documents:[]});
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
  STORY_ROUTE_CONFLICT:'这个故事走向刚换过稿。刷新地图后，再看一眼要用哪稿。',
  STORY_DOCUMENT_CONFLICT:'这篇文稿刚有改动。请刷新地图，再选要接着写的那一稿。',
  VERSION_CONFLICT:'这份文稿刚有改动。请刷新地图后再改名。',
  REVISION_NAME_CONFLICT:'这稿刚改过名字。请刷新地图后再改名。',
  STORY_DOCUMENT_NOT_FOUND:'这个走向里没有这篇文稿。可以到「全部文稿」里找找。',
  STORY_ROUTE_NOT_FOUND:'暂时打不开这个故事走向，请刷新地图再试。',
  STORY_DIRECTION_MISMATCH:'这稿属于另一个故事走向。请回到「历史版本」再选。',
  STORY_DRAFT_NOT_FOUND:'没找到这份草稿，还能在「历史版本」里看以前留下的稿子。',
  DOCUMENT_TRASHED:'这篇文稿在回收站里。你还可以看旧稿，恢复后才能接着写。',
  ACTION_NOT_ALLOWED:'你可以看这篇文稿，暂时没有修改权限。',
  DRAFT_CONFLICT:'有两份不同的修改。请先收起地图，回去看看要保留哪一份。',
  HEAD_CONFLICT:'有人留下了新稿。请先收起地图，回到正文看看改动。',
  CONNECTION_UNCERTAIN:'连接断了，暂时不知道是否成功。点「核对上次操作」查看结果，不会重复执行。',
  FORBIDDEN:'你暂时没有权限这样做。原稿和刚才看到的位置都还在。',
  INVALID_MEMBER_SESSION:'请重新打开工作台。原稿和历史版本都还在。',
};

export function createStudioMap({client,getView,notify=()=>{},guard=async()=>{},navigate,renderDocument,renderComparison,host=document.body,getDraft=()=>null,onOpen=()=>{},onResume=()=>{},onReference,onReview,onClose=({restoreFocus,opener})=>{if(restoreFocus&&opener?.isConnected)opener.focus({preventScroll:true});}}){
  let dialog=null,actionDialog=null,body=null,status=null,routeSelect=null,returnFocus=null,epoch=0,busy=false,reading=false,destroyed=false,scrollTimer=null,viewport=null,world=null,worldFrame=null,resizeObserver=null,returnScroll=0;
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
  const message=(error,reading=false)=>errors[error?.code]??(reading?'暂时没能打开。请确认工作台还在运行，再试一次。':'暂时没能确认结果。原稿和其他写法都还在，请再核对一次。');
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
  function clearCanvas(){resizeObserver?.disconnect();resizeObserver=null;clearTimeout(scrollTimer);viewport=null;world=null;worldFrame=null;}
  function setStatus(text='',error=false){if(status){status.textContent=text;status.classList.toggle('sm-error',error);status.setAttribute('role',error?'alert':'status');}}
  function mapControls(){for(const n of dialog?.querySelectorAll('[data-mutation]')??[])n.disabled=n._mapDisabled||busy||reading;}
  function setBusy(value){busy=value;dialog?.setAttribute('aria-busy',String(value||reading));mapControls();if(actionDialog)for(const n of actionDialog.querySelectorAll('button,input,select'))n.disabled=value;}
  function closeAction(){if(actionDialog){const previous=actionDialog._returnFocus;actionDialog.close();actionDialog.remove();actionDialog=null;if(previous?.isConnected)previous.focus({preventScroll:true});}}
  function dismiss(){if(!busy)close();}
  function resumeWriting(){if(!busy){close();onResume();}}
  function close({restoreFocus=true}={}){
    if(!dialog)return;remember();epoch++;clearCanvas();closeAction();dialog.remove();dialog=null;
    cache.clear();route=null;routes=[];reader=null;comparison=null;history=null;busy=false;reading=false;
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
    clearCanvas();
    const rail=el('aside',null,{class:'sm-rail'}),brand=el('header',null,{class:'sm-brand'});
    brand.append(icon('map'),el('h2','导航地图',{id:'studio-map-title',tabindex:'-1'}));
    const tabs=el('nav',null,{class:'sm-tabs','aria-label':'文稿和版本'});
    for(const [level,label,glyph] of [['overview','全部文稿','pages'],['history','历史版本','history']]){
      const b=btn('tab-'+level,label,()=>level==='overview'?browseOverview():showHistory(state.objectId,0,{allRoutes:true,push:true}),{quiet:true,disabled:level==='history'&&!state.objectId});
      b.prepend(icon(glyph));b.setAttribute('aria-current',level===(state.level==='overview'?'overview':'history')?'page':'false');tabs.append(b);
    }
    const routesBox=el('div',null,{class:'sm-routes'});
    const routeField=el('label','故事走向',{class:'sm-route-field',for:'studio-map-route'});
    routeSelect=el('select',null,{id:'studio-map-route','aria-label':'查看其他故事走向'});
    for(const r of routes)routeSelect.append(option(r.routeId,r.name+(r.routeId===activeRoute()?' · 当前':'')));
    routeSelect.value=state.routeId??'';routeSelect.onchange=()=>browseRoute(routeSelect.value);
    const fork=btn('new-route','试试新走向',()=>nameForm('fork'),{quiet:true,disabled:!allowed()||!route,mutation:true});
    fork.prepend(icon('branch'));
    const manage=el('details',null,{class:'sm-manage'});
    manage.append(el('summary','更多'));
    const menu=el('div',null,{class:'sm-menu'});
    menu.append(btn('rename-route','给这个走向改名',()=>nameForm('route'),{disabled:!allowed()||!route,mutation:true}),btn('refresh','刷新地图',refresh,{quiet:true}));
    manage.append(menu);routesBox.append(routeField,routeSelect,fork,manage);
    const closeButton=btn('close','收起地图',dismiss,{title:'收起地图（Esc）'});closeButton.prepend(icon('back'));
    rail.append(brand,tabs,routesBox,closeButton);
    body=el('div',null,{id:'studio-map-body',class:'sm-body','data-map-level':state.level});
    status=el('p','',{id:'studio-map-status',class:'sm-status',role:'status','aria-live':'polite'});
    const main=el('div',null,{class:'sm-main'});
    if(trail.length&&['overview','history'].includes(state.level)){
      const previous=btn('header-back','返回',back,{quiet:true,title:'返回上一页'});
      previous.prepend(icon('back'));main.append(previous);
    }
    main.append(body,status);dialog.replaceChildren(rail,main);
    if(focused)brand.querySelector('h2').focus({preventScroll:true});
  }
  function loading(text){reading=true;if(!body)renderShell();body.setAttribute('aria-busy','true');mapControls();setStatus(text);}
  function readError(error,retry,ticket){if(!valid(ticket))return;reading=false;mapControls();dialog?.setAttribute('aria-busy',String(busy));body.setAttribute('aria-busy','false');setStatus(message(error,true),true);const box=el('div',null,{class:'sm-empty'});box.append(el('h3','暂时没能打开'),el('p',message(error,true)),btn('retry','刷新地图',retry));body.replaceChildren(box);}
  function finishRender(){reading=false;mapControls();dialog?.setAttribute('aria-busy',String(busy));body?.setAttribute('aria-busy','false');setStatus();if(returnScroll){body.scrollTop=returnScroll;returnScroll=0;}remember();}
  async function loadRoute(routeId,settings){
    if(!sameProject())return;const ticket=++epoch;loading('正在找文稿…');
    try{
      const listed=await invoke('listStoryRoutes',{});if(!valid(ticket))return;routes=Array.isArray(listed)?listed:listed.routes??[];
      const chosen=routes.find(r=>r.routeId===routeId)??routes.find(r=>r.routeId===activeRoute())??routes.find(r=>r.isDefault)??routes[0];
      if(!chosen){route=null;renderShell();body.append(el('div','这部作品还没有文稿。',{class:'sm-empty'}));finishRender();return;}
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
    if(!route||state.level==='overview'||busy||reading)return;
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
    const row=el('div',null,{class:'sm-canvas-tools'}),zoom=el('div',null,{class:'sm-zoom-group'});
    zoom.append(btn('zoom-out','−',()=>zoomBy(-.1),{title:'缩小地图'}),el('output',Math.round(state.canvas[state.level].zoom*100)+'%',{id:'studio-map-zoom','aria-label':'地图缩放'}),btn('zoom-in','＋',()=>zoomBy(.1),{title:'放大地图'}));
    const locate=btn('locate','找到当前稿',locateCurrent,{quiet:true});locate.prepend(icon('locate'));
    row.append(zoom,btn('reset','适合窗口',resetCanvas,{quiet:true}),locate);return row;
  }
  function canvas(width,height){
    viewport=el('div',null,{id:'studio-map-canvas',class:'sm-canvas',tabindex:'0',role:'region','aria-label':'文稿地图，用方向键移动，加减号缩放，Home 键回到起点'});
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
  // Redraw the local geometry on resize without reopening a route or fetching text.
  function observeCanvas(redraw){
    if(!viewport||typeof ResizeObserver==='undefined')return;
    const element=viewport,initialWidth=element.clientWidth;
    resizeObserver=new ResizeObserver(()=>{
      if(viewport!==element||!element.clientWidth||element.clientWidth===initialWidth)return;
      captureScroll();redraw();
    });
    resizeObserver.observe(element);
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
    const id=routeDoc(view()?.position.objectId)?.objectId??state.objectId;if(!id)return;
    if(state.level==='history'&&state.objectId!==id){showHistory(id,0);return;}
    if(state.level==='overview'&&(state.query||state.episodeId!=='all')){state.query='';state.episodeId='all';showOverview();}
    const nodes=[...dialog.querySelectorAll('[data-map-object]')],target=nodes.find(n=>n.dataset.mapObject===id&&n.dataset.mapCurrent==='true')??nodes.find(n=>n.dataset.mapObject===id);
    target?.scrollIntoView({block:'center',inline:'center'});target?.querySelector('button')?.focus({preventScroll:true});
  }
  function lineLayer(positions,edges,width,height){
    const svg=svgTag('svg',{class:'sm-links',viewBox:`0 0 ${width} ${height}`,width,height,'aria-hidden':'true'});
    for(const edge of edges){
      const a=positions.get(edge.from),b=positions.get(edge.to);
      if(!a||!b)continue;
      const vertical=edge.vertical;
      const x=vertical?a.x+a.w/2:a.x+a.w,y=vertical?a.y+a.h:a.y+a.h/2;
      // Keep a diagonal fork clear of the branch name above its first card.
      const inlet=a.x===b.x ? 0.5 : 0.82;
      const tx=vertical?b.x+b.w*inlet:b.x,ty=vertical?b.y:b.y+b.h/2;
      const midX=(x+tx)/2,midY=(y+ty)/2;
      const d=vertical?`M${x} ${y} C${x} ${midY},${tx} ${midY},${tx} ${ty}`:`M${x} ${y} C${midX} ${y},${midX} ${ty},${tx} ${ty}`;
      const group=svgTag('g',{class:edge.active?'sm-active-line':'sm-secondary-line'});
      group.append(svgTag('path',{d}),svgTag('circle',{cx:x,cy:y,r:3}),svgTag('circle',{cx:tx,cy:ty,r:3}));
      svg.append(group);
    }
    world.prepend(svg);
  }
  function draftExcerpt(text){
    const lines=(text??'').trimEnd().split('\n').map(line=>line.trim()).filter(Boolean);
    return (lines.at(-1)??'').slice(-280);
  }
  function documentCard(d,box,focus=false){
    const p=view()?.position;
    const current=Boolean(allowed()&&d.branchId&&d.objectId===p?.objectId&&state.routeId===activeRoute()&&d.branchId===p.directionId&&getDraft());
    const card=placeNode(el('article',null,{class:'sm-document-card'+(focus?' sm-focus-card':'')+(current?' sm-current-card':''),'data-map-object':d.objectId,'data-map-current':current}),box);
    const meta=el('div',null,{class:'sm-card-meta'});
    meta.append(icon(current?'edit':'pages'),el('span',current?'正在写':purposeNames[d.purpose]??'文稿'));
    const episode=view()?.listing.episodes?.find(e=>e.objectId===d.episodeId);
    const context=episode?.name??(current?purposeNames[d.purpose]:null);
    if(context)meta.append(el('span',context,{class:'sm-corner-type',title:context}));
    const title=el('h3',d.name,{title:d.name});
    const actions=el('div',null,{class:'sm-card-actions'});
    card.append(meta,title);
    const excerpt=current?draftExcerpt(getDraft()?.text):'';
    if(excerpt)card.append(el('p',excerpt,{class:'sm-draft-excerpt'}));
    if(d.revisionId){
      const saved=d.revision,name=revisionName(saved),number=saved?.nameVersion>0&&saved.versionNumber;
      const designation=number?'第 '+number+' 稿':'已留稿';
      const read=btn(null,name,()=>showReader({kind:'revision',objectId:d.objectId,revisionId:d.revisionId}),{quiet:true,title:'回看'+d.name+' · '+name});
      read.classList.add('sm-card-version');
      const version=el('div',null,{class:'sm-version-link'});
      if(number&&name!==designation)version.append(el('small',designation));
      read.setAttribute('aria-label','回看'+d.name+' · '+name);
      version.append(read);card.append(version);
    }else card.append(el('small',d.hasDraft?'草稿':'还没留过稿',{class:'sm-muted'}));
    const openDoc=btn(null,current?'接着写':'打开文稿',current?resumeWriting:()=>travel(positionFor(d,{directionId:null})),{primary:focus,quiet:!focus,title:(current?'接着写':'打开')+'「'+d.name+'」'});
    openDoc.dataset.mapOpenDocument=d.objectId;actions.append(openDoc);
    actions.append(btn(null,'历史版本',()=>showHistory(d.objectId,0,{allRoutes:false,push:true}),{quiet:true}));
    card.append(actions);return card;
  }
  function drawDocuments(groups,featured){
    const docs=groups.flatMap(g=>g.documents),links=storyReferenceEdges(docs);
    const inputs=new Set(links.filter(e=>e.to===featured.objectId).map(e=>e.from));
    const outputs=new Set(links.filter(e=>e.from===featured.objectId).map(e=>e.to));
    const sources=docs.filter(d=>inputs.has(d.objectId)),targets=docs.filter(d=>outputs.has(d.objectId));
    const compact=body.clientWidth<680;
    const positions=new Map(),labels=[];
    const pad=compact?16:36,gap=compact?26:80,slip=compact?Math.max(250,body.clientWidth-2*pad):224;
    const cover=compact?slip:378,coverHeight=236,slipHeight=134,step=slipHeight+16;
    const leadWidth=cover+(sources.length?slip+gap:0)+(targets.length?slip+gap:0);
    const width=compact?slip+2*pad:Math.max(880,leadWidth+2*pad);
    const bandHeight=Math.max(coverHeight,sources.length*step-16,targets.length*step-16);
    const left=(width-leadWidth)/2;
    const coverX=compact?pad:left+(sources.length?slip+gap:0);
    const coverY=compact?28:64+Math.min(60,(bandHeight-coverHeight)/2);
    positions.set(featured.objectId,{x:coverX,y:coverY,w:cover,h:coverHeight});
    let bottom=compact?coverY+coverHeight:64+bandHeight;
    for(const [rows,incoming] of [[sources,true],[targets,false]]){
      if(!rows.length)continue;
      const x=compact?pad+26:incoming?left:coverX+cover+gap;
      const y=compact?bottom+56:64+Math.min(60,(bandHeight-(rows.length*step-16))/2);
      labels.push({name:incoming?'这篇参考了':'用到这篇的文稿',x,y:y-29});
      rows.forEach((d,i)=>positions.set(d.objectId,{x,y:y+i*step,w:compact?slip-26:slip,h:slipHeight}));
      if(compact)bottom=y+rows.length*step-16;
    }
    const focalLinks=links.filter(e=>e.from===featured.objectId||e.to===featured.objectId);
    const columns=compact?1:3,cell=(width-2*pad-16*(columns-1))/columns;
    for(const g of groups){
      const rest=g.documents.filter(d=>!positions.has(d.objectId));if(!rest.length)continue;
      bottom+=38;
      labels.push({name:g.id==='project'?'其他文稿':g.name,x:pad,y:bottom,shelf:true});
      bottom+=33;
      rest.forEach((d,i)=>positions.set(d.objectId,{x:pad+(i%columns)*(cell+16),y:bottom+Math.floor(i/columns)*step,w:cell,h:slipHeight}));
      bottom+=Math.ceil(rest.length/columns)*step-16;
    }
    const height=bottom+32;
    canvas(width,height);viewport.classList.add('sm-desk');
    // On narrow screens inputs sit below the cover. Route their wires in the
    // outside margin so a line never crosses the face of another manuscript.
    if(compact){
      const svg=svgTag('svg',{class:'sm-links',width,height,'aria-hidden':'true'});
      for(const e of focalLinks){
        const other=positions.get(e.from===featured.objectId?e.to:e.from);
        const end=other.y+other.h/2,rail=pad+8;
        svg.append(svgTag('path',{d:`M${rail} ${coverY+coverHeight} V${end-8} Q${rail} ${end} ${rail+8} ${end} H${other.x}`}));
        svg.append(svgTag('circle',{cx:other.x,cy:end,r:3}));
      }
      world.prepend(svg);
    }else lineLayer(positions,focalLinks,width,height);
    for(const item of labels){
      const label=el('div',item.name,{class:'sm-lane-label'+(item.shelf?' sm-shelf-label':'')});
      Object.assign(label.style,{left:item.x+'px',top:item.y+'px',maxWidth:(width-item.x-pad)+'px'});world.append(label);
    }
    world.append(documentCard(featured,positions.get(featured.objectId),true));
    for(const d of docs)if(d!==featured)world.append(documentCard(d,positions.get(d.objectId)));
    if(state.canvas.overview.zoom===1&&!compact&&viewport.clientWidth<width)applyZoom(Math.max(.65,viewport.clientWidth/width));
  }
  function showOverview(){
    if(!route||!sameProject()||busy)return;captureScroll();epoch++;state.level='overview';reader=null;comparison=null;renderShell();
    const filters=el('div',null,{class:'sm-filters'}),search=el('input',null,{id:'studio-map-search',type:'search',placeholder:'查找文稿或分集…','aria-label':'查找文稿或分集'}),episodes=el('select',null,{id:'studio-map-episode','aria-label':'按分集查看'});search.value=state.query;
    episodes.append(option('all','全部分集和共用文稿'),option('project','只看全片共用文稿'));for(const e of view()?.listing.episodes??[])episodes.append(option(e.objectId,e.name));episodes.value=state.episodeId;
    const intro=el('header',null,{class:'sm-map-intro'});
    intro.append(el('span',state.routeId===activeRoute()?'当前走向':'正在浏览',{class:'sm-kicker'}),el('h3',route.name));
    const searchField=el('label',null,{class:'sm-search-field'});searchField.append(icon('search'),search);
    filters.append(intro,searchField);if(view()?.listing.episodes?.length)filters.append(episodes);body.append(filters);
    const canvasArea=el('div',null,{class:'sm-canvas-area'});body.append(canvasArea);
    const paint=()=>{
      captureScroll();clearCanvas();canvasArea.replaceChildren();
      const grouped=groupCreationDocuments(route.documents,view()?.creationPlans??[]),{groups,process}=groupStoryDocuments(route.documents,view()?.listing.episodes??[],{query:state.query,episodeId:state.episodeId,processIds:grouped.process.map(d=>d.objectId)});
      const shown=groups.flatMap(g=>g.documents);
      const featured=shown.find(d=>d.objectId===state.objectId)??shown.find(d=>d.purpose==='script')??shown[0];
      const original=body;body=canvasArea;
      if(!featured){
        body.append(el('div',process.length?'找到了，展开下方的「写作资料」就能看到。':'没找到文稿，试试别的名字或分集。',{class:'sm-empty'}));
      }else{
        drawDocuments(groups,featured);
        body.append(canvasControls());
      }
      if(process.length){const details=el('details',null,{id:'studio-map-process',class:'sm-process'});details.open=state.processOpen;details.ontoggle=()=>{state.processOpen=details.open;remember();};details.append(el('summary','写作资料 · '+process.length));const list=el('div',null,{class:'sm-process-grid'});for(const d of process){const row=el('div',null,{class:'sm-process-row'});row.append(el('strong',d.name),btn(null,'历史版本',()=>showHistory(d.objectId,0,{allRoutes:false,push:true}),{quiet:true}));list.append(row);}details.append(list);body.append(details);}
      body=original;observeCanvas(paint);remember();
    };
    const resetFilter=()=>{if(viewport){viewport.scrollLeft=0;viewport.scrollTop=0;}state.canvas.overview.left=0;state.canvas.overview.top=0;paint();};
    search.oninput=()=>{state.query=search.value;resetFilter();};episodes.onchange=()=>{state.episodeId=episodes.value;resetFilter();};paint();finishRender();
  }
  async function showHistory(objectId,offset=0,{allRoutes=state.allRoutes,push=false}={}){
    if(!objectId||!sameProject()||busy)return;if(push)pushLocation();captureScroll();state.allRoutes=allRoutes;state.level='history';state.objectId=objectId;state.offset=offset;state.readerRef=null;const ticket=++epoch;renderShell();loading('正在找以前的稿子…');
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
      if(loaded.partialRoutes)setStatus('有些故事走向还没加载好，可以刷新地图再试。',true);
    }catch(error){readError(error,()=>showHistory(objectId,offset),ticket);}
  }
  function renderHistory(){
    clearCanvas();body.replaceChildren();
    const d=doc(),head=el('header',null,{class:'sm-history-head'}),title=el('div',null,{class:'sm-map-intro'});
    title.append(el('label','历史版本',{class:'sm-kicker',for:'studio-map-document'}));
    const picker=el('select',null,{id:'studio-map-document','aria-label':'查看哪篇文稿的历史版本',title:'切换文稿'});
    for(const item of route.documents.filter(item=>!item.trashed))picker.append(option(item.objectId,item.name));
    picker.value=state.objectId;picker.onchange=()=>showHistory(picker.value,0);
    title.append(picker);head.append(title);
    if(routes.length>1)head.append(btn('history-scope',state.allRoutes?'只看这个走向':'看所有走向',()=>showHistory(state.objectId,state.offset,{allRoutes:!state.allRoutes}),{quiet:true}));
    body.append(head);
    const page=storyHistoryPage(history.total,state.offset);
    if(page.previous!==null||page.next!==null){
      const paging=el('div',null,{class:'sm-pagination'});
      paging.append(btn('page-previous','上一页',()=>showHistory(state.objectId,page.previous),{disabled:page.previous===null}),el('span',Math.floor(page.offset/page.limit)+1+' / '+Math.ceil(page.total/page.limit)),btn('page-next','下一页',()=>showHistory(state.objectId,page.next),{disabled:page.next===null}));body.append(paging);
    }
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
      ...[...new Set(revisions.map(r=>r.branchId))].map(branchId=>({branchId,name:'更早的稿子',head:revisions.find(r=>r.branchId===branchId)?.revisionId}))];
    const positions=new Map(),edges=[],lanes=[],depth=new Map();
    function column(revision){
      if(!depth.has(revision.revisionId))depth.set(revision.revisionId,Math.max(0,...(revision.parentRevisionIds??[]).filter(id=>byId.has(id)).map(id=>column(byId.get(id))+1)));
      return depth.get(revision.revisionId);
    }
    const compact=body.clientWidth<680;
    const cardWidth=compact?Math.min(158,Math.max(134,Math.floor((body.clientWidth-58)/2))):204,cardHeight=compact?94:112,draftHeight=compact?148:164;
    const columnStep=cardWidth+(compact?22:72),laneStep=compact?152:228;
    let width=0,height=0;
    function nodeBox(col,lane,draft=false){
      const w=draft&&!compact?254:cardWidth,h=draft?draftHeight:cardHeight;
      const x=compact?20+lane*columnStep:40+col*columnStep;
      const y=compact?46+col*laneStep:90+lane*laneStep+(draft?0:(draftHeight-cardHeight)/2);
      width=Math.max(width,x+w+36);height=Math.max(height,y+h+54);
      return {x,y,w,h,col};
    }
    function place(path,ids,draft){
      const at=lanes.length,used=new Set(),newPositions=[];
      for(const revision of ids){
        if(positions.has(revision.revisionId))continue;
        let col=column(revision);while(used.has(col))col++;used.add(col);
        const p=nodeBox(col,at);positions.set(revision.revisionId,p);newPositions.push(p);
      }
      if(!newPositions.length&&!draft&&!path.routeId)return;
      const anchor=positions.get(path.head);
      const nextCol=Math.max(anchor?anchor.col+1:0,...newPositions.map(p=>p.col+1));
      const draftPos=draft?nodeBox(nextCol,at,true):null;
      if(draftPos){positions.set(path.branchId,draftPos);if(anchor)edges.push({from:path.head,to:path.branchId,active:at===0});}
      const first=newPositions[0]??draftPos??nodeBox(nextCol,at);
      const endpoint=path.routeId&&at>0&&!newPositions.length&&!draft&&anchor;
      if(endpoint){positions.set(path.routeId,first);edges.push({from:path.head,to:path.routeId});}
      lanes.push({path,first,draft,draftPos,endpoint,active:at===0});
    }

    const ordered=[...revisions].reverse();
    const focusedDraft=d?.branchId&&(directions.find(item=>item.branchId===d.branchId)?.hasDraft||state.routeId===activeRoute()&&d.objectId===view()?.position.objectId&&getDraft());
    paths.forEach((path,index)=>{
      const chain=ancestry(path.head),ids=ordered.filter(r=>chain.has(r.revisionId)||path.branchId&&r.branchId===path.branchId&&(index===0?!selected.size:!path.routeId));
      const draft=index===0?focusedDraft:path.hasDraft;
      place(path,ids,draft);
    });
    for(const r of revisions)for(const id of r.parentRevisionIds??[])if(byId.has(id))edges.push({from:id,to:r.revisionId,active:selected.has(id)&&selected.has(r.revisionId)});
    const solo=revisions.length===1&&positions.size===1&&lanes.length===1;
    if(solo){
      const box=positions.get(revisions[0].revisionId);
      box.w=compact?Math.min(body.clientWidth-40,320):340;box.h=148;
      width=box.x*2+box.w;height=box.y+box.h+66;
    }
    canvas(Math.max(260,width),Math.max(244,height));
    lineLayer(positions,edges.map(e=>({...e,vertical:compact})),Math.max(260,width),Math.max(244,height));
    for(const {path,first,draft,draftPos,endpoint,active} of lanes){
      const lane=el('div',null,{class:'sm-lane-label sm-history-lane'+(active?' sm-lane-current':'')+(endpoint?' sm-route-end':'')});
      Object.assign(lane.style,{left:first.x+'px',top:(endpoint?first.y+first.h/2-16:first.y-33)+'px',maxWidth:first.w+'px'});
      lane.append(path.routeId&&!active?btn(null,path.name,()=>browseRoute(path.routeId),{quiet:true}):el('strong',path.name));world.append(lane);
      if(!draft)continue;
      const writing=allowed()&&state.routeId===activeRoute()&&state.objectId===view()?.position.objectId&&path.branchId===view()?.position.directionId;
      const card=el('article',null,{class:'sm-draft-card'+(writing?' sm-current-draft':''),'data-map-object':state.objectId,'data-map-direction':path.branchId,'data-map-current':writing});
      placeNode(card,draftPos);
      const tag=el('div',null,{class:'sm-card-meta'});tag.append(icon('edit'),el('span',writing?'正在写':'草稿'));card.append(tag);
      const excerpt=writing?draftExcerpt(getDraft()?.text):'';
      if(excerpt)card.append(el('p',excerpt,{class:'sm-draft-excerpt'}));
      const actions=el('div',null,{class:'sm-card-actions'});card.append(actions);
      if(writing)actions.append(btn(null,'接着写',resumeWriting,{quiet:true}));
      else actions.append(btn(null,'查看完整草稿',()=>showReader({kind:'draft',objectId:state.objectId,branchId:path.branchId}),{quiet:true}));
      if(writing&&directions.find(item=>item.branchId===path.branchId)?.hasDraft)actions.append(btn(null,'查看完整草稿',()=>showReader({kind:'draft',objectId:state.objectId,branchId:path.branchId}),{quiet:true}));
      world.append(card);
    }
    for(const r of revisions){
      const p=positions.get(r.revisionId);if(!p)continue;
      const card=el('article',null,{class:'sm-revision-card'+(selected.has(r.revisionId)?' sm-selected-revision':''),'data-map-revision':r.revisionId,'data-map-object':r.objectId,'data-map-current':r.revisionId===d?.revisionId});
      placeNode(card,p);if(solo)card.classList.add('sm-solo');
      const name=revisionName(r),ordinal=r.versionNumber?'第 '+r.versionNumber+' 稿':'';
      const detail=[r.nameVersion>0&&ordinal!==name?ordinal:'',r.nameVersion>0&&r.aiOrdinal?'助手来稿':'',r.revisionId===d?.revisionId?'当前稿':''].filter(Boolean).join(' · ');
      if(detail)card.append(el('small',detail));
      card.append(btn(null,name,()=>showReader({kind:'revision',objectId:r.objectId,revisionId:r.revisionId}),{quiet:true}));
      if(r.revisionId===d?.state?.selection)card.append(el('small','正式采用'));
      world.append(card);
    }
    if(!revisions.length&&!focusedDraft)world.append(el('div','还没有历史版本。写作时点「留一稿」，就能在这里找到它。',{class:'sm-empty'}));
    if(state.canvas.history.zoom===1&&viewport.clientWidth<width&&!compact)applyZoom(Math.max(.65,viewport.clientWidth/width));
    body.append(canvasControls());observeCanvas(renderHistory);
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
      return {kind:'draft',objectId:ref.objectId,branchId:ref.branchId,content:{text:draft.text},inputs:draft.inputs??[],baseRevisionId:draft.baseRevisionId??direction?.head??null,displayName:direction?.name??'以前的草稿',documentName:loaded.document?.name,draftVersion:draft.version};
    }
    const loaded=await invoke('readStoryRevision',{objectId:ref.objectId,revisionId:ref.revisionId}),r={...(loaded.revision??loaded),kind:'revision'};if(valid(ticket))cache.set(cacheKey,r);return r;
  }
  async function showReader(ref,rememberTrail=true){
    if(!sameProject())return;
    if(rememberTrail)pushLocation();
    captureScroll();
    const selected=routeDoc(ref.objectId);
    if(selected&&!selected.trashed&&state.objectId!==ref.objectId){
      state.objectId=ref.objectId;state.offset=0;
    }
    state.level='read';state.readerRef={...ref};
    const ticket=++epoch;renderShell();loading('正在打开这稿…');
    try{const loaded=await fetchRef(ref);if(!valid(ticket))return;reader=loaded;comparison=null;renderReader();finishRender();}
    catch(error){readError(error,()=>showReader(ref,false),ticket);}
  }
  function referenceLabel(ref){const selected=doc(ref.objectId),name=ref.documentName??ref.name??selected?.name??'来源文稿',r=cache.get(refKey(ref))??ref;return name+' · '+(r.displayName||r.versionName||r.versionNumber?revisionName(r):'当时用的那稿');}
  function referenceSection(value){
    const section=el('section',null,{class:'sm-reference-section'});section.append(el('h4','参考资料'));
    const refs=refsOf(value);if(!refs.length)section.append(el('p','这稿没有引用其他文稿。',{class:'sm-muted'}));
    for(const ref of refs){const item=el('div',null,{class:'sm-reference-item'}),selected=doc(ref.objectId),different=selected?.revisionId&&selected.revisionId!==ref.revisionId;item.append(btn(null,referenceLabel(ref),()=>showReader({kind:'revision',...exactRef(ref)}),{quiet:true}));if(different)item.append(el('small','写这稿时用的是旧版，现在已换稿'));else if(selected?.revisionId===ref.revisionId)item.append(el('small','现在还在用这稿'));section.append(item);}return section;
  }
  function readerActions(value){
    const row=el('div',null,{class:'sm-reader-actions'}),selected=routeDoc(value.objectId),writable=selected&&!selected.trashed&&allowed();
    if(value.kind==='draft')row.append(btn('resume-direction','接着写草稿',()=>resumeForm(value),{primary:true,disabled:!writable,mutation:true}));
    else row.append(btn('continue','从这稿另写',()=>continueForm(value),{primary:true,disabled:!writable,mutation:true}));
    row.append(btn('compare','比较两稿',()=>beginCompare(value)));
    if(value.kind!=='draft'&&onReference&&view()?.document)row.append(btn('reference','放在旁边参考',()=>external(onReference,{objectId:value.objectId,revisionId:value.revisionId})));
    if(value.kind!=='draft'&&onReview&&selected&&!selected.trashed)row.append(btn('review','审阅这稿',()=>reviewForm(value,selected),{mutation:true,disabled:!canReview()}));
    if(value.kind!=='draft')row.append(btn('rename-version','给这稿改名',()=>nameForm('revision',value),{quiet:true,disabled:!allowed(),mutation:true}));return row;
  }
  function canReview(){
    return view()?.catalog.actions?.some(action=>['approveRevision','adoptRevision'].includes(action));
  }
  function reviewForm(value,selected){
    const {form,error}=openAction('审阅 · '+revisionName(value));
    const actions=view().catalog.actions;
    const baseline=el('input',null,{id:'studio-map-review-retain',type:'checkbox'});
    const choice=el('label',null,{class:'sm-check'});choice.append(baseline,el('span','沿用这稿当时的参考资料'));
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
    const previous=({history:'历史版本',read:'刚才那稿',compare:'两稿对比'})[trail.at(-1)?.level]??'全部文稿';
    const draft=reader.kind==='draft',current=!draft&&Boolean(reader.revisionId)&&routeDoc(reader.objectId)?.revisionId===reader.revisionId;
    const head=heading(documentName(reader.objectId),(draft?'草稿':revisionName(reader))+' · 只读预览');
    if(!draft)head.append(pill(current?'当前稿':'历史版本',current));
    body.replaceChildren(btn('back','← 返回'+previous,back,{quiet:true}),head,readerActions(reader));
    const layout=el('div',null,{class:'sm-reader-layout'}),main=el('div'),text=el('article',null,{id:'studio-map-reader',class:'sm-prose markdown-body','data-object-id':reader.objectId,'data-revision-id':reader.revisionId??'','data-direction-id':reader.branchId??''});prose(text,reader.content?.text);main.append(text);const aside=el('aside',null,{class:'sm-reader-aside'});if(refsOf(reader).length)aside.append(referenceSection(reader));
    const parents=reader.kind==='draft'?[reader.baseRevisionId].filter(Boolean):reader.parentRevisionIds??[];if(parents.length){const source=el('section');source.append(el('h4','这稿改自'));for(const id of parents){const r=history?.revisions?.find(r=>r.revisionId===id)??cache.get(refKey({objectId:reader.objectId,revisionId:id}));source.append(btn(null,r?revisionName(r):'查看上一稿',()=>showReader({kind:'revision',objectId:reader.objectId,revisionId:id}),{quiet:true}));}aside.append(source);}
    layout.append(main);if(aside.children.length)layout.append(aside);body.append(layout);
  }
  async function ensureHistory(objectId,ticket){if(history?.objectId===objectId||history?.revisions?.some(r=>r.objectId===objectId))return;const h=await invoke('readStoryHistory',{routeId:state.routeId,objectId,offset:state.objectId===objectId?state.offset:0,limit:PAGE_SIZE});if(valid(ticket))history={...h,objectId};}
  async function beginCompare(value){
    const ticket=epoch;try{await ensureHistory(value.objectId,ticket);if(!valid(ticket))return;const current={kind:value.kind,objectId:value.objectId,...(value.kind==='draft'?{branchId:value.branchId}:{revisionId:value.revisionId})},other=(history?.revisions??[]).find(r=>r.revisionId!==value.revisionId);
      if(other)return showCompare([{kind:'revision',objectId:value.objectId,revisionId:other.revisionId},current]);
      const draft=(history?.directions??[]).find(d=>d.hasDraft&&d.branchId!==value.branchId);if(draft)return showCompare([{kind:'draft',objectId:value.objectId,branchId:draft.branchId},current]);
      setStatus('目前只有这一稿。再留一稿或写一份草稿，就能比较了。');
    }catch(error){if(valid(ticket))setStatus(message(error,true),true);}
  }
  function compareChoices(objectId,selected){
    const choices=new Map();for(const r of history?.revisions??[])if(r.objectId===objectId)choices.set(refKey(r),{kind:'revision',objectId,revisionId:r.revisionId,label:revisionName(r)});
    for(const d of history?.directions??[])if(d.hasDraft)choices.set(refKey({kind:'draft',objectId,branchId:d.branchId}),{kind:'draft',objectId,branchId:d.branchId,label:d.name+' · 草稿'});
    for(const [i,r]of state.compareRefs.entries())if(r.objectId===objectId&&!choices.has(refKey(r)))choices.set(refKey(r),{...r,label:revisionName(comparison?.[i]??cache.get(refKey(r)))});
    if(!choices.has(refKey(selected)))choices.set(refKey(selected),{...selected,label:'选中的稿子'});return [...choices.values()];
  }
  async function showCompare(refs,rememberTrail=true){
    if(!sameProject())return;if(rememberTrail)pushLocation();captureScroll();state.level='compare';state.compareRefs=refs.map(r=>({...r}));if(state.objectId!==refs[1].objectId){state.objectId=refs[1].objectId;state.offset=0;}const ticket=++epoch;renderShell();loading('正在打开两稿…');
    try{const loaded=await Promise.all(refs.map(fetchRef));if(!valid(ticket))return;comparison=loaded;await ensureHistory(refs[1].objectId,ticket);if(!valid(ticket))return;renderCompare();finishRender();}
    catch(error){readError(error,()=>showCompare(refs,false),ticket);}
  }
  function renderCompare(){
    body.replaceChildren();body.append(btn('back','← 返回正文',back,{quiet:true}),heading('看看改了什么','两稿不同的地方已标出，原文不会改变。'));
    const page=storyHistoryPage(history?.total??0,history?.offset??state.offset),paging=el('div',null,{class:'sm-pagination'});if(page.previous!==null||page.next!==null){paging.append(el('span',page.total?'可选版本 '+page.start+'—'+page.end+' / '+page.total:'可对照以前的草稿',{class:'sm-muted'}),btn('compare-page-previous','较新的稿子',()=>loadComparePage(page.previous),{disabled:page.previous===null}),btn('compare-page-next','更早的稿子',()=>loadComparePage(page.next),{disabled:page.next===null}));body.append(paging);}
    const grid=el('div',null,{class:'sm-comparison'});
    comparison.forEach((value,i)=>{const col=el('section',null,{class:'sm-compare-column'}),label=el('label',i?'正在看的稿子':'对照稿',{for:'studio-map-compare-'+i}),select=el('select',null,{id:'studio-map-compare-'+i}),choices=compareChoices(value.objectId,state.compareRefs[i]);for(const r of choices)select.append(option(refKey(r),r.label));select.value=refKey(state.compareRefs[i]);select.onchange=()=>{const next=choices.find(r=>refKey(r)===select.value),refs=state.compareRefs.map(r=>({...r}));refs[i]=next.kind==='draft'?{kind:'draft',objectId:next.objectId,branchId:next.branchId}:{kind:'revision',objectId:next.objectId,revisionId:next.revisionId};showCompare(refs,false);};
      const text=el('article',null,{id:'studio-map-compare-text-'+i,class:'sm-prose sm-comparison-text markdown-body','data-object-id':value.objectId,'data-revision-id':value.revisionId??''});if(renderComparison)renderComparison(text,value.content?.text??'',comparison[1-i].content?.text??'');else prose(text,value.content?.text);col.append(label,select,text,referenceSection(value));if(i)col.append(readerActions(value));grid.append(col);});body.append(grid);
  }
  async function loadComparePage(offset){
    if(offset===null||busy||!sameProject())return;const ticket=++epoch;loading('正在找可比较的稿子…');
    try{const loaded=await invoke('readStoryHistory',{routeId:state.routeId,objectId:state.compareRefs[1].objectId,offset,limit:PAGE_SIZE});if(!valid(ticket))return;history=loaded;state.offset=offset;renderCompare();finishRender();}
    catch(error){readError(error,()=>loadComparePage(offset),ticket);}
  }
  function formActions(form,error,label,submit){const actions=el('div',null,{class:'sm-form-actions'}),cancel=btn('action-cancel','取消',closeAction),confirm=btn('action-confirm',label,null,{primary:true});confirm.type='submit';actions.append(cancel,confirm);form.append(error,actions);form.onsubmit=async e=>{e.preventDefault();if(!busy)await submit();};return confirm;}
  function nameForm(kind,value=reader){
    if(!allowed()||busy||reading||!route)return;
    const spec={
      fork:{title:'试试新走向',label:'给新走向起个名字',initial:route.name+' · 另一种可能',submit:'创建新走向',help:'从「'+route.name+'」里选好的各篇文稿开始。还没留稿的修改留在原处，之后两边可以分开写。'},
      route:{title:'给这个走向改名',label:'故事走向',initial:route.name,submit:'保存',help:'只改名字。文稿、草稿和每篇选用的版本都保留。'},
      revision:{title:'给这稿改名',label:'稿名',initial:revisionName(value),submit:'保存',help:'只改名字。正文、参考资料和审阅结果都保留。'},
    }[kind];
    if(!spec)return;
    const method={fork:'forkStoryRoute',route:'renameStoryRoute',revision:'renameRevision'}[kind],base=kind==='fork'?{routeId:state.routeId,expectedVersion:route.version,expectedToken:route.token}:kind==='route'?{routeId:state.routeId,expectedVersion:route.version}:{objectId:value.objectId,revisionId:value.revisionId,expectedNameVersion:value.nameVersion};
    const pending=client.get?.('request/'+operationKey(method,base)),{form,error}=openAction(spec.title),label=el('label',spec.label,{class:'sm-field',for:'studio-map-name'}),input=el('input',null,{id:'studio-map-name',name:'name',required:'',maxlength:'120',autocomplete:'off'});input.value=pending?.input.versionName??pending?.input.name??spec.initial??'';label.append(input);form.append(el('p',spec.help,{class:'sm-muted'}),label);
    if(pending){input.disabled=true;form.append(el('p','暂时没收到上次的结果。先核对，避免重复保存。',{class:'sm-form-note'}));}
    formActions(form,error,pending?'核对上次操作':spec.submit,async()=>{const name=input.value.trim();if(!name||Array.from(name).length>120||/\p{Cc}/u.test(name)){error.textContent='请填写 1 至 120 字的名称。';input.focus();return;}await mutation(method,{...base,[kind==='revision'?'versionName':'name']:name},async(result,frozen)=>{
        if(kind==='fork'){notify('已创建「'+(result.name??frozen.name)+'」。要切换到这个走向写作，可在「项目文件」里选择它。');await loadRoute(result.routeId,clean({level:'overview',objectId:state.objectId}));}
        else{if(kind==='revision')cache.delete(refKey(value));notify('名字已保存。');await refresh();}
      },error);});input.focus();input.select();
  }
  function continueForm(value){
    const d=routeDoc(value.objectId);if(!d||d.trashed||!allowed()||busy||reading)return;const selectedRoute={routeId:state.routeId,name:route.name},base={routeId:state.routeId,objectId:value.objectId,revisionId:value.revisionId,expectedDocumentVersion:d.routeVersion,carryReferences:true},pending=client.get?.('request/'+operationKey('selectStoryRevision',base)),{form,error}=openAction('从这稿另写');
    form.append(el('p','从「'+revisionName(value)+'」另起一稿，接下来在「'+selectedRoute.name+'」里写这一稿。',{class:'sm-form-lead'}),el('p','原稿和草稿都会保留，其他故事走向不受影响。',{class:'sm-muted'}));
    const label=el('label',null,{class:'sm-check'}),check=el('input',null,{id:'studio-map-carry-references',type:'checkbox'});check.checked=pending?.input.carryReferences??true;check.disabled=Boolean(pending);label.append(check,el('span','沿用当时的参考资料'));
    const refs=refsOf(value),references=el('div',null,{class:'sm-form-references'});
    if(refs.length){
      form.append(label,el('p','即使资料后来有修改，也会沿用当时的版本。取消勾选后，可以在写作时重新选。',{class:'sm-muted'}));
      references.append(el('h4','这稿用过的参考资料'));
      form.append(references);
    }
    for(const ref of refs){const row=el('details',null,{class:'sm-inline-reference'}),summary=el('summary',referenceLabel(ref));row.append(summary);let loaded=false;row.ontoggle=async()=>{if(!row.open||loaded)return;loaded=true;row.querySelector('article')?.remove();const target=actionDialog,ticket=epoch,content=el('article','正在打开参考资料…',{class:'sm-prose'});row.append(content);try{const r=await fetchRef({kind:'revision',...exactRef(ref)});if(target!==actionDialog||!valid(ticket))return;prose(content,r.content?.text);}catch(error){if(target===actionDialog&&valid(ticket)){loaded=false;content.textContent=message(error,true);}}};references.append(row);}
    formActions(form,error,pending?'核对上次操作':'开始写',()=>mutation('selectStoryRevision',{...base,carryReferences:check.checked},async(result,frozen)=>{
      notify('已另起一稿。原稿和草稿都还在。');await enterSavedDirection(positionFor(d,{routeId:selectedRoute.routeId,directionId:result.branchId,revisionId:frozen.revisionId}));
    },error));
  }
  function resumeForm(value){
    const d=routeDoc(value.objectId);if(!d||d.trashed||!allowed()||busy||reading)return;const {form,error}=openAction('接着写草稿');form.append(el('p','接着写「'+documentName(value.objectId)+'」的这份草稿？其他草稿仍能在「历史版本」里找到。',{class:'sm-form-lead'}));const preview=el('article',null,{class:'sm-prose sm-form-preview'});prose(preview,value.content?.text);form.append(preview);
    formActions(form,error,'接着写草稿',()=>mutation('resumeStoryDirection',{routeId:state.routeId,objectId:value.objectId,branchId:value.branchId,expectedDocumentVersion:d.routeVersion},async result=>enterSavedDirection(positionFor(d,{directionId:result.branchId,revisionId:null})),error));
  }
  async function enterSavedDirection(position){
    const target=dialog;let success=false;
    try{success=await navigate(position);}catch{/* The route mutation has already succeeded; do not offer a second write. */}
    if(dialog!==target)return;
    if(success===true){close();return;}
    await refresh();setStatus('写作位置已保存，暂时没能打开正文。',true);status.append(btn('retry-writing','打开正文',()=>travel(position),{quiet:true}));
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
  return {open,close,dismiss,overview:browseOverview,refresh,destroy(){close({restoreFocus:false});destroyed=true;},get isOpen(){return Boolean(dialog);}};
}
