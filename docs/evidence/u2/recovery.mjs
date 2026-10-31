import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync,realpathSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {spawn} from 'node:child_process';
import {Core} from '../../../src/core.mjs';
import {hash} from '../../../src/contracts.mjs';
import {createBackup} from '../../../src/backup.mjs';
import {readPrivate} from '../../../src/project-provisioning.mjs';
import {facts,contentBytes} from '../../../tests/p0d-support.mjs';
import {exerciseRestoredStudio} from './recovery-browser.mjs';

const [sourceFile,outArg]=process.argv.slice(2);if(!sourceFile||!outArg)throw Error('successful current U2 browser or qualification result and fresh output directory required');
const out=resolve(outArg);mkdirSync(out);mkdirSync('tmp/u2/recovery',{recursive:true});const temporary=mkdtempSync(resolve('tmp/u2/recovery/run-'));
const recoveryFiles=['docs/evidence/u2/recovery.mjs','docs/evidence/u2/restore.mjs','docs/evidence/u2/recovery-browser.mjs','docs/evidence/u2/ui-actions.mjs','tests/p0d-support.mjs'];
const report={schema:'u2-recovery/v1',newModelCalls:0,source:{file:sourceFile,hash:hash(readFileSync(sourceFile))},recoverySha256:Object.fromEntries(recoveryFiles.map(file=>[file,hash(readFileSync(file))])),realQualificationRecovery:false,scenarios:[]};
try{
  const source=JSON.parse(readFileSync(sourceFile));assert.equal(source.ok,true);assert.equal(source.targetUnchanged,true);
  assert.ok(['u2-browser/v1','u2-qualification/v1','u2-interaction-browser/v1'].includes(source.schema),'unsupported recovery source');
  const qualification=source.schema==='u2-qualification/v1',interaction=source.schema==='u2-interaction-browser/v1';if(interaction){assert.equal(source.gates.replyReferenceFrozen,true);assert.equal(source.realAccountReads,0);assert.deepEqual(source.works.map(w=>w.format),['short','serial']);}
  report.source.schema=source.schema;report.source.mode=qualification?source.mode:'synthetic';
  if(qualification){
    assert.ok(['synthetic','real'].includes(source.mode));assert.equal(source.realQualification,source.mode==='real');
    assert.equal(source.managedSubmissionOpportunities,5);assert.equal(source.submissions.length,5);
    assert.deepEqual(source.works.map(w=>[w.accountId,w.format]),[['main','short'],['alt','serial']]);
    for(const gate of ['mainDiscussionReadbackAndNoWorkMutation','mainWritingExactIdentityDraftPreservedIndependentReview','altDiscussionReadbackAndNoWorkMutation','altWritingExactIdentityDraftPreservedIndependentReview','reopenWithoutResubmission'])assert.equal(source.gates[gate],true,gate);
  }
  for(const [file,digest]of Object.entries(source.sourceSha256))assert.equal(hash(readFileSync(file)),digest,'source binding '+file);
  const workspace=qualification?join(source.privateRun,'w'):source.privateRun,root=realpathSync(join(workspace,'library'));
  const deniedDirectories=[realpathSync(join(workspace,'private')),...(qualification?[realpathSync(join(source.privateRun,'clients'))]:[])];
  for(const work of source.works){
    const config=readPrivate(join(workspace,'private/projects',work.projectId+'.json')).project,member=config.members[0],core=new Core(root,{members:config.members,confirm:()=>{throw Error('No source review');}}),oldSession=core.openReviewSession(work.projectId,member.actorId);
    const scope={projectId:work.projectId,branchId:work.branchId,objectId:work.objectId},discussion=core.discussionHost(),threads=discussion.list(scope,oldSession).map(t=>discussion.read({...scope,threadId:t.threadId},oldSession));
    if(qualification){
      const {thread,turns}=threads[0]??{},turnCount=work.accountId==='main'?2:1;
      assert.equal(threads.length,1);assert.equal(thread.threadId,work.threadId);assert.equal(turns.length,turnCount);
      const selection={...work.configuration,model:work.accountId==='main'?'gpt-6-luna':'gpt-6.1-sol'};
      for(const [key,value]of Object.entries(selection))assert.equal(thread.selection[key],value,'discussion identity '+key);
      const submissions=source.submissions.filter(s=>s.accountId===work.accountId&&s.kind==='discussion');
      assert.deepEqual(turns.map(t=>t.turnId),submissions.map(s=>s.id));
      for(const turn of turns){assert.equal(turn.status,'completed');assert.ok(turn.nativeTurnId);assert.ok(turn.assistantText);assert.equal(turn.snapshot.materials[0].revisionId,work.base);}
      const query=(type,p={})=>core.query({projectId:work.projectId,type,...p});
      const execution=query('executionRun',{runId:work.runId}),attempt=execution.workItems[0].attempts[0];
      assert.equal(attempt.runtime.status,'succeeded');assert.equal(attempt.candidateId,work.candidateId);assert.deepEqual(attempt.runtime.delivery.provenance.configuration,work.configuration);
      assert.equal(query('agentCandidate',{candidateId:work.candidateId}).revisionId,work.revisionId);
      assert.equal(query('branchObject',{branchId:work.branchId,objectId:work.objectId}).selection,work.revisionId);
    }else{
      assert.equal(threads.length,2);assert.equal(threads.reduce((n,t)=>n+t.turns.length,0),3);
    }
    if(interaction){const quoted=threads.flatMap(t=>t.turns.filter(turn=>turn.snapshot.replyReference).map(turn=>({thread:t,turn})));assert.ok(quoted.length>0);for(const {thread,turn}of quoted){const ref=turn.snapshot.replyReference,original=thread.turns.find(t=>t.turnId===ref.turnId);assert.equal(ref.threadId,thread.thread.threadId);assert.ok(original.sequence<turn.sequence);assert.equal(original.status,'completed');assert.equal(ref.text,original.assistantText);assert.equal(ref.textHash,hash(original.assistantText));}}
    const draft=core.queryForMember({projectId:work.projectId,type:'workspaceDocument',branchId:work.branchId,objectId:work.objectId},oldSession).directions.find(d=>d.branchId===work.branchId).draft;
    const directory=join(root,work.projectId),expected={...work,oldSession,threads,draft,deniedDirectories,policy:{actorIds:config.members.map(m=>m.actorId),projects:[config]},tables:facts(directory),blobs:contentBytes(directory)};
    const expectedFile=join(temporary,work.format+'.json');writeFileSync(expectedFile,JSON.stringify(expected),{flag:'wx',mode:0o600});
    const backup=join(temporary,work.format+'-backup');createBackup({root,projectId:work.projectId,destination:backup});
    for(const mode of ['offline','workspace']){
      const profile=`(version 1)(allow default)(deny network*)(deny file-read* (subpath ${JSON.stringify(root)}))${deniedDirectories.map(path=>`(deny file-read* (subpath ${JSON.stringify(path)}))`).join('')}(deny file-read* (subpath "/Users/xiaobaimac/.codex"))(deny file-read* (subpath "/Users/xiaobaimac/.codex-alt"))${mode==='workspace'?'(allow network-inbound (local ip "localhost:*"))(allow network-outbound (remote ip "localhost:*"))':''}`;
      const name=work.format+'-'+mode,screenshots=join(out,name);mkdirSync(screenshots);
      const result=await new Promise((resolve,reject)=>{
        const child=spawn('/usr/bin/sandbox-exec',['-p',profile,process.execPath,new URL('./restore.mjs',import.meta.url).pathname,backup,join(temporary,name),directory,expectedFile,mode],{env:{PATH:process.env.PATH},stdio:['ignore','pipe','pipe','ipc']});let stdout='',stderr='',received=false;
        const timer=setTimeout(()=>child.kill('SIGKILL'),120000);child.stdout.on('data',b=>stdout+=b);child.stderr.on('data',b=>stderr+=b);child.once('error',reject);
        child.on('message',async message=>{if(message.type!=='ready'||received)return;received=true;try{child.send({type:'browserResult',result:await exerciseRestoredStudio(message,screenshots)});}catch(error){if(child.connected)child.send({type:'browserResult',error:error.message});}});
        child.once('exit',status=>{clearTimeout(timer);resolve({status,stdout,stderr});});
      });
      writeFileSync(join(out,name+'.stdout.txt'),result.stdout,{flag:'wx'});writeFileSync(join(out,name+'.stderr.txt'),result.stderr,{flag:'wx'});assert.equal(result.status,0,result.stderr);
      const details=JSON.parse(result.stdout.trim().split('\n').at(-1));assert.equal(details.ok,true);report.scenarios.push(details);
    }
  }
  assert.equal(report.scenarios.length,4);report.targetUnchanged=recoveryFiles.every(file=>hash(readFileSync(file))===report.recoverySha256[file]);assert.equal(report.targetUnchanged,true);
  report.ok=true;report.realQualificationRecovery=qualification&&source.realQualification===true;
}catch(error){report.ok=false;report.error={message:error.message,stack:error.stack};process.exitCode=1;}
writeFileSync(join(out,'results.json'),JSON.stringify(report,null,2),{flag:'wx'});console.log(JSON.stringify({ok:report.ok,scenarios:report.scenarios.length,error:report.error?.message,out}));
