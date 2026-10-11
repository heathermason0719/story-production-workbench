import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Core,newId } from '../src/core.mjs';
import { hash } from '../src/contracts.mjs';
import { createBackup,restoreBackup } from '../src/backup.mjs';
import { bailianQwenSpeech } from '../src/bailian-qwen-speech.mjs';
import { qwenSpeechConfig,qwenAudioDownload,requireQwenCompletion } from '../src/qwen-speech-contract.mjs';
import { protocolFacts } from '../src/bailian-contract.mjs';
import { validateAudioConfig } from '../src/audio.mjs';
import { qwenFixture,qwenTransport,qwenWorkspace,qwenFixtureWav } from './qwen-speech-fixture.mjs';
import { bailianFixture,fakeSocket } from './bailian-fixture.mjs';
import { bailianCosyAdapter } from '../src/bailian-cosy-adapter.mjs';
import { facts } from './p0d-support.mjs';
const auth={workspaceId:qwenWorkspace,getApiKey:()=> 'synthetic-private-key'};
test('Qwen local stop and duplicate launch never imply remote cancel or another submission',async t=>{
 const s=await qwenFixture(t),calls=[],adapter=bailianQwenSpeech({...auth,transport:qwenTransport({mode:'timeout',calls})});
 let handle;const wrapped={...adapter,launch(p,c){handle=adapter.launch(p,c);assert.throws(()=>adapter.launch(p,c),{code:'BAILIAN_DUPLICATE_SUBMISSION'});setTimeout(()=>handle.cancel(),5);return handle;}};
 const r=await s.run(s.prepare().workId,s.policy,wrapped);assert.equal(r.received.status,'unknown');assert.equal(calls.length,1);assert.equal((await adapter.query()).status,'unknown');assert.equal(s.query('audioTarget',{objectId:s.batch.targets[0].objectId}).candidates.length,0);
});
test('Qwen missing durable HTTP completion rolls back receipt and candidate',async t=>{
 const s=await qwenFixture(t),one=s.prepare(),adapter=bailianQwenSpeech({...auth,transport:qwenTransport()}),wrapped={...adapter,launch(p,c){return adapter.launch(p,{onEvent:e=>{if(e.bailian.stage!=='response-complete')c.onEvent(e);}});}};
 await assert.rejects(s.run(one.workId,s.policy,wrapped),{code:'MEDIA_HTTP_COMPLETION_REQUIRED'});const target=s.query('audioTarget',{objectId:s.batch.targets[0].objectId});assert.equal(target.receipts.length,0);assert.equal(target.candidates.length,0);assert.equal(target.state.selection,null);
});
for(const mode of ['response-limit','media-limit','unsafe-url','bad-usage'])test('Qwen bounded and sanitized protocol '+mode,async t=>{
 const calls=[],s=await qwenFixture(t),base=qwenTransport({mode,calls,url:mode==='unsafe-url'?'https://evil.invalid/secret':'https://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/synthetic'});
 const adapter=bailianQwenSpeech({...auth,transport:async r=>{const response=await base(r);if(mode==='response-limit'&&r.method==='POST')response.bytes=Buffer.alloc(65537);if(mode==='media-limit'&&r.method==='GET')response.bytes=Buffer.alloc(4*1024*1024+1);return response;}}),one=s.prepare(),r=await s.run(one.workId,s.policy,adapter);
 assert.equal(r.received.status,mode==='bad-usage'?'succeeded':'unknown');if(mode==='unsafe-url')assert.equal(calls.length,1);if(mode==='bad-usage')assert.equal(protocolFacts(s.query('executionRun',{runId:one.runId}).workItems[0].attempts[0].runtime.events).filter(e=>e.stage==='usage').length,0);
});
test('Qwen provider disabled by default; workspace mismatch rejected before key',()=>{
 assert.throws(()=>bailianQwenSpeech(auth),{code:'REAL_BAILIAN_AUTHORIZATION_REQUIRED'});assert.throws(()=>bailianQwenSpeech({...auth,config:qwenSpeechConfig('ws-other'),getApiKey:()=>assert.fail('key'),transport:qwenTransport()}),{code:'MEDIA_EXECUTOR_MISMATCH'});
});
for(const serial of [false,true])test('Qwen HTTP exact system voice and complete original bytes form independent candidate '+serial,async t=>{
 const s=await qwenFixture(t,serial),one=s.prepare(),calls=[],artifacts=[],adapter=bailianQwenSpeech({...auth,transport:qwenTransport({calls}),onArtifact:a=>artifacts.push(a)}),r=await s.run(one.workId,s.policy,adapter);
 assert.equal(r.received.status,'succeeded');assert.equal(calls.length,2);assert.equal(calls[0].url,`https://${qwenWorkspace}.cn-beijing.maas.aliyuncs.com/api/v1/services/audio/tts/SpeechSynthesizer`);assert.deepEqual(calls[0].body,{model:'qwen-audio-3.1-tts-flash',input:{text:'你好。',voice:'xieshurou_v3.1',format:'wav',sample_rate:22050,rate:1,pitch:1,volume:50}});assert.equal(calls[0].headers.Authorization,'Bearer synthetic-private-key');assert.deepEqual(calls[1].headers,{});assert.equal(calls[1].method,'GET');
 const target=s.query('audioTarget',{objectId:s.batch.targets[0].objectId}),m=target.receipts[0];assert.equal(target.candidates.length,1);assert.equal(target.reviews.length,0);assert.equal(target.state.selection,null);assert.equal(m.remoteId,'qwen-request');assert.equal(m.rendering.voice,'xieshurou_v3.1');assert.equal(m.voice.revisionId,s.systemVoice.revisionId);assert.equal(m.contentHash,hash(qwenFixtureWav()));assert.equal(m.packaging,undefined);assert.deepEqual(artifacts[0].bytes,qwenFixtureWav());
 const events=s.query('executionRun',{runId:one.runId}).workItems[0].attempts[0].runtime.events,protocol=protocolFacts(events);assert.equal(protocol.find(e=>e.stage==='usage').total_tokens,28);assert.doesNotMatch(JSON.stringify(events),/synthetic-private-key|synthetic-signature|https:/);requireQwenCompletion(events,m);
 for(const stage of ['submit-intent','response-complete','download-source','original-bytes'])assert.throws(()=>requireQwenCompletion(events.filter(e=>!JSON.stringify(e).includes(stage)),m),{code:'MEDIA_HTTP_COMPLETION_REQUIRED'});
 assert.throws(()=>s.core.execute(s.command('approveRevision',{branchId:s.branch,objectId:target.objectId,revisionId:r.received.revisionId,expectedSelection:0,baseline:'current',reason:'unsigned'})));
 createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'backup')});restoreBackup({backup:join(s.root,'backup'),destination:join(s.root,'restore')});const restored=new Core(join(s.root,'restore'));assert.deepEqual(restored.query({projectId:s.projectId,type:'audioTarget',objectId:target.objectId}),target);
 await assert.rejects(s.run(one.workId,s.policy,adapter));assert.equal(calls.length,2);
 await s.adopt(target.objectId,r.received.revisionId);const adopted=s.query('audioTarget',{objectId:target.objectId});assert.equal(adopted.state.selection,r.received.revisionId);createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'after-review')});restoreBackup({backup:join(s.root,'after-review'),destination:join(s.root,'review-restored')});assert.deepEqual(new Core(join(s.root,'review-restored')).query({projectId:s.projectId,type:'audioTarget',objectId:target.objectId}),adopted);
});
for(const mode of ['401','403','500','malformed','unfinished','missing-id','missing-audio-id','inline-data','download-lost','expired','redirect','lost','timeout'])test('Qwen failure or unknown never retries: '+mode,async t=>{
 const s=await qwenFixture(t),one=s.prepare(),calls=[],adapter=bailianQwenSpeech({...auth,timeoutMs:30,transport:qwenTransport({mode,calls})}),r=await s.run(one.workId,s.policy,adapter);assert.equal(r.received.status,['401','403'].includes(mode)?'failed':'unknown');assert.equal(calls.filter(c=>c.method==='POST').length,1);assert.equal(s.query('audioTarget',{objectId:s.batch.targets[0].objectId}).candidates.length,0);assert.equal((await adapter.query()).status,'unknown');assert.equal(calls.filter(c=>c.method==='POST').length,1);
});
for(const fault of ['one-sentinel','wrong-rate','truncated','header-only','silence'])test('Qwen incompatible original retained without repair: '+fault,async t=>{
 let bytes=qwenFixtureWav();if(fault==='one-sentinel'){bytes.writeUInt32LE(0x7fffffbf,4);}if(fault==='wrong-rate'){bytes.writeUInt32LE(24000,24);bytes.writeUInt32LE(48000,28);}if(fault==='truncated')bytes=bytes.subarray(0,100);if(fault==='header-only')bytes=bytes.subarray(0,44);if(fault==='silence')bytes.fill(0,44);
 const s=await qwenFixture(t),one=s.prepare(),artifacts=[],r=await s.run(one.workId,s.policy,bailianQwenSpeech({...auth,transport:qwenTransport({bytes}),onArtifact:a=>artifacts.push(a)}));assert.equal(r.received.status,'unknown');assert.deepEqual(artifacts[0].bytes,bytes);assert.equal(artifacts[0].transformation,'none');assert.equal(s.query('audioTarget',{objectId:s.batch.targets[0].objectId}).candidates.length,0);
});
const host='dashscope-result-bj.oss-cn-beijing.aliyuncs.com';
test('documented HTTP OSS URL is upgraded explicitly, with original and transport URL hashes',async t=>{
 const url=`http://${host}/x.wav?signature=synthetic`,source=qwenAudioDownload(url);assert.equal(source.httpsUpgrade,1);assert.equal(source.sourceHash,hash(url));assert.equal(source.url,url.replace('http:','https:'));const s=await qwenFixture(t),calls=[];assert.equal((await s.run(s.prepare().workId,s.policy,bailianQwenSpeech({...auth,transport:qwenTransport({url,calls})}))).received.status,'succeeded');assert.equal(calls[1].url,source.url);assert.deepEqual(calls[1].headers,{});
});
for(const url of [`https://${host}.evil.invalid/x`,`https://evil.invalid/${host}`,`https://user@${host}/x`,`https://${host}:444/x`,`https://${host}:443/x`,`https://${host}/x#secret`,`http://127.0.0.1/x`,`file:///tmp/x`,`https://dashscope-a717.oss-accelerate.aliyuncs.com/x`,`https://${host}/x\n`,`https://${host}/x\\y`])test('Qwen unverified download locator rejected '+url.replace(/[\n]/g,'NL'),()=>assert.throws(()=>qwenAudioDownload(url),{code:'QWEN_DOWNLOAD_ORIGIN'}));
for(const field of ['model','voice','rate','workspace','design','extra'])test('Qwen exact config drift rejected '+field,()=>{const c=qwenSpeechConfig(qwenWorkspace);if(field==='model')c.model='qwen-audio-3.1-tts-next';if(field==='voice')c.parameters.voice='longxiaobai';if(field==='rate')c.parameters.sampleRate=24000;if(field==='workspace')c.service.region='other';if(field==='design')c.voiceDesign={voiceId:'designed'};if(field==='extra')c.parameters.instruction='extra';assert.throws(()=>validateAudioConfig(c));});
test('new Qwen profile preserves adopted v1 and batch rollback/idempotency',async t=>{
 const old=await bailianFixture(t,'audio'),r=await old.run(old.prepare().workId,old.policy,bailianCosyAdapter({...auth,transport:fakeSocket(qwenFixtureWav()).transport}));await old.adopt(old.batch.targets[0].objectId,r.received.revisionId);const before=old.query('audioTarget',{objectId:old.batch.targets[0].objectId});
 const wrong=structuredClone(old.batchCommand);wrong.commandId=newId();wrong.payload.config=qwenSpeechConfig(qwenWorkspace);assert.throws(()=>old.core.execute(wrong),{code:'VOICE_PROFILE_SYSTEM_MISMATCH'});
 const s=await qwenFixture(t,false,{base:old}),after=s.query('audioTarget',{objectId:before.objectId});for(const k of ['request','candidates','receipts','reviews'])assert.deepEqual(after[k],before[k]);assert.equal(after.state.selection,before.state.selection);
 const dir=join(s.root,s.projectId),db=new DatabaseSync(join(dir,'metadata.sqlite')),command={...s.batchCommand,commandId:newId()};try{for(const table of ['audio_batches','audio_targets','events']){const before=facts(dir);db.exec(`CREATE TRIGGER qwen_fault BEFORE INSERT ON ${table} BEGIN SELECT RAISE(ABORT,'qwen-rollback'); END;`);try{assert.throws(()=>s.core.execute(command),/qwen-rollback/);assert.deepEqual(facts(dir),before);}finally{db.exec('DROP TRIGGER qwen_fault');}}}finally{db.close();}assert.deepEqual(s.core.execute(command),s.core.execute(command));
});
