import test from 'node:test';
import assert from 'node:assert/strict';
import {createMediaRuntime,createMediaRuntimeFromEnvironment} from '../src/media-runtime.mjs';

test('media runtime reads and preparation never discover credentials or enable a default transport',()=>{
 let reads=0;
 const runtime=createMediaRuntime({image:{getApiKey:()=>{reads++;return 'must-not-be-read';}}});
 const description=runtime.describe();
 assert.equal(description.profiles.length,3);
 assert.equal(description.profiles.every(p=>!p.available),true);
 const frozen=runtime.resolve({medium:'image',configuration:{profileId:'openai-image',options:{}}});
 assert.equal(frozen.available,false);
 assert.equal(frozen.reason,'MEDIA_RUNTIME_NOT_CONFIGURED');
 assert.throws(()=>runtime.executor(frozen),/MEDIA_RUNTIME_NOT_CONFIGURED/);
 assert.equal(reads,0);
 assert.equal(description.cost.amountGuaranteed,false);
});

test('trusted configuration admits only fixed profiles and exact frozen adapter configuration',()=>{
 let reads=0;
 const runtime=createMediaRuntime({image:{getApiKey:()=>{reads++;return 'private';},allowNetwork:true}});
 const frozen=runtime.resolve({medium:'image',configuration:{profileId:'openai-image',options:{}}});
 assert.equal(frozen.available,true);
 assert.equal(typeof runtime.executor(frozen).launch,'function');
 assert.equal(reads,0);
 assert.throws(()=>runtime.resolve({medium:'video',configuration:{profileId:'openai-image',options:{}}}),/MEDIA_CONFIGURATION_MISMATCH/);
 assert.throws(()=>runtime.resolve({medium:'image',configuration:{profileId:'openai-image',options:{url:'https://elsewhere.invalid'}}}),/INVALID_MEDIA_CONFIGURATION/);
 assert.throws(()=>runtime.executor({...frozen,config:{...frozen.config,provider:'fake-image'}}),/MEDIA_CONFIGURATION_MISMATCH/);
 assert.throws(()=>createMediaRuntime({image:{getApiKey:()=>'',transport:()=>{}}}),/INVALID_MEDIA_RUNTIME/);
});

test('Wan and Qwen require trusted workspace and network, without credential reads during capability inspection',()=>{
 let reads=0;const host={workspaceId:'configured-workspace',allowNetwork:true,getApiKey:()=>{reads++;return 'private';}};
 const runtime=createMediaRuntime({video:host,audio:host});
 for(const [medium,profileId]of [['video','wan-video'],['audio','qwen-voice']]){
  const frozen=runtime.resolve({medium,configuration:{profileId,options:{}}});
  assert.equal(frozen.available,true);assert.equal(typeof runtime.executor(frozen).prepare,'function');
 }
 assert.equal(reads,0);
 const qwen=runtime.describe().profiles.find(p=>p.id==='qwen-voice');
 assert.equal(qwen.voice.id,'xieshurou_v3.1');
 assert.equal(qwen.voice.label,'谢舒柔');
 assert.ok(qwen.details.some(s=>s.includes('22050')));
 assert.ok(runtime.describe().profiles.find(p=>p.id==='wan-video').details.some(s=>s.includes('5')));
});

test('original launcher environment contract is opt-in and credentials remain lazy',()=>{
 let secrets=0;const env={STORY_MEDIA_NETWORK:'1',STORY_MEDIA_OPENAI:'1',get STORY_OPENAI_API_KEY(){secrets++;throw Error('secret getter called while reading');}};
 const runtime=createMediaRuntimeFromEnvironment(env);
 assert.equal(runtime.describe().profiles.find(p=>p.medium==='image').available,true);
 assert.equal(secrets,0);
 const disabled=createMediaRuntimeFromEnvironment({get STORY_OPENAI_API_KEY(){throw Error('no discovery');}});
 assert.ok(disabled.describe().profiles.every(p=>!p.available));
 assert.equal(secrets,0);
});
