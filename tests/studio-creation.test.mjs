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
 globalThis.document={createElement:tag=>new Element(tag),createTextNode:text=>text,body:new Element('body')};globalThis.setInterval=fn=>{tick=fn;return 1;};globalThis.clearInterval=()=>{};
 t.after(()=>Object.assign(globalThis,old));
 const root=new Element('main');for(const id of ['assistant-main-toolbar','studio-assistant-content']){const e=new Element('div');e.setAttribute('id',id);root.append(e);}
 let current={planId:'plan-a',version:1,title:'First shown scope',instruction:'A',generationTargetIds:['1-script'],generationScopeIds:['1-script'],targets:[{id:'1-script',name:'Script',objectId:'script-a',branchId:'main',role:'script',dependsOn:[],needs:[],output:true,currentHead:null}],issues:[]};const calls=[],messages=[],saved=new Map();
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

test('the main creation button offers the projected call count when every affected target already has a binding',async t=>{
 const s=setup(t),target=(id,role,dependsOn=[])=>({id,role,objectId:id,branchId:'main',name:id,dependsOn,needs:[],binding:{origin:'automatic'},revision:{versionName:'Existing result'},affected:true,output:role==='script'});
 s.setPlan({generationTargetIds:['outline','script'],generationScopeIds:['outline','script'],targets:[target('outline','outline'),target('script','script',['outline'])]});
 await s.creation.mount(s.view);await s.nodes.get('creation-run').onclick();assert.equal(s.nodes.get('creation-run-dialog')?.open,true);assert.equal(s.nodes.get('creation-max-calls').attributes.value,'2');await s.nodes.get('creation-run-confirm').onclick();assert.equal(s.calls[0].input.maxCalls,2);assert.equal(Object.hasOwn(s.calls[0].input,'targetIds'),false);
});

test('default call count uses generation targets while backend scope may retain a human repair root',async t=>{
 const s=setup(t),target=(id,role,dependsOn=[],origin='automatic')=>({id,role,objectId:id,branchId:'main',name:id,dependsOn,needs:[],binding:{origin},revision:{versionName:'Saved'},output:role==='script'});
 s.setPlan({generationTargetIds:['recheck','summary'],generationScopeIds:['script','recheck','summary'],targets:[{...target('script','script',[],'human'),operation:{kind:'repair'}},target('recheck','recheck',['script']),target('summary','summary',['script','recheck'])]});
 await s.creation.mount(s.view);await s.nodes.get('creation-run').onclick();assert.equal(s.nodes.get('creation-run-dialog')?.open,true);assert.equal(s.nodes.get('creation-max-calls').attributes.value,'2');await s.nodes.get('creation-run-confirm').onclick();assert.equal(s.calls[0].input.maxCalls,2);assert.equal(Object.hasOwn(s.calls[0].input,'targetIds'),false);
});

test('an exhausted old pool is labeled as history while the current pool remains active',async t=>{
 const s=setup(t);s.setPlan({usage:[{authorizationId:'old',used:2,maxCalls:2,current:false},{authorizationId:'new',used:1,maxCalls:4,current:true}],delivery:{ready:false,reason:'正在按本次范围推进'}});await s.creation.mount(s.view);
 const text=e=>[e.textContent??'',...(e.children??[]).map(c=>typeof c==='string'?c:text(c))].join(' '),visible=text(s.nodes.get('studio-creation-panel'));assert.match(visible,/历史调用 2 \/ 2/);assert.match(visible,/本次总调用 1 \/ 4/);assert.doesNotMatch(visible,/本次总调用 2 \/ 2/);
});

test('successful creation authorization replaces the older not-started notice',async t=>{
 const s=setup(t);s.messages.push('本次安排已保存，尚未启动生成。');await s.creation.mount(s.view);await s.nodes.get('creation-run').onclick();await s.nodes.get('creation-run-confirm').onclick();assert.doesNotMatch(s.messages.at(-1),/尚未启动/);assert.match(s.messages.at(-1),/明确委派/);
});
