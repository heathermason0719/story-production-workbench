import { avFixture } from './av-fixture.mjs';
import { newId } from '../src/core.mjs';
import { fakeAudioConfig,fakeAudioProvider } from '../src/fake-audio-provider.mjs';
import { audioMaterials,audioExecutor,prepareAudioRun,runAudioStep } from '../src/audio-runner.mjs';
import { join } from 'node:path';
export async function audioFixture(t,serial=false,config=fakeAudioConfig,options={}){
  return addAudioFixture(avFixture(t,serial),config,options);
}
export async function addAudioFixture(s,config=fakeAudioConfig,options={}){
  const plan=s.create('人声方案'),body=s.proposal();
  body.cues[0].shotIds=s.shots.map(x=>x.objectId);
  body.requirements=body.cues.slice(0,options.targetCount===1?1:2).map((c,i)=>({requirementId:newId(),targetType:'cue',targetId:c.cueId,medium:'audio',description:'合成人声'+i,references:[]}));
  const rev=s.save(plan.objectId,body);
  for(const i of rev.inputs)await s.adopt(i.objectId,i.revisionId);
  await s.adopt(plan.objectId,rev.revisionId);
  const batchCommand=s.command('createAudioBatch',{branchId:s.branch,planId:plan.objectId,revisionId:rev.revisionId,targets:body.requirements.map((r,i)=>({requirementId:r.requirementId,timing:{anchorShotId:s.shots[i].objectId,startMs:i*1200,intendedDurationMs:1500}})),config:structuredClone(config)});
  const batch=s.core.execute(batchCommand),session=s.core.openReviewSession(s.projectId,s.members[0].actorId);
  const control=(type,payload)=>s.core.controlHost([{actorId:s.members[0].actorId,actions:['contract','override','authorize','revoke']}]).execute(s.command(type,payload,{expectedVersion:s.query('projectControl').version}),session);
  async function authorize(objectIds=batch.targets.map(t=>t.objectId),maxCalls=8){
    const materials=[...new Map(objectIds.flatMap(id=>audioMaterials(s.core,s.projectId,id)).map(m=>[m.documentId,m])).values()];
    const scope={branchId:s.branch,documentIds:objectIds,responsibility:'audio'},rule={...scope,materials,actions:['readContext','candidateResult','submitCandidate','execute'],maxIterations:1};
    if(!s.query('projectControl').contract)control('setCreationContract',{text:'合成人声职责',rules:[],restoredFrom:null});
    for(const objectId of objectIds)control('setUserOverride',{text:'明确委派选定人声目标',scope:{...scope,documentIds:[objectId]},mode:'delegate',rule:{...rule,documentIds:[objectId]},expiresAt:null,supersedes:[],startRevisionId:s.query('audioTarget',{objectId}).state.head});
    const grant=control('authorizeProduction',{text:options.authorizationText??'只允许本机合成fake人声',scope,materials,controlHashes:objectIds.map(documentId=>({documentId,controlHash:s.query('effectiveControl',{branchId:s.branch,documentId,responsibility:'audio'}).controlHash})),executor:audioExecutor(config),expiresAt:Date.now()+3600000,limits:{maxCalls,maxConcurrent:options.maxConcurrent??1,maxInputBytes:2*1024*1024,maxOutputBytes:16384,maxAmount:null},derivation:'none'});
    return {authorizationId:grant.id,responsibility:'audio',executor:audioExecutor(config)};
  }
  const policy=await authorize(batch.targets.map(t=>t.objectId),options.maxCalls??8),adapter=fakeAudioProvider(join(s.root,options.ledgerName??'fake-ledger.sqlite'));
  const prepare=(objectId=batch.targets[0].objectId,p=policy,commandId=newId())=>prepareAudioRun({core:s.core,projectId:s.projectId,objectId,authorizationId:p.authorizationId,commandId});
  const run=(workId,p=policy,executor=adapter,extra={})=>runAudioStep({core:s.core,projectId:s.projectId,workId,policy:p,executor,workerId:'audio-test',...extra});
  return {...s,planObject:plan,planRevision:rev,body,batch,batchCommand,policy,adapter,authorize,prepare,run,control};
}

export const audioPolicy=s=>({actorIds:s.members.map(m=>m.actorId),projects:[{projectId:s.projectId,branchId:s.branch,members:s.members,access:s.members.map(m=>({actorId:m.actorId,actions:['edit','approveRevision','adoptRevision','controlAgent','executeAgent']}))}]});
