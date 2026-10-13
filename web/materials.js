import {createNavigation,workspaceRequest as api} from './navigation.js';
import {locationURL,readLocation,shortId} from './navigation-state.js';
const $=id=>document.getElementById(id),node=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;};
const mediums={image:'图片',video:'视频',audio:'声音'},sources={generated:'生成接收',local:'本地接收',reuse:'获授权复用'},actions={approveRevision:'批准',rejectRevision:'拒用',adoptRevision:'正式采用'};
const issueText={EDIT_STALE_INPUTS:'准确输入的正式采用已变化或未采用',EDIT_MATERIAL_UNADOPTED:'此候选尚未采用',EDIT_MATERIAL_NOT_CURRENT:'此目标已采用其他版本',MISSING_CONTENT:'原素材字节缺失',CORRUPT_CONTENT:'原素材字节损坏',MEDIA_RECORD_UNREADABLE:'素材接收记录无法核对'};
let navigation,plans=[],data=null,selected=null,compared=null,busy=false,pending=null,review=null,urls=[],renderGeneration=0,contextConfirmed=false,recovery=false;
const uncertain=e=>e.network||['NAV_CONNECTION','SESSION_EXPIRED','INVALID_MEMBER_SESSION','FORBIDDEN'].includes(e.code);
const key=c=>c?c.objectId+':'+c.revisionId:null;
const scope=()=>({projectId:navigation.context.projectId,planId:$('material-plan').value,planRevisionId:$('material-version').value,requirementId:$('material-requirement').value});
const dirty=()=>!!$('material-note').value||$('material-retain').checked;
const unconfirmed=()=>busy||!!pending||dirty();
const stop=()=>document.querySelectorAll('video,audio').forEach(e=>e.pause());
function revoke(){stop();urls.forEach(URL.revokeObjectURL);urls=[];renderGeneration++;}
function bufferKey(){return 'workbench-material-buffer/v1/'+navigation.session.actorId+'/'+navigation.context.projectId;}
function persist(){if(recovery)return;try{if(dirty()||pending)sessionStorage.setItem(bufferKey(),JSON.stringify({scope:scope(),episode:navigation.context.episode,candidate:key(selected),note:$('material-note').value,retain:$('material-retain').checked,pending}));else sessionStorage.removeItem(bufferKey());}catch{$('material-buffer').textContent='标签暂存不可用，请复制或下载未确认意见。';}}
function update(){
  $('material-pending').hidden=!pending;
  $('material-buffer').textContent=dirty()?'意见尚未独立保存，仅在本标签暂存；可下载后带回 Codex 或准确返修入口。':'';
  for(const e of document.querySelectorAll('[data-review]')){e.disabled=busy||!!pending||!contextConfirmed||recovery||!selected?.readable||navigation.expired||(e.dataset.review==='adoptRevision'&&(selected.review!=='approved'||selected.adopted));}
  for(const id of ['material-plan','material-version','material-requirement','material-refresh'])$(id).disabled=busy||!!pending;
  $('material-confirm').disabled=busy||navigation.expired;navigation.applyPermissions();
  for(const id of ['material-clear','material-download'])$(id).disabled=recovery;
}
function error(e){$('material-status').textContent='未完成：'+(issueText[e.code]??e.message);navigation.reportError(e);update();}
async function perform(fn){if(busy)return;busy=true;update();try{await fn();}catch(e){error(e);}finally{busy=false;update();}}
function options(id,rows,value){const e=$(id);e.replaceChildren(new Option('请选择准确位置',''),...rows.map(r=>new Option(r.label,r.id)));if(value){if(!rows.some(r=>r.id===value))throw Object.assign(Error('原位置不属于当前范围；没有改选其他版本。'),{code:'NAV_REVISION_MISMATCH'});e.value=value;}}
const plan=()=>plans.find(p=>p.objectId===$('material-plan').value),version=()=>plan()?.versions.find(v=>v.revisionId===$('material-version').value);
function versions(wanted){options('material-version',(plan()?.versions??[]).map(v=>({id:v.revisionId,label:`版本 ${shortId(v.revisionId)}${plan().state.selection===v.revisionId?' · 当前采用':plan().state.head===v.revisionId?' · 最新保存':' · 历史保存'}`})),wanted);}
function requirements(wanted){options('material-requirement',(version()?.proposal.requirements??[]).map(r=>({id:r.requirementId,label:`${mediums[r.medium]} · ${r.description} · ${shortId(r.requirementId)}`})),wanted);}
function remember(){navigation.setTarget({objectId:selected?.objectId??null,revisionId:selected?.revisionId??null,planId:scope().planId||null,planRevisionId:scope().planRevisionId||null,requirementId:scope().requirementId||null,compareObjectId:compared?.objectId??null,compareRevisionId:compared?.revisionId??null});}
function origin(){return locationURL({...navigation.context,path:'/materials',returnTo:null});}
function link(label,path,target){const a=node('a',label,'av-link');a.href=locationURL({path,projectId:scope().projectId,episode:navigation.context.episode,returnTo:origin(),...target});return a;}
function status(c){return [c.adopted?'当前采用':{pending:'待审',approved:'已批准 · 未采用',rejected:'已拒用'}[c.review],c.adopted&&c.review==='rejected'?'已拒用（原采用保留）':null,!c.exactPlan?'旧方案来源 '+shortId(c.basis.planRevisionId):null,!c.readable?'不可读取':null].filter(Boolean).join(' · ');}
function provenance(c){const m=c.manifest;
  if(c.source==='local')return `${m.source?.description??'来源未提供'}；作者 ${m.source?.creator??'未知'}；渠道 ${m.source?.origin??'未知'}；许可 ${m.source?.permission??'未知'}；接收者 ${m.receiver?.name??'未知'}`;
  if(c.source==='reuse')return `原来源 ${c.origin?.sourceManifest?.provider??'未知'} / ${c.origin?.sourceManifest?.model??'未知'}；许可 ${c.origin?.permission??'未知'}；本次用途 ${m.usage??'未知'}；源证据 ${shortId(m.originHash)}；接收者 ${m.receiver?.name??'未知'}；未产生新供应商调用`;
  return `提供方 ${m.provider??c.basis.config?.provider??'未知'} / 模型 ${m.model??c.basis.config?.model??'未知'}；适配版本 ${m.adapterVersion??c.basis.config?.adapterVersion??'未知'}；请求 ${shortId(m.requestId)}`;
}
function dimensions(c){const m=c.manifest;return c.kind==='image'?`${m.width} × ${m.height}`:c.kind==='video'?`${m.width} × ${m.height} · ${m.frameCount} 帧 · ${(m.frameCount/m.fps).toFixed(2)} 秒`:`${m.sampleRate} Hz · ${m.sampleFrames} 采样 · ${(m.sampleFrames/m.sampleRate).toFixed(2)} 秒`;}
function choose(c,comparison=false){if(unconfirmed()||recovery||!contextConfirmed){error(Error('请先读取准确需求、回到未确认意见或核对当前请求，再换候选。'));return;}if(comparison){if(!selected){selected=c;compared=null;}else compared=key(c)===key(selected)?null:c;}else{selected=c;if(key(compared)===key(c))compared=null;}remember();render();}
async function preview(c,container,generation){
  if(!c.readable){container.append(node('p','无法读取此准确素材，请核对原接收记录。','av-warning'));return;}
  const statusNode=node('p','正在读取准确素材…');container.append(statusNode);
  try{const bytes=await api('material-bytes',{...scope(),objectId:c.objectId,revisionId:c.revisionId});if(generation!==renderGeneration)return;
    const raw=Uint8Array.from(atob(bytes.base64),c=>c.charCodeAt(0)),url=URL.createObjectURL(new Blob([raw],{type:{image:'image/png',video:'video/mp4',audio:'audio/wav'}[c.kind]}));urls.push(url);
    const media=document.createElement(c.kind==='image'?'img':c.kind);media.src=url;media.dataset.revisionId=c.revisionId;
    if(c.kind==='image'){media.alt=`${data.requirement.description} · ${sources[c.source]} · 版本 ${shortId(c.revisionId)}`;await media.decode();}else{media.controls=true;media.preload='metadata';media.onplay=()=>{if(navigation.expired)media.pause();else document.querySelectorAll('audio,video').forEach(e=>{if(e!==media)e.pause();});};media.onerror=()=>{statusNode.textContent='浏览器无法解码这份准确素材；未改选其他候选。';};}
    statusNode.textContent='';container.append(media);
  }catch(e){if(generation!==renderGeneration)return;statusNode.textContent='预览未完成：'+(issueText[e.code]??e.code??e.message);if(uncertain(e))navigation.reportError(e);}
}
function render(){
  revoke();const generation=renderGeneration;
  $('material-list').replaceChildren();$('material-comparison').replaceChildren();$('material-context').hidden=!data;$('material-decision').hidden=!selected;
  if(!data){$('material-count').textContent='未选择需求';$('material-list').append(node('p','选择准确方案、版本与一个镜头或声音需求。'));return;}
  $('material-context').replaceChildren(node('span',`${mediums[data.requirement.medium]} · 准确需求`,'eyebrow'),node('h2',data.requirement.description),node('p',`${data.target?.description??data.target?.instruction??'目标'} · ${data.plan.name} · 方案版本 ${shortId(data.plan.revisionId)}${data.plan.state.selection===data.plan.revisionId?' · 当前采用方案':' · 历史或未采用方案，旧素材仍可查看'}`));
  $('material-context').append(link('回到镜头与声音','/av',{objectId:data.plan.objectId,revisionId:data.plan.revisionId,...(data.requirement.targetType==='shot'?{shotId:data.requirement.targetId}:{cueId:data.requirement.targetId}),...(navigation.context.avShotId?{shotId:navigation.context.avShotId}:{}),...(navigation.context.avCueId?{cueId:navigation.context.avCueId}:{})}));
  if(data.requirement.targetType==='cue')$('material-context').append(node('p',data.target.shotIds.length===0?'独立声音 · 尚未关联镜头；现有接收与生产需要准确镜头时间锚点。':data.target.shotIds.length>1?'独立声音需求 · 跨 '+data.target.shotIds.length+' 个镜头':'独立声音需求 · 已有准确镜头时间锚点'));
  $('material-count').textContent=`${data.candidates.filter(c=>c.exactPlan).length} 当前需求 · ${data.candidates.filter(c=>!c.exactPlan).length} 旧方案`;
  for(const historical of [false,true]){const group=data.candidates.filter(c=>!c.exactPlan===historical);if(!group.length)continue;$('material-list').append(node('h3',historical?'旧方案来源 · 保留准确输入':'此准确方案下的素材'));
    for(const c of group){const row=node('article',null,'material-row');row.dataset.revisionId=c.revisionId;row.dataset.objectId=c.objectId;row.dataset.source=c.source;row.append(node('span',sources[c.source],'badge'),node('h3',c.name),node('p',status(c)),node('p',`${dimensions(c)} · 素材 ${shortId(c.objectId)} / 版本 ${shortId(c.revisionId)}`));
      const open=node('button','查看'),compare=node('button',key(compared)===key(c)?'移出比较':'加入比较');open.setAttribute('aria-pressed',String(key(selected)===key(c)));compare.setAttribute('aria-pressed',String(key(compared)===key(c)));open.onclick=()=>choose(c);compare.onclick=()=>choose(c,true);row.append(open,compare);$('material-list').append(row);}
  }
  if(!data.candidates.length){$('material-list').append(node('p','此需求尚无已接收素材；初始需求记录不作为可播放候选。'));const path={image:'/images',video:'/videos',audio:'/audio'}[data.requirement.medium];$('material-list').append(link('打开这个准确需求的素材入口',path,{planId:data.plan.objectId,planRevisionId:data.plan.revisionId,requirementId:data.requirement.requirementId}));}
  for(const [label,c] of [['所看候选',selected],['比较候选',compared]]){const card=node('article',null,'material-preview');card.append(node('span',label,'eyebrow'));if(!c){card.append(node('p','从已有候选中明确选择。'));}else{card.dataset.objectId=c.objectId;card.dataset.revisionId=c.revisionId;card.append(node('h3',`${sources[c.source]} · 版本 ${shortId(c.revisionId)}`),node('p',status(c)),node('p',provenance(c)));const player=node('div',null,'material-player');card.append(player);preview(c,player,generation);
      if(c.issues.length)card.append(node('p',c.issues.map(i=>issueText[i.code]??`需要核对：${i.code}`).join('；'),'av-warning'));
      const detail=node('details');detail.append(node('summary','准确输入、来源与人审历史'),node('pre',JSON.stringify({basis:c.basis,manifest:c.manifest,origin:c.origin,revision:{objectId:c.objectId,revisionId:c.revisionId,contentHash:c.contentHash,parents:c.parents,inputs:c.inputs,author:c.author},decisions:c.decisions},null,2)));card.append(detail,link('打开原接收与返修记录',c.path,{objectId:c.objectId,revisionId:c.revisionId}));} $('material-comparison').append(card);}
  if(selected){const c=selected,others=data.candidates.filter(x=>x.exactPlan&&x.adopted&&x.objectId!==c.objectId),historical=data.candidates.filter(x=>!x.exactPlan&&x.adopted&&x.objectId!==c.objectId);
    $('material-impact').textContent=`本次只决定素材目标 ${shortId(c.objectId)} 的版本 ${shortId(c.revisionId)}。${c.adopted?'此版本已经是该目标的当前采用。':'采用将'+(c.state.selection?'把该目标当前采用 '+shortId(c.state.selection)+' 替换为所看版本':'建立该目标的正式采用')+'。'}${others.length?'同需求其他独立目标还有 '+others.length+' 个采用记录。':''}${historical.length?'旧方案另有 '+historical.length+' 个独立采用记录。':''}已有看片计划继续固定原版本，需在看片页明确修订。`;
    $('material-review-help').textContent=c.review==='rejected'?'已拒用：须重新批准后才能再次采用。':c.review==='pending'?'先批准准确候选，再独立正式采用。':'已批准仍不代表正式采用。';
    $('material-repair-same').textContent=c.source==='generated'?'同一冻结需求重新尝试：从原目标核对当前输入、局部委派与新一次授权，追加候选；工作区现有生产入口为本机 mock。':'同一冻结需求追加素材：从原本地接收或复用入口选择显式文件 / 已获准来源。此来源没有供应商重做能力。';
    $('material-repair-links').replaceChildren(link(c.source==='generated'?'进入这个目标的局部重新尝试':'进入这个目标追加接收',c.path,{objectId:c.objectId,revisionId:c.revisionId}));
    $('material-upstream').href=link('', '/av',{objectId:c.basis.planId,revisionId:c.basis.planRevisionId,...(c.basis.requirement.targetType==='shot'?{shotId:c.basis.requirement.targetId}:{cueId:c.basis.requirement.targetId})}).href;
    for(const u of c.usedBy)$('material-repair-links').append(link(`引用此版本的${u.adopted?'采用':'保存'}看片计划 ${u.name} · ${shortId(u.revisionId)}`,'/edit',{objectId:u.objectId,revisionId:u.revisionId}));
  }
  $('material-status').textContent='已读取现有事实；没有改变预览、批准或采用。';document.body.dataset.materialReady='true';update();
}
async function load(){contextConfirmed=false;update();const p=scope();if(!p.requirementId){data=null;selected=compared=null;render();return;}
    const next=await api('material-state',p),loc=navigation.context;
  const find=(objectId,revisionId)=>{if(!objectId)return null;if(!revisionId){if(!next.targets.some(t=>t.objectId===objectId)&&!next.candidates.some(c=>c.objectId===objectId))throw Object.assign(Error('素材目标不属于此准确需求。'),{code:'MEDIA_REQUIREMENT_SCOPE'});return null;}const c=next.candidates.find(c=>c.objectId===objectId&&c.revisionId===revisionId);if(!c)throw Object.assign(Error('候选不属于所选准确需求，没有替换成最新结果。'),{code:'MEDIA_REQUIREMENT_SCOPE'});return c;};
  const first=find(loc.objectId,loc.revisionId),second=find(loc.compareObjectId,loc.compareRevisionId);
  data=next;selected=first;compared=second;contextConfirmed=true;render();
}
function restore(){let saved;try{saved=JSON.parse(sessionStorage.getItem(bufferKey()));}catch{return;}
  if(!saved)return;if(JSON.stringify(saved.scope)!==JSON.stringify(scope())||saved.candidate!==key(selected)){if(saved.note||saved.pending){recovery=true;let section=$('material-recovery');if(!section){section=node('section');section.id='material-recovery';document.querySelector('main').prepend(section);}section.replaceChildren(node('h2','本标签另有未确认意见或人审请求'),node('p','原意见仍保留在原准确位置。回到该候选后继续，当前不会覆盖或提交它。'));const [objectId,revisionId]=saved.candidate?.split(':')??[],a=node('a','回到原准确需求与候选');a.href=locationURL({path:'/materials',projectId:saved.scope.projectId,episode:saved.episode??navigation.context.episode,planId:saved.scope.planId,planRevisionId:saved.scope.planRevisionId,requirementId:saved.scope.requirementId,objectId,revisionId});section.append(a);$('material-note').readOnly=true;$('material-retain').disabled=true;update();}return;}
  $('material-note').value=saved.note??'';$('material-retain').checked=!!saved.retain;pending=saved.pending??null;update();
}
async function enter(){const loc=navigation.context;plans=(await api('av-state',{projectId:loc.projectId})).plans.filter(p=>navigation.has(p.objectId));
  const material=navigation.metadata(loc.objectId)?.materialLocation,p=loc.planId?loc:material;
  options('material-plan',plans.map(p=>({id:p.objectId,label:`${p.name} · ${shortId(p.objectId)}`})),p?.planId);versions(p?.planRevisionId);requirements(p?.requirementId);
  if(p?.requirementId&&!loc.planId)navigation.setTarget({objectId:loc.objectId,revisionId:loc.revisionId,...p});
  if(loc.returnTo?.startsWith('/av?')){const from=readLocation(loc.returnTo.slice(4),'/av');if(from.objectId===p?.planId&&from.revisionId===p?.planRevisionId)navigation.setTarget({objectId:loc.objectId,revisionId:loc.revisionId,avShotId:from.shotId??null,avCueId:from.cueId??null});}
  await load();restore();}
async function begin(request){pending=request;persist();update();
  try{review=await api('review',request);}catch(e){if(!uncertain(e)){pending=null;persist();}throw e;}
  const c=selected,v=review.view;$('material-review-title').textContent=actions[v.action]+'这个准确版本';
  const summary=$('material-review-summary');summary.replaceChildren(node('p',`${navigation.data.project.name} · 成员 ${v.member.name} · ${data.requirement.description}`),node('p',`${sources[c.source]} · 素材 ${shortId(v.target.objectId)} · 版本 ${shortId(v.target.revisionId)}`),node('p',provenance(c)),node('p',v.action==='adoptRevision'?$('material-impact').textContent:v.action==='approveRevision'?'本次批准只记录你对准确候选的审阅；当前采用继续保留。':'拒用保留素材与历史，当前采用继续保留；再次采用前须重新批准。'),node('p',v.baseline==='retain'?'本次明确保留旧输入；旧来源仍可标记过时，不能据此保证正式看片。':'本次按当前采用输入核验。'),node('p','原因：'+v.reason));
  $('material-review-technical').textContent=JSON.stringify(v,null,2);$('material-challenge').textContent=review.challenge;$('material-answer').value='';$('material-confirm-status').textContent='';$('material-review').showModal();
}
async function reconcile(ending=false){if(!pending)return;const result=await api('material-review-result',{projectId:pending.projectId,commandId:pending.commandId,objectId:pending.objectId,revisionId:pending.revisionId});
  if(result.applied||ending){pending=null;review=null;persist();await load();$('material-status').textContent=result.applied?'原人审已确认落账，没有重复决定。':'原请求尚未落账；已明确结束本页请求。';}
  else await begin(pending);
}
for(const button of document.querySelectorAll('[data-review]'))button.onclick=()=>perform(async()=>{if(!selected||!contextConfirmed||recovery)throw Error('请先读取并选择准确候选');if(pending)throw Error('先核对原人审请求');if($('material-retain').checked&&!$('material-note').value.trim())throw Error('保留旧输入须说明原因');await begin({projectId:scope().projectId,objectId:selected.objectId,revisionId:selected.revisionId,commandId:crypto.randomUUID(),expectedSelection:selected.state.selectionVersion,action:button.dataset.review,baseline:$('material-retain').checked?'retain':'current',reason:$('material-note').value.trim()||`准确${mediums[selected.kind]}候选${actions[button.dataset.review]}`});});
$('material-confirm').onclick=()=>perform(async()=>{if(!review)throw Error('请重新核对原请求');try{await api('confirm',{reviewId:review.reviewId,answer:$('material-answer').value});pending=null;persist();$('material-review').close();review=null;await load();$('material-status').textContent='人审决定已保存；其他决定仍需独立执行。';}catch(e){$('material-review').close();review=null;throw e;}});
$('material-dismiss').onclick=()=>perform(async()=>{if(review)await api('confirm',{reviewId:review.reviewId,answer:''}).catch(e=>{if(uncertain(e))throw e;});$('material-review').close();review=null;await reconcile(true);});
$('material-review').addEventListener('cancel',e=>{e.preventDefault();$('material-dismiss').click();});
$('material-reconcile').onclick=()=>perform(()=>reconcile());$('material-abandon').onclick=()=>perform(()=>reconcile(true));
for(const id of ['material-note','material-retain'])$(id).addEventListener('input',()=>{persist();update();});
$('material-clear').onclick=()=>{if(pending){error(Error('先核对或明确结束原人审请求'));return;}$('material-note').value='';$('material-retain').checked=false;persist();update();};
$('material-download').onclick=()=>{const body={schema:'material-repair-note/v1',scope:scope(),objectId:selected?.objectId,revisionId:selected?.revisionId,note:$('material-note').value,retain:$('material-retain').checked,submittedAsGenerationParameter:false},url=URL.createObjectURL(new Blob([JSON.stringify(body,null,2)],{type:'application/json'})),a=node('a');a.href=url;a.download='素材返修备忘.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
for(const [id,next] of [['material-plan',()=>{versions();requirements();}],['material-version',()=>requirements()],['material-requirement',()=>{}]])$(id).onchange=()=>perform(async()=>{if(dirty()||pending||recovery){const loc=navigation.context;$(id).value=loc[{'material-plan':'planId','material-version':'planRevisionId','material-requirement':'requirementId'}[id]]??'';throw Error('请先保留或明确清除未确认意见，再换准确需求。');}next();selected=compared=null;navigation.setTarget({objectId:null,revisionId:null,planId:null,planRevisionId:null,requirementId:null,compareObjectId:null,compareRevisionId:null,avShotId:null,avCueId:null,returnTo:null});const p=scope();if(!p.requirementId){data=null;contextConfirmed=false;render();return;}remember();await load();});
$('material-refresh').onclick=()=>perform(load);
navigation=createNavigation({onEnter:enter,hasUnconfirmed:unconfirmed,onExpire:()=>{stop();$('material-review').close();review=null;persist();update();return true;},onReenter:async()=>{await load();update();}});
navigation.registerActions({approveRevision:['[data-review="approveRevision"]','[data-review="rejectRevision"]'],adoptRevision:['[data-review="adoptRevision"]']});
await navigation.start();
