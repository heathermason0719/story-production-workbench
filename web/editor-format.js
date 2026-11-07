import MarkdownIt from 'markdown-it';
import {MarkdownParser,MarkdownSerializer,MarkdownSerializerState,defaultMarkdownSerializer} from 'prosemirror-markdown';
import {Fragment,Slice} from '@tiptap/pm/model';
import StarterKit from '@tiptap/starter-kit';

export const editorExtensions=()=>[StarterKit.configure({underline:false,trailingNode:false,link:{openOnClick:false,autolink:false}})];
const markdown=new MarkdownIt({html:true,linkify:false});
const tokens={paragraph:{block:'paragraph'},heading:{block:'heading',getAttrs:t=>({level:Number(t.tag.slice(1))})},blockquote:{block:'blockquote'},bullet_list:{block:'bulletList'},ordered_list:{block:'orderedList',getAttrs:t=>({start:Number(t.attrGet('start'))||1})},list_item:{block:'listItem'},hardbreak:{node:'hardBreak'},em:{mark:'italic'},strong:{mark:'bold'},s:{mark:'strike'},link:{mark:'link',getAttrs:t=>({href:t.attrGet('href'),title:t.attrGet('title')})},code_inline:{mark:'code'},code_block:{block:'codeBlock'},fence:{block:'codeBlock',getAttrs:t=>({language:t.info||null})},hr:{node:'horizontalRule'}};
const base=defaultMarkdownSerializer;
const serializer=new MarkdownSerializer({...base.nodes,hardBreak:base.nodes.hard_break,codeBlock:base.nodes.code_block,horizontalRule:base.nodes.horizontal_rule,bulletList:base.nodes.bullet_list,orderedList:(s,n)=>{const start=n.attrs.start??1;s.renderList(n,' '.repeat(String(start+n.childCount-1).length+2),i=>(start+i)+'. ');},listItem:base.nodes.list_item},{bold:base.marks.strong,italic:base.marks.em,strike:{open:'~~',close:'~~',mixable:true,expelEnclosingWhitespace:true},link:base.marks.link,code:base.marks.code},{hardBreakNodeName:'hardBreak',escapeExtraCharacters:/~/g});

tokens.softbreak={node:'hardBreak'};
serializer.nodes.hardBreak=s=>s.write('\n');
serializer.nodes.text=(s,n)=>{s.atBlockStart=s.atBlockStart||s.atBlank();base.nodes.text(s,n);};
function serializeBlock(node,schema){
  const s=new MarkdownSerializerState(serializer.nodes,serializer.marks,{...serializer.options,tightLists:true}),text=s.text.bind(s);
  // Literal edge spaces/tabs must not become indentation or be trimmed by
  // Markdown parsing. This includes whitespace expelled from format marks.
  s.text=(value,escape=true)=>{if(!escape)return text(value,false);for(const part of value.split(/(^ +| +$|\t)/g)){if(!part)continue;if(/^ +$/.test(part))s.write('&#32;'.repeat(part.length));else if(part==='\t')s.write('&#9;');else text(part);}};
  s.renderContent(schema.nodes.doc.create(null,[node]));return s.out;
}
serializer.nodes.codeBlock=(s,n)=>base.nodes.code_block(s,{...n,attrs:{params:n.attrs.language},textContent:n.textContent});

// Markdown-it owns grammar and source ranges. Empty paragraphs account for
// extra blank lines; ProseMirror owns all editing. Retain unchanged block
// source so editing one paragraph does not normalize its neighbours.
export function openMarkdown(text,schema){
  try{
    const normalized=text.replace(/\r\n?/g,'\n'),lines=normalized.split('\n'),all=markdown.parse(normalized,{});
    const parser=new MarkdownParser(schema,{parse:(_,env)=>env.tokens},tokens),nodes=[],originals=new WeakMap();
    let end=0,suffix='';
    const blanks=n=>{for(let i=0;i<n;i++)nodes.push(schema.nodes.paragraph.create());};
    for(let i=0;i<all.length;){
      const first=all[i];if(first.level!==0||!first.map)throw Error('unmapped content');
      const [from,mappedEnd]=first.map;let to=mappedEnd;
      while(to>from&&!lines[to-1].trim())to--;
      const gap=lines.slice(end,from);
      if(gap.some(line=>line.trim()))throw Error('unrepresented source');
      blanks(Math.max(0,gap.length-(nodes.length?1:0)));
      let j=i+1;if(first.nesting===1)while(j<all.length&&!(all[j].level===0&&all[j].nesting===-1))j++;
      if(first.nesting===1)j++;
      const block=parser.parse('',{tokens:all.slice(i,j)}).firstChild;
      nodes.push(block);originals.set(block,lines.slice(from,to).join('\n'));end=to;i=j;
    }
    const rest=lines.slice(end);if(rest.some(line=>line.trim()))throw Error('unrepresented source');
    if(!nodes.length)blanks(lines.length);
    else {blanks(Math.max(0,rest.length-1));if(rest.length===1)suffix='\n';}
    const doc=schema.nodes.doc.create(null,nodes);
    return {editable:true,doc,serialize(next){
      if(next.eq(doc))return text;
      let output='',previous=null;
      next.forEach(node=>{if(previous)output+=previous.type.name==='paragraph'&&!previous.content.size?'\n':'\n\n';output+=originals.get(node)??serializeBlock(node,schema);previous=node;});
      return output+(previous?.content.size?suffix:'');
    }};
  }catch{return {editable:false,text,reason:'这份文稿含有暂时无法安全编辑的格式。原文已保留，可复制、查看历史或下载。'};}
}

// The editor's visible positions are UTF-16 offsets in a structured document.
// Prove their Markdown boundaries on an immutable copy; never search the quote.
export function selectedMarkdownRange(opened,doc,selection,{composing=false}={}){
 const reject=()=>{const error=new Error('STORY_SELECTION_UNMAPPABLE');error.code='STORY_SELECTION_UNMAPPABLE';throw error;};
 if(!opened?.editable)return null;
 if(composing)reject();
 try{
  const {from,to}=selection;
  if(!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||from<0||to<from||to>doc.content.size||selection.ranges?.length>1)reject();
  if(from===to)return null;
  const text=opened.serialize(doc);
  if(typeof text!=='string')reject();
  if(from===0&&to===doc.content.size)return text?{start:0,length:Array.from(text).length,quote:text,text}:null;
  const start=doc.resolve(from),end=doc.resolve(to);
  if(!start.parent.inlineContent||!end.parent.inlineContent)reject();
  let nonce=0,begin,finish;
  do{begin='StorySelectionBegin'+nonce+'Token';finish='StorySelectionEnd'+nonce+'Token';nonce++;}while(text.includes(begin)||text.includes(finish));
  const insert=(document,at,marker,marks)=>document.replace(at,at,new Slice(Fragment.from(document.type.schema.text(marker,marks)),0,0));
  // At a mark boundary, use the selected side. At a block boundary there is
  // no selected inline neighbour, so leave the marker outside surrounding marks.
  let copy=insert(doc,to,finish,end.nodeBefore?.marks??[]);
  copy=insert(copy,from,begin,start.nodeAfter?.marks??[]);
  const marked=opened.serialize(copy),a=marked.indexOf(begin),b=marked.indexOf(finish);
  if(a<0||b<a+begin.length||marked.indexOf(begin,a+begin.length)!==-1||marked.indexOf(finish,b+finish.length)!==-1)reject();
  const prefix=marked.slice(0,a),quote=marked.slice(a+begin.length,b),suffix=marked.slice(b+finish.length);
  if(!quote||prefix+quote+suffix!==text)reject();
  const offset=Array.from(prefix).length,length=Array.from(quote).length,points=Array.from(text);
  // Inserting markers between surrogate halves can round-trip as a string,
  // but cannot represent a Unicode codepoint range in the original Markdown.
  if(points.slice(0,offset).join('')!==prefix||points.slice(offset,offset+length).join('')!==quote||points.slice(offset+length).join('')!==suffix)reject();
  return {start:offset,length,quote,text};
 }catch{reject();}
}
