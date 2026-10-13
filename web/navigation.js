import { workspacePages, readLocation, locationURL, routePreferenceKey, rememberedLocation, inEpisode, shortId } from './navigation-state.js';

const explanations = {
  FORBIDDEN:'尚未连接有效成员。请从受信本机启动终端取得自己的进入链接。',
  INVALID_MEMBER_SESSION:'成员会话已失效。请用本机启动终端签发的原成员链接重新进入。',
  SESSION_EXPIRED:'成员会话已到期。已确认保存的内容仍在作品中；请先保留未确认输入，再以原成员重新进入。',
  SESSION_MEMBER_MISMATCH:'该链接属于另一位成员。请使用原成员的链接，或在独立浏览器配置中进入。',
  PROJECT_NOT_ALLOWED:'当前成员没有这个作品的访问权限。请联系本机工作区管理者配置权限，或明确选择其他作品。',
  ACTION_NOT_ALLOWED:'当前成员未获此操作许可。可以继续阅读；如需编辑或人审，请由工作区管理者配置相应许可。',
  NAV_INVALID_LOCATION:'位置链接不完整或有冲突。请核对作品、范围与对象标识。',
  NAV_CONTEXT_REQUIRED:'该链接缺少作品身份。请通过作品总览取得完整对象链接。',
  NAV_TARGET_REQUIRED:'该版本链接缺少对象身份。请通过作品总览选择准确对象。',
  NAV_TARGET_NOT_FOUND:'指定对象已不可读取。原目标保留在地址中，请核对链接或返回作品总览。',
  NAV_SCOPE_MISMATCH:'指定对象不在当前分集范围中。请核对原链接，或明确选择范围后再进入。',
  NAV_ROUTE_MISMATCH:'指定对象属于另一种创作内容。请从作品总览打开它的专用页面。',
  NAV_REVISION_MISMATCH:'指定版本不属于该对象或已不可读取。没有替换为最新版本，请核对原链接。',
  NAV_DIRECTION_MISMATCH:'指定写法不属于该作品与文档。没有改选原写法，请核对链接。',
  OBJECT_NOT_FOUND:'指定对象无法读取。请核对作品及对象链接。',
  REVISION_NOT_FOUND:'指定版本无法读取。请核对版本链接；当前不会改选其他版本。'
};
const node=(tag,text,attrs={})=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);return e;};
const option=(value,text)=>node('option',text,{value});
export async function workspaceRequest(path,p={}) {
  let data;
  try { const response=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(p),signal:AbortSignal.timeout(15000)}); data=await response.json(); }
  catch { throw Object.assign(Error('连接未确认'),{code:'NAV_CONNECTION',network:true}); }
  if(!data.ok)throw Object.assign(Error(data.error.code),data.error);
  return data.result;
}

/** Shared location/identity UI. Its preferences contain IDs only, never credentials or content. */
export function createNavigation({onEnter,canLeave=()=>true,hasUnconfirmed=()=>false,onExpire=()=>{},onReenter,onOverview=()=>{}}={}) {
  const page=location.pathname,main=document.querySelector('main');
  let context=readLocationSafe(),catalog=null,projects=[],session=null,preferences={},active=false,entering=false,expired=false,expiryTimer,pollTimer,overviewTimer,guardedActions={},lastURL=location.pathname+location.search;
  const root=node('div',null,{id:'workspace-shell'}),header=node('header',null,{class:'workbench-header'}),brand=node('a','STORY / WORKBENCH',{class:'workbench-brand',href:'/overview'});
  const heading=node('div',null,{class:'workbench-heading'}),title=node('h1','创作者工作台'),subtitle=node('p','准确保存 · 自由继续');heading.append(title,subtitle);
  const selectors=node('div',null,{class:'workbench-selectors'}),projectSelect=node('select',null,{id:'workspace-project','aria-label':'当前作品'}),episodeSelect=node('select',null,{id:'workspace-episode','aria-label':'当前创作范围'});
  const projectLabel=node('label','作品'),episodeLabel=node('label','范围');projectLabel.append(projectSelect);episodeLabel.append(episodeSelect);selectors.append(projectLabel,episodeLabel);
  const identity=node('p','正在确认成员…',{id:'workspace-member',class:'workbench-identity'});header.append(brand,heading,selectors,identity);
  const sidebar=node('aside',null,{class:'workbench-sidebar'}),navigation=node('nav',null,{'aria-label':'创作导航',id:'workspace-navigation'});
  for(const [path,label] of workspacePages){const a=node('a',label,{href:path,'data-page':path});if(path===page)a.setAttribute('aria-current','page');navigation.append(a);}
  const position=node('div',null,{class:'workbench-position'}),positionLabel=node('strong','当前位置'),positionText=node('p','请先选择作品',{id:'workspace-location'}),counts=node('p','',{id:'workspace-counts'});position.append(positionLabel,positionText,counts);
  const back=node('a','返回作品总览',{id:'workspace-return',href:'/overview'});sidebar.append(navigation,position,back,node('p','创作对话与编排在 Codex 中继续。这里保存作品事实与创作者决定。',{class:'workbench-footnote'}));
  const notice=node('section',null,{id:'workspace-notice',class:'workbench-notice',role:'status','aria-live':'polite'}),noticeText=node('p','正在读取作品身份…',{id:'workspace-notice-text'}),retry=node('button','重试读取',{id:'workspace-retry'});notice.append(noticeText,retry);retry.hidden=true;
  const reentry=node('details',null,{id:'workspace-reentry'});reentry.append(node('summary','会话与可信重新进入'));
  reentry.append(node('p','会话到期后，在本机启动终端输入 r 成员序号，取得原成员的一次性链接。粘贴后保留当前作品与页面输入。服务重启时请使用新服务的入口，并先复制或下载未确认内容。'));
  const reentryLabel=node('label','原成员重新进入链接'),reentryInput=node('input',null,{type:'password',autocomplete:'off',id:'workspace-reentry-link'}),reenter=node('button','以原成员重新进入',{id:'workspace-reenter'});reentryLabel.append(reentryInput);reentry.append(reentryLabel,reenter);notice.append(reentry);
  const chooser=node('section',null,{id:'workspace-chooser',class:'workbench-chooser'});chooser.append(node('h2','选择一部作品'),node('p','从已有内容继续。作品身份与成员身份分别显示；未选择前不会打开第一部作品。'));
  const choices=node('div',null,{class:'workbench-projects'});chooser.append(choices);chooser.hidden=true;
  root.append(header,sidebar,notice,chooser);document.body.prepend(root);document.body.classList.add('workspace-app');main.classList.add('workspace-content');main.hidden=true;
  // Existing page controls remain as adapters; the common selector is the visible project control.
  const legacyProject=document.getElementById('project');if(legacyProject){legacyProject.closest('label')?.classList.add('workbench-legacy-project');legacyProject.setAttribute('aria-label','当前作品（页面适配）');}
  const api={start,reportError,setTarget,refreshSummary,showEmpty,registerActions,applyPermissions,go,href,reenter:reenterFromLink,has:objectId=>!!catalog?.objects.some(o=>o.objectId===objectId),inScope:episodeId=>inEpisode(context.episode,episodeId),metadata:objectId=>catalog?.objects.find(o=>o.objectId===objectId),label:(objectId,fallback='未命名内容')=>{const o=catalog?.objects.find(o=>o.objectId===objectId);return `${o?.name||fallback} · ${shortId(objectId)}`;},get context(){return {...context};},get data(){return catalog;},get projects(){return projects;},get session(){return session;},get expired(){return expired;},get actions(){return catalog?.actions??[];}};
  function readLocationSafe(){try{return readLocation(location.search,page);}catch(e){return {path:page,error:e};}}
  function prefKey(){return 'workbench-navigation/v1/'+session.actorId;}
  function readPreferences(){try{preferences=JSON.parse(localStorage.getItem(prefKey()))??{};}catch{preferences={};}}
  function remember(){if(!active||!context.projectId||!session)return;preferences.actorId=session.actorId;preferences.last={projectId:context.projectId,episode:context.episode};preferences.routes??={};preferences.routes[routePreferenceKey(context)]={...context};delete preferences.routes[routePreferenceKey(context)].error;try{localStorage.setItem(prefKey(),JSON.stringify(preferences));}catch{/* Preferences are optional and never a save confirmation. */}}
  function href(path,target={}) {
    const base={path,projectId:context.projectId??null,episode:context.episode??null};
    const remembered={...(preferences.routes?.[routePreferenceKey(base)]??{})};
    if(Object.hasOwn(target,'objectId')||Object.hasOwn(target,'revisionId'))
      for(const key of ['shotId','cueId','sourceStart','sourceEnd','planId','planRevisionId','requirementId','compareObjectId','compareRevisionId','avShotId','avCueId'])delete remembered[key];
    return locationURL({...base,...(remembered??{}),...target,path});
  }
  function updateLinks(){for(const a of navigation.querySelectorAll('a'))a.href=href(a.dataset.page);brand.href=href('/overview',{objectId:null,revisionId:null,directionId:null});back.href=brand.href;}
  async function leave(){const allowed=await canLeave();if(allowed===false)return false;if(hasUnconfirmed()){noticeText.textContent='当前仍有未确认输入或请求。请先保存、重试同一次请求或在原页面明确放弃，再切换。';notice.dataset.state='warning';return false;}return true;}
  async function go(url){if(!await leave())return false;location.assign(url);return true;}
  root.addEventListener('click',event=>{const a=event.target.closest('a');if(!a||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||event.button!==0)return;const url=new URL(a.href,location.href);if(url.origin!==location.origin)return;event.preventDefault();go(url.pathname+url.search).catch(reportError);});
  // Catch old page links too, so no legacy shortcut can silently lose the selected work.
  main.addEventListener('click',event=>{const a=event.target.closest('a[href]');if(!a||a.download||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;const url=new URL(a.href,location.href);if(url.origin!==location.origin||!workspacePages.some(([p])=>p===url.pathname))return;event.preventDefault();go(url.search?url.pathname+url.search:href(url.pathname)).catch(reportError);});
  projectSelect.onchange=async()=>{const selected=projectSelect.value;projectSelect.value=context.projectId??'';if(!selected)return;await go(locationURL({path:'/overview',projectId:selected}));};
  episodeSelect.onchange=async()=>{const selected=episodeSelect.value;episodeSelect.value=context.episode??'';await go(locationURL({path:page,projectId:context.projectId,episode:selected}));};
  retry.onclick=()=>{if(active)refreshSummary().catch(reportError);else start().catch(reportError);};
  async function reenterFromLink(value){
    const link=new URL(value);if(link.origin!==location.origin||!link.hash)throw Error('请粘贴当前本机服务签发的原成员链接；服务地址变化时请打开新入口。');
    await workspaceRequest('connect',{key:link.hash.slice(1)});reentryInput.value='';await readSession();expired=false;
    // An expired first load never initialized the page. Existing pages use the
    // lighter callback so unconfirmed edits and original requests stay intact.
    if(!active){await start();if(!active)return false;}
    else {projects=await workspaceRequest('projects');await refreshSummary();await onReenter?.(api);}
    main.hidden=false;notice.dataset.state='ready';noticeText.textContent='已以原成员重新进入；当前作品、对象和未确认输入保持。';applyPermissions();return true;
  }
  reenter.onclick=async()=>{try{await reenterFromLink(reentryInput.value);}catch(e){reportError(e);}};
  function choose(){active=false;main.hidden=true;chooser.hidden=false;choices.replaceChildren();projectSelect.replaceChildren(option('','选择作品'),...projects.map(p=>option(p.project.projectId,`${p.project.name||'未命名作品'} · ${shortId(p.project.projectId)}`)));episodeSelect.replaceChildren(option('','选择作品后显示范围'));episodeSelect.disabled=true;for(const p of projects){const a=node('a',null,{class:'workbench-project-card',href:locationURL({path:'/overview',projectId:p.project.projectId}),'data-project-id':p.project.projectId});a.append(node('strong',p.project.name||'未命名作品'),node('span',`成员 ${p.member.name} · 作品 ${shortId(p.project.projectId)}`),node('span',p.actions.includes('edit')?'可编辑与继续':'只读访问'));choices.append(a);}noticeText.textContent='身份已确认，请选择作品。';notice.dataset.state='ready';retry.hidden=true;identity.textContent=projects[0]?`成员 ${projects[0].member.name} · ${shortId(session.actorId)}`:'当前成员暂无可进入作品';updateLinks();}
  async function readSession(){session=await workspaceRequest('session');const item=session.projects.find(p=>p.projectId===context.projectId);if(item?.invalid||item?.expired)throw Object.assign(Error(item.code??'SESSION_EXPIRED'),{code:item.code??'SESSION_EXPIRED'});clearTimeout(expiryTimer);if(item?.expiresAt){const delay=Math.max(0,item.expiresAt-Date.now()+20);expiryTimer=setTimeout(()=>checkSession(),Math.min(delay,2147483647));if(delay<=20)throw Object.assign(Error('SESSION_EXPIRED'),{code:'SESSION_EXPIRED'});}return session;}
  async function checkSession(){try{await readSession();}catch(e){reportError(e);}}
  async function refreshSummary(){if(!context.projectId)return;const payload={projectId:context.projectId,episode:context.episode??undefined,path:page,...(context.objectId?{objectId:context.objectId}:{}),...(context.revisionId?{revisionId:context.revisionId}:{}),...(context.directionId?{directionId:context.directionId}:{})};
    const result=await workspaceRequest('navigation',payload);catalog=result;context.episode=result.episode;renderContext();await onOverview(result,api);return result;
  }
  function renderContext(){
    const p=projects.find(p=>p.project.projectId===context.projectId);projectSelect.replaceChildren(option('','选择作品'),...projects.map(p=>option(p.project.projectId,`${p.project.name||'未命名作品'} · ${shortId(p.project.projectId)}`)));projectSelect.value=context.projectId;
    episodeSelect.replaceChildren(...(catalog.episodes.length?[option('all','全作品 · 所有分集')]:[]),option('project',catalog.episodes.length?'作品级内容 · 无分集归属':'短片 · 无分集'),...catalog.episodes.map(e=>option(e.objectId,`${e.name} · ${shortId(e.objectId)}`)));episodeSelect.value=context.episode;episodeSelect.disabled=false;
    title.textContent=catalog.project.name||'未命名作品';subtitle.textContent=workspacePages.find(([p])=>p===page)?.[1]??'创作者工作台';document.title=`${title.textContent} · ${subtitle.textContent}`;
    identity.textContent=`成员 ${catalog.member.name} · ${shortId(catalog.member.actorId)}${catalog.actions.includes('edit')?'':' · 只读'}\n工作线 ${catalog.branch.name} · ${shortId(catalog.branch.branchId)}`;
    const object=catalog.objects.find(o=>o.objectId===context.objectId);
    positionText.textContent=object?`${object.name} · ${shortId(object.objectId)}${context.revisionId?'\n版本 '+shortId(context.revisionId):'\n尚未指定版本'}`:'当前范围 · 未指定对象';
    counts.textContent=`${catalog.saved.length} 项已保存入口 · ${catalog.pending.length} 项待审 · ${catalog.attention.length} 项需核对`;
    if(legacyProject){legacyProject.replaceChildren(...projects.map(p=>option(p.project.projectId,`${p.project.name||'未命名作品'} · ${shortId(p.project.projectId)}`)));legacyProject.value=context.projectId;}
    if(!expired){noticeText.textContent=`${p?.actions.includes('edit')?'可以继续创作':'当前为只读访问'}。保存、批准与正式采用分别记录。`;notice.dataset.state='ready';retry.hidden=true;}
    let origin=document.getElementById('workspace-origin');
    if(!origin){origin=node('a','返回镜头与声音',{id:'workspace-origin'});main.prepend(origin);}
    origin.hidden=!context.returnTo;if(context.returnTo){origin.href=context.returnTo;origin.textContent=context.returnTo.startsWith('/materials?')?'返回素材审阅':'返回镜头与声音';}
    updateLinks();applyPermissions();
  }
  function setTarget(target,{push=false}={}){
    if(!active)return;
    const same=context.objectId===target.objectId&&context.revisionId===target.revisionId;
    if(!same)for(const key of ['shotId','cueId','sourceStart','sourceEnd'])delete context[key];
    context={...context,...target,objectId:target.objectId??null,revisionId:target.revisionId??null,directionId:target.directionId??null};
    const url=locationURL(context);if(url!==location.pathname+location.search)history[push?'pushState':'replaceState'](null,'',url);lastURL=url;remember();updateLinks();const o=catalog?.objects.find(o=>o.objectId===context.objectId);positionText.textContent=o?`${o.name} · ${shortId(o.objectId)}${context.revisionId?'\n版本 '+shortId(context.revisionId):'\n尚未指定版本'}`:context.objectId?`对象 ${shortId(context.objectId)}${context.revisionId?' · 版本 '+shortId(context.revisionId):''}`:'当前范围 · 未指定对象';
  }
  async function start(){
    try{
      context=readLocation(location.search,page);if(location.hash){const key=location.hash.slice(1);history.replaceState(null,'',location.pathname+location.search);await workspaceRequest('connect',{key});}
      await readSession();readPreferences();context=rememberedLocation(preferences,session.actorId,page,context);
      projects=await workspaceRequest('projects');if(!context.projectId){choose();return;}
      if(!projects.some(p=>p.project.projectId===context.projectId))throw Object.assign(Error('PROJECT_NOT_ALLOWED'),{code:'PROJECT_NOT_ALLOWED'});
      await readSession();await refreshSummary();active=true;entering=true;chooser.hidden=true;main.hidden=false;
      history.replaceState(null,'',locationURL(context));lastURL=location.pathname+location.search;
      try{await onEnter?.(api);}finally{entering=false;}
      remember();updateLinks();applyPermissions();clearInterval(pollTimer);pollTimer=setInterval(checkSession,10000);clearInterval(overviewTimer);overviewTimer=setInterval(()=>{if(active&&!expired)refreshSummary().catch(reportError);},15000);
      document.body.dataset.workspaceReady='true';
    }catch(e){active=false;entering=false;main.hidden=true;reportError(e,{fatal:true});}
  }
  function reportError(e,{fatal=false}={}){
    const code=e.code??(/^[A-Z][A-Z_]+$/.test(e.message)?e.message:e.network?'NAV_CONNECTION':null);
    const text=code==='NAV_CONNECTION'?'无法确认与本机作品后台的连接。当前状态未读取，不表示没有内容或任务。请确认服务仍在运行并重试；保留未确认输入和原请求。':explanations[code]??e.message;
    noticeText.textContent=text+(code?`（${code}）`:'');notice.dataset.state='error';retry.hidden=false;
    let keepBuffer=false;
    if(['SESSION_EXPIRED','INVALID_MEMBER_SESSION','FORBIDDEN'].includes(code)){expired=true;reentry.open=true;keepBuffer=onExpire(code)===true;applyPermissions();}
    if(fatal){main.hidden=!keepBuffer;positionText.textContent=`原目标：作品 ${shortId(context.projectId)}${context.objectId?' · 对象 '+shortId(context.objectId):''}${context.revisionId?' · 版本 '+shortId(context.revisionId):''}`;updateLinks();if(projects.length){projectSelect.replaceChildren(option('','明确选择其他作品'),...projects.map(p=>option(p.project.projectId,`${p.project.name} · ${shortId(p.project.projectId)}`)));projectSelect.value=context.projectId??'';}}
    notice.scrollIntoView({block:'nearest'});
  }
  function showEmpty(text,links=[]){let empty=document.getElementById('workspace-empty');if(!empty){empty=node('section',null,{id:'workspace-empty',class:'workbench-empty'});main.prepend(empty);}empty.replaceChildren(node('h2','从已有内容继续'),node('p',text));for(const [path,label] of links)empty.append(node('a',label,{href:href(path,{objectId:null,revisionId:null,directionId:null})}));empty.hidden=!text;}
  function registerActions(map){guardedActions=map;for(const [action,selectors] of Object.entries(map))for(const selector of selectors)for(const el of main.querySelectorAll(selector))el.dataset.workspaceAction=action;applyPermissions();}
  function applyPermissions(){if(!catalog&&!expired)return;for(const [action,selectors] of Object.entries(guardedActions))for(const selector of selectors)for(const el of main.querySelectorAll(selector)){el.dataset.workspaceAction=action;const prop=el.matches('textarea,input:not([type=button]):not([type=checkbox]):not([type=file])')?'readOnly':'disabled';if(expired||!catalog?.actions.includes(action)){if(!el.dataset.workspaceRestricted)el.dataset.workspaceRestricted=JSON.stringify({prop,value:el[prop],title:el.title});el[prop]=true;el.title=expired?'会话已到期，请以原成员重新进入':'当前成员未获此操作许可';}else if(el.dataset.workspaceRestricted){const old=JSON.parse(el.dataset.workspaceRestricted);el[old.prop]=old.value;el.title=old.title;delete el.dataset.workspaceRestricted;}}}
  const observer=new MutationObserver(()=>applyPermissions());observer.observe(main,{subtree:true,childList:true});
  window.addEventListener('beforeunload',e=>{if(hasUnconfirmed()){e.preventDefault();e.returnValue='';}});
  window.addEventListener('pagehide',()=>{clearInterval(pollTimer);clearInterval(overviewTimer);clearTimeout(expiryTimer);observer.disconnect();});
  window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
  window.addEventListener('popstate',async()=>{if(!await leave()){history.pushState(null,'',lastURL);return;}await start();});
  return api;
}
