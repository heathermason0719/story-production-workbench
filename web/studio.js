// Layout, theme, project cards, reader composition and splitter motion adapted
// from Screenwriter Workbench 1.8.8 (Leo + Claude, package-declared MIT).
// See docs/evidence/u1/reuse.json. Donor API/controllers are never loaded.
import {createStudioAdapter} from './studio-api.js';
import {createStudioState,panels,readStudioLocation,studioURL,readPreferences,writePreferences} from './studio-state.js';
import {locationURL,shortId} from './navigation-state.js';

const $=id=>document.getElementById(id),api=createStudioAdapter();
const el=(tag,text,attributes={})=>{const n=document.createElement(tag);if(text!==null&&text!==undefined)n.textContent=text;for(const [k,v]of Object.entries(attributes))n.setAttribute(k,v);return n;};
const button=(text,action,cls='btn btn-secondary')=>{const b=el('button',text,{class:cls});b.onclick=action;return b;};
const option=(value,text)=>el('option',text,{value});
const md=window.markdownit({html:false,linkify:false,breaks:false});
// Viewing local prose never fetches remote media embedded in Markdown.
md.renderer.rules.image=(tokens,i)=>md.utils.escapeHtml('[图片：'+tokens[i].content+']');
let session,projects=[],preferences,bootEpoch=0,requestPosition={},routes=new Map();
let mobileTree=false,mobileAgent=false,rawMode=false,fontSize=16;
const narrow=()=>matchMedia('(max-width:760px)').matches;
const key=p=>[p.projectId,p.episode,p.panel].join('|');
const state=createStudioState(async p=>{
  if(!projects.some(item=>item.project.projectId===p.projectId))throw Object.assign(Error('PROJECT_NOT_ALLOWED'),{code:'PROJECT_NOT_ALLOWED'});
  return api.read(p);
},renderState);
function savePreferences(){if(session&&preferences)writePreferences(localStorage,session.actorId,preferences);}
function layout(){
  if(!preferences)return;
  document.body.classList.toggle('dark',preferences.theme==='dark');
  $('btn-theme-toggle').textContent=preferences.theme==='dark'?'☀️':'🌙';
  $('btn-theme-toggle').setAttribute('aria-pressed',String(preferences.theme==='dark'));
  const treeHidden=narrow()?!mobileTree:preferences.treeHidden,agentHidden=narrow()?!mobileAgent:preferences.agentHidden;
  const available=Math.max(0,innerWidth-300-12);
  const tree=Math.min(preferences.treeWidth,Math.max(120,available-(agentHidden?0:240)));
  const agent=Math.min(preferences.agentWidth,Math.max(240,available-(treeHidden?0:tree)));
  document.documentElement.style.setProperty('--tree-width',tree+'px');document.documentElement.style.setProperty('--agent-width',agent+'px');
  $('studio-columns').classList.toggle('studio-columns-tree-hidden',treeHidden);$('studio-columns').classList.toggle('studio-columns-agent-hidden',agentHidden);
  for(const [part,hidden,width,min,max]of [['tree',treeHidden,tree,120,600],['agent',agentHidden,agent,240,800]]){
    $('toggle-'+part).setAttribute('aria-expanded',String(!hidden));const splitter=$(part+'-splitter');
    for(const [k,v]of Object.entries({'aria-valuenow':width,'aria-valuemin':min,'aria-valuemax':max}))splitter.setAttribute(k,String(v));
  }
  $('run-drawer').classList.toggle('collapsed',!preferences.drawerOpen);$('toggle-runs').setAttribute('aria-expanded',String(preferences.drawerOpen));
}
function toggleSide(part,hide=false){
  if(narrow()){if(part==='tree'){mobileTree=hide?false:!mobileTree;mobileAgent=false;}else{mobileAgent=hide?false:!mobileAgent;mobileTree=false;}}
  else preferences[part+'Hidden']=hide||!preferences[part+'Hidden'];layout();savePreferences();
}
// Original W splitter delta and bounds, with pointer/touch and keyboard support.
function attachSplitter(target){
  const node=$(target+'-splitter'),field=target+'Width',sign=target==='tree'?1:-1,min=target==='tree'?120:240,max=target==='tree'?600:800;
  const set=value=>{preferences[field]=Math.max(min,Math.min(max,value));layout();};
  node.onpointerdown=e=>{
    e.preventDefault();const start=e.clientX,width=parseInt(getComputedStyle(document.documentElement).getPropertyValue('--'+target+'-width'));
    node.setPointerCapture(e.pointerId);document.body.classList.add('resizing');
    node.onpointermove=event=>set(width+(event.clientX-start)*sign);
    const end=()=>{node.onpointermove=null;document.body.classList.remove('resizing');savePreferences();};node.onpointerup=end;node.onpointercancel=end;
  };
  node.onkeydown=e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();set(e.key==='Home'?min:e.key==='End'?max:preferences[field]+(e.key==='ArrowRight'?20:-20)*sign);savePreferences();};
}
function notice(text){$('studio-notice').textContent=text;$('studio-notice').hidden=!text;}
const messages={
  CONNECTION_UNCERTAIN:'连接已中断。请确认本机工作台仍在运行，再重新读取。',
  FORBIDDEN:'本次进入已失效。请重新双击「开始写作」，再从写作间进入统一工作台。',
  SESSION_EXPIRED:'本次进入已到期。请重新双击「开始写作」，再从写作间进入统一工作台。',
  INVALID_MEMBER_SESSION:'本次进入已失效，请通过「开始写作」重新进入。',
  SESSION_MEMBER_MISMATCH:'此浏览器已有另一位成员的会话，请使用该成员的独立浏览器入口。',
  PROJECT_NOT_ALLOWED:'当前成员不能进入这个作品。请选择有权限的作品。',
  NAV_INVALID_LOCATION:'这个阅读位置无效，请重新选择作品或文档。',
  NAV_REVISION_MISMATCH:'指定版本不存在或不属于这份文档，未替换为最新稿。',
  NAV_DIRECTION_MISMATCH:'指定写法不属于这份文档，请重新选择。',
  NAV_TARGET_NOT_FOUND:'指定文档不存在，未跳转到其他同名文档。',
  NAV_SCOPE_MISMATCH:'文档与所选分集范围不一致，请重新选择。'
};
function showError(error,position=requestPosition){
  $('studio-shell').hidden=true;$('project-picker').hidden=true;$('studio-error').hidden=false;
  $('error-text').textContent=messages[error.code]??'暂时无法读取此位置。请重新进入或选择作品。';
  $('error-target').textContent=[position.projectId&&'作品 '+shortId(position.projectId),position.objectId&&'文档 '+shortId(position.objectId),position.revisionId&&'版本 '+shortId(position.revisionId),error.code??error.message].filter(Boolean).join(' · ');
  notice('读取未完成');document.body.dataset.status='error';
}
function picker(){
  state.clear();requestPosition={};$('studio-shell').hidden=true;$('studio-error').hidden=true;$('project-picker').hidden=false;
  $('topbar-project-name').textContent='';$('topbar-project-meta').textContent='';
  const list=$('project-list');list.replaceChildren();
  for(const p of projects){
    const b=button('',()=>go({projectId:p.project.projectId,panel:'overview'}),'project-card');b.dataset.projectId=p.project.projectId;
    b.append(el('div',p.project.name,{class:'project-card-title'}));const meta=el('div',null,{class:'project-card-meta'});
    for(const text of [p.branch.name,p.actions.includes('edit')?'可继续写作':'只读成员'])meta.append(el('span',text,{class:'project-tag'}));
    b.append(meta,el('div','作品 '+shortId(p.project.projectId)+' · '+p.member.name,{class:'project-card-time'}));list.append(b);
  }
  if(!projects.length)list.append(el('p','当前成员还没有可进入的作品。可在写作间建立第一部作品。',{class:'empty-msg'}));
  notice('');document.body.dataset.status='picker';
}
async function go(next,{historyMode='pushState'}={}){
  try{
    const position=readStudioLocation(studioURL(next).split('?')[1]);requestPosition=position;
    history[historyMode](null,'',studioURL(position));
    mobileTree=mobileAgent=false;layout();$('find-document').value='';
    if(!position.projectId){picker();return;}
    await state.navigate(position);
  }catch(e){showError(e,next);}
}
function choose(){history.pushState(null,'','/studio?panel=overview');if(!session||!preferences){boot({restore:false});return;}preferences.last=null;savePreferences();picker();}
function switchPanel(panel){
  const p=state.current.position,remembered=routes.get(key({...p,panel}));
  go(remembered??{projectId:p.projectId,episode:p.episode,panel});
}
function documentPanel(d){if(d.type!=='story')return 'production';if(['reference','intent'].includes(d.purpose))return 'creative';if(d.purpose==='outline'&&d.episodeId)return 'episodes';if(['setting','outline'].includes(d.purpose))return 'outline';return d.purpose==='script'?'script':'overview';}
function openDocument(d){go({projectId:state.current.position.projectId,episode:state.current.position.episode,objectId:d.objectId,panel:documentPanel(d)});}
function visibleDocuments(view,panel){return view.catalog.objects.filter(d=>d.kind==='Document'&&(panel==='overview'||documentPanel(d)===panel));}
function renderTree(view){
  const find=$('find-document').value.trim().toLocaleLowerCase(),tree=$('document-tree');tree.replaceChildren();
  const rows=view.catalog.objects.filter(d=>d.kind==='Document'&&(!find||(d.name+' '+d.objectId).toLocaleLowerCase().includes(find)));
  for(const [id,icon,label]of [...panels,['unclassified','📄','未分类']]){
    if(['overview','materials','screening'].includes(id))continue;
    const items=rows.filter(d=>id==='unclassified'?documentPanel(d)==='overview':documentPanel(d)===id);if(!items.length)continue;
    tree.append(el('div',icon+' '+label,{class:'tree-group-title'}));
    for(const d of items){const b=button('',()=>openDocument(d),'tree-row file md'+(d.objectId===view.position.objectId?' selected':''));b.dataset.objectId=d.objectId;
      b.title=d.name+' · '+d.objectId;b.append(el('span','',{class:'icon'}),el('span',d.name,{class:'name'}),el('small',shortId(d.objectId)));tree.append(b);}
  }
  if(!rows.length)tree.append(el('p',find?'没有匹配的文档':'这个范围还没有文档',{class:'empty-msg'}));
}
function runNodes(catalog){
  return catalog.runs.map(run=>{const box=el('div',null,{class:'studio-run'});box.append(el('strong',run.name??run.label??'创作任务'),el('small','任务 '+shortId(run.runId)));
    for(const item of run.workItems??[])box.append(el('div',(item.status??'未知')+' · '+((item.attempts??[]).at(-1)?.runtime?.status??(item.attempts??[]).at(-1)?.status??'尚未执行')));return box;});
}
function renderRuns(catalog){
  $('run-stats').textContent=catalog.runs.length+' 项 · '+catalog.attention.length+' 项需核对';
  for(const id of ['assistant-runs','run-list']){$(id).replaceChildren(...runNodes(catalog));if(!catalog.runs.length)$(id).append(el('p','当前范围暂无运行记录',{class:'empty-msg'}));}
}
function renderState(s){
  if(s.status==='idle')return;
  document.body.dataset.status=s.status;
  if(s.status==='loading'){
    $('studio-error').hidden=true;$('project-picker').hidden=true;$('studio-shell').hidden=false;
    $('wb-center').replaceChildren(el('p','正在读取作品…',{class:'empty-msg'}));$('document-tree').replaceChildren();
    $('assistant-project').textContent='正在读取…';$('assistant-document').textContent='';$('assistant-version').textContent='';$('assistant-runs').replaceChildren();$('run-list').replaceChildren();$('run-stats').textContent='';
    $('topbar-project-name').textContent=projects.find(p=>p.project.projectId===s.position.projectId)?.project.name??'';return;
  }
  if(s.status==='error'){showError(s.error,s.position);return;}
  const view=s.view,p=view.position,c=view.catalog;requestPosition=p;
  history.replaceState(null,'',studioURL(p));routes.set(key(p),p);preferences.last=p;savePreferences();
  $('studio-error').hidden=true;$('project-picker').hidden=true;$('studio-shell').hidden=false;
  $('topbar-project-name').textContent=c.project.name;$('topbar-project-meta').textContent=c.episodes.length?c.episodes.length+' 集':'作品级 · 不分集';
  $('assistant-project').textContent=c.project.name+' · '+shortId(c.project.projectId);
  $('assistant-document').textContent=view.document?view.document.document.name+' · '+shortId(p.objectId):'当前阅读范围 · 未选择文档';
  $('assistant-version').textContent=p.revisionId?'版本 '+shortId(p.revisionId)+(view.document?.state.selection===p.revisionId?' · 已采用':' · 未采用'):'尚未指定版本';
  const episodes=$('episode-select');episodes.replaceChildren();if(c.episodes.length)episodes.append(option('all','全部分集'));
  episodes.append(option('project','作品级 · 不分集'));for(const episode of c.episodes)episodes.append(option(episode.objectId,episode.name+' · '+shortId(episode.objectId)));episodes.value=c.episode;
  $('scope-label').textContent=episodes.selectedOptions[0]?.textContent??'';
  for(const b of $('studio-tabs').children){b.classList.toggle('active',b.dataset.panel===p.panel);b.setAttribute('aria-current',b.dataset.panel===p.panel?'page':'false');}
  renderTree(view);renderRuns(c);renderCenter(view);notice('');layout();
}
function cards(rows){const grid=el('div',null,{class:'studio-document-grid'});for(const d of rows){const b=button('',()=>openDocument(d),'studio-doc-card');b.dataset.documentId=d.objectId;b.append(el('strong',d.name),el('small',(d.state.selection?'有正式采用':'尚未采用')+' · '+shortId(d.objectId)));grid.append(b);}return grid;}
function legacyLink(path,text,p){return el('a',text,{class:'btn btn-secondary',href:locationURL({path,projectId:p.projectId,episode:p.episode})});}
function renderCenter(view){
  const center=$('wb-center'),p=view.position;center.replaceChildren();
  if(['production','materials','screening'].includes(p.panel)){
    const box=el('div',null,{class:'studio-overview'}),title=panels.find(([id])=>id===p.panel);
    box.append(el('h1',title[1]+' '+title[2]),el('span','同一作品 · 外壳内操作尚未接入',{class:'project-tag'}),el('p','沿用当前作品与分集范围。现有功能可在原页面继续；制作、素材审阅与看片操作会逐项接入此处。'));
    const links=el('div',null,{class:'studio-links'});for(const [path,text]of p.panel==='production'?[['/av','镜头与声音 ↗'],['/images','图片 ↗'],['/videos','视频 ↗'],['/audio','声音 ↗']]:p.panel==='materials'?[['/materials','素材审阅 ↗'],['/reuse','素材复用 ↗']]:[['/edit','进入现有看片页 ↗']])links.append(legacyLink(path,text,p));box.append(links);
    if(view.catalog.target&&view.catalog.target.type!=='story'){const t=view.catalog.target;box.append(el('p','这是制作对象，不作为剧本文字显示。'),el('a','打开「'+t.name+'」的准确位置 ↗',{class:'btn btn-secondary',href:locationURL({path:t.path,projectId:p.projectId,episode:p.episode,objectId:t.objectId,revisionId:p.revisionId})}));}
    box.append(el('h2','已有制作对象'),cards(view.catalog.objects.filter(d=>d.kind==='Document'&&d.type!=='story')));center.append(box);return;
  }
  if(view.document){renderReader(view);return;}
  const title=panels.find(([id])=>id===p.panel),box=el('div',null,{class:'studio-overview'}),rows=visibleDocuments(view,p.panel);
  box.append(el('h1',title[1]+' '+(p.panel==='overview'?view.catalog.project.name:title[2])),el('p',p.panel==='overview'?'从项目文件或下方文档继续阅读。已保存版本、采用标记与运行记录均来自当前作品。':'选择一份文档，阅读其准确版本。'));
  box.append(el('h2',rows.length?'已有文档 · '+rows.length:'此范围暂无文档'),cards(rows));
  if(!rows.length)box.append(el('p','可以切换分集范围，或在写作间建立文档。'));
  if(p.panel==='overview')box.append(el('h2','制作与素材'),el('p','作品保持同一上下文，影视制作、素材与看片入口已留在顶部。壳内操作尚未接入。'));
  center.append(box);
}
function renderReader(view){
  const {document:doc,revision,position:p}=view,wrap=el('div',null,{class:'module-area vmod-area studio-vmod'+(narrow()?' versions-hidden':'')});
  const header=el('div',null,{class:'module-header'}),title=el('div');title.append(el('h2','📝 '+doc.document.name),el('div',(doc.episode?.name??'作品级')+' · 已保存版本 · 只读',{class:'module-subtitle'}));
  const toggle=button('版本',()=>{wrap.classList.toggle('versions-hidden');toggle.setAttribute('aria-expanded',String(!wrap.classList.contains('versions-hidden')));},'icon-btn');toggle.id='toggle-versions';toggle.setAttribute('aria-expanded',String(!narrow()));header.append(title,toggle);wrap.append(header);
  const body=el('div',null,{class:'vmod-body'}),versions=el('aside',null,{class:'vmod-versions'}),select=el('select',null,{class:'studio-select','aria-label':'选择写法',id:'studio-direction'});
  for(const d of doc.directions)select.append(option(d.branchId,d.name));select.value=p.directionId;select.onchange=()=>go({...p,directionId:select.value,revisionId:null});versions.append(select,el('div','全部已保存版本',{class:'vmod-versions-header'}));
  for(const [index,r]of doc.revisions.entries()){
    const b=button('',()=>go({...p,revisionId:r.revisionId}),'vmod-version-row studio-version'+(r.revisionId===p.revisionId?' active is-selected':''));b.dataset.revisionId=r.revisionId;
    b.append(el('span','版本 '+shortId(r.revisionId),{class:'vmod-version-label'}),el('small',r.revisionId===doc.state.selection?'● 正式采用':r.revisionId===doc.state.head?'最新保存 · 未采用':'历史保存 · 未采用'),el('small',r.author?.name??r.author?.kind??'已保存'));versions.append(b);
  }
  const area=el('div',null,{class:'vmod-reader-area'}),toolbar=el('div',null,{class:'reader-toolbar'}),text=revision?.content?.schema==='text/v1'?revision.content.text:'';
  const reader=el('article',null,{class:'reader-body markdown-body',id:'studio-reader',tabindex:'0'}),raw=el('textarea',null,{class:'reader-raw',id:'studio-raw','aria-label':'准确版本原文',readonly:''});
  reader.dataset.revisionId=p.revisionId??'';reader.innerHTML=md.render(text);reader.style.fontSize=fontSize+'px';raw.value=text;raw.hidden=!rawMode;reader.hidden=rawMode;
  const actions=el('div',null,{class:'reader-actions'}),rawButton=button(rawMode?'📖 阅读':'📝 看原文',()=>{rawMode=!rawMode;raw.hidden=!rawMode;reader.hidden=rawMode;rawButton.textContent=rawMode?'📖 阅读':'📝 看原文';},'btn btn-sm btn-secondary');rawButton.id='toggle-source';
  actions.append(button('A−',()=>{fontSize=Math.max(12,fontSize-1);reader.style.fontSize=fontSize+'px';},'btn btn-sm'),button('A+',()=>{fontSize=Math.min(24,fontSize+1);reader.style.fontSize=fontSize+'px';},'btn btn-sm'),rawButton);
  const outline=el('nav',null,{class:'studio-outline','aria-label':'正文目录'});outline.hidden=true;let headings=0;
  for(const h of reader.querySelectorAll('h1,h2,h3,h4')){const id='heading-'+headings++;h.id=id;outline.append(button(h.textContent,()=>{h.scrollIntoView({block:'start'});outline.hidden=true;},'outline-item '+h.tagName.toLowerCase()));}
  if(!headings)outline.append(el('p','这份文稿没有标题',{class:'empty-msg'}));actions.append(button('📑 目录',()=>{outline.hidden=!outline.hidden;},'btn btn-sm'));
  toolbar.append(el('span',(p.revisionId?'版本 '+shortId(p.revisionId):'尚无保存版本')+' · '+text.length+' 字',{class:'reader-title'}),actions);area.append(toolbar,reader,raw,outline);
  if(!revision)reader.append(el('p',doc.directions.some(d=>d.draft)?'此写法尚无已保存版本。工作草稿仍在写作间保留。':'这份文档还没有保存版本。',{class:'empty-msg'}));
  body.append(versions,area);wrap.append(body);$('wb-center').append(wrap);
}
async function boot({restore=true}={}){
  const ticket=++bootEpoch;state.clear();notice('正在打开本机作品库…');
  try{
    const initial=readStudioLocation(location.search);
    if(location.hash){const access=location.hash.slice(1);history.replaceState(null,'',location.pathname+location.search);await api.connect(access);}
    const [identity,items]=await Promise.all([api.session(),api.projects()]);if(ticket!==bootEpoch)return;
    session=identity;projects=items;preferences=readPreferences(localStorage,identity.actorId);routes=new Map();layout();
    $('member-name').textContent=items[0]?.member.name??'本机成员';
    const position=initial.projectId?initial:restore&&preferences.last?preferences.last:initial;
    if(position.projectId)await go(position,{historyMode:'replaceState'});else picker();
    document.body.dataset.ready='true';
  }catch(error){if(ticket===bootEpoch)showError(error);}
}
for(const [id,icon,label]of panels){const b=button(icon+' '+label,()=>switchPanel(id),'wb-tab');b.dataset.panel=id;$('studio-tabs').append(b);}
for(const part of ['tree','agent']){$('toggle-'+part).onclick=()=>toggleSide(part);$('close-'+part).onclick=()=>{toggleSide(part,true);$('toggle-'+part).focus();};attachSplitter(part);}
$('btn-theme-toggle').onclick=()=>{if(!preferences)return;preferences.theme=preferences.theme==='dark'?'light':'dark';layout();savePreferences();};
$('btn-switch-project').onclick=choose;$('logo-link').onclick=choose;$('choose-project').onclick=()=>{history.pushState(null,'','/studio?panel=overview');boot({restore:false});};
$('refresh-studio').onclick=()=>go(state.current.position,{historyMode:'replaceState'});
$('retry-studio').onclick=()=>boot();
$('find-document').oninput=()=>{if(state.current.view)renderTree(state.current.view);};
$('episode-select').onchange=()=>go({projectId:state.current.position.projectId,episode:$('episode-select').value,panel:state.current.position.panel});
$('toggle-runs').onclick=()=>{preferences.drawerOpen=!preferences.drawerOpen;layout();savePreferences();};
window.addEventListener('popstate',()=>{if(location.hash){boot();return;}try{go(readStudioLocation(location.search),{historyMode:'replaceState'});}catch(error){showError(error);}});
window.addEventListener('hashchange',()=>{if(location.hash)boot();});
window.addEventListener('resize',layout);
document.addEventListener('keydown',e=>{if(e.key==='Escape'){mobileTree=mobileAgent=false;layout();}});
// Session checks do not read model catalogs or dispatch work. Keep the reader
// DOM and scroll position while observing access expiry.
setInterval(async()=>{
  if(document.hidden||!session||state.current.status==='loading')return;
  const generation=bootEpoch,checkedSession=session,checkedPosition=state.current.position;
  const stillCurrent=()=>generation===bootEpoch&&session===checkedSession&&state.current.position===checkedPosition;
  try{const identity=await api.session();if(!stillCurrent())return;if(identity.actorId!==session.actorId){await boot();return;}
    const active=identity.projects.find(x=>x.projectId===state.current.position.projectId);
    if(active?.expired||active?.invalid||(identity.authorityExpiresAt!==null&&identity.authorityExpiresAt<=Date.now()))throw Object.assign(Error('SESSION_EXPIRED'),{code:'SESSION_EXPIRED'});
  }catch(error){if(stillCurrent()){state.clear();showError(error);}}
},5000);
boot();
