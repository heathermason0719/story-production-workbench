import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {setup} from './p0b-support.mjs';
import {facts,contentBytes} from './p0d-support.mjs';
import {newId} from '../src/core.mjs';
import {createCreationService} from '../src/creation-service.mjs';
import {createCreationCoordinator} from '../src/creation-coordinator.mjs';
import {createStoryService} from '../src/story-service.mjs';
import {createWritingClient} from '../web/writing-client.js';
import {createStoryDraftPanel} from '../web/studio-story-draft.js';

const parent=resolve('tmp/u2/sm/unit');mkdirSync(parent,{recursive:true});
const turn=()=>new Promise(resolve=>setImmediate(resolve));
const network=message=>Object.assign(Error(message),{network:true});
function dom(t){
  const matches=(n,s)=>{if(s.startsWith('#'))return n.attributes?.id===s.slice(1);const a=s.match(/^\[([^=]+)="?([^"\]]+)"?\]$/);return a?n.attributes?.[a[1]]===a[2]:n.tagName===s;};
  class Element{
    constructor(tag){this.tagName=tag;this.children=[];this.attributes={};this.parent=null;this._text='';this.disabled=false;}
    get textContent(){return this._text+this.children.map(n=>n.textContent??String(n)).join('');}
    set textContent(text){this._text=String(text);this.replaceChildren();}
    setAttribute(k,v){this.attributes[k]=String(v);}
    append(...nodes){for(const n of nodes){this.children.push(n);if(typeof n==='object')n.parent=this;}}
    replaceChildren(...nodes){for(const n of this.children)if(typeof n==='object')n.parent=null;this.children=[];this.append(...nodes);}
    querySelector(selector){for(const n of this.children)if(typeof n==='object'){if(matches(n,selector))return n;const found=n.querySelector?.(selector);if(found)return found;}return null;}
    remove(){if(this.parent)this.parent.children=this.parent.children.filter(n=>n!==this);this.parent=null;}
    showModal(){this.open=true;}
    close(){this.open=false;}
  }
  const original=globalThis.document,document={createElement:tag=>new Element(tag),createTextNode:text=>({textContent:String(text)})};document.body=new Element('body');globalThis.document=document;
  t.after(()=>{if(original===undefined)delete globalThis.document;else globalThis.document=original;});
  return {document,get:id=>document.body.querySelector('#'+id),click:async id=>{const b=document.body.querySelector('#'+id);assert.ok(b,'button exists: '+id);assert.equal(b.disabled,false);await b.onclick();}};
}
function fixture(t){
  const s=setup(t,parent),ui=dom(t),session=s.core.openReviewSession(s.projectId,s.members[0].actorId),objectId=s.core.execute(s.command('createDocument',{name:'单稿合成文稿',purpose:'script',episodeId:null})).objectId,saved=s.revision(objectId,'人工已保存原文。'),revision=s.query('revision',{revisionId:saved.revisionId});
  const route=s.core.queryForMember({projectId:s.projectId,type:'storyRoutes',homeBranchId:s.branch},session).routes[0],entry={projectId:s.projectId,branchId:s.branch,actorId:s.members[0].actorId,session,members:s.members,actions:['edit','organize','createWriting','controlAgent','executeAgent']};
  const creation=createCreationService({core:s.core}),story=createStoryService({core:s.core,creation}),storageValues=new Map(),storage={getItem:key=>storageValues.get(key)??null,setItem:(key,v)=>storageValues.set(key,v),removeItem:key=>storageValues.delete(key)},calls=[],starts=[],messages=[];
  let instruction='只改清楚她的选择。',selection={accountId:'synthetic-account',model:'synthetic-model',reasoningEffort:'medium'},intercept=null,client,panel,root;
  const position={projectId:s.projectId,routeId:route.routeId,objectId},name='story-draft/'+s.projectId+'/'+route.routeId+'/'+objectId;
  const view={position,catalog:{storyRoute:route},document:{document:{objectId,name:'单稿合成文稿'}},revision,listing:{documents:[]}};
  const editor={current:{text:revision.content.text,inputs:[]},captureStart:async()=>revision};
  const answer=async(method,input)=>{
    if(method==='readCreationOperation')return creation.invoke(method,input,entry);
    if(method==='startCreation'){starts.push(structuredClone(input));return {authorizationId:newId()};}
    return story.invoke(method,input,entry);
  };
  const mount=()=>{
    panel?.clear();root?.remove();root=ui.document.createElement('main');const content=ui.document.createElement('section');content.setAttribute('id','studio-assistant-content');root.append(content);ui.document.body.append(root);
    client=createWritingClient({actorId:entry.actorId,storage,uid:newId,invoke:async(method,input)=>{calls.push({method,input:structuredClone(input)});return intercept?intercept(method,input,()=>answer(method,input)):answer(method,input);}});
    panel=createStoryDraftPanel({root,client,editor,getView:()=>view,getConfiguration:()=>selection,getMaterials:()=>[],getInstruction:()=>instruction,getThread:()=>null,notify:(text,error)=>messages.push({text,error}),onUse:async()=>{},onRead:()=>{},onCompare:()=>{}});panel.mount();
    return panel;
  };mount();t.after(()=>panel.clear());
  return {...s,ui,session,entry,objectId,revision,route,view,name,calls,starts,messages,storageValues,editor,mount,get client(){return client;},get panel(){return panel;},setInstruction:x=>{instruction=x;},setSelection:x=>{selection=x;},intercept:f=>{intercept=f;},prepareCalls:()=>calls.filter(c=>c.method==='prepareStoryDraft'),checks:()=>calls.filter(c=>c.method==='readCreationOperation'),layers:()=>({intent:client.get(name),operation:client.get('request/'+name)}),stored:()=>facts(join(s.root,s.projectId)),database:()=>new DatabaseSync(join(s.root,s.projectId,'metadata.sqlite')),confirm:async()=>{panel.open();await ui.click('story-draft-start');}};
}

for(const rejected of ['instruction length','first route version conflict'])test('confirmed unaccepted '+rejected+' releases both pending layers before a newly confirmed correction',async t=>{
  const s=fixture(t);let conflict=true;
  if(rejected==='instruction length')s.setInstruction('改'.repeat(3000));
  else s.intercept(async(method,input,next)=>{if(method==='prepareStoryDraft'&&conflict){conflict=false;s.core.executeHumanRevision(s.command('selectStoryRevision',{homeBranchId:s.branch,routeId:s.route.routeId,objectId:s.objectId,revisionId:s.revision.revisionId,expectedDocumentVersion:1,carryReferences:true}),s.session);}return next();});
  await s.confirm();const first=s.prepareCalls()[0].input;assert.equal(s.starts.length,0);assert.equal(s.query('creationRequest',{commandId:first.commandId}),null);
  assert.deepEqual(s.checks()[0]?.input,{projectId:s.projectId,routeId:s.route.routeId,commandId:first.commandId});assert.deepEqual(s.layers(),{intent:null,operation:null});
  assert.match(s.messages.at(-1).text,/尚未开始|没有开始|未受理/);
  await s.ui.click('story-draft-cancel');s.setInstruction('简短而明确的新要求。');s.mount();await s.panel.refresh();assert.equal(s.prepareCalls().length,1,'reopening only reads');
  await s.confirm();assert.equal(s.starts.length,1);const second=s.prepareCalls()[1].input;assert.notEqual(second.commandId,first.commandId);assert.equal(second.instruction,'简短而明确的新要求。');assert.deepEqual(s.layers(),{intent:null,operation:null});
});

test('failed reconciliation retains the original two-layer request until a later explicit check proves it unaccepted',async t=>{
  const s=fixture(t);let checkOffline=true;s.setInstruction('改'.repeat(3000));s.intercept(async(method,input,next)=>{if(method==='readCreationOperation'&&checkOffline)throw network('无法核对原请求');return next();});
  await s.confirm();const initial=s.layers(),request=initial.intent.request;assert.ok(initial.intent);assert.equal(initial.operation.input.commandId,request.commandId);assert.equal(s.checks().length,1);assert.equal(s.starts.length,0);
  await s.ui.click('story-draft-cancel');s.setInstruction('后来改短的要求');s.mount();await s.panel.refresh();assert.deepEqual(s.layers(),initial);assert.equal(s.prepareCalls().length,1);
  checkOffline=false;await s.ui.click('story-retry-request');assert.equal(s.prepareCalls()[1].input.commandId,request.commandId);assert.equal(s.prepareCalls()[1].input.instruction,request.instruction);assert.equal(s.starts.length,0);assert.deepEqual(s.layers(),{intent:null,operation:null});assert.equal(s.ui.get('story-retry-request'),null);
  await s.confirm();assert.equal(s.starts.length,1);assert.equal(s.prepareCalls()[2].input.instruction,'后来改短的要求');assert.notEqual(s.prepareCalls()[2].input.commandId,request.commandId);
});

test('an unknown transport outcome remains pending when checking the original command is also unavailable',async t=>{
  const s=fixture(t);s.intercept(async(method,input,next)=>{if(method==='prepareStoryDraft'||method==='readCreationOperation')throw network('连接结果未知');return next();});
  await s.confirm();const initial=s.layers();assert.ok(initial.intent);assert.deepEqual(s.checks()[0]?.input,{projectId:s.projectId,routeId:s.route.routeId,commandId:initial.intent.request.commandId});
  s.mount();await s.panel.refresh();assert.deepEqual(s.layers(),initial);assert.equal(s.prepareCalls().length,1);assert.equal(s.starts.length,0);
});

test('a canForget reply for another command cannot release either pending layer',async t=>{
  const s=fixture(t);s.setInstruction('改'.repeat(3000));s.intercept(async(method,input,next)=>method==='readCreationOperation'?{requestId:newId(),recorded:false,canForget:true}:next());
  await s.confirm();assert.equal(s.checks().length,1);const original=s.layers();assert.ok(original.intent);assert.equal(original.operation.input.commandId,original.intent.request.commandId);
  s.mount();await s.panel.refresh();assert.deepEqual(s.layers(),original);assert.equal(s.prepareCalls().length,1);assert.equal(s.starts.length,0);
});

for(const failure of ['recorded partial failure','lost accepted reply'])test(failure+' keeps the original key across reopening and resumes without duplicate preparation',async t=>{
  const s=fixture(t),db=s.database();t.after(()=>db.close());let lost=true;
  if(failure==='recorded partial failure')db.exec("CREATE TRIGGER story_pending_plan_fault BEFORE INSERT ON creation_plan_versions BEGIN SELECT RAISE(ABORT,'synthetic partial plan failure'); END;");
  else s.intercept(async(method,input,next)=>{const value=await next();if(method==='prepareStoryDraft'&&lost){lost=false;throw network('原准备回执丢失');}return value;});
  const beforeBytes=contentBytes(join(s.root,s.projectId));await s.confirm();const initial=s.layers(),original=initial.intent.request,partial=s.stored();assert.equal(s.checks().length,1);assert.equal(s.query('creationRequest',{commandId:original.commandId}).requestId,original.commandId);assert.ok(initial.operation);assert.equal(s.starts.length,0);
  assert.deepEqual(contentBytes(join(s.root,s.projectId)),beforeBytes);assert.equal(partial.story_route_plans.length,1);assert.equal(partial.story_route_directions.length,2);
  s.setInstruction('重开后的不同要求，不应替换原请求');s.setSelection({accountId:'new-account',model:'new-model',reasoningEffort:'high'});s.mount();await s.panel.refresh();assert.equal(s.prepareCalls().length,1);assert.deepEqual(s.layers(),initial);
  if(failure==='recorded partial failure')db.exec('DROP TRIGGER story_pending_plan_fault');
  await s.ui.click('story-retry-request');assert.deepEqual(s.prepareCalls()[1].input,original);assert.equal(s.starts.length,1);assert.deepEqual(s.starts[0].selection,initial.intent.selection);assert.deepEqual(s.layers(),{intent:null,operation:null});
  const done=s.stored();assert.equal(done.story_route_plans.length,1);assert.equal(done.creation_plan_versions.length,1);assert.deepEqual(done.story_route_directions,partial.story_route_directions);assert.deepEqual(contentBytes(join(s.root,s.projectId)),beforeBytes);
  s.mount();await s.panel.refresh();assert.equal(s.prepareCalls().length,2);assert.equal(s.starts.length,1,'reopening never starts again');
});

test('an old unaccepted check cannot erase a newer request written while the check is in flight',async t=>{
  const s=fixture(t);let release;s.setInstruction('改'.repeat(3000));s.intercept(async(method,input,next)=>{if(method==='readCreationOperation')return new Promise(resolve=>{release=async()=>resolve(await next());});return next();});
  s.panel.open();const work=s.ui.click('story-draft-start');await turn();assert.equal(typeof release,'function','failed preparation checks its exact command');
  const previous=s.layers(),next={...previous.intent,request:{...previous.intent.request,commandId:newId(),instruction:'另一页面新的明确要求'}};s.client.put(s.name,next);const nextOperation={method:'prepareStoryDraft',input:next.request};s.client.put('request/'+s.name,nextOperation);
  await release();await work;assert.deepEqual(s.layers(),{intent:next,operation:nextOperation});assert.equal(s.prepareCalls().length,1);assert.equal(s.starts.length,0);
});

test('an uncertain send keeps the original key even when a point-in-time read has not recorded it yet',async t=>{
  const s=fixture(t);s.intercept(async(method,input,next)=>{if(method==='prepareStoryDraft')throw network('请求可能仍在到达途中');return next();});
  await s.confirm();assert.equal(s.checks().length,1);const pending=s.layers();assert.ok(pending.intent);assert.equal(pending.operation.input.commandId,pending.intent.request.commandId);assert.equal(s.query('creationRequest',{commandId:pending.intent.request.commandId}),null);
  s.mount();await s.panel.refresh();assert.deepEqual(s.layers(),pending);assert.equal(s.prepareCalls().length,1);assert.equal(s.starts.length,0);
});

for(const code of ['WRITING_ACCOUNT_CHANGED','CREATION_PLAN_CONFLICT'])test('unaccepted start '+code+' keeps the prepared plan but permits a fresh explicit start confirmation',async t=>{
  const s=fixture(t),starts=[],executor={id:'codex-cli',version:'synthetic',model:'synthetic-start'};let reject=true;
  const coordinator=createCreationCoordinator({core:s.core,runtime:{resolve:async()=>{if(reject&&code==='WRITING_ACCOUNT_CHANGED')throw Object.assign(Error(code),{code});return {executor};}}});coordinator.stop();t.after(()=>coordinator.close());
  s.intercept(async(method,input,next)=>{if(method!=='startCreation')return next();starts.push(structuredClone(input));return coordinator.invoke(method,code==='CREATION_PLAN_CONFLICT'&&reject?{...input,expectedPlanVersion:999}:input,s.entry);});
  await s.confirm();const first=starts[0],prepared=s.prepareCalls()[0].input,preparedFacts=s.stored();assert.ok(s.query('creationRequest',{commandId:prepared.commandId}));assert.equal(s.query('creationRequest',{commandId:first.commandId}),null);
  assert.ok(s.checks().some(c=>c.input.commandId===first.commandId),'checks start acceptance independently of preparation');assert.equal(s.client.get('request/story-start/'+first.planId),null);assert.equal(s.layers().intent,null);assert.equal(preparedFacts.story_route_plans.length,1);assert.equal(preparedFacts.creation_plan_versions.length,1);assert.equal(s.ui.get('story-draft-confirm'),null);
  reject=false;s.setSelection({accountId:'confirmed-current',model:'new-model',reasoningEffort:'high'});s.mount();await s.panel.refresh();assert.equal(starts.length,1,'reopening does not start');
  const action=s.ui.document.body.querySelector('[data-story-start="'+first.planId+'"]');assert.ok(action);action.onclick();await s.ui.click('story-draft-start');assert.equal(starts.length,2);assert.notEqual(starts[1].commandId,first.commandId);assert.equal(starts[1].selection.accountId,'confirmed-current');assert.equal(starts[1].planId,first.planId);assert.equal(starts[1].expectedPlanVersion,1);
  assert.equal(s.prepareCalls().length,1,'no second preparation or direction');assert.equal(s.query('projectControl').authorizations.length,1);assert.deepEqual(s.stored().story_route_directions,preparedFacts.story_route_directions);assert.equal(s.client.get('request/story-start/'+first.planId),null);
});

test('accepted start with a lost reply preserves and replays its exact configuration and key',async t=>{
  const s=fixture(t),starts=[],executor={id:'codex-cli',version:'synthetic',model:'synthetic-start'};let lose=true,resolves=0;
  const coordinator=createCreationCoordinator({core:s.core,runtime:{resolve:async()=>{resolves++;return {executor};}}});coordinator.stop();t.after(()=>coordinator.close());
  s.intercept(async(method,input,next)=>{if(method!=='startCreation')return next();starts.push(structuredClone(input));const result=await coordinator.invoke(method,input,s.entry);if(lose){lose=false;throw network('start accepted, receipt lost');}return result;});
  await s.confirm();const first=starts[0],operation=s.client.get('request/story-start/'+first.planId);assert.ok(operation);assert.ok(s.query('creationRequest',{commandId:first.commandId}));assert.equal(s.query('projectControl').authorizations.length,1);assert.ok(s.layers().intent);
  s.setSelection({accountId:'changed',model:'different',reasoningEffort:'high'});s.mount();await s.panel.refresh();assert.equal(starts.length,1);await s.ui.click('story-retry-request');assert.equal(starts.length,2);assert.deepEqual(starts[1],first);assert.equal(resolves,1);assert.equal(s.query('projectControl').authorizations.length,1);assert.equal(s.client.get('request/story-start/'+first.planId),null);assert.equal(s.layers().intent,null);
});

test('uncertain single-draft start has one recovery entry and cannot authorize the prepared plan twice',async t=>{
  const s=fixture(t),starts=[],executor={id:'codex-cli',version:'synthetic',model:'synthetic-start'};
  const coordinator=createCreationCoordinator({core:s.core,runtime:{resolve:async()=>({executor})}});coordinator.stop();t.after(()=>coordinator.close());
  s.intercept(async(method,input,next)=>{if(method!=='startCreation')return next();starts.push(structuredClone(input));if(starts.length===1)throw network('start outcome uncertain before acceptance');return coordinator.invoke(method,input,s.entry);});
  await s.confirm();const first=starts[0];assert.ok(s.layers().intent);assert.equal(s.query('projectControl').authorizations.length,0);s.setSelection({accountId:'changed',model:'different',reasoningEffort:'high'});s.mount();await s.panel.refresh();
  assert.ok(s.ui.get('story-retry-request'));assert.equal(s.ui.document.body.querySelector('[data-story-start="'+first.planId+'"]'),null,'the unresolved request has no second start entry');await s.ui.click('story-retry-request');assert.deepEqual(starts,[first,first]);assert.equal(s.query('projectControl').authorizations.length,1);assert.equal(s.layers().intent,null);assert.equal(s.client.get('request/story-start/'+first.planId),null);s.mount();await s.panel.refresh();assert.equal(s.ui.get('story-retry-request'),null);assert.equal(s.ui.document.body.querySelector('[data-story-start="'+first.planId+'"]'),null);assert.equal(starts.length,2);
});

test('a prepared-plan start retry displays its frozen configuration when the original start is unresolved',async t=>{
  const s=fixture(t),starts=[],executor={id:'codex-cli',version:'synthetic',model:'synthetic-start'},prepared=await s.client.invoke('prepareStoryDraft',{projectId:s.projectId,routeId:s.route.routeId,objectId:s.objectId,commandId:newId(),expectedDocumentVersion:1,sourceRevisionId:s.revision.revisionId,instruction:'先准备再明确开始',materials:[],range:null});
  const coordinator=createCreationCoordinator({core:s.core,runtime:{resolve:async()=>({executor})}});coordinator.stop();t.after(()=>coordinator.close());s.intercept(async(method,input,next)=>{if(method!=='startCreation')return next();starts.push(structuredClone(input));if(starts.length===1)throw network('start outcome uncertain');return coordinator.invoke(method,input,s.entry);});
  await s.panel.refresh();s.ui.document.body.querySelector('[data-story-start="'+prepared.planId+'"]').onclick();await s.ui.click('story-draft-start');const first=starts[0];s.setSelection({accountId:'changed',model:'different-model',reasoningEffort:'high'});s.mount();await s.panel.refresh();s.ui.document.body.querySelector('[data-story-start="'+prepared.planId+'"]').onclick();assert.match(s.ui.get('story-draft-confirm').textContent,/synthetic-model/);assert.doesNotMatch(s.ui.get('story-draft-confirm').textContent,/different-model/);assert.equal(s.ui.get('story-draft-start').textContent,'核对上次操作');await s.ui.click('story-draft-start');assert.deepEqual(starts[1],first);assert.equal(s.query('projectControl').authorizations.length,1);
});
