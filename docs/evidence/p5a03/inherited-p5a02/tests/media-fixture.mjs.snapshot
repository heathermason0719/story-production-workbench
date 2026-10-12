import { avFixture } from './av-fixture.mjs';
import { newId } from '../src/core.mjs';
import { fakeImageConfig,fakeImageProvider } from '../src/fake-image-provider.mjs';
import { imageMaterials,imageExecutor,prepareImageRun,runImageStep } from '../src/image-runner.mjs';
import { join } from 'node:path';
export async function mediaFixture(t,serial=false,config=fakeImageConfig,options={}){
  const s=avFixture(t,serial),plan=s.create(),body=s.proposal();
  if(options.targetCount!==1)body.requirements.push({...body.requirements[0],requirementId:newId(),targetId:s.shots[1].objectId,description:'合成第二镜头'});
  const rev=s.save(plan.objectId,body);
  for(const i of rev.inputs)await s.adopt(i.objectId,i.revisionId);
  await s.adopt(plan.objectId,rev.revisionId);
  const batchCommand=s.command('createImageBatch',{branchId:s.branch,planId:plan.objectId,revisionId:rev.revisionId,requirementIds:body.requirements.map(r=>r.requirementId),config:structuredClone(config)});
  const batch=s.core.execute(batchCommand),session=s.core.openReviewSession(s.projectId,s.members[0].actorId);
  const control=(type,payload)=>s.core.controlHost([{actorId:s.members[0].actorId,actions:['contract','override','authorize','revoke']}]).execute(s.command(type,payload,{expectedVersion:s.query('projectControl').version}),session);
  async function authorize(objectIds=batch.targets.map(t=>t.objectId),maxCalls=8){
    const materials=[...new Map(objectIds.flatMap(id=>imageMaterials(s.core,s.projectId,id)).map(m=>[m.documentId,m])).values()];
    const scope={branchId:s.branch,documentIds:objectIds,responsibility:'image'},rule={...scope,materials,actions:['readContext','candidateResult','submitCandidate','execute'],maxIterations:1};
    control('setCreationContract',{text:'合成图像职责',rules:[rule],restoredFrom:null});
    const grant=control('authorizeProduction',{text:'只允许本机合成fake图像',scope,materials,controlHashes:objectIds.map(documentId=>({documentId,controlHash:s.query('effectiveControl',{branchId:s.branch,documentId,responsibility:'image'}).controlHash})),executor:imageExecutor(config),expiresAt:Date.now()+3600000,limits:{maxCalls,maxConcurrent:1,maxInputBytes:2*1024*1024,maxOutputBytes:16384,maxAmount:null},derivation:'none'});
    return {authorizationId:grant.id,responsibility:'image',executor:imageExecutor(config)};
  }
  const policy=await authorize(batch.targets.map(t=>t.objectId),options.maxCalls??8),adapter=fakeImageProvider(join(s.root,'fake-ledger.sqlite'));
  const prepare=(objectId=batch.targets[0].objectId,p=policy,commandId=newId())=>prepareImageRun({core:s.core,projectId:s.projectId,objectId,authorizationId:p.authorizationId,commandId});
  const run=(workId,p=policy,executor=adapter,extra={})=>runImageStep({core:s.core,projectId:s.projectId,workId,policy:p,executor,workerId:'image-test',...extra});
  return {...s,planObject:plan,planRevision:rev,body,batch,batchCommand,policy,adapter,authorize,prepare,run,control};
}

export const imagePolicy=s=>({actorIds:s.members.map(m=>m.actorId),projects:[{projectId:s.projectId,branchId:s.branch,members:s.members,access:s.members.map(m=>({actorId:m.actorId,actions:['edit','approveRevision','adoptRevision','controlAgent','executeAgent']}))}]});
