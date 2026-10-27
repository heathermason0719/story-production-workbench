import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {Core,newId} from '../src/core.mjs';
import {hash,canonical} from '../src/contracts.mjs';
import {setup} from './p0b-support.mjs';
import {facts,contentBytes} from './p0d-support.mjs';
import {createBackup,restoreBackup} from '../src/backup.mjs';
import {createWorkspaceApplication} from '../src/workspace-application.mjs';
import {createWritingService} from '../src/writing-service.mjs';
import {controlledCreator} from '../src/controlled-creator.mjs';
import {validateShotCommand} from '../src/shots.mjs';
import {validateProposal} from '../src/audiovisual.mjs';
import {readScreenplayOutput,readScreenplaySource} from '../src/screenplay-output.mjs';

function fixture(t,{serial=false}={}){
 const s=setup(t),session=s.core.openReviewSession(s.projectId,s.members[0].actorId);
 const entry={projectId:s.projectId,branchId:s.branch,actorId:s.members[0].actorId,session,members:s.members,actions:[]};
 const episodeId=serial?s.core.execute(s.command('createEpisode',{name:'第一集',position:1})).objectId:null;
 const source=s.core.execute(s.command('createDocument',{name:'准确总纲',purpose:'outline',episodeId:null})).objectId;
 const basis=s.revision(source,'合成依据：😀林晚先读信，沈舟晚知情。');
 const documentId=s.core.execute(s.command('createDocument',{name:'剧本',purpose:'script',episodeId})).objectId;
 const text='第一个场景\n😀林晚：等雨停了再走。\n第二个场景\n沈舟：等雨停了再走。';
 const revision=s.revision(documentId,text,[],[{objectId:source,revisionId:basis.revisionId,role:'outline'}]);
 const planId=newId(),target={id:'script',objectId:documentId,branchId:s.branch,episodeId,role:'script',dependsOn:[],output:true,instruction:'本次准确剧本'};
 const edit=(type,payload)=>s.core.executeHumanRevision(s.command(type,payload),session);
 const version=edit('saveCreationPlan',{planId,branchId:s.branch,expectedPlanVersion:0,title:'文字成果',instruction:'保留明确依据',targets:[target]});
 const bind=(revisionId,expectedPlanVersion=1,replaces=null)=>edit('bindCreationResult',{planId,expectedPlanVersion,targetId:'script',revisionId,origin:'human',reason:'明确选用此准确保存稿',authorizationId:null,candidateId:null,replaces});
 const binding=bind(revision.revisionId),read=args=>readScreenplayOutput({core:s.core,entry,planId,...args});
 return {...s,entry,edit,read,episodeId,source,basis,documentId,text,savedRevision:revision,planId,target,version,binding,bind};
}

test('an unreviewed selected screenplay is readable with its exact source and no new facts',t=>{
 const s=fixture(t),before=facts(join(s.root,s.projectId)),bytes=contentBytes(join(s.root,s.projectId)),result=s.read();
 assert.equal(result.schema,'screenplay-output/v1');assert.equal(result.project.projectId,s.projectId);assert.equal(result.outputs.length,1);
 const o=result.outputs[0];assert.equal(o.status,'available');assert.equal(o.text,s.text);assert.equal(o.reference.objectId,s.documentId);assert.equal(o.reference.revisionId,s.savedRevision.revisionId);assert.equal(o.reference.contentHash,s.savedRevision.contentHash);assert.equal(o.reference.textHash,hash(s.text));assert.equal(o.scope.episodeId,null);assert.equal(o.scope.purpose,'script');assert.equal(o.taskSelection.bindingId,s.binding.bindingId);assert.equal(o.taskSelection.reason,'明确选用此准确保存稿');assert.equal(o.taskSelection.origin,'human');assert.equal(o.taskSelection.permissionBasis.kind,'explicit-human-selection');assert.deepEqual(o.inputs,s.query('revision',{revisionId:s.savedRevision.revisionId}).inputs);assert.deepEqual(o.humanReview.decisions,[]);assert.equal(o.humanReview.selection,null);assert.equal(o.humanReview.recognition,'pending');
 assert.deepEqual(facts(join(s.root,s.projectId)),before);assert.deepEqual(contentBytes(join(s.root,s.projectId)),bytes);
});

test('replacement, rename, purpose change and movement never rewrite an old binding scope',t=>{
 const s=fixture(t,{serial:true}),second=s.core.execute(s.command('createEpisode',{name:'第二集',position:2})).objectId;
 s.core.execute(s.command('renameObject',{objectId:s.documentId,name:'改名后的资料'},{expectedVersion:1}));
 s.core.execute(s.command('organizeDocument',{objectId:s.documentId,purpose:'reference',episodeId:second},{expectedVersion:2}));
 const next=s.revision(s.documentId,'新稿不替代旧版原文',[s.savedRevision.revisionId]);
 const v2=s.edit('saveCreationPlan',{planId:s.planId,branchId:s.branch,expectedPlanVersion:1,title:'新范围',instruction:'改选第二集',targets:[{...s.target,episodeId:second}]});
 assert.equal(s.read().outputs[0].status,'missing');
 const replacement=s.bind(next.revisionId,2,s.binding.bindingId),current=s.read().outputs[0],old=s.read({bindingIds:[s.binding.bindingId]}).outputs[0];
 assert.equal(current.reference.revisionId,next.revisionId);assert.equal(current.scope.episodeId,second);assert.equal(current.taskSelection.replaces,s.binding.bindingId);
 assert.equal(old.text,s.text);assert.equal(old.scope.episodeId,s.episodeId);assert.equal(old.scope.purpose,'script');assert.equal(old.currentOrganization.document.purpose,'reference');assert.equal(old.currentOrganization.document.name,'改名后的资料');assert.equal(old.currentOrganization.episode.objectId,second);assert.equal(old.taskSelection.bindingId,s.binding.bindingId);
 assert.equal(s.read({planVersionId:s.version.planVersionId}).outputs[0].reference.revisionId,s.savedRevision.revisionId);assert.equal(s.read({planVersionId:v2.planVersionId}).outputs[0].taskSelection.bindingId,replacement.bindingId);
 assert.throws(()=>s.read({planVersionId:v2.planVersionId,bindingIds:[s.binding.bindingId]}),/SCREENPLAY_BINDING_NOT_FOUND/);
});

test('an alternate direction can pin its inherited exact source without pretending it was authored there',t=>{
 const s=fixture(t),direction=s.edit('createDirection',{homeBranchId:s.branch,objectId:s.documentId,sourceRevisionId:s.savedRevision.revisionId,name:'另写方向'});
 s.edit('saveCreationPlan',{planId:s.planId,branchId:s.branch,expectedPlanVersion:1,title:'另写选稿',instruction:'明确选此方向',targets:[{...s.target,branchId:direction.branchId}]});
 s.bind(s.savedRevision.revisionId,2,s.binding.bindingId);const output=s.read().outputs[0];assert.equal(output.scope.branchId,direction.branchId);assert.equal(output.direction.sourceRevisionId,s.savedRevision.revisionId);assert.equal(output.reference.revisionId,s.savedRevision.revisionId);assert.equal(output.humanReview.selection,null);
 assert.equal(s.read({bindingIds:[s.binding.bindingId]}).outputs[0].scope.branchId,s.branch);
});

test('human approval, rejection and adopted Selection remain independent of task selection',async t=>{
 const s=fixture(t),p={branchId:s.branch,objectId:s.documentId,revisionId:s.savedRevision.revisionId,expectedSelection:0,baseline:'retain',reason:'合成独立审阅'};
 await s.human('rejectRevision',p);let output=s.read().outputs[0];assert.equal(output.humanReview.recognition,'rejected');assert.equal(output.humanReview.selection,null);assert.equal(output.status,'available');
 await s.adopt(s.documentId,s.savedRevision.revisionId,s.branch,0,'retain');output=s.read().outputs[0];assert.equal(output.humanReview.recognition,'approved');assert.equal(output.humanReview.selected,true);assert.equal(output.humanReview.decisions.length,3);assert.equal(output.humanReview.selectionHistory.length,1);assert.equal(output.taskSelection.bindingId,s.binding.bindingId);
});

test('unresolved and resolved exact-span issues survive selection changes and stay distinct',t=>{
 const s=fixture(t),base={planVersionId:s.version.planVersionId,targetId:'script',revisionId:s.savedRevision.revisionId,start:0,length:1,quote:'第',kind:'连续性',description:'待确认知情先后',blocking:true,evidence:[{objectId:s.source,revisionId:s.basis.revisionId,start:0,length:2,quote:'合成'}],origin:'human',candidateId:null,recheckOf:null};
 const open=s.edit('recordCreationIssue',base),resolved=s.edit('recordCreationIssue',{...base,description:'待复查的另一问题'}),check=s.edit('recordCreationIssue',{...base,blocking:false,description:'复查通过仍保留原问题',recheckOf:resolved.issueId});
 s.edit('answerCreationIssue',{issueId:resolved.issueId,action:'resolve',text:'已对照准确来源复查',revisionId:s.savedRevision.revisionId,recheckId:check.issueId});
 const output=s.read().outputs[0];assert.ok(output.unresolvedIssues.some(i=>i.issueId===open.issueId));assert.ok(output.resolvedIssues.some(i=>i.issueId===resolved.issueId&&i.actions[0].recheckId===check.issueId));
 const newer=s.revision(s.documentId,'人工改写，原问题历史保全',[s.savedRevision.revisionId]);s.bind(newer.revisionId,1,s.binding.bindingId);const current=s.read();assert.equal(current.outputs[0].issues.length,0);assert.equal(current.issues.length,3);assert.equal(s.read({bindingIds:[s.binding.bindingId]}).outputs[0].resolvedIssues.length,1);
});

test('source reads pin exact Unicode code-point ranges and reject unrelated or later content',t=>{
 const s=fixture(t),read=(reference,range)=>readScreenplaySource({core:s.core,entry:s.entry,planId:s.planId,bindingId:s.binding.bindingId,reference,...(range?{range}:{})}),r=s.query('revision',{revisionId:s.savedRevision.revisionId}),ref={objectId:s.documentId,revisionId:r.revisionId,contentHash:r.contentHash};
 const emoji=read(ref,{start:6,end:7,text:'😀'});assert.equal(emoji.rangeUnit,'unicode-code-point');assert.equal(emoji.source.text,'😀');assert.equal(emoji.source.documentVersion,1);assert.equal(emoji.source.contentHash,r.contentHash);
 assert.equal(read({objectId:s.source,revisionId:s.basis.revisionId,contentHash:s.basis.contentHash}).source.text,'合成依据：😀林晚先读信，沈舟晚知情。');
 const newHead=s.revision(s.documentId,'后来同名台词与新头不属于原绑定来源',[s.savedRevision.revisionId]);assert.throws(()=>read({objectId:s.documentId,revisionId:newHead.revisionId,contentHash:newHead.contentHash}),/SCREENPLAY_SOURCE_NOT_ALLOWED/);
 assert.throws(()=>read({...ref,contentHash:'a'.repeat(64)}),/SCREENPLAY_REFERENCE_MISMATCH/);assert.throws(()=>read(ref,{start:6,end:7,text:'林'}),/SCREENPLAY_SOURCE_TEXT_MISMATCH/);assert.throws(()=>read(ref,{start:0,end:999}),/INVALID_SOURCE_RANGE/);
 const unrelated=s.core.execute(s.command('createDocument',{name:'无关私稿',purpose:'script',episodeId:null})).objectId,privateRevision=s.revision(unrelated,'合成无关稿不能由此来源入口读取');assert.throws(()=>read({objectId:unrelated,revisionId:privateRevision.revisionId,contentHash:privateRevision.contentHash}),/SCREENPLAY_SOURCE_NOT_ALLOWED/);
});

test('invalid sessions, entry member substitution, project or plan branch substitution fail closed',t=>{
 const s=fixture(t),other=fixture(t),read=entry=>readScreenplayOutput({core:s.core,entry,planId:s.planId});
 assert.throws(()=>read({...s.entry,session:'0'.repeat(64)}),/INVALID_MEMBER_SESSION/);assert.throws(()=>read({...s.entry,actorId:s.members[1].actorId}),/SCREENPLAY_MEMBER_MISMATCH/);
 assert.throws(()=>read({...s.entry,projectId:other.projectId}),/PROJECT_NOT_FOUND|INVALID_MEMBER_SESSION/);
 const fork=s.core.execute(s.command('createBranch',{name:'另一工作线',fromBranchId:s.branch,expectedSourceVersion:s.query('branch',{branchId:s.branch}).version})).branchId;assert.throws(()=>read({...s.entry,branchId:fork}),/SCREENPLAY_PLAN_SCOPE_MISMATCH/);
 assert.throws(()=>s.read({bindingIds:[newId()]}),/SCREENPLAY_BINDING_NOT_FOUND/);assert.throws(()=>s.read({bindingIds:[s.binding.bindingId,s.binding.bindingId]}),/INVALID_SCREENPLAY_OUTPUT/);assert.throws(()=>s.read({planVersionId:newId()}),/SCREENPLAY_PLAN_SCOPE_MISMATCH/);
});

test('binding response corruption cannot swap the selected document, direction, Episode or content hash',t=>{
 const s=fixture(t);
 for(const change of [b=>b.contentHash='0'.repeat(64),b=>b.objectId=s.source,b=>b.branchId=newId(),b=>b.episodeId=newId(),b=>b.planId=newId(),b=>b.revisionId=s.basis.revisionId]){
  const core={root:s.core.root,queryForMember(q,session){const result=s.core.queryForMember(q,session);if(q.type==='creationPlan')change(result.bindings[0]);return result;}};
  assert.throws(()=>readScreenplayOutput({core,entry:s.entry,planId:s.planId,bindingIds:[s.binding.bindingId]}),/SCREENPLAY_BINDING_MISMATCH|SCREENPLAY_REFERENCE_MISMATCH/);
 }
});

test('historical output and source can be read after close, new Core and independent backup restore',t=>{
 const s=fixture(t,{serial:true}),next=s.revision(s.documentId,'替换后的当前稿',[s.savedRevision.revisionId]);s.bind(next.revisionId,1,s.binding.bindingId);
 const before=s.read({bindingIds:[s.binding.bindingId]}),backup=join(s.root,'screenplay-backup');createBackup({root:s.root,projectId:s.projectId,destination:backup});const restored=restoreBackup({backup,destination:join(s.root,'restored')}),core=new Core(join(s.root,'restored'),{members:s.members,confirm:async(_v,c)=>c}),entry={...s.entry,session:core.openReviewSession(s.projectId,s.members[0].actorId)};
 assert.deepEqual(readScreenplayOutput({core,entry,planId:s.planId,bindingIds:[s.binding.bindingId]}),before);assert.equal(readScreenplaySource({core,entry,planId:s.planId,bindingId:s.binding.bindingId,reference:{objectId:s.source,revisionId:s.basis.revisionId,contentHash:s.basis.contentHash}}).source.text,'合成依据：😀林晚先读信，沈舟晚知情。');assert.equal(readScreenplayOutput({core,entry,planId:s.planId}).outputs[0].reference.revisionId,next.revisionId);assert.ok(restored.projectDirectory.endsWith(s.projectId));
});

test('a real controlled synthetic candidate exposes historical permission, never a fabricated review or renewed production right',async t=>{
 const s=fixture(t),executor={id:'codex-cli',version:'synthetic-output',model:'synthetic-output'},start=async({core,projectId,policy,binding,commandId})=>{
  const host=core.controlledExecutionHost(policy),command=(type,payload,key=newId())=>({projectId,commandId:key,type,expectedVersion:null,payload}),run=host.execute(command('createExecutionRun',{responsibility:'writing',binding,maxIterations:1,maxAttempts:1},commandId)),workerId='screenplay-output-fixture',attempt=host.execute(command('claimExecutionWork',{workId:run.workId,workerId,leaseMs:60000}));
  host.submit(command('admitControlledSubmission',{attemptId:attempt.attemptId,workerId}),attempt.leaseKey,()=>({processId:process.pid}));
  const port=controlledCreator({core,projectId,policy,runId:run.runId,...attempt,workerId,provenance:{executorId:executor.id,adapterVersion:'screenplay-output-fixture/v1',cliVersion:executor.version,model:executor.model,sessionId:'synthetic-only'}});
  return {runId:run.runId,completion:(async()=>{const c=await port.call({tool:'readContext',arguments:{}});return port.call({tool:'submitCandidate',arguments:{requestId:c.requestId,output:{schema:'text/v1',text:'合成成果：😀林晚先读信，沈舟晚知情。'},sources:c.sources}});})(),cancel:()=>{}};
 };
 const writing=createWritingService({core:s.core,runtime:{executor},start}),app=createWorkspaceApplication({core:s.core,writingService:writing,reviewHost:()=>s.core});t.after(async()=>{await writing.close();app.close();});
 const entry={...s.entry,actions:['edit','organize','createWriting','controlAgent','executeAgent']},context=app.createContext({actorId:entry.actorId,entries:new Map([[s.projectId,entry]])}),call=(method,input)=>app.invoke(context,{version:'workbench/writing/v1',method,input:{projectId:s.projectId,...input}});
 const plan=await call('organizeCreation',{commandId:newId(),title:'受控自动成果',instruction:'明确生成文字',basis:{objectId:s.source,revisionId:s.basis.revisionId,branchId:s.branch},episodeIds:[],output:'script',existing:[]});
 await call('startCreation',{commandId:newId(),planId:plan.planId,expectedPlanVersion:1,selection:null,maxCalls:2,expiresAt:null});
 let result;const deadline=Date.now()+5000;while(Date.now()<deadline){result=readScreenplayOutput({core:s.core,entry:s.entry,planId:plan.planId});if(result.complete)break;await new Promise(r=>setTimeout(r,10));}assert.equal(result.complete,true);
 const output=result.outputs[0];assert.equal(output.taskSelection.origin,'automatic');assert.equal(output.taskSelection.permissionBasis.kind,'creation-authorization');assert.equal(output.taskSelection.permissionBasis.authorization.id,output.taskSelection.authorizationId);assert.deepEqual(output.humanReview.decisions,[]);assert.equal(output.humanReview.selection,null);assert.equal(result.authority.production,false);assert.ok(output.inputs.length>0);
 const controls=s.core.controlHost([{actorId:s.entry.actorId,actions:['revoke']}]);controls.execute(s.command('revokeProductionAuthorization',{text:'只撤销后续生成，不删除准确旧稿',authorizationId:output.taskSelection.authorizationId},{expectedVersion:s.query('projectControl').version}),s.entry.session);
 result=readScreenplayOutput({core:s.core,entry:s.entry,planId:plan.planId});assert.equal(result.outputs[0].text,'合成成果：😀林晚先读信，沈舟晚知情。');assert.equal(result.outputs[0].taskSelection.permissionBasis.revocations.length,1);assert.equal(result.outputs[0].humanReview.recognition,'pending');
 const backup=join(s.root,'automatic-output-backup');createBackup({root:s.root,projectId:s.projectId,destination:backup});restoreBackup({backup,destination:join(s.root,'automatic-restored')});const core=new Core(join(s.root,'automatic-restored'),{members:s.members,confirm:async(_v,c)=>c}),restoredEntry={...s.entry,session:core.openReviewSession(s.projectId,s.entry.actorId)};assert.deepEqual(readScreenplayOutput({core,entry:restoredEntry,planId:plan.planId}),result);
});

test('a pinned input closure includes transitive text references without granting unrelated object access',t=>{
 const s=fixture(t),character=s.object('Character','林晚'),source=s.revision(character,'合成人物：先得知日期，不公开读信事实。'),outline=s.revision(s.source,'准确大纲继续引用此人物状态',[s.basis.revisionId],[{objectId:character,revisionId:source.revisionId,role:'character'}]),script=s.revision(s.documentId,'人工剧本保留转引来源',[s.savedRevision.revisionId],[{objectId:s.source,revisionId:outline.revisionId,role:'outline'}]),binding=s.bind(script.revisionId,1,s.binding.bindingId);
 const result=readScreenplaySource({core:s.core,entry:s.entry,planId:s.planId,bindingId:binding.bindingId,reference:{objectId:character,revisionId:source.revisionId,contentHash:source.contentHash}});assert.equal(result.text,'合成人物：先得知日期，不公开读信事实。');assert.equal(result.currentOrganization.object.kind,'Character');assert.equal(result.source,null);assert.equal(result.screenplayScope.episodeId,null);
});

test('an isolated read-only Shot and AV consumer can validate exact Episode and repeated dialogue ranges',t=>{
 const s=fixture(t,{serial:true}),output=s.read().outputs[0],ref=output.reference,read=range=>readScreenplaySource({core:s.core,entry:s.entry,planId:s.planId,bindingId:s.binding.bindingId,reference:{objectId:ref.objectId,revisionId:ref.revisionId,contentHash:ref.contentHash},range});
 const source=read({start:10,end:17,text:'等雨停了再走。'}).source,second=read({start:27,end:34,text:'等雨停了再走。'}).source;assert.equal(source.text,second.text);assert.notEqual(source.start,second.start);
 assert.equal(typeof validateShotCommand(s.command('createShot',{name:'隔离消费者中的假想镜头',displayNumber:1,episodeId:output.scope.episodeId,position:1,source})),'string');
 // Only an in-memory consumer: no Shot/AV object or production fact is written.
 const voiceObject=s.object('VoiceProfile','合成消费者声音参考'),voiceRevision=s.revision(voiceObject,'只用于隔离合同校验'),voice={objectId:voiceObject,revisionId:voiceRevision.revisionId,contentHash:voiceRevision.contentHash},shotId=newId(),cueId=newId(),access={shot:id=>id===shotId?{projectId:s.projectId,episodeId:output.scope.episodeId,...source}:null,object:id=>id===shotId?{project_id:s.projectId,kind:'Shot'}:(()=>{const o=s.query('object',{objectId:id});return {id:o.objectId,project_id:o.projectId,kind:o.kind};})(),revision:id=>{const r=s.query('revision',{revisionId:id});return {object_id:r.objectId,content_hash:r.contentHash};},content:digest=>{assert.equal(digest,ref.contentHash);return {schema:'text/v1',text:output.text};}};
 const body={schema:'av-plan/v1',projectId:s.projectId,episodeId:output.scope.episodeId,shots:[{shotId,description:'原范围',references:[]}],cues:[{cueId,kind:'dialogue',shotIds:[shotId],source:{shotId,start:source.start,end:source.end,text:source.text},voice,instruction:'保留准确台词范围'}],requirements:[]},registry={episode_id:output.scope.episodeId,shot_ids:JSON.stringify([shotId])},before=facts(join(s.root,s.projectId));
 validateProposal(access,registry,s.projectId,body);assert.throws(()=>validateProposal(access,registry,s.projectId,{...body,cues:[{...body.cues[0],source:{...body.cues[0].source,start:second.start,end:second.end}}]}),/AV_CUE_SOURCE_MISMATCH/);assert.throws(()=>validateProposal(access,registry,s.projectId,{...body,cues:[{...body.cues[0],source:{...body.cues[0].source,text:'同名台词不能替换准确出现范围'}}]}),/AV_CUE_SOURCE_MISMATCH/);assert.deepEqual(facts(join(s.root,s.projectId)),before);
});
