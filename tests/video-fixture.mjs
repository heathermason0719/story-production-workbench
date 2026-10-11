import { avFixture } from './av-fixture.mjs';
import { newId } from '../src/core.mjs';
import { fakeVideoConfig,fakeVideoProvider } from '../src/fake-video-provider.mjs';
import { videoMaterials,videoExecutor,prepareVideoRun,runVideoStep } from '../src/video-runner.mjs';
import { join } from 'node:path';
export async function videoFixture(t,serial=false,config=fakeVideoConfig,options={}){
  return addVideoFixture(avFixture(t,serial),config,options);
}
export async function addVideoFixture(s,config=fakeVideoConfig,options={}){
  const plan=s.create('视频方案'),body=s.proposal();
  body.requirements[0].medium='video';
  if(options.targetCount!==1)body.requirements.push({...body.requirements[0],requirementId:newId(),targetId:s.shots[1].objectId,description:'合成第二镜头'});
  const rev=s.save(plan.objectId,body);
  for(const i of rev.inputs)await s.adopt(i.objectId,i.revisionId);
  await s.adopt(plan.objectId,rev.revisionId);
  const batchCommand=s.command('createVideoBatch',{branchId:s.branch,planId:plan.objectId,revisionId:rev.revisionId,requirementIds:body.requirements.map(r=>r.requirementId),config:structuredClone(config)});
  const batch=s.core.execute(batchCommand),session=s.core.openReviewSession(s.projectId,s.members[0].actorId);
  const control=(type,payload)=>s.core.controlHost([{actorId:s.members[0].actorId,actions:['contract','override','authorize','revoke']}]).execute(s.command(type,payload,{expectedVersion:s.query('projectControl').version}),session);
  async function authorize(objectIds=batch.targets.map(t=>t.objectId),maxCalls=8){
    const materials=[...new Map(objectIds.flatMap(id=>videoMaterials(s.core,s.projectId,id)).map(m=>[m.documentId,m])).values()];
    const scope={branchId:s.branch,documentIds:objectIds,responsibility:'video'},rule={...scope,materials,actions:['readContext','candidateResult','submitCandidate','execute'],maxIterations:1};
    if(!s.query('projectControl').contract)control('setCreationContract',{text:'合成视频职责',rules:[],restoredFrom:null});
    for(const objectId of objectIds)control('setUserOverride',{text:'明确委派选定视频目标',scope:{...scope,documentIds:[objectId]},mode:'delegate',rule:{...rule,documentIds:[objectId]},expiresAt:null,supersedes:[],startRevisionId:s.query('videoTarget',{objectId}).state.head});
    const grant=control('authorizeProduction',{text:options.authorizationText??'只允许本机合成fake视频',scope,materials,controlHashes:objectIds.map(documentId=>({documentId,controlHash:s.query('effectiveControl',{branchId:s.branch,documentId,responsibility:'video'}).controlHash})),executor:videoExecutor(config),expiresAt:Date.now()+3600000,limits:{maxCalls,maxConcurrent:options.maxConcurrent??1,maxInputBytes:2*1024*1024,maxOutputBytes:16384,maxAmount:null},derivation:'none'});
    return {authorizationId:grant.id,responsibility:'video',executor:videoExecutor(config)};
  }
  const policy=await authorize(batch.targets.map(t=>t.objectId),options.maxCalls??8),adapter=fakeVideoProvider(join(s.root,options.ledgerName??'fake-ledger.sqlite'));
  const prepare=(objectId=batch.targets[0].objectId,p=policy,commandId=newId())=>prepareVideoRun({core:s.core,projectId:s.projectId,objectId,authorizationId:p.authorizationId,commandId});
  const run=(workId,p=policy,executor=adapter,extra={})=>runVideoStep({core:s.core,projectId:s.projectId,workId,policy:p,executor,workerId:'video-test',...extra});
  return {...s,planObject:plan,planRevision:rev,body,batch,batchCommand,policy,adapter,authorize,prepare,run,control};
}

export const videoPolicy=s=>({actorIds:s.members.map(m=>m.actorId),projects:[{projectId:s.projectId,branchId:s.branch,members:s.members,access:s.members.map(m=>({actorId:m.actorId,actions:['edit','approveRevision','adoptRevision','controlAgent','executeAgent']}))}]});
