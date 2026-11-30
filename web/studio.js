import {createStudioMap} from './studio-map.js';
import {createRichEditor,renderDocument,renderComparison,openImportDialog,openExportDialog,createStudioNotes} from './editor.bundle.js';
// Layout, theme, project cards, reader composition and splitter motion adapted
// from Screenwriter Workbench 1.8.8 (Leo + Claude, package-declared MIT).
// See docs/evidence/u1/reuse.json. Donor API/controllers are never loaded.
import {createStudioAdapter} from './studio-api.js';
import {groupCreationDocuments,createStudioState,createStudioTransition,panels,readStudioLocation,studioURL,readPreferences,writePreferences} from './studio-state.js';
import {locationURL} from './navigation-state.js';
import {createWritingClient} from './writing-client.js';
import {createStudioEditor,purposes} from './studio-editor.js';
// An already running host can serve new client files before its new static routes
// are installed. A missing production module must not take writing offline.
const productionModule=import('./studio-production.js').catch(()=>null);
const settingsModule=import('./studio-settings.js').catch(()=>null);
const mediaModule=import('./studio-media.js').catch(()=>null);
import {createStudioTrash} from './studio-trash.js';
import {createStudioAssistant} from './studio-assistant.js';
import {versionName,orderedVersions} from './studio-presentation.js';

const $=id=>document.getElementById(id),api=createStudioAdapter({storyMode:true});
const el=(tag,text,attributes={})=>{const n=document.createElement(tag);if(text!==null&&text!==undefined)n.textContent=text;for(const [k,v]of Object.entries(attributes))n.setAttribute(k,v);return n;};
const button=(text,action,cls='btn btn-secondary')=>{const b=el('button',text,{class:cls});b.onclick=action;return b;};
const option=(value,text)=>el('option',text,{value});
const md=window.markdownit({html:false,linkify:false,breaks:false});
// Viewing local prose never fetches remote media embedded in Markdown.
md.renderer.rules.image=(tokens,i)=>md.utils.escapeHtml('[图片：'+tokens[i].content+']');
let session,projects=[],preferences,bootEpoch=0,requestPosition={},routes=new Map();
let client,editor,assistant,storyMap,notes,trash,production,productionActor,media,mediaActor,settings,settingsActor,formBusy=false;
let outlineEvents,treeScope=null,filesEpoch=0;const sourceReturns=new Map();
let mobileAgent=false,rawMode=false,fontSize=16;
const narrow=()=>matchMedia(['production','materials'].includes(document.body.dataset.studioPanel)?'(max-width:1100px)':'(max-width:760px)').matches;
const shownPosition=()=>state.current.view?.position??state.current.position;
const key=p=>[p.projectId,p.routeId??'',p.episode,p.panel].join('|');
const state=createStudioState(async p=>{
  if(!projects.some(item=>item.project.projectId===p.projectId))throw Object.assign(Error('PROJECT_NOT_ALLOWED'),{code:'PROJECT_NOT_ALLOWED'});
  const ticket=transition.sequence;let view=await api.read(p,{deferCreationPlans:true});
  if(ticket===transition.sequence&&view.document?.story?.inherited&&!p.revisionId&&view.catalog.actions.includes('edit')&&!view.document.document.trashed){
    const value=await client.operation('story-direction/'+view.position.routeId+'/'+p.objectId,'ensureStoryDirection',{projectId:p.projectId,routeId:view.position.routeId,objectId:p.objectId,expectedDocumentVersion:view.document.story.documentVersion,commandId:client.uid()});
    if(ticket===transition.sequence)view=await api.read({...p,routeId:view.position.routeId,directionId:value.branchId},{deferCreationPlans:true});
  }
  return view;
},renderState);
const transition=createStudioTransition(guard,e=>{notice(e.message,true);restoreLocation();});
function savePreferences(){if(session&&preferences)writePreferences(localStorage,session.actorId,preferences);}
function layout(){
  if(!preferences)return;
  document.body.classList.toggle('dark',preferences.theme==='dark');
  $('btn-theme-toggle').textContent=preferences.theme==='dark'?'☀️':'🌙';
  $('btn-theme-toggle').setAttribute('aria-pressed',String(preferences.theme==='dark'));
  const agentHidden=narrow()?!mobileAgent:preferences.agentHidden;
  const agent=Math.min(preferences.agentWidth,Math.max(240,innerWidth-446));
  document.documentElement.style.setProperty('--agent-width',agent+'px');
  $('studio-columns').classList.toggle('studio-columns-agent-hidden',agentHidden);
  $('toggle-agent').setAttribute('aria-expanded',String(!agentHidden));
  $('agent-splitter').setAttribute('aria-valuenow',String(agent));
  $('agent-splitter').setAttribute('aria-valuemin','240');
  $('agent-splitter').setAttribute('aria-valuemax','800');
  $('run-drawer').classList.toggle('collapsed',!preferences.drawerOpen);$('toggle-runs').setAttribute('aria-expanded',String(preferences.drawerOpen));
}
function toggleAssistant(hide=false){
  if(narrow())mobileAgent=!hide&&!mobileAgent;
  else preferences.agentHidden=hide||!preferences.agentHidden;
  layout();savePreferences();
}
function attachAssistantSplitter(){
  const node=$('agent-splitter'),field='agentWidth',sign=-1,min=240,max=800;
  const set=value=>{preferences[field]=Math.max(min,Math.min(max,value));layout();};
  node.onpointerdown=e=>{
    e.preventDefault();const start=e.clientX,width=parseInt(getComputedStyle(document.documentElement).getPropertyValue('--agent-width'));
    node.setPointerCapture(e.pointerId);document.body.classList.add('resizing');
    node.onpointermove=event=>set(width+(event.clientX-start)*sign);
    const end=()=>{node.onpointermove=null;document.body.classList.remove('resizing');savePreferences();};node.onpointerup=end;node.onpointercancel=end;
  };
  node.onkeydown=e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();set(e.key==='Home'?min:e.key==='End'?max:preferences[field]+(e.key==='ArrowRight'?20:-20)*sign);savePreferences();};
}
function notice(text,bad=false){if($('studio-files-dialog').open){const status=$('studio-files-status');status.textContent=text;status.classList.toggle('error',bad);}const box=$('studio-notice'),host=document.querySelector($('studio-shell').hidden?'#topbar .topbar-left':'.studio-run-bar'),message=messages[text]??(/^[A-Z][A-Z0-9_]+$/.test(text)?'操作暂未完成。请保留当前文字，再重新读取或重试。':text);if(box.parentElement!==host)host.append(box);box.replaceChildren(el('span',message,{class:'studio-notice-text',tabindex:'0',title:message}));box.hidden=!text;box.classList.toggle('error',bad);}
const messages={
  CREATION_SOURCE_CHANGED:'来源内容已经变化。请取消本次转交，重新读取并预览后再确认。',CREATION_PLAN_CONFLICT:'本次创作安排已被修改。请重新读取，再核对要继续的范围。',CREATION_BINDING_CONFLICT:'本次选用已有另一份修改，原稿都已保留。请重新读取后选择。',REDELEGATION_START_REQUIRED:'请先保存并挂接要继续的准确稿件或另写方向，再明确委派。',EXECUTION_RECONCILIATION_REQUIRED:'原任务结果尚未确认。请先核对，系统不会重复派发。',
  CONNECTION_UNCERTAIN:'连接已中断。请确认本机工作台仍在运行，再重新读取。',
  FORBIDDEN:'本次进入已失效。请重新双击「打开统一工作台」，再继续核对原请求。',
  SESSION_EXPIRED:'本机连接已断开。请重新双击「打开统一工作台」，再继续核对原请求。',
  INVALID_MEMBER_SESSION:'本次进入已失效，请通过「打开统一工作台」重新进入。',
  SESSION_MEMBER_MISMATCH:'此浏览器已有另一位成员的会话，请使用该成员的独立浏览器入口。',
  PROJECT_NOT_ALLOWED:'当前成员不能进入这个作品。请选择有权限的作品。',
  NAV_INVALID_LOCATION:'这个阅读位置无效，请重新选择作品或文档。',
  NAV_REVISION_MISMATCH:'指定版本不存在或不属于这份文档，未替换为最新稿。',
  NAV_DIRECTION_MISMATCH:'指定写法不属于这份文档，请重新选择。',
  NAV_TARGET_NOT_FOUND:'指定文档不存在，未跳转到其他同名文档。',
  NAV_SCOPE_MISMATCH:'文档与所选分集范围不一致，请重新选择。',
  DRAFT_CONFLICT:'另一页面更新了草稿。你的完整文字仍保留，请核对冲突并另开写法。',
  HEAD_CONFLICT:'共同版本已经变化，你的文字仍保留。请核对准确版本。',
  DRAFT_BASE_CONFLICT:'草稿基线已经变化，你的文字仍保留。请核对后另开写法。',
  STALE_INPUTS:'这稿的来源已变化。请核对来源，或明确选择保留当时输入。',
  STALE_EXECUTION_INPUT:'文稿已有新版本，请重新读取并选择准确的写作起点。',
  REDELEGATION_START_REQUIRED:'请先保存当前版本，并在材料中勾选它作为本次写作起点。',
  DRAFT_UNCHANGED:'草稿与已保存版本相同，无需重复留存。',
  REVISION_NOT_APPROVED:'请先批准这份准确版本，再正式采用。',
  APPROVAL_REQUIRED:'请先批准这份准确版本，再正式采用。',
  REVISION_NAME_CONFLICT:'这个版本的名称已在另一页面更新。请重新读取后再命名。',
  INVALID_REVISION_NAME:'版本名称需要1至120字，不能含换行或控制字符。',
  DOCUMENT_TRASHED:'这篇稿已在回收站。未保存文字仍保留；先恢复文稿，再继续保存。',
  ACTION_NOT_ALLOWED:'当前成员没有此操作权限。'
};
function showError(error,position=requestPosition){
  storyMap?.close({restoreFocus:false});$('studio-files-dialog').close();
  editor?.preserve();assistant?.preserve();
  $('studio-shell').hidden=true;$('project-picker').hidden=true;$('studio-error').hidden=false;
  $('error-text').textContent=messages[error.code]??'暂时无法读取此位置。请重新进入或选择作品。';
  $('error-target').textContent='可以重新读取，或选择其他作品。未确认保存的文字请先下载保留。';
  notice('读取未完成');document.body.dataset.status='error';
}
function picker(){
  storyMap?.close({restoreFocus:false});$('studio-files-dialog').close();
  production?.unmount();editor?.unmount();assistant?.clear();
  state.clear();requestPosition={};$('studio-shell').hidden=true;$('studio-error').hidden=true;$('project-picker').hidden=false;
  $('topbar-project-name').textContent='';$('topbar-project-meta').textContent='';
  const list=$('project-list');list.replaceChildren();
  for(const p of projects){
    const b=button('',()=>go({projectId:p.project.projectId,panel:'overview'}),'project-card');b.dataset.projectId=p.project.projectId;
    b.append(el('div',p.project.name,{class:'project-card-title'}));const meta=el('div',null,{class:'project-card-meta'});
    for(const text of [p.branch.name,p.actions.includes('edit')?'可继续写作':'只读成员'])meta.append(el('span',text,{class:'project-tag'}));
    b.append(meta,el('div',p.member.name,{class:'project-card-time'}));list.append(b);
  }
  if(!projects.length)list.append(el('p','当前成员还没有可进入的作品。从一个故事想法建立第一部作品。',{class:'empty-msg'}));
  $('studio-new-project').disabled=!session?.canCreateProject;
  notice('');document.body.dataset.status='picker';
}
async function go(next,{historyMode='pushState'}={}){
  const current=shownPosition();if(next.projectId===current.projectId&&!('routeId'in next)&&current.routeId)next={...next,routeId:current.routeId};
  return transition.run(async()=>{
  try{
    const position=readStudioLocation(studioURL(next).split('?')[1]);requestPosition=position;
    history[historyMode](null,'',studioURL(position));
    closeReference();layout();$('find-document').value='';
    if(!position.projectId){picker();return true;}
    editor?.setNavigationPending(true);assistant?.setNavigationPending(true);trash?.clear();await state.navigate(position);return state.current.status==='ready'&&state.current.position.objectId===position.objectId;
  }catch(e){if(state.current.view){editor?.setNavigationPending(false);assistant?.setNavigationPending(false);notice(e.message,true);restoreLocation();}else showError(e,next);}
  });
}
async function guard(){production?.beforeLeave();media?.beforeLeave();if(settings?.busy||formBusy||assistant?.busy||trash?.busy)throw Error('请等当前请求完成或核对后再切换位置');await editor?.flush();assistant?.preserve();}
function restoreLocation(){const p=state.current.view?.position??(state.current.position.projectId?state.current.position:requestPosition);history.replaceState(null,'',studioURL(p));if(p.episode)$('episode-select').value=p.episode;if(p.directionId&&$('studio-direction'))$('studio-direction').value=p.directionId;}
async function choose(){if(!session||!preferences){await boot({restore:false});return;}if(await go({panel:'overview'})){preferences.last=null;savePreferences();}}
function switchPanel(panel){
  const p=shownPosition(),remembered=routes.get(key({...p,panel}));$('studio-project-menu').open=false;
  go(remembered??{projectId:p.projectId,episode:p.episode,panel});
}
function documentPanel(d){if(d.materialLocation)return 'materials';if(d.type!=='story')return 'production';if(['reference','intent'].includes(d.purpose))return 'creative';if(d.purpose==='outline'&&d.episodeId)return 'episodes';if(['setting','outline'].includes(d.purpose))return 'outline';return d.purpose==='script'?'script':'overview';}
async function openDocument(d){
  const p=shownPosition();if(d.inCurrentRoute!==false){
    const success=await go({projectId:p.projectId,routeId:d.fileRouteId??p.routeId,episode:d.fileRouteId?d.episodeId??'project':p.episode,objectId:d.objectId,...(d.revisionId?{revisionId:d.revisionId}:{}),panel:documentPanel(d)});
    if(success){$('studio-files-dialog').close();editor?.focusWriting();}
    return success;
  }
  try{const view=state.current.view,choices=[];for(const r of view.storyRoutes??[]){const route=await client.invoke('readStoryRoute',{projectId:p.projectId,routeId:r.routeId});if(state.current.view!==view)return;const item=route.documents.find(x=>x.objectId===d.objectId&&!x.trashed);if(item)choices.push({route,item});}if(!choices.length)throw Error('这篇文稿暂时没有可进入的故事路线。');
    const dialog=el('dialog',null,{class:'studio-dialog',id:'studio-file-route-dialog'}),body=el('div',null,{class:'studio-dialog-content'}),select=el('select',null,{id:'studio-file-route','aria-label':'文稿所在故事'});for(const {route,item}of choices)select.append(option(route.routeId,route.name+(item.revisionId?' · 有保存稿':' · 尚无保存稿')));select.value=(choices.find(c=>c.item.revisionId)??choices[0]).route.routeId;
    const close=()=>{dialog.close();dialog.remove();};body.append(el('h2',d.name),el('p','这篇文稿不在当前故事里。选择已有故事继续查看；各条故事的选稿保持原样。'),select,button('取消',close),button('进入这条故事',async()=>{const target=choices.find(c=>c.route.routeId===select.value);close();if(await go({projectId:p.projectId,routeId:target.route.routeId,objectId:d.objectId,episode:d.episodeId??'project',panel:documentPanel(d)}))$('studio-files-dialog').close();}));dialog.append(body);document.body.append(dialog);dialog.oncancel=close;dialog.showModal();
  }catch(e){notice(e.message,true);}
}
function renderFileRoutes(routes,routeId){
  const select=$('studio-files-route');
  select.replaceChildren(...routes.map(route=>option(route.routeId,route.name)));
  select.value=routeId??'';
  const hidden=select.options.length<2;
  select.hidden=hidden;select.labels[0].hidden=hidden;
}
function filesContext(){
  const p=shownPosition();
  return {projectId:p.projectId,routeId:$('studio-files-route').value||p.routeId,episodeId:$('episode-select').value||p.episode};
}
async function refreshFiles(){
  const view=state.current.view,dialog=$('studio-files-dialog');
  if(!view?.position.projectId||!view.position.routeId||!dialog.open)return;
  const scope=filesContext(),ticket=++filesEpoch;
  dialog.setAttribute('aria-busy','true');
  try{
    const [listing,navigation,route]=await Promise.all([
      client.invoke('listDocuments',{projectId:scope.projectId}),
      api.catalog({projectId:scope.projectId,episode:'all',filesOnly:true}),
      client.invoke('readStoryRoute',{projectId:scope.projectId,routeId:scope.routeId})
    ]);
    if(state.current.view!==view||filesEpoch!==ticket||!dialog.open)return;
    const routeDocs=new Map(route?.documents.map(d=>[d.objectId,d])),catalog=new Map(navigation.objects.map(d=>[d.objectId,d]));
    view.fileDocuments=listing.documents.filter(d=>catalog.has(d.objectId)).map(d=>{
      const entry=routeDocs.get(d.objectId);
      return {...d,kind:'Document',...catalog.get(d.objectId),fileRouteId:scope.routeId,storyEntry:entry,inCurrentRoute:!route||catalog.get(d.objectId)?.type!=='story'||Boolean(entry)};
    });
    renderTree(view);
  }catch{if(state.current.view===view&&filesEpoch===ticket&&dialog.open)notice('项目文件暂未完整读到，可关闭后重新打开。',true);}
  finally{if(filesEpoch===ticket)dialog.setAttribute('aria-busy','false');}
}
async function renameFile(d){
  try{
    await guard();
    const {projectId}=filesContext(),routeId=d.fileRouteId,
      {form,finish}=formDialog('studio-file-name-dialog','给文稿改名');
    const name=formField(form,'文稿名称','name',{value:d.name});name.maxLength=120;
    finish(async f=>{
      const key='file-name/'+projectId+'/'+routeId+'/'+d.objectId;
      await client.operation(key,'renameStoryDocument',{projectId,routeId,objectId:d.objectId,expectedObjectVersion:d.storyEntry.version,commandId:client.uid(),name:f.get('name').trim()});
      return shownPosition();
    });
  }catch(e){notice(e.message,true);}
}
async function afterDocumentTrash(change){
  const p=shownPosition();if(p.projectId!==change.projectId)return;
  if(!change.restored&&p.objectId!==change.objectId){
    if($('studio-files-dialog').open)await refreshFiles();
    return;
  }
  let next={projectId:change.projectId,routeId:p.routeId,episode:p.episode,panel:'overview'};
  if(change.restored){const route=p.routeId?await client.invoke('readStoryRoute',{projectId:p.projectId,routeId:p.routeId}):null,doc=route?.documents.find(d=>d.objectId===change.objectId);next=doc?{...next,objectId:doc.objectId,episode:doc.episodeId??'project',panel:documentPanel({...doc,type:'story'})}:{...p,episode:'all'};}
  else {
    const rows=[...$('document-tree').querySelectorAll('[data-object-id]')],removed=rows.find(b=>b.dataset.objectId===change.objectId),siblings=removed?rows.filter(b=>b.parentElement===removed.parentElement):rows,index=siblings.indexOf(removed);
    const neighbor=siblings[index+1]??siblings[index-1]??rows.find(b=>b.dataset.objectId!==change.objectId),doc=state.current.view?.catalog.objects.find(d=>d.objectId===neighbor?.dataset.objectId);
    if(doc)next={...next,objectId:doc.objectId,panel:documentPanel(doc)};
  }
  if(!await go(next,{historyMode:'replaceState'}))return;
  const view=state.current.view;await view?.creationPlansTask?.catch(()=>{});
  if(state.current.view!==view||!next.objectId)return;
  const row=[...$('document-tree').querySelectorAll('[data-object-id]')].find(b=>b.dataset.objectId===(change.restored?change.objectId:next.objectId));row?.focus({preventScroll:true});row?.scrollIntoView({block:'nearest'});
}
function visibleDocuments(view,panel){return groupCreationDocuments(view.catalog.objects.filter(d=>d.kind==='Document'),view.creationPlans).main.filter(d=>panel==='overview'||documentPanel(d)===panel);}
function renderTree(view){
  const scope=view.position.projectId+'|'+view.position.routeId+'|'+view.catalog.episode,processOpen=treeScope===scope&&$('studio-process-documents')?.open,mediaOpen=treeScope===scope&&$('studio-media-documents')?.open,focusedId=treeScope===scope&&$('document-tree').contains(document.activeElement)?document.activeElement.dataset.objectId:null;
  treeScope=scope;
  const find=$('find-document').value.trim().toLocaleLowerCase(),tree=$('document-tree');tree.replaceChildren();
  const range=$('studio-files-dialog').open?filesContext().episodeId:view.catalog.episode;
  const all=(view.fileDocuments??view.catalog.objects).filter(d=>d.kind==='Document'&&(range==='all'||!d.episodeId||d.episodeId===range)&&(!find||(d.name+' '+d.objectId).toLocaleLowerCase().includes(find))),{main:rows,process}=groupCreationDocuments(all,view.creationPlans);
  for(const [id,icon,label]of [...panels,['unclassified','📄','未分类']]){
    if(['overview','materials','screening'].includes(id))continue;
    const items=rows.filter(d=>id==='unclassified'?documentPanel(d)==='overview':documentPanel(d)===id);if(!items.length)continue;
    tree.append(el('div',icon+' '+label,{class:'tree-group-title'}));
    for(const d of items){const b=button('',()=>openDocument(d),'tree-row file md'+(d.objectId===view.position.objectId?' selected':''));b.dataset.objectId=d.objectId;
      b.title=d.name+(d.inCurrentRoute===false?' · 在其他故事中':'');b.append(el('span','',{class:'icon'}),el('span',d.name,{class:'name'}));tree.append(b);if(d.type==='story'&&view.catalog.actions.includes('organize')){const remove=button('移到回收站',()=>trash.remove(d),'studio-file-remove');remove.setAttribute('aria-label','把'+d.name+'移到回收站');remove.dataset.trashObject=d.objectId;tree.append(remove);if(d.storyEntry){const rename=button('改名',()=>renameFile(d),'studio-file-remove');rename.setAttribute('aria-label','给'+d.name+'改名');tree.append(rename);}}}
  }
  if(process.length){const details=el('details',null,{id:'studio-process-documents'});details.open=processOpen||process.some(d=>d.objectId===view.position.objectId);details.append(el('summary','创作过程材料 · '+process.length));for(const d of process){const b=button(d.name,()=>openDocument(d),'tree-row file md'+(d.objectId===view.position.objectId?' selected':''));b.dataset.objectId=d.objectId;details.append(b);}tree.append(details);}
  const materials=rows.filter(d=>d.materialLocation);if(materials.length){const details=el('details',null,{id:'studio-media-documents'});details.open=mediaOpen||Boolean(find)||materials.some(d=>d.objectId===view.position.objectId);details.append(el('summary','制作素材 · '+materials.length));for(const d of materials){const positions=[...view.catalog.pending,...view.catalog.saved].filter(p=>p.objectId===d.objectId).filter((p,i,a)=>a.findIndex(x=>x.revisionId===p.revisionId)===i);if(d.objectId===view.position.objectId&&view.position.revisionId&&!positions.some(p=>p.revisionId===view.position.revisionId))positions.push({revisionId:view.position.revisionId});for(const [i,position]of(positions.length?positions:[{}]).entries()){const selected=d.objectId===view.position.objectId&&(!view.position.revisionId||position.revisionId===view.position.revisionId),label=d.name+(positions.length>1?' · 保存版本 '+(i+1):''),b=button(label,()=>openDocument({...d,revisionId:position.revisionId}),'tree-row file md'+(selected?' selected':''));b.dataset.objectId=d.objectId;if(position.revisionId)b.dataset.revisionId=position.revisionId;b.title=label;details.append(b);}}tree.append(details);}
  if(!rows.length&&!process.length)tree.append(el('p',find?'没有匹配的文档':'这个范围还没有文档',{class:'empty-msg'}));
  if(focusedId&&$('studio-files-dialog').open)[...tree.querySelectorAll('[data-object-id]')].find(b=>b.dataset.objectId===focusedId)?.focus({preventScroll:true});
}
function runNodes(catalog){
  const status=value=>({ready:'等待开始',pending:'等待开始',reserved:'正在准备',submitted:'已提交，等待返回',running:'进行中',succeeded:'已完成',completed:'已完成',unknown:'结果待核对',conflict:'存在冲突，需核对',failed:'本项未完成，需处理',cancel_requested:'正在停止',cancelled:'已停止',stopped:'已停止',interrupted:'已中断，需核对',expired:'已中断，需核对',late:'停止后返回，需核对'}[value]??'等待状态更新');
  return catalog.runs.map((run,index)=>{const box=el('div',null,{class:'studio-run'});box.append(el('strong',run.name??'创作任务'),el('small','第 '+(index+1)+' 项运行'));
    for(const [i,item]of(run.workItems??[]).entries()){const attempt=(item.attempts??[]).at(-1),states=[status(item.status),attempt?status(attempt.runtime?.status??attempt.status):'尚未执行'];box.append(el('div','第 '+(i+1)+' 项 · '+[...new Set(states)].join(' · ')));}return box;});
}
function renderRuns(catalog){
  $('run-stats').textContent=catalog.runs.length+' 项 · '+catalog.attention.length+' 项需核对';
  for(const id of ['assistant-runs','run-list']){$(id).replaceChildren(...runNodes(catalog));if(!catalog.runs.length)$(id).append(el('p','当前范围暂无运行记录',{class:'empty-msg'}));}
}
function renderState(s){
  if(s.status==='idle')return;
  document.body.dataset.status=s.status;
  if(s.status==='loading'){
    if(s.view){$('wb-center').setAttribute('aria-busy','true');notice('正在打开文稿…');return;}
    editor?.unmount();assistant?.clear();
    $('studio-error').hidden=true;$('project-picker').hidden=true;$('studio-shell').hidden=false;
    $('wb-center').replaceChildren(el('p','正在读取作品…',{class:'empty-msg'}));$('document-tree').replaceChildren();treeScope=null;
    $('assistant-project').textContent='正在读取…';$('assistant-document').textContent='';$('assistant-version').textContent='';$('assistant-runs').replaceChildren();$('run-list').replaceChildren();$('run-stats').textContent='';
    $('topbar-project-name').textContent=projects.find(p=>p.project.projectId===s.position.projectId)?.project.name??'';return;
  }
  if(s.status==='error'){if(s.view){editor?.setNavigationPending(false);assistant?.setNavigationPending(false);$('wb-center').setAttribute('aria-busy','false');history.replaceState(null,'',studioURL(s.view.position));notice('未能打开这份稿，当前文稿和文字已保留。',true);const retry=button('重试打开',()=>go(s.position,{historyMode:'replaceState'}));retry.id='retry-navigation';$('studio-notice').append(retry);}else showError(s.error,s.position);return;}
  storyMap?.close({restoreFocus:false});
  const view=s.view,p=view.position,c=view.catalog;requestPosition=p;const legacyParams=new URLSearchParams();for(const [field,key]of [['projectId','project'],['objectId','object'],['directionId','direction'],['revisionId','revision']])if(p[field])legacyParams.set(key,p[field]);$('write-link').href='/write'+(legacyParams.size?'?'+legacyParams:'');document.body.dataset.studioPanel=p.panel;
  history.replaceState(null,'',studioURL(p));routes.set(key(p),p);preferences.last=p;savePreferences();
  $('studio-error').hidden=true;$('project-picker').hidden=true;$('studio-shell').hidden=false;
  $('topbar-project-name').textContent=c.project.name;$('studio-route-label').textContent=c.storyRoute?.name??view.storyRoutes?.find(r=>r.routeId===p.routeId)?.name??'故事路线';$('studio-route-label').title=$('studio-route-label').textContent;$('topbar-project-meta').textContent=c.episodes.length?c.episodes.length+' 集':'作品级 · 不分集';
  $('assistant-project').textContent=c.project.name;
  $('assistant-document').textContent=view.document?view.document.document.name:'作品讨论';
  $('assistant-version').textContent=p.revisionId?versionName(view.revision)+(view.document?.state.selection===p.revisionId?' · 已采用':''):'';
  const episodes=$('episode-select');episodes.replaceChildren();if(c.episodes.length)episodes.append(option('all','全部分集'));
  episodes.append(option('project','作品级 · 不分集'));for(const episode of c.episodes)episodes.append(option(episode.objectId,episode.name));episodes.value=c.episode;
  $('scope-label').textContent=episodes.selectedOptions[0]?.textContent??'';
  renderFileRoutes(view.storyRoutes??[],p.routeId);
  for(const b of $('studio-tabs').children){b.classList.toggle('active',b.dataset.panel===p.panel);b.setAttribute('aria-current',b.dataset.panel===p.panel?'page':'false');}
  editor?.unmount();assistant?.clear();$('wb-center').setAttribute('aria-busy','false');if(view.creationPlansTask){if(treeScope!==p.projectId+'|'+p.routeId+'|'+c.episode){$('document-tree').replaceChildren(el('p','正在更新文稿列表…',{class:'empty-msg'}));treeScope=null;}else for(const b of $('document-tree').querySelectorAll('[data-object-id]'))b.classList.toggle('selected',b.dataset.objectId===p.objectId);view.creationPlansTask.then(plans=>{if(state.current.status!=='ready'||state.current.view!==view)return;view.creationPlans=plans;renderTree(view);if(!view.document)renderCenter(view);}).catch(()=>{if(state.current.view===view)notice('文稿列表尚未更新完成，当前正文已保留。可点击重新读取重试。',true);});}else renderTree(view);renderRuns(c);renderCenter(view);notice('');layout();
  editor?.mount(view);refreshFiles();assistant?.mount(view).catch(e=>notice(e.message,true));
  if(p.mapView)storyMap?.open({level:p.mapView,objectId:p.objectId,revisionId:p.revisionId}).catch(e=>notice(e.message,true));
  $('studio-import-document').disabled=!c.actions.includes('createWriting');$('studio-new-document').disabled=!c.actions.includes('createWriting');$('studio-new-episode').disabled=!c.actions.includes('createWriting');$('studio-organize').disabled=!c.actions.includes('organize');$('studio-trash-open').disabled=!c.actions.includes('organize');
}
function cards(rows){const grid=el('div',null,{class:'studio-document-grid'});for(const d of rows){const b=button('',()=>openDocument(d),'studio-doc-card');b.dataset.documentId=d.objectId;b.append(el('strong',d.name),el('small',d.state.selection?'有正式采用':'尚未采用'));grid.append(b);}return grid;}
function legacyLink(path,text,p){return el('a',text,{class:'btn btn-secondary',href:locationURL({path,projectId:p.projectId,episode:p.episode})});}
function renderCenter(view){
  outlineEvents?.abort();outlineEvents=null;
  const center=$('wb-center'),p=view.position;if(p.panel==='production'&&production){production.mount(view,center).catch(e=>notice('制作内容暂未读取成功，当前修改已保留。',true));return;}production?.unmount();if(p.panel==='materials'&&media){media.mount(view,center,{mode:'review'}).catch(()=>notice('素材暂未读取成功。当前选择与意见仍保留，请重新读取。',true));return;}media?.unmount();center.replaceChildren();if(!view.document&&view.creationPlansTask&&!view.creationPlans&&!['production','materials','screening'].includes(p.panel)){center.append(el('p','正在更新文稿列表…',{class:'empty-msg'}));return;}
  if(['production','materials','screening'].includes(p.panel)){
    const box=el('div',null,{class:'studio-overview'}),title=panels.find(([id])=>id===p.panel);
    box.append(el('h1',title[1]+' '+title[2]),el('span',p.panel==='production'?'同一作品 · 原有制作入口':p.panel==='materials'?'同一作品 · 媒体服务待更新':'同一作品 · 外壳内操作尚未接入',{class:'project-tag'}),el('p',p.panel==='production'?'制作页更新尚未载入。当前文字创作和下方原入口可以继续使用；完成创作后，保存并从原入口重新启动工作台。':p.panel==='materials'?'媒体准备更新尚未载入。镜头与声音、文字创作和下方原入口可以继续使用；从原入口完成服务更新后即可进入素材审阅。':'沿用当前作品与分集范围。现有功能可在原页面继续；看片操作会逐项接入此处。'));
    const links=el('div',null,{class:'studio-links'});for(const [path,text]of p.panel==='production'?[['/av','镜头与声音 ↗'],['/images','图片 ↗'],['/videos','视频 ↗'],['/audio','声音 ↗']]:p.panel==='materials'?[['/materials','素材审阅 ↗'],['/reuse','素材复用 ↗']]:[['/edit','进入现有看片页 ↗']])links.append(legacyLink(path,text,p));box.append(links);
    if(view.catalog.target&&view.catalog.target.type!=='story'){const t=view.catalog.target;box.append(el('p','这是制作对象，不作为剧本文字显示。'),el('a','打开「'+t.name+'」的准确位置 ↗',{class:'btn btn-secondary',href:locationURL({path:t.path,projectId:p.projectId,episode:p.episode,objectId:t.objectId,revisionId:p.revisionId})}));}
    box.append(el('h2','已有制作对象'),cards(view.catalog.objects.filter(d=>d.kind==='Document'&&d.type!=='story')));center.append(box);return;
  }
  if(view.document){renderReader(view);return;}
  const title=panels.find(([id])=>id===p.panel),box=el('div',null,{class:'studio-overview'}),rows=visibleDocuments(view,p.panel);
  box.append(el('h1',title[1]+' '+(p.panel==='overview'?view.catalog.project.name:title[2])),el('p',p.panel==='overview'?'从项目文件或下方文档继续创作。草稿、保存版本、采用标记与运行记录均属于当前作品。':'选择一份文档，编辑草稿或阅读其准确版本。'));
  box.append(el('h2',rows.length?'已有文档 · '+rows.length:'此范围暂无文档'),cards(rows));
  if(!rows.length)box.append(el('p','可以切换分集范围，或使用左侧「＋ 文稿」建立文档。'));
  if(['script','episodes','overview'].includes(p.panel)){const reading=button('📖 连续阅读正式采用',()=>showReading(view));reading.id='studio-continuous-reading';box.append(reading);}
  if(p.panel==='overview')box.append(el('h2','制作与素材'),el('p','作品保持同一上下文，影视制作、素材与看片入口已留在顶部。可在顶部进入镜头制作与素材审阅，看片按已有准确计划继续。'));
  center.append(box);
}
function renderReader(view){
  const {document:doc,revision,position:p}=view,wrap=el('div',null,{class:'module-area vmod-area studio-vmod versions-hidden'});
  const header=el('div',null,{class:'module-header'}),title=el('div');title.append(el('h2',doc.document.name),el('div',(doc.episode?.name??'作品级')+' · '+(purposes[doc.document.purpose]??'文稿'),{class:'module-subtitle'}));
  const toggle=button('稿件历程',()=>storyMap.open({objectId:p.objectId,level:'history'}),'icon-btn');toggle.id='toggle-versions';toggle.setAttribute('aria-controls','studio-story-map');header.append(title,toggle);
  const creationOrigin=client.get('creation-return/'+p.projectId);if(creationOrigin?.objectId===p.objectId){const back=button('返回本次安排',()=>assistant.openCreationPlan(creationOrigin),'btn btn-sm btn-secondary');back.id='studio-return-creation';back.title='查看成果对应的原安排与当前范围';header.append(back);}
  const sourceOrigin=sourceReturns.get(p.projectId);if(sourceOrigin?.documentId===p.objectId){const back=button('返回制作检查',async()=>{if(await production.focusChecks({projectId:p.projectId,...sourceOrigin.returnTo}))await go({projectId:p.projectId,panel:'production'});},'btn btn-sm btn-secondary');back.id='studio-return-production';header.append(back);if(sourceOrigin.revisionId===p.revisionId){const text=view.revision?.content?.text??'',start=sourceOrigin.start??0,end=sourceOrigin.end??start,line=Array.from(text).slice(0,start).join('').split('\n').length;header.append(el('p','这是检查时使用的保存稿 · 第'+line+'行。若要修改，请切到「编辑」，保存新版本后回到检查页重选剧本。原方案仍使用这版原文。',{class:'studio-production-source-note'}),el('blockquote',Array.from(text).slice(start,end).join(''),{id:'studio-source-location'}));}}
  if(doc.document.trashed)header.append(el('span','已在回收站',{class:'studio-help'}));wrap.append(header);
  const body=el('div',null,{class:'vmod-body'}),versions=el('aside',null,{class:'vmod-versions'}),select=el('select',null,{class:'studio-select','aria-label':'选择写法',id:'studio-direction'});
  for(const d of doc.directions)select.append(option(d.branchId,d.name));select.value=p.directionId;select.onchange=()=>go({...p,directionId:select.value,revisionId:null});versions.append(select,el('div','全部已保存版本',{class:'vmod-versions-header'}));
  for(const r of orderedVersions(doc.revisions)){
    const b=button('',()=>{editor?.readNext();go({...p,revisionId:r.revisionId});},'vmod-version-row studio-version'+(r.revisionId===p.revisionId?' active is-selected':''));b.dataset.revisionId=r.revisionId;
    b.append(el('span',versionName(r),{class:'vmod-version-label'}),el('small',r.revisionId===doc.state.selection?'● 正式采用':r.revisionId===doc.state.head?'当前稿':'历史稿'),el('small',r.author?.kind==='human'?(r.author.name??'人工保存'):'助手来稿'));versions.append(b);
  }
  const area=el('div',null,{class:'vmod-reader-area'}),toolbar=el('div',null,{class:'reader-toolbar'}),text=revision?.content?.schema==='text/v1'?revision.content.text:'';
  const reader=el('article',null,{class:'reader-body markdown-body',id:'studio-reader',tabindex:'0'}),raw=el('textarea',null,{class:'reader-raw',id:'studio-raw','aria-label':'准确版本原文',readonly:''});
  reader.dataset.revisionId=p.revisionId??'';renderDocument(reader,text);reader.style.fontSize=fontSize+'px';raw.value=text;raw.hidden=!rawMode;reader.hidden=rawMode;
  const actions=el('div',null,{class:'reader-actions'}),rawButton=button(rawMode?'📖 阅读':'📝 看原文',()=>{rawMode=!rawMode;raw.hidden=!rawMode;reader.hidden=rawMode;rawButton.textContent=rawMode?'📖 阅读':'📝 看原文';},'btn btn-sm btn-secondary');rawButton.id='toggle-source';
  actions.append(button('A−',()=>{fontSize=Math.max(12,fontSize-1);reader.style.fontSize=fontSize+'px';},'btn btn-sm'),button('A+',()=>{fontSize=Math.min(24,fontSize+1);reader.style.fontSize=fontSize+'px';},'btn btn-sm'),rawButton);
  const outlineWrap=el('div',null,{class:'studio-outline-anchor'}),outline=el('nav',null,{id:'studio-outline',class:'studio-outline','aria-label':'正文目录'});outline.hidden=true;let headings=0;
  const outlineButton=button('目录',()=>setOutline(outline.hidden),'btn btn-sm');outlineButton.id='toggle-outline';outlineButton.setAttribute('aria-controls','studio-outline');outlineButton.setAttribute('aria-expanded','false');
  function setOutline(open,focus=false){outline.hidden=!open;outlineButton.setAttribute('aria-expanded',String(open));if(focus)outlineButton.focus();}
  const close=button('×',()=>setOutline(false,true),'icon-btn');close.id='close-outline';close.setAttribute('aria-label','关闭正文目录');const outlineHeader=el('div',null,{class:'studio-outline-header'});outlineHeader.append(el('strong','正文目录'),close);outline.append(outlineHeader);
  for(const h of reader.querySelectorAll('h1,h2,h3,h4')){const id='heading-'+headings++;h.id=id;h.tabIndex=-1;outline.append(button(h.textContent,()=>{setOutline(false);h.scrollIntoView({block:'start'});h.focus({preventScroll:true});},'outline-item '+h.tagName.toLowerCase()));}
  if(!headings)outline.append(el('p','添加标题后，可从这里快速跳转。',{class:'empty-msg'}));outlineWrap.append(outlineButton,outline);actions.append(outlineWrap);
  outlineEvents=new AbortController();document.addEventListener('pointerdown',event=>{if(!outline.hidden&&!outlineWrap.contains(event.target))setOutline(false);},{signal:outlineEvents.signal});document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!outline.hidden){event.preventDefault();setOutline(false,true);}},{signal:outlineEvents.signal});
  const name=el('span',(p.revisionId?versionName(revision):'尚无保存版本')+' · '+Array.from(text).length+' 字',{class:'reader-title'});toolbar.append(name);
  if(revision&&view.catalog.actions.includes('edit')){const rename=button('✎',()=>editor?.renameVersion(p.revisionId),'icon-btn');rename.id='studio-reader-rename';rename.setAttribute('aria-label','重命名当前版本');rename.title='重命名';toolbar.append(rename);}
  toolbar.append(actions);area.append(toolbar,reader,raw);
  if(!revision)reader.append(el('p',doc.directions.some(d=>d.draft)?'此写法尚无已保存版本。可切换「编辑」继续工作草稿。':'这份文档还没有保存版本。',{class:'empty-msg'}));
  body.append(versions,area);wrap.append(body);$('wb-center').append(wrap);
}
async function boot({restore=true}={}){
  const ticket=++bootEpoch;transition.invalidate();production?.unmount();trash?.clear();editor?.unmount();assistant?.preserve();assistant?.clear();state.clear();notice('正在打开本机作品库…');
  formBusy=false;for(const dialog of document.querySelectorAll('.studio-form-dialog'))dialog.remove();
  try{
    const initial=readStudioLocation(location.search);
    if(location.hash){const access=location.hash.slice(1);history.replaceState(null,'',location.pathname+location.search);await api.connect(access);}
    const [identity,items]=await Promise.all([api.session(),api.projects()]);if(ticket!==bootEpoch)return;
    session=identity;projects=items;preferences=readPreferences(localStorage,identity.actorId);routes=new Map();layout();
    notes?.destroy();
    client=createWritingClient({actorId:identity.actorId,storage:localStorage,invoke:(method,input)=>method.startsWith('notes:')?api.notes(method.slice(6),input):api.action(method,input),onStorageError:()=>notice('浏览器暂时无法保留未确认输入，请下载本页文字。',true)});
    const [productionAPI,mediaAPI,settingsAPI]=await Promise.all([productionModule,mediaModule,settingsModule]);if(ticket!==bootEpoch)return;
    if(mediaAPI&&(!media||mediaActor!==identity.actorId)){media?.destroy();media=mediaAPI.createStudioMedia({client,notify:notice,onOpenSettings:context=>settings?.open(context),onOpenMaterials:({projectId})=>go({projectId,episode:shownPosition().episode,panel:'materials'}),onReturn:async({projectId,handoffId,version,shotIds=[],shotKeys=[]})=>{await go({projectId,episode:shownPosition().episode,panel:'production'});await production?.focusSaved(projectId,handoffId,version,shotIds,shotKeys);}});mediaActor=identity.actorId;}
    if(productionAPI&&(!production||productionActor!==identity.actorId)){production?.destroy();production=productionAPI.createStudioProduction({client,notify:notice,media,onOpenSource:context=>openReference({projectId:context.projectId,objectId:context.documentId,revisionId:context.revisionId,start:context.start,end:context.end}),onOrganizeSource:async context=>{const p=await sourcePosition(context);sourceReturns.set(context.projectId,context);editor.readNext();if(await go(p)){if(context.createEpisode)await openEpisodeForm({...shownPosition()});else await openOrganization(context.documentId);}}});productionActor=identity.actorId;}
    editor=createStudioEditor({client,createRichEditor,renderDocument,renderComparison,openExportDialog,notify:notice,navigate:position=>go(position,{historyMode:'replaceState'})});
    trash=createStudioTrash({client,guard,getPosition:shownPosition,notify:notice,onChanged:afterDocumentTrash});
    if(!$('studio-trash-open')){const b=button('回收站',()=>trash.open());b.id='studio-trash-open';$('studio-organize').after(b);}
    notes=createStudioNotes({client,request:api.notes,getProject:()=>state.current.view?.catalog.project??null,createRichEditor,renderDocument,notify:notice,onCreateSource:source=>assistant.captureCreationSource(source),onSource:openNoteSource});
    assistant=createStudioAssistant({root:$('studio-assistant'),client,editor,notify:notice,readCatalog:api.catalog,onStoryUse:useStoryRevision,onStoryRead:openReference,onStoryCompare:ref=>openReference({...ref,compare:true}),onNote:source=>notes.capture(source),openCreationResult:openCreationResult,openProduction:openCreationProduction,openCandidate:async revisionId=>{await editor.flush();editor.compareNext();await go({...shownPosition(),revisionId},{historyMode:'replaceState'});}});
    storyMap?.destroy();
    storyMap=createStudioMap({
      client,getView:()=>state.current.view,getDraft:()=>editor?.current,host:$('studio-map-host'),notify:notice,guard,
      navigate:async position=>{editor.editNext();return go(position);},
      renderDocument,renderComparison,
      onOpen:()=>{
        editor?.suspendForMap();
        $('studio-columns').hidden=true;
        document.querySelector('.studio-view-tools').hidden=true;
        $('studio-map-host').hidden=false;
      },
      onClose:({restoreFocus,opener})=>{
        $('studio-map-host').hidden=true;
        document.querySelector('.studio-view-tools').hidden=false;
        $('studio-columns').hidden=false;
        if(restoreFocus&&!editor?.returnFromMap())opener?.focus({preventScroll:true});
        const p=shownPosition();
        if(p.mapView){delete p.mapView;history.replaceState(null,'',studioURL(p));savePreferences();}
      },
      onReference:ref=>{storyMap.close();return openReference({...shownPosition(),...ref});},
      onReview:(action,ref)=>editor.reviewFromMap(action,ref,()=>storyMap?.refresh()),
    });
    if(settingsAPI&&(!settings||settingsActor!==identity.actorId)){settings?.destroy();settings=settingsAPI.createStudioSettings({client,notify:notice,getTextConfiguration:()=>assistant?.getConfiguration(),onOpenTextConfiguration:async()=>{if(!state.current.view){notice('请先打开一部作品，再选择文字创作账号。');return;}assistant?.openConfiguration();},onChanged:async updated=>{if(updated.defaults?.text)client.put('codex-selection',updated.defaults.text);await media?.refreshConfiguration();},onTestImage:async context=>{if(await media?.openImageTest(context))return;const projectId=context.projectId??shownPosition().projectId;if(projectId){await go({projectId,panel:'production'});notice('请在媒体准备中选择一项图片需求，再从服务设置试生成一张。');}else notice('请先打开作品，并选择一项图片需求。');}});settingsActor=identity.actorId;}
    try{const defaults=await client.invoke('readServiceSettings',{});if(defaults.defaults?.text&&!client.get('codex-selection'))client.put('codex-selection',defaults.defaults.text);}catch{}
    $('studio-expired').hidden=true;
    $('member-name').textContent=items[0]?.member.name??'本机成员';
    const position=initial.projectId?initial:restore&&!location.search&&preferences.last?preferences.last:initial;
    if(position.revisionId)editor.readNext();if(position.projectId)await go(position,{historyMode:'replaceState'});else picker();
    document.body.dataset.ready='true';
    const pendingProject=client.get('request/project');if(pendingProject)openProjectForm(pendingProject.input);
  }catch(error){if(ticket===bootEpoch)showError(error);}
}
async function sourcePosition(context){
  const p={projectId:context.projectId,objectId:context.documentId,directionId:context.branchId,revisionId:context.revisionId,panel:'script'},available=(await client.invoke('listStoryRoutes',{projectId:p.projectId})).routes,routeIds=[shownPosition().routeId,...available.map(r=>r.routeId)].filter((v,i,a)=>v&&a.indexOf(v)===i);
  for(const routeId of routeIds)try{await client.invoke('readStoryDocument',{projectId:p.projectId,routeId,objectId:p.objectId,directionId:p.directionId,revisionId:p.revisionId});return {...p,routeId};}catch(e){if(!['STORY_DIRECTION_MISMATCH','STORY_DOCUMENT_NOT_FOUND'].includes(e.code))throw e;}
  throw Error('这份来源的写作位置暂时不可读，准确原文仍保留。');
}
let referenceEpoch=0;
function closeReference(){referenceEpoch++;if($('studio-reference'))$('studio-reference').hidden=true;if($('studio-assistant'))$('studio-assistant').hidden=false;}
async function openReference(ref){
  const ticket=++referenceEpoch,p={...shownPosition(),...ref};if(!p.projectId)return;
  try{const r=p.manual?await client.invoke('readStoryDocument',{projectId:p.projectId,routeId:p.routeId,objectId:p.objectId,directionId:p.directionId,revisionId:null}):await client.invoke('readStoryRevision',{projectId:p.projectId,objectId:p.objectId,revisionId:p.revisionId});if(ticket!==referenceEpoch)return;
    const text=p.manual?r.directions.find(d=>d.branchId===p.directionId)?.draft?.text??r.revisions.find(v=>v.revisionId===r.story.revisionId)?.content.text??'':r.content.text;
    $('studio-reference-title').textContent=p.manual?'保留的人工草稿':versionName(r);const content=$('studio-reference-content');content.replaceChildren();const article=el('article',null,{class:'markdown-body studio-full-text'});if(p.compare)renderComparison(article,text,editor.current?.text??'');else renderDocument(article,text);if(Number.isInteger(p.start)&&Number.isInteger(p.end))content.append(el('p','本次检查对应的准确原文片段'),el('blockquote',Array.from(text).slice(p.start,p.end).join('')));content.append(article);
    if(p.compare){const current=el('article',null,{class:'markdown-body studio-full-text'});renderComparison(current,editor.current?.text??'',text);content.append(el('h3','当前人工稿'),current);}
    const actions=$('studio-reference-actions');actions.replaceChildren();if(p.manual)actions.append(button('继续编辑这份人工稿',async()=>{try{await guard();const route=await client.invoke('readStoryRoute',{projectId:p.projectId,routeId:p.routeId}),d=route.documents.find(d=>d.objectId===p.objectId);await client.operation('story-resume/'+p.routeId+'/'+p.objectId,'resumeStoryDirection',{projectId:p.projectId,routeId:p.routeId,objectId:p.objectId,branchId:p.directionId,expectedDocumentVersion:d.routeVersion,commandId:client.uid()});editor.editNext();await go({...p,revisionId:null});}catch(e){notice(e.message,true);}}));
    $('studio-assistant').hidden=true;$('studio-reference').hidden=false;if(narrow()){mobileAgent=true;}else preferences.agentHidden=false;layout();savePreferences();
  }catch(e){if(ticket===referenceEpoch)notice(e.message,true);}
}
async function openNoteSource(source){
  const routes=(await client.invoke('listStoryRoutes',{projectId:source.projectId})).routes;
  for(const route of routes){
    let state;try{state=await client.invoke('readDiscussionState',{projectId:source.projectId,routeId:route.routeId,objectId:source.objectId??null});}
    catch(error){if(error.code==='DISCUSSION_ROUTE_MISMATCH')continue;throw error;}
    if(!state.threads.some(t=>t.threadId===source.threadId))continue;
    const documents=source.objectId?await client.invoke('readStoryRoute',{projectId:source.projectId,routeId:route.routeId}):null,doc=documents?.documents.find(d=>d.objectId===source.objectId);
    if(await go({projectId:source.projectId,routeId:route.routeId,objectId:source.objectId??undefined,episode:doc?.episodeId??'project',panel:doc?documentPanel({...doc,type:'story'}):'overview'},{historyMode:'replaceState'})){
      if(narrow()? !mobileAgent:preferences.agentHidden)toggleAssistant();
      await assistant.openNoteSource(source);
    }
    return;
  }
  throw Error('原对话暂不可打开，笔记中当时的摘录仍保留。');
}
async function openCreationProduction(ref){
  const current=shownPosition();await editor.flush();if(await go({...current,routeId:ref.routeId??current.routeId,panel:'production',objectId:null,directionId:null,revisionId:null})){await production?.openCreationSources(ref);}
}
async function openCreationResult(ref){
  if(ref.role==='basis'&&!ref.editing)return openReference({...ref,projectId:shownPosition().projectId});
  await editor.flush();const p={...shownPosition(),...(ref.routeId?{routeId:ref.routeId}:{}),objectId:ref.objectId,directionId:ref.branchId,revisionId:ref.revisionId,panel:ref.role==='script'?'script':ref.role==='basis'?'creative':'outline'};
  if(ref.planId)client.put('creation-return/'+p.projectId,{projectId:p.projectId,routeId:p.routeId,planId:ref.planId,planVersionId:ref.planVersionId,objectId:ref.objectId});
  if(ref.editing&&p.routeId&&p.revisionId){
    const value=await client.invoke('readStoryDocument',{projectId:p.projectId,routeId:p.routeId,objectId:p.objectId,directionId:p.directionId,revisionId:p.revisionId}),path=value.directions.find(d=>d.branchId===p.directionId);
    if(path?.draft&&path.draft.baseRevisionId!==p.revisionId&&!path.draft.text.trim()){
      const selected=await client.operation('creation-edit/'+p.routeId+'/'+p.objectId,'selectStoryRevision',{projectId:p.projectId,routeId:p.routeId,objectId:p.objectId,revisionId:p.revisionId,expectedDocumentVersion:value.story.documentVersion,carryReferences:true,commandId:client.uid()});p.directionId=selected.branchId;
    }
  }
  ref.editing?editor.editNext():editor.readNext();return go(p,{historyMode:'replaceState'});
}
async function useStoryRevision(ref){
  const p={...shownPosition(),...ref},leaving=guard();
  formBusy=true;assistant?.setNavigationPending(true);document.body.dataset.status='loading';
  try{
    await leaving;editor?.setNavigationPending(true);const original=editor.current;
    if(original&&original.objectId===p.objectId)client.put('story-preserved/'+p.routeId+'/'+p.objectId,{branchId:original.branchId});
    const route=await client.invoke('readStoryRoute',{projectId:p.projectId,routeId:p.routeId}),d=route.documents.find(d=>d.objectId===p.objectId);
    const result=await client.operation('story-use/'+p.routeId+'/'+p.objectId,'selectStoryRevision',{projectId:p.projectId,routeId:p.routeId,objectId:p.objectId,revisionId:p.revisionId,expectedDocumentVersion:d.routeVersion,carryReferences:true,commandId:client.uid()});
    formBusy=false;editor.editNext();if(await go({...p,directionId:result.branchId}))notice('已继续这份 AI 草稿，原人工修改已保留，可在助手或地图历程中打开。');
  }finally{
    formBusy=false;editor?.setNavigationPending(false);assistant?.setNavigationPending(false);
    if(state.current.status==='ready')document.body.dataset.status='ready';
  }
}
async function showReading(view){
  try{await guard();const p=view.position,ticket=transition.sequence,result=await client.invoke('readReading',{projectId:p.projectId});if(ticket!==transition.sequence)return;
    const box=el('div',null,{class:'studio-continuous-reader markdown-body'});box.append(el('h1','连续阅读 · 正式采用'),el('p','仅显示本次读取时的正式采用版本；尚未采用的稿件不会混入。'));
    for(const group of result.groups.filter(g=>p.episode==='all'||(p.episode==='project'?!g.episode:g.episode?.objectId===p.episode))){box.append(el('h2',group.episode?.name??'作品级'));for(const segment of group.segments){box.append(el('h3',segment.document.name));if(segment.revision){const article=el('article',null,{'data-revision-id':segment.revisionId});article.innerHTML=md.render(segment.revision.content.text);box.append(article);}else box.append(el('p','尚未正式采用',{class:'studio-help'}));}}
    $('wb-center').replaceChildren(box);
  }catch(e){notice(e.message,true);}
}
function formField(form,label,name,{type='text',value='',choices=null,required=true}={}){
  const wrap=el('label',label),input=el(choices?'select':type==='textarea'?'textarea':'input',null,{name,id:'studio-field-'+name});
  if(choices)for(const [v,text]of choices)input.append(option(v,text));else if(type!=='textarea')input.type=type;
  if(type==='textarea')input.rows=5;if(required)input.required=true;input.value=value??'';wrap.append(input);form.append(wrap);return input;
}
function formDialog(id,title){
  const identityTicket=bootEpoch;document.getElementById(id)?.remove();const dialog=el('dialog',null,{id,class:'studio-dialog studio-form-dialog'}),form=el('form',null,{id:id+'-form'});form.append(el('h2',title));dialog.append(form);document.body.append(dialog);
  const finish=handler=>{const errors=el('p',null,{class:'dialog-error',role:'alert'}),actions=el('div',null,{class:'studio-dialog-actions'}),cancel=button('取消',()=>dialog.close()),submit=el('button','保存',{type:'submit',class:'btn btn-primary',id:id+'-submit'});cancel.type='button';actions.append(cancel,submit);form.append(actions,errors);
    form.onsubmit=async e=>{e.preventDefault();if(formBusy)return;formBusy=true;submit.disabled=cancel.disabled=true;let destination;try{destination=await handler(new FormData(form));dialog.close();dialog.remove();}catch(error){if(identityTicket===bootEpoch){errors.textContent=messages[error.code]??error.message;notice(error.message,true);}}finally{if(identityTicket===bootEpoch)formBusy=false;submit.disabled=cancel.disabled=false;}if(destination&&identityTicket===bootEpoch&&await go(destination,{historyMode:'replaceState'})&&id!=='studio-file-name-dialog')$('studio-files-dialog').close();};
    dialog.oncancel=e=>{if(formBusy)e.preventDefault();};dialog.showModal();
  };return {dialog,form,finish};
}
async function openProjectForm(saved={}){
  try{await guard();if(!session?.canCreateProject)throw Error('当前成员不能新建作品');const identityTicket=bootEpoch,{form,finish}=formDialog('studio-project-dialog','故事从哪里开始？');
    formField(form,'作品名','name',{value:saved.name});const format=formField(form,'作品形式','format',{value:saved.format??'short',choices:[['short','短片 · 不分集'],['serial','连载 · 先写局部']]});
    const episode=formField(form,'起始分集名称','episodeName',{value:saved.episodeName,required:false});episode.parentElement.hidden=format.value!=='serial';format.onchange=()=>{episode.parentElement.hidden=format.value!=='serial';};
    formField(form,'最初的故事想法（必填）','idea',{type:'textarea',value:saved.idea});formField(form,'首份文稿名称','targetName',{value:saved.targetName??'大纲'});formField(form,'文稿类型','purpose',{value:saved.purpose??'outline',choices:Object.entries(purposes).filter(([v])=>!['unspecified','intent'].includes(v))});
    form.append(el('p','名称可以自由起；文稿类型决定放在哪个栏目，以及能否用作制作剧本。想法以你的身份保存，新建作品不会调用模型。',{class:'studio-help'}));finish(async f=>{const input={commandId:client.uid(),name:f.get('name'),format:f.get('format'),episodeName:f.get('format')==='serial'?(f.get('episodeName')||'第一集'):null,idea:f.get('idea'),targetName:f.get('targetName'),purpose:f.get('purpose')};const result=await client.operation('project','createProject',input),items=await api.projects();if(identityTicket!==bootEpoch)return;projects=items;return {projectId:result.projectId,objectId:result.targetId,panel:documentPanel({...input,type:'story',episodeId:result.episodeId})};});
  }catch(e){notice(e.message,true);}
}
async function openDocumentForm(context=null){
  try{await guard();const view=state.current.view,p=context?.projectId?{...view.position,projectId:context.projectId,routeId:context.routeId,episode:context.episodeId??'project'}:view.position,operationKey='document/'+p.projectId+(p.routeId?'/'+p.routeId:''),pending=client.get('request/'+operationKey)?.input??{}, {form,finish}=formDialog('studio-document-dialog','添加一份文稿');
    formField(form,'文稿名','name',{value:pending.name});formField(form,'文稿类型','purpose',{value:pending.purpose??'script',choices:Object.entries(purposes).filter(([v])=>v!=='unspecified')});formField(form,'所属分集','episodeId',{required:false,value:pending.episodeId??(p.episode==='all'||p.episode==='project'?'':p.episode),choices:[['','作品级 · 不分集'],...view.listing.episodes.map(e=>[e.objectId,e.name])]});
    finish(async f=>{const input={projectId:p.projectId,commandId:client.uid(),name:f.get('name'),purpose:f.get('purpose'),episodeId:f.get('episodeId')||null,...(p.routeId?{routeId:p.routeId}:{})},r=await client.operation(operationKey,p.routeId?'createStoryDocument':'createDocument',input);return {projectId:p.projectId,routeId:p.routeId,episode:input.episodeId??'project',objectId:r.objectId,panel:documentPanel({...input,type:'story'})};});
  }catch(e){notice(e.message,true);}
}
async function importFile(context=null){
  try{await guard();const view=state.current.view,p=context?.projectId?{...view.position,routeId:context.routeId,episode:context.episodeId}:view.position,ticket=bootEpoch;
    if(!view.catalog.actions.includes('createWriting'))return;
    openImportDialog({client,projectId:p.projectId,routeId:p.routeId,episodeId:['all','project'].includes(p.episode)?null:p.episode,episodes:view.listing.episodes,purposes,renderDocument,
      isCurrent:()=>ticket===bootEpoch&&state.current.position.projectId===p.projectId&&(context?.projectId?$('studio-files-dialog').open&&filesContext().routeId===p.routeId:shownPosition().routeId===p.routeId),
      onImported:async r=>{if(await go({projectId:r.projectId,routeId:r.routeId??p.routeId,objectId:r.objectId,directionId:r.directionId,episode:r.episodeId??'project',panel:documentPanel({...r,type:'story'})},{historyMode:'replaceState'}))$('studio-files-dialog').close();}});
  }catch{notice('暂时无法导入。请先保存当前文稿，再重试。',true);}
}
async function openEpisodeForm(returnPosition=null,context=null){
  try{await guard();const view=state.current.view,p=context?.projectId?{...view.position,projectId:context.projectId,routeId:context.routeId}:view.position,pending=client.get('request/episode/'+p.projectId)?.input??{}, {form,finish}=formDialog('studio-episode-dialog','添加分集');
    formField(form,'分集名称','name',{value:pending.name});formField(form,'显示顺序','position',{type:'number',value:pending.position??Math.max(0,...view.listing.episodes.map(e=>e.position??0))+1});
    finish(async f=>{const r=await client.operation('episode/'+p.projectId,'createEpisode',{projectId:p.projectId,commandId:client.uid(),name:f.get('name'),position:Number(f.get('position'))});return returnPosition?.projectId===p.projectId?returnPosition:{projectId:p.projectId,routeId:p.routeId,episode:r.objectId,panel:'episodes'};});
  }catch(e){notice(e.message,true);}
}
async function openOrganization(selectedObjectId=null,context=null){
  try{await guard();const view=state.current.view,p=context?.projectId?{...view.position,projectId:context.projectId,routeId:context.routeId}:view.position,listing=p.routeId?await client.invoke('readStoryRoute',{projectId:p.projectId,routeId:p.routeId}):null,{dialog,form,finish}=formDialog('studio-organization-dialog','整理文稿与分集');
    const rows=listing?listing.documents.filter(d=>!d.trashed):view.listing.documents.filter(d=>view.catalog.objects.some(o=>o.objectId===d.objectId&&o.type==='story'));
    const target=formField(form,'文稿','objectId',{value:(typeof selectedObjectId==='string'?selectedObjectId:null)??p.objectId??rows[0]?.objectId,choices:rows.map(d=>[d.objectId,d.name]),required:rows.length>0});
    const purpose=formField(form,'文稿类型','purpose',{choices:Object.entries(purposes).filter(([v])=>v!=='unspecified'),required:rows.length>0}),episode=formField(form,'所属分集','episodeId',{required:false,choices:[['','作品级 · 不分集'],...view.listing.episodes.map(e=>[e.objectId,e.name])]});
    const fill=()=>{const d=rows.find(d=>d.objectId===target.value);purpose.value=d?.purpose==='unspecified'?'reference':d?.purpose??'reference';episode.value=d?.episodeId??'';};target.onchange=fill;fill();
    form.append(el('h3','分集顺序'),el('p','每集使用独立序号；目标序号已占用时会明确拒绝，不自动交换。',{class:'studio-help'}));
    for(const item of view.listing.episodes){const row=el('div',null,{class:'studio-episode-order'}),position=el('input',null,{type:'number',min:'1','aria-label':item.name+'的顺序','data-episode-order':item.objectId});position.value=item.position??'';const save=button('保存顺序',async()=>{if(formBusy)return;formBusy=true;save.disabled=true;try{const r=await client.operation('order/'+item.objectId,'orderEpisode',{projectId:p.projectId,objectId:item.objectId,commandId:client.uid(),expectedVersion:item.version,position:Number(position.value)});item.version=r.version;item.position=r.position;notice('分集顺序已保存。');}catch(e){notice(e.message,true);}finally{formBusy=false;save.disabled=false;}});save.type='button';row.append(el('span',item.name),position,save);form.append(row);}
    finish(async f=>{const item=rows.find(d=>d.objectId===f.get('objectId'));if(!item)return {...p};const r=await client.operation('organize/'+item.objectId,'organizeDocument',{projectId:p.projectId,objectId:item.objectId,commandId:client.uid(),expectedVersion:item.version,purpose:f.get('purpose'),episodeId:f.get('episodeId')||null});return {projectId:p.projectId,routeId:p.routeId,episode:r.episodeId??'project',objectId:r.objectId,panel:documentPanel({...r,type:'story'})};});
  }catch(e){notice(e.message,true);}
}
for(const [id,icon,label]of panels){const b=button(icon+' '+label,()=>switchPanel(id),'wb-tab');b.dataset.panel=id;$('studio-tabs').append(b);}
$('toggle-agent').onclick=()=>{closeReference();toggleAssistant();assistant?.refresh().catch(e=>notice(e.message,true));};
$('close-agent').onclick=()=>{toggleAssistant(true);$('toggle-agent').focus();};
attachAssistantSplitter();
$('studio-map-open').onclick=()=>storyMap?.open({level:'overview'});
$('studio-files-menu').onclick=async()=>{
  const view=state.current.view,dialog=$('studio-files-dialog');if(!view||dialog.open)return;
  $('studio-project-menu').open=false;
  $('studio-files-status').textContent='';
  dialog.showModal();
  refreshFiles();
  try{
    const {routes}=await client.invoke('listStoryRoutes',{projectId:view.position.projectId});
    if(dialog.open&&state.current.view===view){view.storyRoutes=routes;renderFileRoutes(routes,filesContext().routeId);}
  }catch{if(dialog.open&&state.current.view===view)notice('故事路线暂未更新，可以关闭项目文件后重试。',true);}
};
$('close-tree').onclick=()=>$('studio-files-dialog').close();
$('studio-files-dialog').onclose=()=>{
  if(document.activeElement===document.body)$('studio-project-menu').querySelector('summary').focus({preventScroll:true});
};

$('studio-reference-close').onclick=closeReference;
$('btn-theme-toggle').onclick=()=>{if(!preferences)return;preferences.theme=preferences.theme==='dark'?'light':'dark';layout();savePreferences();};
$('btn-switch-project').onclick=choose;$('logo-link').onclick=choose;$('choose-project').onclick=choose;
$('refresh-studio').onclick=()=>go(state.current.position,{historyMode:'replaceState'});
$('retry-studio').onclick=()=>boot();
$('find-document').oninput=()=>{if(state.current.view)renderTree(state.current.view);};
$('episode-select').onchange=()=>{if(state.current.view)renderTree(state.current.view);};
$('studio-files-route').onchange=()=>{
  if(state.current.view){state.current.view.fileDocuments=null;$('document-tree').replaceChildren(el('p','正在读取项目文件…',{class:'empty-msg'}));}
  refreshFiles();
};
$('toggle-runs').onclick=()=>{preferences.drawerOpen=!preferences.drawerOpen;layout();savePreferences();};
window.addEventListener('popstate',()=>{if(location.hash){boot();return;}try{go(readStudioLocation(location.search),{historyMode:'replaceState'});}catch(error){notice(error.message,true);restoreLocation();}});
window.addEventListener('hashchange',()=>{if(location.hash)boot();});
window.addEventListener('resize',layout);
document.addEventListener('keydown',e=>{if(e.defaultPrevented)return;if(e.key==='Escape'&&!document.querySelector('dialog[open]')){if(storyMap?.isOpen){e.preventDefault();storyMap.dismiss();return;}mobileAgent=false;layout();}if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='s'&&editor?.current&&!storyMap?.isOpen&&!$('studio-files-dialog').open){e.preventDefault();editor.saveVersion();}});
document.addEventListener('click',e=>{const link=e.target.closest('a[href]');if(!link||link.hasAttribute('download')||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||link.target==='_blank')return;e.preventDefault();guard().then(()=>{location.href=link.href;}).catch(error=>notice(error.message,true));});
window.addEventListener('beforeunload',e=>{editor?.preserve();assistant?.preserve();notes?.preserve();if(settings?.busy||settings?.hasUnsaved||media?.unsettled||production?.unsettled||notes?.unsettled||editor?.unsettled||editor?.busy||assistant?.busy||formBusy){e.preventDefault();e.returnValue='';}});
$('studio-help-open').onclick=async()=>{try{const {openStudioHelp}=await import('./studio-help.js');openStudioHelp({opener:$('studio-help-open')});}catch{notice('操作说明尚未载入，请完成工作台更新后再打开。',true);}};
$('studio-settings-open').onclick=()=>settings?.open({projectId:shownPosition().projectId});
$('studio-notes-open').onclick=()=>notes?.open();
$('studio-export-buffer').onclick=()=>editor?.download();$('studio-reconnect').onclick=()=>boot();
$('studio-new-project').onclick=()=>openProjectForm();$('studio-new-document').onclick=()=>openDocumentForm(filesContext());$('studio-import-document').onclick=()=>importFile(filesContext());$('studio-new-episode').onclick=()=>openEpisodeForm(null,filesContext());$('studio-organize').onclick=()=>openOrganization(null,filesContext());
// Session checks do not read model catalogs or dispatch work. Keep the reader
// DOM and scroll position while observing access changes.
setInterval(async()=>{
  if(document.hidden||!session||state.current.status==='loading')return;
  const generation=bootEpoch,checkedSession=session,checkedPosition=state.current.position;
  const stillCurrent=()=>generation===bootEpoch&&session===checkedSession&&state.current.position===checkedPosition;
  try{const identity=await api.session();if(!stillCurrent())return;if(identity.actorId!==session.actorId){await boot();return;}
    const active=identity.projects.find(x=>x.projectId===state.current.position.projectId);
    if(active?.expired||active?.invalid)throw Object.assign(Error('SESSION_EXPIRED'),{code:'SESSION_EXPIRED'});
  }catch(error){if(stillCurrent()){editor?.preserve();assistant?.preserve();$('studio-expired').hidden=false;notice(messages[error.code]??error.message,true);}}
},5000);
setInterval(()=>{if(!document.hidden&&state.current.status==='ready'&&!assistant?.busy)assistant?.refresh().catch(e=>notice(e.message,true));},3000);
boot();
