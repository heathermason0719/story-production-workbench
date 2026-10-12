import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { restoreBackup } from '../../../src/backup.mjs';
import { Core,newId } from '../../../src/core.mjs';
import { facts,contentBytes } from '../../../tests/p0d-support.mjs';
import { runControlledStep,controlledMockExecutor,recoverControlledObservation } from '../../../src/controlled-runner.mjs';
import { delegationFor } from '../../../src/control.mjs';
import { request,material } from '../../../tests/context-fixture.mjs';
const [backup,destination,original,expectedFile]=process.argv.slice(2);
assert.throws(()=>readFileSync(join(original,'metadata.sqlite')),e=>['EPERM','EACCES'].includes(e.code));
const denied=await new Promise(resolve=>{const server=createServer();server.once('error',e=>resolve(['EPERM','EACCES'].includes(e.code)));server.listen(0,'127.0.0.1',()=>server.close(()=>resolve(false)));});assert.equal(denied,true);
const e=JSON.parse(readFileSync(expectedFile)),restored=restoreBackup({backup,destination});
assert.deepEqual(facts(restored.projectDirectory),e.tables);assert.deepEqual(contentBytes(restored.projectDirectory),e.blobs);
const core=new Core(destination,{members:e.members,confirm:async()=>{throw Error('No approval is requested by this fixture');}}),command=(type,payload,expectedVersion=null)=>({projectId:e.projectId,commandId:newId(),type,payload,expectedVersion});
assert.deepEqual(core.query({type:'contextSnapshot',projectId:e.projectId,snapshotId:e.frozen.snapshotId}),e.frozen);
assert.deepEqual(facts(restored.projectDirectory).working_drafts,e.creatorDrafts);
assert.deepEqual(facts(restored.projectDirectory).edit_conflicts,e.creatorConflicts);
for(const {query,result} of e.queries)assert.deepEqual(core.query(query),result);
const host=core.controlledExecutionHost(e.policy),control=core.controlHost(e.permissions);
assert.throws(()=>control.execute(command('setCreationContract',{text:'旧会话不得重用',rules:[e.rule],restoredFrom:null},0),e.oldSession),{code:'INVALID_MEMBER_SESSION'});
const runtime=name=>core.query({projectId:e.projectId,type:'executionRun',runId:e.runs[name]}).workItems[0].attempts[0].runtime;
const statuses=Object.fromEntries(Object.keys(e.runs).map(k=>[k,runtime(k).status]));
assert.equal(statuses.success,'succeeded');assert.equal(statuses.failed,'failed');assert.equal(statuses.unknown,'unknown');assert.equal(statuses.cancelled,'cancel_requested');assert.equal(statuses.late,'late');
assert.equal(runtime('unknown').partialObservation.output.text,'中断前部分产物，不能据此宣告完成');assert.equal(runtime('unknown').observation,null);
for(const name of ['unknown','cancelled'])assert.throws(()=>host.execute(command('claimExecutionWork',{workId:e.attempts[name].workId,workerId:'restore',leaseMs:30000})),{code:'EXECUTION_RECONCILIATION_REQUIRED'});
assert.throws(()=>host.execute(command('claimExecutionWork',{workId:e.attempts.success.workId,workerId:'restore',leaseMs:30000})),{code:'EXECUTION_TERMINAL'});
assert.equal(host.execute(command('reconcileControlledAttempt',{attemptId:e.attempts.claimed.attemptId})).status,'cancelled');
assert.equal(recoverControlledObservation({core,projectId:e.projectId,policy:e.policy,runId:e.runs.formed,attemptId:e.attempts.formed.attemptId}).status,'late');
const effective=documentId=>core.query({type:'effectiveControl',projectId:e.projectId,branchId:e.branch,documentId,responsibility:'writing'});
assert.equal(effective(e.docs[0]).mode,e.mode);assert.ok(!effective(e.docs[0]).rule?.actions.includes('execute'));
async function continueWith(documentId,policy) {
 const s={projectId:e.projectId,branch:e.branch},head=core.query({type:'branchObject',projectId:e.projectId,branchId:e.branch,objectId:documentId});
 const snapshot=core.execute(command('createContextSnapshot',request(s,[material(s,{objectId:documentId,revisionId:head.head},'exploration')],{delegation:delegationFor(effective(documentId))})));
 const binding={projectId:e.projectId,branchId:e.branch,documentId,snapshotId:snapshot.snapshotId,inputHash:snapshot.inputHash,expectedHead:head.head,toolId:'restored-controlled-writer',allowedTools:['readContext','candidateResult','submitCandidate']};
 const run=core.controlledExecutionHost(policy).execute(command('createExecutionRun',{responsibility:'writing',binding,maxIterations:1,maxAttempts:2}));
 const result=await runControlledStep({core,projectId:e.projectId,policy,workId:run.workId,workerId:'offline-mock-worker',executor:controlledMockExecutor()});assert.equal(result.received.status,'succeeded');return result.received;
}
// Unrelated responsibility continues under the same grant and its remaining cap.
const continued=await continueWith(e.docs[1],e.policy);assert.equal(effective(e.docs[0]).mode,e.mode);
// Explicit trusted human continuation and exact fresh re-delegation.
const session=core.openReviewSession(e.projectId,e.members[0].actorId),state=core.query({type:'branchObject',projectId:e.projectId,branchId:e.branch,objectId:e.docs[0]});
const manual=core.executeHumanRevision(command('createRevision',{objectId:e.docs[0],branchId:e.branch,parentRevisionIds:[state.head],expectedHead:state.head,content:{schema:'text/v1',text:'离线恢复后用户明确续写'},inputs:[]}),session);
const version=()=>core.query({type:'projectControl',projectId:e.projectId}).version;
const rule={...e.rule,documentIds:[e.docs[0]],materials:[{documentId:e.docs[0],revisionId:manual.revisionId,descendants:true}]};
const before=effective(e.docs[0]);control.execute(command('setUserOverride',{text:'用户从恢复后准确新稿重新委派',scope:{branchId:e.branch,documentIds:[e.docs[0]],responsibility:'writing'},mode:'delegate',rule,expiresAt:null,supersedes:[before.reason.id],startRevisionId:manual.revisionId},version()),session);
const grant=control.execute(command('authorizeProduction',{text:'恢复后明确新增两次 mock 调用许可',scope:{branchId:e.branch,documentIds:[e.docs[0]],responsibility:'writing'},controlHashes:[{documentId:e.docs[0],controlHash:effective(e.docs[0]).controlHash}],executor:e.policy.executor,materials:rule.materials,expiresAt:Date.now()+60000,limits:{maxCalls:2,maxConcurrent:1,maxInputBytes:262144,maxOutputBytes:16384,maxAmount:null},derivation:'within-scope'},version()),session);
const redelegated=await continueWith(e.docs[0],{...e.policy,authorizationId:grant.id});
assert.equal(runtime('unknown').status,'unknown');assert.equal(runtime('cancelled').status,'cancel_requested');assert.equal(runtime('success').status,'succeeded');
for(const d of e.docs)assert.equal(core.query({type:'branchObject',projectId:e.projectId,branchId:e.branch,objectId:d}).selection,e.selection[d]);
// The restored trusted reviewer separately approves and adopts the exact new candidate.
const reviewer=new Core(destination,{members:e.members,confirm:async(_view,challenge)=>challenge});
const freshSession=reviewer.openReviewSession(e.projectId,e.members[0].actorId);
const stateAfter=reviewer.query({type:'branchObject',projectId:e.projectId,branchId:e.branch,objectId:e.docs[0]});
for(const type of ['approveRevision','adoptRevision']) {
 const c=command(type,{objectId:e.docs[0],branchId:e.branch,revisionId:redelegated.revisionId,expectedSelection:stateAfter.selectionVersion,baseline:'current',reason:'合成恢复后准确候选分别批准及采用'});
 reviewer.execute({...c,approvalToken:await reviewer.confirmReview(c,freshSession)});
 if(type==='approveRevision')assert.equal(reviewer.query({type:'branchObject',projectId:e.projectId,branchId:e.branch,objectId:e.docs[0]}).selection,e.selection[e.docs[0]]);
}
const reopened=new Core(destination);
assert.equal(reopened.query({type:'branchObject',projectId:e.projectId,branchId:e.branch,objectId:e.docs[0]}).selection,redelegated.revisionId);
assert.deepEqual(reopened.query({type:'contextSnapshot',projectId:e.projectId,snapshotId:e.frozen.snapshotId}),e.frozen);
assert.deepEqual(facts(restored.projectDirectory).working_drafts,e.creatorDrafts);
assert.deepEqual(facts(restored.projectDirectory).edit_conflicts,e.creatorConflicts);
console.log(JSON.stringify({passed:true,originalReadDenied:true,networkDenied:true,allInitialFactsAndBlobsEqual:true,oldSessionDisabled:true,statuses,
 claimedReconciled:runtime('claimed').status,formedRecovered:runtime('formed').status,unrelatedContinued:continued,manualRevision:manual.revisionId,explicitRedelegation:redelegated,
 unknownNeverResubmitted:true,successNeverRepeated:true,selectionUnchangedUntilExplicitHumanReview:true,exactRestoredCandidateAdopted:redelegated.revisionId,authorityReopened:true,privateDraftsAndConflictsUnchanged:true}));
