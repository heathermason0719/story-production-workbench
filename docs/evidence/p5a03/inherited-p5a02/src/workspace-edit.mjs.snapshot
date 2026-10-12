import { keys,newId,fail } from './contracts.mjs';
export function workspaceEdit(core){
 return {api:async(path,p,e)=>{
  const q=(type,args={})=>core.query({projectId:e.projectId,type,branchId:e.branchId,...args});
  if(path==='/api/edit-state'){keys(p,['projectId'],['projectId']);return {plans:q('avPlans').map(p=>({...p,versions:p.versions.map(v=>({...v,contentHash:core.query({projectId:e.projectId,type:'revision',revisionId:v.revisionId}).contentHash}))})),edits:q('editPlans'),actions:e.actions};}
  if(path==='/api/edit-materials'){keys(p,['projectId','planId','planRevisionId'],['projectId','planId','planRevisionId']);return q('editMaterials',{planId:p.planId,planRevisionId:p.planRevisionId});}
  if(['/api/edit-playback','/api/edit-bytes'].includes(path)){
   const f=['projectId','objectId','revisionId','mode',...(path.endsWith('bytes')?['materialRevisionId']:[])];keys(p,f,f);
   return q(path.endsWith('bytes')?'editMediaBytes':'editPlayback',{objectId:p.objectId,revisionId:p.revisionId,mode:p.mode,...(p.materialRevisionId?{materialRevisionId:p.materialRevisionId}:{})});
  }
  if(!e.actions.includes('edit'))fail('ACTION_NOT_ALLOWED');
  if(path==='/api/edit-preview'){keys(p,['projectId','objectId','revisionId','commandId'],['projectId','objectId','revisionId','commandId']);q('editPlan',{objectId:p.objectId});return core.execute({projectId:e.projectId,commandId:p.commandId,type:'previewRevision',expectedVersion:null,payload:{branchId:e.branchId,objectId:p.objectId,revisionId:p.revisionId}});}
  const create=path==='/api/edit-create';if(!create&&path!=='/api/edit-save')fail('NOT_FOUND');
  const f=['projectId','commandId','proposal',...(create?['name']:['objectId','expectedHead','sourceRevisionId'])];keys(p,f,f);
  const {projectId,commandId,...payload}=p;
  return core.executeHumanRevision({projectId:e.projectId,commandId:commandId??newId(),type:create?'createEditPlan':'saveEditRevision',expectedVersion:null,payload:{...payload,branchId:e.branchId}},e.session);
 }};
}
