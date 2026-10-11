// Pure initial assembly shared by the workspace and synthetic evidence.
// Callers explicitly select every Revision; this function never selects media.
export function composeEdit({projectId,episodeId,plan,shotIds,visuals,materials,sounds,cues}){
 const clips=[];let startTick=0;
 for(const shotId of shotIds){
  const choice=visuals.find(v=>v.shotId===shotId),m=materials.find(m=>m.reference.revisionId===choice?.materialRevisionId);
  const kind=choice?.kind??'video',durationTicks=m&&kind==='video'?Math.round(m.sourceLength/m.sourceTimeBase.denominator*1000000):2000000;
  clips.push({shotId,kind,material:m?.reference??null,startTick,durationTicks,sourceIn:0,sourceOut:m?.sourceLength??0});startTick+=durationTicks;
 }
 return {schema:'edit-plan/v1',projectId,episodeId,plan,timeBase:{numerator:1,denominator:1000000},clips,sounds:cues.filter(c=>c.shotIds.some(s=>shotIds.includes(s))).map(c=>{
  const selected=sounds.find(s=>s.cueId===c.cueId),m=materials.find(m=>m.reference.revisionId===selected?.materialRevisionId),anchorShotId=m?.basis.timing.anchorShotId??c.shotIds.find(s=>shotIds.includes(s)),anchor=clips.find(s=>s.shotId===anchorShotId);
  return {cueId:c.cueId,anchorShotId,material:m?.reference??null,startTick:(anchor?.startTick??0)+(m?.basis.timing.startMs??0)*1000,durationTicks:m?Math.round(m.sourceLength/m.sourceTimeBase.denominator*1000000):0,sourceIn:0,sourceOut:m?.sourceLength??0,gain:1};
 })};
}
