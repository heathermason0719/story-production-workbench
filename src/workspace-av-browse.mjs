import { keys, id, fail } from './contracts.mjs';

// A read-time projection of existing AV, reception, review and EditPlan facts.
// No browser-supplied identity, executor, branch, path or write capability.
export function browseAV(core, p, e) {
  keys(p, ['projectId','objectId','revisionId'], ['projectId','objectId','revisionId']);
  if(p.projectId!==e.projectId)fail('PROJECT_NOT_ALLOWED');
  id(p.objectId);id(p.revisionId);
  const q=(type,args={})=>core.query({projectId:e.projectId,type,...args});
  const plan=q('avPlan',{branchId:e.branchId,objectId:p.objectId});
  const version=plan.versions.find(v=>v.revisionId===p.revisionId);
  if(!version)fail('NAV_REVISION_MISMATCH');
  const revisions=new Map();
  const catalog=rid=>{
    if(!revisions.has(rid))revisions.set(rid,q('editMaterials',{branchId:e.branchId,planId:p.objectId,planRevisionId:rid}));
    return revisions.get(rid);
  };
  const targets=[];
  for(const [type,path] of [['imageBatches','/images'],['videoBatches','/videos'],['audioBatches','/audio']])
    for(const b of q(type,{branchId:e.branchId}))for(const t of b.targets)targets.push({t,path,basis:t.request});
  for(const [type,path] of [['localImageTargets','/images'],['localAudioTargets','/audio'],['reusedMediaTargets','/reuse']])
    for(const t of q(type,{branchId:e.branchId}))targets.push({t,path,basis:t.basis});
  const requirements=version.proposal.requirements.map(requirement=>{
    const related=targets.filter(({basis:b})=>b.planId===p.objectId&&b.requirement.requirementId===requirement.requirementId&&b.requirement.targetType===requirement.targetType&&b.requirement.targetId===requirement.targetId&&b.requirement.medium===requirement.medium);
    const materials=related.flatMap(({t,path,basis})=>{
      const decisions=new Map();
      for(const d of q('reviewHistory',{branchId:e.branchId,objectId:t.objectId}))if(['approveRevision','rejectRevision'].includes(d.action))decisions.set(d.revisionId,d.action);
      return t.candidates.filter(c=>c.revisionId).map(c=>{
        const m=catalog(basis.planRevisionId).find(m=>m.reference.objectId===t.objectId&&m.revisionId===c.revisionId);
        return {objectId:t.objectId,revisionId:c.revisionId,path,planRevisionId:basis.planRevisionId,
          exactPlan:basis.planRevisionId===p.revisionId,adopted:t.state.selection===c.revisionId,
          review:decisions.get(c.revisionId)==='rejectRevision'?'rejected':decisions.get(c.revisionId)==='approveRevision'?'approved':'pending',
          readable:m?.readable??false,issues:m?.issues??[{code:'MEDIA_RECORD_UNREADABLE'}],
          source:path==='/reuse'?'复用素材':c.manifest?.schema?.startsWith('local-')?'本地接收':'生成接收'};
      });
    });
    return {...requirement,materials,targets:related.filter(x=>x.basis.planRevisionId===p.revisionId).map(({t,path})=>({objectId:t.objectId,path,initialRevisionId:t.initialRevisionId??null})),
      missing:!materials.some(m=>m.exactPlan&&m.readable)};
  });
  const references=[...new Map([...version.proposal.shots.flatMap(s=>s.references),...version.proposal.cues.flatMap(c=>c.voice?[{role:'voice',...c.voice}]:[]),...version.proposal.requirements.flatMap(r=>r.references)].map(r=>[r.revisionId,r])).values()].map(r=>{
    const object=q('object',{objectId:r.objectId}),rev=q('revision',{revisionId:r.revisionId}),state=q('branchObject',{branchId:e.branchId,objectId:r.objectId});
    return {...r,name:object.name,kind:object.kind,parentId:object.parentId,text:rev.content.text,
      adopted:state.selection===r.revisionId,currentSelection:state.selection,head:state.head};
  });
  const sources=plan.sources.filter(s=>version.proposal.shots.some(x=>x.shotId===s.shotId)).map(s=>{
    const object=q('object',{objectId:s.documentId}),revision=q('revision',{revisionId:s.revisionId}),state=q('branchObject',{branchId:e.branchId,objectId:s.documentId});
    return {...s,name:object.name,fullText:revision.content.text,currentSelection:state.selection,head:state.head,currentParentId:object.parentId};
  });
  const edits=q('editPlans',{branchId:e.branchId}).filter(x=>x.planId===p.objectId).flatMap(x=>x.versions.filter(v=>v.proposal.plan.revisionId===p.revisionId).map(v=>({objectId:x.objectId,name:x.name,revisionId:v.revisionId,adopted:x.state.selection===v.revisionId})));
  return {schema:'workspace-av-browse/v1',objectId:p.objectId,revisionId:p.revisionId,proposal:version.proposal,selection:plan.state.selection,head:plan.state.head,sources,references,requirements,edits,actions:[...e.actions]};
}
