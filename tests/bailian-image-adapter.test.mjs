import test from 'node:test';
import assert from 'node:assert/strict';
import {bailianImageAdapter} from '../src/bailian-image-adapter.mjs';
import {bailianImageConfig} from '../src/image-provider-config.mjs';
import {syntheticPNG} from '../src/image-codec.mjs';
import {canonical,hash} from '../src/contracts.mjs';
import {mediaFixture} from './media-fixture.mjs';
import {reconcileImage} from '../src/image-runner.mjs';
import {createBackup,restoreBackup} from '../src/backup.mjs';
import {Core} from '../src/core.mjs';
import {join} from 'node:path';
import {facts,contentBytes} from './p0d-support.mjs';

const uuid=n=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0'),secret='synthetic-private-key',task='synthetic-task',signed='https://dashscope-result.oss-cn-beijing.aliyuncs.com/output.png?Signature=private-signed';
const config=opts=>bailianImageConfig({region:'cn-beijing',workspaceId:'synthetic-space',...opts});
function input(c=config(),text='已授权场景原文'){
 const request={schema:'image-request/v1',projectId:uuid(1),branchId:uuid(2),planId:uuid(3),planRevisionId:uuid(4),config:c,requirement:{description:'雪中车站',medium:'image'},inputs:[{objectId:uuid(3),revisionId:uuid(4)}]};
 const material=(documentId,revisionId,text)=>({reference:{projectId:uuid(1),documentId,revisionId},source:{documentId,revisionId},status:'included',representation:{type:'full'},text,textHash:hash(text)});
 const snapshot=canonical({schema:'agent-input/v1',materials:[material(uuid(5),uuid(6),canonical(request)),material(uuid(3),uuid(4),text)]});
 return {attemptId:uuid(7),inputHash:hash(snapshot),input:snapshot,request:{policy:{executor:{id:c.provider,version:c.adapterVersion,model:c.model}},binding:{documentId:uuid(5),expectedHead:uuid(6)}},media:{request,requestHash:hash(canonical(request))}};
}
const json=data=>({status:200,bytes:Buffer.from(JSON.stringify(data))});
const accepted=()=>json({request_id:'synthetic-submit',output:{task_id:task,task_status:'PENDING'}});
const completed=(url=signed)=>json({output:{task_id:task,task_status:'SUCCEEDED',choices:[{finish_reason:'stop',message:{role:'assistant',content:[{type:'image',image:url}]}}]}});
const events=()=>[{payload:{event:{type:'image.remote-identity',sessionId:task}}}];
const query=(a,c=config(),es=events())=>a.query({requestId:uuid(7),media:input(c).media,events:es});

test('async single-image submission pins official path/header and waits for exact same task PNG',async()=>{
 const calls=[];let reads=0;const png=syntheticPNG(1024,1024),a=bailianImageAdapter({config:config(),getApiKey:()=>{reads++;return secret;},transport:async r=>{calls.push(r);return r.method==='POST'?accepted():r.url.includes('/tasks/')?completed():{status:200,bytes:png};}});
 const prepared=a.prepare(input());assert.equal(reads,0);assert.equal(calls.length,0);assert.equal(prepared.body.parameters.n,1);assert.equal(prepared.body.parameters.size,'1024*1024');assert.equal(prepared.body.input.messages[0].content.length,1);assert.match(prepared.body.input.messages[0].content[0].text,/已授权场景原文/);
 const emitted=[];assert.equal((await a.launch(prepared,{onEvent:e=>emitted.push(e)}).completion).status,'unknown');
 assert.deepEqual(emitted,[{type:'image.remote-identity',thread_id:task}]);assert.equal(calls[0].headers['X-DashScope-Async'],'enable');assert.equal(calls[0].url,'https://synthetic-space.cn-beijing.maas.aliyuncs.com/api/v1/services/aigc/image-generation/generation');
 const r=await query(a);assert.equal(r.status,'succeeded');assert.equal(r.bytes.equals(png),true);assert.equal(JSON.parse(r.output.text).contentHash,hash(png));assert.equal(r.provenance.sessionId,task);assert.deepEqual(calls[2].headers,{});assert.equal(calls[1].url,'https://synthetic-space.cn-beijing.maas.aliyuncs.com/api/v1/tasks/'+task);
 assert.throws(()=>a.launch(prepared));assert.equal(calls.filter(c=>c.method==='POST').length,1);assert.equal(JSON.stringify({...r,bytes:null}).includes('private'),false);
});

test('missing/conflicting task and wrong returned task never download or resubmit',async()=>{
 let calls=0;const a=bailianImageAdapter({config:config(),getApiKey:()=>secret,transport:async()=>{calls++;return json({output:{task_id:'wrong-task',task_status:'SUCCEEDED'}});}});
 assert.equal((await query(a,config(),[])).status,'unknown');assert.equal(calls,0);
 assert.equal((await query(a,config(),[...events(),{payload:{event:{type:'image.remote-identity',sessionId:'different'}}}])).status,'unknown');assert.equal(calls,0);
 assert.equal((await query(a)).status,'unknown');assert.equal(calls,1);
});

test('rejects overlong Wan prompts without truncating or resolving key',()=>{
 let reads=0;const c=config({model:'wan2.7-image'}),a=bailianImageAdapter({config:c,getApiKey:()=>{reads++;return secret;},transport:async()=>accepted()});
 assert.throws(()=>a.prepare(input(c,'字'.repeat(5000))),{code:'IMAGE_PROMPT_LIMIT'});assert.equal(reads,0);
});

test('download host, redirects, result count and actual PNG are independently guarded',async()=>{
 for(const variant of ['https://attacker.invalid/x','http://dashscope-result.oss-cn-beijing.aliyuncs.com/x','https://dashscope-result.oss-cn-beijing.aliyuncs.com.evil.invalid/x','https://user:pass@dashscope-result.oss-cn-beijing.aliyuncs.com/x','bad-bytes','wrong-size','two-results','redirect-evil','redirect-loop']){
  let downloads=0;const a=bailianImageAdapter({config:config(),getApiKey:()=>secret,transport:async r=>{
   if(r.url.includes('/tasks/')){if(variant==='two-results'){const o=completed();const v=JSON.parse(o.bytes);v.output.choices.push(v.output.choices[0]);return json(v);}return completed(variant.startsWith('http')?variant:signed);}
   downloads++;assert.deepEqual(r.headers,{});
   if(variant.startsWith('redirect'))return {status:302,bytes:Buffer.alloc(0),headers:{location:variant==='redirect-evil'?'https://evil.invalid/x':signed}};
   return {status:200,bytes:variant==='bad-bytes'?Buffer.from('not PNG'):syntheticPNG(32,32)};
  }});
  const r=await query(a);assert.equal(r.status,'unknown',variant);assert.equal(r.bytes,undefined);assert.equal(JSON.stringify(r).includes('private'),false);assert.ok(downloads<=3);
 }
});

test('bounded trusted redirect preserves no credentials and Wan real resolution metadata',async()=>{
 const c=config({model:'wan2.7-image',size:'1536x864'}),png=syntheticPNG(1536,880),calls=[];
 const a=bailianImageAdapter({config:c,getApiKey:()=>secret,transport:async r=>{calls.push(r);if(r.url.includes('/tasks/'))return completed();if(calls.length===2)return {status:302,bytes:Buffer.alloc(0),headers:{location:'https://dashscope-next.oss-cn-beijing.aliyuncs.com/final.png'}};return {status:200,bytes:png};}});
 const r=await query(a,c);assert.equal(r.status,'succeeded');assert.equal(JSON.parse(r.output.text).height,880);assert.deepEqual(calls.slice(1).map(c=>c.headers),[{},{}]);
});

test('cancel and timeout bound an unresponsive transport and never retry',async()=>{
 let calls=0;const a=bailianImageAdapter({config:config(),getApiKey:()=>secret,timeoutMs:5,transport:async()=>{calls++;return new Promise(()=>{});}});
 const r=await a.launch(a.prepare(input())).completion;assert.equal(r.status,'unknown');assert.equal(calls,1);
 const b=bailianImageAdapter({config:config(),getApiKey:()=>secret,transport:async()=>{calls++;return accepted();}}),h=b.launch(b.prepare(input()));h.cancel();assert.equal((await h.completion).status,'failed');assert.equal(calls,1);
});

test('HTTP failures, missing credential, network flag and provider body are sanitized',async()=>{
 assert.throws(()=>bailianImageAdapter({config:config(),getApiKey:()=>secret}));
 for(const [status,want] of [[401,'failed'],[408,'unknown'],[500,'unknown']]){const a=bailianImageAdapter({config:config(),getApiKey:()=>secret,transport:async()=>({status,bytes:Buffer.from(secret)})});const r=await a.launch(a.prepare(input())).completion;assert.equal(r.status,want);assert.equal(JSON.stringify(r).includes(secret),false);}
 let calls=0;const a=bailianImageAdapter({config:config(),getApiKey:()=>{throw Error(secret);},transport:async()=>{calls++;return accepted();}});assert.equal((await a.launch(a.prepare(input())).completion).status,'failed');assert.equal(calls,0);
});

test('original image runner receives Bailian PNG and preserves actual adjusted Wan dimensions',async t=>{
 const c=bailianImageConfig({region:'cn-beijing',workspaceId:'synthetic-space',model:'wan2.7-image',size:'1536x864'},{id:'synthetic-service',revision:1}),s=await mediaFixture(t,false,c),png=syntheticPNG(1536,880);
 const a=bailianImageAdapter({config:c,getApiKey:()=>secret,transport:async r=>r.method==='POST'?accepted():r.url.includes('/tasks/')?completed():{status:200,bytes:png}});
 const one=s.prepare();let claim;const run=await s.run(one.workId,s.policy,a,{onClaim:value=>{claim=value;}});assert.equal(run.received.status,'unknown');
 const received=await reconcileImage({core:s.core,projectId:s.projectId,runId:one.runId,attemptId:claim.attemptId,adapter:a,leaseKey:claim.leaseKey});assert.equal(received.status,'succeeded');
 const target=s.query('imageTarget',{objectId:s.batch.targets[0].objectId});assert.equal(target.candidates.length,1);assert.equal(target.receipts[0].height,880);assert.equal(target.request.config.parameters.height,864);
 assert.equal(Buffer.from(s.query('imageBytes',{attemptId:claim.attemptId}).base64,'base64').equals(png),true);
 const backup=join(s.root,'image-backup'),destination=join(s.root,'image-restored'),before=facts(join(s.root,s.projectId)),bytes=contentBytes(join(s.root,s.projectId));
 createBackup({root:s.root,projectId:s.projectId,destination:backup});restoreBackup({backup,destination});
 assert.deepEqual(facts(join(destination,s.projectId)),before);assert.deepEqual(contentBytes(join(destination,s.projectId)),bytes);
 const reopened=new Core(destination);assert.deepEqual(reopened.query({projectId:s.projectId,type:'imageTarget',objectId:target.objectId}),target);
});

test('native HTTP protocol keeps Singapore submission/query fixed and redirects downloads manually',async t=>{
 const c=config({region:'ap-southeast-1',model:'wan2.7-image'}),calls=[],png=syntheticPNG(1024,1024),url='https://dashscope-result-sg.oss-ap-southeast-1.aliyuncs.com/image.png';
 t.mock.method(globalThis,'fetch',async(address,options)=>{
  calls.push({address,options});
  if(options.method==='POST')return new Response(accepted().bytes,{status:200});
  if(address.includes('/tasks/'))return new Response(completed(url).bytes,{status:200});
  if(calls.length===3)return new Response(null,{status:302,headers:{location:'https://dashscope-final-sg.oss-ap-southeast-1.aliyuncs.com/final.png'}});
  return new Response(png,{status:200});
 });
 const a=bailianImageAdapter({config:c,getApiKey:()=>secret,allowNetwork:true});await a.launch(a.prepare(input(c))).completion;const r=await query(a,c);assert.equal(r.status,'succeeded');
 assert.equal(calls.length,4);assert.equal(calls.every(c=>c.options.redirect==='manual'),true);assert.equal(calls[0].address,'https://synthetic-space.ap-southeast-1.maas.aliyuncs.com/api/v1/services/aigc/image-generation/generation');
 const body=JSON.parse(calls[0].options.body);assert.equal(body.parameters.enable_sequential,false);assert.equal(body.parameters.thinking_mode,false);assert.equal(body.parameters.prompt_extend,undefined);
 assert.deepEqual(calls.slice(2).map(c=>c.options.headers),[{},{}]);
});
