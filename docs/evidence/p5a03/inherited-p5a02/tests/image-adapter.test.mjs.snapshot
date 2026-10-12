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
