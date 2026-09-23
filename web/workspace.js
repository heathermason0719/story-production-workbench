const $=id=>document.getElementById(id);
const purposes={reference:'资料',intent:'创作意图',setting:'设定',outline:'大纲',script:'剧本',unspecified:'用途未分类'};
const actions={approveRevision:'批准',adoptRevision:'采用',setLock:'锁定变更'};
const errors={FORBIDDEN:'会话不可用，请从本机启动器给出的地址重新进入。',SESSION_EXPIRED:'成员会话已过期。请先复制未保存内容，再重启本机工作区。',HEAD_CONFLICT:'候选已变化，本次没有保存。请复制编辑内容后重新读取，再核对。',REVIEW_CHANGED:'审阅期间事实发生变化，没有记录决定。请重新读取并审阅。',SELECTION_CONFLICT:'正式采用状态已变化，请重新读取并审阅。',SELECTION_LOCKED:'当前采用已锁定，本工作区不能解锁。',REVISION_NOT_APPROVED:'请先审阅并批准这份准确修订，再采用。',STALE_INPUTS:'这份修订的输入已过时；本工作区不提供保留旧基线审批。',REVIEW_DECLINED:'已取消；未记录批准或采用。',INVALID_CONTENT:'正文不能为空，且不能超过 512 KiB。',REVIEW_NOT_PENDING:'确认已过期或已处理，请重新审阅。'};
let projects=[],activeProject=null,snapshot=null,baseText='',busy=false,pendingSave=null,review=null;
const dirty=()=>snapshot&&$('editor').value!==baseText;
function message(text,error=false){$('message').textContent=text;$('message').classList.toggle('error',error);}
function controls(){
  for(const el of document.querySelectorAll('button,select')) el.disabled=busy;
  $('save').disabled=busy||!snapshot||(!dirty()&&!pendingSave);
  $('save').textContent=pendingSave?'重试同一次保存':'保存为新候选';
  $('editor').disabled=busy||!!pendingSave;
  for(const key of ['approve','adopt']) $(key).disabled=busy||dirty()||!$('right-revision').value;
  $('dirty').textContent=dirty()?'有未保存编辑':'已与保存基线一致';
}
async function api(path,payload){
  let response;
  try {response=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});}catch{throw Object.assign(new Error('连接中断。请保持本页内容；保存可重试同一请求。'),{network:true});}
  const body=await response.json();if(!body.ok) throw Object.assign(new Error(errors[body.error.code]??body.error.code),{code:body.error.code});return body.result;
}
async function run(fn){if(busy)return;busy=true;controls();try{await fn();}catch(e){message(e.message,true);}finally{busy=false;controls();}}
function canLeave(){return !dirty()||window.confirm('当前编辑尚未保存。离开会丢弃本页编辑，是否继续？');}
function card(text,detail,handler,active=false){const b=document.createElement('button');b.className='card';b.setAttribute('aria-pressed',String(active));const strong=document.createElement('strong'),small=document.createElement('small');strong.textContent=text;small.textContent=detail;b.append(strong,small);b.onclick=()=>run(handler);return b;}
function route(objectId){const q=new URLSearchParams({project:activeProject.project.projectId});if(objectId)q.set('document',objectId);history.replaceState(null,'','/?'+q);}
async function openProject(projectId){
  const p=projects.find(x=>x.project.projectId===projectId);if(!p)throw Error('当前成员没有此作品的工作区权限。');
  const data=await api('documents',{projectId});activeProject=p;snapshot=null;pendingSave=null;
  $('editor-panel').hidden=true;$('documents-panel').hidden=false;$('project-title').textContent=p.project.name;
  $('member').textContent=`当前成员：${p.member.name} · ${p.member.actorId}`;
  $('project-context').textContent=`工作线：${p.branch.name} · ${data.episodes.length?data.episodes.length+' 个分集':'作品级创作，无分集'} · ${p.project.projectId}`;
  const episodes=new Map(data.episodes.map(e=>[e.objectId,e]));$('documents').replaceChildren();
  for(const d of data.documents){const ep=episodes.get(d.episodeId);const b=card(d.name,`${purposes[d.purpose]} · ${ep?ep.name:'作品级文档'}`,async()=>{if(canLeave())await openDocument(d.objectId);});b.dataset.document=d.objectId;$('documents').append(b);}
  if(!data.documents.length)$('documents').textContent='此作品尚无创作文档。请通过已有领域入口建立文档。';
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
function renderDocument(data){
  snapshot=data;const {document:d,state}=data;
  $('editor-panel').hidden=false;$('document-title').textContent=d.name;
  $('document-context').textContent=`${purposes[d.purpose]} · ${data.episode?data.episode.name:'作品级文档，无需分集'} · ${data.branch.name}`;
  $('selection').textContent=state.selection??'尚未正式采用';$('head').textContent=state.head??'尚无候选';
  $('state-note').textContent=`采用状态：${state.status} · ${state.locked?'已锁定':'未锁定'}。编辑区显示最新候选，与正式采用分别保存。`;
  baseText=data.revisions.find(r=>r.revisionId===state.head)?.content.text??'';$('editor').value=baseText;
  for(const side of ['left','right']){
    $(side+'-revision').replaceChildren();for(const r of data.revisions){const opt=document.createElement('option');opt.value=r.revisionId;opt.textContent=`${r.revisionId}${r.revisionId===state.selection?' · 正式采用':''}${r.revisionId===state.head?' · 最新候选':''}`;$(side+'-revision').append(opt);}
  }
  $('left-revision').value=state.selection??data.revisions.find(r=>r.revisionId!==state.head)?.revisionId??state.head??'';
  $('right-revision').value=state.head??'';renderComparison();
  $('reviews').replaceChildren();for(const d of data.reviews){const li=document.createElement('li');li.textContent=`${actions[d.action]} · 修订 ${d.revisionId} · 决定人 ${d.actorId} · ${d.reason} · 决定 ${d.decisionId}`;li.dataset.decision=d.decisionId;$('reviews').append(li);}
  if(!data.reviews.length)$('reviews').textContent='尚无人审决定。';route(d.objectId);
}
async function openDocument(objectId){
  const data=await api('document',{projectId:activeProject.project.projectId,objectId});pendingSave=null;renderDocument(data);message('已读取持久化事实。保存与正式采用是不同操作。');
}
$('editor').oninput=controls;
$('refresh').onclick=()=>run(async()=>{if(!canLeave())return;const id=snapshot?.document.objectId;await openProject(activeProject.project.projectId);if(id)await openDocument(id);});
$('save').onclick=()=>run(async()=>{
  pendingSave??={projectId:snapshot.project.projectId,objectId:snapshot.document.objectId,commandId:crypto.randomUUID(),expectedHead:snapshot.state.head,text:$('editor').value};
  let result;try{result=await api('save',pendingSave);}catch(e){if(!e.network)pendingSave=null;throw e;}
  pendingSave=null;await openDocument(result.objectId);message(`已保存新候选 ${result.revisionId}。正式采用未改变。`);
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
  if(params.has('project')){await openProject(params.get('project'));if(params.has('document'))await openDocument(params.get('document'));}
});
