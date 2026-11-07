import {canonical,hash,id,keys,name,fail} from './contracts.mjs';
import {creatorCommandId} from './controlled-creator.mjs';
import {currentMemberActions} from './workspace-policy.mjs';
import {validateSourceInputs} from './writing-sources.mjs';
import {validateCreationOperation} from './creation-text.mjs';

const queries={listStoryRoutes:'storyRoutes',readStoryRoute:'storyRoute',readStoryHistory:'storyHistory',readStoryRevision:'storyRevision',readStoryDocument:'storyDocument'};
const edits=['forkStoryRoute','renameStoryRoute','renameStoryDocument','ensureStoryDirection','selectStoryRevision','resumeStoryDirection','createStoryDocument','attachStoryDocument'];
const fields={listStoryRoutes:[],readStoryRoute:['routeId'],readStoryHistory:['routeId','objectId','offset','limit'],readStoryRevision:['objectId','revisionId'],readStoryDocument:['routeId','objectId','directionId','revisionId'],forkStoryRoute:['routeId','expectedVersion','expectedToken','name'],renameStoryRoute:['routeId','expectedVersion','name'],renameStoryDocument:['routeId','objectId','expectedObjectVersion','name'],ensureStoryDirection:['routeId','objectId','expectedDocumentVersion'],selectStoryRevision:['routeId','objectId','revisionId','expectedDocumentVersion','carryReferences'],resumeStoryDirection:['routeId','objectId','branchId','expectedDocumentVersion'],createStoryDocument:['routeId','name','purpose','episodeId'],attachStoryDocument:['routeId','objectId','revisionId','expectedVersion']};
export const storyMethods=[...Object.keys(queries),...edits,'readStoryCatalog','readStoryPlanIndex','prepareStoryDraft','readStoryDrafts'];

// Only associations live here. Drafts, immutable text, plans, requests and Runs
// retain their existing authorities and their existing receipt identities.
export function createStoryService({core,creation}){
  const q=(e,type,p={})=>core.queryForMember({...p,projectId:e.projectId,type,homeBranchId:e.branchId},e.session);
  const read=(e,type,p={})=>core.queryForMember({...p,projectId:e.projectId,type},e.session);
  const edit=(e,type,payload,commandId)=>core.executeHumanRevision({projectId:e.projectId,type,expectedVersion:null,payload,commandId},e.session);
  const routeEdit=(e,type,payload,key)=>edit(e,type,{...payload,homeBranchId:e.branchId},key);
  const resultFor=(e,key)=>{for(let after=0;;){const page=read(e,'events',{after,limit:200}),event=page.find(x=>x.commandId===key);if(event)return event.result;if(page.length<200)return null;after=page.at(-1).sequence;}};
  async function invoke(method,p,e){
    if(p?.projectId!==e.projectId)fail('PROJECT_NOT_ALLOWED');read(e,'project');
    if(queries[method]){keys(p,['projectId',...fields[method]],['projectId',...fields[method]],'INVALID_QUERY');const {projectId,...input}=p;return q(e,queries[method],input);}
    if(edits.includes(method)){
      keys(p,['projectId','commandId',...fields[method]],['projectId','commandId',...fields[method]],'INVALID_STORY_REQUEST');
      const {projectId,commandId,...payload}=p;id(commandId);return routeEdit(e,method,payload,commandId);
    }
    if(method==='readStoryCatalog'){
      keys(p,['projectId','routeId','objectId','episode'],['projectId','routeId']);
      const route=q(e,'storyRoute',{routeId:p.routeId}),episodes=read(e,'episodes'),episode=p.episode??(episodes.length?'all':'project');
      if(!['all','project'].includes(episode)&&!episodes.some(x=>x.objectId===episode))fail('NAV_SCOPE_MISMATCH');
      const objects=route.documents.filter(d=>!d.trashed&&(episode==='all'||d.episodeId===null||d.episodeId===episode)).map(d=>({...d,kind:'Document',type:'story',path:'/',label:d.name,revisions:[],state:{...d.state,head:d.revisionId}}));
      const target=p.objectId?objects.find(d=>d.objectId===p.objectId):null;
      if(p.objectId&&!target){const trashed=route.documents.find(d=>d.objectId===p.objectId&&d.trashed);if(!trashed)fail('NAV_TARGET_NOT_FOUND');}
      return {schema:'story-navigation/v1',project:read(e,'project'),branch:read(e,'branch',{branchId:e.branchId}),member:{actorId:e.actorId,name:e.members.find(m=>m.actorId===e.actorId)?.name??'创作者'},actions:currentMemberActions(core,e),episode,episodes,objects,saved:[],pending:[],attention:[],runs:[],target:target??(p.objectId?{...route.documents.find(d=>d.objectId===p.objectId),kind:'Document',type:'story',path:'/',revisions:[]}:null),storyRoute:route};
    }
    if(method==='readStoryPlanIndex'){
      keys(p,['projectId','routeId'],['projectId','routeId']);const routes=q(e,'storyRoutes').routes,route=routes.find(r=>r.routeId===p.routeId);if(!route)fail('STORY_ROUTE_NOT_FOUND');
      return read(e,'creationPlans',{branchId:e.branchId}).flatMap(item=>{const link=q(e,'storyPlan',{planId:item.planId});if(link?.kind==='single'||(link?link.routeId!==p.routeId:!route.isDefault))return [];const plan=read(e,'creationPlan',{planId:item.planId});return [{...item,routeId:p.routeId,targets:plan.targets.map(t=>({...t,binding:plan.bindings.filter(b=>b.targetId===t.id).at(-1)??null})),bindings:plan.bindings}];});
    }
    if(method==='readStoryDrafts'){
      keys(p,['projectId','routeId','objectId','offset','limit'],['projectId','routeId','objectId','offset','limit']);id(p.objectId);
      if(!Number.isSafeInteger(p.offset)||p.offset<0||!Number.isSafeInteger(p.limit)||p.limit<1||p.limit>30)fail('INVALID_STORY_REQUEST');
      const ids=q(e,'storyPlans',{routeId:p.routeId}).filter(x=>x.kind==='single').reverse(),matches=[];
      for(const link of ids){let plan;try{plan=read(e,'creationPlan',{planId:link.planId});}catch(error){if(error.code==='CREATION_PLAN_NOT_FOUND')continue;throw error;}
        if(plan.versions[0].actor_id===e.actorId&&plan.targets.some(t=>t.output&&t.objectId===p.objectId))matches.push(link);
      }
      const plans=await Promise.all(matches.slice(p.offset,p.offset+p.limit).map(async link=>{
        const plan=await creation.invoke('readCreationPlan',{projectId:e.projectId,planId:link.planId,routeId:p.routeId},e),target=plan.targets.find(t=>t.output);
        return {...plan,routeId:p.routeId,threadId:link.threadId,sourceRevisionId:plan.versions[0].payload.targets.find(t=>t.id==='source')?plan.bindings.find(b=>b.targetId==='source')?.revisionId??null:null,result:target.binding?.origin==='automatic'?q(e,'storyRevision',{objectId:p.objectId,revisionId:target.binding.revisionId}):null};
      }));return {plans,offset:p.offset,total:matches.length};
    }
    if(method==='prepareStoryDraft'){
      const fields=['projectId','routeId','objectId','commandId','expectedDocumentVersion','sourceRevisionId','instruction','materials','range'];
      keys(p,[...fields,'threadId'],fields);id(p.commandId);id(p.routeId);id(p.objectId);if(p.sourceRevisionId!==null)id(p.sourceRevisionId);
      if(typeof p.instruction!=='string'||!p.instruction.trim()||Buffer.byteLength(p.instruction)>8192)fail('INVALID_STORY_REQUEST');
      if(!currentMemberActions(core,e).includes('edit'))fail('ACTION_NOT_ALLOWED');validateSourceInputs(p.materials);
      if(p.materials.some(m=>m.objectId===p.objectId))fail('SELF_REFERENCE');
      const key=part=>creatorCommandId(p.commandId,part),recorded=read(e,'creationRequest',{commandId:p.commandId});
      if(recorded&&(recorded.actorId!==e.actorId||canonical(recorded.intent.request)!==canonical(p)))fail('IDEMPOTENCY_CONFLICT');
      let capture=recorded?.intent.capture;
      if(!capture){
        const route=q(e,'storyRoute',{routeId:p.routeId}),doc=route.documents.find(d=>d.objectId===p.objectId);if(!doc||doc.trashed)fail('STORY_DOCUMENT_NOT_FOUND');
        if(doc.routeVersion!==p.expectedDocumentVersion)fail('STORY_DOCUMENT_CONFLICT');
        const source=p.sourceRevisionId?q(e,'storyRevision',{objectId:p.objectId,revisionId:p.sourceRevisionId}):null;
        if(!source&&doc.revisionId)fail('STORY_SOURCE_REQUIRED');
        const materials=p.materials.map(m=>{const r=q(e,'storyRevision',{objectId:m.objectId,revisionId:m.revisionId});return {...m,branchId:r.branchId,episodeId:read(e,'document',{objectId:m.objectId}).episodeId};});
        let operation=null;
        if(p.range!==null){if(!source)fail('STORY_SOURCE_REQUIRED');operation={schema:'story-rewrite/v1',kind:'rewrite',sourceId:'source',range:p.range};validateCreationOperation(operation);const points=Array.from(source.content.text);if(points.slice(p.range.start,p.range.start+p.range.length).join('')!==p.range.quote)fail('CREATION_SPAN_MISMATCH');}
        capture={schema:'story-draft/v1',source:source?{revisionId:source.revisionId,branchId:source.branchId,episodeId:doc.episodeId}:null,materials,operation,episodeId:doc.episodeId,documentVersion:doc.routeVersion};
        edit(e,'recordCreationRequest',{branchId:e.branchId,intent:canonical({request:p,capture})},p.commandId);
      }
      const planId=key('plan');routeEdit(e,'linkStoryPlan',{routeId:p.routeId,planId,kind:'single',threadId:p.threadId??null},key('route'));
      const direction=resultFor(e,key('direction'))??routeEdit(e,'forkStoryDraft',{routeId:p.routeId,objectId:p.objectId,revisionId:p.sourceRevisionId,expectedDocumentVersion:capture.documentVersion},key('direction'));
      const bases=[...(capture.source?[{id:'source',objectId:p.objectId,...capture.source}]:[]),...capture.materials.map((m,i)=>({...m,id:'reference-'+i}))];
      const targets=bases.map(b=>({id:b.id,objectId:b.objectId,branchId:b.branchId,episodeId:b.episodeId,role:'basis',dependsOn:[],output:false,instruction:'本次明确选取的准确参考，不能改写。'}));
      targets.push({id:'draft',objectId:p.objectId,branchId:direction.branchId,episodeId:capture.episodeId,role:'script',dependsOn:bases.map(b=>b.id),output:true,instruction:p.instruction,...(capture.operation?{operation:capture.operation}:{})});
      edit(e,'saveCreationPlan',{planId,branchId:e.branchId,expectedPlanVersion:0,title:'AI 草稿',instruction:p.instruction,targets},key('plan'));
      for(const b of [...bases,...(capture.source?[{id:'draft',revisionId:capture.source.revisionId}]:[])])edit(e,'bindCreationResult',{planId,expectedPlanVersion:1,targetId:b.id,revisionId:b.revisionId,origin:'human',reason:b.id==='draft'?'本次准确生成起点，尚未生成新稿':'本次明确选择的准确参考',authorizationId:null,candidateId:null,replaces:null},key('bind-'+b.id));
      return {planId,routeId:p.routeId,objectId:p.objectId,branchId:direction.branchId,sourceRevisionId:p.sourceRevisionId,planVersion:1,targetIds:['draft'],materialHash:hash(canonical(capture.materials))};
    }
    fail('NOT_FOUND');
  }
  return {invoke};
}
