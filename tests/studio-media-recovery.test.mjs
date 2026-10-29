import test from 'node:test';
import assert from 'node:assert/strict';
import {createStudioMedia} from '../web/studio-media.js';

class Element {
  constructor(tag) { this.tagName=tag;this.children=[];this.parentNode=null;this.attrs={};this.dataset={};this.value='';this.disabled=false;this.hidden=false;this.checked=false;this.scrollTop=0;this.textContent='';this.listeners={}; }
  setAttribute(key,value) {this.attrs[key]=value;if(key==='id')this.id=value;if(key.startsWith('data-'))this.dataset[key.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=value;}
  get classList(){return {add:token=>{this.attrs.class=[...(this.attrs.class??'').split(' '),token].join(' ');},remove:token=>{this.attrs.class=(this.attrs.class??'').split(' ').filter(c=>c!==token).join(' ');},toggle:(token,on)=>{on?this.classList.add(token):this.classList.remove(token);}};}
  get isConnected(){return this===document.body||Boolean(this.parentNode?.isConnected);}
  get firstElementChild(){return this.children[0]??null;}
  append(...nodes){for(const node of nodes){node.remove?.();this.children.push(node);node.parentNode=this;}}
  prepend(...nodes){for(const node of [...nodes].reverse()){node.remove?.();this.children.unshift(node);node.parentNode=this;}}
  replaceChildren(...nodes){for(const node of this.children)node.parentNode=null;this.children=[];this.append(...nodes);}
  remove(){if(this.parentNode){this.parentNode.children=this.parentNode.children.filter(n=>n!==this);this.parentNode=null;}}
  matches(selector){if(selector.startsWith('#'))return this.id===selector.slice(1);if(selector.startsWith('.'))return (this.attrs.class??'').split(' ').includes(selector.slice(1));return this.tagName===selector;}
  querySelectorAll(selector){return this.children.flatMap(n=>[...(selector.split(',').some(s=>n.matches(s.trim()))?[n]:[]),...n.querySelectorAll(selector)]);}
  querySelector(selector){return this.querySelectorAll(selector)[0]??null;}
  addEventListener(type,fn){(this.listeners[type]??=[]).push(fn);}
  dispatchEvent(event){this['on'+event.type]?.(event);for(const fn of this.listeners[event.type]??[])fn(event);return !event.defaultPrevented;}
  showModal(){this.open=true;}
  close(){this.open=false;}
  focus(){document.activeElement=this;}
  pause(){}
}

function setup({kind=null,status='pending'}={}){
 globalThis.document={body:new Element('body'),activeElement:null,createElement:tag=>new Element(tag),querySelector(s){return this.body.querySelector(s);},querySelectorAll(s){return this.body.querySelectorAll(s);}};
 const medium=kind==='reuse'?'video':'image',input={projectId:'synthetic',commandId:'original-local',planId:'plan',planRevisionId:'plan-rev',requirementId:'need',...(kind==='reuse'?{originHash:'known-source',usage:'明确复用合成来源'}:{medium:'image',previewHash:'preview',fileHash:'file',source:{description:'保留原文件说明',creator:null,origin:null,permission:'合成许可'}})};
 const records=new Map(kind?[['studio-media-intent/synthetic/'+kind,{input,phase:'unknown'}]]:[]),calls=[];let deny=false,count=0;
 const operation={requestId:input.commandId,status,medium,planId:'plan',planRevisionId:'plan-rev',requirementIds:['need'],summary:{planName:'合成方案'},targets:[],usage:{calls:0,maxCalls:0,active:0,maxConcurrent:0},stopped:status==='stopped',canContinue:false,reason:null};
 const request={scopes:[{planId:'plan',planRevisionId:'plan-rev',requirementIds:['need']}],medium:'image',configuration:{profileId:'image',options:{}},selectionMode:'manual',maxCalls:1,maxConcurrent:1,externalMaterialsAllowed:true,voiceAssignments:[]};
 const catalog={plans:[{objectId:'plan',name:'合成方案',state:{head:'plan-rev'},versions:[{revisionId:'plan-rev',proposal:{shots:[{shotId:'shot',description:'合成镜头'}],cues:[],requirements:[{requirementId:'need',medium,targetType:'shot',targetId:'shot',description:'合成需求'}]}}]}],operations:kind?[operation]:[],actions:['edit','executeAgent','controlAgent'],configuration:{profiles:[{id:'image',label:'合成图片',medium:'image',available:true,options:{}}]},reuseSources:[]};
 const client={get:k=>records.get(k)??null,put(k,v){if(!deny)records.set(k,structuredClone(v));},removeIf(k,v){if(JSON.stringify(records.get(k))===JSON.stringify(v))records.delete(k);},uid:()=>`new-${++count}`,async invoke(method,p){calls.push({method,input:p});if(method==='readMediaState')return structuredClone(catalog);if(method==='prepareMedia')return {ready:true,preparationHash:'same',request};if(method==='readMediaOperation')return structuredClone(operation);if(method==='startMedia')return {status:'running'};if(method==='reuseMedia'){operation.status='complete';return {objectId:'target',revisionId:'candidate'};}throw Error('Unexpected '+method);}};
 const host=document.createElement('main');document.body.append(host);const media=createStudioMedia({client});
 return {records,calls,input,media,deny(value){deny=value;},mount:()=>media.mount({position:{projectId:'synthetic'},catalog:{actions:catalog.actions,episodes:[]}},host,{mode:'prepare'}),async click(s){const target=document.querySelector(s);assert.ok(target,s);assert.equal(target.disabled,false,s+' enabled');await target.onclick();}};
}
test('storage denial before submission preserves generation form and allows retry or cancel',async()=>{
 const s=setup();try{await s.mount();await s.click('#media-generate-image');document.querySelector('#media-generation-external').checked=true;document.querySelector('#media-generation-cost').checked=true;await s.click('#media-generation-preview-button');s.deny(true);await s.click('#media-generation-confirm');
 assert.equal(s.calls.filter(c=>c.method==='startMedia').length,0);assert.equal(document.querySelector('#media-generation-cancel').disabled,false);assert.equal(document.querySelector('#media-generation-dialog-close').disabled,false);assert.match(document.querySelector('.media-dialog-feedback').textContent,/存储.*未提交/);assert.equal(document.querySelector('#media-generation-external').checked,true);assert.equal(document.querySelector('#media-generation-confirm').disabled,false);
 s.deny(false);await s.click('#media-generation-confirm');assert.equal(s.calls.filter(c=>c.method==='startMedia').length,1);assert.equal(document.querySelector('#media-generation-dialog'),null);
 }finally{s.media.destroy();}
});
test('accepted partial reuse is continued once using its preserved input and original request',async()=>{
 const s=setup({kind:'reuse'});try{await s.mount();await s.click('#media-operations');await s.click('#media-pending-reuse-check');assert.equal(document.querySelector('#media-pending-reuse-retry').hidden,false);assert.equal(document.querySelector('#media-pending-reuse-abandon').hidden,true);await s.click('#media-pending-reuse-retry');assert.deepEqual(s.calls.filter(c=>c.method==='reuseMedia').map(c=>c.input),[s.input]);assert.equal(s.records.get('studio-media-intent/synthetic/reuse'),undefined);assert.equal(s.calls.some(c=>c.method==='startMedia'),false);}finally{s.media.destroy();}
});
test('partial file receive asks for the same file and keeps original source fields after reopening',async()=>{
 const s=setup({kind:'import'});try{await s.mount();await s.click('#media-operations');await s.click('#media-pending-import-check');assert.equal(document.querySelector('#media-pending-import-retry').hidden,false);assert.equal(document.querySelector('#media-pending-import-abandon').hidden,true);await s.click('#media-pending-import-retry');assert.ok(document.querySelector('#media-import-dialog'));assert.equal(document.querySelector('#media-import-description').value,s.input.source.description);assert.equal(document.querySelector('#media-import-description').readOnly,true);assert.equal(document.querySelector('#media-import-confirm').disabled,true);assert.deepEqual(s.records.get('studio-media-intent/synthetic/import').input,s.input);await s.click('#media-import-cancel');assert.equal(document.querySelector('#media-import-dialog'),null);}finally{s.media.destroy();}
});
test('unknown or stopped local requests never offer blind re-submission or abandonment',async()=>{
 for(const status of ['unknown','stopped']){const s=setup({kind:'reuse',status});try{await s.mount();await s.click('#media-operations');await s.click('#media-pending-reuse-check');assert.equal(document.querySelector('#media-pending-reuse-retry').hidden,true);assert.equal(document.querySelector('#media-pending-reuse-abandon').hidden,true);assert.equal(s.calls.some(c=>c.method==='reuseMedia'),false);}finally{s.media.destroy();}}
});
