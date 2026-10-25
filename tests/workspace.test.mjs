import test from 'node:test';
import { assert } from './support.mjs';
import { setup } from './p0b-support.mjs';
import { newId } from '../src/core.mjs';
import { startWorkspace } from '../src/workspace.mjs';
import { readWorkspacePolicy } from '../src/workspace.mjs';
import { writeFileSync, chmodSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { request } from 'node:http';

async function workspace(t) {
  const s=setup(t);
  const doc=s.core.execute(s.command('createDocument',{name:'短片剧本',purpose:'script',episodeId:null}));
  const original=s.revision(doc.objectId,'原稿\n雨夜，灯亮着。');
  await s.adopt(doc.objectId,original.revisionId);
  const host=await startWorkspace({root:s.root,policy:{actorId:s.members[0].actorId,projects:[{projectId:s.projectId,branchId:s.branch,members:s.members}]}});
  t.after(()=>host.close());
  const url=new URL(host.url),origin=url.origin;
  const connected=await fetch(origin+'/api/connect',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({key:url.hash.slice(1)})});
  const cookie=connected.headers.get('set-cookie').split(';')[0];
  const call=async(path,payload)=>{
    const r=await fetch(origin+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify(payload)});
    return {status:r.status,...await r.json()};
  };
  return {...s,doc,original,host,origin,cookie,call,scope:{projectId:s.projectId,objectId:doc.objectId}};
}

test('workspace saves authenticated immutable candidates and requires two explicit review decisions',async t=>{
  const s=await workspace(t);
  const save={...s.scope,commandId:newId(),expectedHead:s.original.revisionId,text:'新稿\n雨停了。'};
  const saved=await s.call('/api/save',save);
  assert.equal(saved.ok,true);const revision=saved.result;
  assert.equal(revision.author.actorId,s.members[0].actorId);
  assert.deepEqual((await s.call('/api/save',save)).result,revision);
  assert.equal(s.query('revision',{revisionId:s.original.revisionId}).content.text,'原稿\n雨夜，灯亮着。');
  assert.equal(s.query('branchObject',{branchId:s.branch,objectId:s.doc.objectId}).selection,s.original.revisionId);
  const review={...s.scope,revisionId:revision.revisionId,expectedSelection:1,reason:'选择雨停的版本',action:'adoptRevision'};
  assert.equal((await s.call('/api/review',review)).error.code,'REVISION_NOT_APPROVED');
  for(const action of ['approveRevision','adoptRevision']) {
    const pending=await s.call('/api/review',{...review,action});assert.equal(pending.ok,true);
    assert.equal(pending.result.view.target.revisionId,revision.revisionId);
    assert.equal(s.query('reviewHistory',{branchId:s.branch,objectId:s.doc.objectId}).length,action==='approveRevision'?2:3);
    const done=await s.call('/api/confirm',{reviewId:pending.result.reviewId,answer:pending.result.challenge});
    assert.equal(done.ok,true);
    assert.equal(s.query('branchObject',{branchId:s.branch,objectId:s.doc.objectId}).selection,action==='approveRevision'?s.original.revisionId:revision.revisionId);
  }
  const snapshot=await s.call('/api/document',s.scope);
  assert.equal(snapshot.result.state.selection,revision.revisionId);
  assert.equal(snapshot.result.reviews.at(-1).actorId,s.members[0].actorId);
  assert.equal(snapshot.result.revisions.length,2);
});

test('workspace rejects unauthenticated/cross-origin clients, author spoofing and wrong project scope',async t=>{
  const s=await workspace(t);
  const unauthed=await fetch(s.origin+'/api/projects',{method:'POST',headers:{Origin:s.origin,'Content-Type':'application/json'},body:'{}'});
  assert.equal(unauthed.status,403);
  const cross=await fetch(s.origin+'/api/projects',{method:'POST',headers:{Origin:'http://example.invalid',Cookie:s.cookie,'Content-Type':'application/json'},body:'{}'});
  assert.equal(cross.status,403);
  assert.equal((await s.call('/api/document',{...s.scope,projectId:newId()})).error.code,'PROJECT_NOT_ALLOWED');
  assert.equal((await s.call('/api/save',{...s.scope,commandId:newId(),expectedHead:s.original.revisionId,text:'伪造',author:{kind:'human',name:'任意名字'}})).error.code,'INVALID_COMMAND');
  assert.equal((await s.call('/api/command',{type:'adoptRevision'})).status,404);
});

test('workspace review cancellation and changes while reading cannot authorize adoption',async t=>{
  const s=await workspace(t);
  const request={...s.scope,revisionId:s.original.revisionId,expectedSelection:1,reason:'核对旧稿',action:'adoptRevision'};
  const a=(await s.call('/api/review',request)).result;
  assert.equal((await s.call('/api/confirm',{reviewId:a.reviewId,answer:'取消'})).error.code,'REVIEW_DECLINED');
  const b=(await s.call('/api/review',request)).result;
  s.revision(s.doc.objectId,'审核期间新增候选',[s.original.revisionId]);
  assert.equal((await s.call('/api/confirm',{reviewId:b.reviewId,answer:b.challenge})).error.code,'REVIEW_CHANGED');
  assert.equal(s.query('reviewHistory',{branchId:s.branch,objectId:s.doc.objectId}).length,2);
});

test('workspace preserves pinned inputs and rejects stale saves, expiry and event failures without partial writes',async t=>{
  const s=await workspace(t),input=s.object('Document','设定'),inputRevision=s.revision(input,'准确设定');
  const base=s.revision(s.doc.objectId,'引用设定的稿',[s.original.revisionId],[{objectId:input,revisionId:inputRevision.revisionId,role:'setting'}]);
  const payload={...s.scope,commandId:newId(),expectedHead:base.revisionId,text:'继续编辑，沿用准确输入'};
  const db=new DatabaseSync(join(s.root,s.projectId,'metadata.sqlite'));
  try {
    db.exec("CREATE TRIGGER fail_workspace BEFORE INSERT ON events WHEN NEW.type='createRevision' BEGIN SELECT RAISE(ABORT,'synthetic failure'); END;");
    assert.equal((await s.call('/api/save',payload)).ok,false);
    assert.equal(s.query('branchObject',{branchId:s.branch,objectId:s.doc.objectId}).head,base.revisionId);
    assert.equal(db.prepare('SELECT count(*) n FROM receipts WHERE command_id=?').get(payload.commandId).n,0);
    db.exec('DROP TRIGGER fail_workspace');
    const saved=(await s.call('/api/save',payload)).result;assert.deepEqual(saved.inputs,base.inputs);
    assert.equal((await s.call('/api/save',{...payload,commandId:newId()})).error.code,'HEAD_CONFLICT');
    db.exec('UPDATE review_members SET active=0');
    assert.equal((await s.call('/api/save',payload)).error.code,'INVALID_MEMBER_SESSION');
    assert.equal(s.query('branchObject',{branchId:s.branch,objectId:s.doc.objectId}).selection,s.original.revisionId);
  } finally {db.close();}
});

test('private workspace policy and browser surface enforce the operator boundary',async t=>{
  const s=await workspace(t),policy=join(s.root,'policy.json');
  writeFileSync(policy,JSON.stringify({actorId:s.members[0].actorId,projects:[]}),{mode:0o600});
  assert.equal(readWorkspacePolicy(policy).actorId,s.members[0].actorId);
  chmodSync(policy,0o644);assert.throws(()=>readWorkspacePolicy(policy),{code:'UNTRUSTED_MEMBER_POLICY'});
  chmodSync(policy,0o600);symlinkSync(policy,policy+'.link');assert.throws(()=>readWorkspacePolicy(policy+'.link'),{code:'UNTRUSTED_MEMBER_POLICY'});
  const html=await fetch(s.origin+'/?project='+s.projectId);assert.equal(html.status,200);
  assert.ok(html.headers.get('content-security-policy').includes("frame-ancestors 'none'"));
  assert.equal(html.headers.get('cache-control'),'no-store');
  const hostStatus=await new Promise((resolve,reject)=>{
    const req=request(s.origin+'/api/projects',{method:'POST',headers:{Host:'evil.invalid',Origin:s.origin,Cookie:s.cookie,'Content-Type':'application/json'}},res=>{res.resume();resolve(res.statusCode);});req.on('error',reject);req.end('{}');
  });
  assert.equal(hostStatus,403);
  assert.equal((await s.call('/api/review',{...s.scope,action:'adoptRevision',revisionId:s.original.revisionId,expectedSelection:1,reason:'测试',approvalToken:'自签发'})).error.code,'INVALID_COMMAND');
});

test('workspace draft routes retain trusted author and reject arbitrary direction scopes',async t=>{
  const s=await workspace(t),payload={...s.scope,commandId:newId(),branchId:s.branch,expectedDraftVersion:0,baseRevisionId:s.original.revisionId,text:'自动保存的合成文字'};
  assert.equal((await s.call('/api/draft',{...payload,author:'伪造'})).error.code,'INVALID_COMMAND');
  assert.equal((await s.call('/api/draft',{...payload,branchId:newId()})).error.code,'DIRECTION_NOT_FOUND');
  assert.equal((await s.call('/api/draft',payload)).ok,true);
  const draft=(await s.call('/api/document',s.scope)).result.directions[0].draft;
  assert.equal(draft.author.actorId,s.members[0].actorId);assert.equal(draft.text,payload.text);
  assert.equal((await s.call('/api/draft',payload)).result.version,1);
  assert.equal((await s.call('/api/draft',{...payload,commandId:newId()})).error.code,'DRAFT_CONFLICT');
  const save={...s.scope,commandId:newId(),branchId:s.branch,expectedDraftVersion:1};
  const saved=(await s.call('/api/save-version',save)).result;
  assert.equal(saved.author.actorId,s.members[0].actorId);assert.equal(saved.content.text,payload.text);
  assert.deepEqual((await s.call('/api/save-version',save)).result,saved);
  assert.equal(s.query('branchObject',{branchId:s.branch,objectId:s.doc.objectId}).selection,s.original.revisionId);
  const fork=(await s.call('/api/direction',{...s.scope,commandId:newId(),sourceRevisionId:s.original.revisionId,name:'另一种写法'})).result;
  const other=s.object();
  assert.equal((await s.call('/api/draft',{...payload,objectId:other,commandId:newId(),branchId:fork.branchId})).error.code,'DIRECTION_NOT_FOUND');
  assert.equal((await s.call('/api/direction',{...s.scope,commandId:newId(),sourceRevisionId:s.original.revisionId,name:'另一写法',homeBranchId:newId()})).error.code,'INVALID_COMMAND');
});
