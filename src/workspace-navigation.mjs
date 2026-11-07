import {createMaterialReader} from './material-reader.mjs';
import { keys, id, fail } from './contracts.mjs';

const routes={story:'/',av:'/av',image:'/images',video:'/videos',audio:'/audio',edit:'/edit',reuse:'/reuse',shot:'/av',reference:'/av'};
const paths=new Set(['/overview','/materials',...Object.values(routes)]);
const referenceKinds=['Character','Location','Variant','VoiceProfile'];
const exceptional=new Set(['unknown','cancel_requested','late','failed','cancelled','interrupted','expired','conflict']);
const label=(name,identifier)=>`${name} · ${identifier.slice(0,8)}`;
const author=a=>a?Object.fromEntries(['kind','actorId','name','toolId'].filter(k=>Object.hasOwn(a,k)).map(k=>[k,a[k]])):null;
const link=o=>({objectId:o.objectId,name:o.name,label:o.label,type:o.type,path:o.path,episodeId:o.episodeId,
  ...(o.batchId?{batchId:o.batchId}:{}),...(o.planId?{planId:o.planId}:{})});

// Each existing query is a read-time observation. This aggregate neither saves
// an overview nor claims a transaction spanning these independent Core reads.
export function workspaceNavigation(core,{reader=createMaterialReader(core)}={}) {
  function api(path,p,e) {
    if(path!=='/api/navigation')fail('NOT_FOUND');
    keys(p,['projectId','episode','path','objectId','revisionId','directionId','filesOnly'],['projectId']);
    if(p.filesOnly!==undefined&&typeof p.filesOnly!=='boolean')fail('INVALID_COMMAND');
    if(p.filesOnly&&['path','objectId','revisionId','directionId'].some(k=>Object.hasOwn(p,k)))fail('INVALID_COMMAND');
    if(p.projectId!==e.projectId)fail('PROJECT_NOT_ALLOWED');
    if(Object.hasOwn(p,'path')&&!paths.has(p.path))fail('NAV_ROUTE_MISMATCH');
    for(const [key,code] of [['objectId','NAV_TARGET_NOT_FOUND'],['revisionId','NAV_REVISION_MISMATCH'],['directionId','NAV_DIRECTION_MISMATCH']]) {
      if(Object.hasOwn(p,key))id(p[key],code);
    }
    const q=(type,args={})=>core.query({projectId:e.projectId,type,...args});
    const overview=p.filesOnly?{documents:q('documents'),episodes:q('episodes')}:q('workspaceOverview',{branchId:e.branchId});
    const episodes=overview.episodes.map(x=>({objectId:x.objectId,name:x.name,label:label(x.name,x.objectId),position:x.position,version:x.version}));
    const episode=Object.hasOwn(p,'episode')?p.episode:(episodes.length?'all':'project');
    if(!['all','project'].includes(episode)&&!episodes.some(x=>x.objectId===episode))fail('NAV_SCOPE_MISMATCH');
    const trashed=new Set(q('documentTrashIds')),inScope=o=>episode==='all'||o.episodeId===(episode==='project'?null:episode),included=o=>inScope(o)&&!trashed.has(o.objectId);
    const all=new Map(overview.documents.map(d=>[d.objectId,{
      objectId:d.objectId,name:d.name,label:label(d.name,d.objectId),type:'story',path:'/',episodeId:d.episodeId,
      state:d.state,kind:'Document',purpose:d.purpose
    }]));
    const candidateRecords=new Map(),requestRevisions=new Set();
    const register=(row,type,extra={})=>{
      const object=all.get(row.objectId);
      if(!object)fail('NAV_TARGET_NOT_FOUND');
      Object.assign(object,{type,path:routes[type]},extra);
    };
    for(const row of q('avPlans',{branchId:e.branchId,...(p.filesOnly?{metadataOnly:true}:{})}))register(row,'av',{planId:row.objectId});
    for(const row of reader.registrations(e,{metadataOnly:p.filesOnly===true})){
      const type=row.source==='reuse'?'reuse':row.medium,basis=row.basis;
      register(row,type,{...(row.batchId?{batchId:row.batchId}:{}),planId:basis.planId,materialLocation:{planId:basis.planId,planRevisionId:basis.planRevisionId,requirementId:basis.requirement.requirementId}});
      if(row.initialRevisionId)requestRevisions.add(row.initialRevisionId);
      if(row.source!=='generated')for(const candidate of row.candidates)candidateRecords.set(candidate.revisionId,{candidateId:null,source:row.source==='reuse'?'reuse':row.sourceId});
    }
    for(const row of q('editPlans',{branchId:e.branchId,...(p.filesOnly?{metadataOnly:true}:{})}))register(row,'edit',{planId:row.planId});
    // Media registrations belong to their creation work line. The generic
    // overview spans all Documents, so exclude foreign registrations rather
    // than treating their manifests as ordinary editable story documents.
    const foreignMedia=new Set();
    for(const branch of q('branches')) {
      if(branch.branchId===e.branchId)continue;
      for(const target of reader.registrations({...e,branchId:branch.branchId},{metadataOnly:p.filesOnly===true})){
        if(all.get(target.objectId)?.type==='story'){foreignMedia.add(target.objectId);all.delete(target.objectId);}
      }
    }
    if(p.filesOnly)return {schema:'workspace-files/v1',projectId:e.projectId,episode,episodes,objects:[...all.values()].filter(included).map(({state,...object})=>object)};
    for(const scope of [null,...episodes.map(x=>x.objectId)])for(const shot of q('shots',{episodeId:scope})) {
      all.set(shot.objectId,{objectId:shot.objectId,name:shot.name,label:label(shot.name,shot.objectId),type:'shot',path:'/av',episodeId:shot.episodeId,
        kind:'Shot',state:q('branchObject',{branchId:e.branchId,objectId:shot.objectId})});
    }
    // Explicit kind queries include every page; no arbitrary query route is exposed.
    for(const kind of referenceKinds) {
      let after;
      for(;;) {
        const page=q('objects',{kind,limit:200,...(after?{after}:{})});
        for(const object of page)all.set(object.objectId,{objectId:object.objectId,name:object.name,label:label(object.name,object.objectId),
          type:'reference',path:'/av',episodeId:null,kind,state:q('branchObject',{branchId:e.branchId,objectId:object.objectId})});
        if(page.length<200)break;
        after=page.at(-1).objectId;
      }
    }

    let targetObjectId=p.objectId,requestedRevision;
    if(p.revisionId) {
      try {requestedRevision=q('revision',{revisionId:p.revisionId});}
      catch(error) {if(error.code==='REVISION_NOT_FOUND')fail('NAV_REVISION_MISMATCH');throw error;}
      if(targetObjectId&&requestedRevision.objectId!==targetObjectId)fail('NAV_REVISION_MISMATCH');
      targetObjectId??=requestedRevision.objectId;
    }
    if(p.directionId&&!targetObjectId)fail('NAV_DIRECTION_MISMATCH');
    if(foreignMedia.has(targetObjectId))fail('NAV_SCOPE_MISMATCH');
    const requestedObject=targetObjectId?all.get(targetObjectId):null;
    if(targetObjectId&&!requestedObject)fail('NAV_TARGET_NOT_FOUND');
    if(requestedObject&&!inScope(requestedObject))fail('NAV_SCOPE_MISMATCH');
    if(requestedObject&&p.path&&requestedObject.path!==p.path&&!(p.path==='/materials'&&requestedObject.materialLocation))fail('NAV_ROUTE_MISMATCH');

    const objects=[...all.values()].filter(included);
    const runByCandidate=new Map(),runs=[],attention=[];
    for(const row of q('executionRuns')) {
      const binding=row.spec.binding,object=all.get(binding.documentId);
      if(binding.branchId!==e.branchId||!object||!included(object))continue;
      const run=q('executionRun',{runId:row.runId});
      const workItems=run.workItems.map(w=>{
        if(w.candidateId)runByCandidate.set(w.candidateId,run.runId);
        const attempts=w.attempts.map(a=>{
          if(a.candidateId)runByCandidate.set(a.candidateId,run.runId);
          const runtime=a.runtime?{status:a.runtime.status,diagnostic:a.runtime.diagnostic,
            late:!!a.runtime.delivery?.late,hasObservation:!!a.runtime.observation,hasPartialObservation:!!a.runtime.partialObservation,hasDelivery:!!a.runtime.delivery}:null;
          const status=runtime?.status??a.status;
          if(exceptional.has(status)||exceptional.has(a.status)||a.error)attention.push({
            ...link(object),revisionId:w.binding.expectedHead,runId:run.runId,workId:w.workId,attemptId:a.attemptId,
            status,workStatus:w.status,attemptStatus:a.status,runtimeStatus:runtime?.status??null,
            diagnostic:runtime?.diagnostic??a.error??null,error:a.error??null
          });
          return {attemptId:a.attemptId,ordinal:a.ordinal,status:a.status,candidateId:a.candidateId,error:a.error,runtime};
        });
        if(!attempts.length&&exceptional.has(w.status))attention.push({...link(object),revisionId:w.binding.expectedHead,runId:run.runId,
          workId:w.workId,attemptId:null,status:w.status,workStatus:w.status,attemptStatus:null,runtimeStatus:null,diagnostic:null,error:null});
        return {workId:w.workId,ordinal:w.ordinal,status:w.status,candidateId:w.candidateId,attempts};
      });
      runs.push({...link(object),runId:run.runId,branchId:e.branchId,status:run.status,responsibility:run.spec.responsibility,workItems});
    }

    const saved=[],pending=[];
    for(const object of objects) {
      // reviewHistory is ordered by durable event sequence, including restore.
      const decisions=new Map();
      for(const decision of q('reviewHistory',{branchId:e.branchId,objectId:object.objectId})) {
        if(['approveRevision','rejectRevision'].includes(decision.action))decisions.set(decision.revisionId,decision.action==='approveRevision'?'approved':'rejected');
      }
      object.revisions=q('revisions',{objectId:object.objectId}).map(revision=>({
        revisionId:revision.revisionId,branchId:revision.branchId,contentHash:revision.contentHash,
        parentRevisionIds:revision.parentRevisionIds,author:author(revision.author),
        reviewStatus:decisions.get(revision.revisionId)??'unreviewed',isAdopted:object.state.selection===revision.revisionId
      }));
      for(const revision of object.revisions) {
        const roles=[];
        if(object.state.head===revision.revisionId)roles.push('head');
        if(object.state.selection===revision.revisionId)roles.push('selection');
        if(roles.length)saved.push({...link(object),revisionId:revision.revisionId,reviewStatus:revision.reviewStatus,isAdopted:revision.isAdopted,roles});
        if(object.kind!=='Document'||revision.branchId!==e.branchId||requestRevisions.has(revision.revisionId)||revision.isAdopted||revision.reviewStatus!=='unreviewed')continue;
        let candidate=candidateRecords.get(revision.revisionId);
        if(!candidate) {
          try {
            const record=q('candidateForRevision',{revisionId:revision.revisionId});
            if(record.status==='accepted'&&record.binding.branchId===e.branchId)candidate={candidateId:record.candidateId,source:'agent'};
          } catch(error) {if(error.code!=='CANDIDATE_NOT_FOUND')throw error;}
        }
        if(candidate)pending.push({...link(object),revisionId:revision.revisionId,...candidate,runId:runByCandidate.get(candidate.candidateId)??null});
      }
    }

    if(requestedObject&&trashed.has(requestedObject.objectId)){const history=q('reviewHistory',{branchId:e.branchId,objectId:requestedObject.objectId}),reviews=new Map(history.filter(r=>['approveRevision','rejectRevision'].includes(r.action)).map(r=>[r.revisionId,r.action==='approveRevision'?'approved':'rejected']));requestedObject.trashed=true;requestedObject.revisions=q('revisions',{objectId:requestedObject.objectId}).map(r=>({revisionId:r.revisionId,branchId:r.branchId,contentHash:r.contentHash,parentRevisionIds:r.parentRevisionIds,author:author(r.author),reviewStatus:reviews.get(r.revisionId)??'unreviewed',isAdopted:requestedObject.state.selection===r.revisionId}));}
    let target=null;
    if(requestedObject) {
      const revision=p.revisionId?requestedObject.revisions.find(r=>r.revisionId===p.revisionId):null;
      if(p.revisionId&&!revision)fail('NAV_REVISION_MISMATCH');
      let direction=null;
      if(p.directionId) {
        if(requestedObject.kind!=='Document')fail('NAV_DIRECTION_MISMATCH');
        const document=core.queryForMember({projectId:e.projectId,type:'workspaceDocument',branchId:e.branchId,objectId:requestedObject.objectId},e.session);
        const match=document.directions.find(d=>d.branchId===p.directionId);
        if(!match)fail('NAV_DIRECTION_MISMATCH');
        direction={branchId:match.branchId,name:match.name,label:label(match.name,match.branchId),sourceRevisionId:match.sourceRevisionId,head:match.head};
      }
      target={...requestedObject,revisionId:p.revisionId??null,directionId:p.directionId??null,revision,direction};
    }
    const member=e.members.find(m=>m.actorId===e.actorId);
    return {schema:'workspace-navigation/v1',project:{projectId:overview.project.projectId,name:overview.project.name,version:overview.project.version},
      branch:{branchId:overview.branch.branchId,name:overview.branch.name,version:overview.branch.version},
      member:{actorId:e.actorId,name:member.name},actions:[...e.actions],episodes,episode,objects,saved,pending,attention,runs,target};
  }
  return {api};
}
