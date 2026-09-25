const $=id=>document.getElementById(id);
const purposes={reference:'资料',intent:'创作意图',setting:'设定',outline:'大纲',script:'剧本',unspecified:'用途未分类'};
const actions={approveRevision:'批准',adoptRevision:'采用',setLock:'锁定变更'};
const errors={ACTION_NOT_ALLOWED:'当前成员未获此动作的许可。',SESSION_MEMBER_MISMATCH:'此浏览器已经连接另一成员。请在独立浏览器配置中打开自己的地址。',DRAFT_CONFLICT:'草稿已变化，本次未覆盖。请复制本页内容，重新读取后核对。',DRAFT_UNCHANGED:'正文与起点版本相同，无需重复留存。',INVALID_DRAFT:'草稿不能超过 512 KiB。',DRAFT_BASE_CONFLICT:'编辑起点已变化，请保留本页内容并重新核对。',VERSION_CONFLICT:'组织事实已变化，本次未修改。请重新读取后核对。',EPISODE_POSITION_CONFLICT:'该位置已被其他分集占用，本次未修改任何分集。请指定空闲位置。',FORBIDDEN:'会话不可用，请从本机启动器给出的地址重新进入。',SESSION_EXPIRED:'成员会话已过期。请先复制未保存内容，再重启本机工作区。',HEAD_CONFLICT:'候选已变化，本次没有保存。请复制编辑内容后重新读取，再核对。',REVIEW_CHANGED:'审阅期间事实发生变化，没有记录决定。请重新读取并审阅。',SELECTION_CONFLICT:'正式采用状态已变化，请重新读取并审阅。',SELECTION_LOCKED:'当前采用已锁定，本工作区不能解锁。',REVISION_NOT_APPROVED:'请先审阅并批准这份准确修订，再采用。',STALE_INPUTS:'这份修订的输入已过时；本工作区不提供保留旧基线审批。',REVIEW_DECLINED:'已取消；未记录批准或采用。',INVALID_CONTENT:'正文不能为空，且不能超过 512 KiB。',REVIEW_NOT_PENDING:'确认已过期或已处理，请重新审阅。'};
let overview=null,pendingOrganization=null,directionId=null,draftFlight=null,draftTimer=null,pendingDraft=null,pendingDirection=null;
const direction=()=>snapshot?.directions.find(d=>d.branchId===directionId);
const versionDirty=()=>snapshot&&$('editor').value!==(snapshot.revisions.find(r=>r.revisionId===direction()?.head)?.content.text??'');
let projects=[],activeProject=null,snapshot=null,baseText='',busy=false,pendingSave=null,review=null;
const dirty=()=>snapshot&&$('editor').value!==baseText;
function message(text,error=false){$('message').textContent=text;$('message').classList.toggle('error',error);}
function controls(){
  for(const el of document.querySelectorAll('button,select')) el.disabled=busy||!!pendingSave||!!pendingOrganization||!!draftFlight||!!pendingDraft||!!pendingDirection;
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
  }
  $('dirty').textContent=draftFlight?'正在保存草稿…':dirty()?'草稿尚未保存':versionDirty()?'草稿已保存 · 尚未留存版本':'草稿已保存 · 与留存版本一致';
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
async function run(fn){if(busy)return;busy=true;controls();try{await fn();}catch(e){message(e.message,true);}finally{busy=false;controls();}}
function canLeave(){return !pendingDraft&&!pendingSave&&!pendingDirection&&(!dirty()||window.confirm('草稿尚未保存到本机。离开会丢弃未确认保存的输入，是否继续？'));}
function card(text,detail,handler,active=false){const b=document.createElement('button');b.className='card';b.setAttribute('aria-pressed',String(active));const strong=document.createElement('strong'),small=document.createElement('small');strong.textContent=text;small.textContent=detail;b.append(strong,small);b.onclick=()=>run(handler);return b;}
function route(objectId){const q=new URLSearchParams({project:activeProject.project.projectId});if(objectId){q.set('document',objectId);if(directionId)q.set('direction',directionId);}history.replaceState(null,'','/?'+q);}
async function openProject(projectId){
  const p=projects.find(x=>x.project.projectId===projectId);if(!p)throw Error('当前成员没有此作品的工作区权限。');
  const data=await api('overview',{projectId});overview=data;activeProject=p;snapshot=null;pendingSave=null;pendingOrganization=null;
  $('editor-panel').hidden=true;$('documents-panel').hidden=false;$('project-title').textContent=p.project.name;
  $('member').textContent=`当前成员：${p.member.name} · ${p.member.actorId}`;
  $('project-context').textContent=`工作线：${p.branch.name} · ${data.episodes.length?data.episodes.length+' 个分集':'作品级创作，无分集'} · ${p.project.projectId}`;
  $('reading-panel').hidden=true;$('find-document').value='';renderDirectory();renderEpisodes();
  route();message('选择创作文档开始。');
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
  controls();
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
function renderDocument(data){
  snapshot=data;renderConflicts(data.conflicts);const {document:d,state}=data;
  if(!data.directions.some(d=>d.branchId===directionId))directionId=data.branch.branchId;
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
  $('right-revision').value=path.head??'';renderComparison();
  $('reviews').replaceChildren();for(const d of data.reviews){const li=document.createElement('li');li.textContent=`${actions[d.action]} · 修订 ${d.revisionId} · 决定人 ${d.actorId} · ${d.reason} · 决定 ${d.decisionId}`;li.dataset.decision=d.decisionId;$('reviews').append(li);}
  if(!data.reviews.length)$('reviews').textContent='尚无人审决定。';route(d.objectId);
}
async function openDocument(objectId,requestedDirection=null){
  clearTimeout(draftTimer);pendingDraft=null;directionId=requestedDirection??(snapshot?.document.objectId===objectId?directionId:null);
  const data=await api('document',{projectId:activeProject.project.projectId,objectId});pendingSave=null;renderDocument(data);$('editor-panel').scrollIntoView({block:'start'});message('已读取持久化事实。保存与正式采用是不同操作。');
}

function renderDirectory(){
  const query=$('find-document').value.trim().toLowerCase();$('documents').replaceChildren();
  for(const purpose of Object.keys(purposes)){
    const docs=overview.documents.filter(d=>d.purpose===purpose&&`${d.name} ${d.objectId} ${purposes[d.purpose]}`.toLowerCase().includes(query));
    if(!docs.length)continue;
    const group=document.createElement('div');group.className='purpose-group';
    const heading=document.createElement('h4');heading.textContent=`${purposes[purpose]} · ${docs.length}`;group.append(heading);
    for(const d of docs){const ep=overview.episodes.find(e=>e.objectId===d.episodeId);const b=card(d.name,`${purposes[d.purpose]} · ${ep?ep.name:'作品级文档'} · ${d.objectId}`,async()=>{if(canLeave())await openDocument(d.objectId);});b.dataset.document=d.objectId;group.append(b);}
    $('documents').append(group);
  }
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
  try{await api(pending.path,pending.payload);}catch(e){if(!e.network)pendingOrganization=null;throw e;}
  pendingOrganization=null;await openProject(activeProject.project.projectId);
  if(pending.documentId)await openDocument(pending.documentId);
  message(`已保存：${pending.description}。仅目标对象组织元数据改变；其他文档、分集和所有修订保持原样。`);
}
function renderEpisodes(){
  $('episodes-panel').hidden=!overview.episodes.length;$('episodes').replaceChildren();
  for(const e of overview.episodes){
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
  for(const g of data.groups){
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
      try{result=await api('draft',p);}catch(e){if(!e.network)pendingDraft=null;throw e;}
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
  let result;try{result=await api('direction',pendingDirection);}catch(e){if(!e.network)pendingDirection=null;throw e;}
  pendingDirection=null;await openDocument(result.objectId,result.branchId);message('已从指定历史版本开始新写法；原写法和正式采用保持不变。');
});
$('refresh').onclick=()=>run(async()=>{if(!canLeave())return;const id=snapshot?.document.objectId,path=directionId;await openProject(activeProject.project.projectId);if(id)await openDocument(id,path);});
$('save').onclick=()=>run(async()=>{
  if(!pendingSave){await flushDraft();pendingSave={projectId:snapshot.project.projectId,objectId:snapshot.document.objectId,commandId:crypto.randomUUID(),branchId:directionId,expectedDraftVersion:direction().draft.version};}
  let result;try{result=await api('save-version',pendingSave);}catch(e){if(!e.network)pendingSave=null;throw e;}
  pendingSave=null;await openDocument(result.objectId);message(`已保存版本 ${result.revisionId}。正式采用未改变。`);
});
for(const side of ['left','right'])$(side+'-revision').onchange=renderComparison;
async function beginReview(action){
  if(dirty())throw Error('请先保存或放弃未保存编辑；审阅只针对持久化修订。');
  review=await api('review',{projectId:snapshot.project.projectId,objectId:snapshot.document.objectId,revisionId:$('right-revision').value,expectedSelection:snapshot.state.selectionVersion,reason:$('reason').value,action});
  const v=review.view;$('review-title').textContent=`明确${actions[v.action]}指定修订`;
  $('review-summary').textContent=`${snapshot.project.name} / ${snapshot.document.name} · ${v.member.name}（${v.member.actorId}）\n目标修订：${v.target.revisionId}\n当前正式采用：${v.current.selection??'无'} · 理由：${v.reason}`;
  $('review-text').textContent=v.target.content.text;$('review-facts').textContent=JSON.stringify(v,null,2);$('challenge').textContent=review.challenge;$('answer').value='';$('review-dialog').showModal();$('answer').focus();
}
$('approve').onclick=()=>run(()=>beginReview('approveRevision'));$('adopt').onclick=()=>run(()=>beginReview('adoptRevision'));
async function finishReview(answer){
  const current=review,left=$('left-revision').value;review=null;$('review-dialog').close();
  const result=await api('confirm',{reviewId:current.reviewId,answer});
  await openDocument(snapshot.document.objectId);
  $('left-revision').value=left;$('right-revision').value=current.view.target.revisionId;renderComparison();
  message(`已记录${actions[current.view.action]}决定；成员 ${result.actorId}，决定 ${result.decisionId}。`);
}
$('confirm').onclick=()=>run(()=>finishReview($('answer').value));$('cancel').onclick=()=>run(()=>finishReview(''));
$('review-dialog').addEventListener('cancel',event=>{event.preventDefault();if(review)run(()=>finishReview(''));});
addEventListener('beforeunload',event=>{if(dirty()){event.preventDefault();event.returnValue='';}});
addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
await run(async()=>{
  const key=location.hash.slice(1),params=new URLSearchParams(location.search);if(key){history.replaceState(null,'',location.pathname+location.search);await api('connect',{key});}
  projects=await api('projects',{});$('projects').replaceChildren();
  for(const p of projects){const b=card(p.project.name,`成员 ${p.member.name} · 工作线 ${p.branch.name}`,async()=>{if(canLeave())await openProject(p.project.projectId);});b.dataset.project=p.project.projectId;$('projects').append(b);}
  $('member').textContent=`已识别成员：${projects[0].member.name}`;message('选择作品，进入创作内容。');
  if(params.has('project')){await openProject(params.get('project'));if(params.has('document'))await openDocument(params.get('document'),params.get('direction'));else if(params.get('view')==='reading')await readWork();}
});
