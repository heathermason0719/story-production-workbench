import test from 'node:test';
import { assert, invoke } from './support.mjs';
import { Core, newId } from '../src/core.mjs';

import { setup } from './p0b-support.mjs';

// Would fail if creating a candidate, previewing, or tool-reported success changes official selection.
test('candidate, preview, approval and adoption remain independent; old content survives rollback', async t => {
  const s = setup(t), objectId = s.object();
  const a = s.revision(objectId, '第一稿');
  const b = s.revision(objectId, '第二稿', [a.revisionId]);
  s.core.execute(s.command('previewRevision', { branchId: s.branch, objectId, revisionId: b.revisionId }));
  assert.equal(s.query('branchObject', { branchId: s.branch, objectId }).selection, null);
  await s.adopt(objectId, a.revisionId);
  await s.adopt(objectId, b.revisionId);
  await s.adopt(objectId, a.revisionId);
  const state = s.query('branchObject', { branchId: s.branch, objectId });
  assert.equal(state.selection, a.revisionId);
  assert.equal(state.preview, b.revisionId);
  assert.equal(state.selectionVersion, 3);
  assert.equal(s.query('revision', { revisionId: a.revisionId }).content.text, '第一稿');
  assert.equal(s.query('selectionHistory', { branchId: s.branch, objectId }).length, 3);
  assert.equal(s.query('revision', { revisionId: a.revisionId }).author.kind, 'tool');
  const missing = s.command('adoptRevision', { branchId: s.branch, objectId, revisionId: b.revisionId, expectedSelection: 3, baseline: 'current', reason: '伪造' });
  assert.throws(() => s.core.execute(missing), e => e.code === 'APPROVAL_REQUIRED');
});

// Would fail if stale expected heads silently overwrite, or cross-object/unknown references enter revisions.
test('head conflicts, malformed content and unresolved references preserve all existing revisions', async t => {
  const s = setup(t), objectId = s.object();
  const a = s.revision(objectId, '基础');
  const p = { branchId: s.branch, objectId, parentRevisionIds: [a.revisionId], expectedHead: a.revisionId, content: { schema: 'text/v1', text: '竞争' }, inputs: [] };
  const results = await Promise.all([1, 2].map(() => invoke(s.root, 'command', s.command('createRevision', p))));
  assert.deepEqual(results.map(r => r.status).sort(), [0, 1]);
  assert.equal(results.find(r => r.status === 1).body.error.code, 'HEAD_CONFLICT');
  for (const content of [{ schema: 'text/v1', text: ' ' }, { schema: 'unknown', text: '正文' }]) {
    assert.throws(() => s.core.execute(s.command('createRevision', { ...p, content })), e => e.code === 'INVALID_CONTENT');
  }
  const head = s.query('branchObject', { branchId: s.branch, objectId }).head;
  assert.throws(() => s.core.execute(s.command('createRevision', { ...p, expectedHead: head, parentRevisionIds: [head], inputs: [{ objectId, revisionId: newId(), role: 'source' }] })), e => e.code === 'REVISION_NOT_FOUND');
  assert.equal(s.query('revision', { revisionId: a.revisionId }).content.text, '基础');
});

// Detects shared branch pointers, lost merge ancestry, lock bypass and ABA selection races.
test('fork, explicit merge, lock/unlock and rollback preserve independent branch facts', async t => {
  const s=setup(t), objectId=s.object();
  const a=s.revision(objectId,'原稿'); await s.adopt(objectId,a.revisionId);
  const fork=s.core.execute(s.command('createBranch',{name:'探索线',fromBranchId:s.branch,expectedSourceVersion:s.query('branch',{branchId:s.branch}).version}));
  const b=s.revision(objectId,'分支改稿',[a.revisionId],[],fork.branchId);
  await s.adopt(objectId,b.revisionId,fork.branchId,1);
  assert.equal(s.query('branchObject',{branchId:s.branch,objectId}).selection,a.revisionId);
  const merged=s.revision(objectId,'人工解决后的合并',[a.revisionId,b.revisionId]);
  assert.deepEqual(s.query('revision',{revisionId:merged.revisionId}).parentRevisionIds,[a.revisionId,b.revisionId]);
  await s.human('setLock',{branchId:s.branch,objectId,revisionId:a.revisionId,expectedSelection:1,locked:true,reason:'保留本稿'});
  assert.throws(()=>s.core.execute(s.command('previewRevision',{branchId:s.branch,objectId,revisionId:merged.revisionId})),e=>e.code==='SELECTION_LOCKED');
  await assert.rejects(s.adopt(objectId,merged.revisionId),e=>e.code==='SELECTION_LOCKED');
  await s.human('setLock',{branchId:s.branch,objectId,revisionId:a.revisionId,expectedSelection:2,locked:false,reason:'明确解锁'});
  const old=s.command('adoptRevision',{branchId:s.branch,objectId,revisionId:merged.revisionId,expectedSelection:3,baseline:'current',reason:'旧请求'});
  const session=s.core.openReviewSession(s.projectId,s.members[0].actorId);
  const token=await s.core.confirmReview(old,session);
  await s.adopt(objectId,merged.revisionId);
  await s.adopt(objectId,a.revisionId);
  assert.throws(()=>s.core.execute({...old,approvalToken:token}),e=>e.code==='SELECTION_CONFLICT'&&e.details.current.selectionVersion===5);
  assert.equal(s.query('branchObject',{branchId:fork.branchId,objectId}).selection,b.revisionId);
  assert.equal(fork.baseline[0].selection,a.revisionId);
});

// Detects global invalidation or automatic rebinding, including transitive sound/edit dependencies.
test('exact pinned inputs report impact and stale status; explicit retained baseline and old branch remain usable', async t=>{
  const s=setup(t), voice=s.object('VoiceProfile'), cue=s.object('AudioCue'), edit=s.object('EditPlan'), unrelated=s.object();
  const v1=s.revision(voice,'声音身份一'); await s.adopt(voice,v1.revisionId);
  const c1=s.revision(cue,'对白意图',[],[{objectId:voice,revisionId:v1.revisionId,role:'voice'}]); await s.adopt(cue,c1.revisionId);
  const e1=s.revision(edit,'编辑引用',[],[{objectId:cue,revisionId:c1.revisionId,role:'audio'}]); await s.adopt(edit,e1.revisionId);
  const u1=s.revision(unrelated,'无关作品'); await s.adopt(unrelated,u1.revisionId);
  const fork=s.core.execute(s.command('createBranch',{name:'保留旧基线',fromBranchId:s.branch,expectedSourceVersion:s.query('branch',{branchId:s.branch}).version}));
  const v2=s.revision(voice,'声音身份二',[v1.revisionId]); const changed=await s.adopt(voice,v2.revisionId);
  assert.deepEqual(changed.affected.map(x=>x.objectId).sort(),[cue,edit].sort());
  for(const objectId of [cue,edit]) assert.equal(s.query('branchObject',{branchId:s.branch,objectId}).status,'stale');
  assert.equal(s.query('branchObject',{branchId:s.branch,objectId:unrelated}).status,'current');
  assert.equal(s.query('branchObject',{branchId:fork.branchId,objectId:cue}).status,'current');
  await assert.rejects(s.adopt(cue,c1.revisionId),e=>e.code==='STALE_INPUTS');
  await s.adopt(cue,c1.revisionId,s.branch,1,'retain');
  assert.equal(s.query('branchObject',{branchId:s.branch,objectId:cue}).selection,c1.revisionId);
  assert.equal(s.query('reviewHistory',{branchId:s.branch,objectId:cue}).at(-1).baseline,'retain');
  assert.equal(s.query('revision',{revisionId:c1.revisionId}).inputs[0].revisionId,v1.revisionId);
  const events=s.query('events',{limit:200});
  assert.ok(events.some(e=>e.type==='adoptRevision'&&e.result.affected?.some(a=>a.objectId===edit)));
});

// Detects treating two approved candidates as two concurrent official facts or losing durable idempotency.
test('two members concurrently adopt with one winner; exact replay survives restart without duplicate decisions',async t=>{
  const s=setup(t), objectId=s.object(), a=s.revision(objectId,'A'), b=s.revision(objectId,'B',[a.revisionId]);
  const signed=[];
  for(const [index,r] of [a,b].entries()) {
    const p={branchId:s.branch,objectId,revisionId:r.revisionId,expectedSelection:0,baseline:'current',reason:'成员选择'};
    await s.human('approveRevision',p,index);
    const c=s.command('adoptRevision',p), session=s.core.openReviewSession(s.projectId,s.members[index].actorId);
    signed.push({...c,approvalToken:await s.core.confirmReview(c,session)});
  }
  const results=await Promise.all(signed.map(c=>invoke(s.root,'command',c)));
  assert.deepEqual(results.map(r=>r.status).sort(),[0,1]);
  assert.equal(results.find(r=>r.status===1).body.error.code,'SELECTION_CONFLICT');
  const winner=results.findIndex(r=>r.status===0), replay=await invoke(s.root,'command',signed[winner]);
  assert.deepEqual(replay.body.result,results[winner].body.result);
  assert.equal(replay.body.result.actorId,s.members[winner].actorId);
  assert.equal(s.query('selectionHistory',{branchId:s.branch,objectId}).length,1);
  assert.throws(()=>s.core.execute({...signed[winner],payload:{...signed[winner].payload,reason:'变更'}}),e=>e.code==='IDEMPOTENCY_CONFLICT');
  assert.throws(()=>s.core.execute({...signed[winner],commandId:newId()}),e=>e.code==='APPROVAL_USED');
});

// Detects cross-project or cross-object reference reuse and unsupported action/identity fields.
test('project, object, branch and action boundaries reject foreign references and spoofed identities',async t=>{
  const a=setup(t), b=setup(t), objectId=a.object(), other=a.object(), r=a.revision(objectId,'正文');
  assert.throws(()=>a.revision(other,'混用父',[r.revisionId]),e=>e.code==='REVISION_OBJECT_MISMATCH');
  const p={branchId:a.branch,objectId,revisionId:r.revisionId,expectedSelection:0,baseline:'current',reason:'审阅'};
  const c=a.command('approveRevision',p), session=a.core.openReviewSession(a.projectId,a.members[0].actorId);
  const approvalToken=await a.core.confirmReview(c,session);
  assert.throws(()=>b.core.execute({...c,projectId:b.projectId,approvalToken}),e=>e.code==='INVALID_APPROVAL');
  assert.throws(()=>a.core.execute({...c,type:'adoptRevision',approvalToken}),e=>e.code==='APPROVAL_SCOPE_MISMATCH');
  assert.throws(()=>a.core.execute({...c,approvalToken,actorId:a.members[1].actorId}),e=>e.code==='INVALID_COMMAND');
  assert.throws(()=>a.core.execute({...c,approvalToken,payload:{...p,branchId:b.branch}}),e=>e.code==='APPROVAL_SCOPE_MISMATCH');
  assert.throws(()=>a.core.openReviewSession(a.projectId,newId()),e=>e.code==='NOT_PROJECT_MEMBER');
  assert.throws(()=>new Core(a.root).openReviewSession(a.projectId,a.members[0].actorId),e=>e.code==='TRUSTED_REVIEW_ONLY');
  const tool=await invoke(a.root,'command',{...a.command('openReviewSession',{actorId:a.members[0].actorId})});
  assert.equal(tool.body.error.code,'INVALID_COMMAND');
  assert.equal(a.query('branchObject',{branchId:a.branch,objectId}).selection,null);
});

// Detects an accidental new branch-origin restriction or lost provenance when a creator chooses a whole existing draft.
test('explicit cross-branch adoption retains source lineage and does not silently merge candidate heads',async t=>{
  const s=setup(t),objectId=s.object(),a=s.revision(objectId,'原始稿');await s.adopt(objectId,a.revisionId);
  const fork=s.core.execute(s.command('createBranch',{name:'另一方案',fromBranchId:s.branch,expectedSourceVersion:s.query('branch',{branchId:s.branch}).version}));
  const b=s.revision(objectId,'另一方案完整稿',[a.revisionId],[],fork.branchId);
  s.core.execute(s.command('previewRevision',{branchId:s.branch,objectId,revisionId:b.revisionId}));
  assert.equal(s.query('branchObject',{branchId:s.branch,objectId}).selection,a.revisionId);
  await s.adopt(objectId,b.revisionId);
  const selected=s.query('branchObject',{branchId:s.branch,objectId});
  assert.equal(selected.head,a.revisionId);assert.equal(selected.selection,b.revisionId);
  const target=s.query('revision',{revisionId:selected.selection});
  assert.equal(target.branchId,fork.branchId);assert.deepEqual(target.parentRevisionIds,[a.revisionId]);
  await s.adopt(objectId,a.revisionId,fork.branchId);
  await s.adopt(objectId,a.revisionId);
  assert.deepEqual(s.query('selectionHistory',{branchId:s.branch,objectId}).map(x=>x.revisionId),[a.revisionId,b.revisionId,a.revisionId]);
});

// Detects bypassing separate approval or trusting an input baseline only when a credential is issued.
test('adoption requires separate approval and rechecks upstream inputs when consuming a signed command',async t=>{
  const s=setup(t),source=s.object(),target=s.object();
  const a=s.revision(source,'上游A');await s.adopt(source,a.revisionId);
  const result=s.revision(target,'派生候选',[],[{objectId:source,revisionId:a.revisionId,role:'source'}]);
  const p={branchId:s.branch,objectId:target,revisionId:result.revisionId,expectedSelection:0,baseline:'current',reason:'派生审阅'};
  await assert.rejects(s.human('adoptRevision',p),e=>e.code==='REVISION_NOT_APPROVED');
  await s.human('approveRevision',p);
  const c=s.command('adoptRevision',p),session=s.core.openReviewSession(s.projectId,s.members[0].actorId),approvalToken=await s.core.confirmReview(c,session);
  const b=s.revision(source,'上游B',[a.revisionId]);await s.adopt(source,b.revisionId);
  assert.throws(()=>s.core.execute({...c,approvalToken}),e=>e.code==='STALE_INPUTS');
  assert.equal(s.query('branchObject',{branchId:s.branch,objectId:target}).selection,null);
});
