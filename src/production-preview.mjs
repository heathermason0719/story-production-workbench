import {fail,id,keys} from './contracts.mjs';
import {composeEdit} from './edit-compose.mjs';
import {currentMemberActions} from './workspace-policy.mjs';
import {productionObjectName} from './production.mjs';

export const productionPreviewMethod='assembleProductionPreview';

// This is a candidate preview, not publication or formal adoption. Only a
// completed, exact generated handoff and media pinned by the caller may enter.
export function createProductionPreviewService({core,production,generation}){
 return function assemble(input,e){
  keys(input,['projectId','commandId','generationId','mediaRevisionIds'],['projectId','commandId','generationId','mediaRevisionIds']);
  for(const k of ['projectId','commandId','generationId'])id(input[k]);
  if(input.projectId!==e.projectId||!currentMemberActions(core,e).includes('edit'))fail('ACTION_NOT_ALLOWED');
  const {mediaRevisionIds}=input;
  if(!Array.isArray(mediaRevisionIds)||mediaRevisionIds.length>200||new Set(mediaRevisionIds).size!==mediaRevisionIds.length)fail('INVALID_PREVIEW_MEDIA');
  for(const revisionId of mediaRevisionIds)id(revisionId);
  const g=generation.read(e,input.generationId);
  if(g.status!=='complete')return {status:'blocked',phase:'shot-plan',generationStatus:g.status,...(g.code?{code:g.code}:{})};
  const p=production.invoke('readProduction',{projectId:e.projectId,...g.result},e);
  if(p.generation?.requestId!==input.generationId||p.draft.scenes.length!==1||p.plans.length!==1||p.sources.length!==1)fail('PREVIEW_REQUIRES_ONE_GENERATED_SCENE');
  const [plan]=p.plans;const q=(type,args)=>core.queryForMember({projectId:e.projectId,type,branchId:e.branchId,...args},e.session);
  const all=q('editMaterials',{planId:plan.objectId,planRevisionId:plan.revisionId});
  const materials=mediaRevisionIds.map(revisionId=>all.find(m=>m.reference.revisionId===revisionId));
  if(materials.some(m=>!m))fail('PREVIEW_MEDIA_OUT_OF_SCOPE');
  const {shots,cues,episodeId}=plan.proposal,issues=[],visuals=[],sounds=[];
  function choose(kind,targetId,match){
   const exact=materials.filter(match),readable=exact.filter(m=>m.readable);
   if(readable.length!==1){issues.push({kind,targetId,code:readable.length>1?'AMBIGUOUS_MATERIAL':exact.length?'UNREADABLE_MATERIAL':'MISSING_MATERIAL'});return null;}
   return readable[0];
  }
  for(const {shotId} of shots){
   const m=choose('shot',shotId,m=>['still','video'].includes(m.kind)&&m.basis.requirement.targetType==='shot'&&m.basis.requirement.targetId===shotId);
   if(m)visuals.push({shotId,kind:m.kind,materialRevisionId:m.reference.revisionId});
  }
  for(const {cueId} of cues){
   const m=choose('cue',cueId,m=>m.kind==='audio'&&m.basis.cue.cueId===cueId);
   if(m)sounds.push({cueId,materialRevisionId:m.reference.revisionId});
  }
  if(issues.length)return {status:'blocked',phase:'materials',issues};
  const planRef={objectId:plan.objectId,revisionId:plan.revisionId,contentHash:plan.contentHash};
  const proposal=composeEdit({projectId:e.projectId,episodeId,plan:planRef,shotIds:shots.map(s=>s.shotId),visuals,materials,sounds,cues});
  const last=proposal.clips.at(-1),duration=last.startTick+last.durationTicks,overflow=proposal.sounds.filter(s=>s.startTick+s.durationTicks>duration);
  if(overflow.length)return {status:'blocked',phase:'timing',issues:overflow.map(s=>({kind:'cue',targetId:s.cueId,code:'EDIT_SOUND_OUTSIDE_RANGE'}))};
  const {objectId,revisionId}=core.executeHumanRevision({projectId:e.projectId,commandId:input.commandId,type:'createEditPlan',expectedVersion:null,payload:{name:productionObjectName(p.title,470)+' · 自动装配预览',branchId:e.branchId,proposal}},e.session);
  const playback=q('editPlayback',{objectId,revisionId,mode:'preview'});
  if(!playback.ready)return {status:'blocked',phase:'playback',objectId,revisionId,issues:playback.issues};
  const params=new URLSearchParams({project:e.projectId,episode:episodeId??'project',object:objectId,revision:revisionId,mode:'preview'});
  return {status:'ready',mode:'preview',objectId,revisionId,durationTicks:playback.durationTicks,href:'/edit?'+params.toString()};
 };
}
