import {createDraftController,uncertain} from './writing-client.js';

export const purposes={intent:'创作意图',outline:'大纲',setting:'人物 / 设定',script:'剧本 / 台词 / 文字分镜',reference:'文字资料',unspecified:'文稿'};
const labels={approveRevision:'批准这稿',adoptRevision:'正式采用',rejectRevision:'暂不使用'};
const el=(tag,text,attributes={})=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;for(const [k,v]of Object.entries(attributes))n.setAttribute(k,v);return n;};
const button=(id,text,action)=>{const b=el('button',text,{id,class:'btn btn-sm btn-secondary'});b.onclick=action;return b;};
const option=(value,text)=>el('option',text,{value});
const error=code=>Object.assign(Error(code),{code});

export function createStudioEditor({client,notify,navigate}){
  let view=null,generation=0,timer,busy=false,review=null,mode='read',nodes={},nextMode=null;
  const draft=createDraftController({client,onChange:renderStatus});
  const invoke=(method,input)=>client.invoke(method,input);
  const scope=()=>({projectId:view.position.projectId,objectId:view.position.objectId});
  const allowed=action=>view?.catalog.actions.includes(action);
  const current=ticket=>ticket===generation;
  function renderStatus(s=draft.current){
    if(!s||!nodes.status)return;
    nodes.status.textContent=({saved:'草稿已在本机保存',saving:'正在保存草稿…',unconfirmed:'本页有未确认输入',conflict:'冲突正文已保留，请先核对'})[s.status];
    nodes.status.dataset.state=s.status;nodes.count.textContent=Array.from(s.text).length+' 字符';
    if(nodes.editor&&nodes.editor.value!==s.text)nodes.editor.value=s.text;
    if(nodes.recovery)nodes.recovery.hidden=!s.needsReload;
  }
  async function act(fn){
    if(busy)return;busy=true;controls();const ticket=generation;let destination;
    try{destination=await fn();}catch(e){if(current(ticket))notify(e.message,true);}
    finally{busy=false;controls();}
    if(destination&&current(ticket))await navigate(destination);
  }
  function controls(){
    if(!view)return;
    for(const b of nodes.actions??[])b.disabled=busy||!allowed(b.dataset.permission??'edit')||(b.dataset.needsRevision==='true'&&!nodes.right?.value);
    if(nodes.editor)nodes.editor.readOnly=!allowed('edit');
    for(const b of nodes.modeButtons??[])b.disabled=busy;
  }
  function showMode(which){
    mode=which;client.put('studio-mode/'+draft.current.key,which);
    nodes.edit.hidden=which!=='edit';nodes.compare.hidden=which!=='compare';
    for(const n of nodes.reader)n.hidden=which!=='read'||(n.id==='studio-raw'?!nodes.sourceMode:n.id==='studio-reader'?nodes.sourceMode:n.classList.contains('studio-outline'));
    for(const b of nodes.modeButtons)b.setAttribute('aria-selected',String(b.dataset.mode===which));
    if(which==='edit')nodes.editor.focus();
  }
  async function switchMode(which){if(draft.current.needsReload)draft.preserve();else await draft.flush();showMode(which);}
  function revisionLabel(r){return (r.revisionId===view.document.state.selection?'已采用 · ':'')+(r.author?.kind==='human'?'人工保存':'候选')+' · '+r.revisionId.slice(0,8);}
  function comparison(){
    const left=view.document.revisions.find(r=>r.revisionId===nodes.left.value),right=view.document.revisions.find(r=>r.revisionId===nodes.right.value);
    for(const [node,r,other]of [[nodes.leftText,left,right],[nodes.rightText,right,left]]){node.replaceChildren();const otherLines=other?.content.text.split('\n')??[];
      for(const [i,line]of (r?.content.text.split('\n')??[]).entries())node.append(el('span',line||' ',{class:'studio-diff-line'+(line!==otherLines[i]?' different':'')}));}
    nodes.sources.replaceChildren();if(right){nodes.sources.append(el('p','准确版本 '+right.revisionId),el('p','作者：'+(right.author?.name??right.author?.kind??'未知')));
      for(const source of right.inputs??[])nodes.sources.append(el('p',(view.listing.documents.find(d=>d.objectId===source.objectId)?.name??'来源文稿')+' · '+source.revisionId+' · '+source.role));
      if(!right.inputs?.length)nodes.sources.append(el('p','这稿没有上游文字引用。'));}
    for(const decision of view.document.reviews??[])nodes.sources.append(el('p',(labels[decision.action]??decision.action)+' · '+decision.revisionId+' · '+decision.reason));
  }
  async function reconcileReview(){
    const ticket=generation,pending=client.get('review');if(!pending)return;
    const result=await invoke('reviewOutcome',pending);client.removeIf('review',pending);
    if(current(ticket))notify(result.applied?'上次决定已落账，已核对原记录。':'上次决定没有落账；请重新查看准确版本后确认。');
  }
  async function prepareReview(action){
    await draft.flush();await reconcileReview();const ticket=generation;
    const input={...scope(),revisionId:nodes.right.value,expectedSelection:view.document.state.selectionVersion,commandId:client.uid(),action,baseline:nodes.retain.checked?'retain':'current',reason:'创作者在统一工作台核对准确正文后'+labels[action]};
    if(!input.revisionId)return;
    const result=await invoke('prepareReview',input);
    if(!current(ticket)){await invoke('answerReview',{reviewId:result.reviewId,answer:''}).catch(()=>{});return;}
    const dialog=el('dialog',undefined,{id:'studio-review-dialog',class:'studio-dialog'}),content=el('div',undefined,{class:'studio-dialog-content'});
    const confirm=button('studio-confirm-review','确认'+labels[action],()=>act(()=>answerReview(true))),cancel=button('studio-cancel-review','取消',()=>act(()=>answerReview(false)));
    content.append(el('h2',labels[action]),el('p',view.catalog.project.name+' / '+view.document.document.name+' · '+input.revisionId),el('p','本次只执行「'+labels[action]+'」。'),el('pre',result.view.target.content.text,{id:'studio-review-text',class:'studio-full-text'}));
    for(const source of result.view.target.inputs??[])content.append(el('p','准确来源 '+source.objectId+' · '+source.revisionId));
    content.append(el('p',result.view.staleInputs.length?'来源已变化；本次明确保留这稿当时的准确输入。':'输入按本次准确人审视图核对。'),cancel,confirm);dialog.append(content);document.body.append(dialog);
    review={...result,input,dialog,ticket};dialog.oncancel=e=>{e.preventDefault();act(()=>answerReview(false));};dialog.showModal();
  }
  async function answerReview(accept){
    const r=review;if(!r)return;review=null;r.dialog.close();r.dialog.remove();
    const pending={projectId:r.input.projectId,objectId:r.input.objectId,revisionId:r.input.revisionId,commandId:r.input.commandId};if(accept)client.put('review',pending);
    try{await invoke('answerReview',{reviewId:r.reviewId,answer:accept?r.challenge:''});if(accept)client.removeIf('review',pending);
      if(accept&&current(r.ticket)){notify(labels[r.input.action]+'已记录。');nextMode='compare';return {...view.position,revisionId:r.input.revisionId};}
    }catch(e){if(accept&&!uncertain(e))client.removeIf('review',pending);if(!accept&&e.code==='HUMAN_CONFIRMATION_DENIED')return;throw e;}
  }
  function download(text,name){const url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'})),link=el('a');link.href=url;link.download=name+'.txt';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  async function retainVersion(){await draft.flush();const s=draft.current,ticket=generation;
    const result=await client.operation('retain/'+s.key,'retainVersion',{projectId:s.projectId,objectId:s.objectId,commandId:client.uid(),branchId:s.branchId,expectedDraftVersion:s.version});
    if(!current(ticket))return;notify('版本已留存，批准与正式采用仍由你独立决定。');nextMode='edit';return {...view.position,revisionId:result.revisionId};}
  async function fork(sourceRevisionId=nodes.right.value,text=null){
    if(!sourceRevisionId)return;
    if(text===null)await draft.flush();else draft.preserve();
    const ticket=generation,target={...view.position},key=draft.current.key,bufferKey='fork-buffer/'+key;
    const buffer=text===null?null:client.get(bufferKey)??{text,sourceRevisionId};if(buffer)client.put(bufferKey,buffer);
    const result=await client.operation('fork/'+key+(text===null?'':'/conflict'),'forkFromRevision',{...scope(),commandId:client.uid(),sourceRevisionId:buffer?.sourceRevisionId??sourceRevisionId,name:'另一种写法 '+new Date().toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'})});
    if(!current(ticket))return;
    // createDirection creates the member's draft at version 1. Keep that exact
    // baseline on replay so later human edits still cause a conflict.
    if(buffer){client.put(`draft/${target.projectId}/${target.objectId}/${result.branchId}`,{text:buffer.text,baseRevisionId:buffer.sourceRevisionId,expectedDraftVersion:1,scroll:0});client.removeIf(bufferKey,buffer);}
    // Original conflicting buffer remains under its original direction key.
    if(text!==null)draft.clear();nextMode='edit';notify('已从准确历史另开写法；原稿与正式采用保留。');return {...target,directionId:result.branchId,revisionId:buffer?.sourceRevisionId??sourceRevisionId};
  }
  function renderConflicts(){
    nodes.conflicts.replaceChildren();for(const c of view.document.conflicts??[]){const conflict=el('details',undefined,{class:'studio-conflict','data-conflict':c.recoveryId});conflict.append(el('summary','保留的冲突全文 · '+c.code),el('pre',c.text,{class:'studio-full-text'}),button('studio-conflict-download-'+c.recoveryId,'下载冲突正文',()=>download(c.text,view.document.document.name+'-冲突')));
      const source=c.baseRevisionId??c.observedHead;if(source&&allowed('edit'))conflict.append(button('studio-conflict-fork-'+c.recoveryId,'用这段正文另写',()=>act(()=>fork(source,c.text))));nodes.conflicts.append(conflict);}
  }
  async function inspectConflict(){
    draft.preserve();const ticket=generation,data=await invoke('readDocument',scope());if(!current(ticket))return;view.document=data;
    for(const select of [nodes.left,nodes.right]){const selected=select.value;select.replaceChildren();for(const r of data.revisions)select.append(option(r.revisionId,revisionLabel(r)));if(selected)select.value=selected;}
    comparison();renderConflicts();controls();notify('已读取后台版本与冲突全文；本页原文字仍保留，未覆盖任何草稿。');
  }
  function mount(next){
    clearTimeout(timer);generation++;view=next;nodes={};
    if(!next.document){draft.clear();return;}
    const doc=next.document,path=doc.directions.find(d=>d.branchId===next.position.directionId);
    draft.open(doc,path.branchId);
    const wrap=document.querySelector('#wb-center .studio-vmod'),area=wrap.querySelector('.vmod-reader-area');
    const tabs=el('div',undefined,{class:'studio-editor-tabs',role:'tablist','aria-label':'文稿视图'}),modeButtons=[];
    for(const [id,label]of [['edit','编辑'],['read','阅读'],['compare','比较与审阅']]){const b=button('studio-mode-'+id,label,()=>act(()=>switchMode(id)));b.dataset.mode=id;b.setAttribute('role','tab');tabs.append(b);modeButtons.push(b);}
    wrap.querySelector('.module-header').after(tabs);
    const status=el('span',undefined,{id:'studio-save-state',role:'status'}),count=el('span'),edit=el('section',undefined,{class:'studio-edit-pane',id:'studio-edit-pane'}),tools=el('div',undefined,{class:'studio-edit-tools'});
    const save=button('studio-save-draft','保存草稿',()=>act(()=>draft.save())),retainButton=button('studio-retain-version','保存版本',()=>act(retainVersion));
    const editor=el('textarea',undefined,{id:'studio-editor','aria-label':'文稿正文',spellcheck:'false'});editor.value=draft.current.text;
    editor.oninput=()=>{draft.edit(editor.value,editor.scrollTop);clearTimeout(timer);timer=setTimeout(()=>{if(!busy)draft.save().catch(e=>notify(e.message,true));},500);};
    editor.onscroll=()=>{if(draft.current)draft.current.scroll=editor.scrollTop;if(draft.unsettled)draft.preserve();};
    tools.append(status,count,save,retainButton);edit.append(tools,el('p',path.draft&&path.draft.baseRevisionId!==path.head?'共同版本有新稿。你的草稿仍在原基线上，核对后可从准确版本另写。':'自动保存只防丢；保存版本留下历史；批准与正式采用独立进行。',{class:'studio-help'}),editor,button('studio-download-buffer','下载本页文字',()=>download(editor.value,doc.document.name)));
    const compare=el('section',undefined,{id:'studio-compare-pane',class:'studio-compare-pane'}),columns=el('div',undefined,{class:'studio-comparison'}),left=el('select',undefined,{id:'studio-left-revision','aria-label':'参照稿'}),right=el('select',undefined,{id:'studio-right-revision','aria-label':'本次审阅的稿件'}),leftText=el('pre',undefined,{id:'studio-left-content',class:'studio-full-text'}),rightText=el('pre',undefined,{id:'studio-right-content',class:'studio-full-text'});
    for(const [select,text,label]of [[left,leftText,'参照稿'],[right,rightText,'本次审阅的稿件']]){for(const r of doc.revisions)select.append(option(r.revisionId,revisionLabel(r)));const article=el('article');article.append(el('label',label,{for:select.id}),select,text);columns.append(article);}
    right.value=next.position.revisionId??'';left.value=doc.state.selection??doc.revisions.find(r=>r.revisionId!==right.value)?.revisionId??right.value;left.onchange=comparison;right.onchange=comparison;
    const reviewTools=el('div',undefined,{class:'studio-edit-tools'}),forkButton=button('studio-fork-version','从这稿另写',()=>act(()=>fork())),reviewButtons=[];forkButton.dataset.needsRevision='true';reviewTools.append(forkButton);
    for(const action of ['rejectRevision','approveRevision','adoptRevision']){const b=button('studio-'+action,labels[action],()=>act(()=>prepareReview(action)));b.dataset.permission=action==='rejectRevision'?'approveRevision':action;b.dataset.needsRevision='true';reviewButtons.push(b);reviewTools.append(b);}
    const baseline=el('label',undefined,{class:'studio-help'}),retain=el('input',undefined,{type:'checkbox',id:'studio-retain-inputs'});baseline.append(retain,document.createTextNode(' 我已核对来源，保留这稿当时使用的输入版本'));
    const sources=el('div',undefined,{id:'studio-provenance'}),details=el('details');details.append(el('summary','准确来源与人审记录'),sources);compare.append(columns,el('p','逐行比较；高亮表示该行与参照稿不同。',{class:'studio-help'}),reviewTools,baseline,details);
    const recovery=el('div',undefined,{class:'studio-conflict',id:'studio-draft-recovery'}),conflicts=el('div',undefined,{id:'studio-conflicts'});recovery.append(el('p','本页原文仍完整保留。可以下载、核对后台，或放入从准确版本新建的写法。'),button('studio-inspect-conflict','核对后台与冲突全文',()=>act(inspectConflict)),button('studio-buffer-fork','保留本页全文另写',()=>act(()=>fork(nodes.right.value||view.document.state.head,draft.current.text))));
    const reader=[...area.children];nodes={editor,edit,compare,status,count,modeButtons,left,right,leftText,rightText,retain,sources,reader,recovery,conflicts,sourceMode:document.getElementById('studio-raw').hidden===false,actions:[save,retainButton,forkButton,...reviewButtons]};
    const sourceButton=document.getElementById('toggle-source'),oldSource=sourceButton.onclick;sourceButton.onclick=()=>{oldSource();nodes.sourceMode=document.getElementById('studio-raw').hidden===false;};
    area.append(edit,compare);edit.append(recovery,conflicts);renderConflicts();
    const initial=nextMode??(next.position.revisionId&&next.position.revisionId!==path.head?'read':client.get('studio-mode/'+draft.current.key)??(allowed('edit')?'edit':'read'));nextMode=null;comparison();renderStatus();showMode(initial);editor.scrollTop=draft.current.scroll;controls();
    const ticket=generation;reconcileReview().catch(e=>{if(current(ticket))notify(e.message,true);});
  }
  return {mount,get current(){return draft.current;},get unsettled(){return draft.unsettled;},get busy(){return busy||!!review;},
    preserve(){clearTimeout(timer);draft.preserve();},async flush(){if(busy||review)throw error('请先完成当前保存或审阅，再切换位置');clearTimeout(timer);await draft.flush();},
    unmount(){clearTimeout(timer);generation++;if(review){const r=review;review=null;r.dialog.close();r.dialog.remove();invoke('answerReview',{reviewId:r.reviewId,answer:''}).catch(()=>{});}draft.clear();view=null;nodes={};},
    compareNext(){nextMode='compare';},readNext(){nextMode='read';},saveVersion:()=>act(retainVersion),download:()=>draft.current&&download(draft.current.text,view?.document.document.name??'未确认文字')
  };
}
