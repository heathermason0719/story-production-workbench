import {ux01Fixture} from './ux01-fixture.mjs';
import {newId} from '../src/core.mjs';
import {hash} from '../src/contracts.mjs';
import {syntheticPNG} from '../src/image-codec.mjs';
import {editTone} from './edit-fixture.mjs';

export async function ux02aFixture(t){
  const s=await ux01Fixture(t);
  for(const work of [s.short,s.serial]){
    const command=(type,payload)=>({projectId:work.projectId,commandId:newId(),type,expectedVersion:null,payload});
    const session=s.core.openReviewSession(work.projectId,s.members[0].actorId);
    const q=(type,args={})=>s.core.query({projectId:work.projectId,type,...args});
    const adopt=async(objectId,revisionId)=>{for(const action of ['approveRevision','adoptRevision']){const c=command(action,{branchId:work.branch,objectId,revisionId,expectedSelection:q('branchObject',{branchId:work.branch,objectId}).selectionVersion,reason:'UX02a 隔离合成资料',baseline:'retain'});const approvalToken=await s.core.confirmReview(c,session);s.core.execute({...c,approvalToken});}};
    const duplicate=s.core.executeHumanRevision(command('createAVReference',{kind:'Character',name:'甲',parentId:null,text:'同名人物乙，身份不同',branchId:work.branch}),session);
    await adopt(duplicate.objectId,duplicate.revisionId);
    const body=structuredClone(work.body);body.shots[0].description='站台等待 · 近景';body.shots[1].description='第二次问候 · 反打';
    body.shots[1].references.push({role:'character',objectId:duplicate.objectId,revisionId:duplicate.revisionId,contentHash:duplicate.contentHash});
    const ambience={cueId:newId(),kind:'ambience',shotIds:body.shots.map(s=>s.shotId),source:null,voice:null,instruction:'站台环境声连续铺开'};
    const independent={cueId:newId(),kind:'music',shotIds:[],source:null,voice:null,instruction:'独立音乐，不归属任何镜头'};
    body.cues.push(ambience,independent);
    const req=(medium,targetType,targetId,description)=>({requirementId:newId(),targetType,targetId,medium,description,references:[]});
    const ambientReq=req('audio','cue',ambience.cueId,'跨镜头站台声音'),missing=req('image','shot',work.shots[1].objectId,'反打画面参考（未接收）');body.requirements.push(ambientReq,missing);
    const current=s.core.executeHumanRevision(command('saveAVRevision',{objectId:work.planObject.objectId,branchId:work.branch,expectedHead:work.planRevision.revisionId,proposal:body}),session);
    await adopt(current.objectId,current.revisionId);
    const source={description:'明确合成测试素材',creator:'隔离fixture',origin:'本机',permission:'仅工程测试'};
    const imageBytes=syntheticPNG(32,32,11),imageReq=body.requirements.find(r=>r.medium==='image');
    const receive=bytes=>s.core.receiveLocalImage(command('receiveLocalImage',{branchId:work.branch,planId:current.objectId,planRevisionId:current.revisionId,requirementId:imageReq.requirementId,objectId:null,expectedHead:null,contentHash:hash(bytes),source}),session,bytes);
    const image=receive(imageBytes);await adopt(image.objectId,image.revisionId);
    const pendingBytes=syntheticPNG(32,32,13);
    const pending=s.core.receiveLocalImage(command('receiveLocalImage',{branchId:work.branch,planId:current.objectId,planRevisionId:current.revisionId,requirementId:imageReq.requirementId,objectId:image.objectId,expectedHead:image.revisionId,contentHash:hash(pendingBytes),source}),session,pendingBytes);
    const audioBytes=editTone(),ambient=s.core.receiveLocalAudio(command('receiveLocalAudio',{branchId:work.branch,planId:current.objectId,planRevisionId:current.revisionId,requirementId:ambientReq.requirementId,objectId:null,expectedHead:null,contentHash:hash(audioBytes),source,timing:{anchorShotId:work.shots[0].objectId,startMs:0,intendedDurationMs:1000}}),session,audioBytes);await adopt(ambient.objectId,ambient.revisionId);
    // A same-name alternate scheme has distinct identity and no materials.
    const alternate=s.core.executeHumanRevision(command('createAVPlan',{name:q('object',{objectId:work.planObject.objectId}).name,branchId:work.branch,episodeId:work.episode?.objectId??null,shotIds:body.shots.map(x=>x.shotId)}),session);
    const altBody=structuredClone(body);altBody.shots[0].description='另一方案：远景等待';
    const altRevision=s.core.executeHumanRevision(command('saveAVRevision',{objectId:alternate.objectId,branchId:work.branch,expectedHead:null,proposal:altBody}),session);
    // New adopted identity must not rewrite exact references in stored schemes.
    const changed=s.core.executeHumanRevision(command('createRevision',{objectId:work.appearance.objectId,branchId:work.branch,expectedHead:work.appearance.revisionId,parentRevisionIds:[work.appearance.revisionId],content:{schema:'text/v1',text:'红衣的后来造型（旧方案仍引用旧版）'},inputs:[]}),session);await adopt(changed.objectId,changed.revisionId);
    Object.assign(work,{current,body,ambience,independent,ambientReq,missing,duplicate,currentImage:image,pendingImage:pending,ambient,alternate,altRevision,changed,session});
  }
  return s;
}
