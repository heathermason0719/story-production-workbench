import test from 'node:test';
import assert from 'node:assert/strict';
import {createStudioSettings} from '../web/studio-settings.js';
import {mediaInitialProfile} from '../web/studio-media.js';

function setup(t){
 const old=globalThis.document;
 class Element{
  constructor(tag){this.tagName=tag;this.children=[];this.attributes={};this.value='';this.disabled=false;this.hidden=false;this.listeners={};this.classList={add:()=>{},remove:()=>{}};}
  setAttribute(k,v){this.attributes[k]=String(v);if(k==='id')this.id=v;if(k==='value')this.value=String(v);if(k==='class')this.className=v;}
  append(...kids){for(const k of kids){k.parent=this;this.children.push(k);}}replaceChildren(...kids){this.children=[];this.append(...kids);}
  get parentElement(){return this.parent;}prepend(...kids){for(const k of kids)k.parent=this;this.children.unshift(...kids);}
  get isConnected(){return this===document.body||!!this.parent?.isConnected;}
  querySelectorAll(selector){const choices=selector.split(',').map(x=>x.trim()),match=n=>choices.some(s=>s[0]==='#'?n.id===s.slice(1):s[0]==='.'?n.className?.split(' ').includes(s.slice(1)):n.tagName===s);return this.children.flatMap(n=>[...(match(n)?[n]:[]),...n.querySelectorAll(selector)]);}
  querySelector(s){return this.querySelectorAll(s)[0]??null;}addEventListener(k,fn){this.listeners[k]=fn;}focus(){document.activeElement=this;}showModal(){this.open=true;}close(){this.open=false;}remove(){if(this.parent)this.parent.children=this.parent.children.filter(n=>n!==this);this.parent=null;}
 }
 globalThis.document={createElement:tag=>new Element(tag),activeElement:null,body:new Element('body')};
 const service={id:'service-one',name:'我的图片账号',provider:'openai',enabled:true,revision:1,hasSecret:true,defaults:{image:{model:'gpt-image-2',size:'1024x1024'}}};
 const state={version:1,services:[service],defaults:{text:null,image:null,video:null,audio:null},mediaConfiguration:{profiles:[{id:'service:service-one:1:image',medium:'image',label:'我的图片账号',available:true,provider:'openai',options:{model:['gpt-image-2'],size:['1024x1024']},defaults:{model:'gpt-image-2',size:'1024x1024'}}]},imageOptions:{openai:{options:{model:['gpt-image-2'],size:['1024x1024']},defaults:{model:'gpt-image-2',size:'1024x1024'}},bailian:{options:{model:['qwen-image-2.0-pro'],size:['1024x1024']},defaults:{model:'qwen-image-2.0-pro',size:'1024x1024'}}}};
 let operation={status:'absent'};let sequence=0,save=async p=>({version:2,state:{...state,version:2,services:[{...p.service,id:p.service.id??'new-service',revision:2,hasSecret:p.secret?.action!=='remove'}]}});const calls=[],notifications=[],opened=[];
 const changed=[];const records=new Map();const client={uid:()=> 'command-'+(++sequence),get:k=>records.get(k)??null,put:(k,v)=>v===null?records.delete(k):records.set(k,structuredClone(v)),invoke:async(method,input)=>{calls.push({method,input:structuredClone(input)});if(method==='readServiceSettings')return structuredClone(state);if(method==='saveServiceProfile')return save(input);if(method==='readServiceOperation')return operation;if(method==='readServiceLog')return {entries:[]};if(method==='checkServiceConnection')return {ok:true,scope:'credential'};if(method==='setServiceDefault')return {state:{...state,version:2,defaults:{...state.defaults,[input.capability]:input.selection}}};throw Error(method);}};
 const ui=createStudioSettings({client,onChanged:value=>changed.push(value),notify:(...a)=>notifications.push(a),onOpenTextConfiguration:()=>opened.push('text'),getTextConfiguration:()=>({accountId:'main',model:'codex-real-catalog',reasoningEffort:'medium'}),onTestImage:input=>opened.push(input)});
 t.after(()=>{ui.destroy();globalThis.document=old;});return {ui,state,calls,records,client,changed,notifications,opened,q:id=>document.body.querySelector('#'+id),setOperation:value=>operation=value,setSave:fn=>save=fn};
}
const text=n=>[n?.textContent??'',...(n?.children??[]).map(text)].join(' ');
async function edit(s){await s.ui.open({projectId:'project-a'});await s.q('settings-edit-service-one').onclick();}

test('opening and cancelling a service form performs no mutation or connection and never returns saved secret',async t=>{
 const s=setup(t);await edit(s);assert.equal(s.q('settings-key').attributes.type,'password');assert.equal(s.q('settings-key').value,'');assert.match(text(s.q('settings-editor')),/已保存密钥|保留/);s.q('settings-key').value='synthetic-secret-only';await s.q('settings-edit-cancel').onclick();assert.equal(s.q('settings-editor'),null);assert.deepEqual(s.calls.map(c=>c.method),['readServiceSettings']);await s.q('settings-edit-service-one').onclick();assert.equal(s.q('settings-key').value,'');
});

test('blank key retains current credential and explicit removal is a separate saved action',async t=>{
 const s=setup(t);await edit(s);await s.q('settings-service-form').onsubmit({preventDefault(){}});assert.equal(s.calls.find(c=>c.method==='saveServiceProfile').input.secret,undefined);await s.q('settings-edit-service-one').onclick();s.q('settings-key-action').value='remove';await s.q('settings-service-form').onsubmit({preventDefault(){}});assert.deepEqual(s.calls.filter(c=>c.method==='saveServiceProfile').at(-1).input.secret,{action:'remove'});
});

test('failed and uncertain saves keep form in memory and retry exactly one command without duplicate concurrent sends',async t=>{
 const s=setup(t);await edit(s);let reject;s.setSave(()=>new Promise((_,r)=>reject=r));s.q('settings-name').value='新昵称';s.q('settings-key-action').value='replace';s.q('settings-key').value='synthetic-new-key';const first=s.q('settings-service-form').onsubmit({preventDefault(){}});await s.q('settings-service-form').onsubmit({preventDefault(){}});assert.equal(s.calls.filter(c=>c.method==='saveServiceProfile').length,1);assert.equal(s.ui.close(),false);reject(Object.assign(Error('Bearer raw-provider-secret'),{code:'CONNECTION_UNCERTAIN'}));await first;assert.equal(s.q('settings-key').value,'synthetic-new-key');assert.doesNotMatch(text(s.q('settings-feedback')),/Bearer|raw-provider/);const sent=s.calls.find(c=>c.method==='saveServiceProfile').input;s.setSave(async()=>({state:{...s.state,version:2}}));await s.q('settings-service-form').onsubmit({preventDefault(){}});assert.deepEqual(s.calls.filter(c=>c.method==='saveServiceProfile').at(-1).input,sent);assert.equal(s.q('settings-editor'),null);
});

test('connection check is explicit, separate from saved and generated, and image test only routes original project selection',async t=>{
 const s=setup(t);await s.ui.open({projectId:'project-a'});assert.equal(s.calls.some(c=>c.method==='checkServiceConnection'),false);await s.q('settings-check-service-one').onclick();assert.match(text(s.q('settings-check-dialog')),/不生成|不证明/);assert.equal(s.calls.some(c=>c.method==='checkServiceConnection'),false);await s.q('settings-check-confirm').onclick();assert.equal(s.calls.filter(c=>c.method==='checkServiceConnection').length,1);assert.equal(s.calls.some(c=>/startMedia|prepareMedia/.test(c.method)),false);await s.q('settings-test-image-service-one').onclick();assert.deepEqual(s.opened,[{projectId:'project-a',serviceId:'service-one',revision:1}]);
});

test('media default selection pins the chosen current profile and keeps the text path on existing Codex configuration',async t=>{
 const s=setup(t);await s.ui.open();s.q('settings-default-image').value='service:service-one:1:image';await s.q('settings-default-image-save').onclick();const mutation=s.calls.find(c=>c.method==='setServiceDefault').input;assert.deepEqual(mutation.selection,{serviceId:'service-one',revision:1,model:'gpt-image-2',options:{size:'1024x1024'}});await s.q('settings-default-text-save').onclick();assert.deepEqual(s.calls.filter(c=>c.method==='setServiceDefault').at(-1).input.selection,{accountId:'main',model:'codex-real-catalog',reasoningEffort:'medium'});
});

test('unavailable global media default remains selected for honest blocking instead of silently choosing another account',()=>{
 const profiles=[{id:'a',medium:'image',available:true},{id:'b',medium:'image',available:false}];assert.equal(mediaInitialProfile({profiles,defaults:{image:'b'}},'image'),'b');assert.equal(mediaInitialProfile({profiles,defaults:{image:'removed'}},'image'),'');assert.equal(mediaInitialProfile({profiles,defaults:{}},'image'),'a');
});

test('uncertain save cancellation clears the password but retains only command recovery and reopens with outcome check',async t=>{
 const s=setup(t);await edit(s);s.q('settings-key').value='synthetic-only-in-memory';s.setSave(async()=>{throw Object.assign(Error(),{network:true});});await s.q('settings-service-form').onsubmit({preventDefault(){}});const pointer=s.records.get('service-settings/pending');assert.deepEqual(Object.keys(pointer).sort(),['commandId','kind']);assert.doesNotMatch(JSON.stringify([...s.records]),/synthetic-only|我的图片|gpt-image/);const password=s.q('settings-key');s.ui.close();assert.equal(password.value,'');await s.ui.open();assert.ok(s.q('settings-reconcile'));assert.equal(s.q('settings-key'),null);s.setOperation({status:'applied',result:{state:s.state}});await s.q('settings-reconcile').onclick();assert.equal(s.records.has('service-settings/pending'),false);assert.equal(s.calls.filter(c=>c.method==='saveServiceProfile').length,1);assert.match(text(s.q('settings-feedback')),/上次设置已保存/);assert.equal(s.changed.length,1,'acknowledged outcome refreshes defaults and media just like original receipt');
});

test('browser storage denial prevents submission and preserves current key until explicit cancel',async t=>{
 const s=setup(t);await edit(s);s.q('settings-key').value='synthetic-no-persistence';s.client.put=()=>{};await s.q('settings-service-form').onsubmit({preventDefault(){}});assert.equal(s.calls.some(c=>c.method==='saveServiceProfile'),false);assert.equal(s.q('settings-key').value,'synthetic-no-persistence');assert.match(text(s.q('settings-feedback')),/存储|尚未提交/);const password=s.q('settings-key');await s.q('settings-edit-cancel').onclick();assert.equal(password.value,'');
});

test('closing a busy save via Escape cannot discard it and cancelling child connection dialog sends nothing',async t=>{
 const s=setup(t);await edit(s);let resolve;s.setSave(()=>new Promise(r=>resolve=r));const work=s.q('settings-service-form').onsubmit({preventDefault(){}});s.q('studio-settings-dialog').oncancel({preventDefault(){}});assert.equal(s.q('studio-settings-dialog').open,true);resolve({state:s.state});await work;await s.q('settings-check-service-one').onclick();await s.q('settings-check-cancel').onclick();assert.equal(s.calls.some(c=>c.method==='checkServiceConnection'),false);s.ui.close();assert.equal(s.q('settings-check-dialog'),null);
});

test('saved unavailable profile id from runtime remains exact rather than falling through to another account',()=>{
 const c={profiles:[{id:'available',medium:'image',available:true}],defaults:{image:null},defaultProfileIds:{image:'removed'}};assert.equal(mediaInitialProfile(c,'image'),'');
});

test('fixed video and voice profiles save their supported model even when they have no editable options',async t=>{
 const s=setup(t);s.state.mediaConfiguration.profiles.push({id:'service:service-one:1:video',medium:'video',model:'wan2.6-t2v',available:true,label:'视频账号',defaults:{},options:{}});await s.ui.open();s.q('settings-default-video').value='service:service-one:1:video';await s.q('settings-default-video-save').onclick();assert.deepEqual(s.calls.find(c=>c.method==='setServiceDefault').input.selection,{serviceId:'service-one',revision:1,model:'wan2.6-t2v'});
});

test('a failed metadata refresh after acknowledged save clears the key and never offers a duplicate new service submission',async t=>{
 const s=setup(t);await s.ui.open();await s.q('settings-add').onclick();s.q('settings-name').value='第二个账号';s.q('settings-key').value='synthetic-second-key';const key=s.q('settings-key'),original=s.client.invoke;s.client.invoke=async(method,input)=>{if(method==='readServiceSettings')throw Object.assign(Error(),{code:'CONNECTION_UNCERTAIN'});return original(method,input);};await s.q('settings-service-form').onsubmit({preventDefault(){}});assert.equal(key.value,'');assert.equal(s.q('settings-editor'),null);assert.equal(s.records.has('service-settings/pending'),false);assert.equal(s.calls.filter(c=>c.method==='saveServiceProfile').length,1);
});
