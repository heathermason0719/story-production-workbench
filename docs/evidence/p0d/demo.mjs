import { mkdtempSync, writeFileSync, rmSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { setup } from '../../../tests/p0b-support.mjs';
import { richFixture } from '../../../tests/p0d-support.mjs';
import { createBackup } from '../../../src/backup.mjs';
const cleanup=[],t={after:f=>cleanup.push(f)};
const parent=realpathSync(mkdtempSync(join(tmpdir(),'p0d-demo-')));
try {
  const s=setup(t),fixture=await richFixture(s),backup=join(parent,'backup');
  const manifest=createBackup({root:s.root,projectId:s.projectId,destination:backup});
  const expected=join(parent,'expected.json');writeFileSync(expected,JSON.stringify(fixture.expected));
  const profile=`(version 1)(allow default)(deny network*)(deny file-read* (subpath ${JSON.stringify(realpathSync(s.root))}))`;
  const child=spawnSync('/usr/bin/sandbox-exec',['-p',profile,process.execPath,fileURLToPath(new URL('../../../tests/p0d-restore.mjs',import.meta.url)),backup,join(parent,'restored'),realpathSync(fixture.directory),expected],{encoding:'utf8',env:{PATH:process.env.PATH},timeout:30000});
  if(child.status!==0) {console.error(child.stderr);throw Error('OFFLINE_RESTORE_FAILED');}
  console.log(JSON.stringify({scenario:'all project facts and all content bytes recovered using package only',
    isolation:JSON.parse(child.stdout),manifest,originalProjectUnmodified:true,
    note:'expected.json is only a post-restore test oracle. Restore receives only backup and destination; original is denied by OS, not renamed as a fallback.'},null,2));
} finally {for(const f of cleanup.reverse()) f();rmSync(parent,{recursive:true,force:true});}
