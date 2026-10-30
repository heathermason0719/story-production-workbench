import test from 'node:test';
import assert from 'node:assert/strict';
import {createMediaRuntime} from '../src/media-runtime.mjs';
import {validateImageConfig} from '../src/media.mjs';

function fixture(){
 let reads=0,current=1,enabled=true;
 const records=new Map([['owner',new Map([[1,{id:'synthetic-service',name:'图片服务',provider:'bailian',enabled:true,region:'beijing',workspaceId:'original-space',revision:1,hasSecret:true}],[2,{id:'synthetic-service',name:'新配置',provider:'bailian',enabled:true,region:'singapore',workspaceId:'new-space',revision:2,hasSecret:true}]])],['other',new Map()]]);
 const registry={read:({actorId})=>({version:current,services:[...records.get(actorId)?.values()??[]].filter(s=>s.revision===current).map(s=>({...s,enabled})),defaults:{image:{serviceId:'synthetic-service',revision:1,model:'qwen-image-3.0-pro',options:{size:'1536x864'}}}}),resolve:({actorId,serviceId,revision})=>{const service=records.get(actorId)?.get(revision??current);if(!service||service.id!==serviceId||revision===undefined&&!enabled)throw Error('SERVICE_NOT_AVAILABLE');return {service,getApiKey:()=>{reads++;return 'synthetic-key-'+service.revision;}};}};
 return {registry,get reads(){return reads;},change:()=>{current=2;},disable:()=>{enabled=false;}};
}

test('registered profiles describe only same actor and never touch credentials or transports',()=>{
 const f=fixture();let network=0;const runtime=createMediaRuntime({registry:f.registry,actorId:'owner',transports:{bailian:async()=>{network++;}}});
 const d=runtime.describe();assert.equal(d.profiles.length,3);assert.equal(d.profiles[0].id,'service:synthetic-service:1:image');assert.equal(d.defaults.image.profileId,d.profiles[0].id);assert.equal(d.defaults.image.options.size,'1536x864');
 assert.equal(runtime.forActor('other').describe().profiles.length,0);assert.equal(f.reads,0);assert.equal(network,0);
 const frozen=runtime.resolve({medium:'image',configuration:d.defaults.image});validateImageConfig(frozen.config);assert.deepEqual(frozen.config.serviceIdentity,{id:'synthetic-service',revision:1});assert.equal(frozen.config.service.workspaceId,'original-space');assert.equal(typeof runtime.executor(frozen).prepare,'function');assert.equal(f.reads,0);
});

test('new preparation rejects stale or disabled profiles while admitted frozen executor uses original route',()=>{
 const f=fixture(),runtime=createMediaRuntime({registry:f.registry,actorId:'owner',allowNetwork:true}),choice={profileId:'service:synthetic-service:1:image',options:{}};
 const frozen=runtime.resolve({medium:'image',configuration:choice});f.change();
 assert.throws(()=>runtime.resolve({medium:'image',configuration:choice}));
 assert.equal(runtime.resolve({medium:'image',configuration:choice,historical:true}).config.service.workspaceId,'original-space');assert.equal(typeof runtime.executor(frozen).query,'function');assert.equal(f.reads,0);
 assert.equal(runtime.describe().profiles.some(p=>p.medium==='video'),false);assert.equal(runtime.describe().profiles.some(p=>p.medium==='audio'),false);
 f.disable();assert.throws(()=>runtime.resolve({medium:'image',configuration:{profileId:'service:synthetic-service:2:image',options:{}}}));assert.equal(typeof runtime.executor(frozen).prepare,'function');
 assert.equal(runtime.describe().defaultProfileIds.image,'service:synthetic-service:1:image');assert.equal(runtime.describe().defaults.image,null);
 assert.throws(()=>runtime.forActor('other').executor(frozen));
});

test('registered OpenAI pins identity and strict original image options; no actor means no profiles',()=>{
 const service={id:'openai-service',name:'OpenAI',revision:2,provider:'openai',enabled:true,hasSecret:true};let reads=0;
 const registry={read:()=>({services:[service],defaults:{}}),resolve:()=>({service,getApiKey:()=>{reads++;return 'private';}})};
 const base=createMediaRuntime({registry,allowNetwork:true});assert.equal(base.describe().profiles.length,0);
 const runtime=base.forActor('owner'),r=runtime.resolve({medium:'image',configuration:{profileId:'service:openai-service:2:image',options:{quality:'high'}}});
 assert.equal(r.config.adapterVersion,'3');assert.deepEqual(r.config.serviceIdentity,{id:'openai-service',revision:2});assert.equal(r.config.parameters.quality,'high');assert.equal(typeof runtime.executor(r).launch,'function');assert.equal(reads,0);
 assert.throws(()=>runtime.resolve({medium:'image',configuration:{profileId:r.profileId,options:{url:'https://evil.invalid'}}}));
});
