import {ux02aFixture} from './ux02a-fixture.mjs';
import {newId} from '../src/core.mjs';
import {hash} from '../src/contracts.mjs';
import {createBackup} from '../src/backup.mjs';
import {loadReuseSource} from '../src/media-reuse-source.mjs';
import {imageMaterials,imageExecutor,prepareImageRun,runImageStep} from '../src/image-runner.mjs';
import {fakeImageConfig,fakeImageProvider} from '../src/fake-image-provider.mjs';
import {videoMaterials,videoExecutor,prepareVideoRun,runVideoStep} from '../src/video-runner.mjs';
import {fakeVideoConfig,fakeVideoProvider} from '../src/fake-video-provider.mjs';
import {join} from 'node:path';
import {readFileSync,writeFileSync} from 'node:fs';
export async function ux02bFixture(t){
  const s=await ux02aFixture(t);
  // A synthetic backup is the only reuse source; no user's asset is read.
  const backup=join(s.root,'synthetic-source');createBackup({root:s.root,projectId:s.short.projectId,destination:backup});
  const qualification=join(s.root,'synthetic-qualification.json');writeFileSync(qualification,JSON.stringify({synthetic:true,noRealProviderCall:true}));
  const source=loadReuseSource({backup,backupManifestHash:hash(readFileSync(join(backup,'manifest.json'))),qualification,qualificationHash:hash(readFileSync(qualification)),permission:'仅隔离合成素材工程验收',kind:'video',revisionId:s.short.videos[0].revisionId});
  for(const w of [s.short,s.serial]){
    const command=(type,payload,expectedVersion=null)=>({projectId:w.projectId,commandId:newId(),type,expectedVersion,payload});
    const q=(type,args={})=>s.core.query({projectId:w.projectId,type,...args});
    const decide=async(action,objectId,revisionId)=>{const c=command(action,{branchId:w.branch,objectId,revisionId,expectedSelection:q('branchObject',{branchId:w.branch,objectId}).selectionVersion,reason:'UX02b 合成fixture明确决定',baseline:'retain'});s.core.execute({...c,approvalToken:await s.core.confirmReview(c,w.session)});};
    const adopt=async(objectId,revisionId)=>{await decide('approveRevision',objectId,revisionId);await decide('adoptRevision',objectId,revisionId);};
    await adopt(w.appearance.objectId,w.appearance.revisionId);
    const produce=async kind=>{
      const config=kind==='image'?fakeImageConfig:fakeVideoConfig,materialsFn=kind==='image'?imageMaterials:videoMaterials,executor=(kind==='image'?imageExecutor:videoExecutor)(config);
      const req=w.body.requirements.find(r=>r.medium===kind),batch=s.core.executeHumanRevision(command(kind==='image'?'createImageBatch':'createVideoBatch',{branchId:w.branch,planId:w.current.objectId,revisionId:w.current.revisionId,requirementIds:[req.requirementId],config:structuredClone(config)}),w.session),objectId=batch.targets[0].objectId;
      const ctl=(type,payload)=>s.core.controlHost([{actorId:s.members[0].actorId,actions:['contract','override','authorize','revoke']}]).execute(command(type,payload,q('projectControl').version),w.session);
      const materials=materialsFn(s.core,w.projectId,objectId),scope={branchId:w.branch,documentIds:[objectId],responsibility:kind};
      ctl('setUserOverride',{text:'UX02b 只允许所选准确合成需求',scope,mode:'delegate',rule:{...scope,materials,actions:['readContext','candidateResult','submitCandidate','execute'],maxIterations:1},expiresAt:null,supersedes:[],startRevisionId:q('branchObject',{branchId:w.branch,objectId}).head});
      const grant=ctl('authorizeProduction',{text:'仅本机fake一次，不访问真实供应商',scope,materials,executor,controlHashes:[{documentId:objectId,controlHash:q('effectiveControl',{branchId:w.branch,documentId:objectId,responsibility:kind}).controlHash}],expiresAt:Date.now()+3600000,limits:{maxCalls:1,maxConcurrent:1,maxInputBytes:2097152,maxOutputBytes:16384,maxAmount:null},derivation:'none'});
      const run=(kind==='image'?prepareImageRun:prepareVideoRun)({core:s.core,projectId:w.projectId,objectId,authorizationId:grant.id});
      const done=await(kind==='image'?runImageStep:runVideoStep)({core:s.core,projectId:w.projectId,workId:run.workId,policy:{authorizationId:grant.id,responsibility:kind,executor},executor:(kind==='image'?fakeImageProvider:fakeVideoProvider)(join(s.root,'ux02b-'+newId()+'.sqlite')),workerId:'ux02b-fixture'});
      if(!done.received?.revisionId)throw Error('Synthetic production failed '+JSON.stringify(done));return {...done.received,objectId};
    };
    const generatedImage=await produce('image'),generatedVideo=await produce('video');
    const videoReq=w.body.requirements.find(r=>r.medium==='video');
    const reused=s.core.receiveReusedMedia(command('receiveReusedMedia',{branchId:w.branch,planId:w.current.objectId,planRevisionId:w.current.revisionId,requirementId:videoReq.requirementId,objectId:null,expectedHead:null,originHash:source.originHash,usage:'UX02b 准确需求的合成复用',timing:null}),w.session,source);
    await decide('approveRevision',generatedImage.objectId,generatedImage.revisionId);await decide('rejectRevision',w.pendingImage.objectId,w.pendingImage.revisionId);
    const extra=await produce('image');
    await adopt(extra.objectId,extra.revisionId);
    const standalonePlan=s.core.executeHumanRevision(command('createAVPlan',{name:'独立声音方案',branchId:w.branch,episodeId:w.episode?.objectId??null,shotIds:w.shots.map(x=>x.objectId)}),w.session);
    const standaloneBody=structuredClone(w.body),standaloneRequirement={requirementId:newId(),targetType:'cue',targetId:w.independent.cueId,medium:'audio',description:'未关联镜头的独立音乐需求',references:[]};standaloneBody.requirements=[standaloneRequirement];
    const standaloneRevision=s.core.executeHumanRevision(command('saveAVRevision',{branchId:w.branch,objectId:standalonePlan.objectId,expectedHead:null,proposal:standaloneBody}),w.session);await adopt(standalonePlan.objectId,standaloneRevision.revisionId);
    await adopt(w.appearance.objectId,w.changed.revisionId);
    // Deliberately duplicate names, never identities or selections.
    for(const objectId of [generatedImage.objectId,w.currentImage.objectId,extra.objectId])s.core.execute({...command('renameObject',{objectId,name:'同名画面'}),expectedVersion:q('object',{objectId}).version});
    Object.assign(w,{generatedImage,generatedVideo,reused,extra,decide,adopt,command,standalonePlan,standaloneRevision,standaloneRequirement});
  }
  return {...s,reuseSource:source};
}
