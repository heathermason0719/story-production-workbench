import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync,existsSync,rmSync,writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { canonical,hash } from '../src/contracts.mjs';
import { cosy35Authorization } from '../docs/evidence/p4b03/cosy35-authorization.mjs';
import { fixtureDesignedVoice,fixtureVoiceId,previewWav } from './cosy35-fixture.mjs';
const trap='data:text/javascript,'+encodeURIComponent(`
 import https from 'node:https';import http from 'node:http';import {syncBuiltinESMExports} from 'node:module';
 process.env=new Proxy(process.env,{get(t,k){if(k==='DASHSCOPE_API_KEY')throw Error('TEST_CREDENTIAL_READ_TRAP');return t[k];}});
 const deny=()=>{throw Error('TEST_NETWORK_TRAP');};globalThis.fetch=deny;https.request=deny;http.request=deny;syncBuiltinESMExports();
`);
const invoke=args=>spawnSync(process.execPath,['--import',trap,'docs/evidence/p4b03/real-cosy35.mjs',...args],{encoding:'utf8',env:{PATH:process.env.PATH},timeout:10000});
const temp=t=>{const p=mkdtempSync(join(tmpdir(),'cosy35-auth-'));t.after(()=>rmSync(p,{recursive:true,force:true}));return p;};
const speech=['--real','--speech','--voice-result','unused','--voice-id',fixtureVoiceId];
const design=['--real','--design'];
const speechFlags=['--free-only','--user-confirm-free-balance','--user-confirm-free-stop-effective','--user-accept-designed-voice'];
for(const [name,args,error] of [
 ['design no free-only',design,'FREE_ONLY_AUTHORIZATION_REQUIRED'],
 ['design no confirmation',[...design,'--free-only'],'USER_DESIGN_FREE_CONFIRMATION_REQUIRED'],
 ['speech no free-only',speech,'FREE_ONLY_AUTHORIZATION_REQUIRED'],
 ['speech no balance',[...speech,'--free-only'],'USER_FREE_BALANCE_CONFIRMATION_REQUIRED'],
 ['speech no stop',[...speech,...speechFlags.slice(0,2)],'USER_FREE_STOP_CONFIRMATION_REQUIRED'],
 ['speech no voice acceptance',[...speech,...speechFlags.slice(0,3)],'USER_DESIGNED_VOICE_ACCEPTANCE_REQUIRED'],
 ['design cannot authorize speech',[...speech,...speechFlags,'--user-confirm-design-free'],'SYNTHESIS_AUTHORIZATION_IS_NOT_DESIGN'],
 ['speech cannot authorize design',[...design,'--user-confirm-free-balance'],'DESIGN_AUTHORIZATION_IS_NOT_SYNTHESIS'],
 ['no combined pipeline',[...design,'--speech'],'EXACTLY_ONE_STAGE_REQUIRED'],
 ['no combined mode',[...design,'--fixture'],'EXACTLY_ONE_MODE_REQUIRED'],
 ['no real serial variant',[...design,'--serial'],'SERIAL_FIXTURE_ONLY'],
 ['no paid risk',[...design,'--accept-unknown-cost'],'PAID_RISK_NOT_AUTHORIZED'],
 ['no false declaration',[...design,'--free-only=false'],'UNKNOWN_PROBE_ARGUMENT'],
 ['no duplicate argument',[...design,'--design'],'DUPLICATE_PROBE_ARGUMENT'],
 ['no fixture declaration',['--fixture','--design','--user-confirm-design-free'],'FIXTURE_CANNOT_CONFIRM_ACCOUNT_STATE']
])test('cosy35 authorization rejects '+name+' before credentials or files',t=>{
 const out=join(temp(t),'out'),r=invoke([...args,'--output',out]);assert.equal(r.status,1);assert.match(r.stderr,new RegExp('Error: '+error));assert.doesNotMatch(r.stderr,/Error: TEST_(CREDENTIAL_READ|NETWORK)_TRAP/);assert.equal(existsSync(out),false);
});
test('cosy35 summary is read-free, honest about account and dynamic voice identity',()=>{
 const r=invoke([]);assert.equal(r.status,0);const b=JSON.parse(r.stdout);assert.equal(b.realCallMade,false);assert.equal(b.boundary.accountStateVerifiedByProgram,false);assert.equal(b.boundary.providerZeroCostGuaranteeVerified,false);assert.match(b.boundary.speech.voice,/exact returned/);
});
test('design declarations permit credential preflight only and do not attest supplier zero cost',t=>{
 const out=join(temp(t),'out'),args=[...design,'--free-only','--user-confirm-design-free','--output',out],a=cosy35Authorization(args);
 assert.equal(a.costAuthorization.additionalPaidChargesAuthorized,false);assert.equal(a.costAuthorization.accountStateVerifiedByProgram,false);assert.equal(a.costAuthorization.providerZeroCostGuaranteeVerified,false);assert.equal(a.costAuthorization.userConfirmation.source,'user-declaration-via-trusted-host');
 const r=invoke(args);assert.equal(r.status,1);assert.match(r.stderr,/Error: TEST_CREDENTIAL_READ_TRAP/);assert.doesNotMatch(r.stderr,/Error: TEST_NETWORK_TRAP/);assert.equal(existsSync(out),false);
});
for(const mode of ['fixture-as-real','failed','wrong-voice','receipt-hash','preview-bytes','ready'])test('speech verifies exact completed private design before key: '+mode,async t=>{
 const root=temp(t),file=join(root,'results.json'),out=join(root,'out'),receipt=await fixtureDesignedVoice();
 const report={stage:'design',mode:'real',realCallMade:true,result:{status:'succeeded',receipt,receiptHash:hash(canonical(receipt))}};
 if(mode==='fixture-as-real'){report.mode='fixture';report.realCallMade=false;}if(mode==='failed')report.result.status='unknown';if(mode==='receipt-hash')report.result.receiptHash='0'.repeat(64);
 writeFileSync(file,JSON.stringify(report),{mode:0o600});const bytes=previewWav();if(mode==='preview-bytes')bytes[100]^=1;writeFileSync(join(root,'preview.wav'),bytes,{mode:0o600});
 const args=['--real','--speech','--voice-result',file,'--voice-id',mode==='wrong-voice'?fixtureVoiceId+'-other':fixtureVoiceId,...speechFlags,'--output',out],r=invoke(args);assert.equal(r.status,1);assert.equal(existsSync(out),false);assert.doesNotMatch(r.stderr,/Error: TEST_NETWORK_TRAP/);
 if(mode==='ready')assert.match(r.stderr,/Error: TEST_CREDENTIAL_READ_TRAP/);else assert.doesNotMatch(r.stderr,/Error: TEST_CREDENTIAL_READ_TRAP/);
});
