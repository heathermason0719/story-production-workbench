import {createDraftController,uncertain} from './writing-client.js';
import {versionName,orderedVersions,askName,quickDraftName} from './studio-presentation.js';

export const purposes={intent:'创作意图',outline:'大纲',setting:'人物 / 设定',script:'剧本 / 台词 / 文字分镜',reference:'文字资料',unspecified:'文稿'};
const labels={approveRevision:'批准这稿',adoptRevision:'正式采用',rejectRevision:'暂不使用'};
const el=(tag,text,attributes={})=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;for(const [k,v]of Object.entries(attributes))n.setAttribute(k,v);return n;};
const button=(id,text,action)=>{const b=el('button',text,{...(id?{id}:{}),class:'btn btn-sm btn-secondary'});b.onclick=action;return b;};
const option=(value,text)=>el('option',text,{value});
const error=code=>Object.assign(Error(code),{code});

export function createStudioEditor({client,notify,navigate,createRichEditor,renderDocument,renderComparison,openExportDialog}){
  let view=null,generation=0,timer,busy=false,capturing=false,review=null,mode='read',nodes={},nextMode=null,naming=new AbortController(),navigationPending=false,saveFailed=false,mapPosition=null;
  const nameDialog=options=>askName({...options,signal:naming.signal});
  const draft=createDraftController({client,onChange:renderStatus});
  const invoke=(method,input)=>client.invoke(method,input);
  const scope=()=>({projectId:view.position.projectId,objectId:view.position.objectId});
  const allowed=action=>!view?.document?.document.trashed&&!(action==='edit'&&view?.document?.story?.inherited)&&view?.catalog.actions.includes(action);
  const current=ticket=>ticket===generation;
  function renderStatus(s=draft.current){
    if(!s||!nodes.status)return;
    if(nodes.recovery)nodes.recovery.hidden=!s.needsReload;
    if(nodes.editor)nodes.editor.dataset.empty=String(!s.text);
    const picker=document.getElementById('studio-draft-picker');
    if(picker){
      const saved=view?.document?.revisions.find(r=>r.revisionId===s.baseRevisionId);
      const caption=saved?.content.text===s.text&&saved.nameVersion>0?saved.versionName:'正在写';
      picker.textContent=caption+'  ⌄';picker.setAttribute('aria-label',caption+'，查看其他稿件');
    }
    const prompt=document.getElementById('studio-inspiration');if(prompt)prompt.hidden=Boolean(s.text);
    if(nodes.rich?.editable===false){nodes.status.textContent='原文保留 · 只读';return;}
    nodes.status.textContent=({saved:'已自动保存',saving:'正在保存…',unconfirmed:'正在编辑',conflict:'有另一份修改待核对'})[s.status];
    nodes.status.dataset.state=s.status;
  }
  async function saveDraft(){
    const ticket=generation;
    try{const result=await draft.save();if(current(ticket)&&saveFailed){saveFailed=false;notify('草稿已保存。');}return result;}
    catch(error){if(current(ticket))saveFailed=true;throw error;}
  }
  async function act(fn){
    if(busy)return;busy=true;controls();const ticket=generation;let destination;
    try{destination=await fn();}catch(e){if(current(ticket))notify(e.code==='DOCUMENT_TRASHED'?'这篇稿已在回收站。未保存文字仍保留；先恢复文稿，再继续保存。':['DRAFT_CONFLICT','HEAD_CONFLICT','DRAFT_BASE_CONFLICT'].includes(e.code)?'保存遇到另一份修改。本页文字已保留，请核对冲突全文，或下载本页文字。':'这次操作暂未完成。请重试核对原结果，或下载本页文字保留。',true);}
    finally{busy=false;controls();}
    if(destination&&current(ticket))await navigate(destination);
  }
  function controls(){
    if(!view)return;
    for(const b of nodes.actions??[])b.disabled=busy||navigationPending||!allowed(b.dataset.permission??'edit')||(b.dataset.needsRevision==='true'&&!nodes.right?.value);
    nodes.rich?.setEditable(allowed('edit')&&!navigationPending&&!capturing);
    for(const b of nodes.draftActions??[])b.disabled=busy||navigationPending||!allowed('edit')||!nodes.rich?.editable;
    for(const b of nodes.modeButtons??[])b.disabled=busy||navigationPending;
    if(nodes.returnToPlan)nodes.returnToPlan.disabled=busy||navigationPending;
  }
  function showMode(which){
    mode=which;client.put('studio-mode/'+draft.current.key,which);
    nodes.edit.hidden=which!=='edit';nodes.compare.hidden=which!=='compare';
    for(const n of nodes.reader)n.hidden=which!=='read'||(n.id==='studio-raw'?!nodes.sourceMode:n.id==='studio-reader'?nodes.sourceMode:n.classList.contains('studio-outline'));
    for(const b of nodes.modeButtons)b.setAttribute('aria-selected',String(b.dataset.mode===which));
    if(nodes.more)nodes.more.open=false;
    if(nodes.returnToDraft)nodes.returnToDraft.hidden=which==='edit';
    if(which==='edit')nodes.rich?.focus();
    if(which==='compare')openComparison();
  }
  async function switchMode(which){if(draft.current.needsReload)draft.preserve();else await draft.flush();showMode(which);}
  function revisionLabel(r){return versionName(r)+(r.revisionId===view.document.state.selection?' · 已采用':'');}
  // The regular route read fetches only the open manuscript and its chosen
  // references. Retrieve one exact parent on demand, never the entire history.
  async function openComparison(){
    const ticket=generation,selected=nodes.right.value,ref=nodes.left;
    if(!view.position.routeId||!selected||ref.value!==selected)return;
    const target=view.document.revisions.find(r=>r.revisionId===selected);
    const parent=target?.parentRevisionIds?.find(id=>id!==selected);
    if(!parent)return;
    const unchanged=()=>current(ticket)&&mode==='compare'&&nodes.right.value===selected&&ref.value===selected;
    try{
      let previous=view.document.revisions.find(r=>r.revisionId===parent)??nodes.previous;
      if(previous?.revisionId!==parent)previous=await invoke('readStoryRevision',{...scope(),revisionId:parent});
      if(!unchanged())return;
      if(previous.revisionId!==parent||previous.objectId!==view.position.objectId)throw error('STORY_TARGET_CHANGED');
      nodes.previous=previous;
      if(![...ref.options].some(o=>o.value===parent))ref.append(option(parent,revisionLabel(previous)));
      ref.value=parent;comparison();
    }catch{if(unchanged())notify('上一稿暂时打不开，可以到「历史版本」里再试。',true);}
  }
  function comparison(){
    const left=view.document.revisions.find(r=>r.revisionId===nodes.left.value)??(nodes.previous?.revisionId===nodes.left.value?nodes.previous:null),right=view.document.revisions.find(r=>r.revisionId===nodes.right.value);
    for(const [node,r,other]of [[nodes.leftText,left,right],[nodes.rightText,right,left]])renderComparison(node,r?.content.text??'',other?.content.text??'');
    nodes.diff.replaceChildren();const oldLines=left?.content.text.split('\n')??[];for(const [i,line]of (right?.content.text.split('\n')??[]).entries())nodes.diff.append(el('span',line||' ',{class:'studio-diff-line'+(line!==oldLines[i]?' different':'')}));
    nodes.sources.replaceChildren();if(right){nodes.sources.append(el('p',versionName(right)+' · '+(right.author?.name??(right.author?.kind==='human'?'人工保存':'助手来稿'))));
      for(const source of right.inputs??[])nodes.sources.append(el('p',(view.listing.documents.find(d=>d.objectId===source.objectId)?.name??'来源文稿')+' · '+versionName(view.document.revisions.find(r=>r.revisionId===source.revisionId)??view.document.revisionSources?.find(r=>r.revisionId===source.revisionId))));
      if(!right.inputs?.length)nodes.sources.append(el('p','未记录来源。'));}
    for(const decision of (view.document.reviews??[]).filter(d=>d.revisionId===right?.revisionId))nodes.sources.append(el('p',(labels[decision.action]??decision.action)+' · '+versionName(right)+' · '+decision.reason));

  }
  async function reconcileReview(){
    const ticket=generation,pending=client.get('review');if(!pending)return;
    const result=await invoke('reviewOutcome',pending);client.removeIf('review',pending);
    if(current(ticket))notify(result.applied?'已确认，上次的审阅结果已保存。':'上次的审阅结果没有保存。请再看一遍这稿，然后确认。');
  }
  async function prepareReview(action,mapTarget=null){
    if(!mapTarget)await draft.flush();
    await reconcileReview();const ticket=generation;
    const target=mapTarget??{...scope(),revisionId:nodes.right.value,expectedSelection:view.document.state.selectionVersion,baseline:nodes.retain.checked?'retain':'current'};
    const {projectId,objectId,revisionId,expectedSelection,baseline}=target;
    const input={projectId,objectId,revisionId,expectedSelection,baseline,commandId:client.uid(),action,reason:'创作者在统一工作台核对准确正文后'+labels[action]};
    if(!input.revisionId)return;
    const result=await invoke('prepareReview',input);
    if(!current(ticket)){await invoke('answerReview',{reviewId:result.reviewId,answer:''}).catch(()=>{});return;}
    const dialog=el('dialog',undefined,{id:'studio-review-dialog',class:'studio-dialog'}),content=el('div',undefined,{class:'studio-dialog-content'});
    const confirm=button('studio-confirm-review','确认'+labels[action],()=>act(()=>answerReview(true))),cancel=button('studio-cancel-review','取消',()=>act(()=>answerReview(false)));
    const name=mapTarget?.name??versionName(view.document.revisions.find(r=>r.revisionId===input.revisionId));
    const explanation={approveRevision:'批准表示你已审阅这稿。正式采用仍需另行确认。',adoptRevision:'采用后，这稿将用于正式阅读与后续制作。其他版本和工作草稿继续保留。',rejectRevision:'记录暂不使用的决定。这份稿件仍会保留。'};
    const reviewText=el('article',undefined,{id:'studio-review-text',class:'studio-full-text markdown-body'});renderDocument(reviewText,result.view.target.content.text);
    content.append(el('h2',labels[action]+' · '+name),el('p',view.catalog.project.name+' / '+(mapTarget?.documentName??view.document.document.name)),el('p',explanation[action]),reviewText);
    if(result.view.staleInputs.length)content.append(el('p','来源已变化；本次保留这稿当时使用的资料。'));
    const actions=el('div',undefined,{class:'studio-dialog-actions'});actions.append(cancel,confirm);content.append(actions);dialog.append(content);document.body.append(dialog);
    review={...result,input,dialog,ticket,onReviewed:mapTarget?.onReviewed};dialog.oncancel=e=>{e.preventDefault();act(()=>answerReview(false));};dialog.showModal();
  }
  async function answerReview(accept){
    const r=review;if(!r)return;review=null;r.dialog.close();r.dialog.remove();
    const pending={projectId:r.input.projectId,objectId:r.input.objectId,revisionId:r.input.revisionId,commandId:r.input.commandId};if(accept)client.put('review',pending);
    try{await invoke('answerReview',{reviewId:r.reviewId,answer:accept?r.challenge:''});if(accept)client.removeIf('review',pending);
      if(accept&&current(r.ticket)){notify(labels[r.input.action]+'已记录。');if(r.onReviewed){await r.onReviewed();return;}nextMode='compare';return {...view.position,revisionId:r.input.revisionId};}
    }catch(e){if(accept&&!uncertain(e))client.removeIf('review',pending);if(!accept&&['HUMAN_CONFIRMATION_DENIED','REVIEW_DECLINED'].includes(e.code))return;throw e;}
  }
  function download(text,name){const url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'})),link=el('a');link.href=url;link.download=name+'.txt';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  async function namedVersion(){if(nodes.rich?.editable===false)return;if(nodes.rich?.composing){notify('请先完成正在输入的文字，再留一稿。');return;}await draft.flush();const s=draft.current,ticket=generation,pending=client.get('request/retain/'+s.key);
    const versionName=pending?.input.versionName??await nameDialog({id:'studio-version-name-dialog',title:'给这一稿起个名字',label:'稿名',initial:quickDraftName(s.text,view.document.revisions.find(r=>r.revisionId===s.baseRevisionId)?.content.text)||'第 '+(Math.max(0,...view.document.revisions.map(r=>r.versionNumber??0))+1)+' 稿',submitLabel:'留一稿',help:'比如「照片结尾」。留好后，可以接着写。'});
    if(versionName===null||!current(ticket))return;
    const result=await client.operation('retain/'+s.key,'retainVersion',{projectId:s.projectId,objectId:s.objectId,commandId:client.uid(),branchId:s.branchId,expectedDraftVersion:s.version,versionName});
    if(!current(ticket))return;notify('已保存「'+(result.versionName??versionName)+'」。');nextMode='edit';return {...view.position,revisionId:result.revisionId};}
  async function renameRevision(revisionId){
    const r=view.document.revisions.find(r=>r.revisionId===revisionId);if(!r||!allowed('edit'))return;const ticket=generation,key='rename/'+scope().projectId+'/'+revisionId,pending=client.get('request/'+key);
    const name=pending?.input.versionName??await nameDialog({id:'studio-rename-dialog',title:'给这一稿改名',label:'稿名',initial:versionName(r),help:'正文和审阅结果会保留。'});if(name===null||!current(ticket))return;
    await client.operation(key,'renameRevision',{...scope(),revisionId,commandId:client.uid(),expectedNameVersion:r.nameVersion,versionName:name});
    if(!current(ticket))return;nextMode=mode;notify('这一稿叫「'+name+'」。');return {...view.position};
  }
  async function fork(sourceRevisionId=nodes.right.value,text=null,inputs=null){
    if(!sourceRevisionId)return;
    if(text===null)await draft.flush();else draft.preserve();
    const ticket=generation,target={...view.position},key=draft.current.key,bufferKey='fork-buffer/'+key;
    const buffer=text===null?null:client.get(bufferKey)??{text,sourceRevisionId,inputs:inputs??draft.current.inputs};if(buffer)client.put(bufferKey,buffer);
    const operationKey='fork/'+key+(text===null?'':'/conflict'),pending=client.get('request/'+operationKey);
    const name=pending?.input.name??(text===null?await nameDialog({id:'studio-fork-dialog',title:'从这稿另写',label:'给新稿起个名字',initial:'另一种写法',submitLabel:'开始另写',help:'从「'+versionName(view.document.revisions.find(r=>r.revisionId===sourceRevisionId))+'」继续，原写法和采用稿都会保留。'}):'保留的另一种写法');
    if(name===null||!current(ticket))return;
    const result=view.position.routeId?await client.operation(operationKey,'selectStoryRevision',{...scope(),routeId:view.position.routeId,commandId:client.uid(),revisionId:buffer?.sourceRevisionId??sourceRevisionId,expectedDocumentVersion:view.document.story.documentVersion,carryReferences:true}):await client.operation(operationKey,'forkFromRevision',{...scope(),commandId:client.uid(),sourceRevisionId:buffer?.sourceRevisionId??sourceRevisionId,name});
    if(!current(ticket))return;
    // createDirection creates the member's draft at version 1. Keep that exact
    // baseline on replay so later human edits still cause a conflict.
    if(buffer){client.put(`draft/${target.projectId}/${target.objectId}/${result.branchId}`,{text:buffer.text,inputs:buffer.inputs,sourcesChanged:true,baseRevisionId:buffer.sourceRevisionId,expectedDraftVersion:1,scroll:0});client.removeIf(bufferKey,buffer);}
    // Original conflicting buffer remains under its original direction key.
    if(text!==null)draft.clear();nextMode='edit';notify('已另起一稿。原稿和正式采用的版本都还在。');return {...target,directionId:result.branchId,revisionId:buffer?.sourceRevisionId??sourceRevisionId};
  }
  function renderConflicts(){
    nodes.conflicts.replaceChildren();for(const c of view.document.conflicts??[]){const conflict=el('details',undefined,{class:'studio-conflict','data-conflict':c.recoveryId});conflict.append(el('summary','保留的另一份修改'),el('pre',c.text,{class:'studio-full-text'}),button('studio-conflict-download-'+c.recoveryId,'下载冲突正文',()=>download(c.text,view.document.document.name+'-冲突')));
      const source=c.baseRevisionId??c.observedHead;if(source&&allowed('edit'))conflict.append(button('studio-conflict-fork-'+c.recoveryId,'用这段正文另写',()=>act(()=>fork(source,c.text,c.inputs))));nodes.conflicts.append(conflict);}
  }
  async function inspectConflict(){
    draft.preserve();const ticket=generation,data=await invoke('readDocument',scope());if(!current(ticket))return;view.document=data;
    for(const select of [nodes.left,nodes.right]){const selected=select.value;select.replaceChildren();for(const r of data.revisions)select.append(option(r.revisionId,revisionLabel(r)));if(selected)select.value=selected;}
    comparison();renderConflicts();controls();notify('两份修改都能看了。你在这页写的文字和已保存的草稿都还在。');
  }
  async function chooseSources(){
    const ticket=generation,target=draft.current,selection=new Map(target.inputs.map(x=>[x.objectId,x]));
    const dialog=el('dialog',undefined,{id:'studio-source-dialog',class:'studio-dialog'}),body=el('div',undefined,{class:'studio-dialog-content'}),rows=el('div');
    const cancel=button('studio-source-cancel','取消',()=>{dialog.close();dialog.remove();});
    const apply=button('studio-source-apply','保存参考资料',()=>{if(!current(ticket))return;draft.chooseInputs([...selection.values()]);dialog.close();dialog.remove();saveDraft().catch(()=>notify('暂时没能保存参考资料。之前选的还在，请再试一次。',true));});
    apply.disabled=true;body.append(el('h2','写这稿时参考了什么'),el('p','勾选用过的文稿，不选就不记录参考资料。只改参考资料也可以保存。'),rows,cancel,apply);dialog.append(body);document.body.append(dialog);dialog.oncancel=()=>dialog.remove();dialog.showModal();
    try{
      if(view.position.routeId){
        for(const d of view.listing.documents.filter(d=>d.objectId!==target.objectId)){
          const oid=d.objectId,row=el('div',undefined,{class:'studio-material'}),check=el('input',undefined,{type:'checkbox','data-source-document':oid}),select=el('select',undefined,{'aria-label':d.name+'的来源版本','data-source-revision':oid}),selected=selection.get(oid)?.revisionId,head=d.revisionId??d.state?.head;
          if(head)select.append(option(head,'当前稿'));if(selected&&selected!==head)select.append(option(selected,'已选的旧稿'));if(!head&&!selected)select.append(option('','还没留过稿'));select.value=selected??head??'';check.checked=selection.has(oid);check.disabled=!select.value;
          const update=()=>{check.checked&&select.value?selection.set(oid,{objectId:oid,revisionId:select.value,role:selection.get(oid)?.role??'reference'}):selection.delete(oid);};check.onchange=select.onchange=update;
          const label=el('label',d.name),history=el('span'),read=button(null,'选一份旧稿',()=>load(0));label.prepend(check);row.append(label,select,read,history);rows.append(row);
          async function load(offset){read.disabled=true;try{const value=await invoke('readStoryHistory',{projectId:target.projectId,routeId:view.position.routeId,objectId:oid,offset,limit:30});if(!current(ticket)||!dialog.isConnected)return;const chosen=select.value;select.replaceChildren();for(const r of orderedVersions(value.revisions))select.append(option(r.revisionId,versionName(r)));if(chosen&&!value.revisions.some(r=>r.revisionId===chosen))select.append(option(chosen,'已选的稿子'));select.value=chosen||value.revisions[0]?.revisionId||'';check.disabled=!select.value;history.replaceChildren();if(offset>0)history.append(button(null,'上一页',()=>load(Math.max(0,offset-30))));if(offset+30<value.total)history.append(button(null,'下一页',()=>load(offset+30)));}catch{history.textContent='暂时没能打开历史版本。已选的资料还在。';}finally{read.disabled=false;}}
        }
        apply.disabled=false;return;
      }
      const documents=await Promise.all(view.listing.documents.filter(d=>d.objectId!==target.objectId).map(d=>invoke('readDocument',{projectId:target.projectId,objectId:d.objectId})));
      if(!current(ticket)||!dialog.isConnected){dialog.remove();return;}
      for(const d of documents){if(!d.revisions.length)continue;const oid=d.document.objectId,row=el('label',undefined,{class:'studio-material'}),check=el('input',undefined,{type:'checkbox','data-source-document':oid}),select=el('select',undefined,{'aria-label':d.document.name+'的来源版本','data-source-revision':oid});
        for(const r of orderedVersions(d.revisions))select.append(option(r.revisionId,versionName(r)));select.value=selection.get(oid)?.revisionId??d.state.head??d.revisions[0].revisionId;check.checked=selection.has(oid);
        const update=()=>{check.checked?selection.set(oid,{objectId:oid,revisionId:select.value,role:selection.get(oid)?.role??'reference'}):selection.delete(oid);};check.onchange=select.onchange=update;row.append(check,el('span',d.document.name),select);rows.append(row);
      }
      apply.disabled=false;
    }catch{rows.append(el('p','参考资料没能全部打开。请关掉再试，之前的选择还在。'));}
  }
  function mount(next){
    mapPosition=null;clearTimeout(timer);nodes.rich?.destroy();naming.abort();naming=new AbortController();generation++;view=next;navigationPending=false;saveFailed=false;capturing=busy=false;nodes={};
    if(!next.document){draft.clear();return;}
    const doc=next.document,path=doc.directions.find(d=>d.branchId===next.position.directionId);
    draft.open(doc,path.branchId);
    const wrap=document.querySelector('#wb-center .studio-vmod'),area=wrap.querySelector('.vmod-reader-area');
    const tabs=el('div',undefined,{class:'studio-editor-tabs',role:'tablist','aria-label':'文稿视图'}),modeButtons=[];
    for(const [id,label]of [['edit','编辑'],['read','阅读'],['compare','比较与审阅']]){const b=button('studio-mode-'+id,label,()=>act(()=>switchMode(id)));b.dataset.mode=id;b.setAttribute('role','tab');tabs.append(b);modeButtons.push(b);}
    tabs.append(button('studio-export-document','导出',()=>{
      if(nodes.rich?.composing){notify('请完成当前输入后再导出。');return;}
      const sources=[{id:'draft',label:'正在写的草稿',text:draft.current.text,name:doc.document.name}];
      const selected=view.document.revisions.find(r=>r.revisionId===(mode==='compare'?nodes.right.value:view.position.revisionId));
      if(selected)sources.push({id:'version',label:'已保存版本 · '+versionName(selected),text:selected.content.text,name:doc.document.name+' · '+versionName(selected)});
      openExportDialog?.({sources,initial:mode==='edit'?'draft':'version'});
    }));
    const returnToDraft=button('studio-return-draft','回到写作',()=>act(()=>switchMode('edit')));
    modeButtons.push(returnToDraft);
    const status=el('span',undefined,{id:'studio-save-state',role:'status'}),count=el('span'),edit=el('section',undefined,{class:'studio-edit-pane',id:'studio-edit-pane'}),tools=el('div',undefined,{class:'studio-edit-tools'});
    const save=button('studio-save-draft','保存草稿',()=>act(saveDraft)),retainButton=button('studio-retain-version','留一稿',saveVersion);
    const named=button('studio-named-version','给新稿起名并保存',()=>{more.open=false;return act(namedVersion);});
    const editor=el('div',undefined,{id:'studio-editor',tabindex:'-1'}),formatTools=el('div',undefined,{class:'studio-format-tools',role:'toolbar','aria-label':'正文格式'});
    const formatting=button('studio-format-toggle','Aa　格式',()=>{
      formatTools.hidden=!formatTools.hidden;
      formatting.setAttribute('aria-expanded',String(!formatTools.hidden));
    });
    formatting.setAttribute('aria-controls','studio-format-toolbar');
    formatting.setAttribute('aria-expanded','false');formatting.onpointerdown=e=>e.preventDefault();
    formatTools.id='studio-format-toolbar';formatTools.hidden=true;
    save.replaceChildren(status);save.title='保存草稿  ⌘ S';save.setAttribute('aria-label','保存草稿');
    save.onpointerdown=e=>e.preventDefault();
    editor.onscroll=()=>{if(!draft.current)return;draft.current.scroll=editor.scrollTop;const key='editor-position/'+draft.current.key;client.put(key,{...client.get(key),scroll:editor.scrollTop});if(draft.unsettled)draft.preserve();};
    retainButton.className='btn btn-sm btn-primary';tools.append(save,count,formatting,retainButton);edit.append(tools);if(doc.document.trashed)edit.append(el('p','这篇稿已在回收站。正文和版本可阅读，恢复后才能继续编辑。',{class:'studio-help'}));if(path.draft&&path.draft.baseRevisionId!==path.head)edit.append(el('p','有人留下了新稿。你写的文字还在，可以先比较两稿，再决定要不要另写。',{class:'studio-help studio-inline-notice'}));edit.append(formatTools,editor);
    const more=el('details',undefined,{class:'studio-editor-more'}),menu=el('div',undefined,{class:'studio-editor-menu'});
    const history=wrap.querySelector('#toggle-versions');
    if(history&&wrap.querySelector('#studio-draft-picker'))menu.append(history);
    menu.append(tabs,named,button('studio-choose-sources','编辑参考资料',()=>act(chooseSources)),button('studio-download-buffer','下载本页文字',()=>download(draft.current.text,doc.document.name)));
    more.append(el('summary','更多'),menu);wrap.querySelector('.module-header').append(returnToDraft,more);
    const compare=el('section',undefined,{id:'studio-compare-pane',class:'studio-compare-pane'}),columns=el('div',undefined,{class:'studio-comparison'}),left=el('select',undefined,{id:'studio-left-revision','aria-label':'参照稿'}),right=el('select',undefined,{id:'studio-right-revision','aria-label':'本次审阅的稿件'}),leftText=el('article',undefined,{id:'studio-left-content',class:'studio-full-text markdown-body'}),rightText=el('article',undefined,{id:'studio-right-content',class:'studio-full-text markdown-body'});
    for(const [select,text,label]of [[left,leftText,'参照稿'],[right,rightText,'本次审阅的稿件']]){for(const r of orderedVersions(doc.revisions))select.append(option(r.revisionId,revisionLabel(r)));const article=el('article');article.append(el('label',label,{for:select.id}),select,text);columns.append(article);}
    right.value=next.position.revisionId??'';left.value=doc.state.selection??doc.revisions.find(r=>r.revisionId!==right.value)?.revisionId??right.value;left.onchange=comparison;right.onchange=comparison;
    const reviewTools=el('div',undefined,{class:'studio-edit-tools'}),forkButton=button('studio-fork-version','从这稿另写',()=>act(()=>fork())),reviewButtons=[];forkButton.dataset.needsRevision='true';reviewTools.append(forkButton);const rename=button('studio-rename-version','重命名',()=>act(()=>renameRevision(nodes.right.value)));rename.dataset.needsRevision='true';reviewTools.append(rename);
    for(const action of ['rejectRevision','approveRevision','adoptRevision']){const b=button('studio-'+action,labels[action],()=>act(()=>prepareReview(action)));b.dataset.permission=action==='rejectRevision'?'approveRevision':action;b.dataset.needsRevision='true';reviewButtons.push(b);reviewTools.append(b);}
    const baseline=el('label',undefined,{class:'studio-help'}),retain=el('input',undefined,{type:'checkbox',id:'studio-retain-inputs'});baseline.append(retain,document.createTextNode(' 我已核对，沿用这稿当时的参考资料'));
    const sources=el('div',undefined,{id:'studio-provenance'}),details=el('details');details.append(el('summary','来源与审阅记录'),sources);const diff=el('pre',undefined,{class:'studio-full-text'}),rawDiff=el('details');rawDiff.append(el('summary','查看逐行文字变化'),diff);compare.append(columns,el('p','高亮处改过文字或格式。展开下方的逐行对比可以看原文。',{class:'studio-help'}),rawDiff,reviewTools,baseline,details);
    const recovery=el('div',undefined,{class:'studio-conflict',id:'studio-draft-recovery'}),conflicts=el('div',undefined,{id:'studio-conflicts'});recovery.append(el('p','你刚写的文字都还在。可以下载、查看两份修改，或把这页的内容另存为一稿。'),button('studio-inspect-conflict','查看两份修改',()=>act(inspectConflict)),button('studio-buffer-fork','用本页内容另写',()=>act(()=>fork(nodes.right.value||view.document.state.head,draft.current.text,draft.current.inputs))));
    const reader=[...area.children];nodes={editor,edit,compare,status,count,diff,draftActions:[save,retainButton,named],modeButtons,more,returnToDraft,left,right,leftText,rightText,retain,sources,reader,recovery,conflicts,sourceMode:document.getElementById('studio-raw').hidden===false,actions:[save,retainButton,named,forkButton,rename,...reviewButtons]};
    nodes.returnToPlan=wrap.querySelector('#studio-return-creation');
    const sourceButton=document.getElementById('toggle-source'),oldSource=sourceButton.onclick;sourceButton.onclick=()=>{oldSource();nodes.sourceMode=document.getElementById('studio-raw').hidden===false;};
    area.append(edit,compare);edit.append(recovery,conflicts);renderConflicts();
    const ticket=generation,position=client.get('editor-position/'+draft.current.key);nodes.rich=createRichEditor({position,onPosition:selection=>client.put('editor-position/'+draft.current.key,{...selection,scroll:editor.scrollTop}),element:editor,toolbar:formatTools,text:draft.current.text,fontSize:client.get('editor-font')??16,onZoom:size=>client.put('editor-font',size),notify,onCount:(total,selection)=>{count.textContent=total+' 字'+(selection?' · 已选 '+selection+' 字':'');},onChange:(text,composing)=>{if(!current(ticket))return;clearTimeout(timer);if(composing)return;draft.edit(text,editor.scrollTop);if(!composing)timer=setTimeout(()=>{if(current(ticket)&&!busy&&!nodes.rich?.composing)saveDraft().catch(e=>notify(e.code==='DOCUMENT_TRASHED'?'这篇稿已在回收站。未保存文字仍保留；先恢复文稿，再继续保存。':'暂时未保存，请点击“保存草稿”重试，或下载本页文字保留。',true));},500);}});
    for(const [id,icon]of [['undo','↶'],['redo','↷']]){
      const command=formatTools.querySelector('#studio-format-'+id);
      if(command){command.textContent=icon;command.classList.add('studio-history-arrow');tools.insertBefore(command,formatting);}
    }
    const outline=formatTools.querySelector('.studio-editor-outline');
    if(outline)tools.insertBefore(outline,retainButton);
    if(!nodes.rich.editable)formatting.hidden=true;
    if(!nodes.rich.editable){status.textContent='原文保留 · 只读';const copy=button('studio-copy-original','复制原文',async()=>{try{await navigator.clipboard.writeText(draft.current.text);notify('已复制完整原文。');}catch{notify('复制未成功，可以选择正文复制，或下载本页文字。',true);}});more.append(copy);}
    const initial=nextMode??(next.position.revisionId&&next.position.revisionId!==(path.head??path.sourceRevisionId)?'read':client.get('studio-mode/'+draft.current.key)??(allowed('edit')?'edit':'read'));nextMode=null;comparison();renderStatus();showMode(initial);editor.scrollTop=position?.scroll??draft.current.scroll;controls();
    reconcileReview().catch(e=>{if(current(ticket))notify(e.message,true);});
  }
  async function captureStart(){
    if(!view?.position.routeId||!draft.current)throw error('STORY_DOCUMENT_REQUIRED');
    if(nodes.rich?.composing)throw error('请先完成正在输入的文字');
    if(busy||review||navigationPending)throw error('请先完成当前保存、审阅或切稿');
    const ticket=generation,s=draft.current;
    busy=capturing=true;clearTimeout(timer);controls();
    try{
      await draft.flush();if(!current(ticket))throw error('STORY_TARGET_CHANGED');
      const saved=view.document.revisions.find(r=>r.revisionId===s.baseRevisionId);
      const pending=client.get('request/retain/'+s.key);
      if(!pending&&saved?.content.text===s.text&&JSON.stringify(saved.inputs.map(({objectId,revisionId,role})=>({objectId,revisionId,role})))===JSON.stringify(s.inputs))return saved;
      if(!s.text.trim())return null;
      if(!allowed('edit'))throw error('当前只能阅读，不能留稿。');
      const input={projectId:s.projectId,objectId:s.objectId,branchId:s.branchId,commandId:client.uid(),expectedDraftVersion:s.version};
      if(view.document.document.purpose==='script'&&!pending){
        const label=quickDraftName(s.text,saved?.content.text);
        if(label)input.versionName=label;
      }
      const result=await client.operation('retain/'+s.key,'retainVersion',input);
      if(!current(ticket))throw error('STORY_TARGET_CHANGED');
      const updated=await invoke('readStoryDocument',{...scope(),routeId:view.position.routeId,directionId:s.branchId,revisionId:result.revisionId});
      if(!current(ticket))throw error('STORY_TARGET_CHANGED');
      const revision=updated.revisions.find(r=>r.revisionId===result.revisionId);
      const path=updated.directions.find(d=>d.branchId===s.branchId);
      if(!revision||revision.content.text!==s.text||path?.head!==result.revisionId||path.draft&&path.draft.text!==s.text){
        draft.preserve();throw error('刚才核对的是另一稿，当前文字还在，请先确认后再继续。');
      }
      // Same text, same editor, same undo stack. Only the saved references change.
      view.document=updated;view.revision=revision;view.position.revisionId=result.revisionId;
      if(saved)nodes.previous=saved;
      draft.open(updated,s.branchId);renderStatus();
      for(const select of [nodes.left,nodes.right])select.replaceChildren(...orderedVersions(updated.revisions).map(r=>option(r.revisionId,revisionLabel(r))));
      nodes.right.value=revision.revisionId;nodes.left.value=updated.state.selection??updated.revisions.find(r=>r.revisionId!==revision.revisionId)?.revisionId??revision.revisionId;
      if(saved&&saved.revisionId!==revision.revisionId&&nodes.left.value===revision.revisionId){
        nodes.left.append(option(saved.revisionId,revisionLabel(saved)));nodes.left.value=saved.revisionId;
      }
      comparison();
      const reader=document.getElementById('studio-reader'),raw=document.getElementById('studio-raw');
      if(reader){reader.dataset.revisionId=revision.revisionId;renderDocument(reader,revision.content.text);}
      if(raw)raw.value=revision.content.text;
      const label=document.querySelector('.reader-title');if(label)label.textContent=versionName(revision)+' · '+Array.from(revision.content.text).length+' 字';
      return revision;
    }finally{if(current(ticket)){busy=capturing=false;controls();}}
  }
  async function saveVersion(){
    if(!view?.position.routeId)return act(namedVersion);
    if(nodes.rich?.composing){notify('请先完成正在输入的文字，再留一稿。');return;}
    const ticket=generation,previous=draft.current?.baseRevisionId;
    try{
      const revision=await captureStart();if(!current(ticket))return;
      if(!revision){notify('先写点内容再留稿。');return;}
      notify(previous===revision.revisionId?'这段内容已经留过了。':'已留下一稿，可以继续写。');
      focusWriting();
    }catch(e){
      if(current(ticket))notify(['HEAD_CONFLICT','DRAFT_CONFLICT','DRAFT_BASE_CONFLICT'].includes(e.code)?'出现了另一份修改。你的文字还在，先核对一下。':e.message,true);
    }
  }
  function focusWriting(){
    if(mode!=='edit'||!nodes.rich)return false;
    nodes.rich.focus();return true;
  }
  function suspendForMap(){
    if(mode==='edit'&&nodes.editor)mapPosition={editor:nodes.editor,scroll:nodes.editor.scrollTop};
  }
  function returnFromMap(){
    const saved=mapPosition;mapPosition=null;
    if(!saved||nodes.editor!==saved.editor)return false;
    saved.editor.scrollTop=saved.scroll;
    return focusWriting();
  }
  function reviewFromMap(action,target,onReviewed){
    return act(()=>prepareReview(action,{...target,onReviewed}));
  }
  return {mount,captureStart,get editing(){return mode==='edit'&&!!draft.current;},get composing(){return Boolean(nodes.rich?.composing);},focusWriting,suspendForMap,returnFromMap,reviewFromMap,selectedRange(){return nodes.rich?.selectedRange?.()??null;},setNavigationPending(value){if(value&&nodes.rich?.composing)throw error('请先完成正在输入的文字，再切换文稿');navigationPending=value;controls();},get current(){return draft.current;},get unsettled(){return draft.unsettled;},get busy(){return busy||!!review;},
    preserve(){clearTimeout(timer);draft.preserve();},async flush(){if(nodes.rich?.composing)throw error('请先完成正在输入的文字，再切换文稿');if(busy||review)throw error('请先完成当前保存或审阅，再切换位置');clearTimeout(timer);if(view?.document?.document.trashed){draft.preserve();return;}await draft.flush();},
    unmount(){clearTimeout(timer);nodes.rich?.destroy();generation++;naming.abort();if(review){const r=review;review=null;r.dialog.close();r.dialog.remove();invoke('answerReview',{reviewId:r.reviewId,answer:''}).catch(()=>{});}draft.clear();view=null;nodes={};},
    compareNext(){nextMode='compare';},readNext(){nextMode='read';},editNext(){nextMode='edit';},saveVersion,renameVersion:revisionId=>act(()=>renameRevision(revisionId)),download:()=>draft.current&&download(draft.current.text,view?.document.document.name??'未确认文字')
  };
}
