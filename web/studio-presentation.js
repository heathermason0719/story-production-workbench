// Shared presentation only. Readable names never replace exact command IDs.
export const versionName=revision=>revision?.displayName??revision?.versionName??(revision?.versionNumber?'版本 '+revision.versionNumber:revision?.author?.kind==='human'?'未命名稿':'未命名来稿');
export const orderedVersions=revisions=>[...revisions].sort((a,b)=>(b.versionNumber??0)-(a.versionNumber??0));
export const accountName=selection=>selection?.accountId==='main'?'主账号':selection?.accountId==='alt'?'副账号':selection?.accountId?'历史账号':'选择账号';
export const effortName=value=>({minimal:'极简',low:'快速',medium:'标准',high:'深入',xhigh:'更深入',max:'最高',ultra:'极致'})[value]??value??'';
export const configurationLabel=selection=>selection?[accountName(selection),selection.model,effortName(selection.reasoningEffort)].filter(Boolean).join(' · '):'选择账号与模型';
export const isSendShortcut=event=>event.key==='Enter'&&(event.metaKey||event.ctrlKey)&&!event.shiftKey&&!event.altKey&&!event.isComposing&&event.keyCode!==229;
export const previewText=(text,limit=42)=>String(text??'').replace(/^\s*#+\s*/gm,'').replace(/\s+/g,' ').trim().slice(0,limit);

let markdown;
export function renderProse(node,text){
  const factory=globalThis.markdownit??globalThis.window?.markdownit;
  if(!factory){node.textContent=text;return;}
  if(!markdown){
    markdown=factory({html:false,linkify:false,breaks:false});
    // Reading a message cannot fetch embedded remote media or execute markup.
    markdown.renderer.rules.image=(tokens,i)=>markdown.utils.escapeHtml('[图片：'+tokens[i].content+']');
  }
  node.innerHTML=markdown.render(text??'');
  for(const link of node.querySelectorAll('a')){link.target='_blank';link.rel='noopener noreferrer';}
}

export function askName({id,title,label='名称',initial='',submitLabel='保存',help='',signal}){
  if(signal?.aborted)return Promise.resolve(null);
  return new Promise(resolve=>{
    const dialog=document.createElement('dialog');dialog.id=id;dialog.className='studio-dialog studio-name-dialog';
    const form=document.createElement('form'),heading=document.createElement('h2'),caption=document.createElement('label'),input=document.createElement('input'),note=document.createElement('p'),error=document.createElement('p'),actions=document.createElement('div'),cancel=document.createElement('button'),submit=document.createElement('button');
    heading.textContent=title;caption.textContent=label;input.id=id+'-input';input.name='name';input.value=initial;input.required=true;input.autocomplete='off';caption.htmlFor=input.id;caption.append(input);note.textContent=help;error.className='dialog-error';error.setAttribute('role','alert');actions.className='studio-dialog-actions';cancel.type='button';cancel.textContent='取消';submit.type='submit';submit.id=id+'-submit';submit.textContent=submitLabel;cancel.className='btn btn-secondary';submit.className='btn btn-primary';
    let finished=false;const abort=()=>finish(null),finish=value=>{if(finished)return;finished=true;signal?.removeEventListener('abort',abort);dialog.close();dialog.remove();resolve(value);};signal?.addEventListener('abort',abort,{once:true});cancel.onclick=()=>finish(null);dialog.oncancel=event=>{event.preventDefault();finish(null);};
    form.onsubmit=event=>{event.preventDefault();const value=input.value.trim();if(!value||Array.from(value).length>120||/\p{Cc}/u.test(value)){error.textContent='请填写1至120字的名称。';input.focus();return;}finish(value);};
    actions.append(cancel,submit);form.append(heading,caption,note,error,actions);dialog.append(form);document.body.append(dialog);dialog.showModal();input.focus();input.select();
  });
}
