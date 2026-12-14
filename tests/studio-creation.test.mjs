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
 const old={document:globalThis.document,setTimeout:globalThis.setTimeout,clearTimeout:globalThis.clearTimeout};
 globalThis.document={createElement:tag=>new Element(tag),createTextNode:text=>text,body:new Element('body')};
 const timer=Symbol('refresh');
 globalThis.setTimeout=(fn,ms,...args)=>{if(ms!==2000)return old.setTimeout(fn,ms,...args);tick=fn;return timer;};
 globalThis.clearTimeout=id=>{if(id===timer)tick=null;else old.clearTimeout(id);};
 t.after(()=>Object.assign(globalThis,old));
 const root=new Element('main');for(const id of ['assistant-main-toolbar','studio-assistant-content']){const e=new Element('div');e.setAttribute('id',id);root.append(e);}
 let current={planId:'plan-a',version:1,title:'First shown scope',instruction:'A',generationTargetIds:['1-script'],generationScopeIds:['1-script'],targets:[{id:'1-script',name:'Script',objectId:'script-a',branchId:'main',role:'script',dependsOn:[],needs:[],output:true,currentHead:null}],issues:[]};const calls=[],messages=[],openings=[],saved=new Map();
 const client={get:k=>saved.get(k),put:(k,v)=>saved.set(k,v),uid:()=> 'request-a',invoke:async(method,p)=>{if(method==='listCreationPlans')return [{planId:current.planId,title:current.title}];if(method==='readCreationPlan')return structuredClone(current);throw Error(method);},operation:async(k,method,p)=>{calls.push({method,input:p});return {};}};
 const creation=createStudioCreation({root,client,editor:{flush:async()=>{}},notify:m=>messages.push(m),getConfiguration:()=>({accountId:'main',model:'fixture',reasoningEffort:'medium'}),openResult:async ref=>openings.push(ref)});
 t.after(()=>creation.clear());
 return {creation,nodes,calls,messages,openings,client,setPending:(name,request)=>saved.set('request/'+name,request),scheduled:()=>!!tick,tick:()=>{const due=tick;tick=null;return due();},setPlan:p=>{current={...current,...p};},view:{position:{projectId:'project-a',objectId:'basis-a'},catalog:{actions:['read','edit','createWriting','executeAgent','controlAgent']}}};
}
const settle=()=>new Promise(resolve=>setImmediate(resolve));
test('unchanged background creation refresh preserves live buttons and keyboard focus targets',async t=>{
 const s=setup(t);s.setPlan({delivery:{phase:'running'}});await s.creation.mount(s.view);await s.nodes.get('creation-toggle').onclick();const before=s.nodes.get('creation-run');await s.tick();await settle();assert.equal(s.nodes.get('creation-run'),before);
});
test('an open creation authorization submits the displayed plan version rather than a refreshed scope',async t=>{
 const s=setup(t);s.setPlan({delivery:{phase:'running'}});await s.creation.mount(s.view);await s.nodes.get('creation-toggle').onclick();await s.nodes.get('creation-run').onclick();assert.equal(s.nodes.get('creation-run-dialog').open,true);s.setPlan({version:2,title:'A different scope'});await s.tick();await settle();await s.nodes.get('creation-run-confirm').onclick();assert.equal(s.calls[0].input.expectedPlanVersion,1);assert.equal(s.calls[0].input.planId,'plan-a');
});
test('leaving a project makes a previously opened creation authorization inert',async t=>{
 const s=setup(t);await s.creation.mount(s.view);await s.nodes.get('creation-run').onclick();s.creation.clear();await s.nodes.get('creation-run-confirm').onclick();assert.equal(s.calls.length,0);
});

test('a changed creation refresh cannot replace the pressed target before pointer release and click',async t=>{const s=setup(t);s.setPlan({delivery:{phase:'running'}});await s.creation.mount(s.view);await s.nodes.get('creation-toggle').onclick();const old=s.nodes.get('creation-run'),panel=s.nodes.get('studio-creation-panel');panel.onpointerdown();s.setPlan({version:2,title:'Updated progress'});await s.tick();await settle();assert.equal(s.nodes.get('creation-run'),old);panel.onpointerup();await new Promise(r=>setTimeout(r,5));assert.notEqual(s.nodes.get('creation-run'),old);});

test('a partial request becomes visible even when the saved plan list has not changed',async t=>{const s=setup(t);s.setPlan({delivery:{phase:'running'}});await s.creation.mount(s.view);await s.nodes.get('creation-toggle').onclick();assert.equal(s.nodes.has('creation-retry-organizeCreation'),false);s.setPending('creation-organize/project-a',{method:'organizeCreation',input:{projectId:'project-a',commandId:'original-request',title:'Partially created plan'}});await s.tick();await settle();assert.equal(s.nodes.has('creation-retry-organizeCreation'),true);});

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
 const text=e=>[e.textContent??'',...(e.children??[]).map(c=>typeof c==='string'?c:text(c))].join(' '),visible=text(s.nodes.get('studio-creation-panel'));assert.match(visible,/历史已用次数 2 \/ 2/);assert.match(visible,/本次已用次数 1 \/ 4/);assert.doesNotMatch(visible,/本次已用次数 2 \/ 2/);
});

test('successful creation authorization replaces the older not-started notice',async t=>{
 const s=setup(t);s.messages.push('本次安排已保存，尚未启动生成。');await s.creation.mount(s.view);await s.nodes.get('creation-run').onclick();await s.nodes.get('creation-run-confirm').onclick();assert.doesNotMatch(s.messages.at(-1),/尚未启动/);assert.match(s.messages.at(-1),/写作已确认/);
});

const treeText=e=>[e?.textContent??'',...(e?.children??[]).map(c=>typeof c==='string'?c:treeText(c))].join(' ');
test('an unstarted arrangement puts a start action next to its goal and never offers empty results',async t=>{
 const s=setup(t);s.setPlan({delivery:{phase:'not_started',outputCount:1,readyOutputCount:0,reason:'安排已保存，尚未开始。'},targets:[{id:'1-script',name:'待写剧本',role:'script',objectId:'s',branchId:'main',dependsOn:[],needs:[],output:true,binding:{origin:'human'},revision:{content:{text:''}}},{id:'summary',name:'摘要',role:'summary',objectId:'sum',branchId:'main',dependsOn:[],needs:[],operation:{kind:'summary'}}]});await s.creation.mount(s.view);
 const panel=s.nodes.get('studio-creation-panel'),start=s.nodes.get('creation-run'),targets=s.nodes.get('creation-targets');assert.ok(panel.children.indexOf(start)<panel.children.indexOf(targets));assert.match(treeText(start),/开始/);assert.match(treeText(panel),/尚未开始/);assert.equal(s.nodes.has('creation-read-1-script'),false);
 const row=targets.children[0];assert.equal(row.children.some(c=>c.id==='creation-attach-1-script'),false);assert.ok(row.children.some(c=>c.tagName==='details'));
});
test('new ideas and exact selected excerpts have different labeled source forms and cancellation writes nothing',async t=>{
 const s=setup(t);await s.creation.mount(s.view);await s.creation.captureSource({kind:'idea',text:''});assert.match(treeText(s.nodes.get('creation-source-dialog')),/写下.*想法/);assert.equal(s.nodes.get('creation-source-text').hidden,false);assert.match(treeText(s.nodes.get('creation-source-dialog')),/想法内容/);await s.nodes.get('creation-source-cancel').onclick();assert.equal(s.calls.length,0);
 s.client.invoke=async(method)=>{if(method==='previewCreationSource')return {text:'明确选中的原文',previewHash:'h'};throw Error(method);};await s.creation.captureSource({kind:'discussion',threadId:'t',turnId:'u',start:0,length:8});assert.equal(s.nodes.get('creation-source-text').hidden,true);assert.match(treeText(s.nodes.get('creation-source-dialog')),/选中.*讨论/);assert.match(treeText(s.nodes.get('creation-source-dialog')),/明确选中的原文/);await s.nodes.get('creation-source-cancel').onclick();assert.equal(s.calls.length,0);
});
test('whole-film arrangement labels inputs and reuses the selected outline without an empty episode selector',async t=>{
 const s=setup(t);s.client.invoke=async(method)=>{if(method==='listCreationPlans')return [];if(method==='listDocuments')return {episodes:[],documents:[{objectId:'basis-a'}]};if(method==='readDocument')return {document:{objectId:'basis-a',name:'现成人工大纲',purpose:'outline',episodeId:null},revisions:[{revisionId:'r',branchId:'main',versionName:'人工版'}]};throw Error(method);};s.view.document={state:{head:'r'}};await s.creation.mount(s.view);await s.nodes.get('creation-new').onclick();const dialog=s.nodes.get('creation-organize-dialog');assert.match(treeText(dialog),/安排名称/);assert.match(treeText(dialog),/整部短片/);assert.match(treeText(dialog),/保存.*不会.*开始/);assert.equal(s.nodes.has('creation-episodes'),false);const reuse=s.nodes.get('creation-reuse').children[0].children.at(-1);assert.equal(reuse.value,'0');assert.match(treeText(reuse),/重新写/);
});

test('confirmation shows an in-flight state then a persistent readable failure without leaking server codes',async t=>{
 const s=setup(t);let reject;s.client.operation=()=>new Promise((_,r)=>{reject=r;});await s.creation.mount(s.view);await s.nodes.get('creation-run').onclick();const work=s.nodes.get('creation-run-confirm').onclick();await settle();assert.equal(s.nodes.get('creation-run-confirm').disabled,true);assert.match(treeText(s.nodes.get('creation-run-dialog')),/正在提交/);reject(Object.assign(Error('CREATION_BINDING_CONFLICT'),{code:'CREATION_BINDING_CONFLICT'}));await work;assert.equal(s.nodes.get('creation-run-dialog').open,true);assert.equal(s.nodes.get('creation-run-confirm').disabled,false);assert.match(treeText(s.nodes.get('creation-run-dialog')),/已保留/);assert.doesNotMatch(treeText(s.nodes.get('creation-run-dialog')),/CREATION_BINDING_CONFLICT/);await s.nodes.get('creation-run-cancel').onclick();await s.nodes.get('creation-toggle').onclick();await settle();assert.match(treeText(s.nodes.get('studio-creation-panel')),/已保留/);assert.match(s.client.get('creation-error/request-a'),/已保留/);
});

test('reading a result during a slow progress refresh waits and opens the exact result instead of swallowing the click',async t=>{
 const s=setup(t);s.setPlan({targets:[{id:'1-script',name:'完整剧本',objectId:'script-a',branchId:'main',role:'script',output:true,dependsOn:[],needs:[],binding:{objectId:'script-a',revisionId:'exact-r',branchId:'main',origin:'automatic'},revision:{content:{text:'准确成果'}}}]});await s.creation.mount(s.view);const invoke=s.client.invoke;let release;s.client.invoke=(method,p)=>method==='listCreationPlans'?new Promise(resolve=>{release=async()=>resolve(await invoke(method,p));}):invoke(method,p);const refreshing=s.nodes.get('creation-refresh').onclick(),opening=s.nodes.get('creation-read-1-script').onclick();assert.equal(s.openings.length,0);await release();await refreshing;await opening;assert.equal(s.openings.length,1);assert.equal(s.openings[0].revisionId,'exact-r');
});

test('start opens its confirmation after a slow refresh but never after leaving that project',async t=>{
 for(const leave of [false,true]){const s=setup(t);await s.creation.mount(s.view);const invoke=s.client.invoke;let release;s.client.invoke=(method,p)=>method==='listCreationPlans'?new Promise(resolve=>{release=async()=>resolve(await invoke(method,p));}):invoke(method,p);const refreshing=s.nodes.get('creation-refresh').onclick(),opening=s.nodes.get('creation-run').onclick();if(leave)s.creation.clear();await release();await refreshing;await opening;assert.equal(s.nodes.get('creation-run-dialog')?.open,leave?undefined:true);assert.equal(s.calls.length,0);}
});

test('creation first frame reuses the fresh navigation projection without duplicating its plan reads',async t=>{const s=setup(t),shown={planId:'plan-a',version:1,title:'Already read with navigation',instruction:'A',generationTargetIds:[],targets:[],issues:[]};s.client.invoke=async method=>{throw Error('duplicate '+method);};await s.creation.mount({...s.view,creationPlans:[shown]});assert.match(treeText(s.nodes.get('studio-creation-panel')),/Already read with navigation/);});

test('authorization names the frozen account, model and actual pending manuscripts before consumption',async t=>{
 const s=setup(t);await s.creation.mount(s.view);await s.nodes.get('creation-run').onclick();const text=treeText(s.nodes.get('creation-run-dialog'));assert.match(text,/主账号.*fixture.*标准/);assert.match(text,/Script/);assert.match(text,/A/);assert.equal(s.calls.length,0);
});
test('trash blocked plan explains recovery and cannot open a generation confirmation',async t=>{
 const s=setup(t);s.setPlan({delivery:{phase:'blocked',trashedTargetIds:['1-script'],reason:'引用稿件在回收站'}});await s.creation.mount(s.view);assert.equal(s.nodes.get('creation-run').disabled,true);assert.match(treeText(s.nodes.get('studio-creation-panel')),/项目文件.*回收站/);await s.nodes.get('creation-run').onclick();assert.equal(s.nodes.has('creation-run-dialog'),false);assert.equal(s.calls.length,0);
});
test('empty idea preview gives a local corrective instruction without any request or misleading progress failure',async t=>{
 const s=setup(t);await s.creation.mount(s.view);s.client.invoke=async()=>{assert.fail('blank ideas must not reach API');};await s.creation.captureSource({kind:'idea',text:''});await s.nodes.get('creation-source-preview-button').onclick();assert.match(treeText(s.nodes.get('creation-source-dialog')),/先写.*想法/);assert.doesNotMatch(treeText(s.nodes.get('creation-source-dialog')),/查看写作进度/);assert.equal(s.nodes.get('creation-source-confirm').disabled,true);assert.equal(s.messages.length,0);
});
test('loading references gives immediate feedback and empty arrangement goal stays in the form',async t=>{
 const s=setup(t);await s.creation.mount(s.view);let release;s.client.invoke=async method=>{if(method==='listDocuments')return new Promise(r=>release=()=>r({episodes:[],documents:[{objectId:'basis-a'}]}));if(method==='readDocument')return {document:{objectId:'basis-a',name:'已保存大纲',purpose:'outline',episodeId:null},revisions:[{revisionId:'r',branchId:'main'}]};throw Error(method);};const opening=s.nodes.get('creation-new').onclick();await settle();assert.match(s.messages.at(-1),/正在读取.*参考稿/);release();await opening;s.nodes.get('creation-basis').value='0';await s.nodes.get('creation-organize-save').onclick();assert.match(treeText(s.nodes.get('creation-organize-dialog')),/先.*想写成什么/);assert.equal(s.calls.length,0);
});

test('invalid generation limit stays local and does not submit a paid task',async t=>{
 const s=setup(t);await s.creation.mount(s.view);await s.nodes.get('creation-run').onclick();for(const value of ['', '0', '1.5', '1001']){s.nodes.get('creation-max-calls').value=value;await s.nodes.get('creation-run-confirm').onclick();assert.match(treeText(s.nodes.get('creation-run-dialog')),/1.*1000.*整数/);assert.equal(s.calls.length,0);}
});
test('continue after human repair describes only generated successors, keeping the selected human manuscript out of the rewrite list',async t=>{
 const s=setup(t),target=(id,dependsOn=[])=>({id,role:id==='script'?'script':'summary',objectId:id,branchId:'main',name:id,dependsOn,needs:[],binding:{origin:'human'},revision:{versionName:'人工稿'},output:id==='script'});s.setPlan({targets:[{...target('script'),operation:{kind:'repair'}},target('recheck',['script']),target('summary',['script','recheck'])]});await s.creation.mount(s.view);await s.nodes.get('creation-rewrite-script').onclick();assert.equal(s.nodes.get('creation-max-calls').value,'2');assert.doesNotMatch(treeText(s.nodes.get('creation-run-targets')),/script/);assert.match(treeText(s.nodes.get('creation-run-targets')),/recheck/);
});

test('completed creation primary action reads outputs without preparing a new generation',async t=>{
 const s=setup(t);s.setPlan({delivery:{phase:'complete'},targets:[{id:'one',name:'可读成果',objectId:'script-a',branchId:'main',role:'script',output:true,needs:[],binding:{objectId:'script-a',revisionId:'revision-a',branchId:'main',planId:'plan-a'},revision:{content:{text:'正文'}},currentHead:'revision-a'}]});await s.creation.mount(s.view);await s.nodes.get('creation-run').onclick();assert.equal(s.openings.length,1);assert.equal(s.calls.length,0);assert.equal(s.nodes.get('creation-run-dialog'),undefined);
});

test('an idle plan never polls and a running plan sleeps when collapsed or completed',async t=>{
 const s=setup(t);
 await s.creation.mount(s.view);
 const open=()=>s.nodes.get('creation-toggle').onclick();
 await open();assert.equal(s.scheduled(),false);
 await open();s.setPlan({delivery:{phase:'running'}});await open();assert(s.scheduled());
 s.creation.setVisible(false);assert.equal(s.scheduled(),false);
 s.creation.setVisible(true);await settle();assert(s.scheduled());
 await open();assert.equal(s.scheduled(),false);
 await open();s.setPlan({delivery:{phase:'complete'}});await s.tick();
 assert.equal(s.scheduled(),false);
});
