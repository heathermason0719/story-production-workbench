import {canonical,hash,id,keys,fail} from './contracts.mjs';
import {checkTakeInput,checkTakePlan,takeShot,stepsOf,stepInput,needsPick,pickId,stopId,takeKey} from './shot-take-plan.mjs';
import {qwenSpeechProvider,validateQwenSpeechText} from './qwen-speech-contract.mjs';
import {validateVisual} from './shot-visual.mjs';
import {assembleShotTake,shotScreening} from './shot-screening.mjs';

export const shotTakeMethods=['prepareShotTake','startShotTake','readShotTake','listShotTakes','chooseShotFrame','stopShotTake','continueShotTake','readShotScreening'];
const codeOf=error=>/^[A-Z][A-Z0-9_]{1,99}$/.test(error?.code)?error.code:'SHOT_TAKE_FAILED';
const required=(p,fields)=>keys(p,['projectId',...fields],['projectId',...fields],'INVALID_SHOT_TAKE');
const permissions=['edit','controlAgent','executeAgent'];
const failure=['failed','late','conflict','cancelled','cancel_requested'];
const active=['reserved','submitted','pending','selecting'];

// The parent is an immutable direction and budget, not a second job queue.
// Child requests use the existing controlled runner. Only a start, completion,
// explicit pick, reconciliation or authorized host resumption can advance it.
export function createShotTakeService(port){
  const {q,edit,journal,allow,runtimeFor,prepareMedia,startMedia,stopMedia,reconcile,errors}=port;
  const advancing=new Map();
  let closed=false;
  function prepare(e,input){
    checkTakeInput(input);
    if(!input.externalMaterialsAllowed)fail('MEDIA_EXTERNAL_PERMISSION_REQUIRED');
    const versions=new Map();
    const shots=input.shots.map(s=>{
      if(!versions.has(s.planRevisionId)){
        const plan=q(e,'avPlan',{branchId:e.branchId,objectId:s.planId});
        const v=plan.versions.find(v=>v.revisionId===s.planRevisionId);
        if(!v)fail('MEDIA_REQUIREMENT_SCOPE');
        versions.set(s.planRevisionId,{planId:s.planId,proposal:v.proposal,hash:q(e,'revision',{revisionId:v.revisionId}).contentHash});
      }
      const version=versions.get(s.planRevisionId);
      if(version.planId!==s.planId)fail('MEDIA_REQUIREMENT_SCOPE');
      return takeShot(input,s,version.proposal,version.hash);
    });
    const services={},request={schema:'take-plan/v1',projectId:e.projectId,...input,shots,services,inputHash:hash(canonical(input))};
    if(shots.length*input.count>1000)fail('SHOT_TAKE_LIMIT');
    const steps=stepsOf(request);
    request.maxCalls=steps.length;
    for(const medium of new Set(steps.map(s=>s.medium))){
      const configuration=input.services[medium];
      if(!configuration)fail('MEDIA_RUNTIME_NOT_CONFIGURED');
      const resolved=runtimeFor(e).resolve({medium,configuration});
      if(!resolved.available)fail(resolved.reason??'MEDIA_RUNTIME_NOT_CONFIGURED');
      services[medium]={configuration:resolved.configuration,config:resolved.config};
    }
    checkTakePlan(request);
    if(services.audio?.config.provider===qwenSpeechProvider){
      for(const shot of shots){
        const {cues}=versions.get(shot.planRevisionId).proposal;
        for(const voice of shot.voices)validateQwenSpeechText(cues.find(c=>c.cueId===voice.cueId)?.source?.text);
      }
    }
    return {request,preparationHash:hash(canonical(request))};
  }
  function load(e,requestId){
    id(requestId);
    const take=q(e,'shotTake',{requestId});
    if(take&&(take.actorId!==e.actorId||take.branchId!==e.branchId||take.request.projectId!==e.projectId))fail('ACTION_NOT_ALLOWED');
    return take;
  }
  function state(t){
    if(t.stopped)return {status:'stopped'};
    if(t.revoked)return {status:'blocked',reason:'SHOT_TAKE_REVOKED',interrupted:true};
    const failed=t.steps.find(s=>failure.includes(s.status));
    if(failed)return {status:'blocked',reason:failed.diagnostic??'MEDIA_OPERATION_FAILED',current:failed};
    const next=t.steps.find(s=>s.status!=='complete');
    const reason=errors.get(t.requestId)??(next&&errors.get(next.requestId))??(next?.objectId&&errors.get(next.requestId+'/'+next.objectId));
    const disconnected=next&&['reserved','submitted'].includes(next.status)&&
      !port.active(t.request.projectId,next.objectId)&&!port.following(next.requestId,next.objectId);
    if(disconnected&&next.status==='reserved')return {status:'blocked',reason:'SHOT_TAKE_INTERRUPTED',current:next,interrupted:true};
    if(next?.status==='unknown'||disconnected){
      const config=t.request.services[next.medium].config;
      const canQuery=!['openai-images','bailian-qwen-speech'].includes(config.provider);
      return {status:'checking',reason:next.diagnostic,current:next,canQuery,following:port.following(next.requestId,next.objectId)};
    }
    if(reason)return {status:'blocked',reason,current:next};
    if(next&&next.medium!=='image'&&needsPick(t.request)){
      const missing=t.request.shots.find(s=>!t.picks.some(p=>p.shotId===s.shotId));
      if(missing)return {status:t.request.pick==='manual'?'picking':'blocked',shotId:missing.shotId,reason:'SHOT_FRAME_REQUIRED'};
    }
    if(next)return {status:'running',current:next};
    if(t.request.goal==='preview'&&t.cuts.length<new Set(t.request.shots.map(s=>s.planId)).size)return {status:'assembling'};
    return {status:'complete'};
  }
  function view(t){
    const s=state(t);
    return {...t,...s,calls:t.steps.filter(x=>x.attemptId).length,done:t.steps.filter(x=>x.status==='complete').length};
  }
  function startChild(e,t,step){
    const r=t.request,source=stepsOf(r)[step.slot];
    const picked=t.picks.find(p=>p.shotId===step.shotId);
    const selected=picked?{objectId:picked.objectId,revisionId:picked.revisionId,contentHash:picked.contentHash}:null;
    const {visual,...input}=stepInput(r,source,selected);
    const prepared=prepareMedia(e,input,{take:{id:t.requestId,slot:step.slot},visual});
    if(!prepared.ready)fail(prepared.blockers[0].code);
    if(visual)validateVisual(visual,step.medium,prepared.request.config);
    startMedia(e,step.requestId,prepared.request,prepared.preparationHash,true);
  }
  function advance(e,requestId,explicit=false){
    if(closed)return;
    const t=load(e,requestId);
    if(!t||t.stopped||t.revoked)return;
    if(explicit)errors.delete(requestId);
    const s=state(t);
    if(s.status==='checking'){
      if(explicit&&s.canQuery&&!s.following)port.follow(e,s.current.requestId,s.current.objectId);
      return;
    }
    if(['complete','picking'].includes(s.status)||s.status==='blocked'&&!explicit)return;
    allow(e,...permissions);
    if(s.status==='assembling')return assembleShotTake(port,e,t);
    const step=s.current;
    if(!step||failure.includes(step.status))return;
    if(step.status==='waiting')return startChild(e,t,step);
    if(explicit&&['pending','selecting'].includes(step.status)){
      const request=JSON.parse(journal(e,step.requestId).intent.intent).request;
      startMedia(e,step.requestId,request,hash(canonical(request)),true);
    }
  }
  function schedule(e,requestId,explicit=false){
    if(!requestId||closed)return;
    const previous=advancing.get(requestId);
    if(previous){
      // A synchronous selection or resumption can finish while its parent
      // is still in the scheduling microtask. Preserve that wake-up.
      previous.then(()=>schedule(e,requestId,explicit));return;
    }
    const job=Promise.resolve().then(()=>advance(e,requestId,explicit))
      .catch(error=>errors.set(requestId,codeOf(error))).finally(()=>advancing.delete(requestId));
    advancing.set(requestId,job);
  }
  function start(e,p){
    required(p,['commandId','input','preparationHash']);id(p.commandId);allow(e,...permissions);
    let t=load(e,p.commandId);
    if(t){
      if(hash(canonical(t.request))!==p.preparationHash||hash(canonical(p.input))!==t.request.inputHash)fail('IDEMPOTENCY_CONFLICT');
    }else{
      const {request,preparationHash}=prepare(e,p.input);
      if(preparationHash!==p.preparationHash)fail('MEDIA_PREPARATION_CHANGED');
      edit(e,'recordShotTake',{branchId:e.branchId,request},p.commandId);
      t=load(e,p.commandId);
    }
    schedule(e,p.commandId);
    return view(t);
  }
  function choose(e,t,p){
    required(p,['requestId','shotId','revisionId']);id(p.shotId);id(p.revisionId);allow(e,...permissions);
    const old=t.picks.find(x=>x.shotId===p.shotId);
    if(old?.revisionId===p.revisionId)return view(t);
    if(t.revoked)fail('SHOT_TAKE_REVOKED');
    if(old||state(t).status!=='picking'||t.request.pick!=='manual')fail('SHOT_FRAME_ALREADY_FIXED');
    const s=t.steps.find(x=>x.medium==='image'&&x.shotId===p.shotId&&x.status==='complete'&&x.revisionId===p.revisionId);
    if(!s)fail('SHOT_FRAME_REQUIRED');
    edit(e,'recordMediaUse',{branchId:e.branchId,requestId:s.requestId,objectId:s.objectId,revisionId:p.revisionId,
      origin:'human',expectedUseId:null,candidateId:null,authorizationId:null,reason:'选为这一镜的首帧'},pickId(t.requestId,p.shotId));
    schedule(e,t.requestId);
    return view(load(e,t.requestId));
  }
  function stop(e,t,p){
    required(p,['requestId']);allow(e,'edit','controlAgent');
    if(state(t).status==='complete')return view(t);
    const reason='创作者接手，停止后续制作';
    edit(e,'stopShotTake',{branchId:e.branchId,requestId:t.requestId,reason},stopId(t.requestId));
    for(const s of t.steps.filter(s=>[...active,'unknown'].includes(s.status))){
      stopMedia(e,{commandId:takeKey(t.requestId,'stop:'+s.slot),requestId:s.requestId,mode:'takeover',objectIds:null,reason});
    }
    return view(load(e,t.requestId));
  }
  async function invoke(method,p,e){
    if(method==='prepareShotTake'){required(p,['input']);return prepare(e,p.input);}
    if(method==='startShotTake')return start(e,p);
    if(method==='listShotTakes'){
      keys(p,['projectId','planRevisionIds','summary'],['projectId','planRevisionIds'],'INVALID_SHOT_TAKE');
      if(p.summary!==undefined&&typeof p.summary!=='boolean')fail('INVALID_SHOT_TAKE');
      if(!Array.isArray(p.planRevisionIds)||!p.planRevisionIds.length||p.planRevisionIds.length>100)fail('INVALID_SHOT_TAKE');
      p.planRevisionIds.forEach(x=>id(x));
      return q(e,'shotTakes',{branchId:e.branchId}).filter(r=>r.actorId===e.actorId&&r.intent.request.shots.some(s=>p.planRevisionIds.includes(s.planRevisionId)))
        .reverse().map(r=>{
          const t=load(e,r.requestId);
          if(!p.summary)return view(t);
          const {status,following,current,shotId}=state(t),{goal,shots}=t.request;
          const excerpt=text=>Array.from((text??'').trim()).slice(0,24).join('');
          return {requestId:t.requestId,status,following:!!following,shotId:shotId??current?.shotId??null,
            current:current?{medium:current.medium}:null,
            request:{goal,shots:shots.map(s=>({shotId:s.shotId,description:excerpt(s.description),direction:excerpt(s.direction)}))}};
        });
    }
    const t=load(e,p.requestId);
    if(method==='readShotTake'){required(p,['requestId']);return t?view(t):{requestId:p.requestId,status:'absent'};}
    if(!t)fail('MEDIA_REQUEST_NOT_FOUND');
    if(method==='chooseShotFrame')return choose(e,t,p);
    if(method==='stopShotTake')return stop(e,t,p);
    if(method==='readShotScreening'){
      required(p,['requestId','planId']);id(p.planId);
      const cut=t.cuts.find(c=>c.planId===p.planId);
      if(!cut)fail('SHOT_PREVIEW_UNAVAILABLE');
      return shotScreening(q,e,cut);
    }
    if(method==='continueShotTake'){
      required(p,['requestId']);allow(e,...permissions);
      const s=state(t);
      if(s.status==='checking'&&s.canQuery&&!s.following)await reconcile(e,s.current.requestId,s.current.objectId);
      if(!t.stopped)schedule(e,t.requestId,true);
      return view(load(e,t.requestId));
    }
    fail('NOT_FOUND');
  }
  return {invoke,schedule,resume(e){
    for(const r of q(e,'shotTakes',{branchId:e.branchId}))if(r.actorId===e.actorId)schedule(e,r.requestId,true);
  },async close(){closed=true;await Promise.allSettled(advancing.values());}};
}
