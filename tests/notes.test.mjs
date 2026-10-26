import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync,readdirSync,rmSync,renameSync,symlinkSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {createNoteStore} from '../src/note-files.mjs';
const parent=resolve('tmp/u2/notes');mkdirSync(parent,{recursive:true});
function fixture(t){const dir=mkdtempSync(join(parent,'unit-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const vault=join(dir,'Vault');mkdirSync(vault);return {dir,vault,store:createNoteStore(join(dir,'private')),actor:randomUUID(),project:{projectId:randomUUID(),name:'雨夜'}};}
function crashAt(fixture,patch,operation,input){const code=`import fs from 'node:fs';import {syncBuiltinESMExports} from 'node:module';${patch};syncBuiltinESMExports();const {createNoteStore}=await import('./src/note-files.mjs');createNoteStore(process.argv[1])[process.argv[3]](process.argv[2],JSON.parse(process.argv[4]));`;const r=spawnSync(process.execPath,['--input-type=module','-e',code,join(fixture.dir,'private'),fixture.actor,operation,JSON.stringify(input)],{encoding:'utf8'});assert.equal(r.status,77,r.stderr);}
test('first binding resumes after its root marker was written but confirmation was interrupted',t=>{
 const f=fixture(t);crashAt(f,`const original=fs.writeFileSync;fs.writeFileSync=(p,...args)=>{const r=original(p,...args);if(p.endsWith('/.workbench-notes.json'))process.exit(77);return r;}`,'bind',{path:f.vault,kind:'vault'});
 assert.equal(f.store.bind(f.actor,{path:f.vault,kind:'vault'}).available,true);assert.equal(f.store.save(f.actor,{commandId:randomUUID(),project:null,title:'重开记录',text:'继续'}).text,'继续');
});
test('first inspiration folder resumes after mkdir without adopting an unrelated folder',t=>{
 const f=fixture(t);f.store.bind(f.actor,{path:f.vault,kind:'vault'});const input={commandId:randomUUID(),project:null,title:'灵感',text:'不要丢'};
 crashAt(f,`const original=fs.mkdirSync;fs.mkdirSync=(p,...args)=>{const r=original(p,...args);if(p.endsWith('/随手灵感'))process.exit(77);return r;}`,'save',input);
 const n=f.store.save(f.actor,input);assert.equal(n.text,'不要丢');assert.equal(f.store.list(f.actor,null).length,1);
 const unrelated=fixture(t);unrelated.store.bind(unrelated.actor,{path:unrelated.vault,kind:'vault'});const existing=join(unrelated.vault,'工作台笔记','随手灵感');mkdirSync(existing);writeFileSync(join(existing,'自己的记录.md'),'不接管');
 assert.throws(()=>unrelated.store.save(unrelated.actor,input),{code:'NOTES_FOLDER_CONFLICT'});assert.equal(readFileSync(join(existing,'自己的记录.md'),'utf8'),'不接管');
});
test('a pending file write follows an explicitly relocated matching root before recovery',t=>{
 const f=fixture(t);f.store.bind(f.actor,{path:f.vault,kind:'vault'});const input={commandId:randomUUID(),project:null,title:'移动后继续',text:'原请求文字'};
 crashAt(f,`const original=fs.renameSync;fs.renameSync=(a,b)=>{const r=original(a,b);if(b.endsWith('.pending.json'))process.exit(77);return r;}`,'save',input);
 const moved=join(f.dir,'moved');renameSync(join(f.vault,'工作台笔记'),moved);assert.equal(f.store.bind(f.actor,{path:moved,kind:'root'}).available,true);const n=f.store.save(f.actor,input);assert.equal(n.text,input.text);assert.ok(n.filePath.startsWith(moved+'/'));
});
test('notes keep projects and inspiration in readable folders, reopen exact Markdown, and replay without duplicate files',t=>{
 const {dir,vault,actor,project,store}=fixture(t);assert.equal(store.status(actor).configured,false);assert.deepEqual(readdirSync(vault),[]);
 store.bind(actor,{path:vault,kind:'vault'});const input={commandId:randomUUID(),project,title:'重逢',text:'甲：第一句\n乙：第二句\n\n\n收场\n'};
 const a=store.save(actor,input);assert.equal(a.text,input.text);assert.match(a.filePath,/工作台笔记\/雨夜\/重逢\.md$/);assert.equal(store.save(actor,input).id,a.id);
 const b=store.save(actor,{...input,commandId:randomUUID()});assert.match(b.filePath,/重逢（2）\.md$/);
 const idea=store.save(actor,{...input,commandId:randomUUID(),project:null});assert.match(idea.filePath,/工作台笔记\/随手灵感\/重逢\.md$/);
 const reopened=createNoteStore(join(dir,'private'));assert.equal(reopened.list(actor,project.projectId).length,2);assert.equal(reopened.list(actor,null).length,1);assert.equal(reopened.read(actor,a.id).text,input.text);
 const bytes=readFileSync(a.filePath);reopened.read(actor,a.id);reopened.list(actor,project.projectId);assert.deepEqual(readFileSync(a.filePath),bytes);
 const changed=reopened.save(actor,{...input,commandId:randomUUID(),id:a.id,expected:a.revision,project:{...project,name:'改名后的项目'},title:'新版标题',text:'改一句\n其余不动'});assert.equal(changed.filePath,a.filePath);assert.equal(changed.title,'新版标题');
});
test('external edits and unknown frontmatter survive; stale save cannot overwrite or replay as a new save',t=>{
 const {vault,actor,project,store}=fixture(t);store.bind(actor,{path:vault,kind:'vault'});const n=store.save(actor,{commandId:randomUUID(),project,title:'记录',text:'原文'});
 writeFileSync(n.filePath,readFileSync(n.filePath,'utf8').replace('---\n\n','tags: [灵感, 人物]\n---\n\n').replace('原文','外部新文'));
 const external=readFileSync(n.filePath);assert.throws(()=>store.save(actor,{commandId:randomUUID(),project,id:n.id,expected:n.revision,title:'记录',text:'旧窗口'}),{code:'NOTE_CONFLICT'});assert.deepEqual(readFileSync(n.filePath),external);
 const fresh=store.read(actor,n.id);assert.equal(fresh.text,'外部新文');const updated=store.save(actor,{commandId:randomUUID(),project,id:n.id,expected:fresh.revision,title:'记录',text:'核对后写作'});assert.match(readFileSync(updated.filePath,'utf8'),/tags: \[灵感, 人物\]/);
});
test('member binding, symlinks, collisions and missing locations never adopt or overwrite unrelated files',t=>{
 const {dir,vault,actor,project,store}=fixture(t);store.bind(actor,{path:vault,kind:'vault'});assert.throws(()=>store.bind(randomUUID(),{path:vault,kind:'vault'}),{code:'NOTES_LOCATION_OWNED'});
 const n=store.save(actor,{commandId:randomUUID(),project,title:'../外面',text:'本机文字'});assert.ok(n.filePath.startsWith(join(vault,'工作台笔记')+'/'));assert.throws(()=>store.read(randomUUID(),n.id));
 const moved=n.filePath+'.moved.md';renameSync(n.filePath,moved);symlinkSync(moved,n.filePath);assert.throws(()=>store.read(actor,n.id),{code:'NOTE_FILE_UNAVAILABLE'});
 renameSync(join(vault,'工作台笔记'),join(dir,'moved'));assert.equal(store.status(actor).available,false);assert.throws(()=>store.bind(actor,{path:vault,kind:'vault'}),{code:'NOTES_RELOCATE_REQUIRED'});assert.deepEqual(readdirSync(vault),[]);
 store.bind(actor,{path:join(dir,'moved'),kind:'root'});assert.equal(store.status(actor).available,true);
});
test('a crash after Markdown replacement recovers metadata once and a lost receipt notices later external edits',t=>{
 const {dir,vault,actor,project,store}=fixture(t);store.bind(actor,{path:vault,kind:'vault'});const input={commandId:randomUUID(),project,title:'恢复',text:'文件已保存，收据尚未返回'};
 const code=`import fs from 'node:fs';import {syncBuiltinESMExports} from 'node:module';const original=fs.renameSync;fs.renameSync=(a,b)=>{if(b===process.argv[1]+'/'+process.argv[2]+'.json'&&fs.existsSync(process.argv[1]+'/'+process.argv[2]+'.pending.json'))process.exit(77);return original(a,b);};syncBuiltinESMExports();const {createNoteStore}=await import('./src/note-files.mjs');createNoteStore(process.argv[1]).save(process.argv[2],JSON.parse(process.argv[3]));`;
 const child=spawnSync(process.execPath,['--input-type=module','-e',code,join(dir,'private'),actor,JSON.stringify(input)],{encoding:'utf8'});assert.equal(child.status,77,child.stderr);
 const restarted=createNoteStore(join(dir,'private')),n=restarted.save(actor,input);assert.equal(n.replayed,true);assert.equal(n.text,input.text);assert.equal(restarted.list(actor,project.projectId).length,1);assert.equal(readdirSync(join(dir,'private')).filter(n=>n.includes('pending')).length,0);
 writeFileSync(n.filePath,readFileSync(n.filePath,'utf8').replace(input.text,'Obsidian 后来修改'));const replay=restarted.save(actor,input);assert.equal(replay.changedAfterSave,true);assert.equal(replay.text,'Obsidian 后来修改');
});
