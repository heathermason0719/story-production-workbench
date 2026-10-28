import test from 'node:test';
import assert from 'node:assert/strict';
import {newId} from '../src/contracts.mjs';
import {groupCreationDocuments,createStudioState,createStudioTransition,readStudioLocation,studioURL,readPreferences,writePreferences} from '../web/studio-state.js';

test('studio ignores late content and errors after changing work, including A to B to A',async()=>{
  const pending=[],updates=[];
  const state=createStudioState(position=>new Promise((resolve,reject)=>pending.push({position,resolve,reject})),s=>updates.push(s));
  const a={projectId:newId(),objectId:newId()},b={projectId:newId(),objectId:newId()};
  const first=state.navigate(a),second=state.navigate(b),third=state.navigate(a);
  assert.equal(state.current.view,null);
  pending[2].resolve({position:a,text:'current A'});await third;
  pending[1].reject(Error('late B'));await second;
  pending[0].resolve({position:a,text:'old A'});await first;
  assert.equal(state.current.view.text,'current A');assert.equal(state.current.status,'ready');
  assert.equal(updates.filter(s=>s.status==='ready').length,1);
});

test('studio location round trips exact direction and revision without a head fallback',()=>{
  const position={projectId:newId(),episode:'all',objectId:newId(),revisionId:newId(),directionId:newId(),panel:'script'};
  assert.deepEqual(readStudioLocation(studioURL(position).split('?')[1]),position);
  assert.throws(()=>readStudioLocation('?project='+position.projectId+'&revision='+newId()),/NAV_TARGET_REQUIRED/);
  assert.throws(()=>readStudioLocation('?panel=script&panel=overview'),/NAV_INVALID_LOCATION/);
  assert.throws(()=>readStudioLocation('?project=bad'),/NAV_INVALID_LOCATION/);
});

test('studio preferences store identity and layout only and cannot leak between members',()=>{
  const values=new Map(),storage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)};
  const a=newId(),b=newId(),position={projectId:newId(),panel:'script',revisionId:null,objectId:newId()};
  writePreferences(storage,a,{theme:'dark',treeWidth:280,agentWidth:380,last:position,text:'private draft',treeHidden:true});
  assert.equal(readPreferences(storage,a).theme,'dark');assert.equal(readPreferences(storage,a).text,undefined);
  assert.equal(readPreferences(storage,b).theme,'light');assert.equal(readPreferences(storage,b).last,null);
  values.set('studio:v1:'+a,'{"treeWidth":-900,"agentWidth":99999,"theme":"bogus"}');
  assert.equal(readPreferences(storage,a).treeWidth,240);assert.equal(readPreferences(storage,a).agentWidth,400);
});

test('a failed draft flush leaves the current route and content untouched',async()=>{
  const kept={route:'document-a',text:'unsent human text'},errors=[];
  const transition=createStudioTransition(async()=>{throw Error('save failed');},e=>errors.push(e.message));
  assert.equal(await transition.run(()=>{kept.route='document-b';kept.text='other';}),false);
  assert.deepEqual(kept,{route:'document-a',text:'unsent human text'});assert.deepEqual(errors,['save failed']);
});

test('only the latest navigation can commit after delayed flush and session reentry',async()=>{
  const pending=[],commits=[],transition=createStudioTransition(()=>new Promise(resolve=>pending.push(resolve)));
  const a=transition.run(()=>commits.push('a')),b=transition.run(()=>commits.push('b'));
  pending[1]();await b;pending[0]();await a;assert.deepEqual(commits,['b']);
  const old=transition.run(()=>commits.push('expired member'));transition.invalidate();pending[2]();await old;assert.deepEqual(commits,['b']);
});

test('process grouping uses exact plan target identity and keeps same-name human manuscripts and selected process accessible',()=>{
 const rows=[{objectId:'human',name:'有来源摘要'},{objectId:'generated',name:'普通名字'},{objectId:'output',name:'有来源摘要'}];
 const groups=groupCreationDocuments(rows,[{planId:'p',targets:[{objectId:'generated',operation:{kind:'summary'},output:false},{objectId:'output',operation:{kind:'repair'},output:true}]}]);assert.deepEqual(groups.main.map(d=>d.objectId),['human','output']);assert.deepEqual(groups.process.map(d=>d.objectId),['generated']);
});

test('generated draft is grouped but reused human draft and another plan output remain in the main tree',()=>{const rows=['draft','human','shared'].map(objectId=>({objectId,name:'同名剧本'}));const p={targets:[{objectId:'draft',role:'draft',output:false},{objectId:'human',role:'draft',output:false,binding:{origin:'human'}},{objectId:'shared',role:'draft',output:false}]};const g=groupCreationDocuments(rows,[p,{targets:[{objectId:'shared',role:'script',output:true}]}]);assert.deepEqual(g.main.map(d=>d.objectId),['human','shared']);assert.deepEqual(g.process.map(d=>d.objectId),['draft']);});

test('same-project navigation keeps the committed view through loading and failure, but never across projects',async()=>{
 const projectId=newId(),a={projectId,objectId:newId()},b={projectId,objectId:newId()},other={projectId:newId(),objectId:newId()},pending=[];const state=createStudioState(p=>new Promise((resolve,reject)=>pending.push({p,resolve,reject})));let task=state.navigate(a);pending[0].resolve({position:a,text:'kept A'});await task;const original=state.current.view;task=state.navigate(b);assert.equal(state.current.view,original);pending[1].reject(Error('temporary unavailable'));await task;assert.equal(state.current.status,'error');assert.equal(state.current.view,original);task=state.navigate(other);assert.equal(state.current.view,null);pending[2].resolve({position:other,text:'other'});await task;assert.equal(state.current.view.text,'other');
});
