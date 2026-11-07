// One recoverable import uses the existing document/direction/draft commands.
// This is an actor-scoped pending request, never a second document authority.
export function createFileImportController({client,projectId,routeId,isCurrent=()=>true}){
 const key='file-import/'+projectId,route=routeId??null;let legacyDefault=false;
 const check=()=>{if(!isCurrent())throw Error('当前作品或成员已变化，请重新打开导入。');};
 const legacyPending=job=>!!job&&job.projectId===projectId&&(job.routeId??null)===null&&route!==null;
 const pendingError=job=>job&&(job.projectId!==projectId||(job.routeId??null)!==route)&&!(legacyPending(job)&&legacyDefault)?job.routeId?'这次导入属于另一条故事路线。请返回发起导入的路线后继续，原文件和进度仍保留。':'这次导入来自升级前。请切回原来的故事路线，再点「导入文稿」继续，原文件和进度仍保留。':null;
 async function verifyPending(){
   check();if(legacyPending(client.get(key))){const value=await client.invoke('readStoryRoute',{projectId,routeId:route});check();legacyDefault=value.routeId===route&&value.isDefault===true;}
   return pendingError(client.get(key));
 }
 const persist=job=>{client.put(key,job);if(JSON.stringify(client.get(key))!==JSON.stringify(job))throw Error('浏览器暂时无法保留导入进度，请释放空间后重试。');return job;};
 const changed=()=>{throw Object.assign(Error('导入文稿已被修改。原文件和导入进度仍保留，请先核对这份文稿。'),{code:'FILE_IMPORT_TARGET_CHANGED'});};
 return {get pending(){return client.get(key);},get pendingError(){return pendingError(client.get(key));},verifyPending,async commit(input){
   check();let job=client.get(key);
   if(legacyPending(job)){await verifyPending();if(JSON.stringify(client.get(key))!==JSON.stringify(job))throw Object.assign(Error('导入进度已在其他窗口变化，请重新打开导入，核对原请求。'),{code:'FILE_IMPORT_PENDING_CHANGED'});}
   const mismatch=pendingError(job);if(mismatch)throw Object.assign(Error(mismatch),{code:'FILE_IMPORT_SCOPE_MISMATCH'});
   if(!job)job=persist({...input,projectId,routeId:route,createId:client.uid(),saveId:client.uid(),...(route!==null?{directionCommandId:client.uid()}:{})});
   // Continuation uses the frozen import contract. A default-route entry may
   // resume a legacy job but never adds routeId to its original write payloads.
   const frozenRoute=job.routeId??null,routed=frozenRoute!==null;
   if(!job.objectId){const result=await client.operation('file-create/'+job.createId,routed?'createStoryDocument':'createDocument',{projectId,commandId:job.createId,name:job.name,purpose:job.purpose,episodeId:job.episodeId,...(routed?{routeId:frozenRoute}:{})});check();job=persist({...job,objectId:result.objectId});}
   if(!job.branchId){
     if(routed){
       if(!job.directionInput){const doc=await client.invoke('readStoryDocument',{projectId,routeId:frozenRoute,objectId:job.objectId,directionId:null,revisionId:null});check();if(doc.story.revisionId!==null||doc.story.branchId!==null)changed();job=persist({...job,directionInput:{projectId,routeId:frozenRoute,objectId:job.objectId,commandId:job.directionCommandId,expectedDocumentVersion:doc.story.documentVersion}});}
       const result=await client.operation('file-direction/'+job.directionCommandId,'ensureStoryDirection',job.directionInput);check();job=persist({...job,branchId:result.branchId});
     }else{const doc=await client.invoke('readDocument',{projectId,objectId:job.objectId});check();job=persist({...job,branchId:doc.directions[0].branchId});}
   }
   if(!job.saveInput){
     let expectedDraftVersion=0;
     if(routed){const doc=await client.invoke('readStoryDocument',{projectId,routeId:frozenRoute,objectId:job.objectId,directionId:job.branchId,revisionId:null});check();const direction=doc.directions.find(d=>d.branchId===job.branchId),draft=direction?.draft;if(direction?.head!==null||draft?.baseRevisionId!==null||draft?.version!==1||draft?.text!=='')changed();expectedDraftVersion=draft.version;}
     job=persist({...job,saveInput:{projectId,objectId:job.objectId,branchId:job.branchId,commandId:job.saveId,baseRevisionId:null,expectedDraftVersion,text:job.text}});
   }
   check();await client.operation('file-save/'+job.saveId,'saveDraft',job.saveInput);check();
   client.removeIf(key,job);return {projectId,objectId:job.objectId,episodeId:job.episodeId,purpose:job.purpose,...(route!==null?{routeId:route,directionId:job.branchId}:{})};
 }};
}
