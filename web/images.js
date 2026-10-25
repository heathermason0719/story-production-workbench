import { createNavigation, workspaceRequest } from './navigation.js';

// The three generated-media pages share the same location and interrupted-request
// rules. The kind selects existing fixed endpoints; it never selects a provider.
export async function mountMediaPage(kind) {
  const $ = id => document.getElementById(id);
  const title = {image:'图片',video:'视频',audio:'声音'}[kind];
  const page = {image:'/images',video:'/videos',audio:'/audio'}[kind];
  const hasLocal = kind !== 'video';
  let navigation, state, projectId, batchId = null, grantId = null, review = null, nextSelection = null;
  let busy = false, pendingLocal = null, pendingOperation = null, localPreviewURL = null, urls = [];
  const api = workspaceRequest, uuid = () => crypto.randomUUID();
  const request = (path, payload = {}) => api(path, {projectId, ...payload});
  const text = (tag, value) => {const e=document.createElement(tag);e.textContent=value;return e;};
  const option = (id, label) => {const e=text('option',label);e.value=id;return e;};
  const selected = () => [...$('targets').querySelectorAll('input:checked')].map(e=>e.value);
  const batch = () => state?.batches.find(b=>b.batchId===batchId);
  const plan = () => state?.plans.find(p=>p.objectId===$('plan').value);
  const planVersion = () => plan()?.versions.find(v=>v.revisionId===plan().state.selection);
  const sourceFields = ['localDescription','localCreator','localOrigin','localPermission','localConsent'];
  const sourceValue = () => hasLocal ? JSON.stringify(sourceFields.map(id=>$(id).type==='checkbox'?$(id).checked:$(id).value)) : '';
  const timingValue = () => kind==='audio' ? JSON.stringify([$('startMs').value,$('durationMs').value]) : '';
  let cleanSource=sourceValue(), cleanTiming=timingValue();
  const dirty = () => Boolean(hasLocal&&$('localFile').files.length) || sourceValue()!==cleanSource || timingValue()!==cleanTiming;
  const unconfirmed = () => busy || !!pendingLocal || !!pendingOperation || dirty();
  const uncertain = e => e.network || ['NAV_CONNECTION','SESSION_EXPIRED','INVALID_MEMBER_SESSION','FORBIDDEN'].includes(e.code??e.message);
  const stopPlayback = () => document.querySelectorAll('audio,video').forEach(e=>e.pause());
  function label(objectId, fallback) {
    const m=navigation.metadata(objectId), base=navigation.label(objectId,fallback);
    if(navigation.context.episode!=='all')return base;
    const episode=navigation.data.episodes.find(e=>e.objectId===m?.episodeId);
    return base+' · '+(episode?`${episode.name} · ${episode.objectId.slice(0,8)}`:'作品级');
  }
  function chooseOptions(id, rows, wanted, fallback=true) {
    $(id).replaceChildren(...rows.map(r=>option(r.id,r.label)));
    if(rows.some(r=>r.id===wanted))$(id).value=wanted;
    else if(wanted||!fallback) {$(id).prepend(option('',wanted?'原选择当前不可用，请核对':'请选择'));$(id).value='';}
  }
  function requirements(preserve=true) {
    const old=preserve?[...$('requirements').querySelectorAll('input:checked')].map(e=>e.value):null;
    const oldLocal=hasLocal&&preserve?$('localRequirement').value:null, v=planVersion();
    const all=v?.proposal.requirements.filter(r=>r.medium===kind)??[];
    const speech=r=>['dialogue','narration'].includes(v?.proposal.cues.find(c=>c.cueId===r.targetId)?.kind);
    const generated=all.filter(r=>kind==='audio'?r.targetType==='cue'&&speech(r):r.targetType==='shot');
    $('requirements').replaceChildren();
    for(const r of generated){const row=text('label',`${r.description} · ${r.targetId.slice(0,8)} · ${r.requirementId.slice(0,8)}`),box=document.createElement('input');box.type='checkbox';box.value=r.requirementId;box.checked=old?.length!==undefined?old.includes(r.requirementId):true;box.onchange=updateControls;row.prepend(box);$('requirements').append(row);}
    if(!generated.length)$('requirements').append(text('p',v?`此已采用方案没有可生成的${title}需求。`:'当前范围没有已采用方案，请先在镜头与方案页保存并独立采用。'));
    if(hasLocal){const local=all.filter(r=>kind==='image'?r.targetType==='shot':r.targetType==='cue'&&!speech(r));chooseOptions('localRequirement',local.map(r=>({id:r.requirementId,label:`${r.description} · ${r.targetId.slice(0,8)} · ${r.requirementId.slice(0,8)}`})),oldLocal);}
    updateControls();
  }
  function allTargets(){return [...(state?.batches.flatMap(b=>b.targets)??[]),...(state?.localTargets??[])];}
  function exactTarget() {
    const {objectId,revisionId}=navigation.context;
    if(!objectId)return null;
    const t=allTargets().find(t=>t.objectId===objectId);
    if(!t)throw Error('NAV_TARGET_NOT_FOUND');
    if(revisionId&&!t.candidates.some(c=>c.revisionId===revisionId)&&t.initialRevisionId!==revisionId)throw Error('NAV_REVISION_MISMATCH');
    return t;
  }
  async function refresh() {
    const oldPlan=$('plan').value, oldChecked=$('batch').value===batchId?selected():null;
    await navigation.refreshSummary();
    const next=await request(kind+'-state');
    state={...next,plans:next.plans.filter(p=>navigation.has(p.objectId)),
      batches:next.batches.map(b=>({...b,targets:b.targets.filter(t=>navigation.has(t.objectId))})).filter(b=>b.targets.length),
      localTargets:(next.localTargets??[]).filter(t=>navigation.has(t.objectId))};
    const target=exactTarget(), associatedPlan=target?(target.basis?.planId??navigation.metadata(target.objectId)?.planId):null;
    const origin=navigation.context;
    if(origin.planId){
      const exact=state.plans.find(p=>p.objectId===origin.planId),v=exact?.versions.find(v=>v.revisionId===origin.planRevisionId);
      if(!v||!v.proposal.requirements.some(r=>r.requirementId===origin.requirementId&&r.medium===kind))throw Error('NAV_REVISION_MISMATCH');
      if(exact.state.selection!==origin.planRevisionId)throw Error('该入口的准确方案已不再采用，请返回镜头与声音核对。');
    }
    const wantedPlan=oldPlan||origin.planId||associatedPlan;
    chooseOptions('plan',state.plans.filter(p=>p.state.selection).map(p=>({id:p.objectId,label:label(p.objectId,p.name)+' · 采用 '+p.state.selection.slice(0,8)})),wantedPlan);
    requirements(oldPlan===$('plan').value);
    if(origin.requirementId&&oldPlan===''){
      for(const box of $('requirements').querySelectorAll('input'))box.checked=box.value===origin.requirementId;
      if(hasLocal&&[...$('localRequirement').options].some(o=>o.value===origin.requirementId))$('localRequirement').value=origin.requirementId;
    }
    if(target)batchId=state.batches.find(b=>b.targets.some(t=>t.objectId===target.objectId))?.batchId??null;
    else if(!state.batches.some(b=>b.batchId===batchId))batchId=state.batches.at(-1)?.batchId??null;
    chooseOptions('batch',state.batches.map(b=>({id:b.batchId,label:label(b.planId,'视听方案')+' · 批次 '+b.batchId.slice(0,8)+' · '+b.targets.length+' 项'})),batchId,false);
    const checked=nextSelection??oldChecked??(target?.request?[target.objectId]:null);nextSelection=null;
    await render(checked);
    if(hasLocal)await renderLocal();
    const counts=allTargets().length, adopted=state.plans.some(p=>p.state.selection);
    let empty=!counts?(adopted?`当前范围还没有${title}目标或候选。可从已采用方案建立所选需求批次${hasLocal?'，或显式接收本地文件':''}。`:`当前范围没有可用的已采用方案或${title}候选。先在镜头与方案中明确保存并采用准确方案。`):!adopted?'已有候选仍可查看；当前范围没有可用于新接收或生产的已采用方案。':'';
    if(!navigation.actions.includes('edit'))empty+=(empty?' ':'')+'当前成员为只读访问；编辑、生产控制和人审分别按已配置许可开放。';
    navigation.showEmpty(empty,[['/av','前往镜头与方案'],['/overview','返回作品总览']]);
    highlight();updateControls();$('status').textContent='事实已刷新';
  }
  function decorate(card, objectId, revisionId) {
    card.dataset.objectId=objectId;card.dataset.revisionId=revisionId;card.tabIndex=-1;
    const a=text('a','打开此准确版本');a.href=navigation.href(page,{objectId,revisionId,directionId:null});card.append(a);
  }
  function highlight() {
    document.querySelectorAll('[data-nav-selected]').forEach(e=>delete e.dataset.navSelected);
    const {objectId,revisionId}=navigation.context;if(!objectId)return;
    const match=[...document.querySelectorAll(revisionId?'article[data-revision-id]':'section[data-object-id]')].find(e=>e.dataset.objectId===objectId&&(!revisionId||e.dataset.revisionId===revisionId));
    if(!match)throw Error(revisionId?'NAV_REVISION_MISMATCH':'NAV_TARGET_NOT_FOUND');
    match.dataset.navSelected='true';match.tabIndex=-1;match.focus({preventScroll:true});match.scrollIntoView({block:'nearest'});
  }
  function setTarget(objectId,revisionId=null){navigation.setTarget({objectId,revisionId,directionId:null});highlight();}
  function playable(m, url, description) {
    const e=document.createElement(kind==='image'?'img':kind);e.src=url;
    if(kind==='image'){e.alt=description;e.width=192;e.height=192;}
    else{e.controls=true;e.preload='metadata';e.setAttribute('aria-label',description);if(kind==='video'){e.width=288;e.height=216;}}
    return e;
  }
  async function mediaURL(endpoint,payload,m) {
    const received=await request(endpoint,payload),bytes=Uint8Array.from(atob(received.base64),c=>c.charCodeAt(0));
    const url=URL.createObjectURL(new Blob([bytes],{type:m.mimeType}));urls.push(url);return url;
  }
  function mediaDescription(m) {
    if(kind==='image')return `${m.width}×${m.height} PNG · ${m.byteLength} 字节`;
    if(kind==='video')return `${m.width}×${m.height} MP4 · ${m.durationMs/1000} 秒 · ${m.byteLength} 字节`;
    return `${m.sampleRate} Hz / ${m.channels} 声道 WAV · ${m.durationMs/1000} 秒 · ${m.byteLength} 字节`;
  }
  function reviewButtons(card,t,c,local=false) {
    const actions=kind==='image'&&!local?[['预览','preview'],['批准','approveRevision'],['正式采用','adoptRevision']]:[['预览','preview'],['拒用','rejectRevision'],['批准','approveRevision'],['正式采用','adoptRevision']];
    for(const [caption,action] of actions){const button=text('button',caption);button.dataset.action=action;button.onclick=()=>perform(async()=>{
      setTarget(t.objectId,c.revisionId);
      if(action==='preview')await mutate('preview',[{path:kind+(local?'-local':'')+'-preview',payload:{projectId,objectId:t.objectId,revisionId:c.revisionId,commandId:uuid()}}]);
      else{review=await request('review',{objectId:t.objectId,revisionId:c.revisionId,expectedSelection:t.state.selectionVersion,reason:action==='rejectRevision'?`此${title}候选暂不用于作品`:`准确${local?'本地':''}${title}候选人审`,action});$('confirm').dataset.action=action;$('reviewText').textContent=JSON.stringify(review.view,null,2);$('review').showModal();}
    });card.append(button);}
  }
  async function render(checked=null) {
    stopPlayback();urls.forEach(URL.revokeObjectURL);urls=[];
    $('targets').replaceChildren();$('candidates').replaceChildren();$('runs').replaceChildren();$('bounds').textContent='';
    const b=batch();if(!b){$('candidates').append(text('p',state.batches.length?'请选择一个准确批次查看生成候选；本地候选保留在接收区。':'当前范围尚无生成批次。建立批次后仍需独立委派和授权。'));return;}
    const format=kind==='audio'?`${b.config.parameters.sampleRate} Hz 单声道人声 WAV/PCM16 · 最长 ${b.config.maxDurationMs/1000} 秒`:kind==='video'?`${b.config.parameters.width}×${b.config.parameters.height} MP4/H.264 · ${b.config.parameters.frameCount/b.config.parameters.fps} 秒`:`${b.config.parameters.width}×${b.config.parameters.height} PNG`;
    $('bounds').textContent=`${b.targets.length} 项冻结需求；${b.config.provider} / ${b.config.model}；${format}；每项至多 ${b.config.maxBytes} 字节。授权按所选项一次调用，共享并发 1。`;
    const details=document.createElement('details');details.append(text('summary','核对准确方案、来源与生产配置'),text('pre',JSON.stringify({planId:b.planId,planRevisionId:b.revisionId,targets:b.targets.map(t=>({requirement:t.request.requirement,inputs:t.request.inputs,cue:t.request.cue,timing:t.request.timing,affected:t.affected,planBaseline:t.planBaseline,productionBlockers:t.productionBlockers,config:t.request.config}))},null,2)));$('targets').append(details);
    const grants=state.control.authorizations.filter(g=>g.payload.scope.documentIds.some(id=>b.targets.some(t=>t.objectId===id)));
    if(!grants.length)$('runs').append(text('p','待授权：建立批次没有给予调用许可。'));
    for(const g of grants){const uses=state.runs.flatMap(r=>r.workItems.flatMap(w=>w.attempts)).filter(a=>a.runtime?.authorizationId===g.id),valid=(g.payload.expiresAt===null||g.payload.expiresAt>Date.now())&&!state.control.history.some(h=>h.kind==='revokeProductionAuthorization'&&h.payload.authorizationId===g.id)&&g.payload.controlHashes.every(h=>state.controls.some(c=>c.documentId===h.documentId&&c.allowed&&c.controlHash===h.controlHash));$('runs').append(text('p',`授权${valid?'有效，启动时仍核验输入':'已失效'} · 已占调用 ${uses.length}/${g.payload.limits.maxCalls} · 未结算 ${uses.filter(a=>['reserved','submitted','unknown','cancel_requested'].includes(a.runtime.status)).length} · 并发上限 ${g.payload.limits.maxConcurrent}`));}
    for(const t of b.targets){
      const row=text('label',label(t.objectId,t.request.requirement.description)),box=document.createElement('input');box.type='checkbox';box.value=t.objectId;box.checked=checked!==null?checked.includes(t.objectId):true;box.onchange=updateControls;row.prepend(box);$('targets').append(row);
      const section=document.createElement('section');section.dataset.objectId=t.objectId;section.append(text('h3',label(t.objectId,t.request.requirement.description)));
      const cards=document.createElement('div');cards.className='image-comparison';
      if(navigation.context.revisionId===t.initialRevisionId){const card=document.createElement('article');decorate(card,t.objectId,t.initialRevisionId);card.append(text('h4','准确冻结需求版本'),text('p','这是批次的需求与输入记录，尚不表示生成候选或正式采用。'),text('pre',JSON.stringify(t.request,null,2)));cards.append(card);}
      for(const c of t.candidates){const m=JSON.parse(c.output.text),card=document.createElement('article');decorate(card,t.objectId,c.revisionId);
        card.append(playable(m,await mediaURL(kind+'-bytes',{objectId:t.objectId,attemptId:m.requestId},m),t.request.requirement.description),text('p',`${t.state.selection===c.revisionId?'已采用':t.state.preview===c.revisionId?'预览选中':'候选'} · ${c.revisionId}`),text('p',`${m.provider} / ${m.model} · ${mediaDescription(m)}`));
        const detail=document.createElement('details');detail.append(text('summary','内容散列、准确来源与配置'),text('pre',JSON.stringify(m,null,2)));card.append(detail);
        card.append(text('p',(t.reviews??[]).filter(r=>r.revisionId===c.revisionId).map(r=>`${({rejectRevision:'拒用',approveRevision:'批准',adoptRevision:'采用'})[r.action]??r.action}：${r.reason}`).join('；')));reviewButtons(card,t,c);cards.append(card);
      }
      if(!t.candidates.length)cards.append(text('p','该目标尚无已接收候选。请核对授权及下方运行状态；unknown 不代表失败或可以重新提交。'));
      section.append(cards);$('candidates').append(section);
    }
    for(const r of state.runs.filter(r=>b.targets.some(t=>t.objectId===r.spec.binding.documentId)))for(const w of r.workItems){const a=w.attempts.at(-1),line=text('p',`${label(w.binding.documentId,'媒体目标')} · ${a?.runtime?.status??w.status}${a?.runtime?.diagnostic?' · '+a.runtime.diagnostic:''}`);
      if(a&&['unknown','cancel_requested','submitted'].includes(a.runtime?.status)){const button=text('button','查询供应商 / 接收晚到结果');button.dataset.action='reconcile';button.onclick=()=>perform(()=>mutate('reconcile',[{path:kind+'-reconcile',payload:{projectId,runId:r.runId,attemptId:a.attemptId}}]));line.append(button);}$('runs').append(line);
    }
  }
  async function renderLocal() {
    $('localCandidates').replaceChildren();
    for(const t of state.localTargets){const section=document.createElement('section');section.dataset.objectId=t.objectId;section.append(text('h3',label(t.objectId,t.basis.requirement.description)));
      const basis=document.createElement('details');basis.append(text('summary','核对准确方案、需求与输入版本'),text('pre',JSON.stringify(t.basis,null,2)));section.append(basis);
      const cards=document.createElement('div');cards.className='image-comparison';
      for(const c of t.candidates){const m=c.manifest,card=document.createElement('article');decorate(card,t.objectId,c.revisionId);
        card.append(playable(m,await mediaURL(kind+'-local-bytes',{objectId:t.objectId,revisionId:c.revisionId},m),t.basis.requirement.description),text('p',`${t.state.selection===c.revisionId?'已采用':t.state.preview===c.revisionId?'预览选中':'候选'} · ${c.revisionId}`),text('p',mediaDescription(m)),text('p',`来源：${m.source.description}`),text('p',`原作者 / 生成方：${m.source.creator??'未知'}；渠道：${m.source.origin??'未知'}`),text('p',`使用许可：${m.source.permission}；接收者：${m.receiver.name}`),text('p',(t.reviews??[]).filter(r=>r.revisionId===c.revisionId).map(r=>`${({rejectRevision:'拒用',approveRevision:'批准',adoptRevision:'采用'})[r.action]??r.action}：${r.reason}`).join('；')));
        const provenance=document.createElement('details');provenance.append(text('summary','查看内容散列与接收凭据'),text('pre',JSON.stringify(m,null,2)));card.append(provenance);reviewButtons(card,t,c,true);cards.append(card);
      }section.append(cards);$('localCandidates').append(section);
    }
    if(!state.localTargets.length)$('localCandidates').append(text('p',`当前范围没有本地${title}候选。选择明确文件和准确需求、填写来源与使用许可后，接收才会形成新候选。`));
  }
  function updateControls() {
    if(!navigation)return;
    // Restore only this page's known controls before applying current permissions.
    for(const e of document.querySelectorAll('main [data-workspace-action]')){if('disabled' in e)e.disabled=false;if('readOnly' in e)e.readOnly=false;}
    const waiting=!!pendingLocal||!!pendingOperation, locked=busy||waiting;
    for(const id of ['create','delegate','authorize','start','takeover','cancel'])$(id).disabled=!state||locked;
    $('create').disabled||=!planVersion()||!$('requirements').querySelector('input:checked');
    for(const id of ['delegate','authorize','start','takeover','cancel'])$(id).disabled||=!batch()||!selected().length;
    for(const e of document.querySelectorAll('#candidates button,#localCandidates button'))e.disabled=locked;
    for(const e of document.querySelectorAll('#runs button'))e.disabled=locked;
    for(const e of document.querySelectorAll('#requirements input,#targets input'))e.disabled=locked;
    $('plan').disabled=locked||!state?.plans.some(p=>p.state.selection);$('batch').disabled=locked||!state?.batches.length;
    $('refresh').disabled=busy;
    if(hasLocal){for(const id of [...sourceFields,'localFile','localRequirement'])$(id).disabled=locked;
      $('localReceive').disabled=busy||!!pendingOperation||(!pendingLocal&&(!planVersion()||!$('localRequirement').value));
      $('localReceive').textContent=pendingLocal?'重试同一次接收':'接收为新候选 / 局部替换';
    }
    if(kind==='audio')for(const id of ['startMs','durationMs'])$(id).disabled=locked;
    $('confirm').disabled=busy||!review||waiting;
    const retryAction=pendingLocal?'edit':['create','preview'].includes(pendingOperation?.action)?'edit':['start','reconcile'].includes(pendingOperation?.action)?'executeAgent':'controlAgent';
    $('pendingRequest').hidden=!waiting;$('retryPending').disabled=busy||navigation.expired||!navigation.actions.includes(retryAction);
    $('pendingText').textContent=waiting?'上一次请求尚未确认，输入和原请求标识已保留。请重试原请求并核对事实；不会自动发出新请求。':'';
    navigation.applyPermissions();
  }
  async function perform(fn) {
    if(busy)return;
    busy=true;updateControls();$('status').textContent='处理中…';
    try{await fn();$('status').textContent='事实已刷新';}
    catch(e){$('status').textContent=e.message;navigation.reportError(e);}
    finally{busy=false;updateControls();}
  }
  async function resumeOperation() {
    const op=pendingOperation;if(!op)return;
    try{while(op.index<op.requests.length){const r=op.requests[op.index];op.results.push(await api(r.path,r.payload));op.index++;}}
    catch(e){if(!uncertain(e))pendingOperation=null;throw e;}
    pendingOperation=null;
    if(op.complete)await op.complete(op.results);
    await refresh();
  }
  async function mutate(action,requests,complete) {
    if(pendingLocal)throw Error('请先重试并核对尚未确认的本地接收。');
    if(pendingOperation&&pendingOperation.action!==action)throw Error('请先重试并核对原请求。');
    pendingOperation??={action,requests,index:0,results:[],complete};
    await resumeOperation();
  }
  function timing(cue){return {anchorShotId:cue.shotIds[0],startMs:Number($('startMs').value),intendedDurationMs:Number($('durationMs').value)};}
  async function receiveLocal() {
    if(!pendingLocal){const file=$('localFile').files[0],p=plan(),v=planVersion(),requirementId=$('localRequirement').value;
      if(!file||!p||!v||!requirementId||!$('localConsent').checked)throw Error(`请选择${title}与准确需求，并确认使用许可`);
      if(file.size>16*1024*1024)throw Error(title+'超过 16 MiB');
      if(kind==='image')await $('localPreview').decode();
      const t=state.localTargets.find(t=>t.basis.planId===p.objectId&&t.basis.planRevisionId===v.revisionId&&t.basis.requirement.requirementId===requirementId);
      const payload={projectId,commandId:uuid(),planId:p.objectId,planRevisionId:v.revisionId,requirementId,objectId:t?.objectId??null,expectedHead:t?.state.head??null,source:{description:$('localDescription').value,creator:$('localCreator').value||null,origin:$('localOrigin').value||null,permission:$('localPermission').value}};
      if(kind==='audio')payload.timing=t?.basis.timing??timing(v.proposal.cues.find(c=>c.cueId===v.proposal.requirements.find(r=>r.requirementId===requirementId).targetId));
      const bytes=new Uint8Array(await file.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
      pendingLocal={...payload,base64:btoa(binary)};
    }
    let result;try{result=await api(kind+'-import',pendingLocal);}catch(e){if(!uncertain(e))pendingLocal=null;throw e;}
    pendingLocal=null;$('localFile').value='';$('localPreview').hidden=true;if(localPreviewURL)URL.revokeObjectURL(localPreviewURL);localPreviewURL=null;$('localConsent').checked=false;cleanSource=sourceValue();cleanTiming=timingValue();
    navigation.setTarget({objectId:result.objectId,revisionId:result.revisionId,directionId:null});await refresh();
  }
  $('plan').onchange=()=>perform(async()=>{if(dirty()||pendingLocal||pendingOperation){$('plan').value=state.plans.find(p=>p.objectId===previousPlan)?.objectId??'';throw Error('请先接收或保留当前未确认输入，再切换准确方案。');}previousPlan=$('plan').value;requirements(false);});
  let previousPlan='';
  $('batch').onchange=()=>perform(async()=>{if(dirty()||pendingLocal||pendingOperation){$('batch').value=batchId??'';throw Error('请先接收或保留当前未确认输入，再切换批次。');}batchId=$('batch').value;grantId=null;const b=batch();navigation.setTarget({objectId:b?.targets[0]?.objectId??null,revisionId:null,directionId:null});await render();if(hasLocal)await renderLocal();highlight();});
  $('refresh').onclick=()=>perform(refresh);
  $('create').onclick=()=>perform(async()=>{const p=plan(),v=planVersion();if(!p||!v)throw Error('请先明确采用一个方案');const ids=[...$('requirements').querySelectorAll('input:checked')].map(e=>e.value),payload={projectId,commandId:uuid(),planId:p.objectId,revisionId:v.revisionId};
    if(kind==='audio')payload.targets=ids.map(id=>({requirementId:id,timing:timing(v.proposal.cues.find(c=>c.cueId===v.proposal.requirements.find(r=>r.requirementId===id).targetId))}));else payload.requirementIds=ids;
    await mutate('create',[{path:kind+'-create',payload}],([result])=>{batchId=result.batchId;nextSelection=result.targets.map(t=>t.objectId);cleanTiming=timingValue();navigation.setTarget({objectId:result.targets[0]?.objectId??null,revisionId:null,directionId:null});});
  });
  for(const action of ['delegate','authorize','takeover','cancel'])$(action).onclick=()=>perform(()=>mutate(action,[{path:kind+'-'+action,payload:{projectId,commandId:uuid(),batchId,targetIds:selected(),expectedVersion:state.control.version}}],([result])=>{if(action==='authorize')grantId=result.id;}));
  $('start').onclick=()=>perform(()=>mutate('start',[{path:kind+'-generate',payload:{projectId,commandId:uuid(),batchId,targetIds:selected(),expectedVersion:state.control.version}}]));
  $('confirm').onclick=()=>perform(async()=>{await api('confirm',{reviewId:review.reviewId,answer:review.challenge});$('review').close();review=null;await refresh();});
  const dismissReview=async()=>{const pending=review;review=null;$('review').close();if(pending)await api('confirm',{reviewId:pending.reviewId,answer:''}).catch(e=>{if((e.code??e.message)!=='REVIEW_DECLINED')throw e;});};$('dismiss').onclick=()=>perform(dismissReview);$('review').oncancel=e=>{e.preventDefault();perform(dismissReview);};
  $('retryPending').onclick=()=>perform(()=>pendingLocal?receiveLocal():resumeOperation());
  if(hasLocal){$('localFile').addEventListener('change',()=>{if(localPreviewURL)URL.revokeObjectURL(localPreviewURL);const file=$('localFile').files[0];$('localPreview').hidden=!file;if(file){localPreviewURL=URL.createObjectURL(file);$('localPreview').src=localPreviewURL;}updateControls();});
    for(const id of [...sourceFields,'localRequirement'])$(id).addEventListener('input',updateControls);
    $('localReceive').onclick=()=>perform(receiveLocal);
  }
  if(kind==='audio')for(const id of ['startMs','durationMs'])$(id).addEventListener('input',updateControls);
  navigation=createNavigation({
    onEnter:async nav=>{projectId=nav.context.projectId;batchId=null;grantId=null;await refresh();previousPlan=$('plan').value;},
    hasUnconfirmed:unconfirmed,
    onReenter:async nav=>{projectId=nav.context.projectId;review=null;$('review').close();if(!unconfirmed())await refresh();updateControls();},
    onExpire:()=>{stopPlayback();review=null;$('review').close();updateControls();}
  });
  navigation.registerActions({edit:['#create','[data-action="preview"]',...(hasLocal?['#localReceive','#localFile','#localRequirement',...sourceFields.map(id=>'#'+id)]:[]),...(kind==='audio'?['#startMs','#durationMs']:[])],controlAgent:['#delegate','#authorize','#start','#takeover','#cancel'],executeAgent:['#start','[data-action="reconcile"]'],approveRevision:['[data-action="approveRevision"]','[data-action="rejectRevision"]'],adoptRevision:['[data-action="adoptRevision"]']});
  updateControls();await navigation.start();
}

if(location.pathname==='/images')await mountMediaPage('image');
