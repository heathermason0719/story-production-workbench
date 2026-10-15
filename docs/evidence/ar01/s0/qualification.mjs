import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {hash} from '../../../../src/contracts.mjs';
import {writingClientIdentity,launchWritingCodex} from '../../../../src/writing-codex.mjs';
const [privateResult,projectId,output]=process.argv.slice(2);if(!output||existsSync(output))throw Error('private client result, exact project and fresh result file required');
const raw=readFileSync(privateResult),{prepared,client}=JSON.parse(raw),identity=writingClientIdentity(client.stderr,prepared),gates={};assert.ok(identity);
for(const [field,value]of [['model',identity.model],['provider',identity.provider],['reasoning effort',identity.reasoningEffort]]){const wrong=client.stderr.replace(field+': '+value,field+': incompatible');assert.notEqual(wrong,client.stderr);assert.throws(()=>writingClientIdentity(wrong,prepared),/WRITING_CLIENT_IDENTITY_MISMATCH/);gates[field+'MismatchRejected']=true;}
assert.throws(()=>writingClientIdentity(client.stderr.replace('OpenAI Codex v'+prepared.version,'OpenAI Codex v0.0.0'),prepared),/WRITING_CLIENT_IDENTITY_MISMATCH/);gates.cliVersionMismatchRejected=true;
assert.equal(writingClientIdentity('No startup identity',prepared),null);gates.absentIdentityRemainsUnavailable=true;
for(const key of ['accountHash','executableHash','codeModeHostHash']){assert.throws(()=>launchWritingCodex({...prepared,[key]:'0'.repeat(64)}),/WRITING_IDENTITY_CHANGED/);gates[key+'ChangedBeforeLaunchRejected']=true;}
// Add only the read probe executable; all original file permissions stay intact.
const original=readFileSync(prepared.profilePath,'utf8'),profile=original+'\n(allow process-exec file-read* file-map-executable (literal "/bin/cat"))\n';
const target=resolve('workspace-data/library',projectId,'metadata.sqlite'),before=hash(readFileSync(target));
const result=spawnSync('/usr/bin/sandbox-exec',['-p',profile,'/bin/cat',target],{encoding:'utf8',maxBuffer:64*1024*1024,timeout:10000});assert.equal(result.error,undefined);assert.equal(result.status,1);assert.equal(result.stdout,'');assert.match(result.stderr,/Operation not permitted|Permission denied/);assert.equal(hash(readFileSync(target)),before);gates.actualWritingSandboxDeniesAuthorityRead=true;
writeFileSync(output,JSON.stringify({ok:true,sourceSha256:Object.fromEntries(['src/writing-codex.mjs','src/codex-executor.mjs','docs/evidence/ar01/s0/qualification.mjs'].map(p=>[p,hash(readFileSync(p))])),privateClientHash:hash(raw),actualProfileHash:hash(original),gates,newModelCalls:0},null,2),{flag:'wx'});console.log(JSON.stringify({ok:true,gates}));
