import {canonical,fail,id,keys,name} from './contracts.mjs';
import {creatorCommandId} from './controlled-creator.mjs';
import {checkImageRef,validateVisual,validateVisualLayout,videoStrategy} from './shot-visual.mjs';

const bad=()=>fail('INVALID_SHOT_TAKE');
const exact=(o,fields)=>keys(o,fields,fields,'INVALID_SHOT_TAKE');
export const takeKey=(requestId,part)=>creatorCommandId(requestId,'take:'+part);
export const pickId=(requestId,shotId)=>takeKey(requestId,'pick:'+shotId);
export const stopId=requestId=>takeKey(requestId,'stop');
export const cutId=(requestId,planId)=>takeKey(requestId,'cut:'+planId);
export const makeImages=r=>r.mode==='generate';
export const makeVideo=r=>r.goal!=='images';
export const needsPick=r=>makeImages(r)&&makeVideo(r);
export function checkTakeInput(p){
  exact(p,['goal','mode','count','pick','speech','shots','services','externalMaterialsAllowed']);
  if(!['images','video','preview'].includes(p.goal)||!['generate','frames','reference','text'].includes(p.mode)||
    !['manual','automatic'].includes(p.pick)||typeof p.externalMaterialsAllowed!=='boolean'||typeof p.speech!=='boolean'||
    p.goal==='images'&&!makeImages(p)||p.speech&&p.goal!=='preview'||!Number.isSafeInteger(p.count)||
    (makeImages(p)?p.count<1||p.count>1000:p.count!==0))bad();
  if(!Array.isArray(p.shots)||!p.shots.length||p.shots.length>100||new Set(p.shots.map(s=>s.shotId)).size!==p.shots.length)bad();
  for(const s of p.shots){
    exact(s,['planId','planRevisionId','shotId','direction','references','firstFrame','lastFrame']);
    for(const k of ['planId','planRevisionId','shotId'])id(s[k]);
    if(typeof s.direction!=='string'||Array.from(s.direction).length>2000||!Array.isArray(s.references)||s.references.length>16)bad();
    if((p.mode==='frames')!==!!s.firstFrame||s.lastFrame&&(!makeVideo(p)||!['frames','generate'].includes(p.mode))||
       p.mode==='reference'&&!s.references.length||!['reference','generate'].includes(p.mode)&&s.references.length)fail('INVALID_SHOT_FRAMES');
    if(s.firstFrame!==null)checkImageRef(s.firstFrame);
    if(s.lastFrame!==null)checkImageRef(s.lastFrame);
    s.references.forEach(checkImageRef);
  }
  keys(p.services,['image','video','audio'],[],'INVALID_SHOT_TAKE');
}

// Resolve the screen positions against the actual saved proposal; no browser
// supplied dialogue, requirement, output ID or plan description is trusted.
export function takeShot(input,s,proposal,contentHash){
  const shot=proposal.shots.find(x=>x.shotId===s.shotId);
  if(!shot)fail('MEDIA_REQUIREMENT_SCOPE');
  const req=(medium,targetId)=>proposal.requirements.find(r=>r.medium===medium&&r.targetId===targetId)??fail('SHOT_REQUIREMENT_MISSING');
  const image=makeImages(input)?req('image',s.shotId):null,video=makeVideo(input)?req('video',s.shotId):null;
  const voices=input.speech?proposal.cues.filter(c=>c.shotIds[0]===s.shotId&&['narration','dialogue'].includes(c.kind)).map(c=>{
    if(!c.voice)fail('MEDIA_VOICE_ASSIGNMENT_REQUIRED');
    return {cueId:c.cueId,requirementId:req('audio',c.cueId).requirementId};
  }):[];
  return {...s,contentHash,description:shot.description,
    imageId:image?.requirementId??null,videoId:video?.requirementId??null,
    imageDirection:image?.description??'',videoDirection:video?.description??'',voices};
}

export function stepsOf(r){
  const steps=[];
  for(const shot of r.shots)for(let i=0;i<r.count;i++)steps.push({medium:'image',shot,index:i,requirementId:shot.imageId});
  if(makeVideo(r))for(const shot of r.shots)steps.push({medium:'video',shot,requirementId:shot.videoId});
  if(r.speech)for(const shot of r.shots)for(const v of shot.voices)steps.push({medium:'audio',shot,...v});
  return steps;
}
export function checkTakePlan(r){
  exact(r,['schema','projectId','goal','mode','count','pick','speech','shots','services','maxCalls','inputHash','externalMaterialsAllowed']);
  if(r.schema!=='take-plan/v1'||r.externalMaterialsAllowed!==true||!Array.isArray(r.shots))bad();
  id(r.projectId);
  const {schema,projectId,maxCalls,inputHash,...input}=r;
  if(typeof inputHash!=='string'||!/^[0-9a-f]{64}$/.test(inputHash))bad();
  const plans=new Map();
  input.shots=r.shots.map(s=>{
    const {contentHash,description,imageId,videoId,imageDirection,videoDirection,voices,...rest}=s;
    if(plans.has(s.planId)&&plans.get(s.planId)!==s.planRevisionId)bad();
    plans.set(s.planId,s.planRevisionId);
    if(!/^[0-9a-f]{64}$/.test(contentHash)||typeof description!=='string'||typeof imageDirection!=='string'||typeof videoDirection!=='string'||!Array.isArray(voices)||voices.length>100)bad();
    if(makeImages(r))id(imageId);else if(imageId!==null)bad();
    if(makeVideo(r))id(videoId);else if(videoId!==null)bad();
    for(const v of voices){exact(v,['cueId','requirementId']);id(v.cueId);id(v.requirementId);}
    return rest;
  });
  checkTakeInput(input);
  if(!Number.isSafeInteger(maxCalls)||maxCalls<1||maxCalls>1000||r.count*r.shots.length>1000||Buffer.byteLength(canonical(r))>131072)fail('SHOT_TAKE_LIMIT');
  const steps=stepsOf(r);
  if(steps.length!==maxCalls)bad();
  const used=[...new Set(steps.map(s=>s.medium))];
  exact(r.services,used);
  for(const medium of used){
    const service=r.services[medium];exact(service,['config','configuration']);
    exact(service.configuration,['profileId','options']);name(service.configuration.profileId);
  }
  // Reject an unsupported photo count, prompt or combination anywhere in
  // the group before allowing the first paid step. A generated first frame
  // has no bytes yet, so check its dimensions again when it is selected.
  for(const step of steps){
    if(step.medium==='audio')continue;
    if(step.medium==='image'&&step.index!==r.count-1)continue;
    validateVisualLayout(visualLayout(r,step),step.medium,r.services[step.medium].config);
  }
}

const references=refs=>refs.map(ref=>({role:'reference_image',ref}));
function visualLayout(r,step,selected){
  const {shot,medium}=step;
  if(medium==='audio')return null;
  const still=medium==='image';
  const descriptions=[shot.description,still?shot.imageDirection:shot.videoDirection,shot.direction.trim()];
  if(still&&r.count>1)descriptions.push('独立构图方案 '+(step.index+1)+' / '+r.count+'。在保留人物、场景和指定镜头语言的前提下，尝试不同的主体位置、前后景关系和画面留白。只出一张完整画面，不要拼图、编号或文字。');
  let images=references(shot.references);
  if(!still&&['generate','frames'].includes(r.mode)){
    const first=shot.firstFrame??selected;
    images=[{role:'first_frame',ref:first}];
    if(shot.lastFrame)images.push({role:'last_frame',ref:shot.lastFrame});
  }
  // Match the order in the actual multimodal message. Only a named portrait
  // or set carries a subject, never an imported filename or a local ID.
  for(const [index,image]of images.entries()){
    const subject=image.role==='reference_image'&&image.ref?.subject;
    if(subject)descriptions.push('图'+(index+1)+'是「'+subject.name+'」的'+
      (subject.kind==='character'?'定妆照，请保持人物的外貌和服装。':'场景图，请保持场景的空间关系和环境特征。'));
  }
  return {prompt:[...new Set(descriptions.filter(Boolean))].join('\n'),images};
}
export function stepInput(r,step,selected){
  const s=step.shot,medium=step.medium,service=r.services[medium],visual=visualLayout(r,step,selected);
  if(visual?.images.some(i=>!i.ref))fail('SHOT_FRAME_REQUIRED');
  const configuration=structuredClone(service.configuration);
  if(visual&&medium==='video'&&service.config.provider==='bailian-wan'){
    const strategy=videoStrategy(visual.images);
    delete configuration.options.strategy;
    if(strategy!=='text-to-video')configuration.options.strategy=strategy;
  }
  const selectionMode=medium==='image'&&(!needsPick(r)||r.pick==='manual'||step.index>0)?'manual':'automatic';
  return {projectId:r.projectId,planId:s.planId,planRevisionId:s.planRevisionId,requirementIds:[step.requirementId],
    medium,configuration,selectionMode,maxCalls:1,maxConcurrent:1,externalMaterialsAllowed:true,
    voiceAssignments:medium==='audio'?[{requirementId:step.requirementId,voice:service.config.parameters.voice}]:[],
    ...(visual?{visual}:{})};
}
export function matchesStep(r,step,req,selected){
  const expected=stepInput(r,step,selected);
  const scope=req.scopes?.[0],service=r.services[step.medium],config=structuredClone(service.config);
  if(config.provider==='bailian-wan'){
    config.strategy=expected.configuration.options.strategy??'text-to-video';
    if(config.adapterVersion==='1')config.parameters.ratio=config.strategy==='text-to-video'?'1:1':'adaptive';
  }
  if(expected.visual)validateVisual(expected.visual,step.medium,config);
  return req.scopes?.length===1&&scope.planId===step.shot.planId&&scope.planRevisionId===step.shot.planRevisionId&&
    scope.contentHash===step.shot.contentHash&&scope.requirementIds.length===1&&scope.requirementIds[0]===step.requirementId&&
    canonical(config)===canonical(req.config)&&['configuration','selectionMode','maxCalls','maxConcurrent','medium','externalMaterialsAllowed','voiceAssignments','visual'].every(k=>canonical(req[k])===canonical(expected[k]));
}
