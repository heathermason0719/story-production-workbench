import test from 'node:test';
import assert from 'node:assert/strict';
import {noteVisibleText,captureNoteSource} from '../src/note-source.mjs';
import {pickNoteLocation} from '../src/note-picker.mjs';
test('formatted repeated phrases select the exact displayed occurrence, not Markdown offsets',()=>{
 const turn={status:'completed',sequence:2,assistantText:'# 重逢\n\n**你好**，你好。\n\n> 留下 & 等待\n\n- 钥匙'};
 assert.equal(noteVisibleText(turn.assistantText),'重逢\n你好，你好。\n\n留下 & 等待\n\n\n钥匙\n\n');
 const p={start:6,end:8,text:'你好'},saved=captureNoteSource(turn,{turnId:'exact'},p);assert.equal(saved.text,'你好');assert.deepEqual(saved.source.range,{start:6,end:8});assert.equal(saved.source.excerpt,'你好');
 assert.throws(()=>captureNoteSource(turn,{}, {...p,text:'假的'}),{code:'NOTE_SELECTION_CHANGED'});assert.equal(captureNoteSource(turn,{},null).text,turn.assistantText);assert.throws(()=>captureNoteSource({...turn,status:'running'},{},null),{code:'NOTE_SOURCE_NOT_READY'});
});
test('native picker cancellation, unavailable OS and failed chooser do not return a writable selection',async()=>{
 assert.deepEqual(await pickNoteLocation({platform:'darwin',run:async()=>{throw {stderr:'User canceled. (-128)'};}}),{cancelled:true});
 await assert.rejects(pickNoteLocation({platform:'linux'}),{code:'NOTES_PICKER_UNAVAILABLE'});
 await assert.rejects(pickNoteLocation({platform:'darwin',run:async()=>{throw {killed:true};}}),{code:'NOTES_PICKER_TIMEOUT'});
 await assert.rejects(pickNoteLocation({platform:'darwin',run:async()=>({stdout:'relative/path'})}),{code:'NOTES_INVALID_LOCATION'});
 assert.deepEqual(await pickNoteLocation({platform:'darwin',run:async()=>({stdout:'/tmp/合成 Vault/\n'})}),{path:'/tmp/合成 Vault'});
});
