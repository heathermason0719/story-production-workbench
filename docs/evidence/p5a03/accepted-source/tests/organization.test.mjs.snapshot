import test from 'node:test';
import { assert } from './support.mjs';
import { setup } from './p0b-support.mjs';
import { Core, newId } from '../src/core.mjs';
import { startWorkspace } from '../src/workspace.mjs';
import { facts, contentBytes } from './p0d-support.mjs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

function doc(s,purpose='script',episodeId=null) {return s.core.execute(s.command('createDocument',{name:'同名',purpose,episodeId}));}
function ep(s,position) {return s.core.execute(s.command('createEpisode',{name:'相同标题',position}));}
const overview=s=>s.query('workspaceOverview',{branchId:s.branch});
const reading=s=>s.query('workspaceReading',{branchId:s.branch});

test('organization discovers all purposes without Episode or object-list truncation',t=>{
  const s=setup(t),docs=[];
  for(const purpose of ['reference','intent','setting','outline','script'])docs.push(doc(s,purpose));
  for(let i=0;i<201;i++)docs.push(doc(s,'reference'));
  const legacy=s.object();const view=overview(s);
  assert.equal(view.documents.length,207);assert.equal(view.episodes.length,0);
  for(const d of docs)assert.equal(view.documents.find(v=>v.objectId===d.objectId).purpose,d.purpose);
  assert.equal(view.documents.find(d=>d.objectId===legacy).purpose,'unspecified');
  assert.equal(reading(s).groups.length,1);assert.equal(reading(s).groups[0].episode,null);
  assert.equal(reading(s).groups[0].segments.length,1);
  assert.deepEqual(new Core(s.root).query({projectId:s.projectId,type:'workspaceOverview',branchId:s.branch}),view);
});

test('organization reading uses exact selections, exposes gaps and alternatives, never writes facts',async t=>{
  const s=setup(t),later=ep(s,20),earlier=ep(s,2),empty=ep(s,40),unordered=s.object('Episode');
  const a=doc(s,'script',later.objectId),b=doc(s,'script',later.objectId),c=doc(s,'script',earlier.objectId),projectDoc=doc(s);
  const first=s.revision(a.objectId,'正式旧稿');await s.adopt(a.objectId,first.revisionId);
  const candidate=s.revision(a.objectId,'最新未采用',[first.revisionId]);
  s.revision(b.objectId,'候选，不补空白');const second=s.revision(c.objectId,'另一集的正式正文');await s.adopt(c.objectId,second.revisionId);
  const directory=join(s.root,s.projectId),before=facts(directory),bytes=contentBytes(directory);
  const v=reading(s);
  assert.deepEqual(v.episodes.map(e=>e.objectId),[earlier.objectId,later.objectId,empty.objectId,unordered]);
  assert.deepEqual(new Set(v.episodes[1].scriptIds),new Set([a.objectId,b.objectId]));
  const parts=v.groups.flatMap(g=>g.segments),part=parts.find(p=>p.document.objectId===a.objectId);
  assert.deepEqual(parts.find(p=>p.document.objectId===c.objectId).revision,second);
  assert.equal(part.revisionId,first.revisionId);assert.equal(part.isAdopted,true);assert.deepEqual(part.revision,first);
  assert.equal(parts.find(p=>p.document.objectId===b.objectId).revision,null);
  assert.equal(parts.find(p=>p.document.objectId===b.objectId).isAdopted,false);
  assert.equal(parts.find(p=>p.document.objectId===projectDoc.objectId).revisionId,null);
  assert.equal(v.groups.find(g=>g.episode?.objectId===empty.objectId).segments.length,0);
  assert.deepEqual(facts(directory),before);assert.deepEqual(contentBytes(directory),bytes);
  await s.adopt(a.objectId,candidate.revisionId);
  assert.equal(reading(s).groups.flatMap(g=>g.segments).find(p=>p.document.objectId===a.objectId).revisionId,candidate.revisionId);
  assert.equal(part.revisionId,first.revisionId);
  const fork=s.core.execute(s.command('createBranch',{name:'另一线',fromBranchId:null,expectedSourceVersion:null}));
  assert.equal(s.query('workspaceReading',{branchId:fork.branchId}).groups.flatMap(g=>g.segments).every(p=>p.revisionId===null),true);
});

test('organization HTTP changes only explicit targets, replays and rejects conflicts atomically',async t=>{
  const s=setup(t),a=ep(s,1),b=ep(s,2),d=doc(s,'script',a.objectId),other=doc(s,'setting');
  const r=s.revision(d.objectId,'正文保留');await s.adopt(d.objectId,r.revisionId);
  const host=await startWorkspace({root:s.root,policy:{actorId:s.members[0].actorId,projects:[{projectId:s.projectId,branchId:s.branch,members:s.members}]}});t.after(()=>host.close());
  const url=new URL(host.url),origin=url.origin;
  const response=await fetch(origin+'/api/connect',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({key:url.hash.slice(1)})});
  const cookie=response.headers.get('set-cookie').split(';')[0];
  const call=async(path,p)=>{const r=await fetch(origin+'/api/'+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify(p)});return r.json();};
  const before=overview(s),revision=s.query('revision',{revisionId:r.revisionId}),state=s.query('branchObject',{branchId:s.branch,objectId:d.objectId});
  const order={projectId:s.projectId,objectId:a.objectId,commandId:newId(),expectedVersion:1,position:3};
  const ordered=await call('order-episode',order);assert.equal(ordered.ok,true);
  assert.deepEqual((await call('order-episode',order)).result,ordered.result);
  assert.equal((await call('order-episode',{...order,commandId:newId()})).error?.code,'VERSION_CONFLICT');
  const bind={projectId:s.projectId,objectId:d.objectId,commandId:newId(),expectedVersion:1,purpose:'script',episodeId:b.objectId};
  assert.equal((await call('organize-document',bind)).ok,true);
  const after=overview(s);
  assert.deepEqual(after.episodes.find(e=>e.objectId===b.objectId).scriptIds,[d.objectId]);
  assert.deepEqual(s.query('episode',{objectId:b.objectId}),b);
  assert.deepEqual(s.query('document',{objectId:other.objectId}),other);
  assert.deepEqual(s.query('revision',{revisionId:r.revisionId}),revision);
  assert.deepEqual(s.query('branchObject',{branchId:s.branch,objectId:d.objectId}),state);
  assert.equal(before.documents.find(v=>v.objectId===d.objectId).episodeId,a.objectId);
  assert.deepEqual((await call('overview',{projectId:s.projectId})).result,after);
  assert.deepEqual((await call('reading',{projectId:s.projectId})).result,reading(s));
  const stable=facts(join(s.root,s.projectId));
  assert.equal((await call('order-episode',{...order,commandId:newId(),expectedVersion:2,position:2})).error?.code,'EPISODE_POSITION_CONFLICT');
  assert.equal((await call('organize-document',{...bind,commandId:newId(),expectedVersion:2,episodeId:newId()})).error?.code,'OBJECT_NOT_FOUND');
  assert.equal((await call('organize-document',{...bind,actorId:newId()})).error?.code,'INVALID_COMMAND');
  assert.equal((await call('reading',{projectId:newId()})).error?.code,'PROJECT_NOT_ALLOWED');
  assert.deepEqual(facts(join(s.root,s.projectId)),stable);
  const db=new DatabaseSync(join(s.root,s.projectId,'metadata.sqlite'));
  try {db.exec("CREATE TRIGGER fail_organization BEFORE INSERT ON events WHEN NEW.type='organizeDocument' BEGIN SELECT RAISE(ABORT,'synthetic'); END;");
    assert.equal((await call('organize-document',{...bind,commandId:newId(),expectedVersion:2,episodeId:null})).ok,false);
    assert.deepEqual(facts(join(s.root,s.projectId)),stable);
  }finally{db.close();}
  assert.deepEqual(new Core(s.root).query({projectId:s.projectId,type:'workspaceOverview',branchId:s.branch}),after);
});

test('organization queries reject foreign branch and malformed query scope',t=>{
  const s=setup(t);
  for(const type of ['workspaceReading','workspaceOverview']) {
    assert.throws(()=>s.query(type,{branchId:newId()}));
    assert.throws(()=>s.query(type,{branchId:s.branch,revisionId:newId()}),{code:'INVALID_QUERY'});
    assert.throws(()=>s.query(type),{code:'INVALID_QUERY'});
  }
});
