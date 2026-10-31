import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {setup} from './p0b-support.mjs';
import {facts,contentBytes} from './p0d-support.mjs';
import {newId} from '../src/core.mjs';
import {createWorkspaceApplication} from '../src/workspace-application.mjs';
import {createWritingService} from '../src/writing-service.mjs';
import {continuityExecutors,initialIdea} from '../docs/evidence/p2m/fixtures.mjs';
import {assertNativeQuiescent} from '../docs/evidence/p3c/native-preflight.mjs';
import {controlledFixture} from './control-fixture.mjs';
import {creatorCommandId} from '../src/controlled-creator.mjs';

async function fixture(t,maxCalls=8,{continuity=true}={}){
 const s=setup(t),executors=continuityExecutors(),runtime={executor:{id:'codex-cli',version:'synthetic',model:'native-preflight-synthetic'}},session=s.core.openReviewSession(s.projectId,s.members[0].actorId),entry={projectId:s.projectId,branchId:s.branch,actorId:s.members[0].actorId,session,members:s.members,actions:['edit','organize','createWriting','controlAgent','executeAgent']};
 const writing=createWritingService({core:s.core,runtime,start:executors.writingStart}),app=createWorkspaceApplication({core:s.core,writingService:writing,reviewHost:()=>s.core}),context=app.createContext({actorId:entry.actorId,entries:new Map([[s.projectId,entry]])}),call=(method,input)=>app.invoke(context,{version:'workbench/writing/v1',method,input:{projectId:s.projectId,...input}});
 t.after(async()=>{await writing.close();app.close();});
 const basis=s.core.execute(s.command('createDocument',{name:'合成依据',purpose:'intent',episodeId:null})).objectId,r=s.revision(basis,initialIdea),p=await call('organizeCreation',{commandId:newId(),title:'合成完整创作',instruction:'只验证恢复是否写入，不代表创作质量。',basis:{objectId:basis,revisionId:r.revisionId,branchId:s.branch},episodeIds:[],output:'script',...(continuity?{continuity:'continuity/v1'}:{}),existing:[]});
 const started=await call('startCreation',{commandId:newId(),planId:p.planId,expectedPlanVersion:1,selection:null,maxCalls,expiresAt:null}),dir=join(s.root,s.projectId);
 const wait=async predicate=>{for(let i=0;i<500;i++){const p=s.query('creationPlan',{planId:pId});if(predicate(p))return p;await new Promise(r=>setTimeout(r,10));}assert.fail('synthetic creation did not settle');},pId=p.planId;
 const total=continuity?8:2;await wait(p=>maxCalls===total?p.bindings.filter(b=>b.origin==='automatic').length===total:executors.records.writing.length===maxCalls);
 await writing.close();
 return {...s,dir,entry,call,planId:p.planId,authorizationId:started.authorizationId,executors,runtime,session,read:()=>s.query('creationPlan',{planId:p.planId}),async resume(){const next=createWritingService({core:s.core,runtime,start:executors.writingStart});next.resumeCreations([entry]);await new Promise(r=>setTimeout(r,30));await next.close();}};
}
async function inspectUnchanged(s){const before=facts(s.dir),bytes=contentBytes(s.dir),result=await assertNativeQuiescent(s.dir);assert.deepEqual(facts(s.dir),before);assert.deepEqual(contentBytes(s.dir),bytes);return result;}
test('complete exact automatic results allow read-only replay of existing issue receipts; real resume adds no facts or calls',async t=>{
 const s=await fixture(t),before=facts(s.dir),bytes=contentBytes(s.dir),calls=s.executors.records.writing.length,result=await inspectUnchanged(s);
 assert.equal(result.completedNoWrite,1);assert.ok(result.issueReceiptReplays>0);assert.equal(result.blockedRemaining,0);
 await s.resume();assert.equal(s.executors.records.writing.length,calls);assert.deepEqual(facts(s.dir),before);assert.deepEqual(contentBytes(s.dir),bytes);
});
test('complete creation without machine issues needs no receipt replay or new call',async t=>{
 const s=await fixture(t,2,{continuity:false}),before=facts(s.dir),result=await inspectUnchanged(s);assert.equal(result.completedNoWrite,1);assert.equal(result.issueReceiptReplays,0);await s.resume();assert.equal(s.executors.records.writing.length,2);assert.deepEqual(facts(s.dir),before);
});
test('changed current target definition cannot borrow a completed frozen result',async t=>{
 const s=await fixture(t,2,{continuity:false}),p=s.read(),{targets}=p;
 s.core.executeHumanRevision(s.command('saveCreationPlan',{planId:p.planId,branchId:p.branchId,expectedPlanVersion:p.version,title:p.title,instruction:p.instruction,targets:targets.map((target,i)=>i===1?{...target,instruction:target.instruction+' 本次改了要求。'}:target)}),s.session);
 const before=facts(s.dir);await assert.rejects(()=>assertNativeQuiescent(s.dir),/unfinished or changed creation/);assert.deepEqual(facts(s.dir),before);
});
test('completed label is insufficient when recheck would synchronize a newly recorded issue',async t=>{
 const s=await fixture(t),p=s.read(),issue=p.issues.find(i=>i.recheckOf===null),{issueId,actions,...payload}=issue;
 // A legitimate additional issue has a new identity, requiring a new recheck
 // record on resume even though all eight automatic results already exist.
 s.core.executeHumanRevision(s.command('recordCreationIssue',payload),s.session);
 const before=facts(s.dir),calls=s.executors.records.writing.length;
 await assert.rejects(()=>assertNativeQuiescent(s.dir),/recovery would write/);assert.deepEqual(facts(s.dir),before);
 await s.resume();assert.equal(s.executors.records.writing.length,calls);assert.equal(s.read().issues.length,p.issues.length+2);
});
test('an existing command id with a different full fingerprint is not a safe receipt replay',async t=>{
 const s=await fixture(t),p=s.read(),{issueId,actions,...payload}=p.issues.find(i=>i.recheckOf===null),added=s.core.executeHumanRevision(s.command('recordCreationIssue',payload),s.session),target=p.targets.find(t=>t.operation?.kind==='recheck'),key=creatorCommandId(s.authorizationId,'recheck-'+target.id+'-'+added.issueId);
 s.core.executeHumanRevision(s.command('recordCreationRequest',{branchId:s.branch,intent:JSON.stringify({synthetic:'receipt collision'})},{commandId:key}),s.session);
 const before=facts(s.dir);await assert.rejects(()=>assertNativeQuiescent(s.dir),/recovery would write or conflict/);assert.deepEqual(facts(s.dir),before);
});
for(const status of ['reserved','submitted','unknown','cancel_requested'])test(status+' execution remains blocked before any creation check',async t=>{
 const s=controlledFixture(t),run=s.start(),attempt=s.claim(run),dir=join(s.root,s.projectId);
 if(status!=='reserved')s.submit(attempt);
 if(status==='unknown')s.call('recordControlledOutcome',{attemptId:attempt.attemptId,workerId:attempt.workerId,status,diagnostic:'synthetic unknown',usage:null});
 if(status==='cancel_requested')s.control('revokeProductionAuthorization',{authorizationId:s.authorization.id,text:'synthetic cancellation'});
 const before=facts(dir);await assert.rejects(()=>assertNativeQuiescent(dir),/active|reconciliation/);assert.deepEqual(facts(dir),before);
});
for(const revoke of [false,true])test('unfinished exact authorization stays blocked despite exhausted calls'+(revoke?' and revocation':''),async t=>{
 const s=await fixture(t,1);if(revoke)s.core.controlHost([{actorId:s.entry.actorId,actions:['revoke']}]).execute({...s.command('revokeProductionAuthorization',{authorizationId:s.authorizationId,text:'合成撤回'}),expectedVersion:s.query('projectControl').version},s.session);
 const before=facts(s.dir);await assert.rejects(()=>assertNativeQuiescent(s.dir),/unfinished or changed creation/);assert.deepEqual(facts(s.dir),before);
});
test('trash stops unfinished recovery before all writes and preserves existing results',async t=>{
 const s=await fixture(t,1),basis=s.read().targets.find(t=>t.role==='basis'),preview=s.core.queryForMember({projectId:s.projectId,type:'readDocumentTrash',objectId:basis.objectId},s.session);
 s.core.executeHumanOrganization(s.command('trashDocument',{objectId:basis.objectId,expectedToken:preview.token}),s.session);
 const result=await inspectUnchanged(s),before=facts(s.dir),calls=s.executors.records.writing.length;assert.equal(result.trashBlocked,1);assert.equal(result.blockedRemaining,7);await s.resume();assert.equal(s.executors.records.writing.length,calls);assert.deepEqual(facts(s.dir),before);
});
