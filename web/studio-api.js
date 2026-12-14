import {createWritingAdapter} from './writing-api.js';
const fail=code=>{throw Object.assign(Error(code),{code});};
// Navigation remains read-only. Explicit U2 actions use the same versioned
// application; no paths, author identities or executor factories are accepted.
const actions=new Set(['prepareShotTake','startShotTake','readShotTake','listShotTakes','chooseShotFrame','stopShotTake','continueShotTake','readShotScreening','readVisualPrep','readVisualPrepImage','saveVisualPrepImage','chooseVisualPrepImage','saveVisualPrepSheet','listStoryRoutes','readStoryRoute','readStoryCatalog','readStoryPlanIndex','readStoryHistory','readStoryRevision','readStoryDocument','forkStoryRoute','renameStoryRoute','renameStoryDocument','ensureStoryDirection','selectStoryRevision','resumeStoryDirection','createStoryDocument','attachStoryDocument','prepareStoryDraft','readStoryDrafts','readServiceSettings','saveServiceProfile','removeServiceProfile','setServiceDefault','checkServiceConnection','readServiceOperation','readServiceLog','readMediaState','readMediaConfiguration','prepareMedia','startMedia','readMediaOperation','continueMedia','stopMedia','reconcileMedia','readMediaLog','readMediaMaterials','readMediaBytes','selectMedia','previewMediaFile','importMediaFile','reuseMedia','startProductionGeneration','readProductionGeneration','listProductionGenerations','recoverProductionGeneration','takeoverProductionGeneration','readProductionGenerationConfiguration','cancelProduction','readProductionState','previewProduction','inspectProduction','saveProduction','readProduction','reviseProduction','readProductionOperation','readProductionLog','readDocumentTrash','trashDocument','restoreDocument','listTrashedDocuments','readCreationOperation','readScreenplayOutput','readScreenplaySource','listCreationPlans','readCreationPlan','previewCreationSource','transferCreationSource','organizeCreation','attachCreationResult','answerCreationIssue','startCreation','takeoverCreation','recoverCreation','readWritingPreparation','inspectSession','listProjects','listDocuments','readDocument','readReading','createProject','renameProject','createEpisode','createDocument','orderEpisode','organizeDocument','saveDraft','retainVersion','renameRevision','forkFromRevision','prepareReview','answerReview','reviewOutcome','readWritingState','refreshWritingConfiguration','prepareWriting','startWriting','readWritingOutcome','takeoverWriting','recoverWriting','readDiscussionState','refreshDiscussionConfiguration','readDiscussion','prepareDiscussion','startDiscussion','recoverDiscussion','cancelDiscussion']);
export function createStudioAdapter({fetchImpl=globalThis.fetch.bind(globalThis),storyMode=false}={}) {
  const writing=createWritingAdapter({fetchImpl});
  const notes=async(action,input={})=>{if(!['status','pick','bind','list','read','capture','save','source','locate'].includes(action))fail('ACTION_NOT_ALLOWED');let data;try{data=await(await fetchImpl('/api/notes/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)})).json();}catch{fail('CONNECTION_UNCERTAIN');}if(!data.ok)fail(data.error.code);return data.result;};
  const navigation=async input=>{
    let data;try{data=await(await fetchImpl('/api/navigation',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)})).json();}
    catch{fail('CONNECTION_UNCERTAIN');}
    if(!data.ok)fail(data.error.code);return data.result;
  };
  return Object.freeze({notes,connect:writing.connect,session:()=>writing.invoke('inspectSession'),projects:()=>writing.invoke('listProjects'),catalog:navigation,action(method,input={}){if(!actions.has(method))fail('ACTION_NOT_ALLOWED');return writing.invoke(method,input);},async read(position,{deferCreationPlans=false}={}){
    if(storyMode&&!['production','materials','screening'].includes(position.panel)){
      const {projectId,objectId,revisionId,directionId,episode}=position,available=await writing.invoke('listStoryRoutes',{projectId}),routeId=position.routeId??available.routes.find(r=>r.isDefault)?.routeId;
      if(!routeId)fail('STORY_ROUTE_NOT_FOUND');
      const catalog=await writing.invoke('readStoryCatalog',{projectId,routeId,...(objectId?{objectId}:{}),...(episode?{episode}:{})});
      const plansTask=writing.invoke('readStoryPlanIndex',{projectId,routeId});plansTask.catch(()=>{});
      const document=objectId?await writing.invoke('readStoryDocument',{projectId,routeId,objectId,directionId:directionId??null,revisionId:revisionId??null}):null;
      const canonical={...position,routeId,episode:catalog.episode,...(document?{directionId:document.story.branchId,revisionId:document.story.revisionId}:{})},revision=document?.revisions.find(r=>r.revisionId===canonical.revisionId)??null;
      const listing={documents:catalog.storyRoute.documents.filter(d=>!d.trashed),episodes:catalog.episodes};
      return {position:canonical,catalog,listing,document,revision,storyRoutes:available.routes,storyLazy:true,...(deferCreationPlans?{creationPlansTask:plansTask}:{creationPlans:await plansTask})};
    }
    const {projectId,objectId,revisionId,directionId,episode}=position;
    const input={projectId};for(const [k,v]of Object.entries({objectId,revisionId,directionId,episode}))if(v)input[k]=v;
    const catalogTask=navigation(input),listingTask=writing.invoke('listDocuments',{projectId}),routesTask=storyMode?writing.invoke('listStoryRoutes',{projectId}):Promise.resolve(null);
    const documentTask=catalogTask.then(c=>objectId&&c.target?.type==='story'?writing.invoke('readDocument',{projectId,objectId}):null),readPlans=()=>storyMode?routesTask.then(available=>writing.invoke('readStoryPlanIndex',{projectId,routeId:position.routeId??available.routes.find(r=>r.isDefault)?.routeId})):writing.invoke('listCreationPlans',{projectId}).then(plans=>Promise.all(plans.map(p=>writing.invoke('readCreationPlan',{projectId,planId:p.planId})))),plansTask=deferCreationPlans?documentTask.then(readPlans):readPlans();
    plansTask.catch(()=>{});const [catalog,listing,loadedDocument]=await Promise.all([catalogTask,listingTask,documentTask]);const creationPlans=deferCreationPlans?null:await plansTask;
    let document=null,revision=null;const canonical={...position,episode:catalog.episode};
    if(catalog.target?.materialLocation)canonical.panel='materials';
    if(objectId&&catalog.target?.type==='story') {
      document=loadedDocument;
      if(document.project.projectId!==projectId||document.document.objectId!==objectId)fail('NAV_TARGET_NOT_FOUND');
      const direction=document.directions.find(d=>d.branchId===(directionId??document.branch.branchId));
      if(!direction)fail('NAV_DIRECTION_MISMATCH');
      canonical.directionId=direction.branchId;canonical.revisionId=revisionId??direction.head??null;
      if(canonical.revisionId){revision=document.revisions.find(r=>r.revisionId===canonical.revisionId);if(!revision)fail('NAV_REVISION_MISMATCH');}
    }
    const available=await routesTask;if(available)canonical.routeId=position.routeId??available.routes.find(r=>r.isDefault)?.routeId;
    return {position:canonical,catalog,listing,document,revision,...(available?{storyRoutes:available.routes,storyLazy:true}:{}),...(deferCreationPlans?{creationPlansTask:plansTask}:{creationPlans})};
  }});
}
