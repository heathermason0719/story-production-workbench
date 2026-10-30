import test from 'node:test';
import assert from 'node:assert/strict';
import {bailianImageConfig,validateImageProviderConfig,validateImageDimensions,imageProviderOptions,registeredOpenAIImageConfig} from '../src/image-provider-config.mjs';
import {validateImageConfig} from '../src/media.mjs';
import {openAIImageAdapter} from '../src/openai-image-adapter.mjs';

test('Bailian single text image models enforce pixel area, ratio and exact supported options',()=>{
 for(const model of ['qwen-image-3.0-pro','qwen-image-3.0','qwen-image-2.1-pro','qwen-image-2.1-turbo','wan2.7-image-pro','wan2.7-image']){
  const c=bailianImageConfig({workspaceId:'synthetic-space',region:'cn-beijing',model,size:'1536x864'});
  validateImageProviderConfig(c);validateImageConfig(c);
  assert.equal(c.parameters.width,1536);assert.equal(c.parameters.outputFormat,'png');
 }
 assert.doesNotThrow(()=>bailianImageConfig({workspaceId:'x',region:'ap-southeast-1',size:'4096x1024'}));
 assert.doesNotThrow(()=>bailianImageConfig({workspaceId:'x',region:'cn-beijing',model:'wan2.7-image-pro',size:'4096x4096'}));
 for(const opts of [{size:'512x511'},{size:'4096x4096'},{size:'4096x256'},{model:'some-other-model'},{size:'100x100'},{region:'us-east-1'},{workspaceId:'x.example.com'},{url:'https://other.invalid'},{n:2},{seed:-1},{promptExtend:'yes'}])assert.throws(()=>bailianImageConfig({workspaceId:'x',region:'cn-beijing',...opts}));
 assert.throws(()=>bailianImageConfig({workspaceId:'x',region:'cn-beijing',model:'wan2.7-image',size:'4096x4096'}));
});

test('service identity stays nonsecret in registered config and cannot alter legacy interpretation',()=>{
 const identity={id:'synthetic-service',revision:2};
 const c=registeredOpenAIImageConfig({},identity);validateImageConfig(c);assert.equal(c.adapterVersion,'3');assert.deepEqual(c.serviceIdentity,identity);
 assert.throws(()=>validateImageProviderConfig({...c,serviceIdentity:{...identity,credentialRef:'private'}}));
 assert.throws(()=>validateImageProviderConfig({...c,serviceIdentity:{...identity,revision:0}}));
 const b=bailianImageConfig({region:'cn-beijing',workspaceId:'x'},identity);assert.deepEqual(b.serviceIdentity,identity);
 assert.throws(()=>openAIImageAdapter({config:b,getApiKey:()=>'',transport:async()=>{}}),{code:'INVALID_OPENAI_IMAGE_CONFIG'});
 assert.equal(JSON.stringify(imageProviderOptions('bailian')).includes('workspaceId'),false);
});

test('Bailian actual dimensions retain provider bounds while old/OpenAI require exact requested size',()=>{
 const b=bailianImageConfig({region:'cn-beijing',workspaceId:'x',model:'wan2.7-image',size:'1536x864'});
 assert.doesNotThrow(()=>validateImageDimensions({width:1536,height:880},b));
 for(const actual of [{width:32,height:32},{width:4096,height:4096},{width:4097,height:1024},{width:4096,height:500}])assert.throws(()=>validateImageDimensions(actual,b));
 const o=registeredOpenAIImageConfig({}, {id:'x',revision:1});assert.throws(()=>validateImageDimensions({width:1024,height:1040},o));
});
