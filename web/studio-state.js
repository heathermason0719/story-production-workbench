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
  return p;
}
export function readPreferences(storage,actorId) {try{return clean(JSON.parse(storage.getItem('studio:v1:'+actorId)??'{}'));}catch{return {...defaults};}}
export function writePreferences(storage,actorId,value) {try{storage.setItem('studio:v1:'+actorId,JSON.stringify(clean(value)));}catch{/* Layout preferences are optional. */}}

export function groupCreationDocuments(rows,plans=[]) {
 const processIds=new Set(),primaryIds=new Set();for(const plan of plans)for(const t of plan.targets??[])((t.operation||t.role==='draft')&&!t.output&&t.binding?.origin!=='human'&&!(plan.bindings??[]).some(b=>b.objectId===t.objectId&&b.origin==='human')?processIds:primaryIds).add(t.objectId);
 return {main:rows.filter(d=>!processIds.has(d.objectId)||primaryIds.has(d.objectId)),process:rows.filter(d=>processIds.has(d.objectId)&&!primaryIds.has(d.objectId))};
}
