import {changedTextRanges} from './studio-presentation.js';
import {Editor,getSchema} from '@tiptap/core';
import {DOMSerializer,Slice,Fragment} from '@tiptap/pm/model';
import MarkdownIt from 'markdown-it';
import {editorExtensions,openMarkdown,selectedMarkdownRange} from './editor-format.js';
export {importDocumentFile,exportDocumentFile} from './document-files.js';
export {openImportDialog,openExportDialog} from './document-files-ui.js';
export {createStudioNotes,noteSelection} from './studio-notes.js';

const readSchema=getSchema(editorExtensions());
const safeMarkdown=new MarkdownIt({html:false,linkify:false,breaks:true});
safeMarkdown.renderer.rules.image=(tokens,i)=>safeMarkdown.utils.escapeHtml('[图片：'+tokens[i].content+']');
const element=(tag,text,attrs={})=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;for(const [k,v]of Object.entries(attrs))n.setAttribute(k,v);return n;};
export function renderDocument(target,text){
 const opened=openMarkdown(text??'',readSchema);target.replaceChildren();
 if(opened.editable)target.append(DOMSerializer.fromSchema(readSchema).serializeFragment(opened.doc.content));
 else target.innerHTML=safeMarkdown.render(text??'');
 for(const a of target.querySelectorAll('a')){a.rel='noopener noreferrer';a.target='_blank';}
}
export function renderComparison(target,text,other){
 renderDocument(target,text);
 const reference=document.createElement('div');renderDocument(reference,other);
 // Keep the original rendered markup, including links, nested lists and hard
 // breaks. Only split the text nodes that carry an actual change.
 function passage(root){
  const nodes=[];let text='';
  function visit(n){
   if(n.nodeType===3){nodes.push({node:n,at:text.length});text+=n.data;return;}
   if(n.nodeName==='BR'){text+='\n';return;}
   for(const child of n.childNodes)visit(child);
   if(n.parentNode===root||n.nodeName==='LI')text+='\n';
  }
  visit(root);return {nodes,text};
 }
 const shown=passage(target),prior=passage(reference);
 if(shown.text===prior.text){
  for(const [i,block]of [...target.children].entries())if(block.outerHTML!==reference.children[i]?.outerHTML)block.classList.add('different');
  return;
 }
 const ranges=changedTextRanges(shown.text,prior.text);
 let first=0;
 for(const {node,at} of shown.nodes){
  while(first<ranges.length&&ranges[first][1]<=at)first++;
  const end=at+node.length;
  if(!ranges[first]||ranges[first][0]>=end)continue;
  const fragments=document.createDocumentFragment();
  let cursor=at;
  for(let i=first;i<ranges.length&&ranges[i][0]<end;i++){
   const start=Math.max(at,ranges[i][0]),stop=Math.min(end,ranges[i][1]);
   if(cursor<start)fragments.append(node.data.slice(cursor-at,start-at));
   fragments.append(element('mark',node.data.slice(start-at,stop-at),{class:'different'}));
   cursor=stop;
  }
  if(cursor<end)fragments.append(node.data.slice(cursor-at));
  node.replaceWith(fragments);
 }
}

export function createRichEditor({element:host,toolbar,text,onChange,onCount,onZoom,fontSize=16,notify,position,onPosition=()=>{},idPrefix='studio',label='文稿正文'}){
 let opened,alive=true,editable=true,compositionTimer,ready=false;
 const instance=new Editor({element:host,extensions:editorExtensions(),injectCSS:false,content:'',
   editorProps:{attributes:{'aria-label':label,role:'textbox','aria-multiline':'true',spellcheck:'false'},
     clipboardTextParser:(text,_context,_plain,view)=>{const parsed=openMarkdown(text,view.state.schema);if(parsed.editable)return Slice.maxOpen(parsed.doc.content);const content=[];for(const [i,line]of text.replace(/\r\n?/g,'\n').split('\n').entries()){if(i)content.push(view.state.schema.nodes.hardBreak.create());if(line)content.push(view.state.schema.text(line));}return Slice.maxOpen(Fragment.from(view.state.schema.nodes.paragraph.create(null,content)));},
     // The schema limits pasted HTML to supported nodes; never fetch media.
     transformPastedHTML:html=>{const d=new DOMParser().parseFromString(html,'text/html');if(d.querySelector('img,table,iframe,object,video,audio')){notify('粘贴内容中的图片或表格暂不支持；请保留原文件。这里只粘贴可编辑文字。',true);}for(const n of d.querySelectorAll('script,style,iframe,object,img,video,audio'))n.remove();return d.body.innerHTML;},
     handleDOMEvents:{compositionstart:()=>{onChange('',true);return false;},compositionend:()=>{clearTimeout(compositionTimer);compositionTimer=setTimeout(()=>{if(alive)publish();},0);return false;}}},
   onUpdate:()=>publish(),onSelectionUpdate:()=>refresh(false)});
 opened=openMarkdown(text,instance.schema);
 if(!opened.editable){instance.destroy();host.append(element('p',opened.reason,{class:'studio-inline-notice'}),element('pre',text,{class:'studio-preserved-text',tabindex:'0'}));onCount(Array.from(text).length,0);return {editable:false,setEditable(){},focus(){host.focus();},selectedRange(){return null;},get composing(){return false;},destroy(){alive=false;}};}
 // Loading the saved document is the undo baseline, never a user edit.
 instance.chain().setContent(opened.doc,{emitUpdate:false}).command(({tr})=>{tr.setMeta('addToHistory',false);return true;}).run();
 const buttons=[],format=element('select',undefined,{'aria-label':'正文或标题',id:idPrefix+'-text-style'});
 for(const [value,label]of [['0','正文'],...Array.from({length:6},(_,i)=>[String(i+1),'标题 '+(i+1)])])format.append(element('option',label,{value}));
 format.onchange=()=>{const chain=instance.chain().focus();Number(format.value)?chain.setHeading({level:Number(format.value)}).run():chain.setParagraph().run();};toolbar.append(format);
 function tool(name,label,command,active){const b=element('button',label,{type:'button',class:'btn btn-sm btn-secondary',id:idPrefix+'-format-'+name,title:label,'aria-label':label});b.onmousedown=e=>e.preventDefault();b.onclick=()=>command(instance.chain().focus()).run();toolbar.append(b);buttons.push({b,active});}
 tool('bold','粗体',c=>c.toggleBold(),'bold');tool('italic','斜体',c=>c.toggleItalic(),'italic');tool('strike','删除线',c=>c.toggleStrike(),'strike');
 tool('bullet','无序列表',c=>c.toggleBulletList(),'bulletList');tool('ordered','有序列表',c=>c.toggleOrderedList(),'orderedList');tool('quote','引用',c=>c.toggleBlockquote(),'blockquote');tool('undo','撤销',c=>c.undo());tool('redo','重做',c=>c.redo());
 const zoom=element('select',undefined,{'aria-label':'显示字号',id:idPrefix+'-editor-zoom'});
 for(const size of [14,16,18,20,24])zoom.append(element('option',size+' px',{value:String(size)}));zoom.value=String(fontSize);host.style.fontSize=fontSize+'px';
 zoom.onchange=()=>{host.style.fontSize=zoom.value+'px';onZoom(Number(zoom.value));};toolbar.append(zoom);
 const outline=element('details',undefined,{class:'studio-editor-outline'}),menu=element('nav',undefined,{'aria-label':'当前草稿目录'});outline.append(element('summary','目录'),menu);toolbar.append(outline);
 function publish(){if(!alive||!opened?.editable)return;onChange(opened.serialize(instance.state.doc),instance.view.composing);refresh(true);}
 function refresh(content){
   if(!alive||!opened?.editable)return;
   const {doc,selection}=instance.state,plain=doc.textBetween(0,doc.content.size,'\n','\n'),selected=doc.textBetween(selection.from,selection.to,'\n','\n');onCount(Array.from(plain.replace(/\s/gu,'')).length,Array.from(selected.replace(/\s/gu,'')).length);if(ready)onPosition({from:selection.from,to:selection.to});
   // The first constructor callbacks may precede the toolbar.
   if(!toolbar.children.length)return;
   format.value=String(instance.isActive('heading')?instance.getAttributes('heading').level:0);
   for(const {b,active}of buttons)if(active)b.setAttribute('aria-pressed',String(instance.isActive(active)));
   if(content){menu.replaceChildren();doc.descendants((node,pos)=>{if(node.type.name!=='heading')return;const b=element('button',node.textContent||'未命名标题',{type:'button',class:'outline-item'});b.onclick=()=>{outline.open=false;instance.commands.setTextSelection(pos+1);instance.commands.focus();instance.view.dispatch(instance.state.tr.scrollIntoView());};menu.append(b);});if(!menu.children.length)menu.append(element('p','添加标题后可从这里跳转。'));}
 }
 if(position&&Number.isInteger(position.from)&&Number.isInteger(position.to)){const limit=instance.state.doc.content.size;instance.commands.setTextSelection({from:Math.min(limit,Math.max(0,position.from)),to:Math.min(limit,Math.max(0,position.to))});}
 ready=true;refresh(true);
 return {editable:true,focus:()=>instance.view.focus(),selectedRange(){return alive&&editable?selectedMarkdownRange(opened,instance.state.doc,instance.state.selection,{composing:instance.view.composing}):null;},get composing(){return instance.view.composing;},setEditable(value){if(editable!==value){editable=value;instance.setEditable(value,false);}format.disabled=!value;for(const {b}of buttons)b.disabled=!value;},destroy(){alive=false;clearTimeout(compositionTimer);instance.destroy();}};
}
