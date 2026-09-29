import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, realpathSync, rmSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { codexSandboxProfile } from '../src/codex-executor.mjs';

test('Codex process OS profile denies authority data human credentials unrelated materials and shell execution',t=>{
  const root=realpathSync(mkdtempSync(join(tmpdir(),'p2e-isolation-')));t.after(()=>rmSync(root,{recursive:true,force:true}));
  const workdir=join(root,'isolated');mkdirSync(workdir);
  const forbidden=['metadata.sqlite','human-review-private.json','unrelated-private-text.txt'].map(name=>join(root,name));
  for(const p of forbidden)writeFileSync(p,'synthetic protected material');
  const authFile=join(root,'synthetic-cli-auth'),allowed=join(workdir,'input.json');writeFileSync(authFile,'synthetic auth');writeFileSync(allowed,'synthetic input');
  const executable=join(workdir,'isolation-probe'),profile=join(workdir,'isolation.sb');
  const compiled=spawnSync('/usr/bin/cc',[new URL('./isolation-probe.c',import.meta.url).pathname,'-o',executable],{encoding:'utf8',timeout:30000});
  assert.equal(compiled.status,0,compiled.stderr);
  // This is the production policy, with network explicitly denied for the test.
  writeFileSync(profile,codexSandboxProfile({executable,workdir,authFile})+'\n(deny network*)\n');
  const r=spawnSync('/usr/bin/sandbox-exec',['-f',profile,executable,...forbidden,allowed],{encoding:'utf8',timeout:15000});
  assert.equal(r.status,0,r.stderr);const observed=JSON.parse(r.stdout);
  assert.deepEqual(observed,{blocked:[true,true,true],writeBlocked:true,shellBlocked:true,rootListed:true,input:'synthetic input'});
  assert.equal(readFileSync(forbidden[0],'utf8'),'synthetic protected material');
});
