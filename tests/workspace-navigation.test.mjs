import test from 'node:test';
import { assert } from './support.mjs';
import { setup } from './p0b-support.mjs';
import { candidateFixture } from './candidates-fixture.mjs';
import { controlledFixture } from './control-fixture.mjs';
import { editFixture } from './edit-fixture.mjs';
import { localFixture, localPNG } from './local-images-fixture.mjs';
import { createBackup } from '../src/backup.mjs';
import { loadReuseSource } from '../src/media-reuse-source.mjs';
import { fakeImageConfig } from '../src/fake-image-provider.mjs';
import { startWorkspace } from '../src/workspace.mjs';
import { workspaceNavigation } from '../src/workspace-navigation.mjs';
import { newId } from '../src/core.mjs';
import { hash } from '../src/contracts.mjs';
import { facts, contentBytes } from './p0d-support.mjs';
import { join } from 'node:path';
import { readFileSync, writeFileSync, renameSync } from 'node:fs';

async function connect(t, s) {
  const actions=['edit','organize','approveRevision','adoptRevision'];
  const host=await startWorkspace({root:s.root,policy:{actorIds:s.members.map(m=>m.actorId),projects:[{
    projectId:s.projectId,branchId:s.branch,members:s.members,
    access:s.members.map((m,i)=>({actorId:m.actorId,actions:i?[]:actions}))
  }]}});
  t.after(()=>host.close());
  const clients=[];
  for(const session of host.sessions) {
    const url=new URL(session.url),origin=url.origin;
    const response=await fetch(origin+'/api/connect',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({key:url.hash.slice(1)})});
    const cookie=response.headers.get('set-cookie').split(';')[0];
    clients.push(async(path,payload)=>{
      const response=await fetch(origin+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify(payload)});
      return {status:response.status,...await response.json()};
    });
  }
  return {call:clients[0],readonly:clients[1],host,nav:(p={})=>clients[0]('/api/navigation',{projectId:s.projectId,...p})};
}
function noPrivatePayload(value) {
  if(!value||typeof value!=='object')return;
  for(const [key,child] of Object.entries(value)) {
    assert.equal(['content','text','proposal','output','base64','draft','drafts','basis','request','leaseKey','leaseUntil','session','token','uid','origin','grantId','workerId'].includes(key),false,key);
    noPrivatePayload(child);
  }
}

test('navigation observes an empty zero-Episode project without creating facts or granting actions',async t=>{
  const s=setup(t),h=await connect(t,s),directory=join(s.root,s.projectId),before=facts(directory);
  const response=await h.nav();assert.equal(response.ok,true);
  const n=response.result;
  assert.equal(n.schema,'workspace-navigation/v1');assert.equal(n.episode,'project');
  assert.equal(n.project.projectId,s.projectId);assert.equal(n.branch.branchId,s.branch);
  assert.deepEqual(n.member,{actorId:s.members[0].actorId,name:s.members[0].name});
  for(const key of ['episodes','objects','saved','pending','attention','runs'])assert.deepEqual(n[key],[]);
  assert.equal(n.target,null);
  const readonly=(await h.readonly('/api/navigation',{projectId:s.projectId})).result;
  assert.deepEqual(readonly.actions,[]);assert.equal(readonly.member.actorId,s.members[1].actorId);
  assert.deepEqual(facts(directory),before);noPrivatePayload(n);
});

test('file listing classifies story and registered production documents without loading version history or bodies',async t=>{
  const s=await localFixture(t),receipt=s.receive(localPNG(9)),route=s.core.queryForMember({projectId:s.projectId,type:'storyRoutes',homeBranchId:s.branch},s.session).routes[0],a=s.core.queryForMember({projectId:s.projectId,type:'storyRoute',homeBranchId:s.branch,routeId:route.routeId},s.session),b=s.core.executeHumanRevision(s.command('forkStoryRoute',{homeBranchId:s.branch,routeId:a.routeId,expectedVersion:a.version,expectedToken:a.token,name:'仅 B 的故事'}),s.session),doc=s.core.executeHumanRevision(s.command('createStoryDocument',{homeBranchId:s.branch,routeId:b.routeId,name:'素材同名但仍是文稿',purpose:'script',episodeId:null}),s.session);
  const before=facts(join(s.root,s.projectId)),queried=[],core=new Proxy(s.core,{get(target,key){if(key==='query')return q=>{queried.push(q.type);assert.ok(!['workspaceOverview','revisions','revision','reviewHistory'].includes(q.type),'file list does not request '+q.type);return target.query(q);};const value=target[key];return typeof value==='function'?value.bind(target):value;}}),entry={projectId:s.projectId,branchId:s.branch,actorId:s.members[0].actorId,members:s.members,actions:['edit']};
  const result=workspaceNavigation(core).api('/api/navigation',{projectId:s.projectId,episode:'all',filesOnly:true},entry);
  assert.equal(result.schema,'workspace-files/v1');assert.equal(result.objects.find(x=>x.objectId===doc.objectId).type,'story');assert.equal(result.objects.find(x=>x.objectId===s.planObject.objectId).type,'av');assert.equal(result.objects.find(x=>x.objectId===receipt.objectId).type,'image');assert.ok(result.objects.find(x=>x.objectId===receipt.objectId).materialLocation);noPrivatePayload(result);assert.deepEqual(facts(join(s.root,s.projectId)),before);assert.ok(queried.includes('documents'));
});

test('file metadata remains readable when all AV, edit and media body blobs are unavailable',async t=>{
  const s=await editFixture(t),edit=s.create(),directory=join(s.root,s.projectId),before=facts(directory),blobs=join(directory,'blobs'),held=join(directory,'held-blobs');
  const entry={projectId:s.projectId,branchId:s.branch,actorId:s.members[0].actorId,members:s.members,actions:['edit']};
  renameSync(blobs,held);
  try {
    assert.throws(()=>s.query('avPlans',{branchId:s.branch}),error=>['MISSING_CONTENT','CORRUPT_CONTENT'].includes(error.code));
    assert.throws(()=>s.query('editPlans',{branchId:s.branch}),error=>['MISSING_CONTENT','CORRUPT_CONTENT'].includes(error.code));
    const result=workspaceNavigation(s.core).api('/api/navigation',{projectId:s.projectId,episode:'all',filesOnly:true},entry);
    for(const [objectId,type]of [[s.doc.objectId,'story'],[s.planObject.objectId,'av'],[edit.objectId,'edit'],[s.image.objectId,'image'],[s.tone.objectId,'audio']])assert.equal(result.objects.find(x=>x.objectId===objectId)?.type,type);
    assert.equal(result.objects.find(x=>x.objectId===edit.objectId).planId,s.planObject.objectId);
    noPrivatePayload(result);assert.deepEqual(facts(directory),before);
  } finally {renameSync(held,blobs);}
});

test('navigation keeps duplicate names and legacy Documents distinct and opens the exact historical version',async t=>{
  const s=setup(t),one=s.object('Document','同名'),two=s.object('Document','同名');
  const old=s.revision(one,'明确旧稿'),current=s.revision(one,'后来的稿',[old.revisionId]);
  await s.adopt(one,old.revisionId);
  s.revision(two,'{"schema":"video-result/v1","not":"a registration"}');
  const h=await connect(t,s),before=facts(join(s.root,s.projectId)),beforeBytes=contentBytes(join(s.root,s.projectId));
  const response=await h.nav({path:'/',objectId:one,revisionId:old.revisionId});assert.equal(response.ok,true);
  const n=response.result,a=n.objects.find(o=>o.objectId===one),b=n.objects.find(o=>o.objectId===two);
  assert.equal(a.type,'story');assert.equal(b.type,'story');assert.notEqual(a.label,b.label);
  assert.ok(a.label.includes(one.slice(0,8)));assert.ok(b.label.includes(two.slice(0,8)));
  assert.equal(n.target.objectId,one);assert.equal(n.target.revisionId,old.revisionId);
  assert.equal(n.target.revision.contentHash,old.contentHash);assert.notEqual(n.target.revisionId,current.revisionId);
  assert.equal(n.saved.filter(x=>x.objectId===one).length,2);assert.equal(n.pending.length,0);
  assert.ok(n.saved.find(x=>x.revisionId===old.revisionId).roles.includes('selection'));
  assert.ok(n.saved.find(x=>x.revisionId===current.revisionId).roles.includes('head'));
  assert.equal((await h.nav({revisionId:old.revisionId})).result.target.objectId,one);
  assert.deepEqual(facts(join(s.root,s.projectId)),before);assert.deepEqual(contentBytes(join(s.root,s.projectId)),beforeBytes);noPrivatePayload(n);
});

test('navigation filters project/all/exact Episode scopes and rejects explicit invalid targets without fallback',async t=>{
  const s=setup(t),episodes=[1,2].map(position=>s.core.execute(s.command('createEpisode',{name:'同名集',position})));
  const docs=[null,...episodes.map(e=>e.objectId)].map(episodeId=>s.core.execute(s.command('createDocument',{name:'同名剧本',purpose:'script',episodeId})));
  const revisions=docs.map((d,i)=>s.revision(d.objectId,'合成正文 '+i));
  const h=await connect(t,s),all=(await h.nav()).result;
  assert.equal(all.episode,'all');assert.equal(all.objects.length,3);assert.notEqual(all.episodes[0].label,all.episodes[1].label);
  assert.deepEqual((await h.nav({episode:'project'})).result.objects.map(o=>o.objectId),[docs[0].objectId]);
  assert.deepEqual((await h.nav({episode:episodes[0].objectId})).result.objects.map(o=>o.objectId),[docs[1].objectId]);
  for(const [payload,code] of [
    [{objectId:newId()},'NAV_TARGET_NOT_FOUND'],[{objectId:'short-id'},'NAV_TARGET_NOT_FOUND'],
    [{episode:newId()},'NAV_SCOPE_MISMATCH'],[{episode:null},'NAV_SCOPE_MISMATCH'],[{episode:'project',objectId:docs[1].objectId},'NAV_SCOPE_MISMATCH'],
    [{episode:episodes[0].objectId,objectId:docs[2].objectId},'NAV_SCOPE_MISMATCH'],
    [{objectId:docs[1].objectId,revisionId:revisions[2].revisionId},'NAV_REVISION_MISMATCH'],
    [{objectId:docs[1].objectId,revisionId:newId()},'NAV_REVISION_MISMATCH'],
    [{objectId:docs[1].objectId,path:'/videos'},'NAV_ROUTE_MISMATCH'],[{path:'/api/execute'},'NAV_ROUTE_MISMATCH'],
    [{directionId:newId()},'NAV_DIRECTION_MISMATCH']
  ])assert.equal((await h.nav(payload)).error?.code,code,JSON.stringify(payload));
  assert.equal((await h.nav({projectId:newId()})).error?.code,'PROJECT_NOT_ALLOWED');
  assert.equal((await h.nav({branchId:newId()})).error?.code,'INVALID_COMMAND');
  assert.equal((await h.nav({author:s.members[1].actorId})).error?.code,'INVALID_COMMAND');
});

test('navigation validates a writing direction against both its document and fixed home branch without exposing drafts',async t=>{
  const s=setup(t),doc=s.object(),other=s.object(),revision=s.revision(doc,'原写法'),otherRevision=s.revision(other,'另一文档');
  const session=s.core.openReviewSession(s.projectId,s.members[0].actorId);
  const direction=s.core.executeHumanRevision(s.command('createDirection',{homeBranchId:s.branch,objectId:doc,sourceRevisionId:revision.revisionId,name:'同名方向'}),session);
  const otherDirection=s.core.executeHumanRevision(s.command('createDirection',{homeBranchId:s.branch,objectId:other,sourceRevisionId:otherRevision.revisionId,name:'同名方向'}),session);
  const foreign=s.core.execute(s.command('createBranch',{name:'别的主页',fromBranchId:null,expectedSourceVersion:null}));
  const foreignDirection=s.core.executeHumanRevision(s.command('createDirection',{homeBranchId:foreign.branchId,objectId:doc,sourceRevisionId:revision.revisionId,name:'别的主页方向'}),session);
  const h=await connect(t,s),response=await h.nav({objectId:doc,directionId:direction.branchId,revisionId:revision.revisionId,path:'/'});
  assert.equal(response.ok,true);assert.equal(response.result.target.directionId,direction.branchId);
  assert.equal(response.result.target.direction.branchId,direction.branchId);noPrivatePayload(response.result);
  for(const directionId of [otherDirection.branchId,foreignDirection.branchId,newId()])assert.equal((await h.nav({objectId:doc,directionId})).error?.code,'NAV_DIRECTION_MISMATCH');
});

test('navigation keeps a direct proposal pending without inventing a Run and uses ordered review decisions',async t=>{
  const s=await candidateFixture(t),candidate=s.core.agentTools(s.binding,()=>s.basis).call(s.submission('明确直接提案正文'));
  const h=await connect(t,s),n=(await h.nav()).result,pending=n.pending.find(p=>p.revisionId===candidate.revisionId);
  assert.ok(pending);assert.equal(pending.runId,null);assert.equal(pending.candidateId,candidate.candidateId);assert.deepEqual(n.runs,[]);
  const payload={branchId:s.branch,objectId:candidate.objectId,revisionId:candidate.revisionId,expectedSelection:s.query('branchObject',{branchId:s.branch,objectId:candidate.objectId}).selectionVersion,baseline:'retain',reason:'准确合成人审'};
  for(const [action,status] of [['approveRevision','approved'],['rejectRevision','rejected'],['approveRevision','approved']]) {
    await s.human(action,payload);
    const n=(await h.nav()).result;assert.equal(n.pending.some(p=>p.revisionId===candidate.revisionId),false);
    assert.equal(n.objects.find(o=>o.objectId===candidate.objectId).revisions.find(r=>r.revisionId===candidate.revisionId).reviewStatus,status);
  }
  await s.human('adoptRevision',payload);
  const adopted=(await h.nav()).result;assert.equal(adopted.pending.length,0);
  assert.deepEqual(adopted.saved.find(x=>x.revisionId===candidate.revisionId).roles,['head','selection']);
  noPrivatePayload(adopted);
});

test('navigation retains unknown, cancellation requested, late and failed attempts with exact runtime diagnostics',async t=>{
  const s=controlledFixture(t,{maxCalls:8,maxConcurrent:6}),unknown=s.start(),a=s.claim(unknown);
  assert.throws(()=>s.submit(a,()=>{throw Error('synthetic after process start');}),/synthetic after process start/);
  const cancelled=s.start(s.docs[1]),b=s.claim(cancelled);s.submit(b);
  const late=s.start(s.docs[1]),c=s.claim(late);s.submit(c);s.override('takeover',[s.docs[1]]);s.deliver(c,'不进入导航的晚到正文');
  const failed=s.start(),d=s.claim(failed);s.submit(d);s.call('recordControlledOutcome',{attemptId:d.attemptId,workerId:d.workerId,status:'failed',diagnostic:'synthetic-verified-failure',usage:null});
  const h=await connect(t,s),before=facts(join(s.root,s.projectId)),n=(await h.nav()).result;
  assert.equal(n.runs.length,4);
  for(const [run,status] of [[unknown,'unknown'],[cancelled,'cancel_requested'],[late,'late'],[failed,'failed']])assert.ok(n.attention.some(x=>x.runId===run.runId&&x.status===status));
  assert.equal(n.attention.find(x=>x.runId===unknown.runId&&x.status==='unknown').diagnostic,'submission-admitted-not-confirmed');
  assert.equal(n.attention.find(x=>x.runId===failed.runId&&x.status==='failed').diagnostic,'synthetic-verified-failure');
  assert.equal(n.pending.length,0);assert.deepEqual(facts(join(s.root,s.projectId)),before);noPrivatePayload(n);
  const other=s.core.execute(s.command('createBranch',{name:'另一工作线',fromBranchId:null,expectedSourceVersion:null}));
  const otherHost=await connect(t,{...s,branch:other.branchId});
  assert.deepEqual((await otherHost.nav()).result.runs,[]);
});

test('registered audiovisual, media, edit and reuse objects route by identity, never request JSON or names',async t=>{
  const s=await editFixture(t,true),edit=s.create();
  const imageBatch=s.core.execute(s.command('createImageBatch',{branchId:s.branch,planId:s.planObject.objectId,revisionId:s.planRevision.revisionId,requirementIds:[s.body.requirements[2].requirementId],config:structuredClone(fakeImageConfig)}));
  const backup=join(s.root,'navigation-source');createBackup({root:s.root,projectId:s.projectId,destination:backup});
  const qualification=join(s.root,'navigation-synthetic-source.json');writeFileSync(qualification,JSON.stringify({synthetic:true,noRealSupplierCall:true}));
  const source=loadReuseSource({backup,backupManifestHash:hash(readFileSync(join(backup,'manifest.json'))),qualification,qualificationHash:hash(readFileSync(qualification)),permission:'仅合成测试',kind:'video',revisionId:s.videos[0].revisionId});
  const reused=s.core.receiveReusedMedia(s.command('receiveReusedMedia',{branchId:s.branch,planId:s.planObject.objectId,planRevisionId:s.planRevision.revisionId,requirementId:s.body.requirements[0].requirementId,objectId:null,expectedHead:null,originHash:source.originHash,usage:'明确复用合成来源',timing:null}),s.session,source);
  const blobs=join(s.root,s.projectId,'blobs'),held=join(s.root,s.projectId,'held-blobs');renameSync(blobs,held);
  try {
    const files=workspaceNavigation(s.core).api('/api/navigation',{projectId:s.projectId,episode:'all',filesOnly:true},{projectId:s.projectId,branchId:s.branch});
    for(const [objectId,type]of [[reused.objectId,'reuse'],[imageBatch.targets[0].objectId,'image'],[s.image.objectId,'image'],[s.tone.objectId,'audio']])assert.equal(files.objects.find(o=>o.objectId===objectId)?.type,type);
    noPrivatePayload(files);
  }finally{renameSync(held,blobs);}
  const h=await connect(t,s),before=facts(join(s.root,s.projectId)),n=(await h.nav()).result;
  for(const [objectId,type,path] of [
    [s.doc.objectId,'story','/'],[s.planObject.objectId,'av','/av'],[s.image.objectId,'image','/images'],
    [imageBatch.targets[0].objectId,'image','/images'],[s.query('revision',{revisionId:s.videos[0].revisionId}).objectId,'video','/videos'],
    [s.query('revision',{revisionId:s.speech.revisionId}).objectId,'audio','/audio'],[s.tone.objectId,'audio','/audio'],[edit.objectId,'edit','/edit'],
    [reused.objectId,'reuse','/reuse'],[s.shots[0].objectId,'shot','/av'],[s.character.objectId,'reference','/av']
  ]){
    const object=n.objects.find(o=>o.objectId===objectId);assert.ok(object,objectId);assert.equal(object.type,type);assert.equal(object.path,path);
    assert.equal((await h.nav({objectId,path})).ok,true);assert.equal((await h.nav({objectId,path:path==='/videos'?'/images':'/videos'})).error?.code,'NAV_ROUTE_MISMATCH');
  }
  const requestIds=[...s.query('imageBatches',{branchId:s.branch}),...s.query('videoBatches',{branchId:s.branch}),...s.query('audioBatches',{branchId:s.branch})].flatMap(b=>b.targets.map(t=>t.initialRevisionId));
  assert.equal(n.pending.some(p=>requestIds.includes(p.revisionId)),false);
  assert.ok(n.pending.some(p=>p.revisionId===reused.revisionId&&p.runId===null));
  const scoped=(await h.nav({episode:s.episode.objectId})).result;
  assert.equal(scoped.objects.some(o=>o.objectId===s.character.objectId),false);
  assert.ok((await h.nav({episode:'project'})).result.objects.some(o=>o.objectId===s.character.objectId));
  assert.deepEqual(facts(join(s.root,s.projectId)),before);noPrivatePayload(n);
});

test('navigation includes local receipt candidates once and keeps read-only member mutations denied',async t=>{
  const s=await localFixture(t),receipt=s.receive(localPNG(1)),h=await connect(t,s),before=facts(join(s.root,s.projectId));
  const readonly=await h.readonly('/api/navigation',{projectId:s.projectId,objectId:receipt.objectId,revisionId:receipt.revisionId,path:'/images'});
  assert.equal(readonly.ok,true);assert.deepEqual(readonly.result.actions,[]);assert.equal(readonly.result.pending.filter(p=>p.revisionId===receipt.revisionId).length,1);
  const denied=await h.readonly('/api/save',{projectId:s.projectId,objectId:s.doc.objectId,commandId:newId(),expectedHead:s.script.revisionId,text:'不应保存'});
  assert.equal(denied.error.code,'ACTION_NOT_ALLOWED');assert.deepEqual(facts(join(s.root,s.projectId)),before);
  await s.human('rejectRevision',{branchId:s.branch,objectId:receipt.objectId,revisionId:receipt.revisionId,expectedSelection:0,baseline:'current',reason:'明确拒用'});
  assert.equal((await h.nav()).result.pending.some(p=>p.revisionId===receipt.revisionId),false);
});

test('navigation never misclassifies another work line media target as an ordinary Document',async t=>{
  const s=await localFixture(t),receipt=s.receive(localPNG(3));
  const other=s.core.execute(s.command('createBranch',{name:'另一工作线',fromBranchId:s.branch,expectedSourceVersion:s.query('branch',{branchId:s.branch}).version}));
  const h=await connect(t,{...s,branch:other.branchId}),response=await h.nav();assert.equal(response.ok,true);
  assert.equal(response.result.objects.some(o=>o.objectId===receipt.objectId),false);
  assert.equal((await h.nav({objectId:receipt.objectId,path:'/images'})).error?.code,'NAV_SCOPE_MISMATCH');
});
