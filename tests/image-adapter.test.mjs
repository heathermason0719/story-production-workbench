import test from 'node:test';
import { assert } from './support.mjs';
import { mediaFixture } from './media-fixture.mjs';
import { openAIImageAdapter,openAIImageProbeConfig } from '../src/openai-image-adapter.mjs';
import { syntheticPNG } from '../src/image-codec.mjs';
import { canonical } from '../src/contracts.mjs';
import { facts } from './p0d-support.mjs';
import { join } from 'node:path';
test('real image adapter stays disabled by default and injected transport receives exact frozen request without persisting credentials',async t=>{
 assert.throws(()=>openAIImageAdapter(),/REAL_IMAGE_AUTHORIZATION_REQUIRED/);
 const s=await mediaFixture(t,false,openAIImageProbeConfig);let calls=0,seen;
 const adapter=openAIImageAdapter({getApiKey:()=> 'synthetic-private-credential',transport:async p=>{calls++;seen=p;assert.equal(p.apiKey,'synthetic-private-credential');p.onRemote('req_synthetic');return {status:200,remoteId:'req_synthetic',body:JSON.stringify({data:[{b64_json:syntheticPNG(1024,1024,3).toString('base64')}]})};}});
 const one=s.prepare(),r=await s.run(one.workId,s.policy,adapter);assert.equal(r.received.status,'succeeded');assert.equal(calls,1);assert.equal(seen.body.model,openAIImageProbeConfig.model);assert.equal(seen.body.n,1);assert.equal(seen.body.size,'1024x1024');assert.equal(seen.body.output_format,'png');assert.equal(seen.requestId,r.attempt);assert.ok(seen.body.prompt.includes('车站近景'));assert.equal(canonical(facts(join(s.root,s.projectId))).includes('synthetic-private-credential'),false);
 assert.equal((await adapter.query({requestId:r.attempt})).status,'unknown');
});
for(const mode of ['lost-response','url-only','wrong-type','too-many-results','credential-missing'])test('real adapter fixture '+mode+' never retries or declares usable media',async t=>{
 const s=await mediaFixture(t,false,openAIImageProbeConfig);let calls=0;
 const adapter=openAIImageAdapter({getApiKey:()=>mode==='credential-missing'?'':'synthetic-private-credential',transport:async()=>{calls++;if(mode==='lost-response')throw Error('synthetic network ambiguity');return {status:200,remoteId:'req_fixture',body:JSON.stringify({data:mode==='too-many-results'?[{},{}]:[mode==='url-only'?{url:'https://example.invalid/no-download'}:{b64_json:Buffer.from('not an image').toString('base64')}]})};}});
 const one=s.prepare(),r=await s.run(one.workId,s.policy,adapter);assert.equal(r.received.status,mode==='credential-missing'?'failed':'unknown');assert.equal(calls,mode==='credential-missing'?0:1);assert.equal(s.query('imageTarget',{objectId:s.batch.targets[0].objectId}).receipts.length,0);
});

test('ordinary image configuration controls the frozen request and retains the original media execution identity',async t=>{
 const config={provider:'openai-images',adapterVersion:'2',model:'gpt-image-2.5-flare-2026-09-08',parameters:{width:1536,height:1024,seed:null,quality:'medium',background:'transparent',outputFormat:'png'},maxBytes:16777216};
 const s=await mediaFixture(t,false,config);let calls=0,seen;
 const adapter=openAIImageAdapter({config,getApiKey:()=> 'synthetic-private-credential',transport:async request=>{
   calls++;seen=request;
   return {status:200,remoteId:'req_ordinary',body:JSON.stringify({created:1,output_format:'png',size:'1536x1024',quality:'medium',background:'transparent',data:[{b64_json:syntheticPNG(1536,1024,5).toString('base64')}],usage:{input_tokens:25,output_tokens:75,total_tokens:100,input_tokens_details:{text_tokens:25,image_tokens:0}}})};
 }});
 const one=s.prepare(),result=await s.run(one.workId,s.policy,adapter);
 assert.equal(result.received.status,'succeeded');assert.equal(calls,1);
 assert.deepEqual({...seen.body,prompt:null},{model:'gpt-image-2.5-flare-2026-09-08',prompt:null,n:1,size:'1536x1024',quality:'medium',background:'transparent',output_format:'png',moderation:'auto'});
 const manifest=JSON.parse(result.observed.output.text);
 assert.equal(manifest.width,1536);assert.equal(manifest.height,1024);assert.equal(manifest.adapterVersion,'2');assert.equal(manifest.model,'gpt-image-2.5-flare-2026-09-08');
 assert.deepEqual(result.observed.providerUsage,{inputTokens:25,outputTokens:75,totalTokens:100});assert.equal(result.observed.usage,null);
 assert.equal(canonical(facts(join(s.root,s.projectId))).includes('synthetic-private-credential'),false);
});
