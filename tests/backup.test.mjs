import test from 'node:test';
import { assert } from './support.mjs';
import { setup } from './p0b-support.mjs';
import { join } from 'node:path';
import { createBackup, verifyBackup, restoreBackup } from '../src/backup.mjs';
import { Core } from '../src/core.mjs';

// Detects backups containing only current selection or metadata without bytes.
test('complete backup restores unadopted revisions and project facts into a new root', t => {
  const s=setup(t), objectId=s.object();
  const a=s.revision(objectId,'第一稿'), b=s.revision(objectId,'未采用第二稿',[a.revisionId]);
  const backup=join(s.root,'package'), destination=join(s.root,'restored');
  const result=createBackup({root:s.root,projectId:s.projectId,destination:backup});
  assert.equal(result.projectId,s.projectId);
  assert.equal(verifyBackup(backup).complete,true);
  restoreBackup({backup,destination});
  const restored=new Core(destination);
  for(const r of [a,b]) assert.deepEqual(restored.query({projectId:s.projectId,type:'revision',revisionId:r.revisionId}),r);
  assert.deepEqual(restored.query({projectId:s.projectId,type:'events'}),s.query('events'));
});

import { mkdtempSync, rmSync, writeFileSync, readFileSync, readdirSync, unlinkSync, symlinkSync, cpSync, mkdirSync, existsSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { facts, contentBytes, richFixture, digest } from './p0d-support.mjs';
const temp=t=>{const p=realpathSync(mkdtempSync(join(tmpdir(),'p0d-')));t.after(()=>rmSync(p,{recursive:true,force:true}));return p;};
const dbOf=s=>new DatabaseSync(join(s.root,s.projectId,'metadata.sqlite'));
const rejects=(fn,codes)=>assert.throws(fn,e=>codes.includes(e.code));
const packageAt=(s,parent)=>{const p=join(parent,'backup');createBackup({root:s.root,projectId:s.projectId,destination:p});return p;};

// Detects lost tables, source mappings, branch baselines, rollback, orphan/pending bytes or credential leakage.
test('all facts, branch histories, receipts and bytes survive with credentials disabled',async t=>{
  const s=setup(t), f=await richFixture(s), parent=temp(t), before=facts(f.directory), originalBlobs=contentBytes(f.directory);
  writeFileSync(join(f.directory,'.env'),'API_KEY=synthetic-private-config');
  const backup=packageAt(s,parent), manifest=verifyBackup(backup), destination=join(parent,'restored');
  assert.equal(manifest.blobs.filter(b=>b.kind==='unreferenced').length,1);
  assert.equal(manifest.blobs.filter(b=>b.kind==='pending').length,1);
  const out=restoreBackup({backup,destination});
  assert.deepEqual(facts(out.projectDirectory),before);
  assert.deepEqual(contentBytes(out.projectDirectory),originalBlobs);
  assert.deepEqual(facts(f.directory),before);
  assert.deepEqual(contentBytes(f.directory),originalBlobs);
  const packageBytes=Buffer.concat(['metadata.sqlite','manifest.json','schema.json',...manifest.blobs.map(b=>b.path)].map(p=>readFileSync(join(backup,p))));
  for(const secret of [f.session,f.token,digest(f.session),digest(f.token),'synthetic-private-config']) assert.equal(packageBytes.includes(Buffer.from(secret)),false);
  const restored=new Core(destination,{members:s.members,confirm:async(_view,challenge)=>challenge});
  await assert.rejects(()=>restored.confirmReview(f.command,f.session),e=>e.code==='INVALID_MEMBER_SESSION');
  rejects(()=>restored.execute({...f.command,approvalToken:f.token}),['INVALID_APPROVAL']);
  assert.deepEqual(restored.execute(f.importCommand),f.receipt);
  const fresh=restored.openReviewSession(s.projectId,s.members[0].actorId);
  const approvalToken=await restored.confirmReview(f.command,fresh);
  assert.ok(restored.execute({...f.command,approvalToken}));
});

// The OS must deny both original files and networking; comparison covers every table and byte.
test('offline restore under OS denial of original content root and network',async t=>{
  const s=setup(t), f=await richFixture(s), parent=temp(t), backup=packageAt(s,parent);
  const expected=join(parent,'expected.json');writeFileSync(expected,JSON.stringify(f.expected));
  const profile=`(version 1)(allow default)(deny network*)(deny file-read* (subpath ${JSON.stringify(realpathSync(s.root))}))`;
  const result=spawnSync('/usr/bin/sandbox-exec',['-p',profile,process.execPath,fileURLToPath(new URL('./p0d-restore.mjs',import.meta.url)),backup,join(parent,'restored'),realpathSync(f.directory),expected],{encoding:'utf8',env:{PATH:process.env.PATH},timeout:30000});
  assert.equal(result.status,0,result.stdout+'\n'+result.stderr);
  const evidence=JSON.parse(result.stdout);
  assert.equal(evidence.originalReadDenied,true);assert.equal(evidence.networkDenied,true);assert.equal(evidence.allFactsAndBytesEqual,true);
  assert.equal(evidence.blobCount,Object.keys(f.expected.blobs).length);
});

for(const corruption of ['missing','wrong hash','symlink','external filename']) test(`backup rejects ${corruption} content and leaves no successful package`,t=>{
  const s=setup(t), oid=s.object(), r=s.revision(oid,'必须保存的未采用内容'), parent=temp(t), path=join(s.root,s.projectId,'blobs',r.contentHash);
  if(corruption==='missing') unlinkSync(path);
  if(corruption==='wrong hash') writeFileSync(path,'损坏');
  if(corruption==='symlink') {unlinkSync(path);const external=join(parent,'external');writeFileSync(external,'外部');symlinkSync(external,path);}
  if(corruption==='external filename') writeFileSync(join(s.root,s.projectId,'blobs','remote-video.url'),'https://example.invalid/video');
  const destination=join(parent,'bad');
  rejects(()=>createBackup({root:s.root,projectId:s.projectId,destination}),['MISSING_BACKUP_CONTENT','CORRUPT_BACKUP_CONTENT','UNSAFE_BACKUP_PATH','INCOMPLETE_CONTENT_REFERENCE']);
  assert.equal(existsSync(destination),false);
});

for(const problem of ['lost blob','damaged blob','manifest omission','schema changed','database changed','extra file','missing seal','path traversal']) test(`verify and restore reject package ${problem}`,t=>{
  const s=setup(t), r=s.revision(s.object(),'包中正文'), parent=temp(t), backup=packageAt(s,parent);
  const manifest=JSON.parse(readFileSync(join(backup,'manifest.json'),'utf8'));
  if(problem==='lost blob') unlinkSync(join(backup,'blobs',r.contentHash));
  if(problem==='damaged blob') writeFileSync(join(backup,'blobs',r.contentHash),'damaged');
  if(problem==='manifest omission') manifest.blobs=[];
  if(problem==='schema changed') writeFileSync(join(backup,'schema.json'),'{}');
  if(problem==='database changed') {const db=new DatabaseSync(join(backup,'metadata.sqlite'));db.exec("UPDATE projects SET name='改名'");db.close();}
  if(problem==='extra file') writeFileSync(join(backup,'extra'),'unexpected');
  if(problem==='missing seal') unlinkSync(join(backup,'COMPLETE'));
  if(problem==='path traversal') manifest.blobs[0].path='../external';
  if(['manifest omission','path traversal'].includes(problem)) {const raw=JSON.stringify(manifest);writeFileSync(join(backup,'manifest.json'),raw);writeFileSync(join(backup,'COMPLETE'),digest(raw)+'\n');}
  assert.throws(()=>verifyBackup(backup));
  const destination=join(parent,'restore');assert.throws(()=>restoreBackup({backup,destination}));assert.equal(existsSync(destination),false);
});

test('new directories only: originals, existing targets and symlink aliases never overwritten',t=>{
  const s=setup(t), parent=temp(t), backup=packageAt(s,parent), existing=join(parent,'existing');mkdirSync(existing);writeFileSync(join(existing,'keep'),'unchanged');
  rejects(()=>restoreBackup({backup,destination:existing}),['DESTINATION_EXISTS']);
  rejects(()=>restoreBackup({backup,destination:join(backup,'nested')}),['UNSAFE_BACKUP_DESTINATION']);
  rejects(()=>createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,s.projectId,'nested')}),['UNSAFE_BACKUP_DESTINATION']);
  rejects(()=>createBackup({root:s.root,projectId:s.projectId,destination:backup}),['DESTINATION_EXISTS']);
  const alias=join(parent,'alias');symlinkSync(existing,alias);
  rejects(()=>restoreBackup({backup,destination:alias}),['DESTINATION_EXISTS']);
  assert.equal(readFileSync(join(existing,'keep'),'utf8'),'unchanged');
});

for(const text of ['api_key = synthetic-secret','{"access_token":"synthetic-private-value"}','-----BEGIN PRIVATE KEY-----\nSYNTHETIC','Bearer synthetic-token','https://user:password@example.invalid','xoxb-12345678901234567890123456789012']) test('embedded recognizable credentials block backup without altering creative bytes: '+text.split(/[ =:\n]/)[0],t=>{
  const s=setup(t), r=s.revision(s.object(),text), parent=temp(t), before=contentBytes(join(s.root,s.projectId));
  rejects(()=>createBackup({root:s.root,projectId:s.projectId,destination:join(parent,'blocked')}),['SENSITIVE_BACKUP_CONTENT']);
  assert.deepEqual(contentBytes(join(s.root,s.projectId)),before);
  assert.equal(s.query('revision',{revisionId:r.revisionId}).content.text,text);
});

test('unknown schema, external reference schema and mismatched project fail closed',t=>{
  const s=setup(t), parent=temp(t), db=dbOf(s);
  const supportedVersion=db.prepare('PRAGMA user_version').get().user_version;
  db.exec('CREATE TABLE external_resources(url TEXT);');
  rejects(()=>packageAt(s,parent),['UNSUPPORTED_BACKUP_SCHEMA']);
  db.exec('DROP TABLE external_resources; PRAGMA user_version=99;');
  rejects(()=>packageAt(s,parent),['UNSUPPORTED_BACKUP_SCHEMA']);
  db.exec('PRAGMA user_version='+supportedVersion+';');
  db.prepare('UPDATE projects SET id=?').run('11111111-1111-4111-8111-111111111111');db.close();
  rejects(()=>packageAt(s,parent),['PROJECT_MISMATCH']);
});

// WAL remains open and uncheckpointed: copying metadata.sqlite alone would lose this committed project name.
test('consistent snapshot includes live WAL commits and rejects dangling semantic references',t=>{
  const s=setup(t), parent=temp(t), db=dbOf(s);
  db.exec("PRAGMA wal_autocheckpoint=0; UPDATE projects SET name='只在WAL中的已提交事实',version=version+1;");
  assert.ok(existsSync(join(s.root,s.projectId,'metadata.sqlite-wal')));
  const backup=packageAt(s,parent), out=restoreBackup({backup,destination:join(parent,'restored')});
  assert.equal(facts(out.projectDirectory).projects[0].name,'只在WAL中的已提交事实');
  const oid=s.object(), r=s.revision(oid,'准确父版本');
  db.exec('DROP TRIGGER immutable_revision_update;');
  db.prepare('UPDATE revisions SET parents=? WHERE id=?').run('["11111111-1111-4111-8111-111111111111"]',r.revisionId);
  db.exec("CREATE TRIGGER immutable_revision_update BEFORE UPDATE ON revisions BEGIN SELECT RAISE(ABORT,'immutable revision'); END;");
  rejects(()=>createBackup({root:s.root,projectId:s.projectId,destination:join(parent,'invalid')}),['BACKUP_RELATION_MISMATCH']);
  db.close();
});

// A writer already in its transaction must finish before backup chooses its snapshot.
test('backup waits for a concurrent project writer before snapshotting',async t=>{
  const s=setup(t), parent=temp(t), db=dbOf(s), destination=join(parent,'backup');
  db.exec("BEGIN IMMEDIATE; UPDATE projects SET name='并发事务完成',version=version+1;");
  const child=spawn(process.execPath,[fileURLToPath(new URL('../src/backup-cli.mjs',import.meta.url)),'create',s.root,s.projectId,destination],{env:{PATH:process.env.PATH}});
  let stdout='',stderr='',closed=false;child.stdout.on('data',b=>stdout+=b);child.stderr.on('data',b=>stderr+=b);
  const done=new Promise(resolve=>child.on('close',status=>{closed=true;resolve(status);}));
  await new Promise(resolve=>setTimeout(resolve,150));
  assert.equal(closed,false);assert.equal(existsSync(destination),false);
  db.exec('COMMIT');db.close();
  assert.equal(await done,0,stdout+stderr);
  const out=restoreBackup({backup:destination,destination:join(parent,'restored')});
  assert.equal(facts(out.projectDirectory).projects[0].name,'并发事务完成');
});

for(const content of ['{"image_url":"https://example.invalid/image.png"}','```json\n{"audio_path":"/external/sound.wav"}\n```']) test('unmaterialized structured external resources explicitly block completeness',t=>{
  const s=setup(t), parent=temp(t), oid=s.object();
  s.revision(oid,'正常候选');
  const blob=Buffer.from(content);writeFileSync(join(s.root,s.projectId,'blobs',digest(blob)),blob);
  rejects(()=>packageAt(s,parent),['INCOMPLETE_EXTERNAL_REFERENCE']);
  assert.equal(existsSync(join(parent,'backup')),false);
});

test('unmodeled project resource directory cannot be silently omitted',t=>{
  const s=setup(t), parent=temp(t);mkdirSync(join(s.root,s.projectId,'media'));
  writeFileSync(join(s.root,s.projectId,'media','old.wav'),'synthetic');
  rejects(()=>packageAt(s,parent),['UNSUPPORTED_PROJECT_RESOURCE']);
});

import { schema } from '../src/core.mjs';
import { revisionSchema } from '../src/revisions.mjs';
for(const version of [1,2]) test(`schema v${version} restores without silently migrating source or losing schema`,t=>{
  const parent=temp(t), root=join(parent,'source');mkdirSync(root);
  const projectId='11111111-1111-4111-8111-111111111111',directory=join(root,projectId);mkdirSync(directory);
  const path=join(directory,'metadata.sqlite'),db=new DatabaseSync(path);
  db.exec(schema+(version===2?revisionSchema:''));
  db.prepare('INSERT INTO projects VALUES (1,?,?,1)').run(projectId,'历史schema');db.close();
  const before=readFileSync(path),backup=join(parent,'backup');
  assert.equal(createBackup({root,projectId,destination:backup}).schemaVersion,version);
  const out=restoreBackup({backup,destination:join(parent,'restored')});
  assert.deepEqual(facts(out.projectDirectory),facts(directory));
  assert.deepEqual(readFileSync(path),before);
});

// Deleted secrets in freelist/WAL pages must never leak through a physical database copy.
test('fresh database excludes deleted credential bytes and leaves source credential records unchanged',async t=>{
  const s=setup(t), f=await richFixture(s), parent=temp(t), db=dbOf(s);
  const sessions=db.prepare('SELECT * FROM review_sessions ORDER BY token_hash').all();
  db.exec('PRAGMA secure_delete=OFF;');
  db.prepare('INSERT INTO review_sessions VALUES (?,?,?,?,?)').run('SYNTHETIC_DELETED_SECRET'.repeat(400),s.members[0].actorId,'旧会话',0,0);
  db.prepare('DELETE FROM review_sessions WHERE token_hash LIKE ?').run('SYNTHETIC_DELETED_SECRET%');
  const backup=packageAt(s,parent);
  assert.equal(readFileSync(join(backup,'metadata.sqlite')).includes(Buffer.from('SYNTHETIC_DELETED_SECRET')),false);
  assert.deepEqual(db.prepare('SELECT * FROM review_sessions ORDER BY token_hash').all(),sessions);
  db.close();
});
