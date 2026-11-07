// Shared with /write. This is a recovery buffer, never a second authority for
// drafts, decisions or executions. Every client is permanently actor-scoped.
export const uncertain=e=>e.network||['CONNECTION_UNCERTAIN','SESSION_EXPIRED','FORBIDDEN','INVALID_MEMBER_SESSION'].includes(e.code);
export const draftIdentity=({projectId,objectId,branchId})=>`draft/${projectId}/${objectId}/${branchId}`;
const clone=value=>JSON.parse(JSON.stringify(value));
const inputsOf=xs=>(xs??[]).map(({objectId,revisionId,role})=>({objectId,revisionId,role}));
const sameInputs=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function createWritingClient({actorId,storage,invoke,uid=()=>crypto.randomUUID(),onStorageError=()=>{}}){
  if(!actorId)throw Error('MEMBER_REQUIRED');
  const key=part=>'writing/v1/'+actorId+'/'+part;
  const get=part=>{try{return JSON.parse(storage.getItem(key(part)));}catch{return null;}};
  const put=(part,value)=>{try{value===null?storage.removeItem(key(part)):storage.setItem(key(part),JSON.stringify(value));}catch(error){onStorageError(error);}};
  const replaceIf=(part,original,next)=>{if(JSON.stringify(get(part))!==JSON.stringify(original))return false;put(part,next);return true;};
  const removeIf=(part,original)=>replaceIf(part,original,null);
  const inflight=new Map();
  return Object.freeze({actorId,key,get,put,replaceIf,removeIf,uid,invoke,operation(name,method,input){
    if(inflight.has(name))return inflight.get(name);
    const pending=get('request/'+name)??clone({method,input});put('request/'+name,pending);
    const work=(async()=>{try{const result=await invoke(pending.method,clone(pending.input));removeIf('request/'+name,pending);return result;}
      catch(error){if(!uncertain(error)&&!['organizeCreation','transferCreationSource','attachCreationResult','startCreation','takeoverCreation','prepareStoryDraft'].includes(pending.method))removeIf('request/'+name,pending);throw error;}})();inflight.set(name,work);
    work.then(()=>inflight.delete(name),()=>inflight.delete(name));return work;
  }});
}

export function createDraftController({client,onChange=()=>{}}){
  let epoch=0,current=null,saving=null;
  const publish=()=>onChange(current);
  const persist=()=>{if(current&&(current.dirty||current.needsReload||client.get('request/'+current.key))){current.bufferRecord={text:current.text,inputs:current.inputs,sourcesChanged:current.sourcesChanged,baseRevisionId:current.baseRevisionId,expectedDraftVersion:current.version,scroll:current.scroll,needsReload:current.needsReload};client.put(current.key,current.bufferRecord);}};
  const controller={get current(){return current;},get saving(){return !!saving;},
    open(document,branchId){
      epoch++;saving=null;
      const path=document.directions.find(d=>d.branchId===branchId);if(!path)throw Object.assign(Error('NAV_DIRECTION_MISMATCH'),{code:'NAV_DIRECTION_MISMATCH'});
      const scope={projectId:document.project.projectId,objectId:document.document.objectId,branchId},key=draftIdentity(scope),buffer=client.get(key);
      const baseText=path.draft?.text??document.revisions.find(r=>r.revisionId===path.head)?.content.text??'';
      const baseInputs=inputsOf(path.draft?.inputs??document.revisions.find(r=>r.revisionId===path.head)?.inputs);
      current={...scope,key,inputs:buffer?.inputs??baseInputs,baseInputs,sourcesChanged:buffer?.sourcesChanged===true,text:buffer?.text??baseText,baseText,baseRevisionId:buffer?buffer.baseRevisionId:path.draft?path.draft.baseRevisionId:path.head,version:buffer?.expectedDraftVersion??path.draft?.version??0,scroll:buffer?.scroll??0,needsReload:buffer?.needsReload===true,status:'saved',bufferRecord:buffer};
      current.dirty=current.text!==baseText||!sameInputs(current.inputs,baseInputs);current.status=current.needsReload?'conflict':current.dirty||client.get('request/'+key)?'unconfirmed':'saved';publish();return current;
    },
    edit(text,scroll=current?.scroll??0){if(!current)return;current.text=text;current.scroll=scroll;current.dirty=text!==current.baseText||!sameInputs(current.inputs,current.baseInputs);current.status=current.needsReload?'conflict':current.dirty?'unconfirmed':'saved';persist();publish();},
    chooseInputs(inputs){if(!current)return;current.inputs=clone(inputsOf(inputs));current.sourcesChanged=true;current.dirty=current.text!==current.baseText||!sameInputs(current.inputs,current.baseInputs);current.status=current.needsReload?'conflict':current.dirty?'unconfirmed':'saved';persist();publish();},
    preserve: persist,
    clear(){persist();epoch++;current=null;saving=null;publish();},
    async save(){
      if(saving)return saving;if(!current)return;
      if(current.needsReload)throw Object.assign(Error('DRAFT_CONFLICT'),{code:'DRAFT_CONFLICT'});
      const ticket=epoch,target=current;
      const work=(async()=>{
        while(ticket===epoch&&(target.dirty||client.get('request/'+target.key))){
          const pending=client.get('request/'+target.key),text=pending?.input.text??target.text,inputs=pending?pending.input.inputs:(target.sourcesChanged?clone(target.inputs):undefined);
          const input={projectId:target.projectId,objectId:target.objectId,branchId:target.branchId,commandId:client.uid(),baseRevisionId:target.baseRevisionId,expectedDraftVersion:target.version,text,...(inputs===undefined?{}:{inputs})};
          target.status='saving';publish();
          try{const result=await client.operation(target.key,'saveDraft',input);if(ticket!==epoch)return;
            target.baseRevisionId=result.baseRevisionId;target.version=result.version;target.baseText=text;if(inputs!==undefined)target.baseInputs=clone(inputs);target.dirty=target.text!==text||!sameInputs(target.inputs,target.baseInputs);target.status=target.dirty?'unconfirmed':'saved';
            if(target.dirty)persist();else {client.removeIf(target.key,target.bufferRecord);target.bufferRecord=null;}publish();
          }catch(error){if(ticket!==epoch)return;
            target.needsReload=['HEAD_CONFLICT','DRAFT_CONFLICT','DRAFT_BASE_CONFLICT'].includes(error.code);target.status=target.needsReload?'conflict':'unconfirmed';persist();publish();throw error;
          }
        }
      })();saving=work;try{await work;}finally{if(ticket===epoch)saving=null;}
    },
    async flush(){if(!current)return;persist();await controller.save();if(current?.needsReload)throw Object.assign(Error('DRAFT_CONFLICT'),{code:'DRAFT_CONFLICT'});},
    get unsettled(){return !!current&&(current.dirty||current.needsReload||!!saving||!!client.get('request/'+current.key));}
  };return controller;
}

// Keep exact choices when the head changes, a poll returns or a view remounts.
// Missing revisions remain selected and are rejected by the authority, never
// silently upgraded to a new head or automatically replaced with a draft.
export function createMaterialSelection(client,key){
  let choices=client.get(key)??{};
  return {choose(documentId,revisionId,selected,baseline){choices={...choices,[documentId]:{revisionId,selected,...(baseline?{baseline}:{})}};client.put(key,choices);},
    rows(documents){const rows=documents.filter(d=>d.revisions.length).map(d=>({...d,documentId:d.document.objectId,baseline:choices[d.document.objectId]?.baseline,revisionId:choices[d.document.objectId]?.revisionId??d.state.head??d.revisions[0].revisionId,selected:choices[d.document.objectId]?.selected===true}));
      for(const [documentId,c]of Object.entries(choices))if(c.selected&&!rows.some(d=>d.documentId===documentId))rows.push({document:{objectId:documentId,name:'所选材料暂不可读 · '+documentId.slice(0,8)},documentId,revisionId:c.revisionId,selected:true,revisions:[],state:{head:null,selection:null}});
      return rows;
    },
    selected(){return Object.entries(choices).filter(([,c])=>c.selected).map(([documentId,c])=>({documentId,revisionId:c.revisionId,...(c.baseline?{baseline:c.baseline}:{})}));}
  };
}
