import {visualPrepMethods,invokeVisualPrep} from './visual-prep.mjs';
import {serviceSettingsMethods} from './service-settings-application.mjs';
import {createStoryService,storyMethods} from './story-service.mjs';
import {createProductionService,productionMethods} from './production-service.mjs';
import {createMediaService,mediaMethods} from './media-service.mjs';
import {createProductionGenerationService,productionGenerationMethods} from './production-generation.mjs';
import {createProductionPreviewService,productionPreviewMethod} from './production-preview.mjs';
import {createCreationService} from './creation-service.mjs';
import {validateSourceInputs} from './writing-sources.mjs';
import { keys, id, fail, newId, canonical, hash } from './contracts.mjs';
import { currentMemberActions } from './workspace-policy.mjs';

export const WRITING_API_VERSION='workbench/writing/v1';
export const writingCapabilities=Object.freeze({
  ...Object.fromEntries(visualPrepMethods.map(m=>[m,m.startsWith('read')?'read':'edit'])),
  [productionPreviewMethod]:'edit+own-completed-generation',
  ...Object.fromEntries(storyMethods.map(m=>[m,m.startsWith('read')||m.startsWith('list')?'read':m==='createStoryDocument'?'createWriting':'edit'])),
  ...Object.fromEntries(serviceSettingsMethods.map(m=>[m,['saveServiceProfile','removeServiceProfile','setServiceDefault','checkServiceConnection'].includes(m)?'local-operator':'read-own-settings'])),
  ...Object.fromEntries(mediaMethods.map(m=>[m,['startMedia','continueMedia','startShotTake','chooseShotFrame','continueShotTake'].includes(m)?'edit+controlAgent+executeAgent':['stopMedia','stopShotTake'].includes(m)?'edit+controlAgent':m==='reconcileMedia'?'executeAgent':['selectMedia','importMediaFile','reuseMedia'].includes(m)?'edit':'read'])),
  ...Object.fromEntries(productionGenerationMethods.map(m=>[m,m==='startProductionGeneration'?'edit+createWriting+controlAgent+executeAgent':m==='takeoverProductionGeneration'?'controlAgent':m==='recoverProductionGeneration'?'original-authority':'read'])),
  ...Object.fromEntries(productionMethods.map(m=>[m,['saveProduction','reviseProduction','cancelProduction'].includes(m)?'edit':'read'])),
  startCreation:'controlAgent+executeAgent',takeoverCreation:'controlAgent',recoverCreation:'executeAgent',readScreenplayOutput:'read',readScreenplaySource:'read',readCreationOperation:'read',listCreationPlans:'read',readCreationPlan:'read',previewCreationSource:'read-selected-source',transferCreationSource:'createWriting+edit',organizeCreation:'createWriting+edit',attachCreationResult:'edit',answerCreationIssue:'edit',
  readDocumentTrash:'read',listTrashedDocuments:'read',trashDocument:'organize',restoreDocument:'organize',
  listProjects:'read',listDocuments:'read',readDocument:'read',readOverview:'read',readReading:'read',
  saveDraft:'edit',retainVersion:'edit',renameRevision:'edit',saveRevision:'edit',forkFromRevision:'edit',
  orderEpisode:'organize',organizeDocument:'organize',prepareReview:'requested-review-action',
  answerReview:'original-context',reviewOutcome:'read-own-decision',inspectSession:'read',
  createProject:'local-operator',renameProject:'local-operator+organize',createDocument:'createWriting',createEpisode:'createWriting',
  refreshWritingConfiguration:'controlAgent+executeAgent',readWritingState:'read',readWritingOutcome:'read',readWritingPreparation:'read-own-preparation',prepareWriting:'controlAgent+executeAgent',startWriting:'executeAgent',takeoverWriting:'controlAgent',recoverWriting:'executeAgent',
  readDiscussionState:'read-own-discussion',readDiscussion:'read-own-discussion',refreshDiscussionConfiguration:'controlAgent+executeAgent',prepareDiscussion:'controlAgent+executeAgent',startDiscussion:'controlAgent+executeAgent',recoverDiscussion:'controlAgent+executeAgent',cancelDiscussion:'controlAgent+executeAgent'
});

// The assembly supplies one Core and a trusted human-confirmation factory.
// Constructing this application neither opens a DB nor starts any worker.
// Contexts are unforgeable object capabilities, not client-supplied actor DTOs.
export function createWorkspaceApplication({core,reviewHost,provisionProject,writingService,discussionService,notes,mediaService,serviceSettings}) {
  const contexts=new Map(),pending=new Map(),production=createProductionService({core}),creation=createCreationService({core,notes,beforeReplace:writingService?.beforeReplaceCreation});
  const story=createStoryService({core,creation});
  const media=mediaService??createMediaService({core});
  const generation=createProductionGenerationService({core,production,creation,writing:writingService});writingService?.onCreationProgress?.(generation.progress);
  const assemblePreview=createProductionPreviewService({core,production,generation});
  function requireContext(context){const identity=contexts.get(context);if(!identity)fail('TRUSTED_CONTEXT_REQUIRED');return identity;}
  function entry(context,projectId){id(projectId);const e=requireContext(context).entries.get(projectId);if(!e)fail('PROJECT_NOT_ALLOWED');core.queryForMember({projectId,type:'project'},e.session);e.actions=currentMemberActions(core,e);return e;}
  function scope(context,p){const e=entry(context,p.projectId);id(p.objectId);core.query({projectId:p.projectId,type:'document',objectId:p.objectId});return e;}
  const allow=(e,action)=>{if(!e.actions.includes(action))fail('ACTION_NOT_ALLOWED');};
  const command=(e,type,payload,commandId=newId())=>({projectId:e.projectId,commandId,type,expectedVersion:null,payload});
  function cancel(reviewId){pending.delete(reviewId);}
  const reviewer=e=>reviewHost(e,()=>{}).humanReviewHost({projectId:e.projectId,branchId:e.branchId,actorId:e.actorId,actions:e.actions.filter(a=>['approveRevision','adoptRevision','setLock'].includes(a))});
  function reviewOutcome(context,p){
    keys(p,['projectId','commandId','objectId','revisionId'],['projectId','commandId','objectId','revisionId']);
    for(const k of ['commandId','objectId','revisionId'])id(p[k]);const e=scope(context,p);
    let after=0;
    for(;;){
      const events=core.query({projectId:e.projectId,type:'events',after,limit:200}),event=events.find(x=>x.commandId===p.commandId);
      if(event){
        const decision=core.query({projectId:e.projectId,type:'reviewHistory',branchId:e.branchId,objectId:p.objectId}).find(d=>d.decisionId===event.result.decisionId&&d.revisionId===p.revisionId&&d.actorId===e.actorId);
        if(!decision)fail('ACTION_NOT_ALLOWED');return {applied:true,action:decision.action,decisionId:decision.decisionId};
      }
      if(events.length<200)return {applied:false};after=events.at(-1).sequence;
    }
  }
  async function invoke(context,request){
    requireContext(context);keys(request,['version','method','input'],['version','method','input'],'INVALID_APPLICATION_REQUEST');
    if(request.version!==WRITING_API_VERSION)fail('UNSUPPORTED_APPLICATION_VERSION');
    const {method,input:p}=request,{actorId,entries}=requireContext(context);
    if(storyMethods.includes(method))return story.invoke(method,p,entry(context,p.projectId));
    if(serviceSettingsMethods.includes(method)){if(!serviceSettings)fail('SERVICE_SETTINGS_UNAVAILABLE');return serviceSettings.invoke(method,p,requireContext(context));}
    if(method==='inspectSession'){
      const identity=requireContext(context);
      keys(p,[],[]);return {actorId,canCreateProject:identity.operator===true,authorityExpiresAt:null,projects:[...entries.values()].map(e=>{
        try{return {projectId:e.projectId,actions:currentMemberActions(core,e),...reviewHost(e,()=>{}).inspectReviewSession(e.projectId,e.session)};}
        catch(error){return {projectId:e.projectId,actions:e.actions,invalid:true,code:error.code??'INVALID_MEMBER_SESSION'};}
      })};
    }
    if(method==='listProjects'){
      keys(p,[],[]);return [...entries.values()].map(e=>({project:core.queryForMember({projectId:e.projectId,type:'project'},e.session),branch:core.query({projectId:e.projectId,type:'branch',branchId:e.branchId}),member:e.members.find(m=>m.actorId===actorId),actions:currentMemberActions(core,e)}));
    }
    if(method==='createProject'){
      const identity=requireContext(context);
      if(!identity.operator||typeof provisionProject!=='function')fail('PROJECT_PROVISIONING_DENIED');
      return provisionProject(p,actorId);
    }
    if(['createDocument','createEpisode'].includes(method)){
      const fields=['projectId','commandId','name',...(method==='createDocument'?['purpose','episodeId']:['position'])];
      keys(p,fields,fields);const e=entry(context,p.projectId);allow(e,'createWriting');
      const {projectId,commandId,...payload}=p;
      return core.executeHumanOrganization(command(e,method,payload,commandId),e.session);
    }
    if(['readDiscussionState','readDiscussion','refreshDiscussionConfiguration','prepareDiscussion','startDiscussion','recoverDiscussion','cancelDiscussion'].includes(method)){
      if(!discussionService)fail('DISCUSSION_RUNTIME_NOT_CONFIGURED');
      return discussionService.invoke(method,p,entry(context,p.projectId));
    }
    if(['refreshWritingConfiguration','readWritingState','readWritingOutcome','readWritingPreparation','prepareWriting','startWriting','takeoverWriting','recoverWriting'].includes(method)){
      if(!writingService)fail('WRITING_RUNTIME_NOT_CONFIGURED');
      return writingService.invoke(method,p,scope(context,p));
    }
    if(['startCreation','takeoverCreation','recoverCreation'].includes(method)){if(!writingService)fail('WRITING_RUNTIME_NOT_CONFIGURED');return writingService.invoke(method,p,entry(context,p.projectId));}
    if(visualPrepMethods.includes(method))return invokeVisualPrep(method,p,entry(context,p.projectId),core);
    if(mediaMethods.includes(method))return media.invoke(method,p,entry(context,p.projectId));
    if(method===productionPreviewMethod)return assemblePreview(p,entry(context,p.projectId));
    if(productionGenerationMethods.includes(method))return generation.invoke(method,p,entry(context,p.projectId));
    if(method==='readProductionLog'){const e=entry(context,p.projectId),result=production.invoke(method,p,e);return {...result,entries:[...result.entries,...generation.logs(e,p.handoffId)]};}
    if(productionMethods.includes(method))return production.invoke(method,p,entry(context,p.projectId));
    if(['readScreenplayOutput','readScreenplaySource','readCreationOperation','listCreationPlans','readCreationPlan','previewCreationSource','transferCreationSource','organizeCreation','attachCreationResult','answerCreationIssue'].includes(method))return creation.invoke(method,p,entry(context,p.projectId));
    if(['readDocumentTrash','listTrashedDocuments'].includes(method)){
      const fields=['projectId',...(method==='readDocumentTrash'?['objectId']:[])];keys(p,fields,fields);const e=entry(context,p.projectId);return core.queryForMember({...p,type:method},e.session);
    }
    if(['trashDocument','restoreDocument'].includes(method)){
      keys(p,['projectId','objectId','commandId','expectedToken'],['projectId','objectId','commandId','expectedToken']);const e=entry(context,p.projectId);allow(e,'organize');return core.executeHumanOrganization(command(e,method,{objectId:p.objectId,expectedToken:p.expectedToken},p.commandId),e.session);
    }
    if(method==='listDocuments'){
      keys(p,['projectId'],['projectId']);entry(context,p.projectId);const trashed=new Set(core.query({...p,type:'documentTrashIds'}));return {documents:core.query({...p,type:'documents'}).filter(d=>!trashed.has(d.objectId)),episodes:core.query({...p,type:'episodes'})};
    }
    if(['readOverview','readReading'].includes(method)){
      keys(p,['projectId'],['projectId']);const e=entry(context,p.projectId);
      const result=core.query({...p,type:method==='readOverview'?'workspaceOverview':'workspaceReading',branchId:e.branchId}),trashed=new Set(core.query({...p,type:'documentTrashIds'}));return {...result,documents:result.documents.filter(d=>!trashed.has(d.objectId)),episodes:result.episodes.map(e=>({...e,scriptIds:e.scriptIds.filter(id=>!trashed.has(id))})),...(result.groups?{groups:result.groups.map(g=>({...g,segments:g.segments.filter(s=>!trashed.has(s.document.objectId))}))}:{})};
    }
    if(method==='renameProject'){
      const fields=['projectId','commandId','expectedVersion','name'];
      keys(p,fields,fields);
      const e=entry(context,p.projectId);
      if(!requireContext(context).operator)fail('ACTION_NOT_ALLOWED');
      allow(e,'organize');
      const {projectId,commandId,expectedVersion,name}=p;
      return core.executeHumanOrganization({projectId,commandId,expectedVersion,type:method,payload:{name}},e.session);
    }
    if(['orderEpisode','organizeDocument'].includes(method)){
      const ordering=method==='orderEpisode',fields=['projectId','objectId','commandId','expectedVersion',...(ordering?['position']:['purpose','episodeId'])];
      keys(p,fields,fields);const e=entry(context,p.projectId);allow(e,'organize');
      const {projectId,commandId,expectedVersion,...payload}=p;
      return core.executeHumanOrganization({projectId:e.projectId,commandId,expectedVersion,type:method,payload},e.session);
    }
    if(method==='readDocument'){
      keys(p,['projectId','objectId'],['projectId','objectId']);const e=scope(context,p);
      const result=core.queryForMember({...p,type:'workspaceDocument',branchId:e.branchId},e.session);if(core.queryForMember({...p,type:'documentTrashState'},e.session).trashed)result.document={...result.document,trashed:true};return result;
    }
    if(['saveDraft','retainVersion','forkFromRevision'].includes(method)){
      const type={saveDraft:'saveDraft',retainVersion:'saveDraftVersion',forkFromRevision:'createDirection'}[method];
      const fields=['projectId','objectId','commandId',...(type==='createDirection'?['sourceRevisionId','name']:['branchId','expectedDraftVersion',...(type==='saveDraft'?['baseRevisionId','text']:[])])];
      keys(p,[...fields,...(method==='retainVersion'?['versionName']:[]),...(method==='saveDraft'?['inputs']:[])],fields);const e=scope(context,p);allow(e,'edit');const {projectId,commandId,...payload}=p;
      return core.executeHumanRevision(command(e,type,{...payload,homeBranchId:e.branchId},commandId),e.session);
    }
    if(method==='renameRevision'){
      const fields=['projectId','objectId','revisionId','commandId','expectedNameVersion','versionName'];
      keys(p,fields,fields);const e=scope(context,p);allow(e,'edit');const {projectId,commandId,...payload}=p;
      return core.executeHumanRevision(command(e,'renameRevision',payload,commandId),e.session);
    }
    if(method==='saveRevision'){
      keys(p,['projectId','objectId','commandId','expectedHead','text','inputs'],['projectId','objectId','commandId','expectedHead','text']);const e=scope(context,p);allow(e,'edit');id(p.commandId);
      if(p.expectedHead!==null)id(p.expectedHead);
      const base=p.expectedHead?core.query({projectId:e.projectId,type:'revision',revisionId:p.expectedHead}):null;
      if(base&&base.objectId!==p.objectId)fail('REVISION_OBJECT_MISMATCH');
      if(Object.hasOwn(p,'inputs')){validateSourceInputs(p.inputs);if(p.inputs.some(x=>x.objectId===p.objectId))fail('SELF_REFERENCE');for(const input of p.inputs){const r=core.query({projectId:e.projectId,type:'revision',revisionId:input.revisionId});if(r.objectId!==input.objectId)fail('REVISION_OBJECT_MISMATCH');if(r.content.schema!=='text/v1')fail('UNKNOWN_CONTENT_SCHEMA');}}
      const inputs=Object.hasOwn(p,'inputs')?p.inputs:base?.inputs.map(({objectId,revisionId,role})=>({objectId,revisionId,role}))??[];
      return core.executeHumanRevision(command(e,'createRevision',{objectId:p.objectId,branchId:e.branchId,expectedHead:p.expectedHead,parentRevisionIds:p.expectedHead?[p.expectedHead]:[],content:{schema:'text/v1',text:p.text},inputs},p.commandId),e.session);
    }
    if(method==='reviewOutcome')return reviewOutcome(context,p);
    if(method==='prepareReview'){
      keys(p,['projectId','objectId','revisionId','expectedSelection','reason','action','baseline','commandId'],['projectId','objectId','revisionId','expectedSelection','reason','action']);const e=scope(context,p);
      if(p.commandId!==undefined){
        id(p.commandId);let after=0;
        for(;;){const rows=core.query({projectId:e.projectId,type:'events',after,limit:200}),event=rows.find(x=>x.commandId===p.commandId);
          if(event){if(event.result.actorId!==e.actorId)fail('ACTION_NOT_ALLOWED');fail('REVIEW_ALREADY_APPLIED');}
          if(rows.length<200)break;after=rows.at(-1).sequence;
        }
      }
      if(!['approveRevision','adoptRevision','rejectRevision'].includes(p.action))fail('INVALID_REVIEW_ACTION');
      allow(e,p.action==='rejectRevision'?'approveRevision':p.action);
      if(pending.size>=32)fail('TOO_MANY_PENDING_REVIEWS');
      const c=command(e,p.action,{branchId:e.branchId,objectId:p.objectId,revisionId:p.revisionId,expectedSelection:p.expectedSelection,baseline:p.baseline??'current',reason:p.reason},p.commandId);
      const reviewId=newId(),view=reviewer(e).prepare(c,e.session);
      // A review is an untimed UI preview, not an authorization credential.
      pending.set(reviewId,{command:c,viewHash:hash(canonical(view)),context,projectId:e.projectId});
      return {reviewId,view,challenge:'confirm'};
    }
    if(method==='answerReview'){
      keys(p,['reviewId','answer'],['reviewId','answer']);id(p.reviewId);
      if(typeof p.answer!=='string'||p.answer.length>100)fail('INVALID_COMMAND');
      const review=pending.get(p.reviewId);if(!review||review.context!==context)fail('REVIEW_NOT_PENDING');
      pending.delete(p.reviewId);
      if(p.answer!=='confirm')fail('REVIEW_DECLINED');
      const e=entry(context,review.projectId);
      allow(e,review.command.type==='rejectRevision'?'approveRevision':review.command.type);
      return reviewer(e).execute(review.command,e.session,review.viewHash);
    }
    fail('NOT_FOUND');
  }
  return Object.freeze({version:WRITING_API_VERSION,capabilities:writingCapabilities,
    createContext:identity=>{const context=Object.freeze({});contexts.set(context,{actorId:identity.actorId,operator:identity.operator===true,entries:new Map([...identity.entries].map(([id,e])=>[id,{...structuredClone(e),configuredActions:[...e.actions]}]))});return context;},
    attachProject:(actorId,e)=>{for(const value of contexts.values())if(value.actorId===actorId)value.entries.set(e.projectId,{...structuredClone(e),configuredActions:[...e.actions]});},
    updateActions:(projectId,actorId,actions)=>{for(const value of contexts.values())if(value.actorId===actorId){const e=value.entries.get(projectId);if(e){e.actions=[...actions];e.configuredActions=[...actions];}}},
    authorizedEntry:entry,invoke,
    releaseContext:context=>{for(const [id,r]of pending)if(r.context===context)cancel(id);contexts.delete(context);},
    close:()=>{for(const id of pending.keys())cancel(id);contexts.clear();if(!mediaService)return media.close();}
  });
}
