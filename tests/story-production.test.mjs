import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {setup} from './p0b-support.mjs';
import {facts,contentBytes} from './p0d-support.mjs';
import {newId} from '../src/core.mjs';
import {createWorkspaceApplication} from '../src/workspace-application.mjs';
import {createWritingService} from '../src/writing-service.mjs';
import {controlledCreator} from '../src/controlled-creator.mjs';
import {createStudioProduction} from '../web/studio-production.js';

const parent=resolve('tmp/u2/sm/unit');mkdirSync(parent,{recursive:true});
const actions=['edit','organize','createWriting','controlAgent','executeAgent','approveRevision','adoptRevision'];
const executor={id:'codex-cli',version:'synthetic-story-production',model:'synthetic-story-production'};
async function fixture(t){
 const s=setup(t,parent),session=s.core.openReviewSession(s.projectId,s.members[0].actorId),calls=[],executions=[];
 const start=async({core,projectId,policy,binding,commandId})=>{
  const command=(type,payload,key=newId())=>({projectId,commandId:key,type,expectedVersion:null,payload}),host=core.controlledExecutionHost(policy),run=host.execute(command('createExecutionRun',{responsibility:'writing',binding,maxIterations:1,maxAttempts:1},commandId)),workerId='story-production-fixture';
  const lease=host.execute(command('claimExecutionWork',{workId:run.workId,workerId,leaseMs:60000}));host.submit(command('admitControlledSubmission',{attemptId:lease.attemptId,workerId}),lease.leaseKey,()=>({processId:process.pid}));
  const port=controlledCreator({core,projectId,policy,runId:run.runId,...lease,workerId,provenance:{executorId:executor.id,adapterVersion:'fixture/v1',cliVersion:executor.version,model:executor.model,sessionId:'synthetic-only'}}),context=await port.call({tool:'readContext',arguments:{}}),snapshot=core.query({projectId,type:'contextSnapshot',snapshotId:binding.snapshotId});
  executions.push({binding,snapshot});const text=snapshot.request.creation.targetId.endsWith('script')?'场景一：雨后的车站\n林晚：B 线已经找到写信人。\n林晚将信放在长椅上。':'B 线大纲：林晚已经知道写信人，决定在车站告别。';
  return {runId:run.runId,completion:port.call({tool:'submitCandidate',arguments:{requestId:context.requestId,output:{schema:'text/v1',text},sources:context.sources}})};
 };
 const writing=createWritingService({core:s.core,runtime:{executor},start}),app=createWorkspaceApplication({core:s.core,writingService:writing,reviewHost:()=>s.core}),entry={projectId:s.projectId,branchId:s.branch,actorId:s.members[0].actorId,session,members:s.members,actions},context=app.createContext({actorId:entry.actorId,entries:new Map([[s.projectId,entry]])});
 t.after(async()=>{await writing.close();app.close();});
 const call=(method,input={})=>{calls.push({method,input:structuredClone(input)});return app.invoke(context,{version:'workbench/writing/v1',method,input:{projectId:s.projectId,...input}});},human=(type,payload)=>s.core.executeHumanRevision(s.command(type,payload),session),story=(type,payload)=>human(type,{homeBranchId:s.branch,...payload}),route=(type,p={})=>s.core.queryForMember({projectId:s.projectId,type,homeBranchId:s.branch,...p},session);
 const objectId=s.core.execute(s.command('createDocument',{name:'车站剧本',purpose:'script',episodeId:null})).objectId,text='场景一：旧车站\n林晚：A 线仍不知道写信人。\n林晚将信收进口袋。',revision=s.revision(objectId,text),legacyPlanId=newId();
 human('saveCreationPlan',{planId:legacyPlanId,branchId:s.branch,expectedPlanVersion:0,title:'A 原有创作安排',instruction:'保留原稿准确交接',targets:[{id:'script',objectId,branchId:s.branch,episodeId:null,role:'script',dependsOn:[],output:true,instruction:'按原稿交接'}]});
 const legacyBinding=human('bindCreationResult',{planId:legacyPlanId,expectedPlanVersion:1,targetId:'script',revisionId:revision.revisionId,origin:'human',reason:'A 原稿用于制作',authorizationId:null,candidateId:null,replaces:null}),preview=await call('previewProduction',{sources:[{objectId,revisionId:revision.revisionId,planId:legacyPlanId,bindingId:legacyBinding.bindingId}]}),saved=await call('saveProduction',{commandId:newId(),previewHash:preview.previewHash,draft:preview.draft}),handoff=await call('readProduction',{handoffId:saved.handoffId});
 const a=route('storyRoute',{routeId:route('storyRoutes').routes[0].routeId}),b=story('forkStoryRoute',{routeId:a.routeId,expectedVersion:a.version,expectedToken:a.token,name:'B 雨后告别'});
 const manual=()=>{
  const choice=route('storyRoute',{routeId:b.routeId}).documents.find(d=>d.objectId===objectId),direction=story('ensureStoryDirection',{routeId:b.routeId,objectId,expectedDocumentVersion:choice.routeVersion}),workspace=s.core.queryForMember({projectId:s.projectId,type:'workspaceDocument',branchId:s.branch,objectId},session),draft=workspace.directions.find(d=>d.branchId===direction.branchId).draft;
  const saved=human('saveDraft',{homeBranchId:s.branch,branchId:direction.branchId,objectId,baseRevisionId:direction.revisionId,expectedDraftVersion:draft?.version??0,text:'场景一：新车站\n林晚：B 线已经知道真相。\n林晚把信递给姐姐。'}),retained=human('saveDraftVersion',{homeBranchId:s.branch,branchId:direction.branchId,objectId,expectedDraftVersion:saved.version,versionName:'B 人工定稿'}),planId=newId();
  story('linkStoryPlan',{routeId:b.routeId,planId,kind:'arrangement',threadId:null});human('saveCreationPlan',{planId,branchId:s.branch,expectedPlanVersion:0,title:'B 人工创作安排',instruction:'只交接 B 准确稿',targets:[{id:'script',objectId,branchId:direction.branchId,episodeId:null,role:'script',dependsOn:[],output:true,instruction:'保持 B 人工稿'}]});
  const binding=human('bindCreationResult',{planId,expectedPlanVersion:1,targetId:'script',revisionId:retained.revisionId,origin:'human',reason:'明确交接 B 人工稿',authorizationId:null,candidateId:null,replaces:null});return {...retained,branchId:direction.branchId,planId,binding};
 };
 return {...s,newRevision:s.revision,session,call,calls,entry,human,story,route,executions,objectId,text,revision,legacyPlanId,legacyBinding,handoff,a,b,manual};
}

test('route production catalog follows B exact manual selection and leaves the prior A handoff unchanged',async t=>{
 const s=await fixture(t),b=s.manual(),before=facts(join(s.root,s.projectId)),bytes=contentBytes(join(s.root,s.projectId)),catalog=await s.call('readProductionState',{routeId:s.b.routeId});
 assert.deepEqual(catalog.route,{routeId:s.b.routeId,name:'B 雨后告别',isDefault:false});
 const selected=catalog.sources.filter(r=>r.objectId===s.objectId&&r.currentHead);assert.deepEqual(selected.map(r=>r.revisionId),[b.revisionId]);assert.equal(selected[0].versionName,'B 人工定稿');assert.equal(selected[0].branchId,b.branchId);assert.deepEqual(selected[0].taskBindings.map(x=>[x.planId,x.bindingId,x.origin]),[[b.planId,b.binding.bindingId,'human']]);
 assert.ok(catalog.sources.some(r=>r.revisionId===s.revision.revisionId),'saved history stays readable across routes');assert.deepEqual(catalog.sources.find(r=>r.revisionId===s.revision.revisionId).taskBindings,[]);
 const a=await s.call('readProductionState',{routeId:s.a.routeId});assert.deepEqual(a.sources.filter(r=>r.currentHead).map(r=>r.revisionId),[s.revision.revisionId]);assert.deepEqual(a.sources.find(r=>r.revisionId===s.revision.revisionId).taskBindings.map(x=>x.planId),[s.legacyPlanId]);assert.deepEqual(a.sources.find(r=>r.revisionId===b.revisionId).taskBindings,[]);
 const legacy=await s.call('readProductionState');assert.deepEqual(legacy.sources.filter(r=>r.currentHead).map(r=>r.revisionId),[s.revision.revisionId]);assert.deepEqual(legacy.sources.find(r=>r.revisionId===b.revisionId).taskBindings.map(x=>x.planId),[b.planId]);assert.equal('route' in legacy,false);
 assert.deepEqual(await s.call('readProduction',{handoffId:s.handoff.id}),s.handoff);assert.deepEqual(facts(join(s.root,s.projectId)),before);assert.deepEqual(contentBytes(join(s.root,s.projectId)),bytes);
 const preview=await s.call('previewProduction',{sources:[{objectId:s.objectId,revisionId:b.revisionId,planId:b.planId,bindingId:b.binding.bindingId}]}),saved=await s.call('saveProduction',{commandId:newId(),previewHash:preview.previewHash,draft:preview.draft}),handoff=await s.call('readProduction',{handoffId:saved.handoffId});assert.equal(handoff.sources[0].revisionId,b.revisionId);assert.match(handoff.sources[0].text,/B 线已经知道真相/);assert.deepEqual(handoff.sources[0].selection,{planId:b.planId,bindingId:b.binding.bindingId,origin:'human'});assert.deepEqual(await s.call('readProduction',{handoffId:s.handoff.id}),s.handoff);
});

test('route production catalog rejects an unrelated home branch or nonexistent route without writing',async t=>{
 const s=await fixture(t),other=s.core.execute(s.command('createBranch',{name:'另一工作分支',fromBranchId:null,expectedSourceVersion:null})),otherRoute=s.core.queryForMember({projectId:s.projectId,type:'storyRoutes',homeBranchId:other.branchId},s.session).routes[0],before=facts(join(s.root,s.projectId));
 for(const routeId of [newId(),otherRoute.routeId])await assert.rejects(s.call('readProductionState',{routeId}),/STORY_ROUTE_NOT_FOUND/);
 await assert.rejects(s.call('readProductionState',{routeId:null}),{code:'INVALID_COMMAND'});assert.deepEqual(facts(join(s.root,s.projectId)),before);
});

test('B automatic screenplay output stays selectable through its own binding and preserves A production bytes',async t=>{
 const s=await fixture(t),plan=await s.call('organizeCreation',{routeId:s.b.routeId,commandId:newId(),title:'B 自动剧本',instruction:'沿 B 故事写短片',basis:{objectId:s.objectId,revisionId:s.revision.revisionId,branchId:s.branch},episodeIds:[],output:'script',existing:[]});
 await s.call('startCreation',{routeId:s.b.routeId,commandId:newId(),planId:plan.planId,expectedPlanVersion:1,selection:null,maxCalls:2,expiresAt:null});
 let output;const deadline=Date.now()+8000;while(Date.now()<deadline){const current=await s.call('readScreenplayOutput',{routeId:s.b.routeId,planId:plan.planId});if(current.complete){output=current.outputs[0];break;}await new Promise(resolve=>setTimeout(resolve,10));}assert.ok(output);assert.equal(output.taskSelection.origin,'automatic');assert.equal(s.executions.length,2);
 const before=facts(join(s.root,s.projectId)),bytes=contentBytes(join(s.root,s.projectId)),catalog=await s.call('readProductionState',{routeId:s.b.routeId}),source=catalog.sources.find(r=>r.revisionId===output.reference.revisionId);assert.ok(source.currentHead);assert.deepEqual(source.taskBindings.map(b=>[b.planId,b.bindingId,b.origin]),[[plan.planId,output.taskSelection.bindingId,'automatic']]);assert.match(source.text,/B 线已经找到写信人/);
 const a=await s.call('readProductionState',{routeId:s.a.routeId});assert.deepEqual(a.sources.find(r=>r.revisionId===source.revisionId).taskBindings,[]);assert.equal(a.sources.find(r=>r.revisionId===source.revisionId).currentHead,false);assert.deepEqual(facts(join(s.root,s.projectId)),before);assert.deepEqual(contentBytes(join(s.root,s.projectId)),bytes);
 const preview=await s.call('previewProduction',{sources:[{objectId:source.objectId,revisionId:source.revisionId,planId:plan.planId,bindingId:output.taskSelection.bindingId}]}),saved=await s.call('saveProduction',{commandId:newId(),previewHash:preview.previewHash,draft:preview.draft}),read=await s.call('readProduction',{handoffId:saved.handoffId});assert.equal(read.sources[0].text,output.text);assert.equal(read.sources[0].selection.origin,'automatic');assert.deepEqual(read.plans[0].review,[]);assert.equal(read.plans[0].state.selection,null);assert.equal(s.executions.length,2);assert.deepEqual(await s.call('readProduction',{handoffId:s.handoff.id}),s.handoff);
});

// The DOM boundary runs the real production handlers and real application/Core.
// It does not claim layout, focus, native dialogs, or browser rendering coverage.
function productionDOM(t){
 class Element{
  constructor(tag){this.tagName=tag;this.children=[];this.parentNode=null;this.attrs={};this.dataset={};this.value='';this.disabled=false;this.hidden=false;this.checked=false;this.scrollTop=0;this._text='';this.listeners={};}
  get textContent(){return this._text+this.children.map(n=>n.textContent??'').join('');}set textContent(value){this._text=String(value);this.replaceChildren();}
  setAttribute(key,value){this.attrs[key]=String(value);if(key==='id')this.id=value;if(key==='value')this.value=String(value);if(key.startsWith('data-'))this.dataset[key.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=String(value);}
  get className(){return this.attrs.class??'';}set className(value){this.attrs.class=value;}
  get classList(){return {add:token=>{this.attrs.class=[...new Set([...this.className.split(' '),token])].join(' ');},remove:token=>{this.attrs.class=this.className.split(' ').filter(c=>c!==token).join(' ');},contains:token=>this.className.split(' ').includes(token),toggle:(token,on)=>{on?this.classList.add(token):this.classList.remove(token);}};}
  get isConnected(){return this===document.body||Boolean(this.parentNode?.isConnected);}get firstElementChild(){return this.children[0]??null;}
  append(...nodes){for(const node of nodes){node.remove?.();this.children.push(node);node.parentNode=this;}}
  replaceChildren(...nodes){for(const node of this.children)node.parentNode=null;this.children=[];this.append(...nodes);}
  remove(){if(this.parentNode){this.parentNode.children=this.parentNode.children.filter(n=>n!==this);this.parentNode=null;}}
  contains(node){return node===this||this.children.some(n=>n.contains(node));}
  matches(selector){if(selector.startsWith('#'))return this.id===selector.slice(1);if(selector.startsWith('.'))return this.classList.contains(selector.slice(1));if(selector.startsWith('[')){const [key,value]=selector.slice(1,-1).split('=');return key in this.attrs&&(value===undefined||this.attrs[key]===value.replaceAll('"',''));}return this.tagName===selector;}
  querySelectorAll(selector){return this.children.flatMap(n=>[...(selector.split(',').some(s=>n.matches(s.trim()))?[n]:[]),...n.querySelectorAll(selector)]);}
  querySelector(selector){return this.querySelectorAll(selector)[0]??null;}
  addEventListener(type,fn){(this.listeners[type]??=[]).push(fn);}dispatchEvent(event){this['on'+event.type]?.(event);for(const fn of this.listeners[event.type]??[])fn(event);return !event.defaultPrevented;}
  showModal(){this.open=true;}close(){this.open=false;}focus(){document.activeElement=this;}
 }
 const old=globalThis.document;globalThis.document={body:new Element('body'),activeElement:null,createElement:tag=>new Element(tag),querySelector(selector){return this.body.querySelector(selector);}};t.after(()=>{if(old===undefined)delete globalThis.document;else globalThis.document=old;});const root=new Element('main');document.body.append(root);return root;
}
async function mounted(t,s,intercept,waitForMount=true){
 const root=productionDOM(t),records=new Map(),notifications=[],client={get:key=>records.get(key)??null,put:(key,value)=>records.set(key,structuredClone(value)),removeIf:(key,value)=>{if(JSON.stringify(records.get(key))===JSON.stringify(value))records.delete(key);},uid:newId,invoke:(method,input)=>intercept?intercept(method,input,()=>s.call(method,input)):s.call(method,input)},ui=createStudioProduction({client,notify:(text,error)=>notifications.push({text,error})});t.after(()=>ui.destroy());
 const mount=routeId=>ui.mount({position:{projectId:s.projectId,routeId},catalog:{actions,episodes:[]}},root),initialMount=mount(s.b.routeId);if(waitForMount)await initialMount;return {ui,root,mount,initialMount,notifications,click:async selector=>{const target=document.querySelector(selector);assert.ok(target,selector);assert.equal(target.disabled,false,selector+' is enabled');await target.onclick();}};
}

test('assistant handoff preselects the exact B output and binding for explicit preview and save',async t=>{
 const s=await fixture(t),b=s.manual(),newer=s.newRevision(s.objectId,'场景一：另一车站\n林晚：这份更新的 B 稿还没选用。',[b.revisionId],[],b.branchId),screen=await mounted(t,s),before=facts(join(s.root,s.projectId)),calls=s.calls.length;
 await screen.ui.openCreationSources({projectId:s.projectId,routeId:s.b.routeId,planId:b.planId});
 const choice=document.querySelector('.production-source-choice'),version=choice.querySelector('.production-source-version'),binding=choice.querySelector('.production-source-binding'),preview=document.querySelector('#production-preview');assert.equal(choice.querySelector('input').checked,true);assert.equal(preview.disabled,false);assert.match(version.children[Number(version.value)].textContent,/B 人工定稿/);assert.ok(version.children.some(option=>option.textContent.includes('B 雨后告别')));assert.equal(binding.value,'0');assert.match(choice.querySelector('.production-source-text').textContent,/B 线已经知道真相/);
 assert.deepEqual(facts(join(s.root,s.projectId)),before);assert.ok(s.calls.slice(calls).every(c=>['readScreenplayOutput','readProductionState'].includes(c.method)));assert.deepEqual(s.calls.findLast(c=>c.method==='readScreenplayOutput').input,{projectId:s.projectId,routeId:s.b.routeId,planId:b.planId});
 await screen.click('#production-preview');const input=s.calls.findLast(c=>c.method==='previewProduction').input;assert.deepEqual(input.sources,[{objectId:s.objectId,revisionId:b.revisionId,planId:b.planId,bindingId:b.binding.bindingId}]);assert.notEqual(input.sources[0].revisionId,newer.revisionId);assert.deepEqual(facts(join(s.root,s.projectId)),before);assert.equal(document.querySelector('#production-source-dialog'),null);
 await screen.click('#production-save');const saved=s.calls.findLast(c=>c.method==='saveProduction').input,read=await s.call('readProduction',{handoffId:saved.commandId});assert.equal(read.sources[0].revisionId,b.revisionId);assert.equal(read.sources[0].selection.bindingId,b.binding.bindingId);assert.ok(s.calls.filter(c=>c.method==='readProductionState').every(c=>c.input.routeId===s.b.routeId));assert.equal(s.executions.length,0);assert.deepEqual(await s.call('readProduction',{handoffId:s.handoff.id}),s.handoff);assert.deepEqual(screen.notifications.filter(n=>n.error),[]);
});

test('a late B handoff cannot open a source dialog after the mounted route changes to A',async t=>{
 const s=await fixture(t),b=s.manual();let release,started;const waiting=new Promise(resolve=>started=resolve),gate=new Promise(resolve=>release=resolve),screen=await mounted(t,s,async(method,input,next)=>{const result=await next();if(method==='readScreenplayOutput'){started();await gate;}return result;});
 const opening=screen.ui.openCreationSources({projectId:s.projectId,routeId:s.b.routeId,planId:b.planId});await waiting;await screen.mount(s.a.routeId);release();assert.equal(await opening,false);assert.equal(document.querySelector('#production-source-dialog'),null);assert.equal(s.calls.findLast(c=>c.method==='readProductionState').input.routeId,s.a.routeId);assert.equal(s.executions.length,0);
});

test('a changed current task binding is not silently downgraded to a direct source during handoff',async t=>{
 const s=await fixture(t),b=s.manual(),newer=s.newRevision(s.objectId,'场景一：另一车站\n林晚：这次明确改选新版。',[b.revisionId],[],b.branchId),screen=await mounted(t,s,async(method,input,next)=>{const result=await next();if(method==='readScreenplayOutput')s.human('bindCreationResult',{planId:b.planId,expectedPlanVersion:1,targetId:'script',revisionId:newer.revisionId,origin:'human',reason:'明确改选后稿',authorizationId:null,candidateId:null,replaces:b.binding.bindingId});return result;});
 await assert.rejects(screen.ui.openCreationSources({projectId:s.projectId,routeId:s.b.routeId,planId:b.planId}),/选用.*变化|重新.*交接/);assert.equal(document.querySelector('#production-source-dialog'),null);assert.equal(s.calls.filter(c=>c.method==='saveProduction').length,1,'only the fixture A handoff was saved');assert.equal(s.executions.length,0);
});

test('assistant handoff waits for an unfinished mount and survives the same-route deferred-list render',async t=>{
 const s=await fixture(t),b=s.manual();let release,started,first=true;const waiting=new Promise(resolve=>started=resolve),gate=new Promise(resolve=>release=resolve),screen=await mounted(t,s,async(method,input,next)=>{const result=await next();if(method==='readProductionState'&&first){first=false;started();await gate;}return result;},false);await waiting;
 const before=facts(join(s.root,s.projectId)),calls=s.calls.length,opening=screen.ui.openCreationSources({projectId:s.projectId,routeId:s.b.routeId,planId:b.planId});await Promise.resolve();assert.equal(s.calls.slice(calls).some(c=>c.method==='readScreenplayOutput'),false);assert.equal(document.querySelector('#production-source-dialog'),null);
 const rerender=screen.mount(s.b.routeId);release();await Promise.all([screen.initialMount,rerender]);assert.equal(await opening,true);assert.equal(document.querySelector('#production-preview').disabled,false);await screen.click('#production-source-cancel');assert.deepEqual(facts(join(s.root,s.projectId)),before);assert.equal(s.executions.length,0);assert.deepEqual(screen.notifications.filter(n=>n.error),[]);
});
