// One recoverable import uses the existing createDocument/saveDraft commands.
// This is an actor-scoped pending request, never a second document authority.
export function createFileImportController({client,projectId,isCurrent=()=>true}){
 const key='file-import/'+projectId;
 const check=()=>{if(!isCurrent())throw Error('当前作品或成员已变化，请重新打开导入。');};
 return {get pending(){return client.get(key);},async commit(input){
   check();let job=client.get(key);
   if(!job){job={...input,projectId,createId:client.uid(),saveId:client.uid()};client.put(key,job);if(!client.get(key))throw Error('浏览器暂时无法保留导入进度，请释放空间后重试。');}
   if(!job.objectId){const result=await client.operation('file-create/'+job.createId,'createDocument',{projectId,commandId:job.createId,name:job.name,purpose:job.purpose,episodeId:job.episodeId});check();job={...job,objectId:result.objectId};client.put(key,job);}
   if(!job.branchId){const doc=await client.invoke('readDocument',{projectId,objectId:job.objectId});check();job={...job,branchId:doc.directions[0].branchId};client.put(key,job);}
   check();await client.operation('file-save/'+job.saveId,'saveDraft',{projectId,objectId:job.objectId,branchId:job.branchId,commandId:job.saveId,baseRevisionId:null,expectedDraftVersion:0,text:job.text});
   client.removeIf(key,job);return {projectId,objectId:job.objectId,episodeId:job.episodeId,purpose:job.purpose};
 }};
}
