import {createNavigation} from './navigation.js';
import {markSource} from './source-range.js';
const $=id=>document.getElementById(id);
let navigation;
const purposes={reference:'资料',intent:'创作意图',setting:'设定',outline:'大纲',script:'剧本',unspecified:'用途未分类'};
const actions={approveRevision:'批准',adoptRevision:'采用',setLock:'锁定变更'};
const errors={ACTION_NOT_ALLOWED:'当前成员未获此动作的许可。',SESSION_MEMBER_MISMATCH:'此浏览器已经连接另一成员。请在独立浏览器配置中打开自己的地址。',DRAFT_CONFLICT:'草稿已变化，本次未覆盖。请复制本页内容，重新读取后核对。',DRAFT_UNCHANGED:'正文与起点版本相同，无需重复留存。',INVALID_DRAFT:'草稿不能超过 512 KiB。',DRAFT_BASE_CONFLICT:'编辑起点已变化，请保留本页内容并重新核对。',VERSION_CONFLICT:'组织事实已变化，本次未修改。请重新读取后核对。',EPISODE_POSITION_CONFLICT:'该位置已被其他分集占用，本次未修改任何分集。请指定空闲位置。',FORBIDDEN:'会话不可用，请从本机启动器给出的地址重新进入。',SESSION_EXPIRED:'成员访问已失效。未确认内容与原请求保留；请使用上方原成员链接重新进入后重试。',HEAD_CONFLICT:'候选已变化，本次没有保存。请复制编辑内容后重新读取，再核对。',REVIEW_CHANGED:'审阅期间事实发生变化，没有记录决定。请重新读取并审阅。',SELECTION_CONFLICT:'正式采用状态已变化，请重新读取并审阅。',SELECTION_LOCKED:'当前采用已锁定，本工作区不能解锁。',REVISION_NOT_APPROVED:'请先审阅并批准这份准确修订，再采用。',STALE_INPUTS:'这份修订的输入已过时；本工作区不提供保留旧基线审批。',REVIEW_DECLINED:'已取消；未记录批准或采用。',INVALID_CONTENT:'正文不能为空，且不能超过 512 KiB。',REVIEW_NOT_PENDING:'确认已取消或已处理，请重新审阅。'};
let overview=null,pendingOrganization=null,directionId=null,draftFlight=null,draftTimer=null,pendingDraft=null,pendingDirection=null;
const direction=()=>snapshot?.directions.find(d=>d.branchId===directionId);
const versionDirty=()=>snapshot&&$('editor').value!==(snapshot.revisions.find(r=>r.revisionId===direction()?.head)?.content.text??'');
let projects=[],activeProject=null,snapshot=null,baseText='',busy=false,pendingSave=null,review=null;
let agentState=null,agentPending=null,agentGeneration=0,agentPolling=false,agentRendered=null;
const dirty=()=>snapshot&&$('editor').value!==baseText;
const uncertain=e=>e.network||['SESSION_EXPIRED','INVALID_MEMBER_SESSION','FORBIDDEN'].includes(e.code);
function message(text,error=false){$('message').textContent=text;$('message').classList.toggle('error',error);}
function controls(){
  for(const el of document.querySelectorAll('main button,main select,#review-dialog button,#review-dialog select')) el.disabled=busy||!!pendingSave||!!pendingOrganization||!!draftFlight||!!pendingDraft||!!pendingDirection;
  $('retry-organization').hidden=!pendingOrganization;$('retry-organization').disabled=busy;
  for(const el of document.querySelectorAll('#organization select,[data-position]'))el.disabled=busy||!!pendingSave||!!pendingOrganization||!!draftFlight||!!pendingDraft||!!pendingDirection;
  $('save').disabled=busy||!!draftFlight||!!pendingOrganization||!!pendingDirection||!snapshot||(!versionDirty()&&!pendingSave);
  $('save').textContent=pendingSave?'重试同一次保存':'保存版本';
  $('editor').disabled=busy||!!pendingSave||!!pendingOrganization||!!pendingDirection||!!pendingDraft&&!draftFlight;
  $('save-draft').disabled=busy||!!draftFlight||!!pendingDirection||!snapshot||(!dirty()&&!pendingDraft);
  $('fork').disabled=busy||!!draftFlight||!!pendingDraft||!!pendingSave||!$('right-revision').value;
  $('fork').textContent=pendingDirection?'重试创建同一写法':'从右侧版本尝试新写法';
  for(const key of ['approve','adopt']) $(key).disabled=busy||!!pendingSave||!!draftFlight||!!pendingDraft||!!pendingDirection||!!pendingOrganization||dirty()||!$('right-revision').value;
  if(activeProject){
    const allowed=activeProject.actions;
    $('editor').readOnly=!allowed.includes('edit');
    if(!allowed.includes('edit'))for(const key of ['save','save-draft','fork'])$(key).disabled=true;
    if(!allowed.includes('organize'))for(const el of document.querySelectorAll('#organization button,#organization select,[data-position],[data-order]'))el.disabled=true;
    for(const [key,action] of [['approve','approveRevision'],['adopt','adoptRevision']])if(!allowed.includes(action))$(key).disabled=true;
    for(const key of ['agent-default','agent-authorize','agent-takeover','agent-pause','agent-cancel','agent-narrow','agent-delegate'])$(key).disabled ||= !snapshot||!allowed.includes('controlAgent');
    $('agent-start').disabled ||= !snapshot||!allowed.includes('executeAgent');
    $('agent-refresh').disabled ||= !snapshot;
    for(const b of document.querySelectorAll('[data-agent-recover]'))b.disabled ||= !allowed.includes('executeAgent');
  }
  if(agentPending)for(const b of document.querySelectorAll('main button,main select,#review-dialog button,#review-dialog select'))b.disabled=true;
  $('agent-retry').hidden=!agentPending;$('agent-retry').disabled=busy;
  for(const b of document.querySelectorAll('[data-agent-revision]'))b.disabled ||= !b.dataset.agentRevision;
  $('dirty').textContent=draftFlight?'正在保存草稿…':dirty()?'草稿尚未保存':versionDirty()?'草稿已保存 · 尚未留存版本':'草稿已保存 · 与留存版本一致';
  navigation?.applyPermissions();
}
async function api(path,payload){
  let response;
  try {response=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});}catch{throw Object.assign(new Error('连接中断。请保持本页内容；保存可重试同一请求。'),{network:true});}
  let body;try{body=await response.json();}catch{throw Object.assign(new Error('响应中断，请重试同一次保存。'),{network:true});}if(!body.ok){
    if(body.error.recoveryId&&snapshot){
      try{const data=await api('document',{projectId:snapshot.project.projectId,objectId:snapshot.document.objectId});renderConflicts(data.conflicts);}catch{}
    }
    throw Object.assign(new Error(body.error.recoveryId?'发生并发冲突，本次未覆盖。待处理正文已保留，可在“我的冲突保留内容”中取回；重新读取也不会删除它。':errors[body.error.code]??body.error.code),{code:body.error.code,recoveryId:body.error.recoveryId});
  }return body.result;
}
async function run(fn){if(busy)return;busy=true;controls();try{await fn();}catch(e){message(e.message,true);navigation?.reportError(e);}finally{busy=false;controls();}}
function canLeave(){if(agentPending){message('Agent 请求响应未确认；请先重试同一按钮。',true);return false;}return !pendingDraft&&!pendingSave&&!pendingDirection&&(!dirty()||window.confirm('草稿尚未保存到本机。离开会丢弃未确认保存的输入，是否继续？'));}
function card(text,detail,handler,active=false){const b=document.createElement('button');b.className='card';b.setAttribute('aria-pressed',String(active));const strong=document.createElement('strong'),small=document.createElement('small');strong.textContent=text;small.textContent=detail;b.append(strong,small);b.onclick=()=>run(handler);return b;}
function route(objectId){navigation?.setTarget({objectId:objectId??null,revisionId:objectId?$('right-revision').value||null:null,directionId:objectId?directionId:null});}
async function openProject(projectId,{preserveLocation=false}={}){
  const p=projects.find(x=>x.project.projectId===projectId);if(!p)throw Error('当前成员没有此作品的工作区权限。');
  const data=await api('overview',{projectId});overview=data;activeProject=p;snapshot=null;pendingSave=null;pendingOrganization=null;agentState=null;agentGeneration++;
  $('editor-panel').hidden=true;$('documents-panel').hidden=false;$('project-title').textContent=p.project.name;
  $('member').textContent=`当前成员：${p.member.name} · ${p.member.actorId}`;
  $('project-context').textContent=`工作线：${p.branch.name} · ${data.episodes.length?data.episodes.length+' 个分集':'作品级创作，无分集'} · ${p.project.projectId}`;
  $('reading-panel').hidden=true;$('find-document').value='';renderDirectory();renderEpisodes();
  if(!preserveLocation)route();message('选择创作文档开始。');
}
const author=r=>r.author.kind==='human'?`${r.author.name}（${r.author.actorId}）`:r.author.kind;
function renderComparison(){
  if(!snapshot)return;
  const l=snapshot.revisions.find(r=>r.revisionId===$('left-revision').value),r=snapshot.revisions.find(r=>r.revisionId===$('right-revision').value);
  for(const [side,rev,other] of [['left',l,r],['right',r,l]]){
    $(side+'-meta').textContent=rev?`修订 ${rev.revisionId} · 作者 ${author(rev)} · 父修订 ${rev.parentRevisionIds.join(', ')||'无'}`:'暂无修订';
    $(side+'-content').replaceChildren();if(!rev)continue;
    const lines=rev.content.text.split('\n'),otherLines=other?.content.text.split('\n')??[];
    lines.forEach((line,i)=>{const span=document.createElement('span');span.textContent=line||' ';if(line!==otherLines[i])span.className='different-'+side;$(side+'-content').append(span);});
  }
  const location=navigation?.context;
  if(location?.sourceStart!==undefined&&location.objectId===snapshot.document.objectId&&location.revisionId===r?.revisionId){
    markSource($('right-content'),r.content.text,location.sourceStart,location.sourceEnd);
    $('right-meta').textContent+=` · 镜头来源原文第 ${location.sourceStart+1}—${location.sourceEnd} 字`;
  }
  route(snapshot.document.objectId);controls();
}
function renderConflicts(conflicts=[]){
  $('conflict-panel').hidden=!conflicts.length;$('conflicts').replaceChildren();
  for(const c of conflicts){
    const item=document.createElement('details'),title=document.createElement('summary'),text=document.createElement('textarea'),meta=document.createElement('p');
    item.dataset.recovery=c.recoveryId;title.textContent=`${c.author.name} · ${c.code} · ${c.recoveryId}`;
    meta.textContent=`我的创作基线：${c.baseRevisionId??'尚无版本'} · 冲突时的共同版本：${c.observedHead??'尚无版本'}`;
    text.readOnly=true;text.rows=8;text.value=c.text;text.setAttribute('aria-label','冲突保留全文');
    item.append(title,meta,text);$('conflicts').append(item);
  }
}
function renderDocument(data,requestedRevision=null){
  snapshot=data;renderConflicts(data.conflicts);const {document:d,state}=data;
  if(directionId&&!data.directions.some(d=>d.branchId===directionId))throw Object.assign(Error('NAV_DIRECTION_MISMATCH'),{code:'NAV_DIRECTION_MISMATCH'});
  directionId??=data.branch.branchId;
  const path=direction();$('direction').replaceChildren();
  for(const d of data.directions)option($('direction'),d.branchId,`${d.name} · ${d.branchId}`);
  $('direction').value=directionId;$('direction-source').textContent=path.sourceRevisionId?`从版本 ${path.sourceRevisionId} 开始 · 创建者 ${author({author:path.author})}`:'原写法；正式采用独立于当前继续的写法。';
  $('reading-panel').hidden=true;renderOrganization(d);
  $('editor-panel').hidden=false;$('document-title').textContent=d.name;
  $('document-context').textContent=`${purposes[d.purpose]} · ${data.episode?data.episode.name:'作品级文档，无需分集'} · ${data.branch.name}`;
  $('selection').textContent=state.selection??'尚未正式采用';$('head').textContent=path.head??'尚无版本';
  $('state-note').textContent=`我的草稿基线：${path.draft?.baseRevisionId??path.head??'尚无版本'} · ${path.draft&&path.draft.baseRevisionId!==path.head?'共同版本已变化；请保留自己的草稿并核对。 ':''}采用状态：${state.status} · ${state.locked?'已锁定':'未锁定'}。编辑区为当前写法的工作草稿；自动保存、版本留存与正式采用分别处理。`;
  baseText=path.draft?.text??data.revisions.find(r=>r.revisionId===path.head)?.content.text??'';$('editor').value=baseText;
  for(const side of ['left','right']){
    $(side+'-revision').replaceChildren();for(const r of data.revisions){const opt=document.createElement('option');opt.value=r.revisionId;opt.textContent=`${r.revisionId}${r.revisionId===state.selection?' · 正式采用':''}${r.revisionId===path.head?' · 当前写法版本':''}`;$(side+'-revision').append(opt);}
  }
  $('left-revision').value=state.selection??data.revisions.find(r=>r.revisionId!==state.head)?.revisionId??state.head??'';
  if(requestedRevision&&!data.revisions.some(r=>r.revisionId===requestedRevision))throw Object.assign(Error('NAV_REVISION_MISMATCH'),{code:'NAV_REVISION_MISMATCH'});
  $('right-revision').value=requestedRevision??path.head??'';renderComparison();
  $('reviews').replaceChildren();for(const d of data.reviews){const li=document.createElement('li');li.textContent=`${actions[d.action]} · 修订 ${d.revisionId} · 决定人 ${d.actorId} · ${d.reason} · 决定 ${d.decisionId}`;li.dataset.decision=d.decisionId;$('reviews').append(li);}
  if(!data.reviews.length)$('reviews').textContent='尚无人审决定。';route(d.objectId);
  renderAgentDocument();
}
async function openDocument(objectId,requestedDirection=null,requestedRevision=null){
  const metadata=navigation?.metadata(objectId);
  if(metadata&&metadata.path!=='/'){await navigation.go(navigation.href(metadata.path,{objectId,revisionId:requestedRevision,directionId:null}));return;}
  if(navigation&&!navigation.has(objectId))throw Object.assign(Error('NAV_SCOPE_MISMATCH'),{code:'NAV_SCOPE_MISMATCH'});
  clearTimeout(draftTimer);pendingDraft=null;directionId=requestedDirection??(snapshot?.document.objectId===objectId?directionId:null);
  const data=await api('document',{projectId:activeProject.project.projectId,objectId});pendingSave=null;agentState=null;agentGeneration++;renderDocument(data,requestedRevision);$('editor-panel').scrollIntoView({block:'start'});message('已读取持久化事实。编辑区是所选写法的工作草稿；右侧比较定位准确版本，保存与正式采用分开。');await refreshAgentState();
}

function renderDirectory(){
  const query=$('find-document').value.trim().toLowerCase();$('documents').replaceChildren();
  for(const purpose of Object.keys(purposes)){
    const docs=overview.documents.filter(d=>navigation.has(d.objectId)&&navigation.metadata(d.objectId)?.type==='story'&&d.purpose===purpose&&`${d.name} ${d.objectId} ${purposes[d.purpose]}`.toLowerCase().includes(query));
    if(!docs.length)continue;
    const group=document.createElement('div');group.className='purpose-group';
    const heading=document.createElement('h4');heading.textContent=`${purposes[purpose]} · ${docs.length}`;group.append(heading);
    for(const d of docs){const ep=overview.episodes.find(e=>e.objectId===d.episodeId);const b=card(d.name,`${purposes[d.purpose]} · ${ep?ep.name:'作品级文档'} · ${d.objectId}`,async()=>{if(canLeave())await openDocument(d.objectId);});b.dataset.document=d.objectId;group.append(b);}
    $('documents').append(group);
  }
  const typed=overview.documents.filter(d=>navigation.has(d.objectId)&&navigation.metadata(d.objectId)?.type!=='story'&&`${d.name} ${d.objectId}`.toLowerCase().includes(query));
  if(typed.length){const group=document.createElement('div');group.className='purpose-group';const heading=document.createElement('h4');heading.textContent='镜头、素材与看片 · 专用入口';group.append(heading);for(const d of typed){const m=navigation.metadata(d.objectId),b=card(navigation.label(d.objectId,d.name),`${({av:'视听方案',image:'图片',video:'视频',audio:'声音',edit:'看片计划',reuse:'复用素材'})[m.type]??'作品内容'} · 在专用页面继续`,()=>navigation.go(navigation.href(m.path,{objectId:d.objectId,revisionId:null,directionId:null})));b.dataset.document=d.objectId;b.dataset.contentType=m.type;group.append(b);}$('documents').append(group);}
  if(!$('documents').children.length)$('documents').textContent='没有匹配的创作文档。';
}
function option(select,value,text){const o=document.createElement('option');o.value=value;o.textContent=text;select.append(o);}
function renderOrganization(d){
  $('organization-scope').textContent=`只修改文档 ${d.objectId} 的用途和归属；正文、修订和正式采用保持原样。归属变化会从原分集移出，并在目标分集列出。`;
  $('document-purpose').replaceChildren();for(const [value,label] of Object.entries(purposes))if(value!=='unspecified'||d.purpose==='unspecified')option($('document-purpose'),value,label);
  $('document-purpose').value=d.purpose;$('document-episode').replaceChildren();option($('document-episode'),'','作品级文档（无分集）');
  for(const e of overview.episodes)option($('document-episode'),e.objectId,`${e.position??'未排序'} · ${e.name} · ${e.objectId}`);
  $('document-episode').value=d.episodeId??'';
}
$('retry-organization').onclick=()=>run(()=>organize());
async function organize(path,payload,description,documentId){
  // Keep the same idempotency key after a lost response; never silently repeat a change.
  pendingOrganization??={path,payload:{...payload,commandId:crypto.randomUUID()},description,documentId};
  const pending=pendingOrganization;
  try{await api(pending.path,pending.payload);}catch(e){if(!uncertain(e))pendingOrganization=null;throw e;}
  pendingOrganization=null;await openProject(activeProject.project.projectId);
  if(pending.documentId)await openDocument(pending.documentId);
  message(`已保存：${pending.description}。仅目标对象组织元数据改变；其他文档、分集和所有修订保持原样。`);
}
function renderEpisodes(){
  $('episodes-panel').hidden=!overview.episodes.length;$('episodes').replaceChildren();
  for(const e of overview.episodes.filter(e=>navigation.context.episode==='all'||navigation.context.episode===e.objectId)){
    const box=document.createElement('article');box.dataset.episode=e.objectId;
    const title=document.createElement('h4');title.textContent=`位置 ${e.position??'未指定'} · ${e.name}`;
    const identity=document.createElement('p');identity.textContent=`Episode ${e.objectId} · 显示编号 ${e.displayNumber??'未指定'}`;
    const label=document.createElement('label');label.textContent='将此集移到空闲位置';
    const input=document.createElement('input');input.type='number';input.min='1';input.step='1';input.value=e.position??'';input.dataset.position=e.objectId;label.append(input);
    const save=document.createElement('button');save.textContent='保存此集顺序';save.dataset.order=e.objectId;
    save.onclick=()=>run(async()=>{if(!canLeave())return;await organize('order-episode',{projectId:activeProject.project.projectId,objectId:e.objectId,expectedVersion:e.version,position:Number(input.value)},`Episode ${e.objectId}：位置 ${e.position??'未指定'} → ${input.value}`);});
    box.append(title,identity,label,save);
    if(!e.scriptIds.length){const empty=document.createElement('p');empty.textContent='未关联剧本文档';box.append(empty);}
    for(const id of e.scriptIds){const d=overview.documents.find(d=>d.objectId===id);const b=card(d.name,`关联剧本 · ${id}`,async()=>{if(canLeave())await openDocument(id);});b.dataset.boundScript=id;box.append(b);}
    $('episodes').append(box);
  }
}
async function readWork(){
  const data=await api('reading',{projectId:activeProject.project.projectId});overview=data;snapshot=null;pendingSave=null;
  $('editor-panel').hidden=true;$('reading-panel').hidden=false;renderDirectory();renderEpisodes();$('reading').replaceChildren();
  for(const g of data.groups.filter(g=>navigation.inScope(g.episode?.objectId??null))){
    if(!g.episode&&!g.segments.length)continue;
    const group=document.createElement('article');const heading=document.createElement('h3');heading.textContent=g.episode?`位置 ${g.episode.position??'未指定（不推定阅读顺序）'} · ${g.episode.name} · ${g.episode.objectId}`:'作品级剧本';group.append(heading);
    if(!g.segments.length){const gap=document.createElement('p');gap.textContent='未关联剧本，暂无可读内容';group.append(gap);}
    if(g.segments.length>1){const note=document.createElement('p');note.textContent='多个独立剧本方案；此处全部列出，列表次序不代表方案优先级。';group.append(note);}
    for(const part of g.segments){
      const section=document.createElement('div');section.dataset.readDocument=part.document.objectId;section.dataset.revision=part.revisionId??'';
      const title=document.createElement('h4');title.textContent=part.document.name;
      const meta=document.createElement('p');meta.className='revision-meta';meta.textContent=`Document ${part.document.objectId} · revision ${part.revisionId??'无'} · ${part.isAdopted?'本次读取时正式采用':'尚未正式采用，不以候选补齐'} · ${part.document.state.status}`;
      const body=document.createElement('pre');body.textContent=part.revision?.content.text??'暂无正式正文';
      const open=document.createElement('button');open.textContent='打开文档 · 编辑与比较';open.dataset.readOpen=part.document.objectId;open.onclick=()=>run(async()=>{await openDocument(part.document.objectId);if(part.revisionId){$('right-revision').value=part.revisionId;renderComparison();}});
      section.append(title,meta,body,open);group.append(section);
    }
    $('reading').append(group);
  }
  if(!$('reading').children.length)$('reading').textContent='尚无剧本文档；其他创作文档可从目录打开。';
  route();history.replaceState(null,'',location.href+'&view=reading');$('reading-panel').scrollIntoView({block:'start'});message('已按正式采用修订读取；阅读没有写入正文、预览或采用状态。');
}
$('find-document').oninput=()=>{if(overview){renderDirectory();controls();}};
$('organize-document').onclick=()=>run(async()=>{
  const d=snapshot.document;if(!canLeave())return;
  await organize('organize-document',{projectId:d.projectId,objectId:d.objectId,expectedVersion:d.version,purpose:$('document-purpose').value,episodeId:$('document-episode').value||null},`文档 ${d.objectId}：${purposes[d.purpose]} / ${d.episodeId??'作品级'} → ${purposes[$('document-purpose').value]} / ${$('document-episode').value||'作品级'}`,d.objectId);
});
for(const key of ['read-work','refresh-reading'])$(key).onclick=()=>run(async()=>{if(canLeave())await readWork();});

async function flushDraft(){
  clearTimeout(draftTimer);
  if(draftFlight)return draftFlight;
  const operation=async()=>{
    while(snapshot&&(dirty()||pendingDraft)){
      const d=direction();
      pendingDraft??={projectId:snapshot.project.projectId,objectId:snapshot.document.objectId,commandId:crypto.randomUUID(),branchId:directionId,expectedDraftVersion:d.draft?.version??0,baseRevisionId:d.draft?d.draft.baseRevisionId:d.head,text:$('editor').value};
      const p=pendingDraft;let result;
      try{result=await api('draft',p);}catch(e){if(!uncertain(e))pendingDraft=null;throw e;}
      d.draft={...result,text:p.text};baseText=p.text;pendingDraft=null;
    }
  };
  draftFlight=operation();controls();
  try{await draftFlight;}finally{draftFlight=null;controls();}
}
function scheduleDraft(){clearTimeout(draftTimer);draftTimer=setTimeout(()=>{if(busy){scheduleDraft();return;}flushDraft().catch(e=>message(e.message,true));},350);}
$('editor').oninput=()=>{controls();scheduleDraft();};
$('save-draft').onclick=()=>run(async()=>{await flushDraft();message('草稿已保存，未创建版本。');});
$('direction').onchange=()=>run(async()=>{const next=$('direction').value;if(!canLeave()){$('direction').value=directionId;return;}await openDocument(snapshot.document.objectId,next);});
$('fork').onclick=()=>run(async()=>{
  if(!pendingDirection){await flushDraft();pendingDirection={projectId:snapshot.project.projectId,objectId:snapshot.document.objectId,commandId:crypto.randomUUID(),sourceRevisionId:$('right-revision').value,name:$('direction-name').value};}
  let result;try{result=await api('direction',pendingDirection);}catch(e){if(!uncertain(e))pendingDirection=null;throw e;}
  pendingDirection=null;await openDocument(result.objectId,result.branchId);message('已从指定历史版本开始新写法；原写法和正式采用保持不变。');
});
$('refresh').onclick=()=>run(async()=>{if(!canLeave())return;const id=snapshot?.document.objectId,path=directionId,revision=$('right-revision').value;await navigation.refreshSummary();await openProject(activeProject.project.projectId,{preserveLocation:true});if(id)await openDocument(id,path,revision);});
$('save').onclick=()=>run(async()=>{
  if(!pendingSave){await flushDraft();pendingSave={projectId:snapshot.project.projectId,objectId:snapshot.document.objectId,commandId:crypto.randomUUID(),branchId:directionId,expectedDraftVersion:direction().draft.version};}
  let result;try{result=await api('save-version',pendingSave);}catch(e){if(!uncertain(e))pendingSave=null;throw e;}
  pendingSave=null;await openDocument(result.objectId);message(`已保存版本 ${result.revisionId}。正式采用未改变。`);
});
for(const side of ['left','right'])$(side+'-revision').onchange=renderComparison;

// The agent panel reads durable facts. Its refresh never replaces the editor or comparison.
const agentScope=()=>({branchId:snapshot.branch.branchId,documentIds:[snapshot.document.objectId],responsibility:'writing'});
const agentLimit=()=>{const n=Number($('agent-iterations').value);if(!Number.isInteger(n)||n<1||n>10)throw Error('迭代次数需在 1–10 之间。');return n;};
function renderAgentDocument(){
  agentRendered=null;
  $('agent-panel').hidden=!snapshot;
  $('agent-state').textContent='正在读取当前职责与运行…';$('agent-facts').replaceChildren();$('agent-runs').replaceChildren();
  const old=$('agent-revision').value;$('agent-revision').replaceChildren();
  for(const r of snapshot.revisions)option($('agent-revision'),r.revisionId,`${r.revisionId} · ${author(r)}`);
  $('agent-revision').value=snapshot.revisions.some(r=>r.revisionId===old)?old:(direction()?.head??'');
  $('agent-materials').replaceChildren();
  for(const d of overview.documents.filter(d=>d.objectId!==snapshot.document.objectId)){
    const row=document.createElement('div');row.className='agent-material';
    const label=document.createElement('label'),check=document.createElement('input'),select=document.createElement('select');
    check.type='checkbox';check.dataset.agentDocument=d.objectId;label.append(check,document.createTextNode(` ${d.name} · ${d.objectId}`));
    select.dataset.agentMaterialRevision=d.objectId;select.disabled=true;select.setAttribute('aria-label',`${d.name} 的准确修订`);
    check.onchange=()=>run(async()=>{if(check.checked){const data=await api('document',{projectId:snapshot.project.projectId,objectId:d.objectId});select.replaceChildren();for(const r of data.revisions)option(select,r.revisionId,r.revisionId);if(!select.options.length){check.checked=false;throw Error('这份文档尚无可选修订。');}select.disabled=false;}else select.disabled=true;});
    row.append(label,select);$('agent-materials').append(row);
  }
  controls();
}
function selectedAgentMaterials(){
  const revisionId=$('agent-revision').value;if(!revisionId)throw Error('请先选择目标文档的准确修订。');
  const materials=[{documentId:snapshot.document.objectId,revisionId,descendants:true}];
  for(const check of document.querySelectorAll('[data-agent-document]:checked')){
    const select=document.querySelector(`[data-agent-material-revision="${check.dataset.agentDocument}"]`);
    if(!select?.value)throw Error('请为每份选中的输入文档选择准确修订。');
    materials.push({documentId:check.dataset.agentDocument,revisionId:select.value,descendants:false});
  }
  return materials;
}
function selectedAgentActions(){const selected=[...document.querySelectorAll('#agent-action-fields input:checked')].map(x=>x.value);if(!selected.length)throw Error('至少选择一项允许的动作。');return selected;}
function agentRule(materials=selectedAgentMaterials(),maxIterations=agentLimit(),actions=selectedAgentActions()){return {...agentScope(),materials,actions,maxIterations};}
function agentLatestOverride(){return agentState?.control.overrides.filter(r=>r.payload.scope.branchId===snapshot.branch.branchId&&r.payload.scope.responsibility==='writing'&&r.payload.scope.documentIds.length===1&&r.payload.scope.documentIds[0]===snapshot.document.objectId).at(-1)??null;}
function agentFact(label,value){const box=document.createElement('div'),term=document.createElement('strong'),body=document.createElement('span');term.textContent=label;body.textContent=value;box.append(term,body);$('agent-facts').append(box);}
function renderAgentState(){
  if(!agentState||!snapshot)return;
  const serialized=JSON.stringify(agentState);if(agentRendered===serialized)return;agentRendered=serialized;
  const expanded=new Set([...document.querySelectorAll('[data-agent-run]')].filter(d=>d.open).map(d=>d.dataset.agentRun));
  const {control,effective,runs,executor,budgets=[]}=agentState,rule=effective.rule;
  $('agent-facts').replaceChildren();
  agentFact('当前职责',`${effective.mode} · ${effective.allowed?'允许继续':'停止新提交'} · ${effective.reason.text} · ${effective.reason.id??'无控制记录'}`);
  agentFact('当前范围',`职责 ${effective.responsibility} · 工作线 ${effective.branchId} · 当前目标 ${effective.documentId} · `+(rule?`目标 ${rule.documentIds.join(', ')} · 材料 ${rule.materials.map(m=>`${m.documentId}@${m.revisionId}${m.descendants?'+后代':''}`).join('、')} · 动作 ${rule.actions.join(', ')} · 最多 ${rule.maxIterations} 次`:'无可执行规则'));
  agentFact('项目默认',control.contract?`${control.contract.payload.text} · ${control.contract.actor.name??control.contract.actor.actorId} · ${control.contract.id}`:'尚无默认合同');
  const currentOverride=effective.reason.kind==='override'?control.overrides.find(r=>r.id===effective.reason.id):null;
  agentFact('当前生效的即时覆盖',currentOverride?`${currentOverride.payload.mode} · ${currentOverride.payload.text} · ${currentOverride.actor.name??currentOverride.actor.actorId} · ${currentOverride.payload.expiresAt?new Date(currentOverride.payload.expiresAt).toLocaleString():'直到被替代'} · ${currentOverride.id}`:'无');
  agentFact('该职责覆盖历史',control.overrides.filter(r=>r.payload.scope.branchId===snapshot.branch.branchId&&r.payload.scope.responsibility==='writing'&&r.payload.scope.documentIds.includes(snapshot.document.objectId)).map(r=>`${r.payload.mode} ${r.id} ${r.payload.expiresAt?new Date(r.payload.expiresAt).toLocaleString():'直到被替代'}`).join('；')||'无');
  agentFact('待处理控制冲突',control.conflicts.map(c=>`${c.id} · ${c.actor.name??c.actor.actorId} · ${c.payload.text} · 预期 ${c.expected_version} / 实际 ${c.actual_version}`).join('；')||'无');
  const revoked=new Set(control.history.filter(r=>r.kind==='revokeProductionAuthorization').map(r=>r.payload.authorizationId));
  const eligible=control.authorizations.filter(a=>!revoked.has(a.id)&&(a.payload.expiresAt===null||a.payload.expiresAt>Date.now())&&a.payload.scope.branchId===snapshot.branch.branchId&&a.payload.scope.responsibility==='writing'&&a.payload.scope.documentIds.includes(snapshot.document.objectId)&&a.payload.controlHashes.some(h=>h.documentId===snapshot.document.objectId&&h.controlHash===effective.controlHash)&&a.payload.executor.id===executor.id&&a.payload.executor.version===executor.version&&a.payload.executor.model===executor.model);
  const chosen=$('agent-authorization').value;$('agent-authorization').replaceChildren();option($('agent-authorization'),'','请选择当前有效授权');
  for(const a of eligible){const usage=budgets.find(b=>b.authorizationId===a.id);option($('agent-authorization'),a.id,`${a.id} · 剩余 ${usage?.remainingCalls??'待核对'} / 总上限 ${a.payload.limits.maxCalls} 次 · ${(a.payload.expiresAt===null?'按本次范围执行':new Date(a.payload.expiresAt).toLocaleString())}`);}
  $('agent-authorization').value=eligible.some(a=>a.id===chosen)?chosen:'';
  agentFact('当前调用许可',eligible.length?eligible.map(a=>{const usage=budgets.find(b=>b.authorizationId===a.id);return `${a.id}: 已用 ${usage?.usedCalls??'待核对'} / 剩余 ${usage?.remainingCalls??'待核对'} / 总上限 ${a.payload.limits.maxCalls} 次；占用并发 ${usage?.occupied??'待核对'} / ${a.payload.limits.maxConcurrent}；输入 ${a.payload.limits.maxInputBytes} B，输出 ${a.payload.limits.maxOutputBytes} B`;}).join('；'):'无匹配且未过期的 mock 授权');
  $('agent-state').textContent=`权威控制版本 ${control.version} · ${runs.length} 个持久运行 · ${executor.id}/${executor.version}（${executor.model}）`;
  $('agent-runs').replaceChildren();
  for(const entry of runs){
    const run=entry.run??entry,box=document.createElement('article'),heading=document.createElement('h4'),summary=document.createElement('p'),details=document.createElement('details'),detailTitle=document.createElement('summary'),pre=document.createElement('pre');
    heading.textContent=`运行 ${run.runId??run.id} · ${run.status??'状态待核对'}`;
    const spec=run.spec??{};summary.textContent=`起点 ${spec.binding?.expectedHead??'见准确输入'} · 授权 ${entry.policy?.authorizationId??'见运行记录'} · ${entry.blockedReason??(run.status==='completed'?'技术执行完成，采用另行决定':'授权范围内自动继续')}`;
    const workStates=document.createElement('p');workStates.textContent=(run.workItems??[]).map(w=>{const a=w.attempts?.at(-1);return `第 ${w.ordinal} 轮：${a?.runtime?.status??w.status}${a?.runtime?.diagnostic?' · '+a.runtime.diagnostic:''}`;}).join('；');
    details.dataset.agentRun=run.runId;details.open=expanded.has(run.runId);detailTitle.textContent='准确输入、工作项与事件';pre.textContent=JSON.stringify({spec,workItems:run.workItems,events:run.events,policy:entry.policy,blockedReason:entry.blockedReason},null,2);details.append(detailTitle,pre);box.append(heading,summary,workStates,details);
    for(const c of entry.candidates??[]){const detail=document.createElement('p');detail.textContent=`候选 ${c.candidateId} · ${c.status} · ${c.reviewStatus??'人审状态见文档记录'} · 作者 Agent · 来源 ${c.sources?.map(s=>`${s.documentId}@${s.revisionId}`).join('、')??'见准确运行输入'} · ${c.revisionId??'未形成修订'}`;box.append(detail);const b=document.createElement('button');b.dataset.agentRevision=c.revisionId??'';b.textContent=`比较准确候选 ${c.revisionId??c.candidateId}`;b.disabled=!c.revisionId;b.onclick=()=>runAgentCandidate(c.revisionId);box.append(b);}
    for(const item of run.workItems??[]){for(const attempt of item.attempts??[]){const status=attempt.runtime?.status??attempt.status;if(!['reserved','submitted','unknown','cancel_requested','interrupted'].includes(status)&&!(attempt.runtime?.observation&&!attempt.runtime?.delivery))continue;const b=document.createElement('button');b.dataset.agentRecover='true';b.textContent=`对账 ${attempt.attemptId??attempt.id}（${status}）`;b.onclick=()=>run(()=>agentRecover(run.runId??run.id,attempt.attemptId??attempt.id));box.append(b);}}
    $('agent-runs').append(box);
  }
  controls();
}
async function refreshAgentState(){
  if(!snapshot)return;const generation=agentGeneration,projectId=snapshot.project.projectId,objectId=snapshot.document.objectId;
  const state=await api('agent-state',{projectId,objectId,responsibility:'writing'});
  if(generation!==agentGeneration||snapshot?.document.objectId!==objectId)return;
  agentState=state;
  const missing=state.runs.flatMap(r=>r.candidates??[]).some(c=>c.revisionId&&!snapshot.revisions.some(x=>x.revisionId===c.revisionId));
  if(missing){
    const documentState=await api('document',{projectId,objectId});
    if(generation!==agentGeneration||snapshot?.document.objectId!==objectId)return;
    snapshot.revisions=documentState.revisions;
    for(const key of ['left-revision','right-revision','agent-revision']){const select=$(key),chosen=select.value,known=new Set([...select.options].map(o=>o.value));for(const r of documentState.revisions)if(!known.has(r.revisionId))option(select,r.revisionId,`${r.revisionId} · ${author(r)}`);select.value=chosen;}
  }
  renderAgentState();
}
async function agentMutation(key,path,payload){
  if(agentPending&&agentPending.key!==key)throw Error('上一次请求的响应未确认。请先用原按钮重试同一次请求。');
  agentPending??={key,path,payload};$('agent-pending').textContent=`${agentPending.payload.type??agentPending.path} · 作品 ${agentPending.payload.projectId} · 目标 ${agentPending.payload.objectId??agentPending.payload.payload?.scope?.documentIds?.join(', ')??snapshot.document.objectId} · 请求 ${agentPending.payload.commandId??agentPending.payload.runId} 等待确认。重试将原样发送，不使用表单的新输入。`;
  let result;try{result=await api(agentPending.path,agentPending.payload);}catch(e){if(!uncertain(e))agentPending=null;throw e;}
  agentPending=null;
  if(result.status==='conflict'){$('agent-pending').textContent=`版本冲突：预期 ${result.expectedVersion}，实际 ${result.actualVersion}。请核对控制后重新决定。`;await refreshAgentState();return null;}
  $('agent-pending').textContent='请求已持久记录。';await refreshAgentState();message('Agent 请求已确认持久化；运行、人审批准与正式采用分别处理。');return result;
}
async function controlAgent(key,type,payload){
  if(!agentState)await refreshAgentState();
  return agentMutation(key,'agent-control',{projectId:snapshot.project.projectId,commandId:crypto.randomUUID(),expectedVersion:agentState.control.version,type,payload});
}
function agentText(){const value=$('agent-direction').value.trim();if(!value)throw Error('请写明本次创作指令。');return value;}
function overridePayload(mode,rule=null,startRevisionId=null){const scope=agentScope(),old=agentLatestOverride();return {text:agentText(),scope,mode,rule,expiresAt:null,supersedes:old?[old.id]:[],startRevisionId};}
function runAgentCandidate(revisionId){run(async()=>{if(!canLeave())return;const left=$('left-revision').value,objectId=snapshot.document.objectId,path=directionId;await openDocument(objectId,path);if(!snapshot.revisions.some(r=>r.revisionId===revisionId))throw Error('候选的准确修订不在当前文档，请重新读取运行记录。');$('left-revision').value=left;$('right-revision').value=revisionId;renderComparison();$('right-revision').scrollIntoView({block:'center'});message(`正在比较准确候选修订 ${revisionId}。批准与采用仍须分别明确确认。`);});}
async function agentRecover(runId,attemptId){await agentMutation('recover','agent-recover',{projectId:snapshot.project.projectId,objectId:snapshot.document.objectId,runId,attemptId});message('已读取持久对账结果；未知提交不会从界面重发。');}
$('agent-retry').onclick=()=>run(async()=>{const p=agentPending;if(p){const result=await agentMutation(p.key,p.path,p.payload);if(p.payload.type==='authorizeProduction'&&result?.id)$('agent-authorization').value=result.id;}});
$('agent-refresh').onclick=()=>run(refreshAgentState);
$('agent-default').onclick=()=>run(async()=>{const rule=agentRule(),old=agentState?.control.contract?.payload.rules??[];const rules=old.flatMap(r=>{if(r.branchId!==rule.branchId||r.responsibility!==rule.responsibility||!r.documentIds.includes(snapshot.document.objectId))return [r];const remaining=r.documentIds.filter(id=>id!==snapshot.document.objectId);return remaining.length?[{...r,documentIds:remaining}]:[];});rules.push(rule);await controlAgent('default','setCreationContract',{text:agentText(),rules,restoredFrom:null});});
$('agent-authorize').onclick=()=>run(async()=>{if(!agentState)await refreshAgentState();const materials=selectedAgentMaterials(),rule=agentState.effective.rule;if(!agentState.effective.allowed||!rule)throw Error('先建立当前文档的有效委派。');if(materials.some(m=>!rule.materials.some(x=>x.documentId===m.documentId&&x.revisionId===m.revisionId&&x.descendants===m.descendants)))throw Error('选择的准确材料超出当前委派，请先更新委派。');const maxCalls=Number($('agent-calls').value);if(!Number.isInteger(maxCalls)||maxCalls<1||maxCalls>1000)throw Error('提交机会需在 1–1000 之间。');const scope=agentScope();const payload={text:agentText(),scope,controlHashes:[{documentId:snapshot.document.objectId,controlHash:agentState.effective.controlHash}],executor:agentState.executor,materials,expiresAt:null,limits:{maxCalls,maxConcurrent:1,maxInputBytes:2097152,maxOutputBytes:524288,maxAmount:null},derivation:rule.actions.includes('derive')?'within-scope':'none'};const result=await controlAgent('authorize','authorizeProduction',payload);if(result?.id)$('agent-authorization').value=result.id;});
$('agent-start').onclick=()=>run(async()=>{const authorizationId=$('agent-authorization').value;if(!authorizationId)throw Error('请明确选择一条当前有效的 mock 授权。');await agentMutation('start','agent-start',{projectId:snapshot.project.projectId,objectId:snapshot.document.objectId,commandId:crypto.randomUUID(),authorizationId,responsibility:'writing',revisionId:$('agent-revision').value,materials:selectedAgentMaterials(),maxIterations:agentLimit()});});
for(const [key,mode] of [['agent-takeover','takeover'],['agent-pause','pause'],['agent-cancel','cancel']])$(key).onclick=()=>run(()=>controlAgent(key,'setUserOverride',overridePayload(mode)));
$('agent-narrow').onclick=()=>run(async()=>{if(!agentState)await refreshAgentState();const old=agentState.effective.rule;if(!agentState.effective.allowed||!old)throw Error('当前没有可收窄的委派。');const materials=selectedAgentMaterials(),actions=selectedAgentActions(),maxIterations=agentLimit();if(materials.some(m=>!old.materials.some(x=>x.documentId===m.documentId&&x.revisionId===m.revisionId&&(!m.descendants||x.descendants)))||actions.some(a=>!old.actions.includes(a))||maxIterations>old.maxIterations)throw Error('材料、动作与迭代上限必须是当前委派的子集。');const rule=agentRule(materials,maxIterations,actions);await controlAgent('narrow','setUserOverride',overridePayload('narrow',rule));});
$('agent-delegate').onclick=()=>run(async()=>{const revisionId=$('agent-revision').value,materials=selectedAgentMaterials();await controlAgent('delegate','setUserOverride',overridePayload('delegate',agentRule(materials),revisionId));});
setInterval(()=>{if(!busy&&snapshot&&!agentPolling){agentPolling=true;refreshAgentState().catch(e=>{$('agent-state').textContent=e.message;}).finally(()=>{agentPolling=false;});}},250);

async function beginReview(action){
  if(dirty())throw Error('请先保存或放弃未保存编辑；审阅只针对持久化修订。');
  review=await api('review',{projectId:snapshot.project.projectId,objectId:snapshot.document.objectId,revisionId:$('right-revision').value,expectedSelection:snapshot.state.selectionVersion,reason:$('reason').value,action});
  const v=review.view;$('review-title').textContent=`明确${actions[v.action]}指定修订`;
  $('review-summary').textContent=`${snapshot.project.name} / ${snapshot.document.name} · ${v.member.name}（${v.member.actorId}）\n目标修订：${v.target.revisionId}\n当前正式采用：${v.current.selection??'无'} · 理由：${v.reason}`;
  $('review-text').textContent=v.target.content.text;$('review-facts').textContent=JSON.stringify(v,null,2);$('challenge').textContent=review.challenge;$('answer').value='';$('review-dialog').showModal();$('confirm').focus();
}
$('approve').onclick=()=>run(()=>beginReview('approveRevision'));$('adopt').onclick=()=>run(()=>beginReview('adoptRevision'));
async function finishReview(answer){
  const current=review,left=$('left-revision').value;review=null;$('review-dialog').close();
  const result=await api('confirm',{reviewId:current.reviewId,answer});
  await openDocument(snapshot.document.objectId);
  $('left-revision').value=left;$('right-revision').value=current.view.target.revisionId;renderComparison();
  message(`已记录${actions[current.view.action]}决定；成员 ${result.actorId}，决定 ${result.decisionId}。`);
}
$('confirm').onclick=()=>run(()=>finishReview(review.challenge));$('cancel').onclick=()=>run(()=>finishReview(''));
$('review-dialog').addEventListener('cancel',event=>{event.preventDefault();if(review)run(()=>finishReview(''));});
addEventListener('beforeunload',event=>{if(dirty()||agentPending||pendingSave||pendingDraft||draftFlight||pendingDirection||pendingOrganization){event.preventDefault();event.returnValue='';}});
addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
navigation=createNavigation({
  hasUnconfirmed:()=>!!(dirty()||pendingDraft||pendingSave||pendingDirection||pendingOrganization||agentPending||draftFlight),
  canLeave:async()=>{try{if(navigation.expired&&(dirty()||pendingDraft||pendingSave||pendingDirection||pendingOrganization||agentPending||draftFlight)){message('成员访问已撤销或连接已断开；未确认输入与原请求保留。请以原成员重新进入并重试，再切换页面。',true);return false;}if(draftFlight)await draftFlight;if(dirty()||pendingDraft)await flushDraft();if(pendingSave||pendingDirection||pendingOrganization||agentPending){message('仍有请求未确认。请先重试同一次请求，再切换页面。',true);return false;}return true;}catch(e){message(e.message,true);navigation.reportError(e);return false;}},
  onEnter:async nav=>{projects=nav.projects;$('projects').closest('section').hidden=true;const wanted=nav.context;await openProject(wanted.projectId,{preserveLocation:true});if(wanted.objectId)await openDocument(wanted.objectId,wanted.directionId,wanted.revisionId);else if(new URLSearchParams(location.search).get('view')==='reading')await readWork();else if(!nav.data.objects.length)nav.showEmpty('这部作品或当前范围还没有文档。请在 Codex 中明确创作要求，由受信作品入口保存后重新读取。',[['/overview','返回作品总览'],['/av','查看镜头与方案入口']]);controls();},
  onReenter:async()=>{projects=navigation.projects;activeProject=projects.find(p=>p.project.projectId===navigation.context.projectId);controls();message('已以原成员重新进入；未确认输入与请求保持，请继续保存或重试。');},
  onExpire:()=>{if($('review-dialog').open)$('review-dialog').close();message('成员访问已撤销或连接已断开。请保留未确认正文，并使用上方原成员链接重新进入。',true);}
});
navigation.registerActions({edit:['#editor','#save','#save-draft','#fork'],organize:['#organize-document','[data-order]'],approveRevision:['#approve'],adoptRevision:['#adopt'],controlAgent:['#agent-default','#agent-authorize','#agent-takeover','#agent-pause','#agent-cancel','#agent-narrow','#agent-delegate'],executeAgent:['#agent-start','[data-agent-recover]']});
await navigation.start();
