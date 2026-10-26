import test from 'node:test';
import assert from 'node:assert/strict';
import {getSchema} from '@tiptap/core';
import {EditorState} from '@tiptap/pm/state';
import {editorExtensions,openMarkdown} from '../web/editor-format.js';
const schema=getSchema(editorExtensions());
test('spaces and tabs survive serialization including whitespace around bold text',()=>{
 for(const value of ['  留白  ','\t留白\t'])for(const marks of [[],[schema.marks.bold.create()]]){
   const doc=schema.nodes.doc.create(null,schema.nodes.paragraph.create(null,schema.text(value,marks))),text=openMarkdown('',schema).serialize(doc),opened=openMarkdown(text,schema);
   assert.equal(opened.editable,true);assert.equal(opened.doc.textContent,value);if(marks.length)assert.ok(opened.doc.firstChild.content.content.some(n=>n.marks.some(m=>m.type.name==='bold')));
 }
});
function replace(open,from,to,text){return EditorState.create({doc:open.doc}).tr.insertText(text,from,to).doc;}
function lines(doc){return doc.textBetween(0,doc.content.size,'\n\n','\n');}

test('editing one dialogue preserves other lines and consecutive empty lines',()=>{
 const source='甲：门开了。\n乙：等一下。\n丙：我在这里。\n\n\n下一场。';
 const open=openMarkdown(source,schema);assert.equal(open.editable,true);
 assert.equal(open.doc.firstChild.child(1).type.name,'hardBreak');
 const changed=replace(open,3,7,'门关了。');
 assert.equal(open.serialize(changed),'甲：门关了。\n乙：等一下。\n丙：我在这里。\n\n\n下一场。');
 assert.equal(open.serialize(open.doc),source);
});
test('formatting one paragraph retains surrounding text and blank lines after reopen',()=>{
 const source='\n开场\n\n\n甲：你好。\n乙：你好。\n\n尾声\n\n',open=openMarkdown(source,schema);
 const state=EditorState.create({doc:open.doc}),tr=state.tr;let start;
 open.doc.descendants((node,pos)=>{if(node.isText&&node.text==='开场')start=pos;});
 tr.addMark(start,start+2,schema.marks.bold.create());
 const saved=open.serialize(tr.doc);assert.equal(saved,'\n**开场**\n\n\n甲：你好。\n乙：你好。\n\n尾声\n\n');
 const reopened=openMarkdown(saved,schema);assert.equal(reopened.editable,true);assert.equal(lines(reopened.doc),lines(tr.doc));
});
test('nested lists, heading, quote and marks survive editing and reopen',()=>{
 const open=openMarkdown('# 场景\n\n> **甲**：*回来*\n> ~~别走~~\n\n1. 门口\n   - 钥匙\n   - 雨伞\n2. 屋内',schema);
 assert.equal(open.editable,true);
 const changed=replace(open,1,3,'雨夜');const reopened=openMarkdown(open.serialize(changed),schema);
 assert.equal(reopened.editable,true);assert.deepEqual(reopened.doc.toJSON(),changed.toJSON());
});
test('unsupported image, table and HTML remain read only with the exact original',()=>{
 for(const source of ['![照片](https://example.invalid/a.png)','|甲|乙|\n|-|-|\n|一|二|','<script>alert(1)</script>']){const open=openMarkdown(source,schema);assert.equal(open.editable,false);assert.equal(open.text,source);}
});
test('editing before a list does not add a blank line at its trailing boundary',()=>{
 const source='开场\n\n1. 门口\n   - 钥匙\n2. 屋内\n\n> 尾声';const open=openMarkdown(source,schema);
 assert.equal(open.serialize(replace(open,1,3,'雨夜')),'雨夜\n\n1. 门口\n   - 钥匙\n2. 屋内\n\n> 尾声');
});
test('literal list and heading markers following dialogue breaks stay literal after editing',()=>{
 const source='甲：听我说\n\\# 这不是标题\n\\1. 这不是列表\n\\> 这不是引用';const open=openMarkdown(source,schema),changed=replace(open,1,2,'乙');
 assert.deepEqual(openMarkdown(open.serialize(changed),schema).doc.toJSON(),changed.toJSON());
});
