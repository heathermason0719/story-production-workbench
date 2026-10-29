import test from 'node:test';
import assert from 'node:assert/strict';
import { openAIImageConfig,openAIImageOptions,validateOpenAIImageConfig } from '../src/openai-image-config.mjs';

const models=['gpt-image-2.5-sunburst-2026-09-08','gpt-image-2.5-flare-2026-09-08'];
test('ordinary image choices produce exact bounded public configurations including film orientations',()=>{
  for(const model of models)for(const [size,width,height]of [['1024x1024',1024,1024],['1536x1024',1536,1024],['1024x1536',1024,1536],['1536x864',1536,864],['864x1536',864,1536]])for(const quality of ['low','medium','high'])for(const background of ['opaque','transparent']){
    const config=openAIImageConfig({model,size,quality,background});
    assert.deepEqual(config,{provider:'openai-images',adapterVersion:'2',model,parameters:{width,height,seed:null,quality,background,outputFormat:'png'},maxBytes:16777216});
    assert.doesNotThrow(()=>validateOpenAIImageConfig(structuredClone(config)));
  }
  const defaults=openAIImageConfig();
  assert.equal(defaults.model,'gpt-image-2.5-sunburst-2026-09-08');
  assert.deepEqual(defaults.parameters,{width:1024,height:1024,seed:null,quality:'low',background:'opaque',outputFormat:'png'});
});

test('ordinary image configuration rejects unsupported models, arbitrary sizing and credential or endpoint fields',()=>{
  for(const options of [null,[],{model:'gpt-image-1'},{model:'gpt-image-2.5-sunburst'},{model:'arbitrary-provider-model'},{size:'auto'},{size:'256x256'},{size:'4096x4096'},{size:'1536x880'},{size:1024},{quality:'auto'},{quality:'xhigh'},{background:'auto'},{outputFormat:'jpeg'},{seed:2},{endpoint:'https://example.invalid'},{apiKey:'synthetic-private'}])assert.throws(()=>openAIImageConfig(options),{code:'INVALID_OPENAI_IMAGE_CONFIG'});
});

test('persisted image configurations fail closed on altered transport identity, parameters and hidden fields',()=>{
  for(const change of [c=>{c.provider='other';},c=>{c.adapterVersion='1';},c=>{c.model='gpt-image-1.5';},c=>{c.parameters.width=1025;},c=>{c.parameters.height='1024';},c=>{c.parameters.seed=0;},c=>{c.parameters.outputFormat='webp';},c=>{c.parameters.quality='max';},c=>{c.parameters.extra='hidden';},c=>{delete c.parameters.seed;},c=>{c.maxBytes=16777217;},c=>{c.maxBytes=512;},c=>{c.apiKey='synthetic-private';},c=>{delete c.model;}]){
    const config=structuredClone(openAIImageConfig());change(config);
    assert.throws(()=>validateOpenAIImageConfig(config),{code:'INVALID_OPENAI_IMAGE_CONFIG'});
  }
});

test('public choices and returned config cannot be mutated to change subsequent generation',()=>{
  const config=openAIImageConfig();
  assert.throws(()=>{config.parameters.width=32;},TypeError);
  assert.throws(()=>{openAIImageOptions.models[0].id='other';},TypeError);
  const publicCopy=JSON.parse(JSON.stringify(openAIImageOptions));
  publicCopy.sizes[0].width=32;
  assert.equal(openAIImageConfig().parameters.width,1024);
  assert.deepEqual(Object.keys(publicCopy).sort(),['adapterVersion','backgrounds','maxBytes','models','outputFormat','provider','qualities','sizes']);
});
