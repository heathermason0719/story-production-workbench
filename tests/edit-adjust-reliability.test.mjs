import test from 'node:test';
import { assert } from './support.mjs';
import { editFixture } from './edit-fixture.mjs';
import { adjustmentFields,adjustEdit } from '../src/edit-adjust.mjs';
import { facts,contentBytes } from './p0d-support.mjs';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { newId } from '../src/core.mjs';
function run(p){return new Promise((resolve,reject)=>{const child=spawn(process.execPath,[new URL('./session-worker.mjs',import.meta.url).pathname],{env:{PATH:process.env.PATH}});let stdout='';child.stdout.on('data',b=>stdout+=b);child.stderr.resume();child.on('error',reject);child.on('close',exit=>resolve({exit,...JSON.parse(stdout)}));child.stdin.end(JSON.stringify(p));});}
test('Eight fresh member sessions replay adjusted save and two adjusted writers compete without overriding histories',async t=>{
 const s=await editFixture(t),first=s.create(),raw=adjustmentFields(s.proposal);raw.sounds[s.body.cues[1].cueId].gain='0.5';const proposal=adjustEdit(s.proposal,raw,s.materials),command=s.command('saveEditRevision',{branchId:s.branch,objectId:first.objectId,expectedHead:first.revisionId,sourceRevisionId:first.revisionId,proposal}),p={root:s.root,projectId:s.projectId,members:s.members,actorId:s.members[0].actorId,command};
 const results=await Promise.all(Array.from({length:8},()=>run(p)));assert.ok(results.every(r=>r.ok));results.forEach(r=>assert.deepEqual(r.result,results[0].result));assert.equal(s.query('editPlan',{branchId:s.branch,objectId:first.objectId}).versions.length,2);
 const second=results[0].result,commands=[0.25,0.75].map(gain=>({...command,commandId:newId(),payload:{...command.payload,expectedHead:second.revisionId,proposal:{...proposal,sounds:proposal.sounds.map((v,i)=>({...v,gain:i?gain:v.gain}))}}}));
 const races=await Promise.all(commands.map(command=>run({...p,command})));assert.equal(races.filter(r=>r.ok).length,1);assert.equal(races.find(r=>!r.ok).code,'HEAD_CONFLICT');assert.equal(s.query('editPlan',{branchId:s.branch,objectId:first.objectId}).versions.length,3);
 assert.equal((await run({...p,actorId:s.members[1].actorId})).code,'IDEMPOTENCY_CONFLICT');
 const dir=join(s.root,s.projectId),db=new DatabaseSync(join(dir,'metadata.sqlite')),before=facts(dir),blobs=contentBytes(dir),head=s.query('branchObject',{branchId:s.branch,objectId:first.objectId}).head;
 for(const table of ['revisions','receipts','events']){db.exec(`CREATE TRIGGER synthetic_adjust_fault BEFORE INSERT ON ${table} BEGIN SELECT RAISE(ABORT,'adjusted save fault'); END;`);assert.throws(()=>s.core.executeHumanRevision({...command,commandId:newId(),payload:{...command.payload,expectedHead:head}},s.session),/adjusted save fault/);db.exec('DROP TRIGGER synthetic_adjust_fault');assert.deepEqual(facts(dir),before);for(const [h,b] of Object.entries(blobs))assert.equal(contentBytes(dir)[h],b);}db.close();
});
