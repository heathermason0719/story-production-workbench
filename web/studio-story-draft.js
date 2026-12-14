import {createWorkPoll,followCreation} from './studio-state.js';
import {versionName,configurationLabel} from './studio-presentation.js';
import {uncertain} from './writing-client.js';
const el=(tag,text,attrs={})=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;for(const [k,v]of Object.entries(attrs))n.setAttribute(k,v);return n;};
const button=(text,fn,attrs={})=>{const b=el('button',text,{type:'button',class:'btn btn-sm btn-secondary',...attrs});b.onclick=fn;return b;};
// The timeline projects original creation plans. It owns no body or execution
// state. Every explicitly confirmed request keeps its original durable key.
export function createStoryDraftPanel({root,client,editor,getView,getConfiguration,getMaterials,getInstruction,getThread,notify,onUse,onRead,onCompare}){
 let epoch=0,dialog=null,busy=false,signature='',page=0;
 let exposed=true,progressing=false,sequence=0;
 const follow=followCreation();
 const poll=createWorkPoll({delay:3000,needed:()=>exposed&&progressing&&!!scope(),
  read:()=>{if(!busy)return refresh();}});
 function reset(){
  epoch++;sequence++;page=0;signature='';progressing=false;follow([]);poll.stop();list.replaceChildren();
 }
 const list=el('section',undefined,{id:'story-draft-timeline','aria-label':'AI 草稿记录'});root.querySelector('#studio-assistant-content').append(list);
 const scope=()=>{const p=getView()?.position;return p?.routeId&&p.objectId?{projectId:p.projectId,routeId:p.routeId,objectId:p.objectId}:null;};
 const pendingKey=p=>'story-draft/'+p.projectId+'/'+p.routeId+'/'+p.objectId;
 const act=async fn=>{if(busy)return;busy=true;try{return await fn();}catch(e){const text=e.code==='STORY_SELECTION_UNMAPPABLE'?'这段格式无法准确对应原文，请调整选区或改为完成整份文稿。':e.message;notify(text,true);dialog?.querySelector('[role=status]')?.replaceChildren(document.createTextNode(text));}finally{busy=false;}};
 const dismiss=()=>{dialog?.close();dialog?.remove();dialog=null;};
 async function prepareDraft(pending){
  const name=pendingKey(pending.request),operationKey='request/'+name,original=client.get(operationKey)??{method:'prepareStoryDraft',input:pending.request};
  try{return await client.operation(name,'prepareStoryDraft',pending.request);}
  catch(error){
   let released=false;
   try{
    const input=original.input,checked=await client.invoke('readCreationOperation',{projectId:input.projectId,routeId:input.routeId,commandId:input.commandId});
    // A transient absence cannot settle an unknown send. A definite rejection
    // can release only its own two snapshots after the original key is checked.
    if(!uncertain(error)&&original.method==='prepareStoryDraft'&&checked.requestId===input.commandId&&checked.canForget===true){
     const operationRemoved=client.removeIf(operationKey,original),intentRemoved=JSON.stringify(pending.request)===JSON.stringify(input)&&client.removeIf(name,pending);
     released=operationRemoved||intentRemoved;signature='';
    }
   }catch{}
   if(released){try{await refresh();}catch{}throw Object.assign(Error('这次 AI 草稿尚未开始，请调整要求后重新确认。'),{code:error.code,cause:error});}
   throw error;
  }
 }
 async function start(plan,input,intent=null){
  const p={projectId:input.projectId,routeId:input.routeId,planId:plan.planId,expectedPlanVersion:plan.planVersion??plan.version,selection:input.selection,targetIds:['draft'],maxCalls:1,expiresAt:null,commandId:client.uid()};
  const name='story-start/'+plan.planId,key='request/'+name,original=client.get(key)??{method:'startCreation',input:p};
  try{await client.operation(name,'startCreation',p);}
  catch(error){
   let released=false;
   try{const request=original.input,checked=await client.invoke('readCreationOperation',{projectId:request.projectId,routeId:request.routeId,commandId:request.commandId});
    if(!uncertain(error)&&original.method==='startCreation'&&checked.requestId===request.commandId&&checked.canForget===true&&client.removeIf(key,original)){
     if(intent)client.removeIf(pendingKey(intent.request),intent);released=true;
    }
   }catch{}
   if(released){dismiss();signature='';try{await refresh();}catch{}throw Object.assign(Error('原稿已保留，还没有开始生成。请确认账号和模型，再回到这份 AI 草稿开始写。'),{code:error.code,cause:error});}
   throw error;
  }
 }
 async function refresh(){
  const p=scope();if(!p){list.replaceChildren();return;}const ticket=epoch,request=++sequence;
  const value=await client.invoke('readStoryDrafts',{...p,offset:page*10,limit:10});if(ticket!==epoch||request!==sequence)return;
  progressing=follow(value.plans);poll.sync();
  const pending=client.get(pendingKey(p)),manual=client.get('story-preserved/'+p.routeId+'/'+p.objectId),sig=JSON.stringify([value,pending,manual]);if(signature===sig)return;signature=sig;list.replaceChildren();
  if(manual){const row=el('div',undefined,{class:'studio-preserved-manual'});row.append(el('span','你之前写的内容还在'),button('看我写的草稿',()=>onRead({...p,directionId:manual.branchId,revisionId:null,manual:true}),{id:'story-view-preserved'}));list.append(row);}
  if(pending){const card=el('article',undefined,{class:'story-draft-card'});card.append(el('p','还没确认上次的 AI 草稿是否开始生成。'),button('核对上次操作',()=>act(async()=>{const prepared=await prepareDraft(pending);await start(prepared,{...pending.request,selection:pending.selection},pending);client.removeIf(pendingKey(p),pending);await refresh();}),{id:'story-retry-request'}));list.append(card);}
  for(const plan of value.plans){
   const target=plan.targets.find(t=>t.output),card=el('article',undefined,{class:'story-draft-card','data-story-plan':plan.planId}),result=plan.result;
   const late=(plan.executions??[]).flatMap(x=>x.run.workItems.flatMap(w=>w.attempts.map(a=>({runId:x.run.runId,attempt:a,delivery:a.runtime?.delivery}))).filter(x=>x.delivery?.late)),stopped=['paused','cancelled','cancel_requested','late'].includes(target?.executionState);
   card.append(el('p',plan.instruction,{class:'story-user-instruction'}),el('strong',result?versionName(result):target?.executionState==='unknown'?'结果待核对':late.length?'稍后收到的回复已保留':stopped?'本次生成已停止':plan.activations?.length?'正在处理这份 AI 草稿':'AI 草稿已准备'),el('p',late.length?'回复单独保存，你写的内容没变。':target?.executionState==='unknown'?'只查看上次的结果，不会重新生成。':stopped?'已停止。你的原稿和已生成的内容都还在。':plan.activations?.length?(plan.delivery?.reason??'你可以继续写，助手会另写一稿。'):'原稿已保留，确认后才会开始生成。',{class:'studio-help'}));
   if(plan.sourceRevisionId)card.append(button('看生成前的原稿',()=>onRead({...p,revisionId:plan.sourceRevisionId}),{'data-story-origin':plan.planId}));
   if(result){card.append(button('阅读全文',()=>onRead({...p,revisionId:result.revisionId}),{'data-story-read':plan.planId}),button('与当前稿比较',()=>onCompare({...p,revisionId:result.revisionId}),{'data-story-compare':plan.planId}),button('接着改这稿',()=>onUse({...p,revisionId:result.revisionId}).catch(e=>notify(e.message,true)),{'data-story-use':plan.planId}));}
   else if(!plan.activations?.length){if(!pending)card.append(button('确认并开始',()=>openPrepared(plan),{'data-story-start':plan.planId}));}
   else{card.append(button('核对生成结果',()=>act(async()=>{await client.invoke('recoverCreation',{projectId:p.projectId,routeId:p.routeId,planId:plan.planId});signature='';await refresh();}),{'data-story-recover':plan.planId}),button('停止这次生成',()=>act(async()=>{await client.operation('story-stop/'+plan.planId,'takeoverCreation',{projectId:p.projectId,routeId:p.routeId,planId:plan.planId,targetId:target.id,expectedPlanVersion:plan.version,commandId:client.uid(),text:'创作者停止这次独立 AI 草稿；人工稿继续保留。'});signature='';await refresh();}),{'data-story-stop':plan.planId}));}
   for(const item of late){const details=el('details',undefined,{'data-story-late':item.attempt.attemptId});details.append(el('summary','后来收到的回复 · 未加入文稿'),el('p','这是助手后来发回的内容，只能查看。你写的文字和当前稿都没变。'),el('pre',item.delivery.output.text,{class:'studio-preserved-text'}));card.append(details);}
   for(const u of plan.usage??[])card.append(el('small','本次已用 '+u.used+' / '+u.maxCalls+' 次'));
   list.append(card);
  }
  if(value.total>10){const paging=el('nav',undefined,{'aria-label':'AI 草稿分页'}),prev=button('上一页',()=>{page--;signature='';refresh().catch(e=>notify(e.message,true));}),next=button('下一页',()=>{page++;signature='';refresh().catch(e=>notify(e.message,true));});prev.disabled=page===0;next.disabled=(page+1)*10>=value.total;paging.append(prev,el('span','第 '+(page+1)+' 页'),next);list.append(paging);}
 }
 function confirmation(title){
  dismiss();dialog=el('dialog',undefined,{id:'story-draft-confirm',class:'studio-dialog studio-form-dialog'});const body=el('div',undefined,{class:'studio-dialog-content'});body.append(el('h2',title),el('p','',{role:'status'}));dialog.append(body);document.body.append(dialog);dialog.oncancel=e=>{if(busy)e.preventDefault();else dismiss();};dialog.showModal();return body;
 }
 function openPrepared(plan){
  const p=scope(),pending=client.get('request/story-start/'+plan.planId),selection=pending?.input.selection??getConfiguration();if(!selection){notify('请先选择账号与模型。');return;}const body=confirmation(pending?'核对上次生成':'生成 AI 草稿');body.append(el('p',plan.instruction),el('p',configurationLabel(selection)+' · 最多调用 1 次'),button('取消',dismiss),button(pending?'核对上次操作':'确认并开始',()=>act(async()=>{await start(plan,{...p,selection});dismiss();signature='';await refresh();}),{id:'story-draft-start'}));
 }
 function open(kind='document'){
  const p=scope(),v=getView();if(!p){notify('先打开要写的文稿。');return;}
  let selected=null;try{if(kind==='selection'){selected=editor.selectedRange();if(!selected)throw Error('先在正文中选中要改写的文字。');}}catch(e){notify(e.message,true);return;}
  const instruction=getInstruction().trim();if(!instruction){notify('先在输入框写下这次想怎样改。');return;}
  const selection=getConfiguration();if(!selection){notify('请先选择账号、模型和思考深度。');return;}
  const sources=[...(editor.current?.inputs??[]),...getMaterials()],materials=[...new Map(sources.filter(m=>(m.documentId??m.objectId)!==p.objectId).map(m=>[m.documentId??m.objectId,{objectId:m.documentId??m.objectId,revisionId:m.revisionId,role:'reference'}])).values()];
  const ticket=epoch,body=confirmation(kind==='selection'?'改写选中的内容':'完成这份文稿'),s=editor.current,unsaved=s?.text!==v.revision?.content.text;
  body.append(el('p',v.catalog.storyRoute.name+' / '+v.document.document.name),el('p',instruction),el('p',unsaved&&s?.text.trim()?'确认后会先把你写的内容留一稿，助手再照着它另写。':v.revision?'根据这稿来写 · '+versionName(v.revision):'从空白文稿开始写'),el('p',configurationLabel(selection)+' · 最多调用 1 次'),el('p','生成时你可以继续写。等助手写完，再决定用哪稿。'));
  if(selected)body.append(el('blockquote',selected.quote,{class:'studio-preserved-text'}));
  body.append(el('p',materials.length?'本次明确参考 '+materials.length+' 份保存稿':'本次未选额外参考。'));
  for(const m of materials)body.append(button((v.listing.documents.find(d=>d.objectId===m.objectId)?.name??'参考稿')+' · 看这稿',()=>onRead({...p,objectId:m.objectId,revisionId:m.revisionId})));
  const confirm=button('确认生成 AI 草稿',()=>act(async()=>{
   if(ticket!==epoch)return;confirm.disabled=true;
   try{const source=await editor.captureStart();if(ticket!==epoch)return;
    if(selected&&source?.content.text!==selected.text)throw Error('正文已变化，请取消后重新选择要改写的内容。');
    const route=await client.invoke('readStoryRoute',{projectId:p.projectId,routeId:p.routeId}),doc=route.documents.find(d=>d.objectId===p.objectId);
    const request={...p,commandId:client.uid(),expectedDocumentVersion:doc.routeVersion,sourceRevisionId:source?.revisionId??null,instruction,materials,range:selected?{start:selected.start,length:selected.length,quote:selected.quote}:null,...(getThread()?{threadId:getThread()}: {})},pending=client.get(pendingKey(p))??{request,selection};client.put(pendingKey(p),pending);
    const prepared=await prepareDraft(pending);await start(prepared,{...p,selection:pending.selection},pending);client.removeIf(pendingKey(p),pending);dismiss();signature='';await refresh();notify('助手开始写了，你可以继续改自己的稿子。');
   }finally{confirm.disabled=false;}
  }),{id:'story-draft-start',class:'btn btn-primary'});body.append(button('取消',dismiss,{id:'story-draft-cancel'}),confirm);
 }
 return {open,refresh,get busy(){return busy;},setVisible(shown){exposed=shown;poll.sync();},
  mount:reset,clear(){reset();dismiss();}};
}
