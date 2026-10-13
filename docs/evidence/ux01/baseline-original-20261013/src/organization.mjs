import { queryCreation } from './creation.mjs';
import { queryRevision } from './revisions.mjs';

// Called inside Core's single read transaction. No persisted reading body or pointer.
export function queryOrganization(db, q, project) {
  const branch=queryRevision(db,{...q,type:'branch'});
  const documents=queryCreation(db,{...q,type:'documents'}).map(document=>({
    ...document,state:queryRevision(db,{...q,type:'branchObject',objectId:document.objectId})
  }));
  const episodes=queryCreation(db,{...q,type:'episodes'}).map(episode=>({
    ...episode,scriptIds:documents.filter(d=>d.episodeId===episode.objectId&&d.purpose==='script').map(d=>d.objectId)
  }));
  const result={project,branch,documents,episodes};
  if(q.type==='workspaceOverview') return result;
  const segment=document=>{
    const revisionId=document.state.selection;
    return {document,revisionId,isAdopted:revisionId!==null,
      revision:revisionId===null?null:queryRevision(db,{...q,type:'revision',revisionId})};
  };
  // Multiple scripts are visible alternatives, never silently reduced to a main script.
  return {...result,mode:'adopted',groups:[
    {episode:null,segments:documents.filter(d=>d.episodeId===null&&d.purpose==='script').map(segment)},
    ...episodes.map(episode=>({episode,segments:documents.filter(d=>episode.scriptIds.includes(d.objectId)).map(segment)}))
  ]};
}
