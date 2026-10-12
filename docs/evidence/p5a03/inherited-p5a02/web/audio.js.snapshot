const $=id=>document.getElementById(id);let state,projectId,batchId,grantId,review,urls=[];
async function api(path,p={}){const r=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(p)}),v=await r.json();if(!v.ok)throw Error(v.error.code);return v.result;}
const request=(path,p={})=>api(path,{projectId,...p});
const uuid=()=>crypto.randomUUID();
function text(tag,value){const e=document.createElement(tag);e.textContent=value;return e;}
function option(id,label){const e=text('option',label);e.value=id;return e;}
const selected=()=>[...$('targets').querySelectorAll('input:checked')].map(e=>e.value);
const batch=()=>state.batches.find(b=>b.batchId===batchId);
function requirements(){const oldRequirement=$('localRequirement').value;const p=state.plans.find(p=>p.objectId===$('plan').value),r=p?.versions.find(r=>r.revisionId===p.state.selection);$('requirements').replaceChildren();$('localRequirement').replaceChildren(...(r?.proposal.requirements.filter(x=>x.medium==='audio'&&x.targetType==='cue'&&['music','effect','ambience'].includes(r.proposal.cues.find(c=>c.cueId===x.targetId)?.kind))??[]).map(x=>option(x.requirementId,x.description+' · '+x.targetId)));if([...$('localRequirement').options].some(o=>o.value===oldRequirement))$('localRequirement').value=oldRequirement;for(const req of r?.proposal.requirements.filter(r=>r.medium==='audio'&&r.targetType==='cue'&&['dialogue','narration'].includes(p.versions.find(v=>v.revisionId===p.state.selection).proposal.cues.find(c=>c.cueId===r.targetId)?.kind))??[]){const label=text('label',req.description+' · '+req.targetId),box=document.createElement('input');box.type='checkbox';box.value=req.requirementId;box.checked=true;label.prepend(box);$('requirements').append(label);}}
async function refresh(){const oldPlan=$('plan').value;const old=$('batch').value===batchId?selected():null;state=await request('audio-state');$('plan').replaceChildren(...state.plans.filter(p=>p.state.selection).map(p=>option(p.objectId,p.name)));if(state.plans.some(p=>p.objectId===oldPlan&&p.state.selection))$('plan').value=oldPlan;requirements();$('batch').replaceChildren(...state.batches.map(b=>option(b.batchId,b.batchId)));if(!state.batches.some(b=>b.batchId===batchId))batchId=state.batches.at(-1)?.batchId;$('batch').value=batchId??'';await render(old);await renderLocal();}
async function render(checked=null){urls.forEach(URL.revokeObjectURL);urls=[];const b=batch();$('targets').replaceChildren();$('candidates').replaceChildren();$('runs').replaceChildren();if(!b)return;
 $('bounds').textContent=`${b.targets.length} 项冻结需求；${b.config.provider} / ${b.config.model}；${b.config.parameters.sampleRate} Hz 单声道人声 WAV/PCM16 · 最长 ${b.config.maxDurationMs/1000} 秒；每项至多 ${b.config.maxBytes} 字节。授权按所选项一次调用，共享并发 1。`;
 const dependencies=document.createElement('details');dependencies.append(text('summary','核对准确方案、来源与生产配置'),text('pre',JSON.stringify({planId:b.planId,planRevisionId:b.revisionId,targets:b.targets.map(t=>({requirement:t.request.requirement,inputs:t.request.inputs,cue:t.request.cue,timing:t.request.timing,affected:t.affected,planBaseline:t.planBaseline,productionBlockers:t.productionBlockers,config:t.request.config}))},null,2)));$('targets').append(dependencies);
 const grants=state.control.authorizations.filter(g=>g.payload.scope.documentIds.some(id=>b.targets.some(t=>t.objectId===id)));
 if(!grants.length)$('runs').append(text('p','待授权：建立批次没有给予调用许可。'));
 for(const g of grants){const uses=state.runs.flatMap(r=>r.workItems.flatMap(w=>w.attempts)).filter(a=>a.runtime?.authorizationId===g.id),valid=g.payload.expiresAt>Date.now()&&!state.control.history.some(h=>h.kind==='revokeProductionAuthorization'&&h.payload.authorizationId===g.id)&&g.payload.controlHashes.every(h=>state.controls.some(c=>c.documentId===h.documentId&&c.allowed&&c.controlHash===h.controlHash));$('runs').append(text('p',`授权${valid?'有效，启动时仍核验输入':'已失效'} · 已占调用 ${uses.length}/${g.payload.limits.maxCalls} · 未结算 ${uses.filter(a=>['reserved','submitted','unknown','cancel_requested'].includes(a.runtime.status)).length} · 并发上限 ${g.payload.limits.maxConcurrent}`));}
 for(const t of b.targets){const label=text('label',t.request.requirement.description),box=document.createElement('input');box.type='checkbox';box.value=t.objectId;box.checked=checked!==null?checked.includes(t.objectId):true;label.prepend(box);$('targets').append(label);
  const section=document.createElement('section');section.append(text('h3',t.request.requirement.description));const cards=document.createElement('div');cards.className='image-comparison';
  for(const c of t.candidates){const m=JSON.parse(c.output.text),card=document.createElement('article'),img=document.createElement('audio'),received=await request('audio-bytes',{objectId:t.objectId,attemptId:m.requestId}),bytes=Uint8Array.from(atob(received.base64),x=>x.charCodeAt(0)),url=URL.createObjectURL(new Blob([bytes],{type:m.mimeType}));urls.push(url);img.src=url;img.controls=true;img.preload='metadata';img.setAttribute('aria-label',t.request.requirement.description);card.dataset.revisionId=c.revisionId;card.append(img,text('p',`${t.state.selection===c.revisionId?'已采用':t.state.preview===c.revisionId?'预览选中':'候选'} · ${c.revisionId}`),text('p',`${m.provider} / ${m.model} · ${m.sampleRate} Hz / ${m.channels} 声道 · ${m.durationMs/1000} 秒 · ${m.contentHash}`));
   const detail=document.createElement('details');detail.append(text('summary','声音身份、来源、时间与内容散列'),text('pre',JSON.stringify(m,null,2)));card.append(detail);
   card.append(text('p',t.reviews.filter(r=>r.revisionId===c.revisionId).map(r=>`${({rejectRevision:'拒用',approveRevision:'批准',adoptRevision:'采用'})[r.action]??r.action}：${r.reason}`).join('；')));
   for(const [label,action] of [['预览','preview'],['拒用','rejectRevision'],['批准','approveRevision'],['正式采用','adoptRevision']]){const button=text('button',label);button.dataset.action=action;button.onclick=()=>perform(async()=>{if(action==='preview'){await request('audio-preview',{objectId:t.objectId,revisionId:c.revisionId,commandId:uuid()});await refresh();}else{review=await request('review',{objectId:t.objectId,revisionId:c.revisionId,expectedSelection:t.state.selectionVersion,reason:'准确声音候选人审',action});$('reviewText').textContent=JSON.stringify(review.view,null,2);$('review').showModal();}});card.append(button);}cards.append(card);
  }section.append(cards);$('candidates').append(section);
 }
 for(const r of state.runs.filter(r=>b.targets.some(t=>t.objectId===r.spec.binding.documentId))){for(const w of r.workItems){const a=w.attempts.at(-1),line=text('p',`${w.binding.documentId} · ${a?.runtime?.status??w.status}`);if(a&&['unknown','cancel_requested','submitted'].includes(a.runtime?.status)){const button=text('button','查询供应商 / 接收晚到结果');button.onclick=()=>perform(async()=>{await request('audio-reconcile',{runId:r.runId,attemptId:a.attemptId});await refresh();});line.append(button);}$('runs').append(line);}}
}
async function perform(fn){try{$('status').textContent='处理中…';await fn();$('status').textContent='事实已刷新';}catch(e){$('status').textContent=e.message;}}
$('project').onchange=()=>perform(async()=>{projectId=$('project').value;batchId=null;grantId=null;await refresh();});$('plan').onchange=requirements;$('batch').onchange=()=>perform(async()=>{batchId=$('batch').value;grantId=null;await render();await renderLocal();});$('refresh').onclick=()=>perform(refresh);
$('create').onclick=()=>perform(async()=>{const p=state.plans.find(p=>p.objectId===$('plan').value),result=await request('audio-create',{commandId:uuid(),planId:p.objectId,revisionId:p.state.selection,targets:[...$('requirements').querySelectorAll('input:checked')].map(e=>{const v=p.versions.find(v=>v.revisionId===p.state.selection),r=v.proposal.requirements.find(r=>r.requirementId===e.value),c=v.proposal.cues.find(c=>c.cueId===r.targetId);return {requirementId:e.value,timing:timing(c)};})});batchId=result.batchId;await refresh();});
for(const action of ['delegate','authorize','takeover','cancel'])$(action).onclick=()=>perform(async()=>{const result=await request('audio-'+action,{commandId:uuid(),batchId,targetIds:selected(),expectedVersion:state.control.version});if(action==='authorize')grantId=result.id;await refresh();});
$('start').onclick=()=>perform(async()=>{const ids=selected();for(const objectId of ids){const grant=grantId??state.control.authorizations.filter(a=>a.payload.scope.documentIds.includes(objectId)).at(-1)?.id;if(!grant)throw Error('请先明确授权');await request('audio-start',{commandId:uuid(),objectId,authorizationId:grant});}await refresh();});
$('confirm').onclick=()=>perform(async()=>{await api('confirm',{reviewId:review.reviewId,answer:review.challenge});$('review').close();await refresh();});$('dismiss').onclick=()=>{$('review').close();};
perform(async()=>{if(location.hash){await api('connect',{key:location.hash.slice(1)});history.replaceState(null,'',location.pathname);}const projects=await api('projects');$('project').replaceChildren(...projects.map(p=>option(p.project.projectId,p.project.name)));projectId=$('project').value;await refresh();});


function timing(cue){return {anchorShotId:cue.shotIds[0],startMs:Number($('startMs').value),intendedDurationMs:Number($('durationMs').value)};}
let pendingLocal=null,localPreviewURL=null;
$('localFile').addEventListener('change',()=>{if(localPreviewURL)URL.revokeObjectURL(localPreviewURL);const file=$('localFile').files[0];$('localPreview').hidden=!file;if(file){localPreviewURL=URL.createObjectURL(file);$('localPreview').src=localPreviewURL;}});
for(const name of ['localFile','localDescription','localCreator','localOrigin','localPermission','localConsent','localRequirement','plan','project','startMs','durationMs'])$(name).addEventListener('change',()=>{pendingLocal=null;});
$('localReceive').onclick=()=>perform(async()=>{
 $('localReceive').disabled=true;
 try{
  if(!pendingLocal){
   const file=$('localFile').files[0],plan=state.plans.find(p=>p.objectId===$('plan').value),requirementId=$('localRequirement').value;
   if(!file||!plan||!requirementId||!$('localConsent').checked)throw Error('请选择声音与准确需求，并确认使用许可');
   if(file.size>16*1024*1024)throw Error('声音超过 16 MiB');
   
   const t=state.localTargets.find(t=>t.basis.planId===plan.objectId&&t.basis.planRevisionId===plan.state.selection&&t.basis.requirement.requirementId===requirementId);
   // Freeze the target before reading the explicitly selected File. No path scanning.
   const payload={projectId,commandId:uuid(),planId:plan.objectId,planRevisionId:plan.state.selection,requirementId,objectId:t?.objectId??null,expectedHead:t?.state.head??null,timing:t?.basis.timing??timing(plan.versions.find(v=>v.revisionId===plan.state.selection).proposal.cues.find(c=>c.cueId===plan.versions.find(v=>v.revisionId===plan.state.selection).proposal.requirements.find(r=>r.requirementId===requirementId).targetId)),source:{description:$('localDescription').value,creator:$('localCreator').value||null,origin:$('localOrigin').value||null,permission:$('localPermission').value}};
   const bytes=new Uint8Array(await file.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
   pendingLocal={...payload,base64:btoa(binary)};
  }
  await api('audio-import',pendingLocal);pendingLocal=null;$('localFile').value='';$('localPreview').hidden=true;if(localPreviewURL)URL.revokeObjectURL(localPreviewURL);localPreviewURL=null;$('localConsent').checked=false;await refresh();
 }finally{$('localReceive').disabled=false;}
});
async function renderLocal(){
 $('localCandidates').replaceChildren();
 for(const t of state.localTargets){
  const section=document.createElement('section');section.dataset.objectId=t.objectId;section.append(text('h3',t.basis.requirement.description));const basis=document.createElement('details');basis.append(text('summary','核对准确方案、镜头需求与输入版本'),text('pre',JSON.stringify(t.basis,null,2)));section.append(basis);
  const cards=document.createElement('div');cards.className='audio-comparison';
  for(const c of t.candidates){
   const card=document.createElement('article');card.dataset.revisionId=c.revisionId;const m=c.manifest,received=await request('audio-local-bytes',{objectId:t.objectId,revisionId:c.revisionId}),bytes=Uint8Array.from(atob(received.base64),x=>x.charCodeAt(0)),url=URL.createObjectURL(new Blob([bytes],{type:m.mimeType}));urls.push(url);
   const img=document.createElement('audio');img.src=url;img.alt=t.basis.requirement.description;img.controls=true;img.preload='metadata';
   card.append(img,text('p',`${t.state.selection===c.revisionId?'已采用':t.state.preview===c.revisionId?'预览选中':'候选'} · ${c.revisionId}`),text('p',`${m.sampleRate} Hz / ${m.channels} 声道 WAV · ${m.durationMs/1000} 秒 · ${m.byteLength} 字节`),text('p',`来源：${m.source.description}`),text('p',`原作者 / 生成方：${m.source.creator??'未知'}；渠道：${m.source.origin??'未知'}`),text('p',`使用许可：${m.source.permission}；接收者：${m.receiver.name}`),text('p',t.reviews.filter(r=>r.revisionId===c.revisionId).map(r=>`${({rejectRevision:'拒用',approveRevision:'批准',adoptRevision:'采用'})[r.action]??r.action}：${r.reason}`).join('；')));
   const provenance=document.createElement('details');provenance.append(text('summary','查看内容散列与接收凭据'),text('pre',JSON.stringify(m,null,2)));card.append(provenance);
   for(const [label,action] of [['预览','preview'],['拒用','rejectRevision'],['批准','approveRevision'],['正式采用','adoptRevision']]){
    const button=text('button',label);button.dataset.action=action;button.onclick=()=>perform(async()=>{
     if(action==='preview'){await request('audio-local-preview',{objectId:t.objectId,revisionId:c.revisionId,commandId:uuid()});await refresh();}
     else{review=await request('review',{objectId:t.objectId,revisionId:c.revisionId,expectedSelection:t.state.selectionVersion,reason:action==='rejectRevision'?'此声音候选暂不用于作品':'准确本地声音候选人审',action});$('reviewText').textContent=JSON.stringify(review.view,null,2);$('review').showModal();}

    });card.append(button);
   }cards.append(card);
  }section.append(cards);$('localCandidates').append(section);
 }
}
