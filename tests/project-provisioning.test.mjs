import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync,rmSync,readdirSync,readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { Core,newId } from '../src/core.mjs';
import { createProjectProvisioner } from '../src/project-provisioning.mjs';

function fixture(t){
  const root=mkdtempSync(join(tmpdir(),'writing-provision-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
  const owner={actorId:newId(),name:'创作者',uid:process.getuid()},core=new Core(join(root,'library'));
  const open=(fault=()=>{})=>createProjectProvisioner({core,privateDirectory:join(root,'private'),owner,fault});
  const request={commandId:newId(),name:'同名作品',format:'short',episodeName:null,idea:'合成故事想法；未授权调用模型',targetName:'大纲',purpose:'outline'};
  return {root,owner,core,open,request};
}
test('empty library provisioning preserves human idea and an empty first target; same name is not identity',t=>{
  const s=fixture(t),p=s.open();assert.deepEqual(p.projects(),[]);
  const a=p.create(s.request,s.owner.actorId),b=p.create({...s.request,commandId:newId(),format:'serial',episodeName:'第十二集'},s.owner.actorId);
  assert.notEqual(a.projectId,b.projectId);
  assert.deepEqual(p.create(s.request,s.owner.actorId),a);
  assert.deepEqual(s.core.query({type:'episodes',projectId:a.projectId}),[]);
  assert.equal(s.core.query({type:'episodes',projectId:b.projectId}).length,1);
  for(const x of [a,b]){
    const q=(type,args={})=>s.core.query({type,projectId:x.projectId,...args});
    assert.equal(q('branchObject',{branchId:x.branchId,objectId:x.targetId}).head,null);
    assert.equal(q('revisions',{objectId:x.intentId}).length,1);
    assert.equal(q('revision',{revisionId:x.intentRevisionId}).author.actorId,s.owner.actorId);
    assert.equal(q('projectControl').contract,null);
  }
  assert.equal(s.open().projects().length,2);
  awaitlessReject(()=>p.create({...s.request,idea:'同键不同想法'},s.owner.actorId),'IDEMPOTENCY_CONFLICT');
  awaitlessReject(()=>p.create({...s.request,commandId:newId()},newId()),'PROJECT_PROVISIONING_DENIED');
  const saved=readdirSync(join(s.root,'private','projects')).map(f=>readFileSync(join(s.root,'private','projects',f),'utf8')).join('');
  assert.ok(!saved.includes(s.request.idea));
});
const awaitlessReject=(fn,code)=>assert.throws(fn,e=>e.code===code);
for(const point of ['intent-recorded','project-created','branch-created','intent-created','idea-saved','target-created','before-connect','connected']){
  test(`provisioning interruption at ${point} resumes original commands without duplicates`,t=>{
    const s=fixture(t),p=s.open(at=>{if(at===point)throw Error('synthetic interruption');});
    assert.throws(()=>p.create(s.request,s.owner.actorId),/synthetic interruption/);
    const next=s.open(),r=next.create(s.request,s.owner.actorId);
    assert.equal(next.projects().length,1);
    assert.equal(s.core.query({projectId:r.projectId,type:'objects',kind:'Document'}).length,2);
    assert.equal(s.core.query({projectId:r.projectId,type:'branches'}).length,1);
    assert.equal(s.core.query({projectId:r.projectId,type:'revisions',objectId:r.intentId}).length,1);
    assert.deepEqual(next.create(s.request,s.owner.actorId),r);
  });
}
