import { keys,fail } from './contracts.mjs';
export function workspaceReuse(core,configured=[]){
 return {api:async(path,p,e)=>{
  const q=(type,args={})=>core.query({projectId:e.projectId,type,...args}),sources=[...configured,...core.reuseSources(e.projectId)].filter((s,i,a)=>a.findIndex(x=>x.originHash===s.originHash)===i);
  if(path==='/api/reuse-state'){keys(p,['projectId'],['projectId']);return {branchId:e.branchId,sources:sources.map(s=>({...s})),plans:q('avPlans',{branchId:e.branchId}),targets:q('reusedMediaTargets',{branchId:e.branchId}),actions:e.actions,control:q('projectControl'),runs:q('executionRuns').filter(r=>r.spec.binding.branchId===e.branchId).map(r=>q('executionRun',{runId:r.runId})),externalCallsEnabled:false};}
  if(path==='/api/reuse-bytes'){keys(p,['projectId','objectId','revisionId'],['projectId','objectId','revisionId']);const t=q('reusedMediaTarget',{objectId:p.objectId});if(t.basis.branchId!==e.branchId)fail('MEDIA_REQUIREMENT_SCOPE');return q('reusedMediaBytes',{objectId:p.objectId,revisionId:p.revisionId});}
  if(path!=='/api/reuse-receive')fail('NOT_FOUND');if(!e.actions.includes('edit'))fail('ACTION_NOT_ALLOWED');keys(p,['projectId','commandId','payload'],['projectId','commandId','payload']);const s=sources.find(s=>s.originHash===p.payload.originHash);if(!s)fail('REUSE_SOURCE_NOT_ALLOWED');if(p.payload.branchId!==e.branchId)fail('MEDIA_REQUIREMENT_SCOPE');return core.receiveReusedMedia({projectId:e.projectId,commandId:p.commandId,type:'receiveReusedMedia',expectedVersion:null,payload:p.payload},e.session,s);
 }};
}
