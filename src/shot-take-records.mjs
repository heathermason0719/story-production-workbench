import {creatorCommandId} from './controlled-creator.mjs';
import {canonical,fail,id,keys,name} from './contracts.mjs';
import {readContent} from './content-store.mjs';
import {authorizeMemberAction} from './review.mjs';
import {validateReferenceSize} from './shot-visual.mjs';
import {checkTakePlan,stepsOf,takeShot,takeKey,pickId,stopId,cutId,matchesStep,makeImages} from './shot-take-plan.mjs';

const bad=()=>fail('SHOT_TAKE_MISMATCH');
const row=(db,key)=>db.prepare('SELECT * FROM creation_requests WHERE id=?').get(key);
const intent=(db,key)=>{const record=row(db,key);return record?JSON.parse(record.intent):null;};
const owner=(take,branchId,actorId)=>{
  if(!take||take.branch_id!==branchId||take.actor_id!==actorId||JSON.parse(take.intent).schema!=='shot-take/v1')fail('ACTION_NOT_ALLOWED');
};
export const takeSchemas={'shot-take/v1':'recordShotTake','shot-take-stop/v1':'stopShotTake'};
export function validateTakeCommand(c,validateConfig){
  const p=c.payload;
  if(c.type==='stopShotTake'){
    const fields=['branchId','requestId','reason'];keys(p,fields,fields);id(p.branchId);id(p.requestId);name(p.reason);
    if(c.commandId!==stopId(p.requestId))bad();
    return;
  }
  keys(p,['branchId','request'],['branchId','request']);id(p.branchId);
  checkTakePlan(p.request);
  if(c.projectId!==p.request.projectId)bad();
  for(const [medium,v]of Object.entries(p.request.services))validateConfig(medium,v.config);
}
export function checkTakeActive(db,requestId,branchId,actorId){
  const parent=row(db,requestId);
  owner(parent,branchId,actorId);
  if(row(db,stopId(requestId)))fail('MEDIA_REQUEST_STOPPED');
  for(const a of ['edit','controlAgent','executeAgent'])authorizeMemberAction(db,actorId,a);
  if(wasRevoked(db,requestId,actorId))fail('SHOT_TAKE_REVOKED');
  return JSON.parse(parent.intent).request;
}
// A grant interrupted by a revocation is never revived by restoring access.
function wasRevoked(db,requestId,actorId){
  const changes=db.prepare(`SELECT c.payload FROM control_records c JOIN events e ON e.command_id=c.id
    WHERE c.kind='setMemberPermissions' AND e.sequence>(SELECT sequence FROM events WHERE command_id=?)`).all(requestId);
  for(const item of changes){
    const p=JSON.parse(item.payload);
    if(p.actorId===actorId&&['edit','controlAgent','executeAgent'].some(a=>!p.actions.includes(a)))return true;
  }
  return false;
}
export function checkTakeSources(request,proposal,validateImage){
  for(const shot of request.shots){
    const {planId,planRevisionId,shotId,direction,references,firstFrame,lastFrame}=shot;
    const {body,contentHash}=proposal(shot);
    const derived=takeShot(request,{planId,planRevisionId,shotId,direction,references,firstFrame,lastFrame},body,contentHash);
    if(canonical(shot)!==canonical(derived))bad();
    for(const ref of references)validateImage(ref,request.services[makeImages(request)?'image':'video'].config);
    for(const ref of [firstFrame,lastFrame])if(ref)validateImage(ref,request.services.video.config);
  }
}
export function checkPhoto(ref,branchId,config,{photo,candidate}){
  let image;
  if(ref.imageId){
    const record=photo(ref.imageId);
    if(!record||record.kind!=='image'||record.branch_id!==branchId||record.content_hash!==ref.contentHash)fail('SHOT_IMAGE_CHANGED');
    image=JSON.parse(record.payload).image;
  }else{
    const m=candidate(ref);
    if(!m||m.kind!=='still'||m.basis.branchId!==branchId||m.manifest.contentHash!==ref.contentHash)fail('SHOT_IMAGE_CHANGED');
    image=m.manifest;
  }
  validateReferenceSize(config,image);
}
export function executeTakeCommand(db,c,author,checkInputs,checkImage){
  const p=c.payload;
  if(c.type==='stopShotTake'){
    owner(row(db,p.requestId),p.branchId,author.actorId);
    authorizeMemberAction(db,author.actorId,'controlAgent');
    return {schema:'shot-take-stop/v1',...p};
  }
  for(const a of ['edit','controlAgent','executeAgent'])authorizeMemberAction(db,author.actorId,a);
  checkTakeSources(p.request,shot=>{
    checkInputs(shot);
    const body=JSON.parse(readContent(db,shot.contentHash).text);
    return {body,contentHash:shot.contentHash};
  },checkImage);
  return {schema:'shot-take/v1',...p};
}
export function pickedFrame(use,plan,step,requestId){
  if(!use)return null;
  if(use.schema!=='media-use/v1'||use.medium!=='image'||use.requirementId!==step.shot.imageId||
    use.origin!==(plan.pick==='manual'?'human':'automatic')||use.source.requestId!==use.requestId)bad();
  const slot=stepsOf(plan).findIndex((x,i)=>x.medium==='image'&&x.shot.shotId===step.shot.shotId&&
    use.requestId===takeKey(requestId,'step:'+i));
  if(slot<0)bad();
  return {objectId:use.objectId,revisionId:use.revisionId,contentHash:use.source.contentHash};
}
export function assertStep(plan,requestId,childId,op,use){
  const {take}=op,step=stepsOf(plan)[take.slot];
  if(!step||take.id!==requestId||childId!==takeKey(requestId,'step:'+take.slot))bad();
  const selected=step.medium==='video'&&makeImages(plan)?pickedFrame(use,plan,step,requestId):null;
  if(!matchesStep(plan,step,op,selected))bad();
}
export function validateStep(db,op,c,actorId){
  const plan=checkTakeActive(db,op.take.id,c.payload.branchId,actorId);
  const step=stepsOf(plan)[op.take.slot];if(!step)bad();
  assertStep(plan,op.take.id,c.commandId,op,intent(db,pickId(op.take.id,step.shot.shotId)));
}
export function validateTakePick(db,op,c,actorId,basis){
  const plan=checkTakeActive(db,op.take.id,c.payload.branchId,actorId);
  const step=stepsOf(plan)[op.take.slot];
  if(step.medium!=='image'||plan.goal==='images')return;
  if(c.commandId!==pickId(op.take.id,step.shot.shotId)||basis.inputMode?.requestId!==c.payload.requestId||
    c.payload.origin!==(plan.pick==='manual'?'human':'automatic'))fail('SHOT_FRAME_ALREADY_FIXED');
}

// Compact projection for re-opening the workbench. Reading never schedules work.
export function takeProgress(db,requestId){
  const take=row(db,requestId);
  if(!take)return null;
  const p=JSON.parse(take.intent);if(p.schema!=='shot-take/v1')bad();
  const shots=p.request.shots,plans=[...new Set(shots.map(s=>s.planId))];
  const picks=shots.flatMap(s=>{
    const u=intent(db,pickId(requestId,s.shotId));
    return u?[{shotId:s.shotId,requestId:u.requestId,origin:u.origin,objectId:u.objectId,revisionId:u.revisionId,contentHash:u.source.contentHash}]:[];
  });
  const cuts=plans.flatMap(planId=>{
    const event=db.prepare("SELECT result FROM events WHERE command_id=? AND type='createEditPlan'").get(cutId(requestId,planId));
    if(!event)return [];
    const {objectId,revisionId}=JSON.parse(event.result);
    return [{planId,objectId,revisionId}];
  });
  const dispatch=db.prepare('SELECT status,attempt_id,diagnostic FROM execution_dispatches WHERE authorization_id=?');
  const byMedium={},exists=db.prepare('SELECT 1 FROM creation_requests WHERE id=?');
  const steps=stepsOf(p.request).map((step,slot)=>{
    const childId=takeKey(requestId,'step:'+slot),medium=step.medium;
    const base={slot,requestId:childId,medium,shotId:step.shot.shotId,requirementId:step.requirementId};
    if(!exists.get(childId))return {...base,status:'waiting'};
    const auth=creatorCommandId(childId,'media:authorization'),d=dispatch.get(auth);
    // Each slot has one deterministic, single-target child and one allowance.
    // No scanning or re-decoding every other movie in the project on refresh.
    byMedium[medium]??=db.prepare(`SELECT t.object_id,c.revision_id,c.payload FROM ${medium}_targets t
      LEFT JOIN agent_candidates c ON c.object_id=t.object_id AND c.revision_id IS NOT NULL WHERE t.batch_id=?`);
    const t=byMedium[medium].get(creatorCommandId(childId,'media:batch'));
    const candidate=t?.revision_id?JSON.parse(t.payload):null;
    const accepted=candidate?.status==='accepted'&&d?.status==='succeeded';
    const manifest=accepted?JSON.parse(candidate.output.text):null;
    const auto=medium!=='image'||p.request.goal!=='images'&&p.request.pick==='automatic'&&step.index===0;
    const used=accepted&&auto&&intent(db,medium==='image'?pickId(requestId,step.shot.shotId):creatorCommandId(childId,'media:automatic:'+t.object_id));
    const state=accepted?auto&&!used?'selecting':'complete':d?.status==='succeeded'?'conflict':d?.status??'pending';
    return {...base,status:state,diagnostic:d?.diagnostic??null,attemptId:d?.attempt_id??null,objectId:t?.object_id??null,
      ...(accepted?{revisionId:t.revision_id,contentHash:manifest.contentHash}:{}),...(step.cueId?{cueId:step.cueId}:{})};
  });
  const unfinished=steps.some(s=>s.status!=='complete')||p.request.goal==='preview'&&cuts.length<plans.length;
  return {requestId,actorId:take.actor_id,branchId:take.branch_id,request:p.request,picks,cuts,steps,
    revoked:unfinished&&wasRevoked(db,requestId,take.actor_id),stopped:!!exists.get(stopId(requestId))};
}
