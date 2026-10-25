import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './p0b-support.mjs';
import { Core,newId } from '../src/core.mjs';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { startWorkspace } from '../src/workspace.mjs';
import { client } from './collaboration-fixture.mjs';
import { createBackup,restoreBackup } from '../src/backup.mjs';

const policyFor=s=>({actorIds:s.members.map(m=>m.actorId),projects:[{projectId:s.projectId,branchId:s.branch,members:s.members,access:s.members.map((m,i)=>({actorId:m.actorId,actions:i===0?['edit','approveRevision','adoptRevision','controlAgent','executeAgent']:[]}))}]});
const invoke=c=>(method,input={})=>c.call('v1',{version:'workbench/writing/v1',method,input});

test('persistent local session crosses 31 minutes and two days, including historical expired deadlines',async t=>{
 const s=setup(t),host=await startWorkspace({root:s.root,policy:policyFor(s)});t.after(()=>host.close());
 const c=await client(host.url),call=invoke(c),objectId=s.core.execute(s.command('createDocument',{name:'持续文稿',purpose:'script',episodeId:null})).objectId;
 const scope={projectId:s.projectId,objectId},originalNow=Date.now,base=originalNow();t.after(()=>{Date.now=originalNow;});
 const db=new DatabaseSync(join(s.root,s.projectId,'metadata.sqlite'));t.after(()=>db.close());
 // Simulates the stored deadline of an existing v20 session; no creative facts change.
 db.prepare('UPDATE review_sessions SET expires_at=?').run(base+30*60000);
 for(const minutes of [31,2880]){
  Date.now=()=>base+minutes*60000;
  const identity=(await call('inspectSession')).result;assert.equal(identity.projects[0].expiresAt,null);assert.equal(identity.projects[0].expired,false);
  assert.equal((await call('listProjects')).ok,true);
  const head=s.query('branchObject',{branchId:s.branch,objectId}).head;
  const draft=await call('saveDraft',{...scope,branchId:s.branch,baseRevisionId:head,expectedDraftVersion:(await call('readDocument',scope)).result.directions[0]?.draft?.version??0,commandId:newId(),text:'持续创作 '+minutes});assert.equal(draft.ok,true);
  const revision=await call('retainVersion',{...scope,branchId:s.branch,expectedDraftVersion:draft.result.version,commandId:newId()});assert.equal(revision.ok,true);
  for(const action of ['approveRevision','adoptRevision']){
   const preview=await call('prepareReview',{...scope,revisionId:revision.result.revisionId,expectedSelection:s.query('branchObject',{branchId:s.branch,objectId}).selectionVersion,commandId:newId(),reason:'明确的人类操作',action});assert.equal(preview.ok,true);
   Date.now=()=>base+(minutes+10)*60000; // UI preview itself has no five-minute deadline.
   const result=await call('answerReview',{reviewId:preview.result.reviewId,answer:'confirm'});assert.equal(result.ok,true);
  }
  assert.equal(s.query('branchObject',{branchId:s.branch,objectId}).selection,revision.result.revisionId);
 }
 assert.equal(db.prepare('SELECT count(*) n FROM approval_grants WHERE used_command IS NULL').get().n,0);
 assert.ok(db.prepare('SELECT token_hash FROM approval_grants').all().every(r=>r.token_hash.startsWith('direct-operation:')));
});

test('current action revocation applies to pending reviews and replay, while other members and Agent requests cannot adopt',async t=>{
 const s=setup(t),objectId=s.object(),r=s.revision(objectId,'准确正文'),host=await startWorkspace({root:s.root,policy:policyFor(s)});t.after(()=>host.close());
 const call=invoke(await client(host.url)),other=invoke(await client(host.sessions[1].url)),scope={projectId:s.projectId,objectId};
 const input={...scope,revisionId:r.revisionId,expectedSelection:0,commandId:newId(),reason:'明确批准',action:'approveRevision'};
 assert.equal((await other('prepareReview',input)).error.code,'ACTION_NOT_ALLOWED');
 const p=(await call('prepareReview',input)).result;
 assert.equal((await other('answerReview',{reviewId:p.reviewId,answer:'confirm'})).error.code,'REVIEW_NOT_PENDING');
 host.updateAccess({projectId:s.projectId,actorId:s.members[0].actorId,actions:['edit']});
 assert.equal((await call('answerReview',{reviewId:p.reviewId,answer:'confirm'})).error.code,'ACTION_NOT_ALLOWED');
 const c=s.command('adoptRevision',{branchId:s.branch,objectId,revisionId:r.revisionId,expectedSelection:0,baseline:'current',reason:'伪造工具操作'});
 assert.throws(()=>s.core.execute(c),/APPROVAL_REQUIRED/);
 assert.throws(()=>s.core.executeHumanRevision(c,s.core.openReviewSession(s.projectId,s.members[0].actorId)),/INVALID_HUMAN_EDIT/);
 assert.equal(s.query('reviewHistory',{branchId:s.branch,objectId}).length,0);
 const db=new DatabaseSync(join(s.root,s.projectId,'metadata.sqlite'));db.prepare('UPDATE review_members SET active=0 WHERE actor_id=?').run(s.members[0].actorId);db.close();
 assert.equal((await call('readDocument',scope)).error.code,'INVALID_MEMBER_SESSION');
 assert.equal((await call('saveRevision',{...scope,commandId:newId(),expectedHead:r.revisionId,text:'越权'})).error.code,'INVALID_MEMBER_SESSION');
});

test('direct member review is atomic, idempotent, scope bound, and recoverable without approval credentials',t=>{
 const s=setup(t),objectId=s.object(),r=s.revision(objectId,'不丢失正文'),actorId=s.members[0].actorId;
 const session=s.core.openReviewSession(s.projectId,actorId),reviewer=s.core.humanReviewHost({projectId:s.projectId,branchId:s.branch,actorId,actions:['approveRevision','adoptRevision']});
 const approve=s.command('approveRevision',{branchId:s.branch,objectId,revisionId:r.revisionId,expectedSelection:0,baseline:'current',reason:'批准'});
 const db=new DatabaseSync(join(s.root,s.projectId,'metadata.sqlite'));t.after(()=>db.close());
 db.exec("CREATE TRIGGER fail_direct_review BEFORE INSERT ON events BEGIN SELECT RAISE(ABORT,'synthetic operation failure'); END;");
 assert.throws(()=>reviewer.execute(approve,session),/synthetic operation failure/);
 assert.equal(db.prepare('SELECT count(*) n FROM approval_grants').get().n,0);assert.equal(s.query('reviewHistory',{branchId:s.branch,objectId}).length,0);
 db.exec('DROP TRIGGER fail_direct_review');const approved=reviewer.execute(approve,session);assert.deepEqual(reviewer.execute(approve,session),approved);
 const adopt={...approve,commandId:newId(),type:'adoptRevision'};reviewer.execute(adopt,session);assert.equal(s.query('reviewHistory',{branchId:s.branch,objectId}).length,2);
 assert.throws(()=>reviewer.execute({...adopt,payload:{...adopt.payload,branchId:newId()}},session),/ACTION_NOT_ALLOWED/);
 const noAdoption=s.core.humanReviewHost({projectId:s.projectId,branchId:s.branch,actorId,actions:['approveRevision']});assert.throws(()=>noAdoption.execute(adopt,session),/ACTION_NOT_ALLOWED/);
 const destination=join(s.root,'backup'),restored=join(s.root,'restore');createBackup({root:s.root,projectId:s.projectId,destination});restoreBackup({backup:destination,destination:restored});
 const core=new Core(restored,{members:s.members,confirm:()=>''});assert.throws(()=>core.queryForMember({projectId:s.projectId,type:'project'},session),/INVALID_MEMBER_SESSION/);
 assert.equal(core.query({projectId:s.projectId,type:'branchObject',branchId:s.branch,objectId}).selection,r.revisionId);
 assert.equal(core.query({projectId:s.projectId,type:'revision',revisionId:r.revisionId}).content.text,'不丢失正文');
});

test('trusted entry links remain member bound and one use; a restored session never restores a pending review',async t=>{
 const s=setup(t),host=await startWorkspace({root:s.root,policy:policyFor(s),reentryLifetimeMs:1000});t.after(()=>host.close());
 const c=await client(host.url),other=await client(host.sessions[1].url),link=host.issueReentry(s.members[0].actorId),key=new URL(link.url).hash.slice(1);
 assert.equal((await other.call('connect',{key})).error.code,'SESSION_MEMBER_MISMATCH');
 const entered=await client(link.url);assert.equal((await c.call('projects')).error.code,'FORBIDDEN');assert.equal((await entered.call('connect',{key})).error.code,'FORBIDDEN');
 const expired=host.issueReentry(s.members[0].actorId);await new Promise(r=>setTimeout(r,1020));assert.equal((await entered.call('connect',{key:new URL(expired.url).hash.slice(1)})).error.code,'REENTRY_LINK_EXPIRED');
});

test('eight processes replay a direct human operation once and its permissions survive host restart',async t=>{
 const {spawn}=await import('node:child_process'),s=setup(t),objectId=s.object(),r=s.revision(objectId,'并发原稿'),actorId=s.members[0].actorId,session=s.core.openReviewSession(s.projectId,actorId);
 const command=s.command('approveRevision',{branchId:s.branch,objectId,revisionId:r.revisionId,expectedSelection:0,baseline:'current',reason:'八进程同键批准'}),permissions={projectId:s.projectId,branchId:s.branch,actorId,actions:['approveRevision']};
 const source="import {Core} from './src/core.mjs';let text='';for await(const b of process.stdin)text+=b;const p=JSON.parse(text),core=new Core(p.root,{members:p.members,confirm:()=>''});process.stdout.write(JSON.stringify(core.humanReviewHost(p.permissions).execute(p.command,p.session)));";
 const child=()=>new Promise((resolve,reject)=>{const p=spawn(process.execPath,['--input-type=module','-e',source],{stdio:['pipe','pipe','pipe']});let out='',error='';p.stdout.on('data',b=>out+=b);p.stderr.on('data',b=>error+=b);p.on('error',reject);p.on('exit',code=>code===0?resolve(JSON.parse(out)):reject(Error(error)));p.stdin.end(JSON.stringify({root:s.root,members:s.members,permissions,command,session}));});
 const results=await Promise.all(Array.from({length:8},child));assert.ok(results.every(r=>r.decisionId===results[0].decisionId));assert.equal(s.query('reviewHistory',{branchId:s.branch,objectId}).length,1);
 const policy=policyFor(s);let host=await startWorkspace({root:s.root,policy});t.after(()=>host.close());
 host.updateAccess({projectId:s.projectId,actorId,actions:[]});await host.close();host=await startWorkspace({root:s.root,policy});
 const call=invoke(await client(host.url));assert.deepEqual((await call('inspectSession')).result.projects[0].actions,[]);
 assert.equal((await call('prepareReview',{projectId:s.projectId,objectId,revisionId:r.revisionId,expectedSelection:0,action:'adoptRevision',reason:'重启后不复活权限'})).error.code,'ACTION_NOT_ALLOWED');
 assert.throws(()=>s.core.humanReviewHost(permissions).execute(command,session),/ACTION_NOT_ALLOWED/);
 const backup=join(s.root,'revoked-backup');createBackup({root:s.root,projectId:s.projectId,destination:backup});restoreBackup({backup,destination:join(s.root,'revoked-restored')});
});
