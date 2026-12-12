import { composeEdit } from '/edit-compose.mjs';
import { adjustEdit, adjustmentFields } from '/edit-adjust.mjs';
import { EditPlayer } from '/edit-player.js';
import { createNavigation } from './navigation.js';
const $=id=>document.getElementById(id),uuid=()=>crypto.randomUUID(),storageKey='workbench-edit-adjustment/v1';
let state,projectId,materials=[],editMaterials=[],review,player,pending=null,busy=false,actorId,sessionInfo,expired=false,draft=null,timer,navigation,createDirty=false;
const node=(tag,text)=>{const e=document.createElement(tag);e.textContent=text;return e;};
const option=(value,text)=>{const e=node('option',text);e.value=value;return e;};
const plan=()=>state?.plans.find(p=>p.objectId===$('plan').value),edit=()=>state?.edits.find(p=>p.objectId===$('edit').value),version=()=>edit()?.versions.find(v=>v.revisionId===$('revision').value);
const dirty=()=>!!draft?.dirty||!!pending;
function remember(){try{if(dirty())sessionStorage.setItem(storageKey,JSON.stringify({schema:'edit-adjustment/v1',actorId,projectId,draft,pending}));else if(readRemembered()?.actorId===actorId)sessionStorage.removeItem(storageKey);}catch{$('draftStatus').textContent='本机暂存不可用；请下载未确认调整，离开前保存';}}
function readRemembered(){try{return JSON.parse(sessionStorage.getItem(storageKey));}catch{return null;}}
function lock(){
 const blocked=busy||expired;for(const id of ['project','edit','revision'])$(id).disabled=busy||dirty();
 for(const id of ['create','save','approve','adopt','preview','load'])$(id).disabled=blocked||(id==='save'?!draft:dirty());
 $('create').disabled=blocked||!!draft?.dirty||!!pending&&pending.kind!=='create';
 if(!state?.actions.includes('edit'))for(const id of ['create','save','preview'])$(id).disabled=true;
 $('approve').disabled ||= !state?.actions.includes('approveRevision');$('adopt').disabled ||= !state?.actions.includes('adoptRevision');
 for(const e of document.querySelectorAll('#clipAdjustments input,#soundAdjustments input,#clipAdjustments button'))e.disabled=blocked||!!pending||!state?.actions.includes('edit');
 for(const e of document.querySelectorAll('#choices input,#choices select,#soundChoices select,#name,#plan,#planRevision'))e.disabled=blocked||dirty()||!state?.actions.includes('edit');
 $('play').disabled=blocked||dirty()||!player?.loaded;$('reenter').disabled=busy;
 $('rebase').hidden=!draft?.conflict;$('rebase').disabled=blocked;$('discard').disabled=busy;
 for(const id of ['save','approve','adopt','preview','load'])$(id).disabled ||= !version();
 $('create').disabled ||= !plan()||!$('planRevision').value;
 navigation?.applyPermissions();
}
function expire(message){expired=true;player?.stop();$('sessionStatus').textContent=message+'；已确认保存仍在项目中，未确认调整留在此页。请取得原成员的新链接。';if($('review').open)$('review').close();review=null;if(draft||pending)remember();lock();$('sessionStatus').scrollIntoView({block:'center'});}
async function api(path,p={}){
 let v;try{const r=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(p),signal:AbortSignal.timeout(15000)});v=await r.json();}catch{throw Error('连接未确认；调整与原请求键已保留，请重新进入后重试');}
 if(!v.ok){if(path!=='connect'&&['SESSION_EXPIRED','INVALID_MEMBER_SESSION','FORBIDDEN'].includes(v.error.code))expire(v.error.code);const e=Error(v.error.code);e.code=v.error.code;throw e;}return v.result;
}
const request=(path,p={})=>api(path,{projectId,...p});
async function syncSession(){
 const s=await api('session');if(actorId&&s.actorId!==actorId)throw Error('SESSION_MEMBER_MISMATCH');actorId=s.actorId;sessionInfo=s;
 const e=s.projects.find(p=>p.projectId===projectId);if(!e)throw Error('PROJECT_NOT_ALLOWED');clearTimeout(timer);
 if(e.invalid||e.expired){expire(e.code??'SESSION_EXPIRED');return false;}
 expired=false;$('sessionStatus').textContent=`成员 ${actorId}；本机持续会话；操作按当前权限执行`;
 timer=setTimeout(()=>syncSession().catch(e=>expire(e.message)),15000);lock();return true;
}
async function perform(f){if(busy)return;busy=true;lock();try{$('status').textContent='处理中…';await f();$('status').textContent='事实已刷新';}catch(e){$('status').textContent=e.message;navigation?.reportError(e);$('status').scrollIntoView({block:'nearest'});}finally{busy=false;lock();}}
async function closePlayer(){const old=player;player=null;window.editPlayer=null;if(old)await old.close();$('play').disabled=true;$('stop').disabled=true;$('screen').replaceChildren();$('playStatus').textContent='';$('clock').textContent='';}
function preserveSelect(el,items,previous){el.replaceChildren(...items);if([...el.options].some(o=>o.value===previous))el.value=previous;}
async function refresh(preferredEdit,preferredRevision){
 const oldPlan=$('plan').value,oldEdit=draft?.objectId??preferredEdit??navigation.context.objectId??$('edit').value,oldRev=draft?.sourceRevisionId??preferredRevision??navigation.context.revisionId??$('revision').value;
 await closePlayer();state=await request('edit-state');state.plans=state.plans.filter(p=>navigation.inScope(p.episodeId));state.edits=state.edits.filter(p=>navigation.inScope(p.episodeId));
 if(oldEdit&&!state.edits.some(p=>p.objectId===oldEdit))throw Object.assign(Error('NAV_TARGET_NOT_FOUND'),{code:'NAV_TARGET_NOT_FOUND'});
 const origin=navigation.context;
 if(origin.planId&&!state.plans.some(p=>p.objectId===origin.planId&&p.versions.some(v=>v.revisionId===origin.planRevisionId)))throw Object.assign(Error('NAV_REVISION_MISMATCH'),{code:'NAV_REVISION_MISMATCH'});
 preserveSelect($('plan'),state.plans.map(p=>option(p.objectId,navigation.label(p.objectId,p.name)+(p.episodeId?' · 分集方案':' · 作品级方案'))),oldPlan||origin.planId);await planChanged();
 if(origin.planId&&oldPlan===''){$('planRevision').value=origin.planRevisionId;await choices();}
 if(origin.planId&&!oldEdit){$('edit').replaceChildren(option('','此入口用于所选方案的新计划'));$('revision').replaceChildren();draft=null;await renderVersion();}
 else{preserveSelect($('edit'),state.edits.map(p=>option(p.objectId,navigation.label(p.objectId,p.name))),oldEdit);await renderVersions(oldRev);}
 navigation.showEmpty(!state.edits.length?'当前范围还没有看片计划。已有视听方案与采用素材时，可在下方主动选择准确版本建立计划；缺少素材时请先进入对应内容。':'',[['/av','镜头与方案'],['/images','图片'],['/videos','视频'],['/audio','声音']]);
}
async function planChanged(){const p=plan();if(!p){$('choices').replaceChildren();return;}preserveSelect($('planRevision'),p.versions.map(v=>option(v.revisionId,v.revisionId+(v.revisionId===p.state.selection?' · 已采用':' · 未采用'))),p.state.selection);await choices();}
function materialSelect(items){const select=document.createElement('select');select.append(option('','缺失 / 暂不选择'));for(const m of items)select.append(option(m.reference.revisionId,`${m.kind==='still'?'主动静帧':m.kind==='video'?'视频':'声音'} · ${m.adopted?'已采用':'未采用'} · ${m.reference.revisionId} ${m.issues.map(i=>i.code).join(' ')}`));const adopted=items.filter(m=>m.adopted&&m.readable);if(adopted.length===1&&adopted[0].kind!=='still')select.value=adopted[0].reference.revisionId;return select;}
async function choices(){const p=plan(),v=p?.versions.find(v=>v.revisionId===$('planRevision').value);if(!v)return;materials=await request('edit-materials',{planId:p.objectId,planRevisionId:v.revisionId});$('choices').replaceChildren();$('soundChoices').replaceChildren();
 for(const s of v.proposal.shots){const line=node('label',s.description+' · '+s.shotId),check=document.createElement('input');check.type='checkbox';check.checked=true;check.value=s.shotId;const select=materialSelect(materials.filter(m=>['video','still'].includes(m.kind)&&m.basis.requirement.targetId===s.shotId));select.dataset.shotId=s.shotId;line.prepend(check);line.append(select);$('choices').append(line);}
 for(const c of v.proposal.cues){const line=node('label',`${c.kind} · ${c.cueId}`),select=materialSelect(materials.filter(m=>m.kind==='audio'&&m.basis.cue.cueId===c.cueId));select.dataset.cueId=c.cueId;line.append(select);$('soundChoices').append(line);}
}
async function renderVersions(previous){const e=edit();if(previous&&!e?.versions.some(v=>v.revisionId===previous))throw Object.assign(Error('NAV_REVISION_MISMATCH'),{code:'NAV_REVISION_MISMATCH'});preserveSelect($('revision'),(e?.versions??[]).map(v=>option(v.revisionId,v.revisionId+(v.revisionId===e.state.selection?' · 正式采用':''))),previous||e?.state.head);await renderVersion();}
async function renderVersion(){
 const e=edit(),v=version();if(draft&&!v)throw Error('所暂存的准确历史修订未找到；调整仍保留，请核对作品或下载');
 $('facts').textContent=e?`保存头 ${e.state.head}；正式采用 ${e.state.selection??'尚未采用'}；预览选中 ${e.state.preview??'未选中'}`:'尚无计划';$('detail').textContent=v?JSON.stringify(v,null,2):'';$('diagnostics').textContent='';
 if(!draft&&v)draft={objectId:e.objectId,sourceRevisionId:v.revisionId,expectedHead:e.state.head,proposal:structuredClone(v.proposal),raw:adjustmentFields(v.proposal),dirty:false};
 if(draft){editMaterials=await request('edit-materials',{planId:draft.proposal.plan.objectId,planRevisionId:draft.proposal.plan.revisionId});renderAdjustments();}else{$('clipAdjustments').replaceChildren();$('soundAdjustments').replaceChildren();}
 renderTimeline(v?.proposal);if(e)navigation.setTarget({objectId:e.objectId,revisionId:v?.revisionId??null});lock();
}
function renderTimeline(p){$('timeline').replaceChildren(...(p?.clips??[]).map(c=>node('li',`${c.shotId} · ${c.kind==='still'?'主动静帧':'视频'} · ${c.startTick/1000000}–${(c.startTick+c.durationTicks)/1000000} 秒 · ${c.material?.revisionId??'缺素材'}`)));$('sounds').replaceChildren(...(p?.sounds??[]).map(s=>node('li',`${s.cueId} · ${s.startTick/1000000}–${(s.startTick+s.durationTicks)/1000000} 秒 · 增益 ${s.gain} · ${s.material?.revisionId??'缺声音'}`)));}
function draftChanged(){draft.dirty=true;draft.conflict=false;player?.stop();try{const p=adjustEdit(draft.proposal,draft.raw,editMaterials);renderTimeline(p);$('draftStatus').textContent='未确认调整 · 保存新修订后可看片；声音绝对起点保持显式值';}catch(e){$('draftStatus').textContent='未确认调整 · '+e.message;}remember();lock();}
function field(group,id,key,label,step='1'){
 const l=node('label',label),input=document.createElement('input');input.type='number';input.min='0';input.step=step;input.value=draft.raw[group][id][key];input.dataset.group=group;input.dataset.id=id;input.dataset.field=key;
 input.oninput=()=>{draft.raw[group][id][key]=input.value;draftChanged();};l.append(input);return l;
}
function renderAdjustments(){
 $('clipAdjustments').replaceChildren();$('soundAdjustments').replaceChildren();
 draft.proposal.clips.forEach((c,i)=>{const line=node('div',`${i+1} · ${c.shotId} · ${c.kind==='still'?'主动静帧':'视频'} · ${c.material?.revisionId??'缺素材'}`);line.className='adjust-row';
  for(const [label,delta] of [['上移',-1],['下移',1]]){const b=node('button',label);b.dataset.shotId=c.shotId;b.dataset.move=String(delta);b.onclick=()=>{const j=i+delta;if(j<0||j>=draft.proposal.clips.length)return;[draft.proposal.clips[i],draft.proposal.clips[j]]=[draft.proposal.clips[j],draft.proposal.clips[i]];draftChanged();renderAdjustments();lock();};line.append(b);}
  if(c.kind==='still')line.append(field('clips',c.shotId,'duration','静帧长度（秒）','0.000001'));else if(c.material)line.append(field('clips',c.shotId,'sourceIn','视频源入点（帧）'),field('clips',c.shotId,'sourceOut','视频源出点（帧，不含）'));
  $('clipAdjustments').append(line);
 });
 for(const s of draft.proposal.sounds){const line=node('div',`${s.cueId} · 锚点 ${s.anchorShotId} · ${s.material?.revisionId??'缺声音'}`);line.className='adjust-row';line.append(field('sounds',s.cueId,'start','声音起点（全片秒数）','0.000001'));if(s.material)line.append(field('sounds',s.cueId,'sourceIn','声音源入点（采样）'),field('sounds',s.cueId,'length','声音长度（采样）'));line.append(field('sounds',s.cueId,'gain','增益（0–2）','0.01'));$('soundAdjustments').append(line);}
 $('draftStatus').textContent=draft.dirty?'未确认调整已留在此页和本标签暂存；保存新修订后可看片':'所看修订已确认保存；可调整后另存';
}
function requireClean(){if(dirty())throw Error('请先保存调整或明确放弃；已保留未确认内容');}
$('create').onclick=()=>perform(async()=>{
 if(draft?.dirty||pending&&pending.kind!=='create')throw Error('请先保存或放弃现有调整');
 if(!pending){const p=plan(),v=p.versions.find(v=>v.revisionId===$('planRevision').value),shotIds=[...$('choices').querySelectorAll('input:checked')].map(x=>x.value);if(!shotIds.length)throw Error('请选择镜头范围');const visuals=[...$('choices').querySelectorAll('select')].map(x=>({shotId:x.dataset.shotId,kind:materials.find(m=>m.reference.revisionId===x.value)?.kind??'video',materialRevisionId:x.value})),sounds=[...$('soundChoices').querySelectorAll('select')].map(x=>({cueId:x.dataset.cueId,materialRevisionId:x.value}));pending={kind:'create',payload:{commandId:uuid(),name:$('name').value,proposal:composeEdit({projectId,episodeId:p.episodeId,plan:{objectId:p.objectId,revisionId:v.revisionId,contentHash:v.contentHash},shotIds,visuals,materials,sounds,cues:v.proposal.cues})}};remember();}
 const r=await request('edit-create',pending.payload);pending=null;draft=null;createDirty=false;remember();await navigation.refreshSummary();await refresh(r.objectId,r.revisionId);
});
$('save').onclick=()=>perform(async()=>{
 if(pending&&pending.kind!=='save')throw Error('请重试原新计划请求');
 if(!pending){pending={kind:'save',payload:{commandId:uuid(),objectId:draft.objectId,expectedHead:draft.expectedHead,sourceRevisionId:draft.sourceRevisionId,proposal:adjustEdit(draft.proposal,draft.raw,editMaterials)}};remember();}
 let r;try{r=await request('edit-save',pending.payload);}catch(e){if(e.code==='HEAD_CONFLICT'){pending=null;draft.dirty=true;draft.conflict=true;remember();$('draftStatus').textContent='保存头已改变，调整全文保留；刷新核对后可明确从当前头另存';}else if(e.code&&!['SESSION_EXPIRED','INVALID_MEMBER_SESSION','FORBIDDEN'].includes(e.code)){pending=null;remember();}throw e;}
 pending=null;draft=null;remember();await refresh(r.objectId,r.revisionId);
});
$('rebase').onclick=()=>perform(async()=>{if(!draft?.conflict)return;await refresh();draft.expectedHead=edit().state.head;draft.conflict=false;draft.dirty=true;remember();$('draftStatus').textContent='已明确采用当前保存头作CAS基线，历史来源保持；请保存新修订';});
$('discard').onclick=()=>perform(async()=>{if(pending)throw Error('原请求尚未确认；请先重试同一次保存，不能静默丢弃请求。');draft=null;createDirty=false;remember();await closePlayer();await renderVersion();});
$('preview').onclick=()=>perform(async()=>{requireClean();await request('edit-preview',{commandId:uuid(),objectId:edit().objectId,revisionId:version().revisionId});draft=null;await refresh();});
for(const [button,action] of [['approve','approveRevision'],['adopt','adoptRevision']])$(button).onclick=()=>perform(async()=>{requireClean();const e=edit(),v=version();review=await request('review',{objectId:e.objectId,revisionId:v.revisionId,expectedSelection:e.state.selectionVersion,baseline:$('retain').checked?'retain':'current',reason:'核对准确编辑计划及素材时间关系',action});$('reviewText').textContent=JSON.stringify(review.view,null,2);$('review').showModal();});
$('confirm').onclick=()=>perform(async()=>{await api('confirm',{reviewId:review.reviewId,answer:review.challenge});$('review').close();draft=null;await refresh();});const dismissReview=async()=>{const pending=review;review=null;$('review').close();if(pending)await api('confirm',{reviewId:pending.reviewId,answer:''}).catch(e=>{if((e.code??e.message)!=='REVIEW_DECLINED')throw e;});};$('dismiss').onclick=()=>perform(dismissReview);$('review').oncancel=e=>{e.preventDefault();perform(dismissReview);};
$('load').onclick=()=>perform(async()=>{requireClean();await closePlayer();const e=edit(),v=version(),mode=$('mode').value;if(!v)throw Error('请选择计划修订');const input={objectId:e.objectId,revisionId:v.revisionId,mode},p=await request('edit-playback',input);$('diagnostics').textContent=`${mode==='formal'?'正式看片':'候选 / 旧基线预览'} · `+(p.issues.length?p.issues.map(i=>`${i.code} ${i.shotId??i.cueId??i.objectId??''}`).join('；'):'准确采用素材齐全');$('detail').textContent=JSON.stringify(p,null,2);if(!p.ready)throw Error('计划存在阻塞，请核对素材诊断');player=new EditPlayer($('screen'),(message,t)=>{$('playStatus').textContent=message;if(t)$('clock').textContent=`时间 ${(t.tick/1000000).toFixed(3)} 秒 · 镜头 ${t.shotId} · 声音 ${t.activeCueIds.join(', ')||'当前无 Cue'} · 实际声音电平 ${t.rms.toFixed(4)}`;});window.editPlayer=player;try{await player.load(p,async materialRevisionId=>{const r=await request('edit-bytes',{...input,materialRevisionId});return Uint8Array.from(atob(r.base64),x=>x.charCodeAt(0));});$('stop').disabled=false;}catch(e){await closePlayer();throw e;}});
$('play').onclick=()=>perform(async()=>{await syncSession();if(expired)throw Error('SESSION_EXPIRED');await player.play();});$('stop').onclick=()=>{player?.stop();$('playStatus').textContent='播放已停止；再次播放从头开始';};
$('refresh').onclick=()=>perform(async()=>{if(createDirty)throw Error('新计划表单尚未保存，请先保存或明确放弃。');await navigation.refreshSummary();await refresh();});$('plan').onchange=()=>perform(planChanged);$('planRevision').onchange=()=>perform(choices);$('edit').onchange=()=>perform(async()=>{requireClean();draft=null;await closePlayer();await renderVersions();});$('revision').onchange=()=>perform(async()=>{requireClean();draft=null;await closePlayer();await renderVersion();});$('mode').onchange=()=>perform(closePlayer);
$('reenter').onclick=()=>perform(async()=>{
 await navigation.reenter($('reentryLink').value);$('reentryLink').value='';if(expired)throw Error('SESSION_EXPIRED');
});
$('exportDraft').onclick=()=>{const value={schema:'edit-adjustment/v1',actorId,projectId,draft,pending};const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='未确认视听调整.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
async function restoreBuffer(value){
 if(value?.schema!=='edit-adjustment/v1'||value.actorId!==actorId||!sessionInfo.projects.some(p=>p.projectId===value.projectId))throw Error('暂存成员或作品不匹配；未恢复、未提交');
 if(value.projectId!==navigation.context.projectId||navigation.context.objectId&&value.draft?.objectId!==navigation.context.objectId||navigation.context.revisionId&&value.draft?.sourceRevisionId!==navigation.context.revisionId)throw Error('标签暂存与指定作品或版本不一致；未改选其他对象，请返回原准确位置恢复，或先下载未确认调整。');
 if(value.draft){const d=value.draft;if(!d.objectId||!d.sourceRevisionId||!d.proposal||!d.raw)throw Error('调整文件不完整');}
 projectId=value.projectId;$('project').value=projectId;draft=value.draft;pending=value.pending;remember();await refresh();
}
$('importDraft').onchange=()=>perform(async()=>{requireClean();const file=$('importDraft').files[0];if(!file||file.size>1024*1024)throw Error('调整文件不可读取或过大');await restoreBuffer(JSON.parse(await file.text()));$('importDraft').value='';});
async function enterEditor(){
 await syncSession();const value=readRemembered();
 if(value&&value.actorId!==actorId){$('draftStatus').textContent='此标签有其他成员暂存，未恢复；请使用独立浏览器配置';throw Error('暂存成员不匹配，原内容保留');}
 if(expired){
   $('project').replaceChildren(...sessionInfo.projects.map(p=>option(p.projectId,p.projectId)));
   if(value&&sessionInfo.projects.some(p=>p.projectId===value.projectId)){projectId=value.projectId;$('project').value=projectId;draft=value.draft;pending=value.pending;if(draft)renderAdjustments();}lock();return;
 }
 const projects=await api('projects');preserveSelect($('project'),projects.map(p=>option(p.project.projectId,p.project.name)),projectId);$('project').value=projectId;
 if(value)await restoreBuffer(value);else await refresh();
}
window.addEventListener('beforeunload',event=>{if(dirty()||createDirty||readRemembered()?.actorId===actorId){if(draft||pending)remember();event.preventDefault();event.returnValue='';}});
window.addEventListener('pagehide',()=>{player?.stop();if(draft||pending)remember();clearTimeout(timer);});
for(const id of ['name','choices','soundChoices'])$(id).addEventListener('input',()=>{createDirty=true;});
navigation=createNavigation({hasUnconfirmed:()=>dirty()||createDirty,canLeave:()=>{if(dirty()||createDirty){$('draftStatus').textContent='有未确认的调整或新计划表单；请先保存，重试原请求，或明确放弃后再切页。';remember();return false;}return true;},onEnter:async nav=>{projectId=nav.context.projectId;actorId=nav.session.actorId;if(nav.context.playbackMode==='preview')$('mode').value='preview';await enterEditor();$('status').textContent='事实已刷新';},onReenter:async()=>{await syncSession();if(!state){await enterEditor();}lock();$('status').textContent='事实已刷新';},onExpire:code=>{const value=readRemembered();actorId??=navigation.session?.actorId;projectId??=navigation.context.projectId;sessionInfo??=navigation.session;if(!state&&value?.actorId===actorId&&value.projectId===projectId&&(!navigation.context.objectId||value.draft?.objectId===navigation.context.objectId)){draft=value.draft;pending=value.pending;if(draft)renderAdjustments();}expire(code);return !!draft||!!pending;}});
navigation.registerActions({edit:['#create','#save','#preview','#clipAdjustments input','#soundAdjustments input','#clipAdjustments button'],approveRevision:['#approve'],adoptRevision:['#adopt']});
await navigation.start();
