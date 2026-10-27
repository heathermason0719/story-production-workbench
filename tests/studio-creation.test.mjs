import test from 'node:test';
import assert from 'node:assert/strict';
import {createStudioCreation} from '../web/studio-creation.js';
function setup(t){
 const nodes=new Map();let tick;
 class Element{
  constructor(tag){this.tagName=tag;this.children=[];this.value='';this.hidden=false;this.attributes={};}
  setAttribute(k,v){this.attributes[k]=v;if(k==='id'){this.id=v;nodes.set(v,this);}if(k==='value')this.value=v;}
  append(...c){this.children.push(...c);}prepend(...c){this.children.unshift(...c);}replaceChildren(...c){this.children=c;}
  querySelector(s){return nodes.get(s.slice(1));}showModal(){this.open=true;}close(){this.open=false;}remove(){}scrollIntoView(){}
 }
 const old={document:globalThis.document,setInterval:globalThis.setInterval,clearInterval:globalThis.clearInterval};
 globalThis.document={createElement:tag=>new Element(tag),body:new Element('body')};globalThis.setInterval=fn=>{tick=fn;return 1;};globalThis.clearInterval=()=>{};
 t.after(()=>Object.assign(globalThis,old));
 const root=new Element('main');for(const id of ['assistant-main-toolbar','studio-assistant-content']){const e=new Element('div');e.setAttribute('id',id);root.append(e);}
 let current={planId:'plan-a',version:1,title:'First shown scope',instruction:'A',targets:[{id:'1-script',name:'Script',objectId:'script-a',branchId:'main',role:'script',dependsOn:[],needs:[],output:true,currentHead:null}],issues:[]};const calls=[],messages=[],saved=new Map();
 const client={get:k=>saved.get(k),put:(k,v)=>saved.set(k,v),uid:()=> 'request-a',invoke:async(method,p)=>{if(method==='listCreationPlans')return [{planId:current.planId,title:current.title}];if(method==='readCreationPlan')return structuredClone(current);throw Error(method);},operation:async(k,method,p)=>{calls.push({method,input:p});return {};}};
 const creation=createStudioCreation({root,client,editor:{flush:async()=>{}},notify:m=>messages.push(m),getConfiguration:()=>({accountId:'main',model:'fixture',reasoningEffort:'medium'}),openResult:async()=>{}});
 t.after(()=>creation.clear());
 return {creation,nodes,calls,messages,setPending:(name,request)=>saved.set('request/'+name,request),tick:()=>tick(),setPlan:p=>{current={...current,...p};},view:{position:{projectId:'project-a',objectId:'basis-a'},catalog:{actions:['read','edit','createWriting','executeAgent','controlAgent']}}};
}
const settle=()=>new Promise(resolve=>setImmediate(resolve));
test('unchanged background creation refresh preserves live buttons and keyboard focus targets',async t=>{
 const s=setup(t);await s.creation.mount(s.view);await s.nodes.get('creation-toggle').onclick();const before=s.nodes.get('creation-run');await s.tick();await settle();assert.equal(s.nodes.get('creation-run'),before);
});
test('an open creation authorization submits the displayed plan version rather than a refreshed scope',async t=>{
 const s=setup(t);await s.creation.mount(s.view);await s.nodes.get('creation-toggle').onclick();await s.nodes.get('creation-run').onclick();assert.equal(s.nodes.get('creation-run-dialog').open,true);s.setPlan({version:2,title:'A different scope'});await s.tick();await settle();await s.nodes.get('creation-run-confirm').onclick();assert.equal(s.calls[0].input.expectedPlanVersion,1);assert.equal(s.calls[0].input.planId,'plan-a');
});
test('leaving a project makes a previously opened creation authorization inert',async t=>{
 const s=setup(t);await s.creation.mount(s.view);await s.nodes.get('creation-run').onclick();s.creation.clear();await s.nodes.get('creation-run-confirm').onclick();assert.equal(s.calls.length,0);
});

test('a changed creation refresh cannot replace the pressed target before pointer release and click',async t=>{const s=setup(t);await s.creation.mount(s.view);await s.nodes.get('creation-toggle').onclick();const old=s.nodes.get('creation-run'),panel=s.nodes.get('studio-creation-panel');panel.onpointerdown();s.setPlan({version:2,title:'Updated progress'});await s.tick();await settle();assert.equal(s.nodes.get('creation-run'),old);panel.onpointerup();await new Promise(r=>setTimeout(r,5));assert.notEqual(s.nodes.get('creation-run'),old);});

test('a partial request becomes visible even when the saved plan list has not changed',async t=>{const s=setup(t);await s.creation.mount(s.view);await s.nodes.get('creation-toggle').onclick();assert.equal(s.nodes.has('creation-retry-organizeCreation'),false);s.setPending('creation-organize/project-a',{method:'organizeCreation',input:{projectId:'project-a',commandId:'original-request',title:'Partially created plan'}});await s.tick();await settle();assert.equal(s.nodes.has('creation-retry-organizeCreation'),true);});
