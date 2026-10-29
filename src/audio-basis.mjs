import {requireMediaInputs} from './media-input.mjs';
import { keys,id,fail,canonical } from './contracts.mjs';
import { inputStatus,state } from './revisions.mjs';
const exact=(x,f)=>keys(x,f,f,'INVALID_AUDIO_REQUEST');
export function validateAudioTiming(t){
 exact(t,['anchorShotId','startMs','intendedDurationMs']);id(t.anchorShotId);
 if(!Number.isSafeInteger(t.startMs)||t.startMs<0||t.startMs>3600000||!Number.isSafeInteger(t.intendedDurationMs)||t.intendedDurationMs<1||t.intendedDurationMs>60000)fail('INVALID_AUDIO_TIMING');
}
// Cue identity is the pair (plan Revision, cueId), never text or display number.
// Structural provenance stays pinned; direct dependency diagnostics distinguish
// the actual cue from broader inherited plan-baseline checks.
export function audioBasis({projectId,branchId,planId,planRevisionId},plan,version,requirementId,timing,mode){
 validateAudioTiming(timing);
 const requirement=version.proposal.requirements.find(r=>r.requirementId===requirementId);
 if(!requirement||requirement.medium!=='audio'||requirement.targetType!=='cue')fail('MEDIA_REQUIREMENT_SCOPE');
 const cue=version.proposal.cues.find(c=>c.cueId===requirement.targetId);
 if(!cue||!cue.shotIds.includes(timing.anchorShotId))fail('AUDIO_CUE_SCOPE');
 const speech=['dialogue','narration'].includes(cue.kind);
 if(mode==='speech'?!speech:speech||!['music','effect','ambience'].includes(cue.kind))fail('AUDIO_SOURCE_KIND');
 if(speech&&(!cue.source||!cue.voice))fail('AUDIO_SPEECH_SOURCE_REQUIRED');
 const dependencies=new Map(),add=(r,role)=>{const old=dependencies.get(r.objectId);if(old&&old.revisionId!==r.revisionId)fail('AV_AMBIGUOUS_REFERENCE');dependencies.set(r.objectId,{objectId:r.objectId,revisionId:r.revisionId,contentHash:r.contentHash,role});};
 for(const shotId of cue.shotIds){const src=plan.sources.find(s=>s.shotId===shotId);if(!src)fail('AUDIO_CUE_SCOPE');add({objectId:src.documentId,revisionId:src.revisionId,contentHash:src.contentHash},'script');}
 if(cue.voice)add(cue.voice,'voice');
 for(const r of requirement.references)add(r,r.role);
 const directDependencies=[...dependencies.values()];
 const inputs=[{objectId:planId,revisionId:planRevisionId,role:'audio-plan'},...directDependencies.map(r=>({objectId:r.objectId,revisionId:r.revisionId,role:'audio-source'}))];
 return {projectId,branchId,planId,planRevisionId,requirement,cue,directDependencies,inputs,timing};
}
export function requireCurrentAudioBasis(db,b){if(b.inputMode){requireMediaInputs(db,b);return;}for(const i of b.inputs)if(state(db,b.branchId,i.objectId).selection!==i.revisionId||inputStatus(db,b.branchId,i.revisionId).length)fail('STALE_EXECUTION_INPUT',{objectId:i.objectId});}
export function audioBasisStatus(db,b){if(b.inputMode){let productionBlockers=[];try{requireMediaInputs(db,b);}catch(e){productionBlockers=[{code:e.code}];}return {planBaseline:{revisionId:b.planRevisionId,inputMode:b.inputMode},affected:productionBlockers,productionBlockers};}return {planBaseline:{revisionId:b.planRevisionId,currentSelection:state(db,b.branchId,b.planId).selection},affected:b.directDependencies.filter(i=>state(db,b.branchId,i.objectId).selection!==i.revisionId||inputStatus(db,b.branchId,i.revisionId).length).map(i=>({...i,currentSelection:state(db,b.branchId,i.objectId).selection})),productionBlockers:b.inputs.flatMap(i=>{const direct=state(db,b.branchId,i.objectId).selection!==i.revisionId?[{...i,currentSelection:state(db,b.branchId,i.objectId).selection}]:[];return [...direct,...inputStatus(db,b.branchId,i.revisionId)];})};}
export function audioPlacement(b,media){return {anchorShotId:b.timing.anchorShotId,startMs:b.timing.startMs,endMs:b.timing.startMs+media.durationMs,intendedDurationMs:b.timing.intendedDurationMs,durationDeltaMs:media.durationMs-b.timing.intendedDurationMs,sourceInSample:0,sourceOutSample:media.sampleFrames,timeBase:media.timeBase};}
// Rebuild from immutable backup contents, including original Shot spans and
// exact VoiceProfile references. Never consult the current head or Selection.
export function verifyAudioBasis(rows,b,bytesForHash,mode){
 const bad=()=>fail('AUDIO_RELATION_MISMATCH');
 const plan=rows.revisions.find(r=>r.id===b.planRevisionId&&r.object_id===b.planId),reg=rows.av_documents?.find(r=>r.object_id===b.planId);
 if(!plan||!reg||!rows.branches.some(r=>r.id===b.branchId))bad();
 if(bytesForHash){const proposal=JSON.parse(JSON.parse(bytesForHash(plan.content_hash)).text),sources=JSON.parse(reg.shot_ids).map(shotId=>({shotId,...JSON.parse(rows.shot_sources.find(s=>s.object_id===shotId)?.payload??'null')}));
  const expected=audioBasis({projectId:b.projectId,branchId:b.branchId,planId:b.planId,planRevisionId:b.planRevisionId},{sources},{proposal},b.requirement.requirementId,b.timing,mode);
  for(const key of ['requirement','cue','directDependencies','inputs','timing'])if(canonical(expected[key])!==canonical(b[key]))bad();
 }
 return {plan,reg};
}
