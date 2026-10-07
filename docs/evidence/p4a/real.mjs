import { mediaFixture } from '../../../tests/media-fixture.mjs';
import { openAIImageAdapter,openAIImageProbeConfig } from '../../../src/openai-image-adapter.mjs';
import { createBackup } from '../../../src/backup.mjs';
import { canonical,hash } from '../../../src/contracts.mjs';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// This file is preparation, never invoked by the local verifier. Both flags
// require separate current user authorization. No default key/config lookup.
const real=process.argv.includes('--real');
const boundary={provider:openAIImageProbeConfig.provider,config:openAIImageProbeConfig,materials:'Only media-fixture synthetic station, two repeated greetings, synthetic character/appearance/location/voice text and exact P3b image requirement. No user work or binary reference upload.',maxCalls:1,maxConcurrent:1,amount:null,unknownCostMustBeAccepted:true,automaticRetry:false,query:'unsupported; unresolved requests remain unknown',cancel:'local-only'};
if(!real){console.log(JSON.stringify({realCallMade:false,boundary},null,2));process.exit(0);}
if(!process.argv.includes('--accept-unknown-cost'))throw Error('EXPLICIT_UNKNOWN_COST_AUTHORIZATION_REQUIRED');
if(!process.env.OPENAI_API_KEY?.trim())throw Error('EXPLICIT_HOST_API_CREDENTIAL_REQUIRED');
const s=await mediaFixture({after:()=>{}},false,openAIImageProbeConfig,{targetCount:1,maxCalls:1}),one=s.prepare(),adapter=openAIImageAdapter({allowNetwork:true,getApiKey:()=>process.env.OPENAI_API_KEY});
const sourceSha256=Object.fromEntries(['src/media.mjs','src/image-codec.mjs','src/openai-image-adapter.mjs','src/image-runner.mjs','src/execution.mjs','src/execution-control.mjs','src/control.mjs','src/core.mjs','src/backup.mjs','src/controlled-runner.mjs','tests/media-fixture.mjs','tests/av-fixture.mjs','docs/evidence/p4a/real.mjs'].map(p=>[p,hash(readFileSync(new URL('../../../'+p,import.meta.url)))]));
const result=await s.run(one.workId,s.policy,adapter),target=s.query('imageTarget',{objectId:s.batch.targets[0].objectId}),run=s.query('executionRun',{runId:one.runId});
const backup=createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'retained-image-probe-backup')});
const passed=result.received.status==='succeeded'&&target.receipts.length===1&&target.candidates.length===1&&target.state.selection===null;
console.log(JSON.stringify({passed,realCallMade:true,boundary,sourceSha256,projectRoot:s.root,projectId:s.projectId,runId:one.runId,authorization:s.policy.authorizationId,requestHash:target.requestHash,snapshotInputHash:run.spec.binding.inputHash,received:result.received,media:target.receipts,selection:target.state.selection,backupManifestHash:hash(canonical(backup)),limits:['Actual amount and usage remain unknown; consult supplier billing.','Transport loss cannot be automatically reconciled with this supplier.','Human image quality, final adoption and offline recovery of this real byte stream still require follow-up verification.']},null,2));process.exitCode=passed?0:1;
