import {createWorkPoll} from './studio-state.js';
import {configurationChoice} from './studio-assistant.js';
import {configurationLabel,accountName,effortName} from './studio-presentation.js';

const copy=value=>structuredClone(value);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const terminal=status=>['complete','stopped'].includes(status);
const requestKey=(projectId,id)=>`production-generation/${projectId}/${id}`;
const stopKey=(projectId,id)=>`production-generation-stop/${projectId}/${id}`;
const indexKey=projectId=>'production-generation-pending/'+projectId;
export const generationStatusText=status=>({preparing:'正在准备选好的剧本',needed:'尚未生成，等待继续',ready:'等待轮到这份剧本',running:'正在生成镜头与声音',blocked:'需要处理后才能继续',stopped:'已停止，已有结果保留',complete:'方案已保存，等你审阅',absent:'还没开始生成',unknown:'提交结果待核对',stopping:'停止结果待核对'}[status]??'状态尚未确认，请核对');
export const generationErrorText=error=>({ACTION_NOT_ALLOWED:'当前成员没有生成或控制任务的权限。',FORBIDDEN:'当前成员不能继续这次生成。',PRODUCTION_VERSION_CONFLICT:'制作方案已有新的保存版本。当前稿与生成结果会保留，请核对后再继续。',CONNECTION_UNCERTAIN:'连接中断，暂时无法确认结果。请先核对进度，避免重复生成。',WRITING_RUNTIME_BUSY:'助手正在处理另一项任务，请稍后查看这次的进度。',EXECUTOR_CONFIGURATION_MISMATCH:'模型设置和开始生成时不同。请恢复当时的设置再继续。',INVALID_GENERATION_REQUEST:'请核对所选范围、创作要求和调用次数。'}[error?.code]??(!error?.code&&/^[\u3400-\u9fff]/.test(error?.message??'')?error.message:'这次操作还没完成，之前的设置已保留。请先核对进度，详情可在日志里查看。'));
export function generationActionAllowed(actions,action){if(action==='stop')return actions.includes('controlAgent');if(['open','forget','refresh'].includes(action))return true;return ['edit','createWriting','controlAgent','executeAgent'].every(a=>actions.includes(a));}
export function productionGenerationRows(local,stored){const accepted=new Map(stored.map(row=>[row.requestId,row]));return [...local.filter(row=>!accepted.has(row.requestId)).reverse(),...[...accepted.values()].reverse()];}
export function orderGenerationCards(list,ordered){for(const [index,card]of ordered.entries())if(list.children[index]!==card)list.insertBefore(card,list.children[index]??null);}

// Only request intent and exact IDs are cached. Generated content and execution
// state remain in the original service. Every key is member-scoped by client.
export function createProductionGenerationRequests(client){
  const inflight=new Map(),last=new Map();
  const ids=projectId=>{const value=client.get(indexKey(projectId));return Array.isArray(value)?value.filter(x=>typeof x==='string'):[];};
  const persist=(key,value)=>{client.put(key,value);if(!same(client.get(key),value))throw Error('无法在本机保留本次请求。请恢复浏览器存储后再开始。');};
  function remember(projectId,id){const key=indexKey(projectId),current=ids(projectId);if(!current.includes(id))persist(key,[...current,id]);}
  function prune(projectId,id){if(client.get(requestKey(projectId,id))||client.get(stopKey(projectId,id)))return;const old=client.get(indexKey(projectId));if(Array.isArray(old))client.replaceIf(indexKey(projectId),old,old.filter(x=>x!==id));}
  function clear(projectId,id,key){const old=client.get(key);if(old)client.removeIf(key,old);prune(projectId,id);}
  function observe(projectId,id,result){
    if(!result||result.requestId!==id||!['preparing','running','blocked','stopped','complete','absent'].includes(result.status))throw Error('收到的结果和这次生成对不上，请再核对一次。');
    last.set(projectId+'/'+id,copy(result));
    if(result.status!=='absent')clear(projectId,id,requestKey(projectId,id));
    else {const key=requestKey(projectId,id),record=client.get(key);if(record)client.replaceIf(key,record,{...record,phase:'absent'});}
    if(terminal(result.status))clear(projectId,id,stopKey(projectId,id));
    return result;
  }
  const exclusive=(key,action)=>{if(inflight.has(key))return inflight.get(key);const work=action();inflight.set(key,work);work.then(()=>inflight.delete(key),()=>inflight.delete(key));return work;};
  async function send(projectId,id,record){
    try{return observe(projectId,id,await client.invoke('startProductionGeneration',copy(record.input)));}
    catch(error){const key=requestKey(projectId,id),stored=client.get(key);if(stored&&same(stored.input,record.input))client.replaceIf(key,stored,{...stored,phase:'unknown'});throw error;}
  }
  const api={
    start(input){const projectId=input.projectId,id=input.commandId,key=requestKey(projectId,id);return exclusive(key,async()=>{
      const old=client.get(key);if(old){if(!same(old.input,input))throw Error('本次生成沿用开始时的设置。请先核对上次操作。');return api.read(projectId,id);}
      const record={input:copy(input),phase:'sending'};persist(key,record);remember(projectId,id);return send(projectId,id,record);
    });},
    read:async(projectId,id)=>observe(projectId,id,await client.invoke('readProductionGeneration',{projectId,commandId:id})),
    reconcile(projectId,id){return exclusive('recover/'+projectId+'/'+id,async()=>{
      const result=await api.read(projectId,id),stop=client.get(stopKey(projectId,id));
      if(result.status==='absent'||terminal(result.status))return result;
      if(stop)return observe(projectId,id,await client.invoke('takeoverProductionGeneration',copy(stop)));
      return observe(projectId,id,await client.invoke('recoverProductionGeneration',{projectId,commandId:id}));
    });},
    retryAbsent(projectId,id){return exclusive('retry/'+projectId+'/'+id,async()=>{
      const result=await api.read(projectId,id);if(result.status!=='absent')return result;
      const record=client.get(requestKey(projectId,id));if(!record)throw Error('未找到本次原始设置，请重新选择剧本后明确开始。');
      if(client.get(stopKey(projectId,id)))throw Error('这次停止操作还未核对，不能继续生成。');
      return send(projectId,id,record);
    });},
    stop(projectId,id,text){return exclusive('stop/'+projectId+'/'+id,async()=>{
      const result=await api.read(projectId,id);if(result.status==='absent'){clear(projectId,id,requestKey(projectId,id));clear(projectId,id,stopKey(projectId,id));return result;}if(terminal(result.status))return result;
      const key=stopKey(projectId,id),input=client.get(key)??{projectId,commandId:client.uid(),requestId:id,text};persist(key,input);remember(projectId,id);
      return observe(projectId,id,await client.invoke('takeoverProductionGeneration',copy(input)));
    });},
    forgetAbsent(projectId,id){return exclusive('forget/'+projectId+'/'+id,async()=>{const result=await api.read(projectId,id);if(result.status==='absent'){clear(projectId,id,requestKey(projectId,id));clear(projectId,id,stopKey(projectId,id));}return result;});},
    pending(projectId){return ids(projectId).flatMap(id=>{const record=client.get(requestKey(projectId,id)),stop=client.get(stopKey(projectId,id));return record?[copy(record)]:stop?[{input:{projectId,commandId:id,title:'待核对的分镜生成'},phase:'stopping'}]:[];});},
    pendingStop:(projectId,id)=>client.get(stopKey(projectId,id)),
    last:(projectId,id)=>last.get(projectId+'/'+id)??null,
    observe,
  };return Object.freeze(api);
}

export function generationCanInstall(baseline,current,{discardConfirmed=false}={}){return !!baseline&&!!current.active&&(!current.dirty||discardConfirmed)&&!current.pending&&['projectId','mount','serial','handoffId','version'].every(key=>baseline[key]===current[key]);}

const node=(tag,text,attrs={})=>{const n=document.createElement(tag);if(text!==null&&text!==undefined)n.textContent=text;for(const [key,value]of Object.entries(attrs))n.setAttribute(key,value);return n;};
const option=(value,text)=>node('option',text,{value});
const control=(label,input)=>{const wrap=node('label',label,{class:'production-field'});wrap.append(input);return wrap;};
const readableReason=value=>typeof value==='string'&&/[\u3400-\u9fff]/.test(value)&&!/[a-f0-9]{32}|(?:api[_-]?key|Bearer\s)|\{.*\}/i.test(value)?value:'请核对本次范围、模型或停止原因。详细记录可在工程日志中查看。';

export function createStudioProductionGeneration({client,notify,dialog,button,active,baseline,onResult,onChange,ask}){
  const requests=createProductionGenerationRequests(client),rows=new Map(),autoOpen=new Map(),observed=new Map(),seen=new Set(),recordDialogs=new Map();let mounted=null,updates=0,epoch=0,reading=null;
  const canGenerate=w=>generationActionAllowed(w.actions,'start');
  const localRows=w=>requests.pending(w.projectId).map(record=>({requestId:record.input.commandId,title:record.input.title,status:record.phase==='absent'?'absent':record.phase==='stopping'?'stopping':'unknown',selection:record.input.selection,maxCalls:record.input.maxCalls,usedCalls:0,sources:record.input.sources??[],instruction:record.input.instruction,result:null}));
  const getRows=w=>productionGenerationRows(localRows(w),rows.get(w.projectId)??[]);
  const poll=createWorkPoll({delay:1800,
    needed:()=>!!mounted&&active(mounted)&&getRows(mounted).some(row=>['preparing','running'].includes(row.status)),
    read:()=>refresh(mounted,{quiet:false})});
  function publish(w){onChange(w);recordDialogs.get(w.projectId)?.update();}
  async function receive(w,row,{started=false,deferPublish=false}={}){
    if(!deferPublish)updates++;
    const key=w.projectId+'/'+row.requestId,previous=observed.get(key);
    // A delayed start acknowledgement must not replace a later stop or block
    // already read from the authority. A deliberate recovery is observed normally.
    if(started&&previous&&['blocked','stopped','complete'].includes(previous.status)&&['preparing','running'].includes(row.status))row=previous;
    const changed=started||!!previous&&(previous.status!==row.status||row.status==='blocked'&&previous.reason!==row.reason);observed.set(key,copy(row));
    requests.observe(w.projectId,row.requestId,row);const list=rows.get(w.projectId)??[],index=list.findIndex(x=>x.requestId===row.requestId);if(index<0)list.push(row);else list[index]=row;rows.set(w.projectId,list);if(!deferPublish){publish(w);poll.sync();}
    if(row.status!=='complete'||!row.result){
      if(changed&&active(w)){
        if(row.status==='blocked')notify('分镜生成已暂停。'+(row.reason?readableReason(row.reason):'请处理本次范围或配置中的问题。')+' 已有成果保留，可从「生成记录」核对。',true);
        else if(row.status==='stopped')notify('分镜生成已停止，已有成果保留。可从「生成记录」查看。');
        else if(['preparing','running'].includes(row.status))notify(generationStatusText(row.status)+'。可以离开这个页面，完整方案生成后会自动保存。');
        else if(row.status==='absent')notify('这次生成尚未开始。可从「生成记录」按原设置重试或放弃。');
      }return;
    }
    const identity=[w.projectId,row.requestId,row.result.handoffId,row.result.version].join('/');if(seen.has(identity))return;seen.add(identity);const start=autoOpen.get(key);autoOpen.delete(key);
    let installed=false;if(start&&generationCanInstall(start,baseline(w)))installed=await onResult(w,row.result,start);if((start||changed)&&active(w))notify(installed?'分镜方案已保存。可以继续修改镜头与声音，再决定是否批准。':'新的分镜方案已保存。当前编辑保留，可从「生成记录」查看。');
  }
  async function refresh(w,{quiet=true}={}){
    if(reading)return reading;
    const ticket=epoch,version=updates;
    const valid=()=>ticket===epoch&&mounted===w&&version===updates;
    const work=Promise.resolve().then(async()=>{
      try{
        const list=await client.invoke('listProductionGenerations',{projectId:w.projectId});
        // A start/stop response arriving during this read is newer than this list.
        if(!valid())return;
        rows.set(w.projectId,[...list]);
        for(const row of list){if(!valid())return;await receive(w,row,{deferPublish:true});}
        if(valid()){publish(w);poll.sync();}
      }catch(error){if(!quiet)throw error;}
      finally{if(reading===work)reading=null;}
    });
    reading=work;return work;
  }
  function setFeedback(d,message,error=false){d.feedback.textContent=message;d.feedback.classList.toggle('is-error',error);}
  function makeFeedback(d){d.feedback=node('p','',{class:'production-generation-feedback',role:'status','aria-live':'polite'});d.body.append(d.feedback);}
  async function perform(w,d,action){if(d.working)return;d.working=true;d.update?.();setFeedback(d,'正在核对，请稍候…');try{const result=await action();if(result)await receive(w,result);setFeedback(d,'状态已更新。');}catch(error){setFeedback(d,generationErrorText(error),true);if(active(w))notify(generationErrorText(error),true);}finally{d.working=false;d.update?.();}}
  function records(w){
    if(!active(w))return;const existing=recordDialogs.get(w.projectId);if(existing?.element.isConnected){existing.element.focus();return;}
    const d=dialog(w,'分镜生成记录',{id:'production-generation-records',wide:true});d.element.classList.add('production-generation-dialog');d.working=false;
    d.body.append(node('p','生成结果会自动保存为可编辑的镜头与声音方案。自动选用不表示你已审阅认可。',{class:'production-help'}));makeFeedback(d);const list=node('div',null,{class:'production-generation-list'}),cards=new Map();d.body.append(list);
    const empty=node('p','还没有分镜生成记录。选择剧本后，点「生成分镜方案」即可开始。');list.append(empty);
    d.update=()=>{if(!d.element.isConnected)return;const data=getRows(w);empty.hidden=!!data.length;for(const row of data){let card=cards.get(row.requestId);if(!card){
      const box=node('section',null,{class:'production-generation-card','data-generation-id':row.requestId}),heading=node('div',null,{class:'production-generation-card-heading'}),title=node('h3'),status=node('span',null,{class:'production-tag'}),budget=node('p',null,{class:'production-help'}),config=node('p',null,{class:'production-help'}),reason=node('p'),scope=node('p',null,{class:'production-generation-scope'}),targets=node('ul',null,{class:'production-generation-targets'}),actions=node('div',null,{class:'production-toolbar'});heading.append(title,status);box.append(heading,reason,budget,config,scope,targets,actions);list.append(box);card={box,title,status,budget,config,reason,scope,targets,actions,row};cards.set(row.requestId,card);
      const act=(label,name,fn)=>{const b=button(w,label,()=>perform(w,d,fn),{className:'production-generation-'+name});b.dataset.generationAction=name;actions.append(b);return b;};
      card.read=act('核对并继续','recover',()=>requests.reconcile(w.projectId,row.requestId));
      card.retry=act('按原设置重试','retry',()=>requests.retryAbsent(w.projectId,row.requestId));
      card.stop=act('停止生成','stop',async()=>{if(!await ask(w,'停止这次分镜生成','停止后不再继续生成或登记新方案，已有结果和原剧本会保留。',{confirm:'确认停止'}))return null;autoOpen.delete(w.projectId+'/'+row.requestId);return requests.stop(w.projectId,row.requestId,'创作者在制作页停止本次智能分镜，保留已有成果。');});
      card.forget=act('取消这次生成','forget',()=>requests.forgetAbsent(w.projectId,row.requestId));
      card.open=button(w,'查看方案',async()=>{if(await onResult(w,card.row.result,null))await d.close();},{className:'production-generation-open'});actions.append(card.open);
    }card.row=row;card.title.textContent=row.title??'分镜生成';card.status.textContent=generationStatusText(requests.pendingStop(w.projectId,row.requestId)?'stopping':row.status);card.budget.textContent=Number.isSafeInteger(row.maxCalls)?`已用 ${row.usedCalls??0} / 最多 ${row.maxCalls} 次模型调用`:'上次操作待核对';card.config.textContent=row.selection?configurationLabel(row.selection):'沿用开始时的模型设置';card.reason.textContent=row.reason?readableReason(row.reason):row.status==='complete'?'镜头和声音方案已保存，可修改与独立审阅。':'';card.reason.hidden=!card.reason.textContent;
    card.scope.textContent=(row.sources??[]).map(s=>s.name??s.documentName??'选好的剧本').join(' · ');card.targets.replaceChildren(...(row.targets??[]).map(t=>node('li',(t.name??'所选剧本')+' · '+generationStatusText(t.status))));
    const absent=row.status==='absent',done=terminal(row.status);card.read.hidden=absent||done;card.retry.hidden=!absent||!requests.pending(w.projectId).some(p=>p.input.commandId===row.requestId);card.stop.hidden=absent||done;card.forget.hidden=!absent;card.open.hidden=!row.result;for(const b of card.actions.querySelectorAll('button'))b.disabled=d.working||!generationActionAllowed(w.actions,b===card.open?'open':b.dataset.generationAction);
    }for(const [id,card]of cards)if(!data.some(row=>row.requestId===id)){card.box.remove();cards.delete(id);}orderGenerationCards(list,[empty,...data.map(row=>cards.get(row.requestId).box)]);};
    d.onClose(()=>{if(recordDialogs.get(w.projectId)===d)recordDialogs.delete(w.projectId);});recordDialogs.set(w.projectId,d);d.foot.append(button(w,'更新状态',()=>perform(w,d,async()=>{await refresh(w,{quiet:false});return null;}),{id:'production-generation-refresh'}));d.update();refresh(w,{quiet:false}).catch(e=>setFeedback(d,generationErrorText(e),true));return d;
  }
  async function configure(w,{title,sources,repair,scopeLabel}){
    if(!active(w))return;if(!canGenerate(w))throw Error('当前成员没有开始分镜生成的权限。');
    const d=dialog(w,repair?'重做选中镜头':'生成分镜方案',{id:'production-generation-config',wide:true});d.element.classList.add('production-generation-dialog');let submitting=false,request=null,accounts=[];
    const explanation=repair?'只重做这次选中的镜头范围，保留其他镜头和原方案。':'按选好的剧本安排分镜、画面和声音，完成后自动保存。';d.body.append(node('p',explanation),node('p',scopeLabel??`${sources?.length??0} 份剧本 · ${title}`,{class:'production-generation-scope'}));
    const instruction=node('textarea',null,{id:'production-generation-instruction',rows:'4',maxlength:'4000',placeholder:'例如：悬疑节奏，先给动作细节再揭示人物；保留原台词，声音以雨声和脚步为主。'});d.body.append(control('这次希望如何处理',instruction));
    const grid=node('div',null,{class:'production-generation-configuration'}),account=node('select',null,{id:'production-generation-account','aria-label':'生成账号'}),model=node('select',null,{id:'production-generation-model','aria-label':'生成模型'}),effort=node('select',null,{id:'production-generation-effort','aria-label':'思考深度'});account.append(option('','选择账号'));model.append(option('','选择模型'));effort.append(option('','选择思考深度'));grid.append(control('账号',account),control('模型',model),control('思考深度',effort));d.body.append(grid);
    const maxCalls=node('input',null,{id:'production-generation-calls',type:'number',min:'1',max:'1000',step:'1',value:String(Math.max(1,repair?.shotKeys?.length??sources?.length??1))});d.body.append(control('本次共享调用上限',maxCalls),node('p','开始后，本次范围、模型和调用上限不能更改。生成与自动保存不会替你批准或正式采用，也不会生成图片、视频或配音文件。',{class:'production-help'}));makeFeedback(d);setFeedback(d,'正在读取可用的模型选项…');
    const selected=()=>configurationChoice(accounts,{...(accounts.find(a=>a.id===account.value)?Object.fromEntries(['id','accountHash','cliVersion','executableHash','codeModeHostHash'].map(k=>[k==='id'?'accountId':k,accounts.find(a=>a.id===account.value)[k]])):{}),model:model.value,reasoningEffort:effort.value});
    function renderEfforts(saved){const m=accounts.find(a=>a.id===account.value)?.models.find(m=>m.model===model.value);effort.replaceChildren(option('','选择思考深度'));for(const e of m?.efforts??[])effort.append(option(e.value,e.label??effortName(e.value)));effort.value=m?.efforts.some(e=>e.value===saved?.reasoningEffort)?saved.reasoningEffort:m?.efforts.length===1?m.efforts[0].value:'';}
    function renderModels(saved){const a=accounts.find(a=>a.id===account.value);model.replaceChildren(option('','选择模型'));for(const m of a?.models??[])model.append(option(m.model,m.label??m.model));model.value=a?.models.some(m=>m.model===saved?.model)?saved.model:'';renderEfforts(saved);}
    function retainChoice(){const choice=selected();if(choice){client.put('codex-selection',choice);client.put('codex-choice/'+choice.accountHash,choice);}setFeedback(d,choice?'本次使用 '+configurationLabel(choice):'请选择账号、模型和思考深度。');}
    account.onchange=()=>{const a=accounts.find(a=>a.id===account.value);renderModels(a?client.get('codex-choice/'+a.accountHash):null);retainChoice();};model.onchange=()=>{renderEfforts(null);retainChoice();};effort.onchange=retainChoice;
    const cancel=button(w,'取消',()=>d.close(),{id:'production-generation-cancel'}),start=button(w,'确认并开始生成',async()=>{
      if(submitting)return;const choice=selected(),limit=Number(maxCalls.value);if(!choice){setFeedback(d,'请先选择账号、模型和思考深度。',true);return;}if(!Number.isSafeInteger(limit)||limit<1||limit>1000){setFeedback(d,'调用上限需要是 1 至 1000 的整数。',true);return;}if(!instruction.value.trim()){setFeedback(d,'请写下这次分镜的创作要求。',true);instruction.focus();return;}
      request??={projectId:w.projectId,commandId:client.uid(),title,instruction:instruction.value.trim(),...(repair?{repair:copy(repair)}:{sources:copy(sources)}),selection:choice,maxCalls:limit,expiresAt:null};autoOpen.set(w.projectId+'/'+request.commandId,baseline(w));submitting=true;for(const n of d.element.querySelectorAll('input,select,textarea,button'))n.disabled=true;cancel.disabled=false;cancel.textContent='关闭，稍后核对';const close=d.element.querySelector('#production-generation-config-close');if(close)close.disabled=false;setFeedback(d,'正在提交本次生成，请稍候…');
      try{const result=await requests.start(request);await receive(w,result,{started:true});submitting=false;const visible=d.element.isConnected;await d.close();if(visible)records(w);}
      catch(error){submitting=false;const visible=d.element.isConnected;await d.close();if(visible)records(w);if(active(w))notify(generationErrorText(error),true);}
    },{id:'production-generation-start',primary:true});d.foot.append(cancel,start);start.disabled=true;
    try{const state=await client.invoke('readProductionGenerationConfiguration',{projectId:w.projectId});if(!d.element.isConnected)return;accounts=state.accounts??[];for(const a of accounts)account.append(option(a.id,accountName({accountId:a.id})+(a.available?'':' · 暂不可用')));const saved=configurationChoice(accounts,client.get('codex-selection'));account.value=saved?.accountId??'';renderModels(saved);retainChoice();start.disabled=!state.enabled||!accounts.some(a=>a.available);if(!state.enabled||!accounts.some(a=>a.available))setFeedback(d,'暂时没有可用的模型配置。请在原助手设置中核对账号后再回来。',true);}catch(error){setFeedback(d,'模型选项尚未读到，请关闭后重试。当前没有开始生成。',true);}
  }
  return {configure,records,canGenerate,rows:getRows,requests,
    async mount(w){poll.stop();mounted=w;epoch++;reading=null;await refresh(w);},
    unmount(){mounted=null;epoch++;reading=null;poll.stop();},
    cancelAutoOpen(w){for(const key of autoOpen.keys())if(key.startsWith(w.projectId+'/'))autoOpen.delete(key);},
    summary(w){const list=getRows(w),running=list.filter(r=>!terminal(r.status)&&r.status!=='blocked');return running.length?`${running.length} 项生成待完成`:'生成记录';},
  };
}
