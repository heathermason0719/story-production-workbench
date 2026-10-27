import {createMaterialReader} from './material-reader.mjs';
import {keys,id,fail} from './contracts.mjs';

// Existing registered targets remain distinct, even when bytes or names match.
// This is an observation of Core facts, never a candidate or review store.
export function workspaceMaterials(core,{reader=createMaterialReader(core)}={}) {
  const pathFor=m=>m.source==='reuse'?'/reuse':({image:'/images',video:'/videos',audio:'/audio'})[m.medium];
  function state(p,e) {
    keys(p,['projectId','planId','planRevisionId','requirementId'],['projectId','planId','planRevisionId','requirementId']);
    if(p.projectId!==e.projectId)fail('PROJECT_NOT_ALLOWED');
    for(const k of ['planId','planRevisionId','requirementId'])id(p[k]);
    const q=(type,args={})=>core.query({projectId:e.projectId,type,...args});
    const plan=q('avPlan',{branchId:e.branchId,objectId:p.planId}),version=plan.versions.find(v=>v.revisionId===p.planRevisionId);
    if(!version)fail('NAV_REVISION_MISMATCH');
    const requirement=version.proposal.requirements.find(r=>r.requirementId===p.requirementId);
    if(!requirement)fail('MEDIA_REQUIREMENT_SCOPE');
    const materials=reader.requirement(e,{planId:p.planId,planRevisionId:p.planRevisionId,requirement}),matches=materials.targets;
    const candidates=materials.candidates.map(c=>({...c,kind:c.medium,path:pathFor(c)}));
    const target=requirement.targetType==='shot'?version.proposal.shots.find(s=>s.shotId===requirement.targetId):version.proposal.cues.find(c=>c.cueId===requirement.targetId);
    return {schema:'workspace-materials/v1',plan:{objectId:plan.objectId,name:plan.name,revisionId:p.planRevisionId,episodeId:plan.episodeId,state:plan.state},
      requirement,target,candidates,actions:[...e.actions],targets:matches.map(t=>({objectId:t.objectId,path:pathFor(t),source:t.source,initialRevisionId:t.initialRevisionId??null}))};
  }
  return {api(path,p,e,reviewOutcome){
    if(path==='/api/material-state')return state(p,e);
    if(path==='/api/material-review-result'){
      keys(p,['projectId','commandId','objectId','revisionId'],['projectId','commandId','objectId','revisionId']);for(const k of ['commandId','objectId','revisionId'])id(p[k]);
      if(p.projectId!==e.projectId)fail('PROJECT_NOT_ALLOWED');
      if(!reader.registrations(e).some(x=>x.objectId===p.objectId&&x.candidates.some(c=>c.revisionId===p.revisionId)))fail('MEDIA_REQUIREMENT_SCOPE');
      if(typeof reviewOutcome!=='function')fail('REVIEW_APPLICATION_REQUIRED');
      return reviewOutcome(p);
    }
    if(path!=='/api/material-bytes')fail('NOT_FOUND');
    keys(p,['projectId','planId','planRevisionId','requirementId','objectId','revisionId'],['projectId','planId','planRevisionId','requirementId','objectId','revisionId']);id(p.objectId);id(p.revisionId);
    const {objectId,revisionId,...scope}=p,value=state(scope,e),c=value.candidates.find(c=>c.objectId===objectId&&c.revisionId===revisionId);
    if(!c)fail('MEDIA_REQUIREMENT_SCOPE');if(!c.readable)fail('MEDIA_NOT_READABLE',{issues:c.issues});
    return reader.bytes(e,{objectId,revisionId,contentHash:c.contentHash});
  }};
}
