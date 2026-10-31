import {readLocation} from './navigation-state.js';
import {versionName} from './studio-presentation.js';
import {createWritingAdapter} from './writing-api.js';
import {createWritingClient,uncertain} from './writing-client.js';

const api=createWritingAdapter(),$=id=>document.getElementById(id),uid=()=>crypto.randomUUID();
const purposes={intent:'创作意图',outline:'大纲',setting:'人物 / 设定',script:'剧本 / 台词 / 文字分镜',reference:'文字资料',unspecified:'文稿'};
const reviewLabels={approveRevision:'批准这稿',adoptRevision:'正式采用',rejectRevision:'暂不使用'};
const errors={WRITING_CATALOG_UNVERIFIED:'CLI 返回的目录无法与账号目录核对，请刷新后重试。',WRITING_CATALOG_UNAVAILABLE:'暂时无法读取该账号的模型目录，请刷新后重试。',WRITING_CATALOG_TIMEOUT:'读取模型目录超时，请刷新后重试。',WRITING_RESULT_MUST_BE_RECONCILED:'原任务已有执行记录，请先核对结果，不另发同一次创作。',WRITING_CONFIGURATION_REQUIRED:'请先选择 Codex 账号、模型和推理档位。',WRITING_ACCOUNT_CHANGED:'该账号身份已经变化。请刷新目录并明确选择有效账号；原任务不会改绑。',WRITING_CLI_CHANGED:'原任务的 CLI 或工具宿主已变化，无法按原配置启动。请刷新目录后明确发起新任务。',WRITING_MODEL_CONFIGURATION_UNAVAILABLE:'所选模型或档位当前不可用，请刷新目录并重新选择。',WRITING_LEGACY_TASK_REQUIRES_NEW_AUTHORIZATION:'这是旧版固定配置的未启动任务。请核对历史，并以新选择明确发起新的创作。',WRITING_CLIENT_IDENTITY_MISMATCH:'CLI 启动身份与任务授权不一致，已拒绝工具访问。',SESSION_EXPIRED:'成员访问已失效。请双击「开始写作」重新进入，本页未确认文字仍保留。',INVALID_MEMBER_SESSION:'请从「开始写作」重新进入。',FORBIDDEN:'连接已失效，请从「开始写作」重新进入。',HEAD_CONFLICT:'共同版本已经变化；你的正文已保留。可从准确版本另写，或重新读取后核对。',DRAFT_CONFLICT:'另一页面更新了这份草稿。冲突全文已保留，请重新读取并核对。',DRAFT_BASE_CONFLICT:'草稿基线已经变化，正文已保留，请重新读取并核对。',CONTROL_NOT_CURRENT:'委派已变化，原入口不能继续。请读取当前版本后重新委派。',CONTROL_CONFLICT:'创作控制已变化，请重新读取后再决定。',REDELEGATION_START_REQUIRED:'重新委派需要准确的已保存起点；请先保存自己的版本，再交给 Codex。',STALE_EXECUTION_INPUT:'文稿已经有了新版本，请重新读取再委派。',STALE_INPUTS:'这稿的来源已变化。请核对来源，或明确保留当时的输入版本。',REVISION_NOT_APPROVED:'请先批准所选的准确版本，再正式采用。',APPROVAL_REQUIRED:'请先批准所选的准确版本。',DRAFT_UNCHANGED:'草稿与已保存版本相同，无需重复留存。',ACTION_NOT_ALLOWED:'当前成员没有这个操作的权限。',WRITING_RUNTIME_NOT_CONFIGURED:'此入口尚未配置真实 Codex。',REVIEW_NOT_PENDING:'原确认已失效。请先核对决定记录；未落账的决定需要重新确认。',REVIEW_ALREADY_APPLIED:'这次人审已落账，请核对原决定。',WRITING_START_LIMIT:'本轮获准的启动次数已用完。'};
let session,projects=[],project,directory={documents:[],episodes:[]},documentData,directionId,baseText='',draftBase=null,draftVersion=0;
let renderedConfiguration=null;
let writingState,review,activeRunId,dirty=false,busy=false,saving=null,timer,needsReload=false,materialData=[];
const invoke=(method,input={})=>api.invoke(method,input),scope=()=>({projectId:project.project.projectId,objectId:documentData.document.objectId});
let sharedClient;
function client(){const actorId=session?.actorId??'unknown';if(sharedClient?.actorId!==actorId)sharedClient=createWritingClient({actorId,storage:localStorage,invoke,onStorageError:()=>message('浏览器暂时不能保留未确认输入，请用「下载本页文字」自行保存。',true)});return sharedClient;}
const draftKey=()=>`draft/${project.project.projectId}/${documentData.document.objectId}/${directionId}`;
function get(part){return client().get(part);}
function put(part,value){client().put(part,value);}
function message(text,bad=false){$('notice').textContent=text;$('notice').classList.toggle('error',bad);}
function error(e){const code=e.code??e.message,text=errors[code]??(e.network?e.message:'操作未完成：'+code);message(text,true);const dialog=document.querySelector('dialog[open] .dialog-error');if(dialog)dialog.textContent=text;if(['SESSION_EXPIRED','INVALID_MEMBER_SESSION','FORBIDDEN'].includes(code))$('expired').hidden=false;}
function option(select,value,label){const o=document.createElement('option');o.value=value;o.textContent=label;select.append(o);}
function node(tag,text,className){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(className)e.className=className;return e;}
function controls(){
  const actions=project?.actions??[],has=!!documentData;
  for(const id of ['project-select','direction','refresh-document'])$(id).disabled=busy;
  for(const button of $('document-list').querySelectorAll('[data-document]'))button.disabled=busy;
  for(const id of ['new-project','begin-project'])$(id).disabled=busy||!session?.canCreateProject;
  for(const id of ['new-document','new-episode'])$(id).disabled=busy||!project||!actions.includes('createWriting');
  for(const id of ['save-draft','retain-version','fork-version'])$(id).disabled=busy||!has||!actions.includes('edit');
  $('editor').readOnly=!actions.includes('edit');
  for(const [id,action]of [['approve-version','approveRevision'],['adopt-version','adoptRevision'],['reject-version','approveRevision']])$(id).disabled=busy||!$('right-revision').value||!actions.includes(action);
  $('discard-writing-request').disabled=busy;
  for(const id of ['codex-account','codex-model','codex-effort','refresh-codex'])$(id).disabled=busy||!has||!actions.includes('controlAgent')||!actions.includes('executeAgent');
  const home=has&&directionId===documentData.branch.branchId;
  $('start-writing').disabled=busy||!home||!writingState?.enabled||!actions.includes('controlAgent')||!actions.includes('executeAgent')||!!writingState?.activeRunIds?.length||!!writingState?.accounts&&!configurationChoice();
  $('takeover-writing').disabled=busy||!home||!actions.includes('controlAgent');
}
async function run(fn){if(busy)return;busy=true;controls();try{await fn();}catch(e){error(e);}finally{busy=false;controls();}}
function persistBuffer(){if(!documentData)return;put(draftKey(),{text:$('editor').value,baseRevisionId:draftBase,expectedDraftVersion:draftVersion,scroll:$('editor').scrollTop});}
function setDraftStatus(){
  $('save-state').textContent=needsReload?'冲突正文已保留':dirty||get('request/'+draftKey())?'本页有未确认输入':'草稿已在本机保存';
  $('save-state').classList.toggle('warning',dirty||needsReload);$('word-count').textContent=Array.from($('editor').value).length.toLocaleString()+' 字符';
}
function rememberLocation(){if(!documentData)return;put('location',{projectId:project.project.projectId,objectId:documentData.document.objectId,directionId,rightRevision:$('right-revision').value,leftRevision:$('left-revision').value,compare:!$('compare-pane').hidden,scroll:$('editor').scrollTop});}
const operation=(name,method,input)=>client().operation(name,method,input);
async function saveDraft(){
  clearTimeout(timer);if(saving)return saving;if(!documentData||needsReload||(!dirty&&!get('request/'+draftKey())))return;
  saving=(async()=>{
    while(dirty||get('request/'+draftKey())){
      const name=draftKey(),pending=get('request/'+name),text=pending?.input.text??$('editor').value;
      const p={...scope(),commandId:uid(),branchId:directionId,baseRevisionId:draftBase,expectedDraftVersion:draftVersion,text};
      try{
        $('save-state').textContent='正在保存草稿…';const result=await operation(name,'saveDraft',p);
        draftBase=result.baseRevisionId;draftVersion=result.version;baseText=text;dirty=$('editor').value!==baseText;
        if(dirty)persistBuffer();else put(name,null);setDraftStatus();
      }catch(e){if(!e.network&&!['SESSION_EXPIRED','FORBIDDEN','INVALID_MEMBER_SESSION'].includes(e.code))needsReload=true;persistBuffer();setDraftStatus();throw e;}
    }
  })();try{await saving;}finally{saving=null;}
}
async function flushBeforeLeave(){rememberLocation();if(dirty||get('request/'+draftKey()))await saveDraft();if(needsReload)throw Object.assign(Error('HEAD_CONFLICT'),{code:'HEAD_CONFLICT'});}
async function loadProjects(preferred){
  projects=await invoke('listProjects');$('project-select').replaceChildren();option($('project-select'),'','选择作品');
  for(const p of projects)option($('project-select'),p.project.projectId,p.project.name);
  if(preferred&&projects.some(p=>p.project.projectId===preferred))await openProject(preferred);
  controls();
}
async function openProject(id){
  project=projects.find(p=>p.project.projectId===id);if(!project)return;
  $('project-select').value=id;directory=await invoke('listDocuments',{projectId:id});documentData=null;writingState=null;directionId=null;dirty=false;needsReload=false;materialData=[];$('writing-materials').replaceChildren();activeRunId=null;
  $('editor-panel').hidden=true;$('welcome').hidden=false;$('member').textContent=project.member.name+' · 本机成员';renderDirectory();controls();
}
function renderDirectory(){
  const search=$('find-document').value.trim().toLowerCase();$('document-list').replaceChildren();
  for(const d of directory.documents.filter(d=>(d.name+' '+(purposes[d.purpose]??'')).toLowerCase().includes(search))){
    const b=node('button',undefined,'document-card');b.disabled=busy;b.dataset.document=d.objectId;b.setAttribute('aria-current',String(documentData?.document.objectId===d.objectId));
    b.append(node('strong',d.name),node('small',(directory.episodes.find(e=>e.objectId===d.episodeId)?.name??'作品级')+' · '+(purposes[d.purpose]??'文稿')));
    b.onclick=()=>run(async()=>{if(documentData)await flushBeforeLeave();await loadDocument(d.objectId);});$('document-list').append(b);
  }
}
function revisionLabel(r){return (r.revisionId===documentData.state.selection?'已采用 · ':'')+versionName(r);}
async function loadDocument(id,{direction=null,revision=null,restore=false}={}){
  clearTimeout(timer);documentData=await invoke('readDocument',{projectId:project.project.projectId,objectId:id});
  directionId=direction??(documentData.directions.some(d=>d.branchId===directionId)?directionId:documentData.branch.branchId);
  const path=documentData.directions.find(d=>d.branchId===directionId);if(!path)throw Error('DIRECTION_NOT_FOUND');
  const previous=get('location'),buffer=get(draftKey());
  baseText=path.draft?.text??documentData.revisions.find(r=>r.revisionId===path.head)?.content.text??'';
  draftBase=buffer?buffer.baseRevisionId:(path.draft?path.draft.baseRevisionId:path.head);draftVersion=buffer?.expectedDraftVersion??path.draft?.version??0;
  $('editor').value=buffer?.text??baseText;dirty=$('editor').value!==baseText;needsReload=false;
  $('writing-instruction').value=get('instruction/'+project.project.projectId+'/'+id)??'';
  $('editor-panel').hidden=false;$('welcome').hidden=true;$('document-title').textContent=documentData.document.name;
  $('document-scope').textContent=project.project.name+' / '+(documentData.episode?.name??'作品级')+' / '+(purposes[documentData.document.purpose]??'文稿');
  $('direction').replaceChildren();for(const d of documentData.directions)option($('direction'),d.branchId,d.name);$('direction').value=directionId;
  $('selection-state').textContent=documentData.state.selection?'已有正式采用版本':'尚未正式采用';
  $('draft-note').textContent=path.draft&&path.draft.baseRevisionId!==path.head?'共同版本已有新稿；你的草稿仍在原基线上。可在比较页从新稿另写，或保留当前文字后核对。':'编辑会自动保存草稿；「保存版本」留下历史，正式采用由你另作决定。';
  for(const side of ['left','right']){$(side+'-revision').replaceChildren();for(const r of documentData.revisions)option($(side+'-revision'),r.revisionId,revisionLabel(r));}
  const saved=restore&&previous?.objectId===id?previous:null;
  $('right-revision').value=revision??saved?.rightRevision??path.head??'';
  $('left-revision').value=saved?.leftRevision??documentData.state.selection??documentData.revisions.find(r=>r.revisionId!==$('right-revision').value)?.revisionId??path.head??'';
  if(!documentData.revisions.some(r=>r.revisionId===$('right-revision').value))$('right-revision').value=path.head??'';
  renderComparison();renderConflicts();renderDirectory();setDraftStatus();showPane(saved?.compare?'compare':'write');
  $('editor').scrollTop=buffer?.scroll??saved?.scroll??0;
  await Promise.all([loadMaterials(),refreshWriting()]);await checkReviewOutcome();controls();rememberLocation();
}
function renderComparison(){
  const left=documentData.revisions.find(r=>r.revisionId===$('left-revision').value),right=documentData.revisions.find(r=>r.revisionId===$('right-revision').value);
  for(const [side,r,other]of [['left',left,right],['right',right,left]]){
    $(side+'-content').replaceChildren();const lines=other?.content.text.split('\n')??[];
    for(const [i,line]of (r?.content.text.split('\n')??[]).entries())$(side+'-content').append(node('span',line||' ',line!==lines[i]?'line different':'line'));
  }
  $('provenance').replaceChildren();if(right){$('provenance').append(node('p','准确版本 '+right.revisionId),node('p','作者：'+(right.author.name??right.author.kind)));
    for(const source of right.inputs)$('provenance').append(node('p',(directory.documents.find(d=>d.objectId===source.objectId)?.name??'来源文稿')+' · '+source.revisionId+' · '+source.role));
    if(!right.inputs.length)$('provenance').append(node('p','这稿没有上游文字引用。'));
  }
  $('reviews').replaceChildren();for(const r of documentData.reviews){const li=node('li',(reviewLabels[r.action]??r.action)+' · '+versionName(documentData.revisions.find(v=>v.revisionId===r.revisionId))+' · '+r.reason);li.dataset.decision=r.decisionId;$('reviews').append(li);}
  if(!documentData.reviews.length)$('reviews').append(node('li','尚无人审决定。'));controls();rememberLocation();
}
function renderConflicts(){
  $('conflicts-section').hidden=!documentData.conflicts.length;$('conflicts').replaceChildren();
  for(const c of documentData.conflicts){const d=node('details');d.dataset.conflict=c.recoveryId;d.append(node('summary','已保留的冲突 · '+c.code),node('pre',c.text,'reading'));
    const sourceRevisionId=c.baseRevisionId??c.observedHead;if(sourceRevisionId){const b=node('button','用这段正文另写');b.onclick=()=>run(async()=>{if(dirty)persistBuffer();const r=await operation('conflict-fork/'+c.recoveryId,'forkFromRevision',{...scope(),commandId:uid(),sourceRevisionId,name:'从冲突正文另写'});await loadDocument(documentData.document.objectId,{direction:r.branchId});$('editor').value=c.text;dirty=$('editor').value!==baseText;persistBuffer();setDraftStatus();showPane('write');await saveDraft();message('冲突正文已另存为新写法的草稿，原稿保留。');});d.append(b);}$('conflicts').append(d);}
}
function showPane(which){$('write-pane').hidden=which!=='write';$('compare-pane').hidden=which!=='compare';for(const id of ['write','compare'])$('tab-'+id).setAttribute('aria-selected',String(id===which));rememberLocation();}
async function loadMaterials(){
  const old=new Map([...$('writing-materials').querySelectorAll('input')].map(e=>[e.value,e.checked]));
  materialData=await Promise.all(directory.documents.map(d=>invoke('readDocument',{projectId:project.project.projectId,objectId:d.objectId})));
  $('writing-materials').replaceChildren();
  for(const d of materialData.filter(d=>d.revisions.length)){
    const label=node('label',undefined,'material-row'),check=node('input');check.type='checkbox';check.value=d.document.objectId;
    check.checked=d.document.objectId===documentData.document.objectId||old.get(check.value)===true||(!old.size&&d.document.purpose==='intent');
    const select=node('select');select.dataset.material=d.document.objectId;select.setAttribute('aria-label',d.document.name+'的材料版本');
    for(const r of d.revisions)option(select,r.revisionId,(r.revisionId===d.state.selection?'已采用':'探索输入')+' · '+versionName(r));
    select.value=d.state.head??d.state.selection;label.append(check,node('span',d.document.name),select);$('writing-materials').append(label);
  }
}
function configurationChoice(){
  const account=writingState?.accounts?.find(a=>a.id===$('codex-account').value&&a.available),model=account?.models.find(m=>m.model===$('codex-model').value),reasoningEffort=$('codex-effort').value;
  if(!model?.efforts.some(e=>e.value===reasoningEffort))return null;
  return {accountId:account.id,accountHash:account.accountHash,cliVersion:account.cliVersion,executableHash:account.executableHash,codeModeHostHash:account.codeModeHostHash,model:model.model,reasoningEffort};
}
function renderConfiguration(){
  const accounts=writingState?.accounts;$('codex-configuration').hidden=!accounts;if(!accounts)return;
  const signature=JSON.stringify(accounts);if(renderedConfiguration===signature)return;renderedConfiguration=signature;
  const saved=get('codex-selection');$('codex-account').replaceChildren();option($('codex-account'),'','请选择账号');
  for(const a of accounts){option($('codex-account'),a.id,a.label+(a.available?' · '+a.accountHash.slice(0,10)+' · CLI '+a.cliVersion:' · 不可用（'+a.error+'）'));$('codex-account').lastElementChild.disabled=!a.available;}
  const a=accounts.find(a=>a.available&&a.id===saved?.accountId&&a.accountHash===saved.accountHash&&a.cliVersion===saved.cliVersion&&a.executableHash===saved.executableHash&&a.codeModeHostHash===saved.codeModeHostHash);
  $('codex-account').value=a?.id??'';renderModels(saved);
  if(saved&&!configurationChoice())$('configuration-note').textContent='上次选择的配置已变化，请明确重新选择。已有任务保留原配置。';
}
function renderModels(saved){
  const a=writingState?.accounts?.find(a=>a.id===$('codex-account').value&&a.available);$('codex-model').replaceChildren();option($('codex-model'),'','请选择模型');
  for(const m of a?.models??[])option($('codex-model'),m.model,m.label);
  $('codex-model').value=saved?.model??'';renderEfforts(saved?.reasoningEffort);
}
function renderEfforts(selected){
  const a=writingState?.accounts?.find(a=>a.id===$('codex-account').value),m=a?.models?.find(m=>m.model===$('codex-model').value);$('codex-effort').replaceChildren();
  for(const e of m?.efforts??[])option($('codex-effort'),e.value,e.value);
  $('codex-effort').value=selected??m?.defaultEffort??'';
}
function rememberConfiguration(){
  const choice=configurationChoice();put('codex-selection',choice);$('configuration-note').textContent=choice?'下次创作：'+choice.model+' / '+choice.reasoningEffort+'。已有任务保留原账号与配置。':'请完成账号、模型和档位选择。';controls();
}
async function refreshWriting(){
  if(!documentData)return;const current=scope(),state=await invoke('readWritingState',current);if(current.objectId!==documentData?.document.objectId||current.projectId!==project?.project.projectId)return;
  writingState=state;renderConfiguration();$('codex-identity').textContent=state.accounts?(state.mode==='real'?'真实 Codex':'合成验收环境')+' · 选择下次创作的账号与配置':state.enabled?`${state.mode==='real'?'真实 Codex':'合成验收环境'} · ${state.executor.model} · ${state.accountLabel}`:'此入口未配置 Codex';
  const last=state.runs.find(r=>r.runId===activeRunId)??state.runs.at(-1);activeRunId=last?.runId;
  const work=last?.workItems.at(-1),attempt=work?.attempts.at(-1),status=attempt?.runtime?.status??work?.status;
  $('writing-status').textContent=!last?'创作要求和勾选材料会一起交给 Codex。':state.activeRunIds.includes(last.runId)?'Codex 正在创作，交稿会直接保留到作品中。':work?.candidateId?'交稿已进入作品，等待你阅读与决定。':status==='ready'?'任务已准备，尚未启动；可重试原创作按钮。':`本次状态：${status??last.status}。未确认结果请核对，系统不会自动重发模型。`;
  if(directionId!==documentData.branch.branchId)$('writing-status').textContent='当前是历史分叉的写法，可以人工编辑和留存。Codex 入口绑定原写法；切回「原写法」后可明确委派，不会自动改写共同主线。';
  $('show-result').hidden=!work?.candidateId&&!attempt?.runtime?.delivery;$('recover-writing').hidden=!attempt||!!work?.candidateId||state.activeRunIds.includes(last?.runId);
  $('writing-results').replaceChildren();for(const r of state.runs){const ex=r.events.find(e=>e.kind==='createExecutionRun')?.payload.basis.candidateBasis.policy.executor,c=ex?.configuration;const item=node('button','查看一次创作 · '+r.workItems.at(-1).status+(ex?' · '+(c?c.accountId+' / '+c.accountHash.slice(0,10)+' · ':'')+ex.model+' / '+(c?.reasoningEffort??'历史档位')+' · CLI '+ex.version:''),'text-button');item.dataset.run=r.runId;item.onclick=()=>run(()=>showResult(r.runId));$('writing-results').append(item);}
  const pending=get('writing/'+current.projectId+'/'+current.objectId),prepared=state.runs.find(r=>r.runId===pending?.commandId);
  $('discard-writing-request').hidden=!pending||prepared?.workItems.some(w=>w.status!=='ready'||w.attempts.length);
  controls();
}
async function showResult(runId=activeRunId){const outcome=await invoke('readWritingOutcome',{...scope(),runId}),candidate=outcome.candidates.at(-1);
  if(!candidate){const delivery=outcome.run.workItems.at(-1)?.attempts.at(-1)?.runtime?.delivery;message(delivery?'晚到正文已保留，未替换当前文稿或采用。':'尚无候选正文；原运行与授权仍可核对。');if(delivery?.output?.text){$('writing-results').append(node('pre',delivery.output.text,'reading'));$('writing-results').parentElement.open=true;}return;}
  if(candidate.revisionId){await flushBeforeLeave();await loadDocument(documentData.document.objectId,{revision:candidate.revisionId});showPane('compare');message('已定位 Codex 的准确交稿，尚未替你批准或采用。');}
  else{message('这份交稿与当前版本冲突，正文已单独保全。',true);const p=node('pre',candidate.output?.text??JSON.stringify(candidate),'reading');$('writing-results').append(p);$('writing-results').parentElement.open=true;}
}
async function startWriting(){
  if(directionId!==documentData.branch.branchId)throw Error('请切回原写法后明确委派 Codex');
  await saveDraft();await refreshWriting();const requestKey='writing/'+project.project.projectId+'/'+documentData.document.objectId;
  let pending=get(requestKey);
  if(!pending){
    const materials=[...$('writing-materials').querySelectorAll('input:checked')].map(e=>({documentId:e.value,revisionId:$('writing-materials').querySelector(`select[data-material="${e.value}"]`).value,descendants:false}));
    const instruction=$('writing-instruction').value.trim();if(!instruction)throw Error('请先写下本次创作要求');
    pending={...scope(),commandId:uid(),expectedHead:documentData.state.head,expectedControlVersion:writingState.control.version,instruction,materials,...(writingState.accounts?{selection:configurationChoice()}:{}),maxCalls:1,expiresAt:null};put(requestKey,pending);
  }
  let prepared;try{prepared=await invoke('prepareWriting',pending);}catch(e){throw e;}
  activeRunId=prepared.runId;
  try{await invoke('startWriting',{projectId:pending.projectId,objectId:pending.objectId,runId:prepared.runId});put(requestKey,null);}finally{await refreshWriting();}
}
async function discardWritingRequest(){
  const requestKey='writing/'+project.project.projectId+'/'+documentData.document.objectId,pending=get(requestKey);if(!pending)return;
  const original=await invoke('readWritingPreparation',{projectId:pending.projectId,objectId:pending.objectId,commandId:pending.commandId}),outcome=original.runId?await invoke('readWritingOutcome',{projectId:pending.projectId,objectId:pending.objectId,runId:pending.commandId}):null;
  if(outcome?.run.workItems.some(w=>w.status!=='ready'||w.attempts.length))throw Object.assign(Error('WRITING_RESULT_MUST_BE_RECONCILED'),{code:'WRITING_RESULT_MUST_BE_RECONCILED'});
  put(requestKey,null);await refreshWriting();message('原准备任务与授权仍保留，尚未启动。下次点击将按你当前的选择新建一次创作。');
}
async function checkReviewOutcome(){
  const pending=get('review');if(!pending||pending.projectId!==project.project.projectId||pending.objectId!==documentData.document.objectId)return;
  const outcome=await invoke('reviewOutcome',pending);put('review',null);message(outcome.applied?'上次的决定已落账，已核对原记录，不会重复执行。':'上次的决定未落账；如仍需要，请重新查看准确版本并确认。');
}
async function prepareReview(action){
  await flushBeforeLeave();await checkReviewOutcome();const revisionId=$('right-revision').value;if(!revisionId)return;
  const p={...scope(),revisionId,expectedSelection:documentData.state.selectionVersion,commandId:uid(),action,baseline:$('retain-inputs').checked?'retain':'current',reason:'创作者在写作间核对准确正文后'+reviewLabels[action]};
  const r=await invoke('prepareReview',p);review={...r,p};$('review-title').textContent=reviewLabels[action];
  $('review-summary').textContent=project.project.name+' / '+documentData.document.name+' · '+versionName(documentData.revisions.find(r=>r.revisionId===revisionId))+'。本次只执行「'+reviewLabels[action]+'」。';
  $('review-text').textContent=r.view.target.content.text;$('review-source-note').textContent=r.view.staleInputs.length?'来源版本已变化。本次明确保留这稿当时的准确输入。':'输入按本次准确人审视图核对。';$('review-dialog').showModal();
}
async function answerReview(accept){
  const r=review;if(!r)return;review=null;$('review-dialog').close();
  if(accept)put('review',{projectId:r.p.projectId,objectId:r.p.objectId,revisionId:r.p.revisionId,commandId:r.p.commandId});
  try{await invoke('answerReview',{reviewId:r.reviewId,answer:accept?r.challenge:''});put('review',null);if(accept){await loadDocument(r.p.objectId,{revision:r.p.revisionId});showPane('compare');message(reviewLabels[r.p.action]+'已记录。');}}
  catch(e){if(!uncertain(e))put('review',null);if(!accept&&e.code==='HUMAN_CONFIRMATION_DENIED')return;throw e;}
}
$('editor').oninput=()=>{dirty=$('editor').value!==baseText;persistBuffer();setDraftStatus();clearTimeout(timer);timer=setTimeout(()=>{if(!busy)saveDraft().catch(error);},500);};
$('editor').onscroll=()=>{rememberLocation();if(dirty)persistBuffer();};
$('writing-instruction').oninput=()=>{if(documentData)put('instruction/'+project.project.projectId+'/'+documentData.document.objectId,$('writing-instruction').value);};
$('save-draft').onclick=()=>run(saveDraft);
$('retain-version').onclick=()=>run(async()=>{await saveDraft();if(needsReload)throw Error('请先核对冲突正文');const r=await operation('retain/'+draftKey(),'retainVersion',{...scope(),commandId:uid(),branchId:directionId,expectedDraftVersion:draftVersion});await loadDocument(documentData.document.objectId,{revision:r.revisionId});message('版本已留存，尚未自动批准或采用。');});
$('refresh-document').onclick=()=>run(async()=>{if(dirty)persistBuffer();await loadDocument(documentData.document.objectId,{direction:directionId});message('已重新读取后台；本页未确认文字仍保留。');});
$('direction').onchange=()=>run(async()=>{const next=$('direction').value;await flushBeforeLeave();await loadDocument(documentData.document.objectId,{direction:next});});
$('project-select').onchange=()=>run(async()=>{const next=$('project-select').value;if(documentData)await flushBeforeLeave();await openProject(next);});
$('find-document').oninput=renderDirectory;
for(const side of ['left','right'])$(side+'-revision').onchange=renderComparison;
for(const name of ['write','compare'])$('tab-'+name).onclick=()=>showPane(name);
$('fork-version').onclick=()=>run(async()=>{await flushBeforeLeave();const r=await operation('fork/'+draftKey(),'forkFromRevision',{...scope(),commandId:uid(),sourceRevisionId:$('right-revision').value,name:'另一种写法 '+new Date().toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'})});await loadDocument(documentData.document.objectId,{direction:r.branchId});showPane('write');message('已从所选版本另开写法，旧稿与采用保留。');});
for(const [button,action]of [['approve-version','approveRevision'],['adopt-version','adoptRevision'],['reject-version','rejectRevision']])$(button).onclick=()=>run(()=>prepareReview(action));
$('confirm-review').onclick=()=>run(()=>answerReview(true));$('cancel-review').onclick=()=>run(()=>answerReview(false));
$('review-dialog').oncancel=e=>{e.preventDefault();run(()=>answerReview(false));};
$('start-writing').onclick=()=>run(startWriting);$('show-result').onclick=()=>run(()=>showResult());
$('takeover-writing').onclick=()=>run(async()=>{await refreshWriting();await operation('takeover/'+draftKey(),'takeoverWriting',{...scope(),commandId:uid(),expectedControlVersion:writingState.control.version,text:'创作者从写作间明确接管本稿，停止后续读取和提交。'});await refreshWriting();message('你已接手这份文稿。已提交的远端请求只尽力停止，晚到内容仍会保全。');});
$('recover-writing').onclick=()=>run(async()=>{await invoke('recoverWriting',{...scope(),runId:activeRunId});await refreshWriting();message('已核对后台保留的执行事实，没有重新启动模型。');});
for(const id of ['new-project','begin-project'])$(id).onclick=()=>{$('project-dialog').showModal();};
document.querySelector('#project-form [name=format]').onchange=e=>{$('episode-name-label').hidden=e.target.value!=='serial';};
for(const e of document.querySelectorAll('[data-close]'))e.onclick=()=>$(e.dataset.close).close();
$('project-form').onsubmit=e=>{e.preventDefault();run(async()=>{const f=new FormData(e.target),p={commandId:uid(),name:f.get('name'),format:f.get('format'),episodeName:f.get('format')==='serial'?(f.get('episodeName')||'第一集'):null,idea:f.get('idea'),targetName:f.get('targetName'),purpose:f.get('purpose')};const result=await operation('project','createProject',p);$('project-dialog').close();await loadProjects(result.projectId);await loadDocument(result.targetId);message('故事想法已保存。可以开始写作，或将本次创作交给 Codex。');});};
$('new-document').onclick=()=>{$('document-episode').replaceChildren();option($('document-episode'),'','作品级');for(const e of directory.episodes)option($('document-episode'),e.objectId,e.name);$('document-dialog').showModal();};
$('document-form').onsubmit=e=>{e.preventDefault();run(async()=>{if(documentData)await flushBeforeLeave();const f=new FormData(e.target),r=await operation('document/'+project.project.projectId,'createDocument',{projectId:project.project.projectId,commandId:uid(),name:f.get('name'),purpose:f.get('purpose'),episodeId:f.get('episodeId')||null});$('document-dialog').close();directory=await invoke('listDocuments',{projectId:project.project.projectId});await loadDocument(r.objectId);});};
$('new-episode').onclick=()=>run(async()=>{const name=window.prompt('新分集名称');if(!name)return;await operation('episode/'+project.project.projectId,'createEpisode',{projectId:project.project.projectId,commandId:uid(),name,position:Math.max(0,...directory.episodes.map(e=>e.position??0))+1});directory=await invoke('listDocuments',{projectId:project.project.projectId});renderDirectory();message('分集已添加，新建文稿时可以选择。');});
$('download-buffer').onclick=()=>{const url=URL.createObjectURL(new Blob([$('editor').value],{type:'text/plain;charset=utf-8'})),a=node('a');a.href=url;a.download=(documentData?.document.name??'未确认文字')+'.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
document.addEventListener('keydown',e=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='s'){e.preventDefault();$('retain-version').click();}});
window.addEventListener('beforeunload',e=>{rememberLocation();if(dirty||saving){persistBuffer();e.preventDefault();e.returnValue='';}});
async function initialize(){
  const key=location.hash.slice(1);if(key){await api.connect(key);history.replaceState(null,'',location.pathname+location.search);}
  session=await invoke('inspectSession');$('member').textContent='创作者 · 本机成员';
  const last=get('location');let target=null,invalidTarget=false;
  try{if(location.search){const params=new URLSearchParams(location.search);if([...params.keys()].some(k=>!['project','object','direction','revision'].includes(k)))throw Error('NAV_INVALID_LOCATION');target=readLocation(location.search,'/');}}catch{invalidTarget=true;message('旧版链接位置无效，请从作品列表重新选择。',true);}
  if(target?.projectId){await loadProjects();if(!projects.some(p=>p.project.projectId===target.projectId)){invalidTarget=true;message('此作品不可进入，请重新选择。',true);}else{await openProject(target.projectId);if(target.objectId){if(!directory.documents.some(d=>d.objectId===target.objectId)){invalidTarget=true;message('这篇稿不可进入，可能已回收；请重新选择。',true);}else{const exact=await invoke('readDocument',{projectId:target.projectId,objectId:target.objectId});if(target.revisionId&&!exact.revisions.some(r=>r.revisionId===target.revisionId)||target.directionId&&!exact.directions.some(d=>d.branchId===target.directionId)){invalidTarget=true;message('原链接的版本或写法不可读，请重新选择准确稿件。',true);}else{await loadDocument(target.objectId,{direction:target.directionId,revision:target.revisionId});if(target.revisionId)showPane('compare');}}}}}
  else if(!invalidTarget){await loadProjects(last?.projectId);if(project&&last?.objectId&&directory.documents.some(d=>d.objectId===last.objectId))await loadDocument(last.objectId,{direction:last.directionId,restore:true});}else await loadProjects();
  const pendingProject=get('request/project');if(pendingProject){const f=$('project-form');for(const [k,v]of Object.entries(pendingProject.input)){const input=f.elements.namedItem(k);if(input)input.value=v??'';}$('episode-name-label').hidden=pendingProject.input.format!=='serial';$('project-dialog').showModal();message('上次建作品的响应未确认；重新提交会续办原请求。');}
  if(!project&&!pendingProject&&!invalidTarget)message('本机作品库已打开，从一个故事想法开始。');document.body.dataset.ready='true';controls();
}
controls();
initialize().catch(error);
$('export-expired').onclick=()=>$('download-buffer').click();
$('retry-session').onclick=()=>run(async()=>{session=await invoke('inspectSession');await invoke('listProjects');$('expired').hidden=true;if(dirty)await saveDraft();if(documentData)await refreshWriting();message('已重新连接，原未确认输入与请求可继续核对。');});
setInterval(async()=>{if(busy||document.hidden)return;try{session=await invoke('inspectSession');const expired=session.projects.some(p=>p.expired||p.invalid);$('expired').hidden=!expired;if(!expired&&documentData)await refreshWriting();}catch(e){if(['FORBIDDEN','SESSION_EXPIRED','INVALID_MEMBER_SESSION'].includes(e.code))$('expired').hidden=false;}},1800);

$('codex-account').onchange=()=>{renderModels();rememberConfiguration();};
$('codex-model').onchange=()=>{renderEfforts();rememberConfiguration();};
$('codex-effort').onchange=rememberConfiguration;
$('refresh-codex').onclick=()=>run(async()=>{await invoke('refreshWritingConfiguration',scope());await refreshWriting();});

$('discard-writing-request').onclick=()=>run(discardWritingRequest);
