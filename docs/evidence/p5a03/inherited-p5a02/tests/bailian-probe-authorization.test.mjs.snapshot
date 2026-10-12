import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync,existsSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { probeAuthorization,probeAuthorizationText } from '../docs/evidence/p4b03/probe-authorization.mjs';

const confirmations=['--free-only','--user-confirm-free-balance','--user-confirm-free-stop-effective'];
// A credential access or network attempt fails visibly; no real key is inherited.
const trap='data:text/javascript,'+encodeURIComponent(`
 import https from 'node:https';import http from 'node:http';import {syncBuiltinESMExports} from 'node:module';
 process.env=new Proxy(process.env,{get(target,key){if(key==='DASHSCOPE_API_KEY')throw Error('TEST_CREDENTIAL_READ_TRAP');return target[key];}});
 const deny=()=>{throw Error('TEST_NETWORK_TRAP');};globalThis.fetch=deny;https.request=deny;http.request=deny;syncBuiltinESMExports();
`);
function invoke(args){return spawnSync(process.execPath,['--import',trap,'docs/evidence/p4b03/real.mjs',...args],{encoding:'utf8',env:{PATH:process.env.PATH},timeout:10000});}
function output(t){const root=mkdtempSync(join(tmpdir(),'p4b03-free-auth-'));t.after(()=>rmSync(root,{recursive:true,force:true}));return join(root,'uncreated-result');}

const rejections=[
 ['no free-only',[], 'FREE_ONLY_AUTHORIZATION_REQUIRED'],
 ['no balance',['--free-only'],'USER_FREE_BALANCE_CONFIRMATION_REQUIRED'],
 ['no effective stop',confirmations.slice(0,2),'USER_FREE_STOP_CONFIRMATION_REQUIRED'],
 ['stop alone',['--free-only','--user-confirm-free-stop-effective'],'USER_FREE_BALANCE_CONFIRMATION_REQUIRED'],
 ['old paid-risk flag',['--accept-unknown-cost'],'PAID_RISK_NOT_AUTHORIZED'],
 ['conflicting paid-risk flag',[...confirmations,'--accept-unknown-cost'],'PAID_RISK_NOT_AUTHORIZED'],
 ['false declaration',[...confirmations,'--user-confirm-free-balance=false'],'UNKNOWN_PROBE_ARGUMENT'],
 ['duplicate declaration',[...confirmations,'--free-only'],'DUPLICATE_PROBE_ARGUMENT'],
 ['both modes',[...confirmations,'--fixture'],'FIXTURE_CANNOT_ENABLE_REAL'],
 ['both modalities',[...confirmations,'--video','--speech'],'DUPLICATE_PROBE_ARGUMENT']
];
for(const modality of ['--video','--speech'])for(const [label,extra,error] of rejections)test(`free-only rejects ${label} ${modality} before credentials, network or output`,t=>{
 const destination=output(t),r=invoke(['--real',modality,'--output',destination,...extra]);
 assert.equal(r.status,1);assert.match(r.stderr,new RegExp('Error: '+error));
 assert.doesNotMatch(r.stderr,/Error: TEST_(CREDENTIAL_READ|NETWORK)_TRAP/);assert.equal(existsSync(destination),false);
});
for(const modality of ['--video','--speech'])test('complete user declarations permit only credential preflight '+modality,t=>{
 const destination=output(t),args=['--real',modality,...confirmations,'--output',destination],a=probeAuthorization(args);
 assert.equal(a.costAuthorization.mode,'free-only');assert.equal(a.costAuthorization.additionalPaidChargesAuthorized,false);
 assert.equal(a.costAuthorization.userConsoleConfirmation.source,'user-declaration-via-trusted-host');
 assert.equal(a.costAuthorization.accountStateVerifiedByProgram,false);assert.equal(a.costAuthorization.providerZeroCostGuaranteeVerified,false);
 const text=probeAuthorizationText({workspaceId:'ws-bbvmt4369h4054cj',kind:a.kind,costAuthorization:a.costAuthorization});
 assert.match(text,/不接受额外付费风险/);assert.match(text,/程序未核验/);assert.doesNotMatch(text,/接受所述费用不确定性/);
 const r=invoke(args);assert.equal(r.status,1);assert.match(r.stderr,/Error: TEST_CREDENTIAL_READ_TRAP/);assert.doesNotMatch(r.stderr,/Error: TEST_NETWORK_TRAP/);assert.equal(existsSync(destination),false);
});
test('no-flag summary does not read credentials and does not claim free quota verification',()=>{
 const r=invoke([]);assert.equal(r.status,0);const p=JSON.parse(r.stdout);
 assert.equal(p.realCallMade,false);assert.equal(p.boundary.freeQuotaVerified,false);assert.equal(p.boundary.amount,null);
 assert.equal(p.boundary.costPolicy.mode,'free-only');assert.equal(p.boundary.costPolicy.additionalPaidChargesAuthorized,false);
 assert.equal(p.boundary.costPolicy.accountStateVerifiedByProgram,false);assert.equal(p.boundary.costPolicy.providerZeroCostGuaranteeVerified,false);
});
test('fixture cannot attest console state; confirmation flags are not invocation authorization',()=>{
 const a=probeAuthorization(['--fixture','--video','--output','synthetic']);assert.equal(a.costAuthorization.userConsoleConfirmation,null);
 assert.equal(a.costAuthorization.mode,'offline-fixture');assert.match(probeAuthorizationText({costAuthorization:a.costAuthorization}),/无真实调用授权/);
 assert.throws(()=>probeAuthorization(['--fixture','--video',...confirmations,'--output','synthetic']),/FIXTURE_CANNOT_CONFIRM_ACCOUNT_STATE/);
 assert.throws(()=>probeAuthorization(confirmations),/EXPLICIT_PROBE_MODE_REQUIRED/);
 assert.throws(()=>probeAuthorization(['--real',...confirmations,'--output','synthetic']),/EXACTLY_ONE_MODALITY_REQUIRED/);
 assert.throws(()=>probeAuthorization(['--real','--video','--speech',...confirmations,'--output','synthetic']),/EXACTLY_ONE_MODALITY_REQUIRED/);
 assert.throws(()=>probeAuthorization(['--real','--video',...confirmations]),/NEW_RESULT_DIRECTORY_REQUIRED/);
});
