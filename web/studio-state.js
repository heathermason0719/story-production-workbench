import {readLocation,locationURL} from './navigation-state.js';

export const panels=[['overview','📊','概览'],['creative','💡','创意与资料'],['outline','🌍','设定与总纲'],['episodes','📋','分集大纲'],['script','📝','剧本'],['production','🎬','影视制作'],['materials','🗂','素材'],['screening','▶','看片']];
const invalid=()=>{throw Object.assign(Error('NAV_INVALID_LOCATION'),{code:'NAV_INVALID_LOCATION'});};
export function readStudioLocation(search='') {
  const p=new URLSearchParams(search),panel=p.get('panel')??'overview';
  if(p.getAll('panel').length>1||!panels.some(([id])=>id===panel))invalid();
  for(const key of p.keys())if(!['project','episode','object','document','revision','direction','panel','route','map'].includes(key))invalid();
  const {projectId,episode,objectId,revisionId,directionId}=readLocation(search,'/');
  const routeId=p.get('route'),mapView=p.get('map');if(p.getAll('route').length>1||p.getAll('map').length>1||routeId&&(!projectId||! /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(routeId))||mapView&&!['overview','history','read'].includes(mapView))invalid();
  return {projectId,episode,objectId,revisionId,directionId,panel,...(routeId?{routeId}:{}),...(mapView?{mapView}:{})};
}
// A map visit isn't a new editing position. Resolve an ordinary writing return
// through the current story choice, while explicit reading URLs remain exact.
export function resumeLocation(p){
  if(['production','materials','screening'].includes(p.panel))return {...p};
  const {revisionId,directionId,mapView,...location}=p;
  return location;
}
export function rememberPlace(preferences,p){
  if(!p.projectId||!p.routeId||(!p.objectId&&!['production','materials','screening'].includes(p.panel)))return;
  const other=(preferences.places??[]).filter(q=>q.projectId!==p.projectId||q.routeId!==p.routeId);
  preferences.places=[resumeLocation(p),...other].slice(0,60);
}
// Optional per-member filing hints only. The existing Document retains its
// purpose and identity even when the local layout preferences are cleared.
export const filmSectionKey=(projectId,objectId)=>'film-section/'+projectId+'/'+objectId;
export function filmPlace(preferences,projectId,routeId){
  return preferences?.places?.find(q=>q.projectId===projectId&&(!routeId||q.routeId===routeId))??null;
}
export function studioURL(value) {
  const url=new URL(locationURL({...value,path:'/'}),'http://localhost');
  url.searchParams.set('panel',value.panel??'overview');readStudioLocation(url.search);
  if(value.routeId)url.searchParams.set('route',value.routeId);if(value.mapView)url.searchParams.set('map',value.mapView);readStudioLocation(url.search);
  return '/studio'+url.search;
}
export function createStudioState(read,onChange=()=>{}) {
  let epoch=0,current={status:'idle',position:{},view:null,error:null};
  const publish=value=>{current=value;onChange(value);};
  return {get current(){return current;},async navigate(position){
    const ticket=++epoch,previous=current.view?.position.projectId===position.projectId?current.view:null;publish({status:'loading',position,view:previous,error:null});
    try {const view=await read(position);if(ticket===epoch)publish({status:'ready',position:view.position,view,error:null});}
    catch(error){if(ticket===epoch)publish({status:'error',position,view:previous,error});}
  },clear(){epoch++;publish({status:'idle',position:{},view:null,error:null});}};
}
// Every route change enters here before changing the URL or replacing content.
// A slower earlier flush cannot win over the user's latest navigation intent.
export function createStudioTransition(beforeLeave,onBlocked=()=>{}){
  let epoch=0;
  return {get sequence(){return epoch;},invalidate(){epoch++;},async run(commit){const ticket=++epoch;
    try{await beforeLeave();}catch(error){if(ticket===epoch)onBlocked(error);return false;}
    if(ticket!==epoch)return false;return commit();
  }};
}
const defaults={theme:'light',treeWidth:240,agentWidth:400,treeHidden:true,agentHidden:true,drawerOpen:false,last:null};
function clean(value={}) {
  const p={...defaults};p.theme=value.theme==='dark'?'dark':'light';
  for(const [key,min,max] of [['treeWidth',120,600],['agentWidth',240,800]])if(Number.isFinite(value[key])&&value[key]>=min&&value[key]<=max)p[key]=value[key];
  for(const key of ['treeHidden','agentHidden','drawerOpen'])if(typeof value[key]==='boolean')p[key]=value[key];
  if(value.last?.projectId)try{p.last=readStudioLocation(studioURL(value.last).split('?')[1]);}catch{/* Discard malformed identifiers, never recover body text. */}
  if(Array.isArray(value.places)){
    for(const row of value.places.slice(0,60).reverse())try{
      rememberPlace(p,readStudioLocation(studioURL(row).split('?')[1]));
    }catch{/* A stale place never grants access and cannot hide the other films. */}
  }
  return p;
}
export function readPreferences(storage,actorId) {try{return clean(JSON.parse(storage.getItem('studio:v1:'+actorId)??'{}'));}catch{return {...defaults};}}
export function writePreferences(storage,actorId,value) {try{storage.setItem('studio:v1:'+actorId,JSON.stringify(clean(value)));}catch{/* Layout preferences are optional. */}}

export function groupCreationDocuments(rows,plans=[]) {
 const processIds=new Set(),primaryIds=new Set();for(const plan of plans)for(const t of plan.targets??[])((t.operation||t.role==='draft')&&!t.output&&t.binding?.origin!=='human'&&!(plan.bindings??[]).some(b=>b.objectId===t.objectId&&b.origin==='human')?processIds:primaryIds).add(t.objectId);
 return {main:rows.filter(d=>!processIds.has(d.objectId)||primaryIds.has(d.objectId)),process:rows.filter(d=>processIds.has(d.objectId)&&!primaryIds.has(d.objectId))};
}

// A poll exists only while its owner has an unfinished job. The next delay
// starts after the read settles, so a slow host cannot build up a queue.
export function createWorkPoll({needed,read,delay,page=globalThis.document,clock=globalThis}){
  let timer=null,watching=false,reading=false,epoch=0,failures=0;
  function unschedule(){
    if(timer!==null)clock.clearTimeout(timer);
    timer=null;
  }
  function stop(){
    unschedule();
    if(watching)page?.removeEventListener?.('visibilitychange',visibility);
    watching=false;reading=false;epoch++;failures=0;
  }
  function visibility(){
    unschedule();
    sync(true);
  }
  function sync(immediate=false){
    if(!needed()){stop();return;}
    if(!watching){
      watching=true;
      page?.addEventListener?.('visibilitychange',visibility);
    }
    if(page?.hidden||reading||timer!==null)return;
    const ticket=epoch;
    timer=clock.setTimeout(async()=>{
      if(ticket!==epoch)return;
      timer=null;
      if(!needed()){stop();return;}
      if(page?.hidden)return;
      reading=true;
      try{await read();if(ticket===epoch)failures=0;}
      catch{if(ticket===epoch)failures=Math.min(failures+1,4);}
      finally{if(ticket===epoch){reading=false;sync();}}
    },immediate?0:Math.min(delay*2**failures,30000));
  }
  return {sync,stop};
}

// A cancelled or uncertain call may still produce a late receipt. Watch the
// original attempt briefly, without retrying any command or reviving old work.
export function followCreation(){
  let grace=new Map();
  return plans=>{
    const next=new Map();let running=false;
    for(const plan of plans){
      if(!plan||plan.result||plan.delivery?.phase==='complete')continue;
      if(plan.delivery?.phase==='running')running=true;
      for(const execution of plan.executions??[])for(const item of execution.run?.workItems??[]){
        const attempt=item.attempts?.at(-1),runtime=attempt?.runtime;
        if(!runtime||runtime.delivery)continue;
        if(['running','submitted'].includes(runtime.status))running=true;
        if(['unknown','cancel_requested'].includes(runtime.status)){
          const left=grace.get(attempt.attemptId)??5;
          next.set(attempt.attemptId,Math.max(0,left-1));
          if(left>0)running=true;
        }
      }
    }
    grace=next;
    return running;
  };
}

// The host checks access on every protected action. Refresh the shell's
// session on return or renewed activity, without a permanent heartbeat.
export function watchSession({check,page=document,win=window,now=Date.now}){
  let last=now(),pending=false;
  async function run(returning){
    if(page.hidden||pending||now()-last<(returning?1000:30000))return;
    last=now();pending=true;
    try{await check();}finally{pending=false;}
  }
  const wake=()=>run(true),input=()=>run(false);
  const bindings=[[page,'visibilitychange',wake],[win,'focus',wake],[win,'pageshow',wake],
    [page,'pointerdown',input],[page,'keydown',input]];
  // Capturing focus on window would also count every field focus as an app return.
  for(const [target,event,listener]of bindings)target.addEventListener(event,listener,{capture:listener===input});
  return ()=>{for(const [target,event,listener]of bindings)target.removeEventListener(event,listener,{capture:listener===input});};
}
