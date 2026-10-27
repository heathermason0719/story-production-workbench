import {createMaterialReader} from './material-reader.mjs';
import { keys, id, fail } from './contracts.mjs';

// A read-time projection of existing AV, reception, review and EditPlan facts.
// No browser-supplied identity, executor, branch, path or write capability.
export function browseAV(core, p, e, {reader=createMaterialReader(core)}={}) {
  keys(p, ['projectId','objectId','revisionId'], ['projectId','objectId','revisionId']);
  if(p.projectId!==e.projectId)fail('PROJECT_NOT_ALLOWED');
  id(p.objectId);id(p.revisionId);
  const q=(type,args={})=>core.query({projectId:e.projectId,type,...args});
  const plan=q('avPlan',{branchId:e.branchId,objectId:p.objectId});
  const version=plan.versions.find(v=>v.revisionId===p.revisionId);
  if(!version)fail('NAV_REVISION_MISMATCH');
  const pathFor=m=>m.source==='reuse'?'/reuse':({image:'/images',video:'/videos',audio:'/audio'})[m.medium];
  const requirements=version.proposal.requirements.map(requirement=>{
    const values=reader.requirement(e,{planId:p.objectId,planRevisionId:p.revisionId,requirement});
    const materials=values.candidates.map(c=>({objectId:c.objectId,revisionId:c.revisionId,path:pathFor(c),planRevisionId:c.basis.planRevisionId,exactPlan:c.exactPlan,adopted:c.adopted,review:c.review,readable:c.readable,issues:c.issues,taskSelection:c.taskSelection,source:c.source==='reuse'?'复用素材':c.source==='local'?'本地接收':'生成接收'}));
    return {...requirement,materials,targets:values.targets.map(t=>({objectId:t.objectId,path:pathFor(t),initialRevisionId:t.initialRevisionId??null})),missing:!materials.some(m=>m.exactPlan&&m.readable)};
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
