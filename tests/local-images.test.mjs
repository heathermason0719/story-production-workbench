import test from 'node:test';
import { assert,invoke } from './support.mjs';
import { localFixture,localPNG } from './local-images-fixture.mjs';
import { Core,newId } from '../src/core.mjs';
import { hash } from '../src/contracts.mjs';
import { crc32 } from '../src/image-codec.mjs';
import { facts,contentBytes } from './p0d-support.mjs';
import { createBackup,restoreBackup } from '../src/backup.mjs';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { spawn } from 'node:child_process';
for(const serial of [false,true])test('local PNG exact scope, two candidates, reject / approve / adopt, replacement and reopening '+serial,async t=>{
 const s=await localFixture(t,serial),bytes=localPNG(1),c=s.localCommand(bytes),a=s.receive(bytes,c);assert.deepEqual(s.receive(bytes,c),a);
 const b=s.receive(localPNG(2),s.localCommand(localPNG(2),a.objectId,a.revisionId));let target=s.query('localImageTarget',{objectId:a.objectId});assert.equal(target.candidates.length,2);assert.equal(target.state.selection,null);assert.equal(target.basis.requirement.targetId,s.shots[0].objectId);assert.equal(s.query('object',{objectId:a.objectId}).parentId,s.episode?.objectId??null);
 assert.equal(a.manifest.contentHash,hash(bytes));assert.equal(a.manifest.source.creator,null);assert.equal(a.manifest.receiver.actorId,s.members[0].actorId);for(const k of ['provider','model','prompt','requestId','remoteId'])assert.equal(k in a.manifest,false);
 assert.equal(s.query('localImageBytes',{objectId:a.objectId,revisionId:a.revisionId}).base64,bytes.toString('base64'));
 s.core.execute(s.command('previewRevision',{branchId:s.branch,objectId:a.objectId,revisionId:b.revisionId}));assert.equal(s.query('branchObject',{branchId:s.branch,objectId:a.objectId}).selection,null);
 const p={branchId:s.branch,objectId:a.objectId,revisionId:b.revisionId,expectedSelection:0,baseline:'current',reason:'合成拒用第二候选'};await s.human('rejectRevision',p);await assert.rejects(s.human('adoptRevision',p),/REVISION_NOT_APPROVED/);
 await s.human('approveRevision',{...p,revisionId:a.revisionId});assert.equal(s.query('branchObject',{branchId:s.branch,objectId:a.objectId}).selection,null);await s.human('adoptRevision',{...p,revisionId:a.revisionId});
 const rejectAdopted={...p,revisionId:a.revisionId,expectedSelection:1};await s.human('rejectRevision',rejectAdopted);assert.equal(s.query('branchObject',{branchId:s.branch,objectId:a.objectId}).selection,a.revisionId);await assert.rejects(s.human('adoptRevision',rejectAdopted),/REVISION_NOT_APPROVED/);
 const d=s.receive(localPNG(3),s.localCommand(localPNG(3),a.objectId,b.revisionId));assert.equal(s.query('branchObject',{branchId:s.branch,objectId:a.objectId}).selection,a.revisionId);await s.adopt(a.objectId,d.revisionId);
 assert.equal(s.query('selectionHistory',{branchId:s.branch,objectId:a.objectId})[0].revisionId,a.revisionId);assert.equal(s.query('localImageTarget',{objectId:a.objectId}).candidates.length,3);assert.equal(s.plan(s.planObject.objectId).state.selection,s.planRevision.revisionId);
 const core=new Core(s.root);assert.deepEqual(core.query({projectId:s.projectId,type:'localImageTarget',objectId:a.objectId}),s.query('localImageTarget',{objectId:a.objectId}));assert.equal(s.query('executionRuns').length,0);
});
test('local reception refuses absent host/session, altered replay, forged edits, mismatched scope and stale inputs',async t=>{
 const s=await localFixture(t),bytes=localPNG(1),c=s.localCommand(bytes);assert.throws(()=>s.core.execute(c),/TRUSTED_LOCAL_IMAGE_HOST_REQUIRED/);assert.throws(()=>s.core.receiveLocalImage(c,'0'.repeat(64),bytes),/INVALID_MEMBER_SESSION/);assert.throws(()=>s.core.receiveLocalImage(c,s.session,undefined),/LOCAL_IMAGE_BYTES_REQUIRED/);
 for(const extra of [{requirementId:newId()},{planRevisionId:s.script.revisionId},{objectId:s.doc.objectId},{branchId:newId()}])assert.throws(()=>s.receive(bytes,s.localCommand(bytes,null,null,extra)));
 const a=s.receive(bytes,c);assert.throws(()=>s.receive(localPNG(2),c),/MEDIA_CONTENT_MISMATCH/);assert.throws(()=>s.receive(bytes,{...c,payload:{...c.payload,source:{...c.payload.source,creator:'伪造重放'}}}),/IDEMPOTENCY_CONFLICT/);
 assert.throws(()=>s.revision(a.objectId,'伪造', [a.revisionId]),/LOCAL_IMAGE_RECEIPT_REQUIRED/);
 assert.throws(()=>s.receive(bytes,s.localCommand(bytes,a.objectId,null)),/HEAD_CONFLICT/);assert.throws(()=>s.receive(bytes,s.localCommand(bytes)),/LOCAL_IMAGE_TARGET_EXISTS/);
 const other=await localFixture(t);assert.throws(()=>other.core.receiveLocalImage({...c,projectId:other.projectId},other.session,bytes));
 const newer=s.revision(s.appearance.objectId,'已更新准确输入',[s.appearance.revisionId]);await s.adopt(s.appearance.objectId,newer.revisionId);assert.throws(()=>s.receive(bytes,s.localCommand(bytes,a.objectId,a.revisionId)),/STALE_EXECUTION_INPUT/);
});
test('local reception invalid bytes, SQLite seams and filesystem write/fsync/rename failures leave no success facts',async t=>{
 const s=await localFixture(t),bytes=localPNG(7),dir=join(s.root,s.projectId),db=new DatabaseSync(join(dir,'metadata.sqlite'));
 for(const data of [Buffer.alloc(0),Buffer.from('https://example.invalid/a.png'),Buffer.from([255,216,255]),bytes.subarray(0,-1)]){const before=facts(dir);assert.throws(()=>s.receive(data));assert.deepEqual(facts(dir),before);}
 const unsupported=Buffer.from(bytes);unsupported[25]=3;unsupported.writeUInt32BE(crc32(unsupported.subarray(12,29)),29);assert.throws(()=>s.receive(unsupported),/UNSUPPORTED_IMAGE_FORMAT/);
 const broken=Buffer.from(bytes);broken[broken.length-5]^=1;assert.throws(()=>s.receive(broken));
 for(const table of ['objects','local_image_targets','revisions','branch_objects','local_image_receipts','receipts','events']){const before=facts(dir);db.exec(`CREATE TRIGGER local_failure BEFORE INSERT ON ${table} BEGIN SELECT RAISE(ABORT,'synthetic-local-failure'); END;`);assert.throws(()=>s.receive(bytes),/synthetic-local-failure/);assert.deepEqual(facts(dir),before);db.exec('DROP TRIGGER local_failure');}db.close();
 for(const method of ['writeFileSync','fsyncSync','renameSync']){const data=localPNG(method.length+100),original=fs[method],before=facts(dir);fs[method]=()=>{throw Error('synthetic-file-failure');};syncBuiltinESMExports();try{assert.throws(()=>s.receive(data),/synthetic-file-failure/);}finally{fs[method]=original;syncBuiltinESMExports();}assert.deepEqual(facts(dir),before);}
 const a=s.receive(bytes);assert.equal(s.query('localImageTarget',{objectId:a.objectId}).candidates.length,1);createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'after-faults')});
});
test('local reception backup closure catches missing, corrupt and removed receipts; restores all facts and bytes',async t=>{
 const s=await localFixture(t),bytes=localPNG(8),command=s.localCommand(bytes),a=s.receive(bytes,command),dir=join(s.root,s.projectId);await s.adopt(a.objectId,a.revisionId);
 const backup=join(s.root,'backup'),before=facts(dir),blobs=contentBytes(dir);createBackup({root:s.root,projectId:s.projectId,destination:backup});const out=restoreBackup({backup,destination:join(s.root,'restore')});assert.deepEqual(facts(out.projectDirectory),before);assert.deepEqual(contentBytes(out.projectDirectory),blobs);
 const path=join(dir,'blobs',a.manifest.contentHash);fs.unlinkSync(path);assert.throws(()=>s.receive(bytes,command),/MISSING_CONTENT/);assert.throws(()=>createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'missing')}));fs.writeFileSync(path,Buffer.from('bad'));assert.throws(()=>createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'corrupt')}));fs.writeFileSync(path,bytes);
 const stored=join(backup,'blobs',a.manifest.contentHash);fs.unlinkSync(stored);assert.throws(()=>restoreBackup({backup,destination:join(s.root,'missing-restore')}));fs.writeFileSync(stored,'bad');assert.throws(()=>restoreBackup({backup,destination:join(s.root,'bad-restore')}));
 const db=new DatabaseSync(join(dir,'metadata.sqlite')),trigger=db.prepare("SELECT sql FROM sqlite_master WHERE name='immutable_local_image_receipts_delete'").get().sql;db.exec('DROP TRIGGER immutable_local_image_receipts_delete; DELETE FROM local_image_receipts;');db.exec(trigger);db.close();assert.throws(()=>createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'missing-receipt')}),/LOCAL_IMAGE_RELATION_MISMATCH/);
});
const worker=data=>new Promise((resolve,reject)=>{const p=spawn(process.execPath,[new URL('./local-images-worker.mjs',import.meta.url).pathname],{env:{PATH:process.env.PATH}});let out='';p.stdout.on('data',b=>out+=b);p.stderr.resume();p.on('error',reject);p.on('close',code=>resolve({code,result:JSON.parse(out)}));p.stdin.end(JSON.stringify(data));});
test('local v13 additive migration is atomic, four first opens and eight same-key receives serialize',async t=>{
 const s=await localFixture(t),dir=join(s.root,s.projectId),db=new DatabaseSync(join(dir,'metadata.sqlite'));db.exec('DROP TABLE revision_names; DROP TABLE discussion_turns; DROP TABLE discussion_threads; DROP TABLE reused_media_receipts; DROP TABLE reused_media_targets; DROP TABLE edit_documents; DROP TABLE local_audio_receipts; DROP TABLE local_audio_targets; DROP TABLE audio_receipts; DROP TABLE audio_targets; DROP TABLE audio_batches; DROP TABLE video_receipts; DROP TABLE video_targets; DROP TABLE video_batches; DROP TABLE local_image_receipts; DROP TABLE local_image_targets; PRAGMA user_version=13;');const before=facts(dir),backup=join(s.root,'v13');assert.equal(createBackup({root:s.root,projectId:s.projectId,destination:backup}).schemaVersion,13);assert.deepEqual(facts(restoreBackup({backup,destination:join(s.root,'v13-restore')}).projectDirectory),before);
 db.exec('CREATE TABLE local_image_receipts(fault TEXT) STRICT;');const fault=facts(dir);assert.throws(()=>s.query('localImageTargets',{branchId:s.branch}),/already exists/);assert.deepEqual(facts(dir),fault);assert.equal(db.prepare('PRAGMA user_version').get().user_version,13);db.exec('DROP TABLE local_image_receipts');db.close();
 const opens=await Promise.all(Array.from({length:4},()=>invoke(s.root,'query',{projectId:s.projectId,type:'localImageTargets',branchId:s.branch})));assert.ok(opens.every(r=>r.status===0));for(const [k,v]of Object.entries(before))assert.deepEqual(facts(dir)[k],v);
 const data={root:s.root,command:s.localCommand(localPNG(10)),session:s.session,base64:localPNG(10).toString('base64')};const results=await Promise.all(Array.from({length:8},()=>worker(data)));assert.ok(results.every(r=>r.code===0));for(const r of results)assert.deepEqual(r,results[0]);assert.equal(s.query('localImageTargets',{branchId:s.branch})[0].candidates.length,1);
 const a=results[0].result,cas=await Promise.all([11,12].map(seed=>worker({...data,command:s.localCommand(localPNG(seed),a.objectId,a.revisionId),base64:localPNG(seed).toString('base64')})));assert.deepEqual(cas.map(r=>r.code).sort(),[0,1]);assert.equal(s.query('localImageTarget',{objectId:a.objectId}).candidates.length,2);
});

test('populated v13 generation and unknown survive upgrade; local targets do not overwrite unrelated requirements or generated adoption',async t=>{
 const {mediaFixture}=await import('./media-fixture.mjs'),{fakeImageProvider}=await import('../src/fake-image-provider.mjs');
 const s=await mediaFixture(t,true),one=s.prepare(),done=await s.run(one.workId),generated=s.batch.targets[0].objectId;await s.adopt(generated,done.received.revisionId);
 const policy=await s.authorize(),two=s.prepare(generated,policy);await s.run(two.workId,policy,fakeImageProvider(join(s.root,'fake-ledger.sqlite'),{mode:'lost-response'}));
 const dir=join(s.root,s.projectId),db=new DatabaseSync(join(dir,'metadata.sqlite'));db.exec('DROP TABLE revision_names; DROP TABLE discussion_turns; DROP TABLE discussion_threads; DROP TABLE reused_media_receipts; DROP TABLE reused_media_targets; DROP TABLE edit_documents; DROP TABLE local_audio_receipts; DROP TABLE local_audio_targets; DROP TABLE audio_receipts; DROP TABLE audio_targets; DROP TABLE audio_batches; DROP TABLE video_receipts; DROP TABLE video_targets; DROP TABLE video_batches; DROP TABLE local_image_receipts; DROP TABLE local_image_targets; PRAGMA user_version=13;');db.close();
 const before=facts(dir),blobs=contentBytes(dir),backup=join(s.root,'populated-v13');assert.equal(createBackup({root:s.root,projectId:s.projectId,destination:backup}).schemaVersion,13);assert.deepEqual(facts(restoreBackup({backup,destination:join(s.root,'old-v13')}).projectDirectory),before);
 assert.deepEqual(s.query('localImageTargets',{branchId:s.branch}),[]);for(const [k,v]of Object.entries(before))assert.deepEqual(facts(dir)[k],v);assert.deepEqual(contentBytes(dir),blobs);
 const session=s.core.openReviewSession(s.projectId,s.members[0].actorId),receive=(requirementId,seed,objectId=null,expectedHead=null)=>{const bytes=localPNG(seed);return s.core.receiveLocalImage(s.command('receiveLocalImage',{branchId:s.branch,planId:s.planObject.objectId,planRevisionId:s.planRevision.revisionId,requirementId,objectId,expectedHead,contentHash:hash(bytes),source:{description:'合成工程 fixture',creator:null,origin:null,permission:'仅本机测试'}}),session,bytes);};
 const a=receive(s.body.requirements[0].requirementId,50),b=receive(s.body.requirements[1].requirementId,51);const unrelated=s.query('localImageTarget',{objectId:b.objectId});receive(s.body.requirements[0].requirementId,52,a.objectId,a.revisionId);assert.deepEqual(s.query('localImageTarget',{objectId:b.objectId}),unrelated);assert.equal(s.query('imageTarget',{objectId:generated}).state.selection,done.received.revisionId);assert.equal(s.query('executionRun',{runId:two.runId}).workItems[0].attempts[0].runtime.status,'unknown');
});
