import test from 'node:test';
import { assert } from './support.mjs';
import { setup } from './p0b-support.mjs';
import { Core,newId } from '../src/core.mjs';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { startWorkspace } from '../src/workspace.mjs';
import { client } from './collaboration-fixture.mjs';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
test('Actual bounded session expiry, trusted re-entry, revoked membership and insertion failure',async t=>{
 const s=setup(t),host=new Core(s.root,{members:s.members,confirm:async(v,c)=>c,sessionLifetimeMs:1000}),session=host.openReviewSession(s.projectId,s.members[0].actorId);
 assert.equal(host.inspectReviewSession(s.projectId,session).expired,false);await sleep(1020);assert.equal(host.inspectReviewSession(s.projectId,session).expired,true);assert.throws(()=>host.queryForMember({projectId:s.projectId,type:'project'},session),/SESSION_EXPIRED/);
 const next=host.reenterReviewSession(s.projectId,s.members[0].actorId);assert.notEqual(next,session);assert.equal(host.inspectReviewSession(s.projectId,next).actorId,s.members[0].actorId);assert.throws(()=>new Core(s.root).reenterReviewSession(s.projectId,s.members[0].actorId),/TRUSTED_REVIEW_ONLY/);assert.throws(()=>host.reenterReviewSession(s.projectId,newId()),/NOT_PROJECT_MEMBER/);
 assert.throws(()=>new Core(s.root,{members:s.members,confirm:()=>{},sessionLifetimeMs:1800001}),/INVALID_REVIEW_HOST/);
 const db=new DatabaseSync(join(s.root,s.projectId,'metadata.sqlite')),count=db.prepare('SELECT count(*) n FROM review_sessions').get().n;
 db.exec("CREATE TRIGGER synthetic_session_failure BEFORE INSERT ON review_sessions BEGIN SELECT RAISE(ABORT,'synthetic session failure'); END;");assert.throws(()=>host.reenterReviewSession(s.projectId,s.members[0].actorId),/synthetic session failure/);assert.equal(db.prepare('SELECT count(*) n FROM review_sessions').get().n,count);db.exec('DROP TRIGGER synthetic_session_failure');
 db.prepare('UPDATE review_members SET active=0 WHERE actor_id=?').run(s.members[0].actorId);assert.throws(()=>host.reenterReviewSession(s.projectId,s.members[0].actorId),/NOT_PROJECT_MEMBER/);assert.equal(db.prepare('SELECT active FROM review_members WHERE actor_id=?').get(s.members[0].actorId).active,0);db.close();
});
test('Workspace re-entry is single-use, expiring, bound to member and configured actions',async t=>{
 const s=setup(t),policy={actorIds:s.members.map(m=>m.actorId),projects:[{projectId:s.projectId,branchId:s.branch,members:s.members,access:[{actorId:s.members[0].actorId,actions:['edit']},{actorId:s.members[1].actorId,actions:[]}]}]},host=await startWorkspace({root:s.root,policy,sessionLifetimeMs:1000,reentryLifetimeMs:600});t.after(()=>host.close());const c=await client(host.url),other=await client(host.sessions[1].url);
 assert.equal((await c.call('session')).result.actorId,s.members[0].actorId);await sleep(1020);assert.equal((await c.call('projects')).error.code,'SESSION_EXPIRED');assert.equal((await c.call('session')).result.projects[0].expired,true);assert.equal((await c.call('reenter',{actorId:s.members[0].actorId})).error.code,'NOT_FOUND');
 const link=host.issueReentry(s.members[0].actorId),key=new URL(link.url).hash.slice(1);assert.equal((await other.call('connect',{key})).error.code,'SESSION_MEMBER_MISMATCH');assert.equal((await c.call('connect',{key,actorId:s.members[1].actorId})).ok,false);
 const reconnected=await client(link.url);assert.equal((await reconnected.call('session')).result.actorId,s.members[0].actorId);assert.deepEqual((await reconnected.call('session')).result.projects[0].actions,['edit']);assert.equal((await c.call('projects')).error.code,'FORBIDDEN');assert.equal((await reconnected.call('connect',{key})).error.code,'FORBIDDEN');
 const expired=host.issueReentry(s.members[1].actorId);await sleep(650);assert.equal((await other.call('connect',{key:new URL(expired.url).hash.slice(1)})).error.code,'REENTRY_LINK_EXPIRED');
 const ro=await client(host.issueReentry(s.members[1].actorId).url);assert.deepEqual((await ro.call('session')).result.projects[0].actions,[]);assert.equal((await ro.call('save',{projectId:s.projectId,objectId:s.object(),commandId:newId(),expectedHead:null,text:'无权写'})).error.code,'ACTION_NOT_ALLOWED');assert.throws(()=>host.issueReentry(newId()),/NOT_PROJECT_MEMBER/);
});
test('Expiry across a human confirmation rejects approval and re-entry never carries a pending grant',async t=>{
 const s=setup(t),objectId=s.object(),r=s.revision(objectId,'准确合成正文');let release;
 const host=new Core(s.root,{members:s.members,sessionLifetimeMs:1000,confirm:()=>new Promise(resolve=>release=resolve)}),session=host.openReviewSession(s.projectId,s.members[0].actorId),c=s.command('approveRevision',{branchId:s.branch,objectId,revisionId:r.revisionId,expectedSelection:0,baseline:'current',reason:'到期挑战'});
 const pending=host.confirmReview(c,session);pending.catch(()=>{});await sleep(1020);release('wrong');await assert.rejects(pending,/REVIEW_DECLINED/);
 let challenge;const h=new Core(s.root,{members:s.members,sessionLifetimeMs:1000,confirm:(_v,value)=>{challenge=value;return new Promise(resolve=>release=resolve);}}),fresh=h.reenterReviewSession(s.projectId,s.members[0].actorId),completion=h.confirmReview(c,fresh);completion.catch(()=>{});await sleep(1020);release(challenge);await assert.rejects(completion,/SESSION_EXPIRED/);assert.equal(s.query('reviewHistory',{branchId:s.branch,objectId}).length,0);
 const policy={actorId:s.members[0].actorId,projects:[{projectId:s.projectId,branchId:s.branch,members:s.members}]},workspace=await startWorkspace({root:s.root,policy});t.after(()=>workspace.close());const browser=await client(workspace.url),review=await browser.call('review',{projectId:s.projectId,objectId,revisionId:r.revisionId,expectedSelection:0,baseline:'current',reason:'重新进入前的挑战',action:'approveRevision'});assert.equal(review.ok,true);const entered=await client(workspace.issueReentry(s.members[0].actorId).url);assert.equal((await entered.call('confirm',{reviewId:review.result.reviewId,answer:review.result.challenge})).error.code,'REVIEW_NOT_PENDING');assert.equal(s.query('reviewHistory',{branchId:s.branch,objectId}).length,0);
});
