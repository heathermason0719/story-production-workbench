const el=(tag,text,attrs={})=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;for(const [k,v]of Object.entries(attrs))e.setAttribute(k,v);return e;};
const button=(id,text,fn)=>{const e=el('button',text,{id,type:'button',class:'btn btn-secondary'});e.onclick=fn;return e;};
const messages={DOCUMENT_GENERATION_ACTIVE:'这篇稿仍在生成或等待确认返回。请先在助手中接手并核对结果，再移入回收站。',DOCUMENT_GENERATION_PENDING:'这篇稿还有获准继续的写作任务。请先在助手中接手暂停，再移入回收站。',DOCUMENT_TRASH_STATE_CONFLICT:'这篇稿的回收站状态已经变化，请关闭窗口后重新读取。',DOCUMENT_TRASH_CONFLICT:'这篇稿或它的创作安排刚有变化，尚未移动。请关闭此窗口，重新查看后再确认。',DOCUMENT_TRASHED:'这篇稿已在回收站。文字和版本仍保留，可从项目文件旁的回收站恢复。',DOCUMENT_TRASH_BUSY:'这篇稿仍有写作任务进行中或结果待确认。请先在创作助手中接手并核对结果，再移入回收站。',DOCUMENT_TRASH_UNSUPPORTED:'此项属于制作素材，暂不支持从文稿回收站删除。',ACTION_NOT_ALLOWED:'当前成员没有整理文稿的权限。',CONNECTION_UNCERTAIN:'连接中断，操作结果尚未确认。原请求已保留；重新确认会核对同一次操作，不会重复删除。'};
export function createStudioTrash({client,guard,getPosition,onChanged,notify}){
 let active=null,epoch=0,busy=false;
 const report=(error,status,reading=false)=>{const text=(reading&&error.code==='CONNECTION_UNCERTAIN'?'文稿信息没有读取完成，尚未移动或恢复。请确认工作台仍在运行，再重新打开。':messages[error.code])??'操作没有完成。原稿和历史仍保留，请重新读取后再试。';if(status)status.textContent=text;notify(text,true);};
 const close=()=>{epoch++;active?.close();active?.remove();active=null;};
 function dialog(title){close();const box=el('dialog',undefined,{id:'studio-trash-dialog',class:'studio-dialog studio-form-dialog'}),body=el('div',undefined,{class:'studio-dialog-content'}),status=el('p','',{id:'studio-trash-status',role:'status',class:'studio-help'});body.append(el('h2',title));box.append(body,status);document.body.append(box);box.showModal();box.oncancel=e=>{if(busy){e.preventDefault();return;}close();};active=box;return {body,status};}
 const same=(position,ticket)=>ticket===epoch&&getPosition()?.projectId===position.projectId&&getPosition()?.objectId===position.objectId;
 async function confirmDocument(objectId,restore=false){
  if(busy)return;const position={...getPosition()},requestEpoch=epoch;if(!position.projectId)return;
  try{await guard();const before=epoch;const preview=await client.invoke('readDocumentTrash',{projectId:position.projectId,objectId});if(before!==epoch||getPosition()?.projectId!==position.projectId||getPosition()?.objectId!==position.objectId)return;
   const name='document-trash/'+position.projectId+'/'+objectId,pending=client.get('request/'+name);if(pending)restore=pending.method==='restoreDocument';
   const {body,status}=dialog(pending?'核对上次操作':restore?'恢复文稿':'移到回收站'),ticket=epoch,method=restore?'restoreDocument':'trashDocument';
   if(pending)body.append(el('p','上次'+(restore?'恢复':'移入回收站')+'的结果尚待确认。下方按钮只核对同一次操作；确认结果后，再选择下一步。'));
   body.append(el('p','《'+preview.name+'》'),el('p',restore?'恢复原来的文稿、草稿和版本。不会重新生成，也不会恢复之前的写作授权。':'这会移出整篇文稿，影响所有引用它的故事路线。正文、草稿、版本与准确引用都会保留，可从作品文件的“回收站”恢复，不会永久删除。'));
   if(preview.planNames?.length)body.append(el('p','本次创作仍引用这篇稿：'+preview.planNames.join('、')+'。'+(restore?'恢复后可重新安排继续写作。':'移入后，这些安排需要先恢复相关文稿才能继续写作。')));
   body.append(el('p','保留 '+(preview.counts?.revisions??0)+' 个版本、'+(preview.counts?.drafts??0)+' 份草稿。',{class:'studio-help'}));
   const cancel=button('studio-trash-cancel','取消',()=>{if(!busy)close();}),confirm=button('studio-trash-confirm',pending?'核对上次操作':restore?'恢复文稿':'确认移到回收站',async()=>{
    if(busy||!same(position,ticket))return;busy=true;confirm.disabled=cancel.disabled=true;status.textContent=restore?'正在恢复…':'正在移到回收站…';
    try{const pending=client.get('request/'+name);if(pending&&pending.method!==method)throw Object.assign(Error('pending'),{code:'CONNECTION_UNCERTAIN'});
     const result=await client.operation(name,method,{projectId:position.projectId,objectId,commandId:client.uid(),expectedToken:preview.token});if(!same(position,ticket))return;close();busy=false;await onChanged({projectId:position.projectId,objectId,restored:restore,result});notify(restore?'文稿已恢复。原稿、草稿和版本都在，写作不会自动开始。':'文稿已移到回收站。可从项目文件旁的“回收站”恢复。');
    }catch(error){if(same(position,ticket))report(error,status);}finally{busy=false;confirm.disabled=cancel.disabled=false;}
   });
   if(!pending&&!restore&&preview.blockedReason){confirm.disabled=true;status.textContent=messages[preview.blockedReason]??'这篇稿暂时不能移到回收站。请先结束或核对相关写作任务。';}const actions=el('div',undefined,{class:'studio-dialog-actions'});actions.append(cancel,confirm);body.append(actions);
  }catch(error){if(same(position,requestEpoch))report(error,null,true);}
 }
 return {get busy(){return busy;},remove:document=>confirmDocument(document.objectId),async open(){if(busy)return;const position={...getPosition()},requestEpoch=epoch;if(!position.projectId)return;try{await guard();const rows=await client.invoke('listTrashedDocuments',{projectId:position.projectId});if(getPosition()?.projectId!==position.projectId)return;const {body}=dialog('文稿回收站');body.append(el('p','这里保留已移出的文稿及全部版本。恢复不会启动写作。'));if(!rows.length)body.append(el('p','回收站是空的。'));for(const row of rows){const item=el('div',undefined,{class:'studio-trash-item studio-edit-tools'});item.append(el('strong',row.name),button('studio-trash-restore-'+row.objectId,'恢复',()=>confirmDocument(row.objectId,true)));body.append(item);}body.append(button('studio-trash-close','关闭',close));}catch(error){if(requestEpoch===epoch&&getPosition()?.projectId===position.projectId)report(error,null,true);}},clear(){if(!busy)close();}};
}
