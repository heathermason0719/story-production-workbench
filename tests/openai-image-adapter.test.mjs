import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { openAIImageAdapter } from '../src/openai-image-adapter.mjs';
import { openAIImageConfig } from '../src/openai-image-config.mjs';
import { syntheticPNG } from '../src/image-codec.mjs';
import { canonical,hash } from '../src/contracts.mjs';

const projectId='10000000-0000-4000-8000-000000000001',targetId='10000000-0000-4000-8000-000000000002',targetRevision='10000000-0000-4000-8000-000000000003',sourceId='10000000-0000-4000-8000-000000000004',sourceRevision='10000000-0000-4000-8000-000000000005',attemptId='10000000-0000-4000-8000-000000000006';
const goodPNG=syntheticPNG(1024,1024,7),goodEncoded=goodPNG.toString('base64'),privateMarker='synthetic-private-credential';
function input(config=openAIImageConfig()){
  const request={schema:'image-request/v1',projectId,branchId:'10000000-0000-4000-8000-000000000007',planId:sourceId,planRevisionId:sourceRevision,requirement:{description:'雪中的车站近景',medium:'image'},config:structuredClone(config),inputs:[{objectId:sourceId,revisionId:sourceRevision,role:'image-plan'}]};
  const material=(documentId,revisionId,text)=>({reference:{projectId,documentId,revisionId},source:{documentId,revisionId,imports:[{path:'synthetic-local-import-path'}]},status:'included',representation:{type:'full'},text,textHash:hash(text)});
  const snapshot={schema:'agent-input/v1',project:{name:'synthetic-private-project-metadata'},historicalBasis:{text:'synthetic-private-control-metadata'},materials:[material(targetId,targetRevision,canonical(request)),material(sourceId,sourceRevision,'旅人走入雪中的车站。')]};
  const text=canonical(snapshot);
  return {attemptId,inputHash:hash(text),input:text,request:{policy:{executor:{id:config.provider,version:config.adapterVersion,model:config.model}},binding:{documentId:targetId,expectedHead:targetRevision}},media:{request,requestHash:hash(canonical(request))}};
}
const response=(data={})=>({status:200,remoteId:'req_synthetic',body:JSON.stringify({created:1,data:[{b64_json:goodEncoded}],...data})});
function setSnapshot(value,change){const snapshot=JSON.parse(value.input);change(snapshot);value.input=canonical(snapshot);value.inputHash=hash(value.input);}
function adapter(transport,extra={}){return openAIImageAdapter({config:openAIImageConfig(),getApiKey:()=>privateMarker,transport,...extra});}
async function observe(transport,extra={}){const a=adapter(transport,extra);return a.launch(a.prepare(input(extra.config))).completion;}

test('preparation transmits only authorized exact text and never resolves the credential early',async()=>{
  let credentials=0,calls=0;
  const a=adapter(async()=>{calls++;return response();},{getApiKey:()=>{credentials++;return privateMarker;}}),prepared=a.prepare(input());
  assert.equal(credentials,0);assert.equal(calls,0);
  assert.deepEqual(JSON.parse(prepared.body.prompt).context,[{reference:{projectId,documentId:sourceId,revisionId:sourceRevision},textHash:hash('旅人走入雪中的车站。'),text:'旅人走入雪中的车站。'}]);
  for(const excluded of ['synthetic-local-import-path','synthetic-private-project-metadata','synthetic-private-control-metadata',privateMarker])assert.equal(prepared.body.prompt.includes(excluded),false);
  assert.throws(()=>{prepared.body.n=2;},TypeError);assert.throws(()=>{prepared.submission.request.config.parameters.width=32;},TypeError);
  const result=await a.launch(prepared).completion;
  assert.equal(result.status,'succeeded');assert.equal(credentials,1);assert.equal(calls,1);assert.equal(result.bytes.equals(goodPNG),true);
  const manifest=JSON.parse(result.output.text);
  assert.equal(manifest.contentHash,createHash('sha256').update(goodPNG).digest('hex'));assert.equal(manifest.requestId,attemptId);assert.equal(manifest.remoteId,'req_synthetic');
  assert.deepEqual(result.provenance,{executorId:'openai-images',adapterVersion:'2',cliVersion:'2',model:'gpt-image-2.5-sunburst-2026-09-08',sessionId:'req_synthetic'});
});

test('preparation rejects extra, missing, altered or unproven reference text before credentials or transport',()=>{
  let credentials=0,calls=0;
  const a=adapter(async()=>{calls++;return response();},{getApiKey:()=>{credentials++;return privateMarker;}});
  const changes=[
    s=>s.materials.push({...s.materials[1],reference:{...s.materials[1].reference,documentId:'10000000-0000-4000-8000-000000000009'}}),
    s=>s.materials.pop(),s=>s.materials.push(structuredClone(s.materials[1])),s=>{s.materials[1].status='omitted';},
    s=>{s.materials[1].representation={type:'excerpt',start:0,length:2};},s=>{s.materials[1].text='altered text';},
    s=>{s.materials[1].source.revisionId=targetRevision;},s=>{s.materials[1].reference.projectId=targetId;}
  ];
  for(const change of changes){const value=input();setSnapshot(value,change);assert.throws(()=>a.prepare(value),{code:'IMAGE_CONTEXT_SCOPE_MISMATCH'});}
  const wrongHash=input();wrongHash.inputHash='0'.repeat(64);assert.throws(()=>a.prepare(wrongHash),{code:'IMAGE_CONTEXT_SCOPE_MISMATCH'});
  const wrongRequest=input();wrongRequest.media.requestHash='0'.repeat(64);assert.throws(()=>a.prepare(wrongRequest),{code:'IMAGE_CONTEXT_SCOPE_MISMATCH'});
  const tooLong=input();setSnapshot(tooLong,s=>{s.materials[1].text='字'.repeat(32000);s.materials[1].textHash=hash(s.materials[1].text);});assert.throws(()=>a.prepare(tooLong),{code:'IMAGE_PROMPT_LIMIT'});
  assert.equal(credentials,0);assert.equal(calls,0);
});

test('factory configuration is copied and cannot be retargeted by caller mutation or a different request',()=>{
  const config=structuredClone(openAIImageConfig()),a=adapter(async()=>response(),{config});config.parameters.quality='high';
  assert.equal(a.prepare(input()).body.quality,'low');assert.throws(()=>a.prepare(input(config)),{code:'MEDIA_EXECUTOR_MISMATCH'});
});

test('one attempt is sent at most once by an adapter, including after lost response and read-only query',async()=>{
  let calls=0;const a=adapter(async()=>{calls++;throw Error(privateMarker);}),first=a.prepare(input());
  const result=await a.launch(first).completion;
  assert.equal(result.status,'unknown');assert.equal(result.diagnostic,'IMAGE_RESPONSE_UNCONFIRMED');assert.equal(JSON.stringify(result).includes(privateMarker),false);
  assert.throws(()=>a.launch(first),{code:'IMAGE_SUBMISSION_ALREADY_LAUNCHED'});assert.throws(()=>a.launch(a.prepare(input())),{code:'IMAGE_SUBMISSION_ALREADY_LAUNCHED'});
  assert.equal((await a.query({requestId:attemptId})).status,'unknown');assert.equal(calls,1);
});

test('confirmed HTTP rejection differs from ambiguous timeout, conflict and server errors without retry',async()=>{
  for(const [status,want]of [[400,'failed'],[401,'failed'],[429,'failed'],[408,'unknown'],[409,'unknown'],[500,'unknown'],[502,'unknown'],[302,'unknown']]){
    let calls=0;const result=await observe(async()=>{calls++;return {status,remoteId:'req_rejected',body:privateMarker};});
    assert.equal(result.status,want,String(status));assert.equal(result.diagnostic,'IMAGE_HTTP_'+status);assert.equal(result.output,null);assert.equal(calls,1);assert.equal(JSON.stringify(result).includes(privateMarker),false);
  }
});

test('invalid result count, encoding, response identity or bounded body never supplies usable media',async()=>{
  const variants=[
    ['malformed JSON',()=>({...response(),body:privateMarker})],['null response',()=>({...response(),body:'null'})],['invalid status',()=>({...response(),status:privateMarker})],
    ['empty list',()=>response({data:[]})],['two images',()=>response({data:[{b64_json:goodEncoded},{b64_json:goodEncoded}]})],
    ['object masquerading as array',()=>response({data:{0:{b64_json:goodEncoded},length:1}})],['URL only',()=>response({data:[{url:'https://example.invalid/private'}]})],
    ['non-canonical base64',()=>response({data:[{b64_json:goodEncoded+'='}]})],['unbounded body',()=>({...response(),body:'x'.repeat(Math.ceil(16777216*4/3)+65537)})],
    ['missing remote identity',()=>({...response(),remoteId:null})],['unsafe remote identity',()=>({...response(),remoteId:'bad\nidentity'})]
  ];
  for(const [name,make]of variants){let calls=0;const result=await observe(async()=>{calls++;return make();});assert.equal(result.status,'unknown',name);assert.equal(result.output,null);assert.equal(result.bytes,undefined);assert.equal(calls,1);assert.equal(JSON.stringify(result).includes(privateMarker),false);}
});

test('PNG bytes and actual dimensions are checked independently of response metadata',async()=>{
  const corrupt=Buffer.from(goodPNG);corrupt[32]^=1;
  for(const payload of [
    {data:[{b64_json:Buffer.from('not PNG').toString('base64')}]},{data:[{b64_json:corrupt.toString('base64')}]},
    {data:[{b64_json:syntheticPNG(32,32).toString('base64')}],size:'1024x1024'},
    {output_format:'jpeg'},{size:'1536x1024'}
  ]){const result=await observe(async()=>response(payload));assert.equal(result.status,'unknown');assert.equal(result.bytes,undefined);}
});

for(const [size,width,height]of [['1536x864',1536,864],['864x1536',864,1536]])test('explicit film size '+size+' is submitted and confirmed from decoded PNG',async()=>{
  const config=openAIImageConfig({size}),png=syntheticPNG(width,height,8);let body;
  const result=await observe(async request=>{body=request.body;return response({data:[{b64_json:png.toString('base64')}],size});},{config});
  assert.equal(body.size,size);assert.equal(result.status,'succeeded');const manifest=JSON.parse(result.output.text);assert.equal(manifest.width,width);assert.equal(manifest.height,height);assert.equal(result.bytes.equals(png),true);
  const wrong=await observe(async()=>response({size}),{config});assert.equal(wrong.status,'unknown');assert.equal(wrong.bytes,undefined);
});

test('remote identity contradictions cannot produce a provenance claim',async()=>{
  const result=await observe(async request=>{request.onRemote('req_first');return response();});assert.equal(result.status,'unknown');assert.equal(result.bytes,undefined);
});

test('missing, malformed or failing credential callback prevents any transport call',async()=>{
  let calls=0;
  for(const getApiKey of [()=>'',()=>null,()=>({key:privateMarker}),()=>privateMarker+'\n',()=>{throw Error(privateMarker);}]){
    const result=await observe(async()=>{calls++;return response();},{getApiKey});assert.deepEqual(result,{status:'failed',output:null,usage:null,diagnostic:'IMAGE_CREDENTIAL_UNAVAILABLE'});
  }
  assert.equal(calls,0);
});

test('network remains disabled without an exact trusted flag and no constructor reads credentials',()=>{
  let credentials=0;
  for(const allowNetwork of [false,undefined,'true',1])assert.throws(()=>openAIImageAdapter({config:openAIImageConfig(),getApiKey:()=>{credentials++;return privateMarker;},allowNetwork}),{code:'REAL_IMAGE_AUTHORIZATION_REQUIRED'});
  for(const timeoutMs of [0,-1,Infinity,600001,NaN])assert.throws(()=>adapter(async()=>response(),{timeoutMs}),{code:'INVALID_IMAGE_TIMEOUT'});
  assert.equal(credentials,0);
});

test('cancelling before dispatch sends nothing and records that no submission started',async()=>{
  let calls=0;const a=adapter(async()=>{calls++;return response();}),handle=a.launch(a.prepare(input()));handle.cancel();
  const result=await handle.completion;assert.equal(result.status,'failed');assert.equal(result.diagnostic,'IMAGE_SUBMISSION_NOT_STARTED');assert.equal(calls,0);
});

test('cancellation after dispatch aborts local waiting, remains unknown and does not resubmit',async()=>{
  let calls=0,signal,finish;const events=[];
  const a=adapter(request=>{calls++;signal=request.signal;request.onRemote('req_pending');return new Promise(resolve=>{finish=resolve;});});
  const handle=a.launch(a.prepare(input()),{onEvent:event=>events.push(event)});await Promise.resolve();handle.cancel();const result=await handle.completion;
  assert.equal(signal.aborted,true);assert.equal(result.status,'unknown');assert.equal(result.diagnostic,'IMAGE_CANCEL_UNCONFIRMED');assert.equal(result.output,null);assert.equal(calls,1);
  finish(response());await Promise.resolve();assert.equal(result.output,null);assert.equal(calls,1);assert.deepEqual(events,[{type:'image.remote-identity',thread_id:'req_pending'}]);
});

test('timeout bounds an unresponsive transport and reports unresolved submission',async()=>{
  let calls=0,signal;const result=await observe(request=>{calls++;signal=request.signal;return new Promise(()=>{});},{timeoutMs:5});
  assert.equal(signal.aborted,true);assert.equal(result.status,'unknown');assert.equal(result.diagnostic,'IMAGE_TIMEOUT_UNCONFIRMED');assert.equal(calls,1);
});

test('available token counts stay observations without inventing cached tokens or a money limit',async()=>{
  const valid=await observe(async()=>response({usage:{input_tokens:20,output_tokens:30,total_tokens:50,input_tokens_details:{text_tokens:20,image_tokens:0},secret:privateMarker}}));
  assert.deepEqual(valid.providerUsage,{inputTokens:20,outputTokens:30,totalTokens:50});assert.equal(valid.usage,null);assert.equal(JSON.stringify({...valid,bytes:null}).includes(privateMarker),false);
  for(const usage of [undefined,{input_tokens:-1,output_tokens:3,total_tokens:2},{input_tokens:1,output_tokens:2,total_tokens:4},{input_tokens:1,output_tokens:privateMarker,total_tokens:3}]){
    const result=await observe(async()=>response({usage}));assert.equal(result.status,'succeeded');assert.equal(result.providerUsage,null);assert.equal(result.usage,null);
  }
});

test('built-in HTTP transport uses the fixed generation endpoint and disables redirects',async t=>{
  let calls=0,seen;
  t.mock.method(globalThis,'fetch',async(url,options)=>{calls++;seen={url,options};return new Response(response().body,{status:200,headers:{'x-request-id':'req_synthetic','content-type':'application/json'}});});
  const a=openAIImageAdapter({config:openAIImageConfig(),getApiKey:()=>privateMarker,allowNetwork:true}),result=await a.launch(a.prepare(input())).completion;
  assert.equal(result.status,'succeeded');assert.equal(calls,1);assert.equal(seen.url,'https://api.openai.com/v1/images/generations');assert.equal(seen.options.redirect,'error');assert.equal(seen.options.method,'POST');
  assert.deepEqual(seen.options.headers,{Authorization:'Bearer '+privateMarker,'Content-Type':'application/json','X-Client-Request-Id':attemptId});
  const sent=JSON.parse(seen.options.body);assert.equal(sent.n,1);assert.equal(sent.output_format,'png');assert.equal(sent.response_format,undefined);assert.equal(sent.input_fidelity,undefined);assert.equal(sent.seed,undefined);
  assert.equal(JSON.stringify({...result,bytes:null}).includes(privateMarker),false);
});
