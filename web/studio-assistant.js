import {createWorkPoll} from './studio-state.js';
import {createStoryDraftPanel} from './studio-story-draft.js';
import {createStudioCreation} from './studio-creation.js';
import {createMaterialSelection,uncertain} from './writing-client.js';
import {versionName,orderedVersions,configurationLabel,accountName,effortName,isSendShortcut,previewText,renderProse} from './studio-presentation.js';
import {noteSelection} from './editor.bundle.js';

const terminal=status=>['completed','failed','interrupted'].includes(status);
const discussionKey=p=>'discussion/'+p.projectId+(p.routeId?'/'+p.routeId:'')+'/'+(p.objectId??'project');
const locator=p=>({projectId:p.input.projectId,objectId:p.input.objectId,threadId:p.threadId,turnId:p.turnId,...(p.input.routeId?{routeId:p.input.routeId}:{})});
const copy=x=>JSON.parse(JSON.stringify(x));
export function configurationChoice(accounts,choice){
  const a=accounts?.find(a=>a.available&&a.id===choice?.accountId);
  if(!a||['accountHash','cliVersion','executableHash','codeModeHostHash'].some(k=>a[k]!==choice[k]))return null;
  const model=a.models.find(m=>m.model===choice.model);if(!model?.efforts.some(e=>e.value===choice.reasoningEffort))return null;
  return {accountId:a.id,accountHash:a.accountHash,cliVersion:a.cliVersion,executableHash:a.executableHash,codeModeHostHash:a.codeModeHostHash,model:model.model,reasoningEffort:choice.reasoningEffort};
}

// Explicit sends persist the original command before contacting the authority.
// A lost start response goes through read/recover, never automatic redispatch.
export function createAssistantRequests(client){
  const invoke=client.invoke;
  return {async discuss(input,{isCurrent=()=>true}={}){
    const key=discussionKey(input);let pending=client.get(key);
    if(pending?.turnId){
      const result=await invoke('readDiscussion',{projectId:pending.input.projectId,objectId:pending.input.objectId,threadId:pending.threadId,...(pending.input.routeId?{routeId:pending.input.routeId}:{})});
      const turn=result.turns.find(t=>t.turnId===pending.turnId);
      if(!turn)throw Error('上次讨论的结果还没确认，请先核对');
      if(terminal(turn.status)){client.removeIf(key,pending);return {...result,reconciled:true};}
      if(turn.status!=='prepared')return invoke('recoverDiscussion',locator(pending));
      // The authority confirms that this precise turn was never dispatched.
    }else{
      pending=pending??{input:copy(input),phase:'prepare'};client.put(key,pending);client.put('discussion-original/'+pending.input.commandId,pending);
      let result;
      try{result=await invoke('prepareDiscussion',pending.input);}catch(e){if(!uncertain(e))client.removeIf(key,pending);throw e;}
      const original=pending;pending={...pending,threadId:result.thread.threadId,turnId:result.turn.turnId,phase:'prepared'};client.replaceIf(key,original,pending);client.put('discussion-original/'+pending.input.commandId,pending);
      if(terminal(result.turn.status)){client.removeIf(key,pending);return result;}
      if(result.turn.status!=='prepared')return invoke('recoverDiscussion',locator(pending));
    }
    if(!isCurrent())return {threadId:pending.threadId,turnId:pending.turnId,status:'prepared'};
    const original=pending;pending={...pending,phase:'submitted'};client.replaceIf(key,original,pending);client.put('discussion-original/'+pending.input.commandId,pending);
    const result=await invoke('startDiscussion',locator(pending));if(terminal(result.status))client.removeIf(key,pending);return result;
  },
  newDiscussion(scope){const key=discussionKey(scope),pending=client.get(key);if(pending)client.put('discussion-original/'+pending.input.commandId,pending);client.put(key,null);},
  reconcile(scope,turns){const key=discussionKey(scope),pending=client.get(key),turn=turns.find(t=>t.turnId===pending?.turnId);if(turn&&terminal(turn.status))client.removeIf(key,pending);}
  };
}

const el=(tag,text,attributes={})=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;for(const [k,v]of Object.entries(attributes))n.setAttribute(k,v);return n;};
const option=(value,text)=>el('option',text,{value});
const statusLabels={prepared:'等待开始',submitted:'正在连接…',running:'正在思考…',completed:'已完成',failed:'这次回复未完成',interrupted:'回复已中断',unknown:'连接中断，结果待核对',cancel_requested:'正在停止…'};
const knownWritingOutcome=outcome=>!!outcome.run.workItems.length&&outcome.run.workItems.every(work=>
  ['succeeded','failed','interrupted','conflict'].includes(work.status)&&
  ['succeeded','failed','cancelled','late','conflict'].includes(work.attempts.at(-1)?.runtime?.status));
const sameChoice=(a,b)=>!!a&&!!b&&['accountId','accountHash','cliVersion','executableHash','codeModeHostHash','model','reasoningEffort'].every(k=>a[k]===b[k]);
const dateLabel=value=>value?new Date(value).toLocaleDateString('zh-CN',{month:'short',day:'numeric'}):'';

export function createStudioAssistant({root,client,editor,notify,openCandidate,readCatalog,openCreationResult,openProduction,onStoryUse,onStoryRead,onStoryCompare,onNote=()=>{}}){
  let view=null,epoch=0,busy=false,writing=null,discussion=null,transcript=null,selectedThread=null,mode='discussion',accounts=[],materials=[],materialChoice=null,renderedAccounts='';
  let activeRunId=null,refreshSequence=0,transcriptSignature='',writingSignature='',threadSignature='',scrollToLatest=false,pendingScroll=null,openPanel=null,materialsLoaded=false,materialTask=null,navigationPending=false;
  let historyFilter=null;
  const requests=createAssistantRequests(client),invoke=client.invoke;
  const scope=()=>({projectId:view.position.projectId,objectId:view.document?.document.objectId??null,...(view.position.routeId?{routeId:view.position.routeId}:{})});
  const scopeKey=()=>view.position.projectId+(view.position.routeId?'/'+view.position.routeId:'')+'/'+(scope().objectId??'project');
  const defaultRoute=()=>!!view?.position.routeId&&view.catalog.storyRoute?.routeId===view.position.routeId&&view.catalog.storyRoute.isDefault===true;
  // Old browser buffers belong only to the authoritative default route. Seed
  // each key once: empty/newer values and later CAS removals stay authoritative.
  function restored(prefix,suffix=''){
    const key=prefix+scopeKey()+suffix,value=client.get(key);if(!defaultRoute())return value;
    const marker='assistant-legacy/'+key;if(client.get(marker))return value;
    const legacy=prefix+view.position.projectId+'/'+(scope().objectId??'project')+suffix;
    if(value===null){const prior=client.get(legacy);if(prior!==null)client.replaceIf(key,null,prior);}
    client.put(marker,true);return client.get(key);
  }
  const writingScope=()=>({projectId:scope().projectId,objectId:scope().objectId});
  const legacyWriting=()=>defaultRoute()&&!!(restored('writing/')||(restored('assistant-instruction/writing/')??restored('instruction/'))?.trim());
  const legacyInput=()=>{if(!defaultRoute())return null;const pending=restored(mode==='writing'?'writing/':'discussion/'),input=mode==='writing'?pending:pending?.input;return input&&!Object.hasOwn(input,'routeId')?input:null;};
  const threadKey=()=> 'discussion-thread/'+scopeKey()+'/'+(client.get('codex-selection')?.accountHash??'unselected');
  const can=action=>view?.catalog.actions.includes(action);
  const canExecute=()=>can('controlAgent')&&can('executeAgent');
  const $=id=>root.querySelector('#'+id);
  root.innerHTML=`
    <div id="assistant-main-toolbar" class="main-agent-toolbar studio-assistant-tabs">
      <div id="assistant-modes" class="studio-assistant-modes" role="tablist" aria-label="助手模式"><button class="btn btn-sm" id="assistant-mode-discussion" role="tab">讨论</button><button class="btn btn-sm" id="assistant-mode-writing" role="tab">写作</button></div>
      <span class="studio-spacer"></span><button class="btn btn-sm btn-secondary" id="assistant-legacy-writing" hidden>取回原写作</button><button class="icon-btn" id="assistant-history-toggle" aria-controls="assistant-history" aria-expanded="false">历史</button><button class="icon-btn" id="assistant-new-discussion" aria-label="开始新讨论" title="新讨论">＋</button>
    </div>
    <div id="assistant-main-context" class="studio-assistant-context"><strong id="assistant-project" class="sr-only"></strong><span id="assistant-document"></span><span id="assistant-version" class="sr-only"></span></div>
    <p id="assistant-qualification" class="studio-environment" hidden></p>
    <div class="main-agent-conversation" id="studio-assistant-content">
      <section id="assistant-discussion"><div id="assistant-transcript" aria-live="polite"></div><div id="assistant-discussion-actions" class="studio-response-actions"><button class="btn btn-sm btn-secondary" id="assistant-recover-discussion">核对原回复</button><button class="btn btn-sm btn-secondary" id="assistant-cancel-discussion">停止回复</button></div></section>
      <section id="assistant-writing" hidden><p id="assistant-writing-limit" class="studio-inline-notice" hidden></p><div id="assistant-writing-status" role="status"></div><div class="studio-response-actions"><button class="btn btn-sm btn-secondary" id="assistant-takeover">我来接手</button><button class="btn btn-sm btn-secondary" id="assistant-recover-writing">核对原结果</button><button class="btn btn-sm btn-secondary" id="assistant-discard-writing" hidden>换个要求，另开一次</button></div><div id="assistant-writing-runs"></div></section>
      <div id="assistant-runs" hidden></div>
    </div>
    <button class="btn btn-sm studio-jump-latest" id="assistant-jump-latest" hidden>↓ 回到最新回复</button>
    <section class="studio-assistant-sheet" id="assistant-history" hidden aria-label="讨论历史"><header><strong>讨论历史</strong><button class="icon-btn" data-close-panel="history" aria-label="关闭讨论历史">×</button></header><p class="studio-help" id="assistant-history-account"></p><label class="sr-only" for="assistant-thread">选择讨论</label><select id="assistant-thread" aria-label="本账号的讨论记录"></select><div id="assistant-history-preview"></div></section>
    <section class="studio-assistant-sheet" id="assistant-configuration" hidden aria-label="账号与模型"><header><strong>账号与模型</strong><button class="icon-btn" data-close-panel="configuration" aria-label="关闭账号设置">×</button></header><p class="studio-help">为接下来的创作选择配置。</p><label for="assistant-account">Codex 账号</label><select id="assistant-account"></select><label for="assistant-model">模型</label><select id="assistant-model"></select><label for="assistant-effort">思考深度</label><select id="assistant-effort"></select><p id="assistant-configuration-note" class="studio-help"></p><button class="btn btn-sm btn-secondary" id="assistant-refresh-configuration">刷新可用模型</button><details class="studio-technical-details"><summary>连接详情</summary><pre id="assistant-configuration-technical" class="studio-technical"></pre></details></section>
    <section class="studio-assistant-sheet" id="assistant-materials-details" hidden aria-label="选择参考资料"><header><strong>参考资料</strong><button class="icon-btn" data-close-panel="materials" aria-label="关闭参考资料">×</button></header><p class="studio-help">勾选这次要交给助手的稿件。每份资料使用你选择的保存版本。</p><div id="assistant-materials"></div><p class="studio-help" id="assistant-materials-note"></p></section>
    <div class="main-agent-input-area">
      <div id="assistant-thread-identity" class="studio-composer-context" hidden></div>
      <div id="assistant-reply-reference" class="studio-reply-reference" hidden><span id="assistant-reply-label"></span><button type="button" class="btn btn-sm" id="assistant-reply-cancel">取消引用</button></div>
      <div class="studio-composer-tools"><button class="studio-composer-chip" id="assistant-configuration-toggle" aria-controls="assistant-configuration" aria-expanded="false">选择账号与模型</button><button class="studio-composer-chip" id="assistant-materials-toggle" aria-controls="assistant-materials-details" aria-expanded="false">＋ 资料</button></div>
      <label for="assistant-instruction" id="assistant-instruction-label" class="sr-only">和创作助手讨论</label><textarea id="assistant-instruction" class="main-agent-textarea" rows="3" placeholder="聊聊人物、情节，或一个还没成形的想法…"></textarea>
      <div id="assistant-composer-footer" class="studio-input-footer"><span id="assistant-send-note">讨论不会改动文稿</span><span class="studio-key-hint" title="Command 或 Ctrl + Enter 发送；Enter 换行">⌘ ↵</span><button class="btn btn-primary btn-sm" id="assistant-send">发送</button></div><p id="assistant-pending-note" class="studio-help" role="status" hidden></p>
    </div>`;

  const creation=createStudioCreation({root,client,editor,notify,getConfiguration:()=>choice(),openProduction,openResult:ref=>openCreationResult?openCreationResult(ref):openCandidate(ref.revisionId)});
  const storyDraft=createStoryDraftPanel({root,client,editor,getView:()=>view,getConfiguration:()=>choice(),getMaterials:()=>materialChoice?.selected()??[],getInstruction:()=>$('assistant-instruction').value,getThread:()=>selectedThread,notify,onUse:onStoryUse,onRead:onStoryRead,onCompare:onStoryCompare});
  let exposed=false,waiting=false;
  const poll=createWorkPoll({delay:3000,needed:()=>!!view&&exposed&&waiting,
    read:()=>{if(!busy&&!navigationPending)return refresh({polling:true});}});
  function setVisible(shown){
    if(shown===exposed)return;
    exposed=shown;creation.setVisible(shown);storyDraft.setVisible(shown);
    if(!shown){poll.stop();return;}
    if(view&&!navigationPending&&!busy)refresh().catch(e=>notify(e.message,true));
    else poll.sync();
  }
  const generate=el('details',undefined,{id:'assistant-generate-options',class:'story-generate-options'});generate.append(el('summary','生成 AI 草稿'));
  for(const [kind,label]of [['selection','改写选中内容'],['document','完成这份文稿'],['advice','先提建议']]){const b=el('button',label,{type:'button',class:'btn btn-sm btn-secondary',id:'assistant-generate-'+kind});b.onmousedown=e=>e.preventDefault();b.onclick=()=>{if(navigationPending||busy||storyDraft.busy)return;if(kind==='advice'){generate.open=false;act(sendDiscussion);}else storyDraft.open(kind);};generate.append(b);}
  $('assistant-composer-footer').before(generate);
  function choice(){return configurationChoice(accounts,client.get('codex-selection'))??(view?.position.routeId&&!accounts.length?client.get('codex-selection'):null);}
  function thread(){return discussion?.threads.find(t=>t.threadId===selectedThread)??transcript?.thread;}
  const scrollKey=()=> 'assistant-scroll/'+mode+'/'+scopeKey()+'/'+(mode==='discussion'?(selectedThread??'new'):'writing');
  function panel(which){
    openPanel=openPanel===which?null:which;
    for(const [name,id,toggle]of [['history','assistant-history','assistant-history-toggle'],['configuration','assistant-configuration','assistant-configuration-toggle'],['materials','assistant-materials-details','assistant-materials-toggle']]){
      $(id).hidden=openPanel!==name;$(toggle).setAttribute('aria-expanded',String(openPanel===name));
    }
    if(openPanel==='configuration')$('assistant-account').focus?.();
  }
  function closePanel(){if(openPanel)panel(openPanel);}
  function control(){
    if(view)renderReplyReference();if(!view){for(const node of root.querySelectorAll('button,input,textarea,select'))node.disabled=true;return;}
    for(const id of ['assistant-history-toggle','assistant-configuration-toggle','assistant-materials-toggle','assistant-jump-latest','creation-toggle'])$(id).disabled=false;
    for(const node of root.querySelectorAll('[data-close-panel]'))node.disabled=false;
    const home=!!view.document&&view.position.directionId===view.document.branch.branchId,selection=choice(),selected=thread(),legacy=!!view.position.routeId&&mode==='writing';
    const pending=restored(mode==='writing'?'writing/':'discussion/');
    const mismatch=mode==='discussion'&&selected&&!sameChoice(selected.selection,selection);
    $('assistant-instruction').disabled=false;$('assistant-thread').disabled=busy;
    for(const m of ['discussion','writing'])$('assistant-mode-'+m).disabled=busy;for(const b of generate.querySelectorAll('button'))b.disabled=busy||!canExecute()||!view.document;
    $('assistant-send').disabled=busy||navigationPending||!canExecute()||(!pending&&!selection)||(mode==='writing'?(legacy?!defaultRoute()||!pending:!home||!writing?.enabled||!!writing?.activeRunIds.length):(!discussion?.enabled||(!pending&&mismatch)));
    $('assistant-legacy-writing').hidden=!(legacy&&defaultRoute()||legacyWriting());$('assistant-legacy-writing').disabled=busy||navigationPending;$('assistant-legacy-writing').textContent=legacy?'返回讨论':'找回上次的写作';
    for(const id of ['assistant-account','assistant-model','assistant-effort','assistant-refresh-configuration'])$(id).disabled=busy||!canExecute();
    $('assistant-new-discussion').disabled=busy;
    $('assistant-takeover').disabled=busy||!home||!can('controlAgent');$('assistant-recover-writing').disabled=busy||!activeRunId||!can('executeAgent');$('assistant-discard-writing').disabled=busy;
    const turn=transcript?.turns.at(-1),unsettled=turn&&!terminal(turn.status);
    $('assistant-recover-discussion').hidden=!unsettled||['prepared','running','submitted','cancel_requested'].includes(turn.status);
    $('assistant-cancel-discussion').hidden=!unsettled;
    $('assistant-recover-discussion').disabled=busy||!can('executeAgent');$('assistant-cancel-discussion').disabled=busy||!can('executeAgent');
    $('assistant-pending-note').hidden=!pending;$('assistant-pending-note').textContent=pending?'上次的结果还没确认。再点一次只核对进度，不会重复发送。':'';
    $('assistant-send').textContent=busy?'请稍候…':pending?'核对上次操作':legacy?'已核对':mode==='writing'?'开始写作':'发送';
    $('assistant-configuration-toggle').textContent=selection?accountName(selection)+' · '+(accounts.find(a=>a.id===selection.accountId)?.models.find(m=>m.model===selection.model)?.label??selection.model):'选择账号与模型';
    $('assistant-configuration-toggle').title=configurationLabel(selection);
    $('assistant-thread-identity').hidden=!mismatch;
    $('assistant-thread-identity').textContent=mismatch?'这段讨论使用 '+configurationLabel(selected.selection)+'。继续请恢复原配置，或点「＋」开始新讨论。':'';
  }
  async function act(fn){
    if(busy)return;busy=true;control();const ticket=epoch;let result;
    try{result=await fn(ticket);}catch(e){if(ticket===epoch)notify(({DISCUSSION_INPUT_LIMIT:'这次参考内容太长，请取消回复引用或减少参考文稿后再发送。创作要求仍保留。',DISCUSSION_REPLY_REFERENCE_INVALID:'这条回复暂时不能引用。请从这段讨论里选一条已完成的回复。',DISCUSSION_STALE_TURN:'讨论已有新的回复，请重新读取后再继续。创作要求仍保留。',DISCUSSION_TURN_PENDING:'上一条回复还未结束，请先等待或核对原回复。'}[e.code]??e.message),true);}
    finally{if(ticket===epoch){busy=false;control();}}
    if(ticket===epoch&&result?.candidateRevisionId)try{await openCandidate(result.candidateRevisionId);}catch(e){notify(e.message,true);}
  }
  function renderModels(saved){
    const a=accounts.find(a=>a.id===$('assistant-account').value&&a.available);$('assistant-model').replaceChildren(option('','选择模型'));
    for(const m of a?.models??[])$('assistant-model').append(option(m.model,m.label??m.model));$('assistant-model').value=saved?.model??'';renderEfforts(saved?.reasoningEffort);
  }
  function renderEfforts(saved){
    const a=accounts.find(a=>a.id===$('assistant-account').value),m=a?.models.find(m=>m.model===$('assistant-model').value);$('assistant-effort').replaceChildren();
    for(const e of m?.efforts??[])$('assistant-effort').append(option(e.value,effortName(e.value)+' ('+e.value+')'));$('assistant-effort').value=saved??m?.defaultEffort??'';
  }
  function configurationNote(){
    const selected=choice();$('assistant-configuration-note').textContent=selected?'下次使用 '+configurationLabel(selected)+'。已开始的讨论和写作保留原配置。':'请选择账号、模型和思考深度。';
    $('assistant-configuration-technical').textContent=selected?JSON.stringify(selected,null,2):'';control();
  }
  function rememberChoice(){
    const a=accounts.find(a=>a.id===$('assistant-account').value),candidate=a?{accountId:a.id,accountHash:a.accountHash,cliVersion:a.cliVersion,executableHash:a.executableHash,codeModeHostHash:a.codeModeHostHash,model:$('assistant-model').value,reasoningEffort:$('assistant-effort').value}:null;
    const selected=configurationChoice(accounts,candidate);client.put('codex-selection',selected);if(selected)client.put('codex-choice/'+selected.accountHash,selected);configurationNote();
  }
  function renderConfiguration(){
    const historical=[...new Set((discussion?.threads??[]).map(t=>t.selection?.accountId).filter(Boolean))],signature=JSON.stringify([accounts,historical]);if(signature===renderedAccounts)return;renderedAccounts=signature;
    const saved=client.get('codex-selection'),valid=configurationChoice(accounts,saved);$('assistant-account').replaceChildren(option('','选择账号'));
    for(const a of accounts)$('assistant-account').append(option(a.id,(a.id==='main'?'主账号':a.id==='alt'?'副账号':a.label)+(a.available?'':' · 暂不可用')));
    for(const id of historical.filter(id=>!accounts.some(a=>a.id===id)))$('assistant-account').append(option(id,accountName({accountId:id})+' · 历史记录'));
    $('assistant-account').value=valid?.accountId??(saved?.accountId&&(accounts.some(a=>a.id===saved.accountId)||historical.includes(saved.accountId))?saved.accountId:'');renderModels(valid);configurationNote();
  }
  function materialCount(){
    const count=materialChoice?.selected().length??0;$('assistant-materials-toggle').textContent=count?'资料 '+count+' 份':'＋ 资料';
    $('assistant-materials-note').textContent=mode==='writing'?'要接着写，请勾选当前稿。还没写正文时，可以先选参考资料。':'只会带上勾选的内容。也可以不带资料直接聊。';
  }
  async function addWorkingText(ticket){
    if(!editor?.current||!view?.document||!view.position.routeId)return;
    const text=editor.current.text;
    if(!text.trim())throw Error('先写下要带给助手的文字。');
    const revision=await editor.captureStart();
    if(ticket!==epoch)return;
    if(!revision||revision.content.text!==text)throw Error('文字刚刚有变化，请再看一眼。');
    const objectId=view.position.objectId;
    materialsLoaded=false;await loadMaterials();
    if(ticket!==epoch)return;
    materialChoice.choose(objectId,revision.revisionId,true,mode==='writing'?'exploration':undefined);
    renderMaterials();
    notify('已把正在写的这稿加入资料。发送前还可以取消。');
  }
  function renderMaterials(){
    const prefix=mode==='writing'?'materials/':'discussion-materials/',saved=restored(prefix),original=legacyInput();if(saved===null&&original?.materials?.length)client.replaceIf(prefix+scopeKey(),null,Object.fromEntries(original.materials.map(m=>[m.documentId,{revisionId:m.revisionId,selected:true,...(m.baseline?{baseline:m.baseline}:{})}])));materialChoice=createMaterialSelection(client,prefix+scopeKey());const box=$('assistant-materials');box.replaceChildren();
    if(materialsLoaded&&view?.position.routeId&&view?.document&&editor?.current&&can('edit')){
      const add=el('button','带上正在写的内容',{id:'assistant-add-current',type:'button',class:'btn btn-sm btn-secondary'});
      add.onclick=()=>act(addWorkingText);box.append(add);
    }
    for(const d of materialChoice.rows(materials)){
      const row=el('label',undefined,{class:'studio-material'}),check=el('input',undefined,{type:'checkbox','data-material-document':d.documentId}),select=el('select',undefined,{'aria-label':d.document.name+'的材料版本','data-material-revision':d.documentId});check.checked=d.selected;
      for(const r of orderedVersions(d.revisions))select.append(option(r.revisionId,versionName(r)+(r.revisionId===d.state.selection?' · 已采用':'')));
      if(!d.revisions.some(r=>r.revisionId===d.revisionId))select.append(option(d.revisionId,'所选版本暂不可读'));
      const baseline=el('select',undefined,{'aria-label':d.document.name+'的选稿方式','data-material-baseline':d.documentId});for(const [value,label]of [['adopted','正式采用的稿子'],['exploration','最新保存的稿子'],['fixed','就用选中的这稿']])baseline.append(option(value,label));baseline.value=d.baseline??(d.revisionId===d.state.selection?'adopted':d.revisionId===d.state.head?'exploration':'fixed');
      select.value=d.revisionId;const update=()=>{materialChoice.choose(d.documentId,select.value,check.checked,mode==='writing'?baseline.value:undefined);materialCount();};check.onchange=update;select.onchange=()=>{baseline.value=select.value===d.state.selection?'adopted':select.value===d.state.head?'exploration':'fixed';update();};baseline.onchange=update;
      row.append(check,el('span',d.revisions.length?d.document.name:'暂不可读的已选资料'),select);if(mode==='writing')row.append(baseline);box.append(row);
    }
    if(!materials.length)box.append(el('p',!materialsLoaded?'打开参考资料时读取已保存的稿件。':'还没有留过稿。可以直接带上正在写的内容。',{class:'studio-help'}));materialCount();
  }
  async function loadMaterials(){
    if(materialsLoaded||!view)return;if(materialTask)return materialTask;const ticket=epoch,next=view;
    $('assistant-materials').replaceChildren(el('p','正在读取参考资料…',{class:'studio-help'}));
    const task=(async()=>{let result;if(next.position.routeId){const p=next.position,route=await invoke('readStoryRoute',{projectId:p.projectId,routeId:p.routeId});result=await Promise.all(route.documents.filter(d=>!d.trashed).map(async d=>{const h=await invoke('readStoryHistory',{projectId:p.projectId,routeId:p.routeId,objectId:d.objectId,offset:0,limit:100});return {document:d,state:{...d.state,head:d.revisionId},revisions:h.revisions};}));}else{const catalog=await readCatalog({projectId:next.position.projectId,episode:'all'});if(ticket!==epoch)return;const ids=new Set(catalog.objects.filter(d=>d.kind==='Document'&&d.type==='story').map(d=>d.objectId));result=await Promise.all(next.listing.documents.filter(d=>ids.has(d.objectId)).map(d=>next.document?.document.objectId===d.objectId?next.document:invoke('readDocument',{projectId:next.position.projectId,objectId:d.objectId})));}if(ticket===epoch){materials=result;materialsLoaded=true;renderMaterials();}})();materialTask=task;
    try{await task;}catch(error){if(ticket===epoch)$('assistant-materials').replaceChildren(el('p','参考资料暂时未读全，请关闭后再打开重试。',{class:'studio-help'}));throw error;}finally{if(ticket===epoch)materialTask=null;}
  }
  function renderThreads(){
    const all=[...(discussion?.threads??[])].sort((a,b)=>(b.updatedAt??0)-(a.updatedAt??0));
    const existing=all.find(t=>t.threadId===selectedThread),configured=$('assistant-account').value;
    // Local conversations remain readable without a provider or a model catalogue.
    const ids=[...new Set([...all.map(t=>t.selection?.accountId),configured].filter(Boolean))];
    const selectedAccount=ids.includes(historyFilter)?historyFilter:(existing?.selection?.accountId||configured||ids[0]);
    const rows=all.filter(t=>t.selection?.accountId===selectedAccount);
    const signature=JSON.stringify([mode,selectedAccount,selectedThread,ids,rows]);if(signature===threadSignature)return;threadSignature=signature;
    $('assistant-document').textContent=mode==='discussion'&&existing?.title?previewText(existing.title,70):view.document?'当前文稿 · '+view.document.document.name:'围绕「'+view.catalog.project.name+'」讨论';
    $('assistant-document').title=mode==='discussion'&&existing?.title?existing.title:view.document?.document.name??view.catalog.project.name;
    $('assistant-thread').replaceChildren(option('','新讨论'));
    for(const t of rows)$('assistant-thread').append(option(t.threadId,previewText(t.title??'创作讨论',48)+(t.createdAt?' · '+dateLabel(t.createdAt):'')));
    $('assistant-thread').value=rows.includes(existing)?selectedThread:'';
    const where=$('assistant-history-account');where.replaceChildren();
    if(ids.length>1){
      const filter=el('select',undefined,{id:'assistant-history-filter','aria-label':'查看哪个账号的讨论'});
      for(const id of ids)filter.append(option(id,accountName({accountId:id})));
      filter.value=selectedAccount;filter.onchange=()=>{historyFilter=filter.value;renderThreads();};
      where.append(filter,el('span',' · '+rows.length+' 段讨论'));
    }else where.textContent=selectedAccount?accountName({accountId:selectedAccount})+' · '+rows.length+' 段讨论':'还没有讨论';
    const preview=$('assistant-history-preview');preview.replaceChildren();
    for(const t of rows){const b=el('button',undefined,{class:'studio-history-item','data-thread-id':t.threadId});b.setAttribute('aria-current',String(t.threadId===selectedThread));b.append(el('strong',previewText(t.title??'创作讨论',84)),el('span',[dateLabel(t.updatedAt),t.turnCount?t.turnCount+'轮交流':'',configurationLabel(t.selection)].filter(Boolean).join(' · ')));b.onclick=()=>act(()=>chooseThread(t.threadId));preview.append(b);}
    if(!rows.length)preview.append(el('p','新的讨论会保存在这里，随时可以回来继续。',{class:'studio-help'}));
  }
  function nearBottom(){const box=$('studio-assistant-content');return box.scrollHeight-box.clientHeight-box.scrollTop<60;}
  function jumpLatest(){const box=$('studio-assistant-content');box.scrollTop=box.scrollHeight;$('assistant-jump-latest').hidden=true;}
  const replyKey=()=> 'discussion-reply/'+scopeKey()+'/'+(selectedThread??'new');
  function renderReplyReference(){
    const ref=view&&selectedThread?restored('discussion-reply/','/'+selectedThread):null,turn=ref&&transcript?.turns.find(t=>t.turnId===ref.turnId&&t.status==='completed');
    $('assistant-reply-reference').hidden=mode!=='discussion'||!turn;
    $('assistant-reply-label').textContent=turn?'引用第 '+turn.sequence+' 轮回复：'+previewText(turn.assistantText,100):'';
    $('assistant-reply-cancel').disabled=busy||!!(view&&client.get(discussionKey(scope())));
  }
  function renderTranscript(){
    renderReplyReference();const signature=JSON.stringify([selectedThread,transcript?.turns]);if(signature===transcriptSignature)return;transcriptSignature=signature;
    const scroll=$('studio-assistant-content'),pinned=scrollToLatest||nearBottom(),top=scroll.scrollTop,box=$('assistant-transcript');box.replaceChildren();
    const turns=transcript?.turns??[];
    if(!turns.length){const empty=el('div',undefined,{class:'studio-assistant-empty'});empty.append(el('div','✦',{class:'studio-empty-mark'}),el('h3','让故事再往前一步'),el('p','聊一个人物的选择，推敲一场戏，或把还没成形的想法说出来。'),el('small','需要参考文稿时，在下方选择资料。'));box.append(empty);}
    for(const turn of turns){
      const item=el('article',undefined,{class:'studio-discussion-turn','data-turn-id':turn.turnId,'data-turn-status':turn.status,'aria-label':'第 '+turn.sequence+' 轮讨论'});
      item.append(el('div',turn.instruction,{class:'studio-user-message'}));
      const reply=el('div',undefined,{class:'studio-assistant-message'});reply.append(el('span','✦ 创作助手',{class:'studio-message-author'}));
      if(turn.assistantText){const prose=el('div',undefined,{class:'studio-prose markdown-body','data-assistant-text':turn.turnId});renderProse(prose,turn.assistantText);reply.append(prose);
        if(turn.status==='completed'){const source={projectId:scope().projectId,objectId:scope().objectId,threadId:selectedThread,turnId:turn.turnId},tools=el('div',undefined,{class:'studio-message-note-tools'}),whole=el('button','存为笔记',{type:'button',class:'btn btn-sm btn-secondary','data-save-note':turn.turnId}),part=el('button','选段存为笔记',{type:'button',class:'btn btn-sm btn-secondary','data-save-note-selection':turn.turnId});part.hidden=true;let selection;
          const transfer=el('button','成为作品依据',{type:'button',class:'btn btn-sm btn-secondary','data-transfer-source':turn.turnId}),transferPart=el('button','选段成为依据',{type:'button',class:'btn btn-sm btn-secondary','data-transfer-selection':turn.turnId});transferPart.hidden=true;const sendSource=selection=>creation.captureSource({kind:'discussion',objectId:source.objectId,threadId:source.threadId,turnId:source.turnId,...(selection?{selection}:{})}).catch(e=>notify(e.message,true));transfer.onclick=()=>sendSource();transferPart.onmousedown=e=>e.preventDefault();transferPart.onclick=()=>selection&&sendSource(selection);whole.onclick=()=>onNote(source);part.onmousedown=e=>e.preventDefault();part.onclick=()=>{if(selection)onNote({...source,selection});};const selected=()=>{selection=noteSelection(prose);part.hidden=!selection;transferPart.hidden=!selection;};prose.onpointerup=selected;prose.onkeyup=selected;const copyReply=el('button','复制回复',{type:'button',class:'btn btn-sm btn-secondary','data-copy-reply':turn.turnId}),continueReply=el('button','以此继续',{type:'button',class:'btn btn-sm btn-secondary','data-continue-reply':turn.turnId});
          copyReply.onclick=async()=>{try{await navigator.clipboard.writeText(turn.assistantText);notify('回复全文已复制。');}catch{notify('复制未完成，请重试或手工选择回复文字。',true);}};
          continueReply.onclick=()=>{if(busy||client.get(discussionKey(scope()))){notify('请先核对上次操作，再换一条回复。');return;}client.put(replyKey(),{threadId:selectedThread,turnId:turn.turnId});renderReplyReference();$('assistant-instruction').focus?.();};
          tools.append(copyReply,continueReply,whole,part,transfer,transferPart);reply.append(tools);}
      }
      if(turn.status!=='completed')reply.append(el('p',statusLabels[turn.status]??'回复待核对',{class:'studio-response-status','data-turn-status':turn.status}));
      const refs=turn.snapshot?.materials??turn.materials??[],evidence=el('details',undefined,{class:'studio-message-details'});evidence.append(el('summary',refs.length?'参考资料 · '+refs.length+'份':'本轮信息'),el('p',configurationLabel(transcript.thread.selection)));
      const quoted=turn.snapshot?.replyReference;if(quoted){const original=turns.find(t=>t.turnId===quoted.turnId);evidence.append(el('p','明确引用第 '+(original?.sequence??'?')+' 轮回复'),el('blockquote',quoted.text,{class:'studio-preserved-text','data-reply-source':quoted.turnId}));}
      for(const m of refs){const doc=materials.find(d=>d.document.objectId===m.documentId),rev=doc?.revisions.find(r=>r.revisionId===m.revisionId);evidence.append(el('p',(m.documentName??doc?.document.name??'参考文稿')+' · '+versionName(rev)));}
      if(turn.diagnostic){const detail=el('details');detail.append(el('summary','连接诊断'),el('pre',typeof turn.diagnostic==='string'?turn.diagnostic:JSON.stringify(turn.diagnostic),{class:'studio-technical'}));evidence.append(detail);}
      reply.append(evidence);item.append(reply);box.append(item);
    }
    if(!$('studio-creation-panel').hidden){pendingScroll=null;}else if(pendingScroll!==null&&(!selectedThread||transcript)){scroll.scrollTop=pendingScroll;pendingScroll=null;}else if(pinned)jumpLatest();else scroll.scrollTop=top;scrollToLatest=false;
  }
  function writingState(run){const work=run?.workItems.at(-1),attempt=work?.attempts.at(-1),status=attempt?.runtime?.status??work?.status??run?.status;
    if(work?.candidateId)return {label:'新稿已送达',kind:'ready',description:'先读一读，再决定是否采用。'};
    if(['running','submitted','claimed'].includes(status)||writing?.activeRunIds.includes(run?.runId))return {label:'正在写作',kind:'working',description:'可以继续阅读文稿。来稿会单独保存。'};
    if(status==='unknown')return {label:'结果待核对',kind:'attention',description:'连接中断，先查找原结果。不会重复发起写作。'};
    if(status==='ready')return {label:'准备已保存',kind:'prepared',description:'这次写作尚未开始。'};
    if(['failed','interrupted','cancelled'].includes(status))return {label:status==='failed'?'这次写作未完成':'写作已停止',kind:'attention',description:'已有内容保留，可以查看原结果。'};
    return {label:'查看这次写作',kind:'complete',description:'来稿与文稿草稿分别保存。'};
  }
  function renderWriting(){
    const home=view.document&&view.position.directionId===view.document.branch.branchId,legacy=!!view.position.routeId;
    const limit=legacy?'这里可以查上次的写作要求、参考资料和进度。想新写一稿，请点「生成 AI 草稿」。':!view.document?'先选择要写的文稿。':!home?'你可以继续写这份稿子。想请助手接着写，请先切回原稿。':'';
    $('assistant-writing-limit').textContent=limit;$('assistant-writing-limit').hidden=!limit;
    const runs=writing?.runs??[],last=runs.find(r=>r.runId===activeRunId)??runs.at(-1);activeRunId=last?.runId??null;
    const status=writingState(last);$('assistant-writing-status').textContent=runs.length?'最近写作 · '+status.label:'';
    $('assistant-takeover').hidden=legacy||!last||!['working','prepared'].includes(status.kind);
    $('assistant-recover-writing').hidden=!last||status.kind!=='attention';
    const pending=restored('writing/'),prepared=runs.find(r=>r.runId===pending?.commandId);$('assistant-discard-writing').hidden=!pending||prepared?.workItems.some(w=>w.status!=='ready'||w.attempts.length);$('assistant-discard-writing').textContent=legacy?'确认还没开始后取消':'换个要求，另开一次';
    const signature=JSON.stringify([runs,writing?.activeRunIds]);if(signature===writingSignature)return;writingSignature=signature;
    const box=$('assistant-writing-runs');box.replaceChildren();
    if(!runs.length){const empty=el('div',undefined,{class:'studio-assistant-empty'});empty.append(el('div','✎',{class:'studio-empty-mark'}),el('h3',legacy?'上次的写作记录已找回':'把这一稿交给助手'),el('p',legacy?'下方是当时的要求和参考资料。核对进度不会重新生成。':'选好参考资料，说清这次想写什么。来稿会单独保留，等待你阅读、修改和采用。'));box.append(empty);}
    for(const r of [...runs].reverse()){
      const state=writingState(r),ex=r.events.find(e=>e.kind==='createExecutionRun')?.payload.basis.candidateBasis.policy.executor,c=ex?.configuration;
      const card=el('article',undefined,{class:'studio-writing-card','data-writing-run':r.runId}),heading=el('div',undefined,{class:'studio-writing-card-heading'});heading.append(el('span',state.label,{class:'studio-writing-state','data-kind':state.kind}),el('small',c?accountName(c):'创作助手'));card.append(heading);
      card.append(el('h3',previewText(r.instruction??'为「'+(view.document?.document.name??'文稿')+'」写一稿',100)),el('p',state.description));
      const button=el('button',r.workItems.at(-1)?.candidateId?'阅读与比较':'看上次的结果',{class:'btn btn-sm btn-secondary','data-run-id':r.runId});button.onclick=()=>act(()=>showResult(r.runId));card.append(button);
      const details=el('details',undefined,{class:'studio-message-details'});details.append(el('summary','本次要求与配置'),el('p',r.instruction??'已保留上次的要求'),el('p',c?configurationLabel({...c,model:ex.model}):ex?.model??'历史配置'));card.append(details);box.append(card);
    }
  }
  async function chooseThread(id){
    preserveInstruction();historyFilter=null;selectedThread=id||null;const selected=discussion?.threads.find(t=>t.threadId===selectedThread),valid=configurationChoice(accounts,selected?.selection);
    if(valid){client.put('codex-selection',valid);renderedAccounts='';renderConfiguration();}
    client.put(threadKey(),selectedThread);pendingScroll=restored('assistant-scroll/'+mode+'/','/'+(mode==='discussion'?(selectedThread??'new'):'writing'));scrollToLatest=pendingScroll===null;closePanel();await loadTranscript();renderThreads();control();
  }
  async function loadTranscript(ticket=epoch){
    if(!selectedThread){transcript=null;renderTranscript();return;}
    const selected=selectedThread,result=await invoke('readDiscussion',{...scope(),threadId:selected});if(ticket!==epoch||selected!==selectedThread)return;
    transcript=result;requests.reconcile(scope(),result.turns);renderTranscript();control();
  }
  async function refresh({polling=false}={}){
    if(!view||navigationPending)return;const ticket=epoch,sequence=++refreshSequence,p=scope();
    const results=await Promise.allSettled([invoke('readDiscussionState',p),p.objectId&&!p.routeId?invoke('readWritingState',p):Promise.resolve(null)]);
    if(ticket!==epoch||sequence!==refreshSequence||navigationPending)return;
    if(polling){
      const failed=results.find(result=>result.status==='rejected');
      if(failed)throw failed.reason;
    }
    if(results[0].status==='fulfilled')discussion=results[0].value;else discussion=null;
    if(!p.routeId)writing=results[1].status==='fulfilled'?results[1].value:null;accounts=writing?.accounts??discussion?.accounts??accounts;renderConfiguration();
    const synthetic=['synthetic','mock'].includes(discussion?.mode??writing?.mode);$('assistant-qualification').hidden=!synthetic&&!!discussion;
    $('assistant-qualification').textContent=synthetic?'体验样本 · 合成内容，未调用模型':discussion?'':'暂时连接不上助手。历史和未发送文字仍保留。';
    renderThreads();renderWriting();await loadTranscript(ticket);
    if(ticket!==epoch||sequence!==refreshSequence)return;
    waiting=!!discussion?.activeTurnIds?.length||!!writing?.activeRunIds?.length;
    poll.sync();control();
    if(!polling&&view.position.routeId&&exposed)await storyDraft.refresh();
  }
  function preserveInstruction(){
    if(!view)return;const value=$('assistant-instruction').value;client.put('assistant-instruction/'+mode+'/'+scopeKey(),value);if(mode==='writing')client.put('instruction/'+scopeKey(),value);
    if(mode==='writing'||transcript||!selectedThread)client.put(scrollKey(),$('studio-assistant-content').scrollTop);
  }
  function loadMode(next){
    mode=next;client.put('assistant-mode',mode);
    for(const value of ['discussion','writing']){$('assistant-mode-'+value).setAttribute('aria-selected',String(mode===value));$('assistant-'+value).hidden=mode!==value;}
    $('assistant-history-toggle').hidden=mode!=='discussion';$('assistant-new-discussion').hidden=mode!=='discussion';
    $('assistant-instruction').value=restored('assistant-instruction/'+mode+'/')??(mode==='writing'?restored('instruction/'):null)??legacyInput()?.instruction??'';
    $('assistant-instruction-label').textContent=mode==='writing'?'这次想让助手写什么？':'和创作助手讨论';$('assistant-instruction').placeholder=mode==='writing'?'例如：重写重逢这场戏，把没说出口的话留在动作里…':'聊聊人物、情节，或一个还没成形的想法…';
    $('assistant-send-note').textContent=mode==='writing'?(view.position.routeId?'核对上次写作，不会重新生成':'来稿由你审阅采用'):'讨论不会改动文稿';renderMaterials();renderThreads();control();
    pendingScroll=restored('assistant-scroll/'+mode+'/','/'+(mode==='discussion'?(selectedThread??'new'):'writing'));if((mode==='writing'||transcript||!selectedThread)&&$('studio-creation-panel').hidden){$('studio-assistant-content').scrollTop=pendingScroll??0;pendingScroll=null;}
  }
  function setMode(next){preserveInstruction();closePanel();loadMode(next);}
  $('assistant-reply-cancel').onclick=()=>{if(busy||client.get(discussionKey(scope())))return;client.put(replyKey(),null);renderReplyReference();};
  async function sendDiscussion(ticket){
    const p=scope(),pending=client.get(discussionKey(p)),selected=thread(),selection=choice();
    if(!pending&&selected&&!sameChoice(selected.selection,selection))throw Error('请恢复这段讨论的原配置，或开始新讨论。');
    const instruction=$('assistant-instruction').value.trim();if(!pending&&!instruction)throw Error('先写下想聊的内容。');
    const replyReference=selectedThread?client.get(replyKey()):null;
    const result=await requests.discuss({...p,...(replyReference?{replyReference}:{}),commandId:client.uid(),threadId:selectedThread,expectedLastTurnId:transcript?.turns.at(-1)?.turnId??selected?.lastTurnId??null,selection,instruction,materials:materialChoice.selected()},{isCurrent:()=>ticket===epoch});
    if(ticket!==epoch)return;if(JSON.stringify(client.get(replyKey()))===JSON.stringify(replyReference))client.put(replyKey(),null);selectedThread=result.threadId??result.thread?.threadId??client.get(discussionKey(p))?.threadId??selectedThread;client.put(threadKey(),selectedThread);scrollToLatest=true;
    if($('assistant-instruction').value.trim()===(pending?.input.instruction??instruction)){$('assistant-instruction').value='';client.put('assistant-instruction/discussion/'+scopeKey(),'');}await refresh();
  }
  async function sendWriting(ticket){
    if(view.position.routeId){
      if(!defaultRoute())return;const key='writing/'+scopeKey(),pending=client.get(key);if(!pending)return;
      const original=await invoke('readWritingPreparation',{projectId:pending.projectId,objectId:pending.objectId,commandId:pending.commandId});
      if(original.runId){const known=await reconcileWriting(pending,key,ticket);if(ticket===epoch){await refresh();notify(known?'原写作结果已核对，没有重新生成。':'还没查到结果。上次的要求已保留，没有重新生成。');}}
      else if(ticket===epoch)notify(original.recorded?'上次的写作要求已保存，还没开始。你可以保留，也可以确认后取消。':'上次还没开始写。你可以保留上次的要求，也可以确认后取消。');return;
    }
    await editor.flush();const p=scope();if(!p.objectId||view.position.directionId!==view.document.branch.branchId)throw Error('请先切回原稿，再请助手接着写');
    const selected=materialChoice.selected().filter(m=>!m.baseline&&!materials.some(d=>d.document.objectId===m.documentId)&&view.listing.documents.some(d=>d.objectId===m.documentId));if(selected.length){const loaded=await Promise.all(selected.map(m=>invoke('readDocument',{projectId:p.projectId,objectId:m.documentId})));if(ticket!==epoch)return;materials=[...materials,...loaded];}
    const state=await invoke('readWritingState',p);if(ticket!==epoch)return;
    const key='writing/'+scopeKey();let pending=client.get(key);
    if(pending){
      const run=state.runs.find(r=>r.runId===pending.commandId);
      if(run?.workItems.some(w=>w.status!=='ready'||w.attempts.length)){const known=await reconcileWriting(pending,key,ticket);if(ticket!==epoch)return;await refresh();notify(known?'原任务结果已核对。下一次明确点击才会按当前要求新建写作。':'还没查到结果。上次的要求已保留，没有再次调用模型。');return;}
    }else{
      const instruction=$('assistant-instruction').value.trim();if(!instruction)throw Error('请先写下本次创作要求');
      pending={...p,schema:'writing-request/v2',commandId:client.uid(),expectedHead:view.document.state.head,expectedControlVersion:state.control.version,instruction,materials:materialChoice.selected().map(m=>({...m,baseline:m.baseline??(materials.find(d=>d.document.objectId===m.documentId)?.state.selection===m.revisionId?'adopted':materials.find(d=>d.document.objectId===m.documentId)?.state.head===m.revisionId?'exploration':'fixed'),descendants:false})),...(state.accounts?{selection:choice()}:{}),maxCalls:1,expiresAt:null};
      if(!pending.materials.length)throw Error('请明确勾选本次要发送的已保存材料');client.put(key,pending);
    }
    let prepared;try{prepared=await invoke('prepareWriting',pending);}catch(e){throw e;}
    if(ticket!==epoch)return;activeRunId=prepared.runId;await invoke('startWriting',{projectId:pending.projectId,objectId:pending.objectId,runId:prepared.runId});client.removeIf(key,pending);
    if($('assistant-instruction').value.trim()===pending.instruction){$('assistant-instruction').value='';client.put('assistant-instruction/writing/'+scopeKey(),'');client.put('instruction/'+scopeKey(),'');}
    await refresh();
  }
  async function reconcileWriting(pending,key,ticket=epoch){
    const input={projectId:pending.projectId,objectId:pending.objectId,runId:pending.commandId};
    let outcome=await invoke('readWritingOutcome',input);if(outcome.run.runId!==input.runId)throw Error('这不是上次的写作任务，请保留原记录');
    if(!knownWritingOutcome(outcome)){
      try{await invoke('recoverWriting',input);}catch(error){if(error.code==='EXECUTION_BUSY')return false;throw error;}
      outcome=await invoke('readWritingOutcome',input);if(outcome.run.runId!==input.runId)throw Error('这不是上次的写作任务，请保留原记录');
    }
    const known=knownWritingOutcome(outcome);if(known)client.removeIf(key,pending);if(ticket===epoch&&view?.position.routeId){writing={runs:[outcome.run],activeRunIds:[]};renderWriting();}return known;
  }
  async function showResult(runId){
    const ticket=epoch,p=writingScope(),outcome=await invoke('readWritingOutcome',{...p,runId});if(ticket!==epoch)return;activeRunId=runId;
    const candidate=outcome.candidates.at(-1);if(candidate?.revisionId)return {candidateRevisionId:candidate.revisionId};
    const text=candidate?.output?.text??outcome.run.workItems.at(-1)?.attempts.at(-1)?.runtime?.delivery?.output?.text;
    if(text){const prose=el('article',undefined,{class:'studio-writing-card studio-prose markdown-body'});renderProse(prose,text);$('assistant-writing-runs').append(prose);}notify(text?'交稿全文已保留，未覆盖当前草稿。':'还没收到稿子，请先核对进度。不会自动重新发送。');
  }
  $('assistant-account').onchange=()=>{
    historyFilter=null;
    const a=accounts.find(a=>a.id===$('assistant-account').value),saved=a?configurationChoice(accounts,client.get('codex-choice/'+a.accountHash)):null;
    renderModels(saved);rememberChoice();selectedThread=null;transcript=null;renderThreads();renderTranscript();control();
  };
  $('assistant-model').onchange=()=>{renderEfforts();rememberChoice();};$('assistant-effort').onchange=rememberChoice;
  async function refreshConfiguration(){const p=scope(),r=await invoke(p.routeId?'refreshDiscussionConfiguration':p.objectId?'refreshWritingConfiguration':'refreshDiscussionConfiguration',p);accounts=Array.isArray(r)?r:r.accounts??accounts;client.put('codex-catalog',accounts);renderedAccounts='';renderConfiguration();await refresh();}
  $('assistant-refresh-configuration').onclick=()=>act(refreshConfiguration);
  for(const value of ['discussion','writing'])$('assistant-mode-'+value).onclick=()=>{if(!busy)setMode(value);};
  $('assistant-legacy-writing').onclick=()=>{if(busy||navigationPending||!defaultRoute()||mode!=='writing'&&!legacyWriting())return;setMode(mode==='writing'?'discussion':'writing');renderWriting();};
  $('assistant-thread').onchange=()=>act(()=>chooseThread($('assistant-thread').value));
  $('assistant-new-discussion').onclick=()=>{
    if(busy||!view)return;requests.newDiscussion(scope());selectedThread=null;transcript=null;client.put(threadKey(),null);closePanel();
    $('assistant-instruction').value='';client.put('assistant-instruction/discussion/'+scopeKey(),'');renderThreads();renderTranscript();control();$('assistant-instruction').focus?.();
  };
  $('assistant-instruction').oninput=preserveInstruction;
  const send=()=>{if(!view||busy||$('assistant-send').disabled)return;closePanel();return act(ticket=>mode==='discussion'?sendDiscussion(ticket):sendWriting(ticket));};
  $('assistant-send').onclick=send;
  $('assistant-instruction').onkeydown=event=>{if(!isSendShortcut(event))return;event.preventDefault();return send();};
  $('assistant-recover-discussion').onclick=()=>act(async()=>{const turn=transcript.turns.at(-1);await invoke('recoverDiscussion',{...scope(),threadId:selectedThread,turnId:turn.turnId});await refresh();});
  $('assistant-cancel-discussion').onclick=()=>act(async()=>{const turn=transcript.turns.at(-1);await invoke('cancelDiscussion',{...scope(),threadId:selectedThread,turnId:turn.turnId});await refresh();});
  $('assistant-takeover').onclick=()=>act(async()=>{await editor.flush();const p=scope(),state=await invoke('readWritingState',p);await client.operation('takeover/'+editor.current.key,'takeoverWriting',{...p,commandId:client.uid(),expectedControlVersion:state.control.version,text:'创作者从统一工作台明确接管本稿，停止后续读取和提交。'});await refresh();notify('你已接手。正在提交的请求会尽力停止，晚到来稿仍保留。');});
  $('assistant-recover-writing').onclick=()=>act(async ticket=>{const key='writing/'+scopeKey(),pending=client.get(key);if(pending?.commandId===activeRunId)await reconcileWriting(pending,key,ticket);else await invoke('recoverWriting',{...writingScope(),runId:activeRunId});if(ticket===epoch)await refresh();});
  $('assistant-discard-writing').onclick=()=>act(async ticket=>{const key='writing/'+scopeKey(),pending=client.get(key);if(!pending)return;const original=await invoke('readWritingPreparation',{projectId:pending.projectId,objectId:pending.objectId,commandId:pending.commandId});const outcome=original.runId?await invoke('readWritingOutcome',{projectId:pending.projectId,objectId:pending.objectId,runId:pending.commandId}):null;if(outcome?.run.workItems.some(w=>w.status!=='ready'||w.attempts.length))throw Error('这次写作已有执行记录，请先核对结果');const removed=client.removeIf(key,pending);if(ticket===epoch){await refresh();notify(removed?'原准备记录保留。现在可以填写新的写作要求。':'这次已核对，还有一次操作需要确认。');}});
  $('assistant-history-toggle').onclick=()=>panel('history');$('assistant-configuration-toggle').onclick=()=>{panel('configuration');if(openPanel==='configuration'&&!accounts.length)act(refreshConfiguration);};$('assistant-materials-toggle').onclick=async()=>{const ticket=epoch;panel('materials');if(openPanel==='materials')try{await loadMaterials();}catch{if(ticket===epoch)notify('参考资料暂时未读全，您的选择仍保留。请关闭后再打开重试。',true);}};
  root.onclick=event=>{if(event.target.closest?.('[data-close-panel]'))closePanel();};
  root.onkeydown=event=>{if(event.key==='Escape'&&openPanel){event.preventDefault();event.stopPropagation();closePanel();$('assistant-instruction').focus?.();}};
  root.onpointerdown=event=>{if(openPanel&&!event.target.closest?.('.studio-assistant-sheet,.studio-composer-chip,#assistant-history-toggle'))closePanel();};
  $('studio-assistant-content').onscroll=()=>{$('assistant-jump-latest').hidden=mode!=='discussion'||nearBottom();if(view&&(mode==='writing'||transcript||!selectedThread))client.put(scrollKey(),$('studio-assistant-content').scrollTop);};$('assistant-jump-latest').onclick=jumpLatest;
  return {setVisible,async mount(next){
    poll.stop();waiting=false;exposed=root.getBoundingClientRect().width>0;
    storyDraft.setVisible(exposed);creation.setVisible(exposed);
    preserveInstruction();view=next;historyFilter=null;materialsLoaded=false;materialTask=null;navigationPending=false;root.inert=false;const ticket=++epoch;refreshSequence++;busy=false;writing=discussion=transcript=null;accounts=client.get('codex-catalog')??[];renderedAccounts='';materials=[];activeRunId=null;transcriptSignature=writingSignature=threadSignature='';closePanel();
    $('assistant-project').textContent=next.catalog.project.name;$('assistant-document').textContent=next.document?'当前文稿 · '+next.document.document.name:'围绕「'+next.catalog.project.name+'」讨论';$('assistant-version').textContent=next.revision?versionName(next.revision):'';
    selectedThread=restored('discussion-thread/','/'+(client.get('codex-selection')?.accountHash??'unselected'))??restored('discussion/')?.threadId??null;scrollToLatest=true;loadMode(next.position.routeId?'discussion':client.get('assistant-mode')??'discussion');renderThreads();renderTranscript();renderWriting();
    storyDraft.mount();generate.hidden=!next.position.routeId;$('assistant-modes').hidden=!!next.position.routeId;creation.mount(next).catch(e=>{if(ticket===epoch)notify(e.message,true);});
    await refresh();
  },openConfiguration(){panel('configuration');if(!accounts.length)act(refreshConfiguration);},getConfiguration:choice,setNavigationPending(value){navigationPending=value;root.inert=value;},async openNoteSource(source){if(!view||scope().projectId!==source.projectId||scope().objectId!==source.objectId)return;setMode('discussion');await chooseThread(source.threadId);root.querySelector('[data-turn-id="'+source.turnId+'"]')?.scrollIntoView({block:'center'});},openCreationPlan:context=>creation.openPlan(context),refresh,get busy(){return busy||creation.busy||storyDraft.busy;},captureCreationSource:source=>creation.captureSource(source),clear(){poll.stop();waiting=false;creation.clear();storyDraft.clear();preserveInstruction();epoch++;view=null;writing=discussion=transcript=null;busy=false;closePanel();control();},preserve:preserveInstruction};
}
