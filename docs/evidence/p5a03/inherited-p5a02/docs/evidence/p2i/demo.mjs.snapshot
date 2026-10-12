import assert from 'node:assert/strict';
import { mkdtempSync,realpathSync,writeFileSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { controlledFixture } from '../../../tests/control-fixture.mjs';
import { request,material } from '../../../tests/context-fixture.mjs';
import { delegationFor } from '../../../src/control.mjs';
import { createBackup } from '../../../src/backup.mjs';
import { facts,contentBytes } from '../../../tests/p0d-support.mjs';
const parent=realpathSync(mkdtempSync(join(tmpdir(),'p2i-combination-'))),cleanup=[],scenarios=[];
try {
 for(const mode of ['takeover','narrow']) {
  const s=controlledFixture({after:f=>cleanup.push(f)},{maxCalls:16,maxConcurrent:10});
  const serial=mode==='narrow';
  for(const [i,documentId] of s.docs.entries()) {
   const episode=serial?s.core.execute(s.command('createEpisode',{name:`合成相邻集 ${12+i}`,position:12+i})):null;
   s.core.execute(s.command('organizeDocument',{objectId:documentId,purpose:'script',episodeId:episode?.objectId??null},{expectedVersion:1}));
  }
  if(serial){const ep=s.core.execute(s.command('createEpisode',{name:'排除的第14集',position:14}));s.core.execute(s.command('createDocument',{name:'未选相邻范围',purpose:'script',episodeId:ep.objectId}));}
  if(serial)await s.adopt(s.docs[1],s.revisions[1].revisionId);
  const start=s.start;
  s.start=(documentId=s.docs[0],maxIterations=2)=>{
   if(!serial||documentId!==s.docs[0])return start(documentId,maxIterations);
   const head=s.query('branchObject',{branchId:s.branch,objectId:documentId}).head;
   const snapshot=s.core.execute(s.command('createContextSnapshot',request(s,[material(s,{objectId:documentId,revisionId:head},'exploration'),material(s,s.revisions[1],'adopted')],{delegation:delegationFor(s.effective(documentId))})));
   return s.execution.execute(s.command('createExecutionRun',{responsibility:'writing',binding:{projectId:s.projectId,branchId:s.branch,documentId,snapshotId:snapshot.snapshotId,inputHash:snapshot.inputHash,expectedHead:head,toolId:'controlled-writer',allowedTools:['readContext','candidateResult','submitCandidate']},maxIterations,maxAttempts:3}));
  };
  const draftCommand=(session,text,version=0)=>s.core.executeHumanRevision(s.command('saveDraft',{homeBranchId:s.branch,branchId:s.branch,objectId:s.docs[0],baseRevisionId:s.revisions[0].revisionId,expectedDraftVersion:version,text}),session);
  draftCommand(s.session,'主创保留私有草稿');
  const other=s.core.openReviewSession(s.projectId,s.members[1].actorId);draftCommand(other,'第二成员保留私有草稿');
  assert.throws(()=>draftCommand(s.session,'旧草稿版本冲突正文'),{code:'DRAFT_CONFLICT'});
  const creatorBefore=facts(join(s.root,s.projectId));
  const initial=s.start(),a=s.claim(initial);s.submit(a);const first=s.deliver(a,'连续第一轮合成候选');
  const frozen=s.query('contextSnapshot',{snapshotId:s.run(initial.runId).spec.binding.snapshotId});
  const next=s.call('advanceExecutionRun',{runId:initial.runId}),b=s.claim(next);s.submit(b);const second=s.deliver(b,'连续第二轮合成候选');
  assert.equal(s.run(initial.runId).status,'completed');
  assert.deepEqual(s.query('contextSnapshot',{snapshotId:frozen.snapshotId}),frozen);
  assert.deepEqual(facts(join(s.root,s.projectId)).working_drafts,creatorBefore.working_drafts);
  assert.deepEqual(facts(join(s.root,s.projectId)).edit_conflicts,creatorBefore.edit_conflicts);
  assert.equal(s.query('branchObject',{branchId:s.branch,objectId:s.docs[0]}).selection,null);
  await s.adopt(s.docs[0],second.revisionId);
  const runs={},attempts={};
  const make=(name,doc=1)=>{const r=s.start(s.docs[doc],1),a=s.claim(r,name);runs[name]=r;attempts[name]=a;return a;};
  const success=make('success');s.submit(success);s.deliver(success);
  const failed=make('failed');s.submit(failed);s.call('recordControlledOutcome',{attemptId:failed.attemptId,workerId:failed.workerId,status:'failed',diagnostic:'synthetic verified failure',usage:null});
  make('claimed');
  const unknown=make('unknown');s.submit(unknown);s.call('observeControlledPartial',s.result(unknown,'中断前部分产物，不能据此宣告完成'));s.call('recordControlledOutcome',{attemptId:unknown.attemptId,workerId:unknown.workerId,status:'unknown',diagnostic:'accepted then disconnected',usage:null});
  const formed=make('formed');s.submit(formed);s.call('observeControlledResult',s.result(formed,'已经形成但候选事务尚未提交'));
  const cancelled=make('cancelled',0),late=make('late',0);s.submit(cancelled);s.submit(late);
  if(mode==='takeover')s.override();else s.override('narrow',[s.docs[0]],{rule:{...s.rule,documentIds:[s.docs[0]],actions:['readContext'],maxIterations:1}});
  s.deliver(late,'介入后晚到原文');
  const directory=join(s.root,s.projectId),expected={projectId:s.projectId,branch:s.branch,docs:s.docs,members:s.members,permissions:s.permissions,oldSession:s.session,rule:s.rule,policy:s.policy,
   mode,serial,initialRunId:initial.runId,frozen,creatorDrafts:creatorBefore.working_drafts,creatorConflicts:creatorBefore.edit_conflicts,selection:Object.fromEntries(s.docs.map(d=>[d,s.query('branchObject',{branchId:s.branch,objectId:d}).selection])),runs:Object.fromEntries(Object.entries(runs).map(([k,r])=>[k,r.runId])),attempts:Object.fromEntries(Object.entries(attempts).map(([k,a])=>[k,{attemptId:a.attemptId,workerId:a.workerId,workId:a.workId}])),
   tables:facts(directory),blobs:contentBytes(directory),queries:[{type:'projectControl'},...Object.values(runs).map(r=>({type:'executionRun',runId:r.runId}))].map(q=>{const query={projectId:s.projectId,...q};return{query,result:s.core.query(query)};})};
  // This is a temporary private transport for a synthetic expired session, never
  // persisted in repository evidence or backup. The child proves rejection.
  const expectedPath=join(parent,mode+'-expected.json');writeFileSync(expectedPath,JSON.stringify(expected),{mode:0o600});
  const backup=join(parent,mode+'-backup'),manifest=createBackup({root:s.root,projectId:s.projectId,destination:backup});
  const profile=`(version 1)(allow default)(deny network*)(deny file-read* (subpath ${JSON.stringify(realpathSync(s.root))}))`;
  const args=['-p',profile,process.execPath,new URL('./restore.mjs',import.meta.url).pathname,backup,join(parent,mode+'-restored'),realpathSync(directory),expectedPath];
  const result=spawnSync('/usr/bin/sandbox-exec',args,{encoding:'utf8',env:{PATH:process.env.PATH},timeout:60000,maxBuffer:32*1024*1024});
  scenarios.push({mode,serial,episodes:s.query('episodes').length,initialRunId:initial.runId,iterations:s.run(initial.runId).workItems.length,contextImmutable:true,privateDraftsAndConflictsUnchanged:true,firstCandidate:first.candidateId,adoptedRevision:second.revisionId,tableCount:Object.keys(expected.tables).length,blobCount:Object.keys(expected.blobs).length,populatedTables:Object.entries(expected.tables).filter(([,r])=>r.length).map(([n])=>n),schemaVersion:manifest.schemaVersion,command:['sandbox-exec',...args],exitCode:result.status,stdout:result.stdout,stderr:result.stderr,error:result.error?.message??null});
  assert.equal(result.status,0,JSON.stringify(scenarios.at(-1)));assert.deepEqual(facts(directory),expected.tables);assert.deepEqual(contentBytes(directory),expected.blobs);
 }
 console.log(JSON.stringify({passed:true,scenarios,limits:['Synthetic mock continuation only; external unknown is never resubmitted.','Lost model sessions are not required for fact recovery.','New delegation and added call capacity require an explicit trusted member record.']},null,2));
}catch(e){console.log(JSON.stringify({passed:false,scenarios,error:{message:e.message,code:e.code,stack:e.stack}},null,2));process.exitCode=1;}
finally{cleanup.reverse().forEach(f=>f());rmSync(parent,{recursive:true,force:true});}
