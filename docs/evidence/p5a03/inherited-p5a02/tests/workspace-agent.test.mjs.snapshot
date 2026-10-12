import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './p0b-support.mjs';
import { startWorkspace } from '../src/workspace.mjs';
import { newId } from '../src/core.mjs';

async function fixture(t,enabled=true) {
 const s=setup(t),doc=s.core.execute(s.command('createDocument',{name:'合成短片',purpose:'script',episodeId:null})).objectId;
 const first=s.revision(doc,'合成准确原稿');await s.adopt(doc,first.revisionId);
 const policy={actorIds:s.members.map(m=>m.actorId),projects:[{projectId:s.projectId,branchId:s.branch,members:s.members,access:s.members.map(m=>({actorId:m.actorId,actions:['edit','approveRevision','adoptRevision',...(enabled?['controlAgent','executeAgent']:[])]}))}]};
 const host=await startWorkspace({root:s.root,policy});t.after(()=>host.close());
 const clients=await Promise.all(host.sessions.map(async session=>{
  const u=new URL(session.url),origin=u.origin;
  const r=await fetch(origin+'/api/connect',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({key:u.hash.slice(1)})});
  const cookie=r.headers.get('set-cookie').split(';')[0];
  return async(path,p)=>{const r=await fetch(origin+'/api/'+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify(p)});return r.json();};
 }));
 const scope={projectId:s.projectId,objectId:doc,responsibility:'writing'},state=async()=>{const r=await clients[0]('agent-state',scope);assert.equal(r.ok,true,JSON.stringify(r));return r.result;};
 const rule={responsibility:'writing',branchId:s.branch,documentIds:[doc],materials:[{documentId:doc,revisionId:first.revisionId,descendants:true}],actions:['readContext','candidateResult','submitCandidate','execute','derive'],maxIterations:3};
 const control=async(type,payload,expectedVersion,client=clients[0])=>client('agent-control',{projectId:s.projectId,commandId:newId(),expectedVersion:expectedVersion??(await state()).control.version,type,payload});
 const delegate=()=>control('setCreationContract',{text:'明确委派合成文字返修，连续两轮',rules:[rule],restoredFrom:null});
 const authorize=async()=>{const st=await state();return control('authorizeProduction',{text:'仅允许本机 mock 两次调用',scope:{branchId:s.branch,documentIds:[doc],responsibility:'writing'},controlHashes:[{documentId:doc,controlHash:st.effective.controlHash}],executor:st.executor,materials:rule.materials,expiresAt:Date.now()+3600000,limits:{maxCalls:4,maxConcurrent:1,maxInputBytes:262144,maxOutputBytes:16384,maxAmount:null},derivation:'within-scope'});};
 const start=authorizationId=>clients[0]('agent-start',{...scope,commandId:newId(),authorizationId,revisionId:first.revisionId,materials:rule.materials,maxIterations:2});
 return {...s,doc,first,policy,host,clients,scope,state,rule,control,delegate,authorize,start};
}
async function until(fn) {const end=Date.now()+12000;while(Date.now()<end){const r=await fn();if(r)return r;await new Promise(r=>setTimeout(r,40));}assert.fail('bounded agent wait expired');}

test('workspace mock continues two durable iterations and keeps drafts, approvals and selection separate',async t=>{
 const s=await fixture(t);assert.equal((await s.delegate()).result.status,'applied');
 const auth=await s.authorize();assert.equal(auth.ok,true,JSON.stringify(auth));
 const run=await s.start(auth.result.id);assert.equal(run.ok,true,JSON.stringify(run));
 const result=await until(async()=>{const st=await s.state();return st.runs.find(r=>r.runId===run.result.runId&&r.status==='completed');});
 assert.equal(result.workItems.length,2);assert.equal(result.candidates.length,2);assert.equal(result.candidates[1].reviewStatus,'待审候选');
 assert.equal(result.workItems[1].predecessorCandidateId,result.candidates[0].candidateId);
 assert.equal(s.query('branchObject',{branchId:s.branch,objectId:s.doc}).selection,s.first.revisionId);
 assert.equal(s.query('revision',{revisionId:result.candidates[1].revisionId}).author.kind,'tool');
 assert.equal(s.query('reviewHistory',{branchId:s.branch,objectId:s.doc}).length,2);
});

test('workspace running takeover fences real control and a concurrent member save survives',async t=>{
 const s=await fixture(t);await s.delegate();const auth=await s.authorize(),started=await s.start(auth.result.id);assert.equal(started.ok,true);
 await until(async()=>{const st=await s.state();return st.runs[0]?.workItems[0].attempts[0]?.runtime?.status==='submitted';});
 const active=(await s.state()).runs[0];assert.equal((await s.clients[0]('agent-recover',{projectId:s.projectId,objectId:s.doc,runId:active.runId,attemptId:active.workItems[0].attempts[0].attemptId})).error?.code,'EXECUTION_BUSY');
 const save=await s.clients[1]('save',{projectId:s.projectId,objectId:s.doc,commandId:newId(),expectedHead:s.first.revisionId,text:'第二成员明确保存'});assert.equal(save.ok,true);
 const takeover=await s.control('setUserOverride',{text:'我接管当前职责',scope:{branchId:s.branch,documentIds:[s.doc],responsibility:'writing'},mode:'takeover',rule:null,expiresAt:null,supersedes:[],startRevisionId:null});assert.equal(takeover.result.status,'applied');
 await until(async()=>{const st=await s.state();return st.runs[0].workItems[0].attempts[0].runtime.diagnostic==='LOCAL_MOCK_CANCELLED';});
 assert.equal((await s.state()).effective.mode,'takeover');assert.equal(s.query('branchObject',{branchId:s.branch,objectId:s.doc}).head,save.result.revisionId);
 assert.equal(s.query('revision',{revisionId:save.result.revisionId}).author.actorId,s.members[1].actorId);
});

test('workspace rejects absent agent permission and external executor without creating control facts',async t=>{
 const s=await fixture(t,false);const st=await s.state();assert.equal(st.control.version,0);
 assert.equal((await s.delegate()).error?.code,'ACTION_NOT_ALLOWED');
 assert.equal((await s.start(newId())).error?.code,'ACTION_NOT_ALLOWED');
});

test('workspace concurrent control commands preserve conflict and never silently overwrite',async t=>{
 const s=await fixture(t);const a=await s.delegate();assert.equal(a.result.version,1);
 const b=await s.control('setCreationContract',{text:'第二成员过时控制',rules:[],restoredFrom:null},0,s.clients[1]);
 assert.equal(b.result.status,'conflict');assert.equal((await s.state()).control.contract.payload.text,'明确委派合成文字返修，连续两轮');
});

test('workspace candidate conflict preserves second member revision and both private drafts',async t=>{
 const s=await fixture(t);const before=[];
 for(const [i,client] of s.clients.entries()){
  const r=await client('draft',{projectId:s.projectId,objectId:s.doc,commandId:newId(),branchId:s.branch,expectedDraftVersion:0,baseRevisionId:s.first.revisionId,text:`成员 ${i} 私有草稿`});assert.equal(r.ok,true);
  before.push((await client('document',{projectId:s.projectId,objectId:s.doc})).result.directions[0].draft);
 }
 await s.delegate();const auth=await s.authorize(),r=await s.start(auth.result.id);assert.equal(r.ok,true);
 await until(async()=>{const st=await s.state();return st.runs[0]?.workItems[0].attempts[0]?.runtime?.status==='submitted';});
 const human=await s.clients[1]('save-version',{projectId:s.projectId,objectId:s.doc,commandId:newId(),branchId:s.branch,expectedDraftVersion:1});assert.equal(human.ok,true);
 const result=await until(async()=>{const st=await s.state();return st.runs[0].workItems[0].status==='conflict'&&st.runs[0];});
 assert.equal(result.workItems.length,1);assert.equal(result.candidates[0].revisionId,null);assert.equal(result.candidates[0].status,'conflict');assert.ok(result.candidates[0].output.text.includes('本机 mock'));
 assert.equal(s.query('branchObject',{branchId:s.branch,objectId:s.doc}).head,human.result.revisionId);
 assert.equal(s.query('branchObject',{branchId:s.branch,objectId:s.doc}).selection,s.first.revisionId);
 assert.deepEqual((await s.clients[0]('document',{projectId:s.projectId,objectId:s.doc})).result.directions[0].draft,before[0]);
 assert.equal((await s.clients[1]('document',{projectId:s.projectId,objectId:s.doc})).result.directions[0].draft.text,before[1].text);
});

test('workspace start lost-response replay returns same run after completion and refuses changed input',async t=>{
 const s=await fixture(t);await s.delegate();const a=await s.authorize();
 const p={...s.scope,commandId:newId(),authorizationId:a.result.id,revisionId:s.first.revisionId,materials:s.rule.materials,maxIterations:1};
 const first=await s.clients[0]('agent-start',p);assert.equal(first.ok,true);
 await until(async()=>{const st=await s.state();return st.runs[0]?.status==='completed';});
 assert.deepEqual(await s.clients[0]('agent-start',p),first);
 assert.equal((await s.clients[0]('agent-start',{...p,maxIterations:2})).error?.code,'IDEMPOTENCY_CONFLICT');
 assert.equal((await s.state()).runs.length,1);
});

test('workspace rejects real executor, cross-branch control, unknown fields and foreign attempts',async t=>{
 const s=await fixture(t);await s.delegate();const a=await s.authorize(),st=await s.state();
 const grant=st.control.authorizations[0].payload;
 assert.equal((await s.control('authorizeProduction',{...grant,executor:{id:'codex',version:'1',model:'real'}})).error?.code,'WORKSPACE_MOCK_ONLY');
 const branch=s.core.execute(s.command('createBranch',{name:'另工作线',fromBranchId:null,expectedSourceVersion:null})).branchId;
 assert.equal((await s.control('setUserOverride',{text:'越界',scope:{branchId:branch,documentIds:[s.doc],responsibility:'writing'},mode:'takeover',rule:null,expiresAt:null,supersedes:[],startRevisionId:null})).error?.code,'CONTROL_SCOPE_MISMATCH');
 assert.equal((await s.clients[0]('agent-start',{...s.scope,commandId:newId(),authorizationId:a.result.id,revisionId:s.first.revisionId,materials:s.rule.materials,maxIterations:1,executor:'real'})).error?.code,'INVALID_COMMAND');
 assert.equal((await s.state()).control.version,st.control.version);
 const r=await s.start(a.result.id);await until(async()=>{const st=await s.state();return st.runs[0]?.workItems[0].attempts.length;});
 const at=(await s.state()).runs[0].workItems[0].attempts[0];
 assert.equal((await s.clients[0]('agent-recover',{projectId:s.projectId,objectId:s.object(),runId:r.result.runId,attemptId:at.attemptId})).error?.code,'CONTROL_SCOPE_MISMATCH');
});

test('workspace recovery cannot settle a foreign live observed mock attempt',async t=>{
 const {controlledFixture}=await import('./control-fixture.mjs');const s=controlledFixture(t),r=s.start(),a=s.claim(r);s.submit(a);s.call('observeControlledResult',s.result(a,'其他宿主的已观察产物'));
 const host=await startWorkspace({root:s.root,policy:{actorId:s.members[0].actorId,projects:[{projectId:s.projectId,branchId:s.branch,members:s.members,access:[{actorId:s.members[0].actorId,actions:['executeAgent']}]}]}});t.after(()=>host.close());
 const u=new URL(host.url),origin=u.origin,connection=await fetch(origin+'/api/connect',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({key:u.hash.slice(1)})});
 const response=await fetch(origin+'/api/agent-recover',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:connection.headers.get('set-cookie').split(';')[0]},body:JSON.stringify({projectId:s.projectId,objectId:s.docs[0],runId:r.runId,attemptId:a.attemptId})});
 assert.equal((await response.json()).error?.code,'CONTROL_SCOPE_MISMATCH');
 const after=s.run(r.runId).workItems[0];assert.equal(after.status,'running');assert.equal(after.attempts[0].runtime.delivery,null);
 assert.equal(s.deliver(a,'其他宿主的已观察产物').status,'succeeded');
});

test('workspace can change its default while exactly preserving another branch defaults',async t=>{
 const s=await fixture(t),other=s.core.execute(s.command('createBranch',{name:'另一主线',fromBranchId:null,expectedSourceVersion:null})).branchId;
 const foreign={...s.rule,branchId:other};
 const session=s.core.openReviewSession(s.projectId,s.members[0].actorId);
 s.core.controlHost([{actorId:s.members[0].actorId,actions:['contract']}]).execute(s.command('setCreationContract',{text:'两工作线默认',rules:[s.rule,foreign],restoredFrom:null},{expectedVersion:0}),session);
 const update=await s.control('setCreationContract',{text:'只调整当前线',rules:[{...s.rule,maxIterations:2},foreign],restoredFrom:null});assert.equal(update.result?.status,'applied',JSON.stringify(update));
 const rejected=await s.control('setCreationContract',{text:'擅自删除另一线',rules:[s.rule],restoredFrom:null});assert.equal(rejected.error?.code,'CONTROL_SCOPE_MISMATCH');
 assert.deepEqual((await s.state()).control.contract.payload.rules.find(r=>r.branchId===other),foreign);
});

test('workspace narrow input preserves applicable default direction and explicit override priority',async t=>{
 const s=await fixture(t);await s.delegate();
 const narrowing=await s.control('setUserOverride',{text:'仅执行一轮，保留原创作方向',scope:{branchId:s.branch,documentIds:[s.doc],responsibility:'writing'},mode:'narrow',rule:{...s.rule,maxIterations:1},expiresAt:null,supersedes:[],startRevisionId:null});assert.equal(narrowing.result.status,'applied');
 const a=await s.authorize();const r=await s.clients[0]('agent-start',{...s.scope,commandId:newId(),authorizationId:a.result.id,revisionId:s.first.revisionId,materials:s.rule.materials,maxIterations:1});assert.equal(r.ok,true);
 const run=s.query('executionRun',{runId:r.result.runId}),snapshot=s.query('contextSnapshot',{snapshotId:run.spec.binding.snapshotId});
 assert.ok(snapshot.request.prompt.text.includes('明确委派合成文字返修'));
 assert.ok(snapshot.request.prompt.text.includes('仅执行一轮，保留原创作方向'));
});

test('workspace honors displayed two MiB input authorization for a large valid document',async t=>{
 const s=await fixture(t),large=s.revision(s.doc,'x'.repeat(300*1024),[s.first.revisionId]);
 s.rule.materials=[{documentId:s.doc,revisionId:large.revisionId,descendants:true}];await s.delegate();
 const first=await s.authorize(),st=await s.state(),grant=st.control.authorizations.find(a=>a.id===first.result.id).payload;
 const auth=await s.control('authorizeProduction',{...grant,limits:{...grant.limits,maxInputBytes:2097152,maxOutputBytes:524288}});
 const r=await s.clients[0]('agent-start',{...s.scope,commandId:newId(),authorizationId:auth.result.id,revisionId:large.revisionId,materials:s.rule.materials,maxIterations:1});assert.equal(r.ok,true,JSON.stringify(r));
 const run=s.query('executionRun',{runId:r.result.runId}),snapshot=s.query('contextSnapshot',{snapshotId:run.spec.binding.snapshotId});assert.equal(snapshot.preparationStatus,'prepared');assert.ok(snapshot.inputBytes>262144);
});

test('workspace rejects continuous run without derivation permission before creating work',async t=>{
 const s=await fixture(t);s.rule.actions=s.rule.actions.filter(a=>a!=='derive');await s.delegate();
 const st=await s.state();const auth=await s.control('authorizeProduction',{text:'单轮调用',scope:{branchId:s.branch,documentIds:[s.doc],responsibility:'writing'},controlHashes:[{documentId:s.doc,controlHash:st.effective.controlHash}],executor:st.executor,materials:s.rule.materials,expiresAt:Date.now()+3600000,limits:{maxCalls:2,maxConcurrent:1,maxInputBytes:262144,maxOutputBytes:16384,maxAmount:null},derivation:'none'});
 const r=await s.start(auth.result.id);assert.equal(r.error?.code,'CONTROL_ACTION_DENIED');assert.equal((await s.state()).runs.length,0);
});
