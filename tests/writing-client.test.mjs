import test from 'node:test';
import assert from 'node:assert/strict';
import {createWritingClient,createDraftController,createMaterialSelection} from '../web/writing-client.js';

const memory=()=>{const values=new Map();return {values,getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};};
const view=(projectId='project-a',objectId='document-a',branchId='main')=>({project:{projectId},document:{objectId},branch:{branchId},directions:[{branchId,head:'revision-1',draft:null}],revisions:[{revisionId:'revision-1',content:{text:'saved text'}}]});

test('lost retain reply replays original command and input across remount, isolated by actor',async()=>{
  const storage=memory(),calls=[];
  const invoke=async(method,input)=>{calls.push({method,input});if(calls.length===1)throw Object.assign(Error('lost reply'),{network:true});return {revisionId:'revision-2'};};
  const a=createWritingClient({actorId:'actor-a',storage,invoke});
  await assert.rejects(a.operation('retain/draft/project-a/document-a/main','retainVersion',{commandId:'original',expectedDraftVersion:3}),/lost reply/);
  const b=createWritingClient({actorId:'actor-b',storage,invoke});assert.equal(b.get('request/retain/draft/project-a/document-a/main'),null);
  const remount=createWritingClient({actorId:'actor-a',storage,invoke});
  await remount.operation('retain/draft/project-a/document-a/main','retainVersion',{commandId:'different',expectedDraftVersion:9});
  assert.deepEqual(calls[1],{method:'retainVersion',input:{commandId:'original',expectedDraftVersion:3}});
  assert.equal(remount.get('request/retain/draft/project-a/document-a/main'),null);
});

test('draft buffer shares the existing actor project object direction key and failed navigation preserves text',async()=>{
  const storage=memory(),client=createWritingClient({actorId:'actor-a',storage,invoke:async()=>{throw Object.assign(Error('offline'),{network:true});}});
  const draft=createDraftController({client});draft.open(view(),'main');draft.edit('unsent human text');
  assert.equal(JSON.parse(storage.values.get('writing/v1/actor-a/draft/project-a/document-a/main')).text,'unsent human text');
  await assert.rejects(draft.flush(),/offline/);assert.equal(draft.current.text,'unsent human text');assert.equal(draft.current.dirty,true);
  const restored=createDraftController({client});restored.open(view(),'main');assert.equal(restored.current.text,'unsent human text');
  const other=createDraftController({client});other.open(view('project-b'),'main');assert.equal(other.current.text,'saved text');
});

test('late save completion cannot replace a new object or clear later human edits',async()=>{
  let resolve;const client=createWritingClient({actorId:'actor-a',storage:memory(),invoke:()=>new Promise(r=>{resolve=r;})});
  const draft=createDraftController({client});draft.open(view(),'main');draft.edit('old object edit');const saving=draft.save();
  draft.open(view('project-b','document-b'),'main');draft.edit('new object edit');resolve({baseRevisionId:'revision-1',version:1});await saving;
  assert.equal(draft.current.text,'new object edit');assert.equal(draft.current.objectId,'document-b');assert.equal(draft.current.dirty,true);
  assert.equal(client.get('draft/project-b/document-b/main').text,'new object edit');
});

test('an uncertain draft request is reconciled before sending newer text',async()=>{
  const calls=[];const client=createWritingClient({actorId:'actor-a',storage:memory(),invoke:async(method,input)=>{calls.push(input);if(calls.length===1)throw Object.assign(Error('lost'),{network:true});return {baseRevisionId:'revision-1',version:calls.length-1};}});
  const draft=createDraftController({client});draft.open(view(),'main');draft.edit('first edit');await assert.rejects(draft.save(),/lost/);draft.edit('second edit');await draft.save();
  assert.equal(calls.length,3);assert.equal(calls[1].commandId,calls[0].commandId);assert.equal(calls[1].text,'first edit');assert.equal(calls[2].text,'second edit');assert.equal(calls[2].expectedDraftVersion,1);
  assert.equal(draft.current.dirty,false);
});

test('explicit material revisions and exclusions survive catalog changes and remounts',()=>{
  const client=createWritingClient({actorId:'actor-a',storage:memory(),invoke:async()=>{}}),first=createMaterialSelection(client,'materials/project-a/document-a');
  first.choose('reference-a','old-revision',true);first.choose('document-a','revision-1',false);
  const remount=createMaterialSelection(client,'materials/project-a/document-a');
  const rows=remount.rows([{document:{objectId:'reference-a'},revisions:[{revisionId:'new-revision'},{revisionId:'old-revision'}],state:{head:'new-revision'}},{document:{objectId:'document-a'},revisions:[{revisionId:'revision-1'}],state:{head:'revision-1'}}]);
  assert.equal(rows[0].revisionId,'old-revision');assert.equal(rows[1].selected,false);
  assert.deepEqual(remount.selected(),[{documentId:'reference-a',revisionId:'old-revision'}]);
});

test('an older client response cannot erase a newer pending request after session reentry',async()=>{
  const shared=memory(),pending=[];
  const invoke=(method,input)=>new Promise(resolve=>pending.push({input,resolve}));
  const old=createWritingClient({actorId:'actor-a',storage:shared,invoke}),fresh=createWritingClient({actorId:'actor-a',storage:shared,invoke});
  const first=old.operation('same-draft','saveDraft',{commandId:'original',text:'first'});
  const replay=fresh.operation('same-draft','saveDraft',{commandId:'ignored',text:'different'});
  pending[1].resolve({version:1});await replay;
  const second=fresh.operation('same-draft','saveDraft',{commandId:'new-command',text:'new manual text'});
  pending[0].resolve({version:1});await first;
  assert.equal(fresh.get('request/same-draft')?.input.commandId,'new-command');
  pending[2].resolve({version:2});await second;
});

test('leaving a clean draft does not manufacture a recovery buffer that shadows later server edits',()=>{
  const client=createWritingClient({actorId:'actor-a',storage:memory(),invoke:async()=>{}}),draft=createDraftController({client});
  draft.open(view(),'main');draft.clear();assert.equal(client.get('draft/project-a/document-a/main'),null);
});

test('a completed save preserves another surface newer unsent buffer',async()=>{
  let resolve;const client=createWritingClient({actorId:'actor-a',storage:memory(),invoke:()=>new Promise(r=>{resolve=r;})}),draft=createDraftController({client});
  draft.open(view(),'main');draft.edit('saved request');const save=draft.save();
  const newer={text:'other tab unsent text',baseRevisionId:'revision-1',expectedDraftVersion:0,scroll:10};client.put('draft/project-a/document-a/main',newer);
  resolve({baseRevisionId:'revision-1',version:1});await save;assert.deepEqual(client.get('draft/project-a/document-a/main'),newer);
});

test('source-only edits survive lost save and later choices without pairing old text with new sources',async()=>{
 const calls=[];const client=createWritingClient({actorId:'source-actor',storage:memory(),invoke:async(method,input)=>{calls.push(input);if(calls.length===1)throw Object.assign(Error('lost'),{network:true});return {baseRevisionId:'revision-1',version:calls.length-1};}});
 const draft=createDraftController({client});draft.open(view(),'main');draft.chooseInputs([{objectId:'source',revisionId:'A',role:'reference'}]);await assert.rejects(draft.save(),/lost/);draft.chooseInputs([{objectId:'source',revisionId:'B',role:'reference'}]);draft.edit('second text');await draft.save();
 assert.equal(calls[1].inputs[0].revisionId,'A');assert.equal(calls[1].text,'saved text');assert.equal(calls[1].commandId,calls[0].commandId);assert.equal(calls[2].inputs[0].revisionId,'B');assert.equal(calls[2].text,'second text');assert.equal(draft.current.dirty,false);
});
