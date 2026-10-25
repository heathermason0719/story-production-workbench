import test from 'node:test';
import assert from 'node:assert/strict';
import {newId} from '../src/contracts.mjs';
import {createStudioState,readStudioLocation,studioURL,readPreferences,writePreferences} from '../web/studio-state.js';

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
