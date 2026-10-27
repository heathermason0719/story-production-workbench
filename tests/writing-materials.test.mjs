import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {setup} from './p0b-support.mjs';
import {newId} from '../src/core.mjs';
import {createWritingService} from '../src/writing-service.mjs';
const executor={id:'codex-cli',version:'fixture',model:'synthetic'};
function fixture(t){
 const s=setup(t),source=s.core.execute(s.command('createDocument',{name:'依据',purpose:'intent',episodeId:null})).objectId;
 const a=s.revision(source,'准确的人工依据 A'),session=s.core.openReviewSession(s.projectId,s.members[0].actorId);
 const target=()=>s.core.execute(s.command('createDocument',{name:'待写稿',purpose:'script',episodeId:null})).objectId;
 const e={projectId:s.projectId,branchId:s.branch,actorId:s.members[0].actorId,session,actions:['controlAgent','executeAgent']};
 const service=createWritingService({core:s.core,runtime:{executor},start:()=>{throw Error('no real model');}});t.after(()=>service.close());
 const request=(objectId,baseline)=>({projectId:s.projectId,objectId,commandId:newId(),expectedHead:null,expectedControlVersion:s.query('projectControl').version,instruction:'依据准确材料写作',materials:[{documentId:source,revisionId:a.revisionId,descendants:false,...(baseline?{baseline}:{})}],...(baseline?{schema:'writing-request/v2'}:{}),maxCalls:1,expiresAt:null});
 const prepare=p=>service.invoke('prepareWriting',p,e);
 const authorize=runId=>{const r=s.query('executionRun',{runId}),policy=r.events.find(e=>e.kind==='createExecutionRun').payload.basis.candidateBasis.policy;s.core.authorizeAgentTool(r.spec.binding,policy,'readContext');return s.core.controlledExecutionHost(policy).execute(s.command('createExecutionRun',{responsibility:'writing',binding:r.spec.binding,maxIterations:1,maxAttempts:1}));};
 return {...s,source,a,session,target,e,service,request,prepare,authorize};
}
test('adopted A remains usable with newer head B, fixed history stays exact, exploration becomes stale',async t=>{
 const s=fixture(t);await s.adopt(s.source,s.a.revisionId);const b=s.revision(s.source,'未采用 B',[s.a.revisionId]);
 const adopted=await s.prepare(s.request(s.target(),'adopted'));s.authorize(adopted.runId);
 const fixed=await s.prepare(s.request(s.target(),'fixed'));s.authorize(fixed.runId);
 const p=s.request(s.target(),'exploration');p.materials[0].revisionId=b.revisionId;const exploration=await s.prepare(p);
 const c=s.revision(s.source,'新稿 C',[b.revisionId]);s.authorize(adopted.runId);s.authorize(fixed.runId);
 assert.throws(()=>s.authorize(exploration.runId),/STALE_EXECUTION_INPUT/);
 await s.adopt(s.source,c.revisionId);assert.throws(()=>s.authorize(adopted.runId),/STALE_EXECUTION_INPUT/);s.authorize(fixed.runId);
});
for(const status of ['ready','reserved','submitted','unknown'])test('independent blank B and partial B failure preserve A '+status,async t=>{
 const s=fixture(t),a=await s.prepare(s.request(s.target()));const run=s.query('executionRun',{runId:a.runId}),policy=run.events[0].payload.basis.candidateBasis.policy,host=s.core.controlledExecutionHost(policy);
 let claim;
 if(status!=='ready')claim=host.execute(s.command('claimExecutionWork',{workId:run.workItems[0].workId,workerId:'synthetic',leaseMs:60000}));
 if(['submitted','unknown'].includes(status))host.submit(s.command('admitControlledSubmission',{attemptId:claim.attemptId,workerId:'synthetic'}),claim.leaseKey,()=>({processId:process.pid}));
 if(status==='unknown')host.execute(s.command('recordControlledOutcome',{attemptId:claim.attemptId,workerId:'synthetic',status:'unknown',diagnostic:'synthetic lost response',usage:null}),claim.leaseKey);
 const hash=s.query('effectiveControl',{branchId:s.branch,documentId:run.spec.binding.documentId,responsibility:'writing'}).controlHash;
 const p=s.request(s.target());const db=new DatabaseSync(join(s.root,s.projectId,'metadata.sqlite'));db.exec("CREATE TRIGGER preparation_fault BEFORE INSERT ON context_snapshots BEGIN SELECT RAISE(ABORT,'synthetic preparation failure'); END;");db.close();
 await assert.rejects(()=>s.prepare(p),/synthetic preparation failure/);
 assert.equal(s.query('effectiveControl',{branchId:s.branch,documentId:run.spec.binding.documentId,responsibility:'writing'}).controlHash,hash);s.authorize(a.runId);
 if(claim)assert.equal(s.query('executionRun',{runId:a.runId}).workItems[0].attempts[0].runtime.status,status);
 await assert.rejects(()=>s.prepare({...p,instruction:'同键改变意图'}),/IDEMPOTENCY_CONFLICT/);
 const repair=new DatabaseSync(join(s.root,s.projectId,'metadata.sqlite'));repair.exec('DROP TRIGGER preparation_fault');repair.close();
 await s.prepare(p);s.authorize(a.runId);
 const current=s.query('projectControl');s.core.controlHost([{actorId:s.e.actorId,actions:['contract']}]).execute(s.command('setCreationContract',{text:'真实默认合同改变',rules:[],restoredFrom:null},{expectedVersion:current.version}),s.session);
 assert.throws(()=>s.authorize(a.runId),/CONTROL_NOT_CURRENT/);
});
test('a new explicit blank preparation can replace an abandoned preparation but cannot bypass takeover',async t=>{const s=fixture(t),objectId=s.target(),p=s.request(objectId);await s.prepare(p);const fresh=s.request(objectId);await s.prepare(fresh);const state=s.query('projectControl');await s.service.invoke('takeoverWriting',{projectId:s.projectId,objectId,commandId:newId(),expectedControlVersion:state.version,text:'明确接手'},s.e);await assert.rejects(()=>s.prepare(s.request(objectId)),/REDELEGATION_START_REQUIRED/);});
