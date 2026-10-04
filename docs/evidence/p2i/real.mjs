import { controlledFixture } from '../../../tests/control-fixture.mjs';
import { probeCodex, prepareCodex, launchCodex } from '../../../src/codex-executor.mjs';
import { runControlledStep } from '../../../src/controlled-runner.mjs';
import { rmSync, readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
// Explicit opt-in; automated fixture suites never make paid/real model calls.
if(!process.argv.includes('--real'))throw Error('Pass --real only with authorization for the existing Codex account and synthetic input.');
// P2i opt-in probe: one bounded synthetic Attempt per invocation; two modes need explicit user authorization.
const cancelling=process.argv.includes('--cancel'),cleanup=[],t={after:fn=>cleanup.push(fn)},probe=probeCodex();
const executor={id:'codex-cli',version:probe.version,model:'gpt-6.1-sol'};
const s=controlledFixture(t,{maxCalls:1,maxConcurrent:1},executor);let prepared,cancelTimer;
const sourceFiles=[...readdirSync(new URL('../../../src/',import.meta.url)).filter(p=>p.endsWith('.mjs')).map(p=>'src/'+p),'tests/control-fixture.mjs','docs/evidence/p2i/real.mjs'];
const digest=p=>createHash('sha256').update(readFileSync(new URL('../../../'+p,import.meta.url))).digest('hex');
const sourceSha256=Object.fromEntries(sourceFiles.map(p=>[p,digest(p)]));
const globalPaths=['config.toml','.env','auth.json','installation_id'].map(name=>join(homedir(),'.codex',name));
const before=globalPaths.map(p=>readFileSync(p));
try {
  const r=s.start(s.docs[0],1);
  const result=await runControlledStep({core:s.core,projectId:s.projectId,policy:s.policy,workId:r.workId,workerId:'real-codex-probe',pollMs:25,
    executor:{prepare:input=>{prepared=prepareCodex(input,{probe,model:executor.model,reasoningEffort:'high'});return prepared;},launch:(p,{onEvent})=>launchCodex(p,{onEvent:e=>{
      onEvent(e);if(cancelling&&e.type==='turn.started'&&!cancelTimer)cancelTimer=setTimeout(()=>s.override('cancel'),100);
    }})}});
  if(cancelTimer)clearTimeout(cancelTimer);
  const globalFilesUnchanged=globalPaths.every((p,i)=>before[i].equals(readFileSync(p)));assert.equal(globalFilesUnchanged,true);
  const redact=value=>JSON.stringify(value).replaceAll(prepared.workdir,'<private synthetic workspace>');
  const targetUnchangedDuringRun=sourceFiles.every(p=>digest(p)===sourceSha256[p]);assert.equal(targetUnchangedDuringRun,true);
  console.log(redact({scope:'real Codex, synthetic materials only; not P2h creative quality',mode:cancelling?'cancel':'candidate',reasoningEffort:'high',globalFilesUnchanged,sourceSha256,targetUnchangedDuringRun,
    probe:{version:probe.version,capabilities:probe.capabilities},command:['/usr/bin/sandbox-exec','-f',prepared.profilePath,probe.executable,...prepared.args],
    policy:s.policy,input:prepared.input,inputHash:prepared.inputHash,...result,run:s.run(r.runId),control:s.current()}));
  if(cancelling){assert.equal(result.cancelSent,true);assert.ok(['cancel_requested','late'].includes(result.received.status));}
  else {assert.equal(result.observed.status,'succeeded');assert.equal(result.received.status,'succeeded');}
}finally{if(cancelTimer)clearTimeout(cancelTimer);if(prepared)rmSync(prepared.workdir,{recursive:true,force:true});for(const fn of cleanup.reverse())fn();}
