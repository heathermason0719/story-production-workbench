import { createNavigation, workspaceRequest } from './navigation.js';

const $=id=>document.getElementById(id), api=workspaceRequest;
let navigation,state,projectId,pending=null,blobURL=null,review=null,busy=false,formEdited=false,cleanForm='',previousPlan='',previousCandidate='';
const text=(tag,value)=>{const e=document.createElement(tag);e.textContent=value;return e;};
const option=(id,label)=>{const e=text('option',label);e.value=id;return e;};
const plan=()=>state?.plans.find(p=>p.objectId===$('plan').value);
const version=()=>plan()?.versions.find(v=>v.revisionId===plan().state.selection);
const req=()=>version()?.proposal.requirements.find(r=>r.requirementId===$('requirement').value);
const formValue=()=>JSON.stringify(['plan','requirement','source','usage','start'].map(id=>$(id).value));
const dirty=()=>formEdited&&formValue()!==cleanForm;
const unconfirmed=()=>busy||!!pending||dirty();
const stop=()=>document.querySelectorAll('video,audio').forEach(e=>e.pause());
const uncertain=e=>e.network||['NAV_CONNECTION','SESSION_EXPIRED','INVALID_MEMBER_SESSION','FORBIDDEN'].includes(e.code??e.message);
function label(objectId,fallback){
  const m=navigation.metadata(objectId),base=navigation.label(objectId,fallback);
  if(navigation.context.episode!=='all')return base;
  const ep=navigation.data.episodes.find(e=>e.objectId===m?.episodeId);
  return base+' · '+(ep?`${ep.name} · ${ep.objectId.slice(0,8)}`:'作品级');
}
function options(id,rows,wanted,{placeholder=false}={}){
  $(id).replaceChildren(...rows.map(r=>option(r.id,r.label)));
  if(placeholder||wanted&&!rows.some(r=>r.id===wanted))$(id).prepend(option('',wanted?'原选择不可用，请核对':'请选择准确候选'));
  if(rows.some(r=>r.id===wanted))$(id).value=wanted;
  else if(placeholder||wanted)$(id).value='';
}
function requirements(preserve=true){
  const old=preserve?$('requirement').value:null,v=version();
  const rows=(v?.proposal.requirements??[]).filter(r=>r.medium==='video'||r.medium==='audio'&&['dialogue','narration'].includes(v.proposal.cues.find(c=>c.cueId===r.targetId)?.kind));
  options('requirement',rows.map(r=>({id:r.requirementId,label:`${r.medium==='video'?'视频':'人声'} · ${r.description} · ${r.requirementId.slice(0,8)}`})),old);
  updateControls();
}
function candidate(){
  const revisionId=$('candidate').value;
  for(const t of state?.targets??[]){const c=t.candidates.find(c=>c.revisionId===revisionId);if(c)return {t,c};}
  throw Error('请选择准确候选');
}
function exactTarget(){
  const {objectId,revisionId}=navigation.context;if(!objectId)return null;
  const t=state.targets.find(t=>t.objectId===objectId);if(!t)throw Error('NAV_TARGET_NOT_FOUND');
  if(revisionId&&!t.candidates.some(c=>c.revisionId===revisionId))throw Error('NAV_REVISION_MISMATCH');
  return t;
}
function highlight(){
  document.querySelectorAll('[data-nav-selected]').forEach(e=>delete e.dataset.navSelected);
  const {objectId,revisionId}=navigation.context;if(!objectId)return;
  const e=[...document.querySelectorAll(revisionId?'#reuseCandidates article':'#reuseCandidates section')].find(e=>e.dataset.objectId===objectId&&(!revisionId||e.dataset.revisionId===revisionId));
  if(!e)throw Error(revisionId?'NAV_REVISION_MISMATCH':'NAV_TARGET_NOT_FOUND');
  e.dataset.navSelected='true';e.tabIndex=-1;e.focus({preventScroll:true});e.scrollIntoView({block:'nearest'});
}
function renderCandidates(){
  $('reuseCandidates').replaceChildren();
  for(const t of state.targets){const section=document.createElement('section');section.dataset.objectId=t.objectId;section.append(text('h3',label(t.objectId,t.basis.requirement.description)));
    for(const c of t.candidates){const card=document.createElement('article');card.dataset.objectId=t.objectId;card.dataset.revisionId=c.revisionId;card.tabIndex=-1;
      const a=text('a','打开此准确版本');a.href=navigation.href('/reuse',{objectId:t.objectId,revisionId:c.revisionId,directionId:null});
      card.append(a,text('p',`${t.state.selection===c.revisionId?'已采用':'独立用途候选'} · ${c.revisionId}`),text('p',`${c.manifest.kind==='video'?'视频':'声音'} · ${c.manifest.usage}`),text('p',`内容散列 ${c.manifest.contentHash}`));
      const detail=document.createElement('details');detail.append(text('summary','准确用途、原来源与接收者'),text('pre',JSON.stringify({basis:t.basis,manifest:c.manifest,origin:c.origin},null,2)));card.append(detail);section.append(card);
    }$('reuseCandidates').append(section);
  }
  if(!state.targets.length)$('reuseCandidates').append(text('p','当前范围没有复用候选。已有来源只表示可明确接收的原素材；接收、批准和采用仍是三个独立动作。'));
}
async function refresh(){
  const oldPlan=$('plan').value,oldSource=$('source').value,oldCandidate=$('candidate').value;
  await navigation.refreshSummary();
  const next=await api('reuse-state',{projectId});
  state={...next,plans:next.plans.filter(p=>navigation.has(p.objectId)),targets:next.targets.filter(t=>navigation.has(t.objectId)),runs:next.runs.filter(r=>navigation.has(r.spec.binding.documentId))};
  const target=exactTarget();
  options('plan',state.plans.filter(p=>p.state.selection).map(p=>({id:p.objectId,label:label(p.objectId,p.name)+' · 采用 '+p.state.selection.slice(0,8)})),oldPlan||target?.basis.planId);
  requirements(oldPlan===$('plan').value);previousPlan=$('plan').value;
  options('source',state.sources.map(s=>({id:s.originHash,label:`${s.kind==='video'?'视频':'声音'} · ${s.provider} / ${s.model} · ${s.contentHash.slice(0,12)}`})),oldSource);
  // A list is not a selection. In particular, an explicit object without a
  // version does not make its newest candidate the selected candidate.
  const exact=navigation.context.revisionId;
  options('candidate',state.targets.flatMap(t=>t.candidates.map(c=>({id:c.revisionId,label:`${label(t.objectId,t.basis.requirement.description)} · ${c.manifest.kind} · ${c.revisionId}`}))),exact??oldCandidate,{placeholder:true});
  if(exact&&$('candidate').value!==exact)throw Error('NAV_REVISION_MISMATCH');
  if(!exact&&navigation.context.objectId&&oldCandidate&&!target.candidates.some(c=>c.revisionId===oldCandidate))$('candidate').value='';
  previousCandidate=$('candidate').value;
  $('authority').textContent=JSON.stringify({currentControl:state.control,
    unknown:state.runs.flatMap(r=>r.workItems.flatMap(w=>w.attempts.filter(a=>['unknown','cancel_requested','late'].includes(a.runtime?.status)).map(a=>({runId:r.runId,attemptId:a.attemptId,status:a.runtime.status,diagnostic:a.runtime.diagnostic})))),
    pendingPlans:state.plans.filter(p=>p.state.head!==p.state.selection).map(p=>p.objectId),blockers:state.sources.length?[]:['NO_VERIFIED_REUSE_SOURCE'],externalCallsEnabled:state.externalCallsEnabled,
    pendingReview:navigation.data.pending.filter(p=>state.targets.some(t=>t.objectId===p.objectId))},null,2);
  renderCandidates();
  let empty=!state.plans.some(p=>p.state.selection)?'当前范围没有已采用的视听方案。先在镜头与方案中保存并独立采用，已有复用候选仍可查看。':!req()?'所选已采用方案没有可复用的视频或对白／旁白需求。请核对准确方案；音乐、音效和环境声可从声音页显式接收本地文件。':!state.sources.length?'当前没有已核验、明确获准的复用来源。请由本机工作区宿主显式配置来源；此页不会扫描文件或发起新的生成。':!state.targets.length?'当前范围尚无复用候选。选择准确已采用需求和已核验来源，填写本次用途后显式接收。':'';
  if(!navigation.actions.includes('edit'))empty+=(empty?' ':'')+'当前成员没有接收新用途的编辑许可；可阅读候选，其他动作按各自许可开放。';
  navigation.showEmpty(empty,[['/av','前往镜头与方案'],['/overview','返回作品总览']]);
  if(!formEdited&&!pending)cleanForm=formValue();
  highlight();updateControls();$('status').textContent='事实已刷新';
}
function updateControls(){
  if(!navigation)return;
  for(const e of document.querySelectorAll('main [data-workspace-action]')){if('disabled' in e)e.disabled=false;if('readOnly' in e)e.readOnly=false;}
  const locked=busy||!!pending;
  for(const id of ['plan','requirement','source','usage','start'])$(id).disabled=locked;
  $('plan').disabled||=!state?.plans.some(p=>p.state.selection);
  $('requirement').disabled||=!version();$('source').disabled||=!state?.sources.length;
  $('receive').disabled=busy||(!pending&&(!version()||!req()||!$('source').value));$('receive').textContent=pending?'重试同一次接收':'接收为新候选';
  $('candidate').disabled=locked||!state?.targets.some(t=>t.candidates.length);
  for(const id of ['preview','reject','approve','adopt'])$(id).disabled=locked||!$('candidate').value;
  $('confirm').disabled=locked||!review;
  $('pendingRequest').hidden=!pending;$('retryPending').disabled=busy||navigation.expired||!navigation.actions.includes('edit');
  navigation.applyPermissions();
}
async function perform(fn){
  if(busy)return;busy=true;updateControls();$('status').textContent='处理中…';
  try{await fn();$('status').textContent='事实已刷新';}catch(e){$('status').textContent=e.message;navigation.reportError(e);}finally{busy=false;updateControls();}
}
async function receive(){
  if(!pending){const p=plan(),v=version(),r=req();if(!p||!v||!r||!$('source').value)throw Error('请选择准确已采用需求与已核验来源');
    const cue=v.proposal.cues.find(c=>c.cueId===r.targetId),t=state.targets.find(t=>t.basis.planId===p.objectId&&t.basis.planRevisionId===v.revisionId&&t.basis.requirement.requirementId===r.requirementId);
    pending={projectId,commandId:crypto.randomUUID(),payload:{branchId:state.branchId,planId:p.objectId,planRevisionId:v.revisionId,requirementId:r.requirementId,objectId:t?.objectId??null,expectedHead:t?.state.head??null,originHash:$('source').value,usage:$('usage').value,timing:r.medium==='audio'?{anchorShotId:cue.shotIds[0],startMs:Number($('start').value),intendedDurationMs:1040}:null}};
  }
  let result;try{result=await api('reuse-receive',pending);}catch(e){if(!uncertain(e))pending=null;throw e;}
  pending=null;formEdited=false;navigation.setTarget({objectId:result.objectId,revisionId:result.revisionId,directionId:null});await refresh();cleanForm=formValue();
}
$('plan').onchange=()=>perform(async()=>{if(dirty()||pending){$('plan').value=previousPlan;throw Error('请先接收或保留当前未确认用途，再切换方案。');}previousPlan=$('plan').value;requirements(false);cleanForm=formValue();});
$('requirement').onchange=()=>{formEdited=true;updateControls();};
$('source').onchange=()=>{formEdited=true;updateControls();};
for(const id of ['usage','start'])$(id).addEventListener('input',()=>{formEdited=true;updateControls();});
$('candidate').onchange=()=>perform(async()=>{if(dirty()||pending){$('candidate').value=previousCandidate;throw Error('请先接收或保留当前未确认用途，再切换准确候选。');}const value=$('candidate').value;if(!value){navigation.setTarget({objectId:null,revisionId:null,directionId:null});previousCandidate='';highlight();return;}const {t,c}=candidate();navigation.setTarget({objectId:t.objectId,revisionId:c.revisionId,directionId:null});previousCandidate=value;stop();$('screen').replaceChildren();$('origin').textContent='';highlight();});
$('receive').onclick=()=>perform(receive);$('retryPending').onclick=()=>perform(receive);
$('preview').onclick=()=>perform(async()=>{const {t,c}=candidate();navigation.setTarget({objectId:t.objectId,revisionId:c.revisionId,directionId:null});previousCandidate=c.revisionId;highlight();
  const r=await api('reuse-bytes',{projectId,objectId:t.objectId,revisionId:c.revisionId});stop();if(blobURL)URL.revokeObjectURL(blobURL);blobURL=URL.createObjectURL(new Blob([Uint8Array.from(atob(r.base64),c=>c.charCodeAt(0))],{type:r.manifest.mimeType}));
  const el=document.createElement(r.manifest.kind==='video'?'video':'audio');el.controls=true;el.src=blobURL;el.preload='metadata';el.setAttribute('aria-label',label(t.objectId,t.basis.requirement.description));$('screen').replaceChildren(el);$('origin').textContent=JSON.stringify({manifest:r.manifest,origin:r.origin},null,2);
});
for(const [id,action] of [['reject','rejectRevision'],['approve','approveRevision'],['adopt','adoptRevision']])$(id).onclick=()=>perform(async()=>{const {t,c}=candidate();navigation.setTarget({objectId:t.objectId,revisionId:c.revisionId,directionId:null});previousCandidate=c.revisionId;highlight();
  review=await api('review',{projectId,objectId:t.objectId,revisionId:c.revisionId,expectedSelection:t.state.selectionVersion,action,baseline:'current',reason:'明确新用途的独立审阅'});$('confirm').dataset.action=action;$('reviewText').textContent=JSON.stringify(review.view,null,2);$('review').showModal();
});
$('confirm').onclick=()=>perform(async()=>{await api('confirm',{reviewId:review.reviewId,answer:review.challenge});$('review').close();review=null;await refresh();});
$('cancel').onclick=()=>perform(async()=>{const current=review;review=null;$('review').close();try{await api('confirm',{reviewId:current.reviewId,answer:''});}catch(e){if((e.code??e.message)!=='REVIEW_DECLINED')throw e;}});
$('review').oncancel=e=>{e.preventDefault();$('cancel').click();};
navigation=createNavigation({onEnter:async nav=>{projectId=nav.context.projectId;await refresh();},hasUnconfirmed:unconfirmed,
  onReenter:async nav=>{projectId=nav.context.projectId;review=null;$('review').close();if(!unconfirmed())await refresh();updateControls();},
  onExpire:()=>{stop();review=null;$('review').close();updateControls();}});
navigation.registerActions({edit:['#receive','#usage','#source','#start','#requirement'],approveRevision:['#reject','#approve','[data-action="rejectRevision"]','[data-action="approveRevision"]'],adoptRevision:['#adopt','[data-action="adoptRevision"]']});
updateControls();await navigation.start();
