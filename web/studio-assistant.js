import {createMaterialSelection,uncertain} from './writing-client.js';

const terminal=status=>['completed','failed','interrupted'].includes(status);
const discussionKey=p=>'discussion/'+p.projectId+'/'+(p.objectId??'project');
const locator=p=>({projectId:p.input.projectId,objectId:p.input.objectId,threadId:p.threadId,turnId:p.turnId});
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
      const result=await invoke('readDiscussion',{projectId:pending.input.projectId,objectId:pending.input.objectId,threadId:pending.threadId});
      const turn=result.turns.find(t=>t.turnId===pending.turnId);
      if(!turn)throw Error('原讨论记录尚未核对，请保留原请求');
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
const statusLabels={prepared:'已准备 · 尚未启动',submitted:'已提交 · 等待原结果',running:'正在讨论',completed:'已完成',failed:'失败 · 正文可能不完整',interrupted:'已中断 · 正文可能不完整',unknown:'结果未知 · 请核对原结果',cancel_requested:'已请求停止 · 尚未确认'};
const identity=selection=>selection?[selection.accountId,selection.accountHash?.slice(0,10),selection.model,selection.reasoningEffort,'CLI '+selection.cliVersion].filter(Boolean).join(' / '):'历史配置未提供';
const knownWritingOutcome=outcome=>!!outcome.run.workItems.length&&outcome.run.workItems.every(work=>
  ['succeeded','failed','interrupted','conflict'].includes(work.status)&&
  ['succeeded','failed','cancelled','late','conflict'].includes(work.attempts.at(-1)?.runtime?.status));

export function createStudioAssistant({root,client,editor,notify,openCandidate,readCatalog}){
  let view=null,epoch=0,busy=false,writing=null,discussion=null,transcript=null,selectedThread=null,mode='discussion',accounts=[],materials=[],materialChoice=null,renderedAccounts='';
  let activeRunId=null,refreshSequence=0;
  const requests=createAssistantRequests(client),invoke=client.invoke;
  const scope=()=>({projectId:view.position.projectId,objectId:view.document?.document.objectId??null});
  const scopeKey=()=>view.position.projectId+'/'+(scope().objectId??'project');
  const threadKey=()=> 'discussion-thread/'+scopeKey()+'/'+(client.get('codex-selection')?.accountHash??'unselected');
  const can=action=>view?.catalog.actions.includes(action);
  const canExecute=()=>can('controlAgent')&&can('executeAgent');
  const $=id=>root.querySelector('#'+id);
  root.innerHTML=`<div class="main-agent-toolbar studio-assistant-tabs" role="tablist" aria-label="助手模式"><button class="btn btn-sm" id="assistant-mode-discussion" role="tab">讨论</button><button class="btn btn-sm" id="assistant-mode-writing" role="tab">交给 Agent 写</button></div>
    <div class="main-agent-conversation" id="studio-assistant-content"><div class="studio-context"><strong id="assistant-project"></strong><p id="assistant-document"></p><p id="assistant-version"></p></div>
    <p id="assistant-qualification" class="studio-help"></p><details id="assistant-configuration"><summary>账号与模型 · 用于下一次请求</summary><label for="assistant-account">账号</label><select id="assistant-account"></select><label for="assistant-model">模型</label><select id="assistant-model"></select><label for="assistant-effort">推理档位</label><select id="assistant-effort"></select><button class="btn btn-sm btn-secondary" id="assistant-refresh-configuration">刷新账号与模型目录</button><p id="assistant-configuration-note" class="studio-help"></p></details>
    <section id="assistant-discussion"><div class="studio-edit-tools"><label for="assistant-thread">讨论记录</label><button class="btn btn-sm btn-secondary" id="assistant-new-discussion">新讨论</button></div><select id="assistant-thread" aria-label="本账号的讨论记录"></select><p id="assistant-thread-identity" class="studio-help"></p><div id="assistant-transcript" aria-live="polite"></div><div class="studio-edit-tools"><button class="btn btn-sm btn-secondary" id="assistant-recover-discussion">核对原结果</button><button class="btn btn-sm btn-secondary" id="assistant-cancel-discussion">停止本轮</button></div></section>
    <section id="assistant-writing" hidden><p id="assistant-writing-limit" class="studio-help"></p><div id="assistant-writing-status" role="status"></div><button class="btn btn-sm btn-secondary" id="assistant-takeover">我来接手</button><button class="btn btn-sm btn-secondary" id="assistant-recover-writing">核对原结果</button><button class="btn btn-sm btn-secondary" id="assistant-discard-writing" hidden>保留原准备任务，另建一次</button><div id="assistant-writing-runs"></div></section>
    <details id="assistant-materials-details"><summary>本次使用的准确材料</summary><div id="assistant-materials"></div><p class="studio-help">只发送勾选的已保存版本；未勾选的草稿留在本机。写作须包含当前保存稿作为起点。</p></details><div id="assistant-runs" hidden></div></div>
    <div class="main-agent-input-area"><label for="assistant-instruction" id="assistant-instruction-label">继续聊聊这个作品</label><textarea id="assistant-instruction" class="main-agent-textarea" rows="4" placeholder="写下问题或创作要求…"></textarea><div class="studio-input-footer"><span id="assistant-send-note">只讨论，不写入文稿</span><button class="btn btn-primary btn-sm" id="assistant-send">发送讨论</button></div><p id="assistant-pending-note" class="studio-help" role="status"></p></div>`;
  function choice(){return configurationChoice(accounts,client.get('codex-selection'));}
  function control(){
    if(!view){for(const node of root.querySelectorAll('button,input,textarea,select'))node.disabled=true;return;}
    $('assistant-instruction').disabled=false;$('assistant-thread').disabled=busy;
    for(const m of ['discussion','writing'])$('assistant-mode-'+m).disabled=busy;
    const home=!!view?.document&&view.position.directionId===view.document.branch.branchId;
    $('assistant-send').disabled=busy||!canExecute()||!choice()||(mode==='writing'?(!home||!writing?.enabled||!!writing?.activeRunIds.length):!discussion?.enabled);
    $('assistant-account').disabled=busy;
    for(const id of ['assistant-model','assistant-effort','assistant-refresh-configuration'])$(id).disabled=busy||!canExecute();
    $('assistant-new-discussion').disabled=busy||!view;
    $('assistant-takeover').disabled=busy||!home||!can('controlAgent');
    $('assistant-recover-writing').disabled=busy||!activeRunId||!can('executeAgent');
    const turn=transcript?.turns.at(-1);$('assistant-recover-discussion').disabled=busy||!turn||terminal(turn.status)||turn.status==='prepared'||!can('executeAgent');
    $('assistant-cancel-discussion').disabled=busy||!turn||terminal(turn.status)||!can('executeAgent');
    $('assistant-discard-writing').disabled=busy;
    const pending=client.get(mode==='writing'?'writing/'+scopeKey():discussionKey(scope()));
    $('assistant-pending-note').textContent=pending?'原请求尚待核对；账号、模型、材料与指令保留原值。':'';
    $('assistant-send').textContent=pending?'继续核对原请求':mode==='writing'?'明确开始本次写作':'发送讨论';
  }
  async function act(fn){if(busy)return;busy=true;control();const ticket=epoch;let result;try{result=await fn(ticket);}catch(e){if(ticket===epoch)notify(e.message,true);}finally{if(ticket===epoch){busy=false;control();}}if(ticket===epoch&&result?.candidateRevisionId)try{await openCandidate(result.candidateRevisionId);}catch(e){notify(e.message,true);}}
  function renderModels(saved){
    const a=accounts.find(a=>a.id===$('assistant-account').value&&a.available);$('assistant-model').replaceChildren(option('','请选择模型'));
    for(const m of a?.models??[])$('assistant-model').append(option(m.model,m.label??m.model));$('assistant-model').value=saved?.model??'';renderEfforts(saved?.reasoningEffort);
  }
  function renderEfforts(saved){const a=accounts.find(a=>a.id===$('assistant-account').value),m=a?.models.find(m=>m.model===$('assistant-model').value);$('assistant-effort').replaceChildren();for(const e of m?.efforts??[])$('assistant-effort').append(option(e.value,e.value));$('assistant-effort').value=saved??m?.defaultEffort??'';}
  function rememberChoice(){
    const a=accounts.find(a=>a.id===$('assistant-account').value),candidate=a?{accountId:a.id,accountHash:a.accountHash,cliVersion:a.cliVersion,executableHash:a.executableHash,codeModeHostHash:a.codeModeHostHash,model:$('assistant-model').value,reasoningEffort:$('assistant-effort').value}:null;
    client.put('codex-selection',configurationChoice(accounts,candidate));$('assistant-configuration-note').textContent=choice()?'下次请求：'+identity(choice())+'。已有任务保留原配置。':'请明确选择有效账号、模型和档位。';control();
  }
  function renderConfiguration(){
    const historical=[...new Set((discussion?.threads??[]).map(t=>t.selection?.accountId).filter(Boolean))],signature=JSON.stringify([accounts,historical]);if(signature===renderedAccounts)return;renderedAccounts=signature;
    const saved=client.get('codex-selection'),valid=configurationChoice(accounts,saved);$('assistant-account').replaceChildren(option('','请选择账号'));
    for(const a of accounts)$('assistant-account').append(option(a.id,a.label+(a.available?' · '+a.accountHash.slice(0,10):' · 不可用，仅查看历史（'+a.error+'）')));
    for(const id of historical.filter(id=>!accounts.some(a=>a.id===id)))$('assistant-account').append(option(id,id+' · 历史账号，仅可阅读'));
    $('assistant-account').value=valid?.accountId??(saved?.accountId&&(accounts.some(a=>a.id===saved.accountId)||historical.includes(saved.accountId))?saved.accountId:'');renderModels(valid);$('assistant-configuration-note').textContent=valid?'下次请求：'+identity(valid)+'。已有任务保留原配置。':'请明确选择有效账号、模型和档位；旧任务不会改绑。';
  }
  function renderMaterials(){
    materialChoice=createMaterialSelection(client,(mode==='writing'?'materials/':'discussion-materials/')+scopeKey());const box=$('assistant-materials');box.replaceChildren();
    for(const d of materialChoice.rows(materials)){const row=el('label',undefined,{class:'studio-material'}),check=el('input',undefined,{type:'checkbox','data-material-document':d.documentId}),select=el('select',undefined,{'aria-label':d.document.name+'的材料版本','data-material-revision':d.documentId});check.checked=d.selected;
      for(const r of d.revisions)select.append(option(r.revisionId,(r.revisionId===d.state.selection?'已采用':'已保存')+' · '+r.revisionId.slice(0,8)+' · '+r.content.text.split('\n')[0].slice(0,20)));
      if(!d.revisions.some(r=>r.revisionId===d.revisionId))select.append(option(d.revisionId,'所选准确版本暂不可读 · '+d.revisionId.slice(0,8)));
      select.value=d.revisionId;const update=()=>materialChoice.choose(d.documentId,select.value,check.checked);check.onchange=update;select.onchange=update;row.append(check,el('span',d.document.name),select);box.append(row);}
    if(!materials.length)box.append(el('p','暂无可选择的已保存版本。讨论可不带材料。',{class:'studio-help'}));
  }
  function renderThreads(){
    const selectedAccount=$('assistant-account').value,all=discussion?.threads??[],rows=all.filter(t=>t.selection?.accountId===selectedAccount);
    // A selected historical thread stays visible even after its original account
    // is no longer available; it can be read, but cannot be silently rebound.
    const existing=all.find(t=>t.threadId===selectedThread);if(existing&&!rows.includes(existing))rows.push(existing);
    $('assistant-thread').replaceChildren(option('','新讨论 · 尚未发送'));
    for(const t of rows)$('assistant-thread').append(option(t.threadId,(statusLabels[t.status]??t.status??'讨论')+' · '+identity(t.selection)+' · '+t.threadId.slice(0,8)));
    $('assistant-thread').value=selectedThread??'';
    $('assistant-thread-identity').textContent=existing?'本对话固定配置：'+identity(existing.selection):'新讨论使用当前选择；继续旧讨论始终保留原账号与模型。';
  }
  function renderTranscript(){
    const box=$('assistant-transcript');box.replaceChildren();
    for(const turn of transcript?.turns??[]){const item=el('article',undefined,{class:'studio-discussion-turn','data-turn-id':turn.turnId});item.append(el('strong','你 · 第 '+turn.sequence+' 轮'),el('pre',turn.instruction,{class:'studio-message'}),el('small',statusLabels[turn.status]??turn.status));
      if(turn.assistantText)item.append(el('strong','助手'),el('pre',turn.assistantText,{class:'studio-message','data-assistant-text':turn.turnId}));
      if(turn.diagnostic)item.append(el('p',typeof turn.diagnostic==='string'?turn.diagnostic:JSON.stringify(turn.diagnostic),{class:'studio-help'}));
      const evidence=el('details');evidence.append(el('summary','本轮准确材料与配置'),el('p',identity(transcript.thread.selection)));
      for(const m of turn.snapshot?.materials??turn.materials??[])evidence.append(el('p',(m.documentName??m.documentId)+' · '+m.revisionId));item.append(evidence);box.append(item);}
    if(!transcript?.turns.length)box.append(el('p','在这里讨论作品。讨论历史与文稿分别保存。',{class:'studio-help'}));
  }
  function renderWriting(){
    const home=view.document&&view.position.directionId===view.document.branch.branchId;
    $('assistant-writing-limit').textContent=!view.document?'先选择要写的文稿。':!home?'当前为历史分叉写法，可人工编辑和保存。Agent 当前只支持原写法；切回后再明确委派。':'一次明确委派最多 1 次受控调用；新要求不自动启动或采用。';
    const runs=writing?.runs??[],last=runs.find(r=>r.runId===activeRunId)??runs.at(-1);activeRunId=last?.runId??null;
    const work=last?.workItems.at(-1),attempt=work?.attempts.at(-1);$('assistant-writing-status').textContent=last?'原任务状态：'+(attempt?.runtime?.status??work?.status??last.status)+(work?.candidateId?' · 已交稿，等待你决定':''):'还没有写作任务。';
    $('assistant-writing-runs').replaceChildren();for(const r of runs){const ex=r.events.find(e=>e.kind==='createExecutionRun')?.payload.basis.candidateBasis.policy.executor,c=ex?.configuration,b=el('button','查看交稿 · '+r.workItems.at(-1).status+' · '+(c?identity({...c,model:ex.model,cliVersion:ex.version}):ex?.model??'历史配置'),{class:'studio-run-button','data-run-id':r.runId});b.onclick=()=>act(()=>showResult(r.runId));$('assistant-writing-runs').append(b);}
    const pending=client.get('writing/'+scopeKey()),prepared=runs.find(r=>r.runId===pending?.commandId);$('assistant-discard-writing').hidden=!prepared||prepared.workItems.some(w=>w.status!=='ready'||w.attempts.length);
  }
  async function loadTranscript(ticket=epoch){
    if(!selectedThread){transcript=null;renderTranscript();return;}
    const selected=selectedThread,result=await invoke('readDiscussion',{...scope(),threadId:selected});if(ticket!==epoch||selected!==selectedThread)return;
    transcript=result;requests.reconcile(scope(),result.turns);renderTranscript();renderThreads();control();
  }
  async function refresh(){
    if(!view)return;const ticket=epoch,sequence=++refreshSequence,p=scope();
    const results=await Promise.allSettled([invoke('readDiscussionState',p),p.objectId?invoke('readWritingState',p):Promise.resolve(null)]);
    if(ticket!==epoch||sequence!==refreshSequence)return;
    if(results[0].status==='fulfilled'){discussion=results[0].value;}else{discussion=null;$('assistant-qualification').textContent='讨论服务暂未接通；历史与未确认请求保留。'+results[0].reason.message;}
    if(results[1].status==='fulfilled')writing=results[1].value;else writing=null;
    accounts=writing?.accounts??discussion?.accounts??[];renderConfiguration();
    if(discussion){const synthetic=discussion.mode==='synthetic'||discussion.mode==='mock';$('assistant-qualification').textContent=(synthetic?'合成验收环境':'真实接入资格待本轮验证')+' · '+(typeof discussion.qualification==='string'?discussion.qualification:discussion.qualification?JSON.stringify(discussion.qualification):'不代表真人创作质量验收');}
    renderThreads();renderWriting();await loadTranscript(ticket);if(ticket===epoch)control();
  }
  function preserveInstruction(){
    if(!view)return;const value=$('assistant-instruction').value;client.put('assistant-instruction/'+mode+'/'+scopeKey(),value);if(mode==='writing')client.put('instruction/'+scopeKey(),value);
  }
  function loadMode(next){
    mode=next;client.put('assistant-mode',mode);
    for(const value of ['discussion','writing']){$('assistant-mode-'+value).setAttribute('aria-selected',String(mode===value));$('assistant-'+value).hidden=mode!==value;}
    $('assistant-instruction').value=client.get('assistant-instruction/'+mode+'/'+scopeKey())??(mode==='writing'?client.get('instruction/'+scopeKey()):'')??'';
    $('assistant-instruction-label').textContent=mode==='writing'?'这一次，想写什么？':'继续聊聊这个作品';$('assistant-send-note').textContent=mode==='writing'?'单次写作 · 待你审阅采用':'只讨论，不写入文稿';renderMaterials();control();
  }
  function setMode(next){preserveInstruction();loadMode(next);}
  async function sendDiscussion(ticket){
    const p=scope(),pending=client.get(discussionKey(p));
    const thread=discussion?.threads.find(t=>t.threadId===selectedThread),selection=choice();
    if(!pending&&thread&&['accountId','accountHash','cliVersion','executableHash','codeModeHostHash','model','reasoningEffort'].some(k=>thread.selection[k]!==selection?.[k]))throw Error('当前选择与这段对话的固定配置不同。请切回原配置，或明确新建讨论。');
    const instruction=$('assistant-instruction').value.trim();if(!pending&&!instruction)throw Error('请先写下讨论内容');
    const result=await requests.discuss({...p,commandId:client.uid(),threadId:selectedThread,expectedLastTurnId:transcript?.turns.at(-1)?.turnId??thread?.lastTurnId??null,selection,instruction,materials:materialChoice.selected()},{isCurrent:()=>ticket===epoch});
    if(ticket!==epoch)return;selectedThread=result.threadId??result.thread?.threadId??client.get(discussionKey(p))?.threadId??selectedThread;client.put(threadKey(),selectedThread);
    if($('assistant-instruction').value.trim()===(pending?.input.instruction??instruction)){$('assistant-instruction').value='';client.put('assistant-instruction/discussion/'+scopeKey(),'');}await refresh();
  }
  async function sendWriting(ticket){
    await editor.flush();const p=scope();if(!p.objectId||view.position.directionId!==view.document.branch.branchId)throw Error('请切回原写法后明确委派');
    const state=await invoke('readWritingState',p);if(ticket!==epoch)return;
    const key='writing/'+scopeKey();let pending=client.get(key);
    if(pending){
      const run=state.runs.find(r=>r.runId===pending.commandId);
      if(run?.workItems.some(w=>w.status!=='ready'||w.attempts.length)){const known=await reconcileWriting(pending);if(ticket!==epoch)return;await refresh();notify(known?'原任务结果已核对。下一次明确点击才会按当前要求新建写作。':'原任务仍未确认，原请求继续保留；没有重新发起模型。');return;}
    }else{
      const instruction=$('assistant-instruction').value.trim();if(!instruction)throw Error('请先写下本次创作要求');
      pending={...p,commandId:client.uid(),expectedHead:view.document.state.head,expectedControlVersion:state.control.version,instruction,materials:materialChoice.selected().map(m=>({...m,descendants:false})),...(state.accounts?{selection:choice()}:{}),maxCalls:1,expiresAt:Date.now()+3600000};
      if(!pending.materials.length)throw Error('请明确勾选本次要发送的已保存材料');client.put(key,pending);
    }
    let prepared;try{prepared=await invoke('prepareWriting',pending);}catch(e){if(!uncertain(e))client.removeIf(key,pending);throw e;}
    if(ticket!==epoch)return;activeRunId=prepared.runId;await invoke('startWriting',{projectId:pending.projectId,objectId:pending.objectId,runId:prepared.runId});client.removeIf(key,pending);await refresh();
  }
  async function reconcileWriting(pending){
    const input={projectId:pending.projectId,objectId:pending.objectId,runId:pending.commandId};
    let outcome=await invoke('readWritingOutcome',input);if(outcome.run.runId!==input.runId)throw Error('原写作任务身份不一致，请保留请求');
    if(!knownWritingOutcome(outcome)){
      try{await invoke('recoverWriting',input);}catch(error){if(error.code==='EXECUTION_BUSY')return false;throw error;}
      outcome=await invoke('readWritingOutcome',input);if(outcome.run.runId!==input.runId)throw Error('原写作任务身份不一致，请保留请求');
    }
    const known=knownWritingOutcome(outcome);if(known)client.removeIf('writing/'+pending.projectId+'/'+pending.objectId,pending);return known;
  }
  async function showResult(runId){
    const ticket=epoch,p=scope(),outcome=await invoke('readWritingOutcome',{...p,runId});if(ticket!==epoch)return;activeRunId=runId;
    const candidate=outcome.candidates.at(-1);if(candidate?.revisionId)return {candidateRevisionId:candidate.revisionId};
    const text=candidate?.output?.text??outcome.run.workItems.at(-1)?.attempts.at(-1)?.runtime?.delivery?.output?.text;
    if(text)$('assistant-writing-runs').append(el('pre',text,{class:'studio-message'}));notify(text?'交稿全文已保留，未覆盖当前草稿。':'尚无交稿；请核对原任务，不会自动重发。');
  }
  $('assistant-account').onchange=()=>{renderModels();rememberChoice();selectedThread=null;transcript=null;renderThreads();renderTranscript();};
  $('assistant-model').onchange=()=>{renderEfforts();rememberChoice();};$('assistant-effort').onchange=rememberChoice;
  $('assistant-refresh-configuration').onclick=()=>act(async()=>{await invoke(scope().objectId?'refreshWritingConfiguration':'refreshDiscussionConfiguration',scope());renderedAccounts='';await refresh();});
  for(const value of ['discussion','writing'])$('assistant-mode-'+value).onclick=()=>{if(!busy)setMode(value);};
  $('assistant-thread').onchange=()=>act(async()=>{selectedThread=$('assistant-thread').value||null;client.put(threadKey(),selectedThread);await loadTranscript();});
  $('assistant-new-discussion').onclick=()=>{if(busy)return;requests.newDiscussion(scope());selectedThread=null;transcript=null;client.put(threadKey(),null);$('assistant-instruction').value='';client.put('assistant-instruction/discussion/'+scopeKey(),'');renderThreads();renderTranscript();control();};
  $('assistant-instruction').oninput=preserveInstruction;
  $('assistant-send').onclick=()=>act(ticket=>mode==='discussion'?sendDiscussion(ticket):sendWriting(ticket));
  $('assistant-recover-discussion').onclick=()=>act(async()=>{const turn=transcript.turns.at(-1);await invoke('recoverDiscussion',{...scope(),threadId:selectedThread,turnId:turn.turnId});await refresh();});
  $('assistant-cancel-discussion').onclick=()=>act(async()=>{const turn=transcript.turns.at(-1);await invoke('cancelDiscussion',{...scope(),threadId:selectedThread,turnId:turn.turnId});await refresh();});
  $('assistant-takeover').onclick=()=>act(async()=>{await editor.flush();const p=scope(),state=await invoke('readWritingState',p);await client.operation('takeover/'+editor.current.key,'takeoverWriting',{...p,commandId:client.uid(),expectedControlVersion:state.control.version,text:'创作者从统一工作台明确接管本稿，停止后续读取和提交。'});await refresh();notify('你已接手。已提交的远端请求只尽力停止，晚到内容保留。');});
  $('assistant-recover-writing').onclick=()=>act(async ticket=>{const pending=client.get('writing/'+scopeKey());if(pending?.commandId===activeRunId)await reconcileWriting(pending);else await invoke('recoverWriting',{...scope(),runId:activeRunId});if(ticket===epoch)await refresh();});
  $('assistant-discard-writing').onclick=()=>act(async()=>{const key='writing/'+scopeKey(),pending=client.get(key);if(!pending)return;const outcome=await invoke('readWritingOutcome',{projectId:pending.projectId,objectId:pending.objectId,runId:pending.commandId});if(outcome.run.workItems.some(w=>w.status!=='ready'||w.attempts.length))throw Error('原任务已有执行记录，请先核对结果');client.put(key,null);await refresh();notify('原准备任务与授权保留。下次明确开始将建立新请求。');});
  return {async mount(next){
    preserveInstruction();view=next;const ticket=++epoch;refreshSequence++;busy=false;writing=discussion=transcript=null;accounts=[];renderedAccounts='';materials=[];activeRunId=null;
    $('assistant-project').textContent=next.catalog.project.name;$('assistant-document').textContent=next.document?.document.name??'作品级讨论';$('assistant-version').textContent=next.position.revisionId?'准确版本 '+next.position.revisionId.slice(0,8):'尚未指定版本';
    selectedThread=client.get(threadKey())??client.get(discussionKey(scope()))?.threadId??null;loadMode(client.get('assistant-mode')??'discussion');renderThreads();renderTranscript();renderWriting();
    const materialTask=readCatalog({projectId:next.position.projectId,episode:'all'}).then(catalog=>{if(ticket!==epoch)return [];const ids=new Set(catalog.objects.filter(d=>d.kind==='Document'&&d.type==='story').map(d=>d.objectId));return Promise.all(next.listing.documents.filter(d=>ids.has(d.objectId)).map(d=>invoke('readDocument',{projectId:next.position.projectId,objectId:d.objectId})));}).then(result=>{if(ticket===epoch){materials=result;renderMaterials();}});
    const results=await Promise.allSettled([refresh(),materialTask]);if(ticket===epoch&&results[1].status==='rejected')$('assistant-materials').append(el('p','准确材料读取未完成，请重新读取作品。',{class:'studio-help'}));
  },refresh,get busy(){return busy;},clear(){preserveInstruction();epoch++;view=null;writing=discussion=transcript=null;busy=false;control();},preserve:preserveInstruction};
}
