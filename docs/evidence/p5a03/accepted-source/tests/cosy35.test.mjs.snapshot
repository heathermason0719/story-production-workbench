import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync,writeFileSync } from 'node:fs';
import { Core,newId } from '../src/core.mjs';
import { createBackup,restoreBackup } from '../src/backup.mjs';
import { canonical,hash } from '../src/contracts.mjs';
import { bailianVoiceDesign } from '../src/bailian-voice-design.mjs';
import { bailianCosyAdapter } from '../src/bailian-cosy-adapter.mjs';
import { cosy35Config,protocolFacts } from '../src/bailian-contract.mjs';
import { cosy35Model,designBody,validateDesignedVoice } from '../src/cosy-design-contract.mjs';
import { validateAudioConfig } from '../src/audio.mjs';
import { facts } from './p0d-support.mjs';
import { fakeSocket,bailianFixture } from './bailian-fixture.mjs';
import { cosy35Fixture,fixtureDesignedVoice,cosy35Workspace,fixtureVoiceId,designTransport,previewWav } from './cosy35-fixture.mjs';
const auth={workspaceId:cosy35Workspace,getApiKey:()=> 'synthetic-private'};
let design;test.before(async()=>{design=await fixtureDesignedVoice();});
test('design and synthesis remain disabled by default',()=>{assert.throws(()=>bailianVoiceDesign(auth),{code:'REAL_BAILIAN_AUTHORIZATION_REQUIRED'});assert.throws(()=>bailianCosyAdapter({...auth,config:cosy35Config(cosy35Workspace,design)}),{code:'REAL_BAILIAN_AUTHORIZATION_REQUIRED'});});
test('official text design create/base64 preview/query receipt; no clone URL or TTS request',async()=>{
 const calls=[],events=[],artifacts=[],adapter=bailianVoiceDesign({...auth,transport:designTransport({calls}),onArtifact:a=>artifacts.push(a),onEvent:e=>events.push(e)}),r=await adapter.create();
 assert.equal(r.status,'succeeded');assert.equal(calls.length,2);
 assert.deepEqual(calls[0].body,{model:'voice-enrollment',input:{action:'create_voice',target_model:'cosyvoice-v3.5-flash',voice_prompt:'成年女性的中文普通话声音，音色温暖清晰，中等音调，语速自然平稳，吐字准确，适合简短对白。不模仿任何具体人物。',preview_text:'你好，今天阳光很好，我们一起开始这段简短的声音测试。',prefix:'p4b03vd',language_hints:['zh']},parameters:{sample_rate:24000,response_format:'wav'}});
 for(const c of calls){assert.equal(c.url,'https://ws-bbvmt4369h4054cj.cn-beijing.maas.aliyuncs.com/api/v1/services/audio/tts/customization');assert.equal(c.method,'POST');assert.equal(c.headers.Authorization,'Bearer synthetic-private');}
 assert.deepEqual(calls[1].body,{model:'voice-enrollment',input:{action:'query_voice',voice_id:fixtureVoiceId}});assert.equal(r.receipt.kind,'text-design');assert.equal(r.receipt.targetModel,cosy35Model);assert.equal(r.receipt.preview.sampleRate,24000);assert.deepEqual(artifacts[0].bytes,previewWav());assert.equal(r.receipt.preview.contentHash,hash(artifacts[0].bytes));assert.equal(r.receiptHash,hash(canonical(r.receipt)));assert.equal(JSON.stringify(events).includes('synthetic-private'),false);
 await assert.rejects(()=>adapter.create(),{code:'BAILIAN_DUPLICATE_SUBMISSION'});assert.equal(calls.length,2);
});
for(const mode of ['401','500','lost','timeout','malformed','wrong-model','system-voice','foreign-voice','url-preview','bad-preview','wrong-rate','DEPLOYING','UNDEPLOYED','unrecognized','query-lost','query-mismatch'])test('design fails closed, consumes opportunity, never retries: '+mode,async()=>{
 const calls=[],events=[],adapter=bailianVoiceDesign({...auth,timeoutMs:10,transport:designTransport({mode,calls}),onEvent:e=>events.push(e)}),r=await adapter.create();
 assert.notEqual(r.status,'succeeded');assert.equal(r.receipt,null);assert.equal(r.amount,null);assert.equal(r.status,['401','UNDEPLOYED'].includes(mode)?'failed':'unknown');
 const count=calls.length;assert.ok(count<=2);await assert.rejects(()=>adapter.create(),{code:'BAILIAN_DUPLICATE_SUBMISSION'});assert.equal(calls.length,count);assert.equal(JSON.stringify(events).includes('private'),false);
});
for(const field of ['model','voice','workspace','kind','description','preview-hash','status','query-id','rate','clone-url','extra'])test('new model and design identity reject drift: '+field,()=>{
 const c=cosy35Config(cosy35Workspace,design);
 if(field==='model')c.model='cosyvoice-v3-flash';if(field==='voice')c.parameters.voice='longxiaobai';if(field==='workspace')c.voiceDesign.service.workspaceId='6969398';if(field==='kind')c.voiceDesign.kind='voice-clone';if(field==='description')c.voiceDesign.request.input.voice_prompt='替换';if(field==='preview-hash')c.voiceDesign.preview.contentHash='no';if(field==='status')c.voiceDesign.status='DEPLOYING';if(field==='query-id')c.voiceDesign.queryRequestId='https://secret';if(field==='rate')c.parameters.sampleRate=24000;if(field==='clone-url')c.voiceDesign.request.input.url='https://voice-sample';if(field==='extra')c.voiceDesign.extra='x';assert.throws(()=>validateAudioConfig(c));
});
for(const serial of [false,true])test('v3.5 exact design/Cue/VoiceProfile/model stream, candidate and original backup '+serial,async t=>{
 const s=await cosy35Fixture(t,design,serial),run=s.prepare(),wav=previewWav();wav.writeUInt32LE(22050,24);wav.writeUInt32LE(44100,28);
 const fake=fakeSocket(wav),events=[],adapter=bailianCosyAdapter({...auth,config:cosy35Config(cosy35Workspace,design),transport:o=>fake.transport({...o,onMessage:(data,binary)=>{if(!binary){const e=JSON.parse(data);if(e.header.event==='task-finished'){e.header.attributes={request_uuid:'actual-synthetic-request'};e.payload.usage={characters:3};data=JSON.stringify(e);}}o.onMessage(data,binary);}})});
 const r=await s.run(run.workId,s.policy,adapter);assert.equal(r.received.status,'succeeded');assert.equal(fake.connections,1);assert.equal(fake.sent[0].payload.model,'cosyvoice-v3.5-flash');assert.deepEqual(fake.sent[0].payload.parameters,{text_type:'PlainText',voice:fixtureVoiceId,format:'wav',sample_rate:22050,volume:50,rate:1,pitch:1});assert.equal(fake.sent[1].payload.input.text,'你好。');assert.equal(fake.sent.length,3);
 const target=s.query('audioTarget',{objectId:s.batch.targets[0].objectId}),m=target.receipts[0];assert.equal(target.candidates.length,1);assert.equal(target.reviews.length,0);assert.equal(target.state.selection,null);assert.equal(m.model,cosy35Model);assert.equal(m.adapterVersion,'2');assert.equal(m.rendering.voice,fixtureVoiceId);assert.equal(m.voice.revisionId,s.designedVoice.revisionId);assert.equal(m.packaging,undefined);assert.equal(m.contentHash,hash(wav));assert.deepEqual(target.request.config.voiceDesign,design);
 const facts=protocolFacts(s.query('executionRun',{runId:run.runId}).workItems[0].attempts[0].runtime.events);assert.ok(facts.some(e=>e.requestId==='actual-synthetic-request'));assert.equal(facts.filter(e=>e.stage==='usage').at(-1).characters,3);
 assert.throws(()=>s.core.execute(s.command('approveRevision',{branchId:s.branch,objectId:target.objectId,revisionId:r.received.revisionId,expectedSelection:0,baseline:'current',reason:'unsigned'})));
 createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'design-backup')});restoreBackup({backup:join(s.root,'design-backup'),destination:join(s.root,'restored')});const core=new Core(join(s.root,'restored'));assert.deepEqual(core.query({projectId:s.projectId,type:'audioTarget',objectId:target.objectId}),target);assert.deepEqual(core.query({projectId:s.projectId,type:'audioBytes',attemptId:r.attempt}),s.query('audioBytes',{attemptId:r.attempt}));
});
test('v3.5 cannot attach a design to the old system VoiceProfile or mutate v1 configuration',async t=>{
 const s=await bailianFixture(t,'audio'),c=structuredClone(s.batchCommand);c.commandId=newId();c.payload.config=cosy35Config(cosy35Workspace,design);assert.throws(()=>s.core.execute(c),{code:'VOICE_PROFILE_DESIGN_MISMATCH'});assert.equal(s.query('audioTarget',{objectId:s.batch.targets[0].objectId}).request.config.model,'cosyvoice-v1');
});
test('explicit new designed voice preserves old v1 candidate, selection, identity and rolls back batch faults',async t=>{
 const old=await bailianFixture(t,'audio'),one=old.prepare(),wav=previewWav();wav.writeUInt32LE(22050,24);wav.writeUInt32LE(44100,28);
 const r=await old.run(one.workId,old.policy,bailianCosyAdapter({...auth,transport:fakeSocket(wav).transport}));await old.adopt(old.batch.targets[0].objectId,r.received.revisionId);
 const before=old.query('audioTarget',{objectId:old.batch.targets[0].objectId}),s=await cosy35Fixture(t,design,false,{base:old});
 const after=s.query('audioTarget',{objectId:before.objectId});for(const key of ['receipts','candidates','reviews','request'])assert.deepEqual(after[key],before[key]);assert.equal(after.state.selection,before.state.selection);assert.notEqual(s.designedVoice.revisionId,before.request.cue.voice.revisionId);
 const directory=join(s.root,s.projectId),db=new DatabaseSync(join(directory,'metadata.sqlite')),command={...s.batchCommand,commandId:newId()};
 try{for(const table of ['audio_batches','audio_targets','events']){const snapshot=facts(directory);db.exec(`CREATE TRIGGER design_fault BEFORE INSERT ON ${table} BEGIN SELECT RAISE(ABORT,'design-rollback'); END;`);try{assert.throws(()=>s.core.execute(command),/design-rollback/);assert.deepEqual(facts(directory),snapshot);}finally{db.exec('DROP TRIGGER design_fault');}}}finally{db.close();}
 assert.deepEqual(s.core.execute(command),s.core.execute(command));
});
for(const mode of ['failure','disconnect','timeout','wrong-id','early-bytes','duplicate-start','sentinel'])test('v3.5 stream unsafe/unknown boundary '+mode,async t=>{
 const s=await cosy35Fixture(t,design),run=s.prepare(),wav=previewWav();wav.writeUInt32LE(22050,24);wav.writeUInt32LE(44100,28);if(mode==='sentinel'){wav.writeUInt32LE(0x7fffffbf,4);wav.writeUInt32LE(0x7fffff9b,40);}
 const fake=fakeSocket(wav,{mode}),artifacts=[],adapter=bailianCosyAdapter({...auth,config:cosy35Config(cosy35Workspace,design),timeoutMs:30,transport:fake.transport,onArtifact:a=>artifacts.push(a)}),r=await s.run(run.workId,s.policy,adapter);assert.equal(r.received.status,mode==='failure'?'failed':'unknown');assert.equal(fake.connections,1);assert.equal(s.query('audioTarget',{objectId:s.batch.targets[0].objectId}).candidates.length,0);assert.equal((await adapter.query()).status,'unknown');if(mode==='sentinel'){assert.equal(artifacts.length,1);assert.deepEqual(artifacts[0].bytes,wav);}
});
