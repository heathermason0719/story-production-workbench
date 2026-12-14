import {fail} from './contracts.mjs';
import {composeEdit} from './edit-compose.mjs';
import {cutId} from './shot-take-plan.mjs';

// Keep the actual EditPlan, including any empty sound cues. A work print can
// play a deliberately silent cue. It must never substitute for formal playback.
export function shotScreening(q,e,cut){
  const {objectId,revisionId}=cut;
  const playback=q(e,'editPlayback',{branchId:e.branchId,objectId,revisionId,mode:'preview'});
  const missing=playback.sounds.filter(s=>!s.material).map(s=>s.cueId);
  const sounds=playback.sounds.filter(s=>s.material);
  if(![...playback.clips,...sounds].every(v=>v.readable))fail('SHOT_PREVIEW_UNAVAILABLE');
  const present=item=>({
    ...item,media:{kind:item.media.kind,manifest:{mimeType:item.media.manifest.mimeType,fps:item.media.manifest.fps,sampleRate:item.media.manifest.sampleRate},requirementId:item.media.basis.requirement.requirementId}
  });
  const params=new URLSearchParams({project:e.projectId,episode:playback.proposal.episodeId??'project',object:objectId,revision:revisionId,mode:'preview'});
  // Hold a frame only in this screening. The source clip, the full line and
  // the editable cut keep their real lengths. A hold never passes formal QC.
  const clips=playback.clips.map(present),lines=sounds.map(present);
  let durationTicks=0;
  for(const clip of clips){
    const shift=durationTicks-clip.startTick;
    clip.startTick=durationTicks;
    const end=durationTicks+clip.durationTicks;
    durationTicks=end;
    for(const sound of lines.filter(s=>s.anchorShotId===clip.shotId)){
      sound.startTick+=shift;
      durationTicks=Math.max(durationTicks,sound.startTick+sound.durationTicks);
    }
    if(durationTicks>end){
      clip.holdTicks=durationTicks-end;
      clip.durationTicks+=clip.holdTicks;
    }
  }
  return {mode:'workprint',ready:true,missing,clips,sounds:lines,
    ...cut,durationTicks,plan:playback.proposal.plan,href:'/edit?'+params.toString()};
}

export function assembleShotTake({q,edit},e,take){
  const {request,steps}=take;
  for(const planId of new Set(request.shots.map(s=>s.planId))){
    if(take.cuts.some(c=>c.planId===planId))continue;
    const shots=request.shots.filter(s=>s.planId===planId),shotIds=shots.map(s=>s.shotId);
    const {planRevisionId,contentHash}=shots[0],branchId=e.branchId;
    const plan=q(e,'avPlan',{branchId,objectId:planId}),v=plan.versions.find(v=>v.revisionId===planRevisionId);
    if(!v)fail('MEDIA_REQUIREMENT_SCOPE');
    const {episodeId,cues}=v.proposal;
    const materials=q(e,'editMaterials',{branchId,planId,planRevisionId});
    const exact=steps.filter(s=>shotIds.includes(s.shotId)&&s.medium!=='image');
    for(const s of exact){
      const m=materials.find(m=>m.reference.revisionId===s.revisionId&&m.reference.objectId===s.objectId);
      if(!m?.readable||m.manifest.contentHash!==s.contentHash||m.basis.requirement.requirementId!==s.requirementId)fail('SHOT_PREVIEW_UNAVAILABLE');
    }
    const visuals=exact.filter(s=>s.medium==='video').map(s=>({shotId:s.shotId,kind:'video',materialRevisionId:s.revisionId}));
    const sounds=exact.filter(s=>s.medium==='audio').map(s=>({cueId:s.cueId,materialRevisionId:s.revisionId}));
    const proposal=composeEdit({projectId:e.projectId,episodeId,plan:{objectId:planId,revisionId:planRevisionId,contentHash},shotIds,visuals,materials,sounds,cues});
    if(proposal.clips.some(c=>!c.material))fail('SHOT_PREVIEW_UNAVAILABLE');
    // Dialogue follows the previous line in its shot instead of all starting
    // at time zero. Never trim the actor to fit a short video silently.
    for(const clip of proposal.clips){
      let cursor=clip.startTick;
      for(const sound of proposal.sounds.filter(s=>s.material&&s.anchorShotId===clip.shotId)){
        sound.startTick=Math.max(cursor,sound.startTick);
        cursor=sound.startTick+sound.durationTicks;
      }
    }
    edit(e,'createEditPlan',{name:plan.name.slice(0,200)+' · 试映',branchId,proposal},cutId(take.requestId,planId));
  }
}
