import {keys,id,fail} from './contracts.mjs';

// Existing registered targets remain distinct, even when bytes or names match.
// This is an observation of Core facts, never a candidate or review store.
export function workspaceMaterials(core) {
  const registrations=e=>{
    const q=(type,args={})=>core.query({projectId:e.projectId,type,...args});
    return [
      ...[['imageBatches','image','/images'],['videoBatches','video','/videos'],['audioBatches','audio','/audio']].flatMap(([type,kind,path])=>
        q(type,{branchId:e.branchId}).flatMap(b=>b.targets.map(t=>({t,basis:t.request,kind,path,source:'generated'})))),
      ...[['localImageTargets','image','/images'],['localAudioTargets','audio','/audio'],['reusedMediaTargets',null,'/reuse']].flatMap(([type,kind,path])=>
        q(type,{branchId:e.branchId}).map(t=>({t,basis:t.basis,kind:kind??t.basis.requirement.medium,path,source:path==='/reuse'?'reuse':'local'})))
    ];
  };
  function state(p,e) {
    keys(p,['projectId','planId','planRevisionId','requirementId'],['projectId','planId','planRevisionId','requirementId']);
    if(p.projectId!==e.projectId)fail('PROJECT_NOT_ALLOWED');
    for(const k of ['planId','planRevisionId','requirementId'])id(p[k]);
    const q=(type,args={})=>core.query({projectId:e.projectId,type,...args});
    const plan=q('avPlan',{branchId:e.branchId,objectId:p.planId}),version=plan.versions.find(v=>v.revisionId===p.planRevisionId);
    if(!version)fail('NAV_REVISION_MISMATCH');
    const requirement=version.proposal.requirements.find(r=>r.requirementId===p.requirementId);
    if(!requirement)fail('MEDIA_REQUIREMENT_SCOPE');
    const matches=registrations(e).filter(({basis:b})=>b.planId===p.planId&&b.requirement.requirementId===requirement.requirementId&&b.requirement.targetId===requirement.targetId&&b.requirement.targetType===requirement.targetType&&b.requirement.medium===requirement.medium);
    const catalogs=new Map(),edits=q('editPlans',{branchId:e.branchId});
    const candidates=matches.flatMap(({t,basis,kind,path,source})=>{
      if(!catalogs.has(basis.planRevisionId))catalogs.set(basis.planRevisionId,q('editMaterials',{branchId:e.branchId,planId:p.planId,planRevisionId:basis.planRevisionId}));
      const history=q('reviewHistory',{branchId:e.branchId,objectId:t.objectId}),object=q('object',{objectId:t.objectId});
      return t.candidates.filter(c=>c.revisionId).map(c=>{
        const material=catalogs.get(basis.planRevisionId).find(m=>m.reference.objectId===t.objectId&&m.revisionId===c.revisionId);
        const revision=q('revision',{revisionId:c.revisionId}),decisions=history.filter(d=>d.revisionId===c.revisionId);
        const latest=decisions.filter(d=>['approveRevision','rejectRevision'].includes(d.action)).at(-1);
        return {objectId:t.objectId,revisionId:c.revisionId,name:object.name,kind,path,source,basis,origin:c.origin??null,manifest:material?.manifest??c.manifest??JSON.parse(revision.content.text),
          contentHash:revision.contentHash,parents:revision.parentRevisionIds,inputs:revision.inputs,author:revision.author,
          exactPlan:basis.planRevisionId===p.planRevisionId,state:t.state,
          adopted:t.state.selection===c.revisionId,review:latest?.action==='rejectRevision'?'rejected':latest?'approved':'pending',
          readable:material?.readable??false,issues:material?.issues??[{code:'MEDIA_RECORD_UNREADABLE'}],decisions,
          usedBy:edits.flatMap(edit=>edit.versions.filter(v=>[...v.proposal.clips,...v.proposal.sounds].some(x=>x.material?.objectId===t.objectId&&x.material?.revisionId===c.revisionId)).map(v=>({objectId:edit.objectId,revisionId:v.revisionId,name:edit.name,adopted:edit.state.selection===v.revisionId})))
        };
      });
    });
    const target=requirement.targetType==='shot'?version.proposal.shots.find(s=>s.shotId===requirement.targetId):version.proposal.cues.find(c=>c.cueId===requirement.targetId);
    return {schema:'workspace-materials/v1',plan:{objectId:plan.objectId,name:plan.name,revisionId:p.planRevisionId,episodeId:plan.episodeId,state:plan.state},
      requirement,target,candidates,actions:[...e.actions],targets:matches.filter(x=>x.basis.planRevisionId===p.planRevisionId).map(({t,path,source})=>({objectId:t.objectId,path,source,initialRevisionId:t.initialRevisionId??null}))};
  }
  return {api(path,p,e){
    if(path==='/api/material-state')return state(p,e);
    if(path==='/api/material-review-result'){
      keys(p,['projectId','commandId','objectId','revisionId'],['projectId','commandId','objectId','revisionId']);for(const k of ['commandId','objectId','revisionId'])id(p[k]);
      if(p.projectId!==e.projectId)fail('PROJECT_NOT_ALLOWED');
      if(!registrations(e).some(x=>x.t.objectId===p.objectId&&x.t.candidates.some(c=>c.revisionId===p.revisionId)))fail('MEDIA_REQUIREMENT_SCOPE');
      let after=0;
      for(;;){const events=core.query({projectId:e.projectId,type:'events',after,limit:200}),event=events.find(x=>x.commandId===p.commandId);
        if(event){const decision=core.query({projectId:e.projectId,type:'reviewHistory',branchId:e.branchId,objectId:p.objectId}).find(d=>d.decisionId===event.result.decisionId&&d.revisionId===p.revisionId&&d.actorId===e.actorId);
          if(!decision)fail('ACTION_NOT_ALLOWED');return {applied:true,action:decision.action,decisionId:decision.decisionId};}
        if(events.length<200)return {applied:false};after=events.at(-1).sequence;
      }
    }
    if(path!=='/api/material-bytes')fail('NOT_FOUND');
    keys(p,['projectId','planId','planRevisionId','requirementId','objectId','revisionId'],['projectId','planId','planRevisionId','requirementId','objectId','revisionId']);id(p.objectId);id(p.revisionId);
    const {objectId,revisionId,...scope}=p,value=state(scope,e),c=value.candidates.find(c=>c.objectId===objectId&&c.revisionId===revisionId);
    if(!c)fail('MEDIA_REQUIREMENT_SCOPE');if(!c.readable)fail('MEDIA_NOT_READABLE',{issues:c.issues});
    const type=c.source==='reuse'?'reusedMediaBytes':c.source==='local'?(c.kind==='image'?'localImageBytes':'localAudioBytes'):({image:'imageBytes',video:'videoBytes',audio:'audioBytes'})[c.kind];
    const args=c.source==='generated'?{attemptId:c.manifest.requestId}:{objectId,revisionId};
    return core.query({projectId:e.projectId,type,...args});
  }};
}
