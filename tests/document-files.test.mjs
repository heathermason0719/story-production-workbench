import test from 'node:test';
import assert from 'node:assert/strict';
import {getSchema} from '@tiptap/core';
import JSZip from 'jszip';
import {editorExtensions,openMarkdown} from '../web/editor-format.js';
import {textToMarkdown,documentText,importDocumentFile,exportDocumentFile} from '../web/document-files.js';
const schema=getSchema(editorExtensions());
test('TXT import keeps literal format symbols, dialogue and consecutive empty lines',async()=>{
 const text='# 不是标题\n甲：你好。\n乙：你好。\n\n\n**不是粗体**\n';
 const imported=await importDocumentFile('对白.txt',new TextEncoder().encode(text).buffer);
 assert.equal(imported.editable,true);const doc=openMarkdown(imported.text,schema).doc;assert.equal(doc.firstChild.type.name,'paragraph');
 const result=await exportDocumentFile(imported.text,'txt','对白');assert.equal(await result.blob.text(),text);
});
test('Markdown import and export preserve the entire original, including unsupported content',async()=>{
 const text='![图片](photo.png)\r\n\r\n|甲|乙|\r\n|-|-|\r\n|一|二|';const imported=await importDocumentFile('原稿.md',new TextEncoder().encode(text).buffer);
 assert.equal(imported.editable,false);assert.equal(imported.text,text);assert.equal(await (await exportDocumentFile(imported.text,'md','原稿')).blob.text(),text);
 await assert.rejects(exportDocumentFile(text,'docx','原稿'),/Markdown 原文/);
 await assert.rejects(exportDocumentFile('---\n','docx','分隔线'),/分隔线或代码块/);
});
test('invalid encoding and file limits are rejected before an import can be committed',async()=>{
 await assert.rejects(importDocumentFile('旧文.txt',new Uint8Array([0xff,0xfe,0xa0]).buffer),/UTF-8/);
 await assert.rejects(importDocumentFile('超大.docx',new ArrayBuffer(8*1024*1024+1)),/8 MB/);
 await assert.rejects(importDocumentFile('正文.md',new TextEncoder().encode('字'.repeat(180000)).buffer),/正文太长/);
});
test('DOCX export is a real OOXML package with supported formatting and breaks',async()=>{
 const result=await exportDocumentFile('# 雨夜\n\n甲：**等一下**。\n乙：*我在*。\n\n\n> ~~别走~~\n\n1. 门口\n   - 钥匙\n2. 屋内','docx','雨夜');
 const zip=await JSZip.loadAsync(await result.blob.arrayBuffer()),xml=await zip.file('word/document.xml').async('string');
 assert.ok(zip.file('[Content_Types].xml'));assert.match(xml,/<w:pStyle w:val="Heading1"/);assert.match(xml,/<w:b\/>/);assert.match(xml,/<w:i\/>/);assert.match(xml,/<w:strike\/>/);assert.match(xml,/<w:br\/>/);assert.match(xml,/<w:numPr>/);
 assert.deepEqual([...xml.matchAll(/<w:t[^>]*>(.*?)<\/w:t>/g)].map(m=>m[1]),['雨夜','甲：','等一下','。','乙：','我在','。','别走','门口','钥匙','屋内']);
});
