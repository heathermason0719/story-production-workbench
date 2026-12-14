// Shared presentation only. Readable names never replace exact command IDs.
export function versionName(revision){
  const {versionName:name,versionNumber:n,nameVersion,aiOrdinal,displayName}=revision??{};
  if(name&&(nameVersion>0||!/^版本\s*\d+$/u.test(name)))return name;
  if(aiOrdinal)return '助手稿 '+aiOrdinal;
  if(displayName&&!/AI-\d+/u.test(displayName))return displayName;
  return n?'第 '+n+' 稿':name?.replace(/^版本\s*(\d+)$/u,'第 $1 稿')??(revision?.author?.kind==='human'?'未命名稿':'助手来稿');
}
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

// A quote lets a writer recognise a take without inventing a title. It is
// only used when saving a new script. Existing names and keys are untouched.
const characters=new Intl.Segmenter('zh',{granularity:'grapheme'});
export function quickDraftName(text,previous=''){
  if(!text?.trim()||text===previous)return;
  let at=0;
  if(previous){
    while(at<text.length&&text[at]===previous[at])at++;
    // Use the last changed image for a rewritten ending. An isolated
    // correction in the middle still quotes the line that was touched.
    let end=text.length,before=previous.length;
    while(end>at&&before>at&&text[end-1]===previous[before-1]){end--;before--;}
    if(text.slice(at,end).includes('\n'))at=Math.max(at,end-1);
  }else at=text.trimEnd().length-1;
  const sentences=text.matchAll(/[^。！？!?\r\n]+/gu);
  let line;
  for(const result of sentences){
    const clean=result[0].replace(/^[#△▲*>\-•\s]+/u,'').replace(/\p{Cc}/gu,' ').trim();
    if(!clean)continue;
    line=clean;
    if(result.index+result[0].length>at)break;
  }
  if(!line)return;
  let caption='',count=0;
  for(const {segment}of characters.segment(line)){
    if(++count>19||caption.length+segment.length>110){caption+='…';break;}
    caption+=segment;
  }
  if(caption&&caption!=='…')return '「'+caption+'」';
}

// Return UTF-16 intervals for DOM ranges, at whole grapheme boundaries.
// Strip common edges first. Bound the matrix for unrelated, lengthy rewrites.
export function changedTextRanges(text,other){
  if(!text||text===other)return [];
  const split=s=>Array.from(characters.segment(s),x=>x.segment);
  const a=split(text),b=split(other);
  let start=0,offset=0,n=a.length,m=b.length;
  while(start<Math.min(n,m)&&a[start]===b[start])offset+=a[start++].length;
  let end=text.length;
  while(n>start&&m>start&&a[n-1]===b[m-1]){end-=a[--n].length;m--;}
  if(n===start)return [];
  if(m===start||(n-start)*(m-start)>180000)return [[offset,end]];
  const cols=m-start+1,idx=(i,j)=>(i-start)*cols+j-start;
  const table=new Uint32Array((n-start+1)*cols);
  for(let i=n-1;i>=start;i--)for(let j=m-1;j>=start;j--){
    table[idx(i,j)]=a[i]===b[j]?table[idx(i+1,j+1)]+1:Math.max(table[idx(i+1,j)],table[idx(i,j+1)]);
  }
  const changed=[];
  for(let i=start,j=start;i<n;){
    if(a[i]===b[j]&&j<m){offset+=a[i++].length;j++;continue;}
    if(j<m&&table[idx(i,j+1)]>table[idx(i+1,j)]){j++;continue;}
    const to=offset+a[i++].length;
    if(changed.at(-1)?.[1]===offset)changed.at(-1)[1]=to;
    else changed.push([offset,to]);
    offset=to;
  }
  return changed;
}
