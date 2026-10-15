import assert from 'node:assert/strict';
import { mkdirSync,mkdtempSync,readFileSync,writeFileSync,appendFileSync,readdirSync,existsSync } from 'node:fs';
import { resolve,join } from 'node:path';
import { homedir } from 'node:os';
import { writingFixture } from '../../../../tests/writing-fixture.mjs';
import { Core,newId } from '../../../../src/core.mjs';
import { hash } from '../../../../src/contracts.mjs';
import { probeCodex } from '../../../../src/codex-executor.mjs';
import { currentWritingAccount } from '../../../../src/writing-codex.mjs';
import { startControlledWriting } from '../../../../src/writing-runner.mjs';

// Explicit engineering opt-in only; regular test/evidence commands never call.
if(!process.argv.includes('--real'))throw Error('Requires current scoped user authorization and --real.');
const destination=process.argv.find(x=>x.startsWith('--out='))?.slice(6);
if(!destination)throw Error('Provide a fresh --out=docs/evidence/ar01/s0/<run>.json');
const out=resolve(destination);if(existsSync(out))throw Error('Never overwrite evidence');
const parent=resolve('tmp/ar01/private');mkdirSync(parent,{recursive:true,mode:0o700});
const countPath=join(parent,'launch-count.json'),count=existsSync(countPath)?JSON.parse(readFileSync(countPath)):0;
assert.ok(count<16,'Current Goal authorization allows at most 16 managed starts');
const privateRun=mkdtempSync(join(parent,'real-'+String(count+1).padStart(2,'0')+'-'));
// The Homebrew alias can update independently during a long Goal. Pin the
// already-installed authorized CLI instead of following that mutable alias.
const probe=probeCodex(join(homedir(),'.codex/packages/app-server-daemon/releases/0.160.1-x86_64-apple-darwin/bin/codex'));assert.equal(probe.version,'0.160.1');
const account=currentWritingAccount(),sourceFiles=[...readdirSync('src').filter(n=>n.endsWith('.mjs')).map(n=>'src/'+n),'tests/writing-fixture.mjs','tests/p0b-support.mjs','docs/evidence/ar01/s0/real.mjs'];
const sources=Object.fromEntries(sourceFiles.map(p=>[p,hash(readFileSync(p))]));
const protectedPaths=['config.toml','.env','auth.json','installation_id'].map(n=>join(homedir(),'.codex',n));
const protectedHashes=protectedPaths.map(p=>hash(readFileSync(p)));
const s=writingFixture({after:()=>{}},{id:'codex-cli',version:probe.version,model:'gpt-6-astra'},{stagingRoot:privateRun});
const protocol=[],started=Date.now();let result,error;
writeFileSync(countPath,JSON.stringify(count+1),{mode:0o600});
try{
  const handle=await startControlledWriting({core:s.core,projectId:s.projectId,policy:s.policy,binding:s.binding,commandId:newId(),runtime:{probe,model:'gpt-6-astra',reasoningEffort:'max',accountHash:account.accountHash,stagingRoot:privateRun},onProtocol:e=>{protocol.push(e);appendFileSync(join(privateRun,'protocol.jsonl'),JSON.stringify(e)+'\n',{mode:0o600});}});
  result=await handle.completion;
  writeFileSync(join(privateRun,'client.json'),JSON.stringify(result,null,2),{mode:0o600});
  const attempt=result.run.workItems[0].attempts[0];
  assert.equal(attempt.runtime.status,'succeeded');assert.ok(attempt.candidateId);
  const independent=new Core(s.root),candidate=independent.query({type:'agentCandidate',projectId:s.projectId,candidateId:attempt.candidateId});
  const revision=independent.query({type:'revision',projectId:s.projectId,revisionId:candidate.revisionId});
  assert.equal(candidate.binding.expectedHead,null);assert.deepEqual(revision.parentRevisionIds,[]);
  assert.equal(independent.query({type:'branchObject',projectId:s.projectId,branchId:s.branch,objectId:s.documentId}).selection,null);
  for(const method of ['initialize','tools/list'])assert.ok(protocol.some(e=>e.direction==='request'&&e.message.method===method));
  for(const name of ['read_context','submit_candidate','candidate_result'])assert.ok(protocol.some(e=>e.direction==='request'&&e.message.method==='tools/call'&&e.message.params.name===name));
  result={...result,candidate,revision};
}catch(e){error={code:e.code??e.message,stack:e.stack};}
const globalFilesUnchanged=protectedPaths.every((p,i)=>hash(readFileSync(p))===protectedHashes[i]);
const targetUnchanged=sourceFiles.every(p=>hash(readFileSync(p))===sources[p]);
const record={gate:'S0 real MCP empty first draft',ok:!error&&globalFilesUnchanged&&targetUnchanged,elapsedMs:Date.now()-started,managedStart:count+1,sourceSha256:sources,globalFilesUnchanged,targetUnchanged,identity:result?.identity??null,cli:{version:probe.version,executableHash:hash(readFileSync(probe.executable))},protocol,run:result?.run??null,candidate:result?.candidate??null,revision:result?.revision??null,privateResultHash:existsSync(join(privateRun,'client.json'))?hash(readFileSync(join(privateRun,'client.json'))):null,error,usage:result?.client?.usage??null,amount:null};
writeFileSync(out,JSON.stringify(record,null,2),{flag:'wx'});
console.log(JSON.stringify({ok:record.ok,managedStart:count+1,identity:record.identity,error:error?.code??null,output:destination,privateRun}));
if(!record.ok)process.exitCode=1;
