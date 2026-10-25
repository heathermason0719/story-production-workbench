import test from 'node:test';
import { assert } from './support.mjs';
import { editFixture } from './edit-fixture.mjs';
import { facts,contentBytes } from './p0d-support.mjs';
import { createBackup,restoreBackup } from '../src/backup.mjs';
import { Core,newId } from '../src/core.mjs';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
const worker=new URL('./edit-worker.mjs',import.meta.url).pathname;
function call(p){return new Promise((resolve,reject)=>{const c=spawn(process.execPath,[worker],{env:{PATH:process.env.PATH}});let stdout='',stderr='';c.stdout.on('data',b=>stdout+=b);c.stderr.on('data',b=>stderr+=b);c.on('error',reject);c.on('close',exitCode=>{try{resolve({exitCode,result:JSON.parse(stdout),stderr});}catch(e){reject(Error(stdout+stderr));}});c.stdin.end(JSON.stringify(p));});}
test('EditPlan eight-process replay, two-writer CAS and same-member idempotence survive restart',async t=>{
 const s=await editFixture(t),p={root:s.root,command:s.createCommand,session:s.session},rs=await Promise.all(Array.from({length:8},()=>call(p)));assert.ok(rs.every(r=>r.exitCode===0));rs.forEach(r=>assert.deepEqual(r.result,rs[0].result));const first=rs[0].result;assert.equal(s.query('editPlans',{branchId:s.branch}).length,1);
 const c=s.command('saveEditRevision',{branchId:s.branch,objectId:first.objectId,expectedHead:first.revisionId,sourceRevisionId:first.revisionId,proposal:s.proposal}),races=await Promise.all([call({...p,command:c}),call({...p,command:{...c,commandId:newId()}})]);assert.equal(races.filter(r=>r.exitCode===0).length,1);assert.equal(races.find(r=>r.exitCode!==0).result.code,'HEAD_CONFLICT');assert.equal(s.query('editPlan',{branchId:s.branch,objectId:first.objectId}).versions.length,2);
 const session=s.core.openReviewSession(s.projectId,s.members[0].actorId);assert.deepEqual(new Core(s.root).executeHumanRevision(s.createCommand,session),first);const other=s.core.openReviewSession(s.projectId,s.members[1].actorId);assert.throws(()=>s.core.executeHumanRevision(s.createCommand,other),/IDEMPOTENCY_CONFLICT/);
});
test('Populated v16 four-process upgrade and DDL failure preserve original facts, blobs and old backup',async t=>{
 const s=await editFixture(t),dir=join(s.root,s.projectId),db=new DatabaseSync(join(dir,'metadata.sqlite'));db.exec('DROP TABLE revision_names; DROP TABLE discussion_turns; DROP TABLE discussion_threads; DROP TABLE reused_media_receipts; DROP TABLE reused_media_targets; DROP TABLE edit_documents; PRAGMA user_version=16;');const before=facts(dir),blobs=contentBytes(dir),backup=join(s.root,'v16');assert.equal(createBackup({root:s.root,projectId:s.projectId,destination:backup}).schemaVersion,16);const out=restoreBackup({backup,destination:join(s.root,'v16-restore')});assert.deepEqual(facts(out.projectDirectory),before);assert.deepEqual(contentBytes(out.projectDirectory),blobs);
 db.exec('CREATE TABLE edit_documents(synthetic_fault TEXT) STRICT;');const fault=facts(dir);assert.throws(()=>s.query('editPlans',{branchId:s.branch}),/already exists/);assert.deepEqual(facts(dir),fault);assert.equal(db.prepare('PRAGMA user_version').get().user_version,16);db.exec('DROP TABLE edit_documents');db.close();
 const results=await Promise.all(Array.from({length:4},()=>call({root:s.root,query:{projectId:s.projectId,type:'editPlans',branchId:s.branch}})));assert.ok(results.every(r=>r.exitCode===0));const after=facts(dir);delete after.revision_names;delete after.discussion_turns;delete after.discussion_threads;delete after.edit_documents;delete after.reused_media_targets;delete after.reused_media_receipts;assert.deepEqual(after,before);assert.deepEqual(contentBytes(dir),blobs);const check=new DatabaseSync(join(dir,'metadata.sqlite'));assert.equal(check.prepare('PRAGMA user_version').get().user_version,20);check.close();assert.ok(s.create().revisionId);
});
