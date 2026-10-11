import test from 'node:test';
import assert from 'node:assert/strict';
import { bailianWanAdapter } from '../src/bailian-wan-adapter.mjs';
import { bailianCosyAdapter } from '../src/bailian-cosy-adapter.mjs';
import { bailianEvent,protocolFacts,wanConfig,cosyConfig } from '../src/bailian-contract.mjs';
import { syntheticVideo } from '../src/video-codec.mjs';
import { syntheticSpeech } from '../src/audio-codec.mjs';
import { reconcileVideo } from '../src/video-runner.mjs';
import { bailianFixture,fakeSocket,probeWorkspace,videoPrompt,speechText } from './bailian-fixture.mjs';
import { createBackup,restoreBackup } from '../src/backup.mjs';
import { join } from 'node:path';
import { Core } from '../src/core.mjs';
import { spawnSync } from 'node:child_process';

const auth={workspaceId:probeWorkspace,getApiKey:()=> 'synthetic-private-key'};
// Independent console-confirmed expectation: do not derive the oracle from the fixture.
const expectedOrigin='https://ws-bbvmt4369h4054cj.cn-beijing.maas.aliyuncs.com';
const reply=(data,status=200)=>({status,bytes:Buffer.from(JSON.stringify(data))});
const runtime=(s,run)=>s.query('executionRun',{runId:run.runId}).workItems[0].attempts[0].runtime;
const recon=(s,run,claim,adapter)=>reconcileVideo({core:s.core,projectId:s.projectId,runId:run.runId,attemptId:claim.attemptId,leaseKey:claim.leaseKey,adapter});
let video,audio;
test.before(()=>{video=syntheticVideo({width:480,height:480,fps:30,frameCount:150});audio=syntheticSpeech({text:speechText});});

test('Bailian disabled by default and frozen native configuration rejects drift',async t=>{
 assert.throws(()=>bailianWanAdapter(auth),{code:'REAL_BAILIAN_AUTHORIZATION_REQUIRED'});
 assert.throws(()=>bailianCosyAdapter(auth),{code:'REAL_BAILIAN_AUTHORIZATION_REQUIRED'});
 const s=await bailianFixture(t,'video'),command=structuredClone(s.batchCommand);command.commandId=crypto.randomUUID();command.payload.config.service.region='ap-southeast-1';
 assert.throws(()=>s.core.execute(command),{code:'INVALID_BAILIAN_CONFIG'});
 command.payload.config=wanConfig(probeWorkspace);command.payload.config.parameters.audio=true;assert.throws(()=>s.core.execute(command),{code:'INVALID_BAILIAN_CONFIG'});
 assert.equal(cosyConfig(probeWorkspace).parameters.voice,'longxiaobai');
});

for(const serial of [false,true])test('Wan async submit query receive exact chain and backup '+serial,async t=>{
 const s=await bailianFixture(t,'video',serial),run=s.prepare(),calls=[],artifacts=[];let phase='PENDING',claim,prepared;
 const adapter=bailianWanAdapter({...auth,onArtifact:a=>artifacts.push(a),transport:async req=>{
  calls.push(req);
  if(req.method==='POST'){assert.equal(req.url,expectedOrigin+'/api/v1/services/aigc/video-generation/video-synthesis');assert.equal(req.headers['X-DashScope-Async'],'enable');assert.equal(req.headers.Authorization,'Bearer synthetic-private-key');assert.deepEqual(req.body,{model:'wan3.0-video',input:{prompt:videoPrompt},parameters:wanConfig(probeWorkspace).parameters});return reply({request_id:'submit-request',output:{task_id:'remote-task',task_status:'PENDING'}});}
  if(req.url.includes('/tasks/')){assert.equal(req.url,expectedOrigin+'/api/v1/tasks/remote-task');assert.equal(req.headers.Authorization,'Bearer synthetic-private-key');return reply({request_id:'query-request',output:{task_id:'remote-task',task_status:phase,video_url:'https://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/result.mp4?secret=not-logged'},usage:phase==='SUCCEEDED'?{video_count:1,duration:5,fps:30}:undefined});}
  assert.deepEqual(req.headers,{});return {status:200,bytes:video};
 }});
 const prepare=adapter.prepare;adapter.prepare=input=>(prepared=prepare(input));
 const submitted=await s.run(run.workId,s.policy,adapter,{onClaim:a=>claim=a});assert.equal(submitted.received.status,'unknown');
 assert.throws(()=>adapter.launch(prepared),{code:'BAILIAN_DUPLICATE_SUBMISSION'});
 assert.equal(calls.length,1);assert.equal(runtime(s,run).observation,null);
 const pending=await recon(s,run,claim,adapter);assert.equal(pending.status,'unknown');
 phase='RUNNING';await recon(s,run,claim,adapter);assert.equal(runtime(s,run).status,'unknown');
 phase='SUCCEEDED';const received=await recon(s,run,claim,adapter);assert.equal(received.status,'succeeded');
 const target=s.query('videoTarget',{objectId:s.batch.targets[0].objectId});assert.equal(target.state.selection,null);assert.equal(target.reviews.length,0);assert.equal(target.candidates.length,1);assert.equal(artifacts[0].transformation,'none');
 assert.equal(calls.filter(c=>c.method==='POST').length,1);assert.equal(target.receipts[0].durationMs,5000);
 const facts=protocolFacts(runtime(s,run).events);assert.ok(facts.some(f=>f.stage==='RUNNING'));assert.ok(facts.some(f=>f.duration===5));assert.ok(facts.some(f=>f.requestId==='submit-request'));
 assert.equal(JSON.stringify(runtime(s,run)).includes('secret='),false);assert.equal(JSON.stringify(runtime(s,run)).includes('synthetic-private-key'),false);
 const restored=join(s.root,'restored'),backup=join(s.root,'backup');createBackup({root:s.root,projectId:s.projectId,destination:backup});restoreBackup({backup,destination:restored});
 const core=new Core(restored);assert.deepEqual(core.query({projectId:s.projectId,type:'videoBytes',attemptId:claim.attemptId}),s.query('videoBytes',{attemptId:claim.attemptId}));
 assert.equal(core.query({projectId:s.projectId,type:'videoTarget',objectId:target.objectId}).state.selection,null);
});

for(const mode of ['lost','401','500','malformed','no-task'])test('Wan '+mode+' response never creates a second submit',async t=>{
 const s=await bailianFixture(t,'video'),run=s.prepare();let calls=0,claim;
 const adapter=bailianWanAdapter({...auth,transport:async()=>{calls++;if(mode==='lost')throw Error('sensitive remote text');if(mode==='malformed')return {status:200,bytes:Buffer.from('broken')};return reply(mode==='no-task'?{}:{code:'InvalidApiKey',request_id:'rejected-id'},Number(mode)||200);}});
 const r=await s.run(run.workId,s.policy,adapter,{onClaim:a=>claim=a});assert.equal(r.received.status,mode==='401'?'failed':'unknown');
 if(mode!=='401'){assert.equal((await recon(s,run,claim,adapter)).status,'unknown');assert.equal(calls,1);}
 assert.equal(s.query('videoTarget',{objectId:s.batch.targets[0].objectId}).candidates.length,0);
 await assert.rejects(()=>s.run(run.workId,s.policy,adapter));assert.equal(calls,1);
});

test('Wan restored adapter queries durable task identity; failed query does not settle generation',async t=>{
 const s=await bailianFixture(t,'video'),run=s.prepare();let claim;
 await s.run(run.workId,s.policy,bailianWanAdapter({...auth,transport:async()=>reply({output:{task_id:'task-persisted',task_status:'PENDING'}})}),{onClaim:a=>claim=a});
 const seen=[];const adapter=bailianWanAdapter({...auth,transport:async r=>{seen.push(r);return reply({code:'InvalidApiKey'},401);}});
 assert.equal((await recon(s,run,claim,adapter)).status,'unknown');assert.equal(seen.length,1);assert.ok(seen[0].url.endsWith('/task-persisted'));assert.equal(seen[0].method,undefined);
});

for(const mode of ['FAILED','CANCELED','UNKNOWN','wrong-task','evil-url','broken-media'])test('Wan remote boundary '+mode,async t=>{
 const s=await bailianFixture(t,'video'),run=s.prepare();let claim,downloads=0,retained=0;
 const adapter=bailianWanAdapter({...auth,onArtifact:()=>retained++,transport:async r=>{
  if(r.method==='POST')return reply({output:{task_id:'task',task_status:'PENDING'}});
  if(r.url.includes('/tasks/'))return reply({output:{task_id:mode==='wrong-task'?'other':'task',task_status:['FAILED','CANCELED','UNKNOWN'].includes(mode)?mode:'SUCCEEDED',video_url:mode==='evil-url'?'http://127.0.0.1/secret':'https://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/a'}});
  downloads++;return {status:200,bytes:Buffer.from('only fake mp4 header')};
 }});
 await s.run(run.workId,s.policy,adapter,{onClaim:a=>claim=a});
 const r=await recon(s,run,claim,adapter);assert.equal(r.status,mode==='FAILED'?'failed':mode==='CANCELED'?'cancelled':'unknown');
 assert.equal(downloads,mode==='broken-media'?1:0);assert.equal(retained,downloads);assert.equal(s.query('videoTarget',{objectId:s.batch.targets[0].objectId}).candidates.length,0);
});

for(const serial of [false,true])test('Cosy duplex exact cue original stream and independent human review '+serial,async t=>{
 const s=await bailianFixture(t,'audio',serial),run=s.prepare(),fake=fakeSocket(audio),artifacts=[];
 const adapter=bailianCosyAdapter({...auth,transport:o=>{assert.equal(o.url,'wss://ws-bbvmt4369h4054cj.cn-beijing.maas.aliyuncs.com/api-ws/v1/inference');assert.equal(o.headers['X-DashScope-WorkSpace'],'ws-bbvmt4369h4054cj');assert.equal(o.headers.Authorization,'Bearer synthetic-private-key');return fake.transport(o);},onArtifact:a=>artifacts.push(a)});
 const r=await s.run(run.workId,s.policy,adapter);assert.equal(r.received.status,'succeeded');
 assert.deepEqual(fake.sent.map(m=>m.header.action),['run-task','continue-task','finish-task']);assert.equal(fake.sent[1].payload.input.text,speechText);assert.equal(fake.sent[0].payload.parameters.voice,'longxiaobai');assert.equal(fake.sent[0].payload.parameters.sample_rate,22050);
 assert.equal(fake.connections,1);const target=s.query('audioTarget',{objectId:s.batch.targets[0].objectId});assert.equal(target.state.selection,null);assert.equal(target.reviews.length,0);assert.equal(target.candidates.length,1);assert.equal(target.receipts[0].rendering.rate,1);assert.deepEqual(artifacts[0].bytes,audio);
 assert.ok(protocolFacts(runtime(s,run).events).some(f=>f.characters===2));assert.equal(runtime(s,run).usage,null);
 const backup=join(s.root,'backup'),root=join(s.root,'restored');createBackup({root:s.root,projectId:s.projectId,destination:backup});restoreBackup({backup,destination:root});
 assert.deepEqual(new Core(root).query({projectId:s.projectId,type:'audioBytes',attemptId:r.attempt}),s.query('audioBytes',{attemptId:r.attempt}));
 assert.equal((await adapter.query()).status,'unknown');
});

for(const mode of ['auth','failure','disconnect','timeout','early-bytes','wrong-id','duplicate-start','bad-wav'])test('Cosy '+mode+' does not create candidate or retry',async t=>{
 const s=await bailianFixture(t,'audio'),run=s.prepare(),fake=fakeSocket(mode==='bad-wav'?Buffer.from('RIFF incomplete'):audio,{mode});
 const adapter=bailianCosyAdapter({...auth,transport:fake.transport,timeoutMs:100});
 const r=await s.run(run.workId,s.policy,adapter);assert.equal(r.received.status,['auth','failure'].includes(mode)?'failed':'unknown');assert.equal(fake.connections,1);
 assert.equal(s.query('audioTarget',{objectId:s.batch.targets[0].objectId}).candidates.length,0);assert.equal((await adapter.query()).status,'unknown');
 await assert.rejects(()=>s.run(run.workId,s.policy,adapter));assert.equal(fake.connections,1);
});

test('provider protocol event excludes secrets and unbounded response fields',()=>{
 const e=bailianEvent({bailian:{path:'wan',stage:'PENDING',taskId:'task',requestId:'https://secret',headers:'secret',message:'secret',duration:5,characters:-1}});
 assert.deepEqual(JSON.parse(e.message),{path:'wan',stage:'PENDING',taskId:'task',duration:5});
});

test('Wan cancellation keeps a later successful original as late without candidate',async t=>{
 const s=await bailianFixture(t,'video'),run=s.prepare();let claim,posts=0;
 const adapter=bailianWanAdapter({...auth,transport:async r=>{if(r.method==='POST'){posts++;return reply({output:{task_id:'late-task',task_status:'PENDING'}});}if(r.url.includes('/tasks/'))return reply({output:{task_id:'late-task',task_status:'SUCCEEDED',video_url:'https://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/late'}});return {status:200,bytes:video};}});
 await s.run(run.workId,s.policy,adapter,{onClaim:a=>claim=a});
 s.control('setUserOverride',{text:'取消合成真实协议目标',scope:{branchId:s.branch,documentIds:[s.batch.targets[0].objectId],responsibility:'video'},mode:'cancel',rule:null,expiresAt:null,supersedes:[],startRevisionId:null});
 const r=await recon(s,run,claim,adapter);assert.equal(r.late,true);assert.equal(posts,1);
 const target=s.query('videoTarget',{objectId:s.batch.targets[0].objectId});assert.equal(target.candidates.length,0);assert.equal(target.receipts.length,1);assert.equal(target.state.selection,null);
});

test('Cosy user takeover stops locally and preserves remote uncertainty and cap',async t=>{
 const s=await bailianFixture(t,'audio'),run=s.prepare(),fake=fakeSocket(audio,{mode:'timeout'});
 const adapter=bailianCosyAdapter({...auth,transport:fake.transport,timeoutMs:5000});
 const pending=s.run(run.workId,s.policy,adapter,{pollMs:10});
 await new Promise(r=>setTimeout(r,20));
 s.control('setUserOverride',{text:'接管人声职责',scope:{branchId:s.branch,documentIds:[s.batch.targets[0].objectId],responsibility:'audio'},mode:'takeover',rule:null,expiresAt:null,supersedes:[],startRevisionId:null});
 const r=await pending;assert.equal(r.cancelSent,true);assert.equal(r.received.status,'cancel_requested');assert.equal(fake.connections,1);assert.equal(s.query('audioTarget',{objectId:s.batch.targets[0].objectId}).candidates.length,0);
});

test('Wan timeout aborts the one submit without query identity or repeat',async t=>{
 const s=await bailianFixture(t,'video'),run=s.prepare();let calls=0;
 const adapter=bailianWanAdapter({...auth,timeoutMs:20,transport:r=>{calls++;return new Promise((_resolve,reject)=>r.signal.addEventListener('abort',()=>reject(Error('timeout')),{once:true}));}});
 const r=await s.run(run.workId,s.policy,adapter);assert.equal(r.received.status,'unknown');assert.equal(calls,1);
});

for(const kind of ['video','audio'])test('API Key record ID cannot substitute for frozen Workspace ID '+kind,async t=>{
 const s=await bailianFixture(t,kind),run=s.prepare(),factory=kind==='video'?bailianWanAdapter:bailianCosyAdapter;
 let wrongKeyReads=0,wrongCalls=0,checked=0;
 const wrong=factory({workspaceId:'6969398',getApiKey:()=>{wrongKeyReads++;return 'synthetic-only';},transport:()=>{wrongCalls++;throw Error('must not send');}});
 const fake=fakeSocket(audio,{mode:'auth'}),adapter=factory({...auth,transport:kind==='video'?async()=>reply({},401):fake.transport}),prepare=adapter.prepare;
 adapter.prepare=input=>{assert.equal(input.media.request.config.service.workspaceId,'ws-bbvmt4369h4054cj');assert.throws(()=>wrong.prepare(input),{code:'MEDIA_EXECUTOR_MISMATCH'});checked++;return prepare(input);};
 await s.run(run.workId,s.policy,adapter);
 assert.equal(checked,1);assert.equal(wrongKeyReads,0);assert.equal(wrongCalls,0);
 if(kind==='video')await assert.rejects(()=>wrong.query({media:{request:{config:wanConfig(probeWorkspace)}},events:[{payload:{event:bailianEvent({bailian:{path:'wan',stage:'submitted',taskId:'old-task'}})}}]}),{code:'MEDIA_EXECUTOR_MISMATCH'});
 assert.equal(wrongKeyReads,0);assert.equal(wrongCalls,0);
});

test('no-flag authorization summary uses the console-confirmed Workspace ID for both paths',()=>{
 const r=spawnSync(process.execPath,['docs/evidence/p4b03/real.mjs'],{encoding:'utf8',env:{PATH:process.env.PATH}});
 assert.equal(r.status,0);const report=JSON.parse(r.stdout),b=report.boundary;
 assert.equal(report.realCallMade,false);assert.equal(report.status,'authorization-required');
 assert.equal(b.workspaceId,'ws-bbvmt4369h4054cj');assert.equal(b.region,'cn-beijing');
 assert.equal(b.video.config.service.workspaceId,b.workspaceId);assert.equal(b.speech.config.service.workspaceId,b.workspaceId);
 assert.equal(b.video.endpoint,expectedOrigin+'/api/v1/services/aigc/video-generation/video-synthesis');
 assert.equal(b.speech.endpoint,'wss://ws-bbvmt4369h4054cj.cn-beijing.maas.aliyuncs.com/api-ws/v1/inference');
 assert.equal(b.video.maxSubmissions,1);assert.equal(b.speech.maxTasks,1);assert.equal(b.freeQuotaVerified,false);
 assert.equal(r.stdout.includes('6969398'),false);
});
