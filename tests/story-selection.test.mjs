import test from 'node:test';
import assert from 'node:assert/strict';
import {getSchema} from '@tiptap/core';
import {EditorState,TextSelection,AllSelection,NodeSelection} from '@tiptap/pm/state';
import {editorExtensions,openMarkdown,selectedMarkdownRange} from '../web/editor-format.js';

const schema=getSchema(editorExtensions());
const unmappable=error=>error.code==='STORY_SELECTION_UNMAPPABLE';
function select(text,from,to){
 const opened=openMarkdown(text,schema);assert.equal(opened.editable,true);
 const selection=TextSelection.create(opened.doc,from,to);
 return {opened,doc:opened.doc,selection};
}
function rangeOf(f,options){return selectedMarkdownRange(f.opened,f.doc,f.selection,options);}

test('the second repeated Chinese and emoji phrase maps by position without altering document or selection',()=>{
 const f=select('甲😀重复。甲😀重复。\n\n尾声。',7,13),before=f.doc.toJSON(),selection=f.selection.toJSON();
 assert.deepEqual(rangeOf(f),{start:5,length:5,quote:'甲😀重复。',text:'甲😀重复。甲😀重复。\n\n尾声。'});
 assert.deepEqual(f.doc.toJSON(),before);assert.deepEqual(f.selection.toJSON(),selection);
 assert.equal(f.opened.serialize(f.doc),'甲😀重复。甲😀重复。\n\n尾声。');
});

test('a multi-paragraph selection includes exact Markdown separators and preserves the outside bytes',()=>{
 const f=select('起点😀甲。\n\n中段重复。中段重复。\n\n结尾。',3,14),value=rangeOf(f);
 assert.deepEqual(value,{start:2,length:10,quote:'😀甲。\n\n中段重复。',text:'起点😀甲。\n\n中段重复。中段重复。\n\n结尾。'});
 const points=Array.from(value.text);
 assert.deepEqual(Buffer.from(points.slice(0,value.start).join('')),Buffer.from('起点'));
 assert.deepEqual(Buffer.from(points.slice(value.start+value.length).join('')),Buffer.from('中段重复。\n\n结尾。'));
});

test('canonical headings and bold boundaries retain their surrounding Markdown syntax',()=>{
 const source='# **雨😀夜**\n\n甲：**别走**。',heading=select(source,1,5),bold=select(source,9,11);
 assert.deepEqual(rangeOf(heading),{start:4,length:3,quote:'雨😀夜',text:source});
 assert.deepEqual(rangeOf(bold),{start:15,length:2,quote:'别走',text:source});
 assert.equal(heading.opened.serialize(heading.doc),source);
 assert.equal(bold.opened.serialize(bold.doc),source);
});

test('the mapping uses the current edited document rather than the originally opened revision',()=>{
 const opened=openMarkdown('甲😀重复。甲😀重复。',schema),state=EditorState.create({doc:opened.doc}),changed=state.apply(state.tr.insertText('新：',1,1));
 const selection=TextSelection.create(changed.doc,9,15),before=changed.doc.toJSON();
 assert.deepEqual(selectedMarkdownRange(opened,changed.doc,selection),{start:7,length:5,quote:'甲😀重复。',text:'新：甲😀重复。甲😀重复。'});
 assert.deepEqual(changed.doc.toJSON(),before);assert.equal(opened.serialize(opened.doc),'甲😀重复。甲😀重复。');
});

test('selection markers cannot collide with existing words or identify the wrong repeated text',()=>{
 const text='StorySelectionBegin0Token StorySelectionEnd0Token 重复重复',opened=openMarkdown(text,schema),end=opened.doc.firstChild.nodeSize-1;
 assert.deepEqual(selectedMarkdownRange(opened,opened.doc,TextSelection.create(opened.doc,end-2,end)),{start:52,length:2,quote:'重复',text});
});

test('noncanonical formatting and line endings reject when serialization would normalize original bytes',()=>{
 for(const [source,from,to] of [['__别走__',1,3],['# 标题 #\n\n后文',1,3],['首句\r\n\r\n尾声',1,3],['甲&#32;乙',1,4]]){
  const f=select(source,from,to),before=f.doc.toJSON();
  assert.throws(()=>rangeOf(f),unmappable);
  assert.deepEqual(f.doc.toJSON(),before);assert.equal(f.opened.serialize(f.doc),source);
 }
});

test('selection boundaries cannot split an emoji surrogate pair',()=>{
 for(const [from,to]of [[2,3],[3,4],[1,3]])assert.throws(()=>rangeOf(select('甲😀乙',from,to)),unmappable);
 assert.deepEqual(rangeOf(select('甲😀乙',2,4)),{start:1,length:1,quote:'😀',text:'甲😀乙'});
});

test('empty and read-only selections return null and composition remains unavailable',()=>{
 const f=select('甲😀乙',2,2);
 assert.equal(rangeOf(f),null);
 assert.equal(selectedMarkdownRange(openMarkdown('<script>不能编辑</script>',schema),null,null),null);
 assert.throws(()=>rangeOf(f,{composing:true}),unmappable);
 assert.throws(()=>rangeOf(select('甲😀乙',2,4),{composing:true}),unmappable);
});

test('selecting the complete document maps all original Markdown, while a partial structural selection rejects',()=>{
 const source='# 标题\n\n正文。\n',opened=openMarkdown(source,schema);
 assert.deepEqual(selectedMarkdownRange(opened,opened.doc,new AllSelection(opened.doc)),{start:0,length:10,quote:source,text:source});
 assert.throws(()=>selectedMarkdownRange(opened,opened.doc,NodeSelection.create(opened.doc,0)),unmappable);
 for(const selection of [{from:-1,to:2},{from:1,to:1000},{from:2.5,to:3},{from:4,to:1}])assert.throws(()=>selectedMarkdownRange(opened,opened.doc,selection),unmappable);
});
