import test from 'node:test';
import { assert } from './support.mjs';
import { setup } from './p0b-support.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const cli=fileURLToPath(new URL('../src/review-cli.mjs',import.meta.url));
const harness=fileURLToPath(new URL('./review-terminal.py',import.meta.url));
// Detects a disconnected or bypassable human entrypoint: pipes cannot approve; explicit matching terminal input can.
test('real review CLI requires local terminal and exact confirmation; cancellation leaves no decision',async t=>{
  const s=setup(t),objectId=s.object(),r=s.revision(objectId,'终端合成审阅');
  const policy=join(s.root,'members.json'),request=join(s.root,'request.json');
  writeFileSync(policy,JSON.stringify({projectId:s.projectId,members:s.members}),{mode:0o600});
  const c=s.command('approveRevision',{branchId:s.branch,objectId,revisionId:r.revisionId,expectedSelection:0,baseline:'current',reason:'终端合成确认'});
  writeFileSync(request,JSON.stringify(c));
  const argv=[process.execPath,cli,s.root,policy,s.members[0].actorId,request];
  const piped=spawnSync(argv[0],argv.slice(1),{encoding:'utf8',input:'yes\n'});
  assert.equal(JSON.parse(piped.stdout).error.code,'LOCAL_TERMINAL_REQUIRED');
  for(const accept of [false,true]) {
    const run=spawnSync('python3',['-B',harness],{encoding:'utf8',input:JSON.stringify({argv,accept}),timeout:15000});
    assert.equal(run.status,0,run.stderr);
    const result=JSON.parse(run.stdout);
    assert.equal(result.prompted,true); assert.equal(result.viewSeen,true);
    assert.equal(result.exitCode,accept?0:1);
    assert.equal(result.result.ok,accept);
    if(!accept) assert.equal(result.result.error.code,'REVIEW_DECLINED');
    assert.equal(s.query('reviewHistory',{branchId:s.branch,objectId}).length,accept?1:0);
    assert.equal(s.query('branchObject',{branchId:s.branch,objectId}).selection,null);
  }
});
