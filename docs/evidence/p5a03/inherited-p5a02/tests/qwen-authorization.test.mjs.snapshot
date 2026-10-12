import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync,existsSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { qwenAuthorization } from '../docs/evidence/p4b03/qwen-authorization.mjs';

const confirmations=['--free-only','--user-confirm-free-balance','--user-confirm-free-stop-effective'];
// A credential access or network attempt fails visibly; no real key is inherited.
const trap='data:text/javascript,'+encodeURIComponent(`
 import https from 'node:https';import http from 'node:http';import {syncBuiltinESMExports} from 'node:module';
 process.env=new Proxy(process.env,{get(target,key){if(key==='DASHSCOPE_API_KEY')throw Error('TEST_CREDENTIAL_READ_TRAP');return target[key];}});
 const deny=()=>{throw Error('TEST_NETWORK_TRAP');};globalThis.fetch=deny;https.request=deny;http.request=deny;syncBuiltinESMExports();
`);
function invoke(args){return spawnSync(process.execPath,['--import',trap,'docs/evidence/p4b03/real-qwen.mjs',...args],{encoding:'utf8',env:{PATH:process.env.PATH},timeout:10000});}
function output(t){const root=mkdtempSync(join(tmpdir(),'p4b03-free-auth-'));t.after(()=>rmSync(root,{recursive:true,force:true}));return join(root,'uncreated-result');}

const rejections=[
 ['no free-only',[], 'FREE_ONLY_AUTHORIZATION_REQUIRED'],
 ['no balance',['--free-only'],'USER_FREE_BALANCE_CONFIRMATION_REQUIRED'],
 ['no effective stop',confirmations.slice(0,2),'USER_FREE_STOP_CONFIRMATION_REQUIRED'],
 ['old paid-risk flag',['--accept-unknown-cost'],'PAID_RISK_NOT_AUTHORIZED'],
 ['false declaration',[...confirmations,'--user-confirm-free-balance=false'],'UNKNOWN_PROBE_ARGUMENT'],
 ['duplicate declaration',[...confirmations,'--free-only'],'DUPLICATE_PROBE_ARGUMENT'],
 ['both modes',[...confirmations,'--fixture'],'FIXTURE_CANNOT_ENABLE_REAL'],
 ['video forbidden',[...confirmations,'--video'],'QWEN_FIXED_SPEECH_ONLY'],
 ['serial real forbidden',[...confirmations,'--serial'],'SERIAL_FIXTURE_ONLY'],
 ['model override forbidden',[...confirmations,'--model','cosyvoice-v1'],'UNKNOWN_PROBE_ARGUMENT'],
 ['design authorization forbidden',[...confirmations,'--user-confirm-design-free'],'UNKNOWN_PROBE_ARGUMENT']
];
for(const [label,extra,error] of rejections)test('Qwen rejects '+label+' before credentials, network or output',t=>{
 const destination=output(t),r=invoke(['--real','--output',destination,...extra]);assert.equal(r.status,1);assert.match(r.stderr,new RegExp('Error: '+error));assert.doesNotMatch(r.stderr,/Error: TEST_(CREDENTIAL_READ|NETWORK)_TRAP/);assert.equal(existsSync(destination),false);
});
test('Qwen complete declarations only permit credential preflight; no account guarantee',t=>{
 const destination=output(t),args=['--real',...confirmations,'--output',destination],a=qwenAuthorization(args);
 assert.equal(a.costAuthorization.mode,'free-only');assert.equal(a.costAuthorization.additionalPaidChargesAuthorized,false);assert.equal(a.costAuthorization.userConsoleConfirmation.model,'qwen-audio-3.1-tts-flash');assert.equal(a.costAuthorization.userConsoleConfirmation.voice,'xieshurou_v3.1');assert.equal(a.costAuthorization.accountStateVerifiedByProgram,false);assert.equal(a.costAuthorization.providerZeroCostGuaranteeVerified,false);
 const r=invoke(args);assert.equal(r.status,1);assert.match(r.stderr,/Error: TEST_CREDENTIAL_READ_TRAP/);assert.doesNotMatch(r.stderr,/Error: TEST_NETWORK_TRAP/);assert.equal(existsSync(destination),false);
});
test('Qwen no flag frozen summary reads no credentials, never creates a designed voice',()=>{
 const r=invoke([]);assert.equal(r.status,0);const p=JSON.parse(r.stdout);assert.equal(p.realCallMade,false);assert.equal(p.boundary.config.parameters.voice,'xieshurou_v3.1');assert.equal(p.boundary.maxSubmissions,1);assert.equal(p.boundary.costPolicy.accountStateVerifiedByProgram,false);assert.equal(p.boundary.amount,null);assert.equal(p.boundary.body.input.text,'你好。');assert.doesNotMatch(JSON.stringify(p),/voice-enrollment/);
});
test('Qwen fixture cannot assert console confirmation',()=>{assert.throws(()=>qwenAuthorization(['--fixture',...confirmations,'--output','synthetic']),/FIXTURE_CANNOT_CONFIRM_ACCOUNT_STATE/);assert.equal(qwenAuthorization(['--fixture','--output','synthetic']).costAuthorization.userConsoleConfirmation,null);});
