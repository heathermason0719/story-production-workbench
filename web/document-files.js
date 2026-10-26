import {getSchema} from '@tiptap/core';
import {DOMParser as ProseMirrorDOMParser,Fragment} from '@tiptap/pm/model';
import mammoth from 'mammoth';
import DOMPurify from 'dompurify';
import JSZip from 'jszip';
import {Document,Paragraph,TextRun,ExternalHyperlink,Packer,HeadingLevel,LevelFormat} from 'docx';
import {editorExtensions,openMarkdown} from './editor-format.js';

const schema=getSchema(editorExtensions()),encoder=new TextEncoder();
export const MAX_TEXT_BYTES=512*1024,MAX_FILE_BYTES=8*1024*1024;
const W='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const failure=message=>{throw Object.assign(Error(message),{fileConversion:true});};
const checkText=text=>{if(encoder.encode(text).length>MAX_TEXT_BYTES)failure('正文太长，请将文稿拆成较小的文件后再导入。');if(text.includes('\0'))failure('文件含有无法作为正文读取的内容，请另存为 UTF-8 文本或标准 DOCX。');return text;};
const serialize=doc=>openMarkdown('',schema).serialize(doc);
const plainParagraph=text=>schema.nodes.paragraph.create(null,text?schema.text(text):null);
export function textToMarkdown(text){
 // Escape each literal line through the mature Markdown serializer. Encode
 // whitespace at the edges so Markdown indentation cannot turn prose into code.
 return text.replace(/\r\n?/g,'\n').split('\n').map(line=>{
   let value=serialize(schema.nodes.doc.create(null,[plainParagraph(line)]));
   value=value.replace(/^ +| +$/g,s=>'&#32;'.repeat(s.length)).replace(/\t/g,'&#9;');return value;
 }).join('\n');
}
function joinBlocks(nodes,render){let value='',previous;for(const n of nodes){if(previous)value+=previous.type.name==='paragraph'&&!previous.content.size?'\n':'\n\n';value+=render(n);previous=n;}return value;}
export function documentText(doc){
 const render=node=>{
   if(node.isText)return node.text;if(node.type.name==='hardBreak')return '\n';
   if(node.isTextblock)return node.content.content.map(render).join('');
   if(['bulletList','orderedList'].includes(node.type.name))return node.content.content.map((item,i)=>{
     const prefix=node.type.name==='bulletList'?'• ':((node.attrs.start??1)+i)+'. ';
     return prefix+joinBlocks(item.content.content,render).replace(/\n/g,'\n  ');
   }).join('\n');
   if(node.type.name==='horizontalRule')return '——';return joinBlocks(node.content.content,render);
 };return render(doc);
}
export function fileStem(name){return String(name??'文稿').replace(/\.(md|markdown|txt|docx)$/i,'').replace(/[\\/:*?"<>|\p{Cc}]/gu,' ').trim().slice(0,120)||'文稿';}
function xml(text){if(/<!DOCTYPE|<!ENTITY/i.test(text))failure('文件含有不支持的嵌入定义，请另存为标准 DOCX。');const doc=new DOMParser().parseFromString(text,'application/xml');if(doc.getElementsByTagName('parsererror').length)failure('文件内容无法完整读取，请在 Word 中重新另存为 DOCX。');return doc;}
const elements=(node,name)=>[...node.getElementsByTagNameNS(W,name)];
const attr=(node,name)=>node?.getAttributeNS(W,name);
const value=(node,name)=>attr(elements(node,name)[0],'val');
async function inspectDocx(bytes){
 let zip;try{zip=await JSZip.loadAsync(bytes);}catch{failure('这不是可读取的 DOCX 文件，或文件已经损坏。');}
 const entries=Object.values(zip.files).filter(e=>!e.dir);let total=0;
 if(entries.length>512)failure('这个文件包含过多内容，请拆分后再导入。');
 for(const entry of entries){const size=entry._data?.uncompressedSize;if(!Number.isSafeInteger(size)||size<0||size>4*1024*1024||(total+=size)>16*1024*1024)failure('文件展开后过大，请拆分后再导入。');if(/(^|\/)\.\.(\/|$)|\\/.test(entry.unsafeOriginalName??entry.name))failure('文件内部路径不正确，请重新另存为 DOCX。');}
 if(!zip.file('word/document.xml')||!zip.file('[Content_Types].xml'))failure('文件缺少正文，不能作为 DOCX 导入。');
 const body=xml(await zip.file('word/document.xml').async('string'));
 const unsupported=[['tbl','表格'],['drawing','图片或绘图'],['pict','图片或文本框'],['object','嵌入对象'],['altChunk','嵌入文档'],['ins','修订记录'],['del','修订记录'],['moveFrom','修订记录'],['moveTo','修订记录'],['commentReference','批注'],['footnoteReference','脚注'],['endnoteReference','尾注'],['fldSimple','自动域'],['instrText','自动域'],['oMath','公式']];
 const reasons=[...new Set(unsupported.filter(([tag])=>body.getElementsByTagNameNS('*',tag).length).map(([,label])=>label))];
 for(const entry of entries.filter(e=>/^word\/(header|footer)\d*\.xml$/.test(e.name))){const d=xml(await entry.async('string'));if(elements(d,'t').some(n=>n.textContent.trim()))reasons.push('页眉或页脚文字');}
 if(reasons.length)failure('这份 Word 文稿包含'+[...new Set(reasons)].join('、')+'，本轮无法完整转换。尚未导入，请保留原文件，或另存一份仅含正文与基础格式的 DOCX。');
 // Relationships are data only; do not resolve external resources.
 for(const entry of entries.filter(e=>e.name.endsWith('.rels'))){const d=xml(await entry.async('string'));for(const r of d.getElementsByTagNameNS('*','Relationship'))if(r.getAttribute('TargetMode')==='External'&&!r.getAttribute('Type').endsWith('/hyperlink'))failure('文件引用了外部资源，暂时无法完整导入。');}
 const numbering=zip.file('word/numbering.xml')?xml(await zip.file('word/numbering.xml').async('string')):null;
 const styleDoc=zip.file('word/styles.xml')?xml(await zip.file('word/styles.xml').async('string')):null;
 const styles=new Map((styleDoc?elements(styleDoc,'style'):[]).map(n=>[attr(n,'styleId'),n]));
 const effective=(p,seen=new Set())=>{const props=elements(p,'numPr')[0];if(props)return {id:value(props,'numId'),level:Number(value(props,'ilvl')??0)};const key=value(p,'pStyle')??value(p,'basedOn');if(!key||seen.has(key)||!styles.has(key))return null;seen.add(key);return effective(styles.get(key),seen);};
 const lists=[];for(const p of elements(body,'p')){const n=effective(p);if(!n||n.id==='0')continue;if(!numbering||n.level>8)failure('文件中的列表层级无法可靠读取，请简化列表后重试。');
   const num=elements(numbering,'num').find(e=>attr(e,'numId')===n.id),abstract=elements(numbering,'abstractNum').find(e=>attr(e,'abstractNumId')===value(num??body,'abstractNumId'));
   const level=abstract&&elements(abstract,'lvl').find(e=>Number(attr(e,'ilvl'))===n.level),override=num&&elements(num,'lvlOverride').find(e=>Number(attr(e,'ilvl'))===n.level),format=level&&value(level,'numFmt');
   if(!['bullet','decimal'].includes(format))failure('这份文稿使用了暂不支持的列表编号样式，请改为常规数字或项目符号后重试。');
   lists.push({...n,ordered:format==='decimal',start:Number((override&&value(override,'startOverride'))||(level&&value(level,'start'))||1)});
 }
 let rawText='';const walker=body.createTreeWalker(body.documentElement,1);let part;
 while(part=walker.nextNode()){if(part.namespaceURI!==W||part.parentElement?.localName!=='r')continue;if(part.localName==='t')rawText+=part.textContent;else if(part.localName==='tab')rawText+='\t';else if(part.localName==='cr'||part.localName==='br'&&(!attr(part,'type')||attr(part,'type')==='textWrapping'))rawText+='\n';else if(part.localName==='noBreakHyphen')rawText+='‑';else if(part.localName==='softHyphen')rawText+='\u00ad';}
 return {lists,rawText,paragraphs:elements(body,'p').length};
}
async function readDocx(bytes){
 const info=await inspectDocx(bytes);
 let result;try{result=await mammoth.convertToHtml({arrayBuffer:bytes},{ignoreEmptyParagraphs:false,includeEmbeddedStyleMap:false,externalFileAccess:false,styleMap:["p[style-name='Quote'] => blockquote > p:fresh","p[style-name='引用'] => blockquote > p:fresh","strike => s"],convertImage:()=>failure('文稿含有暂不支持的图片，尚未导入。')});}catch(e){if(e.fileConversion)throw e;failure('无法完整转换这份 Word 文稿，请重新另存为 DOCX 后重试。');}
 // Unknown styles may affect appearance only. Unknown elements may contain
 // actual content, so never silently accept them as a complete import.
 if(result.messages.some(m=>m.type==='error'||/unrecognised element|unsupported element/i.test(m.message)))failure('这份 Word 文稿含有无法完整读取的内容，尚未导入。请简化内容后重试。');
 const clean=DOMPurify.sanitize(result.value,{ALLOWED_TAGS:['p','h1','h2','h3','h4','h5','h6','strong','em','s','strike','del','blockquote','ul','ol','li','br','a','code','pre','hr'],ALLOWED_ATTR:['href','title','start'],RETURN_DOM:true});
 const items=[...clean.querySelectorAll('li')];if(items.length!==info.lists.length)failure('列表结构无法完整保留，尚未导入。请简化列表后重试。');
 const counters=new Map(),previousNumbers=new Map();items.forEach((item,i)=>{const n=info.lists[i],key=n.id+'/'+n.level,number=counters.get(key)??n.start;counters.set(key,number+1);for(let deeper=n.level+1;deeper<=8;deeper++)counters.delete(n.id+'/'+deeper);if(n.ordered){if(item===item.parentElement.firstElementChild)item.parentElement.setAttribute('start',String(number));else if(previousNumbers.get(item.parentElement)!==number-1)failure('文稿中重新开始的列表编号无法完整保留，尚未导入。请将这组列表分段后重试。');previousNumbers.set(item.parentElement,number);}});
 const doc=ProseMirrorDOMParser.fromSchema(schema).parse(clean,{preserveWhitespace:'full'});let paragraphs=0;doc.descendants(n=>{if(n.isTextblock)paragraphs++;});
 if(doc.textBetween(0,doc.content.size,'','\n')!==info.rawText||paragraphs!==info.paragraphs)failure('文稿的部分文字、分段或换行无法完整保留，尚未导入。请简化格式后重试。');
 const text=checkText(serialize(doc)),reopened=openMarkdown(text,schema);
 if(!reopened.editable||reopened.doc.textBetween(0,reopened.doc.content.size,'','\n')+(/[^\n]\r?\n$/.test(text)?'\n':'')!==info.rawText)failure('文稿的文字或换行无法安全保存，尚未导入。请简化格式后重试。');
 return {text,notes:['已保留正文、标题、基础格式和列表；采用统一排版，不保留原字体、分页和页码。',...(result.messages.length?['原文件中的部分文字样式已转为普通正文，请核对预览。']:[])]};
}
export async function importDocumentFile(name,bytes){
 if(bytes.byteLength>MAX_FILE_BYTES)failure('文件太大，请拆分为小于 8 MB 的文件后重试。');
 const extension=name.split('.').pop().toLowerCase();let text,notes=[];
 if(extension==='docx')({text,notes}=await readDocx(bytes));
 else if(['md','markdown','txt'].includes(extension)){
   let decoded;try{decoded=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{failure('文字编码无法读取，请另存为 UTF-8 后重试。');}
   checkText(decoded);text=extension==='txt'?textToMarkdown(decoded):decoded;checkText(text);
   if(extension==='txt')notes.push('按纯文字导入，保留换行；原有符号不会自动变成标题或格式。');
 }else failure('请选择 Markdown、TXT 或 DOCX 文件。');
 const parsed=openMarkdown(text,schema);if(!parsed.editable)notes.push('包含暂不支持的格式，将完整保留原文并以只读文稿导入。');
 return {name:fileStem(name),text,editable:parsed.editable,notes};
}
function docxDocument(doc){
 const numbering=[],children=[];
 const runs=node=>node.content.content.map(n=>{
   if(n.type.name==='hardBreak')return new TextRun({break:1});
   const marks=new Set(n.marks.map(m=>m.type.name)),run=new TextRun({text:n.text??'',bold:marks.has('bold'),italics:marks.has('italic'),strike:marks.has('strike'),font:marks.has('code')?'Courier New':undefined});
   const link=n.marks.find(m=>m.type.name==='link');return link?new ExternalHyperlink({link:link.attrs.href,children:[run]}):run;
 });
 const walk=(node,{depth=0,quote=false,list=null}={})=>{
   if(['bulletList','orderedList'].includes(node.type.name)){
     if(depth>8)failure('列表层级过深，无法完整导出 Word；请使用 Markdown 保留原文。');
     const reference='list-'+numbering.length;numbering.push({reference,levels:Array.from({length:9},(_,level)=>({level,format:node.type.name==='orderedList'?LevelFormat.DECIMAL:LevelFormat.BULLET,text:node.type.name==='orderedList'?'%'+(level+1)+'.':'•',start:node.attrs.start??1,style:{paragraph:{indent:{left:720*(level+1),hanging:360}}}}))});
     for(const item of node.content.content){let numbered=false;for(const child of item.content.content){const nested=['bulletList','orderedList'].includes(child.type.name);if(!nested&&numbered)failure('列表项中的多段正文暂不能完整导出 Word；请使用 Markdown 保留结构。');walk(child,{depth:nested?depth+1:depth,quote,list:nested?null:{reference,level:depth}});if(!nested)numbered=true;}}return;
   }
   if(node.type.name==='blockquote'){for(const child of node.content.content)walk(child,{depth,quote:true,list});return;}
   if(['horizontalRule','codeBlock'].includes(node.type.name))failure('文稿中的分隔线或代码块暂不能完整转换为 Word，请导出 Markdown 保留结构。');
   if(!node.isTextblock)failure('这份文稿包含暂不支持的 Word 结构，请使用 Markdown 保留原文。');
   children.push(new Paragraph({children:runs(node),heading:node.type.name==='heading'?HeadingLevel['HEADING_'+node.attrs.level]:undefined,style:quote?'Quote':undefined,numbering:list??undefined,spacing:{after:120,line:360}}));
 };for(const n of doc.content.content)walk(n);
 return new Document({creator:'映间',styles:{default:{document:{run:{font:'Microsoft YaHei',size:24},paragraph:{spacing:{after:120,line:360}}}},paragraphStyles:[{id:'Quote',name:'Quote',basedOn:'Normal',paragraph:{indent:{left:360},spacing:{after:120}}}]},numbering:{config:numbering},sections:[{children}]});
}
export async function exportDocumentFile(text,format,name){
 if(format==='md')return {name:fileStem(name)+'.md',blob:new Blob([text],{type:'text/markdown;charset=utf-8'})};
 const opened=openMarkdown(text,schema);if(!opened.editable)failure('这份文稿含有暂不支持的格式。请导出 Markdown 原文，完整保留内容。');
 const trailing=/[^\n]\r?\n$/.test(text)?'\n':'';
 if(format==='txt')return {name:fileStem(name)+'.txt',blob:new Blob([documentText(opened.doc)+trailing],{type:'text/plain;charset=utf-8'})};
 if(format==='docx'){const addBreak=node=>node.isTextblock?node.copy(node.content.append(Fragment.from(schema.nodes.hardBreak.create()))):node.childCount?node.copy(node.content.replaceChild(node.childCount-1,addBreak(node.lastChild))):node;return {name:fileStem(name)+'.docx',blob:await Packer.toBlob(docxDocument(trailing?addBreak(opened.doc):opened.doc))};}
 failure('请选择可用的导出格式。');
}
