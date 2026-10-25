import {createWritingAdapter} from './writing-api.js';
const fail=code=>{throw Object.assign(Error(code),{code});};
// Only existing reads are reachable from this facade. It has no model catalog,
// generic invocation, draft, review or execution surface.
export function createStudioAdapter({fetchImpl=globalThis.fetch.bind(globalThis)}={}) {
  const writing=createWritingAdapter({fetchImpl});
  const navigation=async input=>{
    let data;try{data=await(await fetchImpl('/api/navigation',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)})).json();}
    catch{fail('CONNECTION_UNCERTAIN');}
    if(!data.ok)fail(data.error.code);return data.result;
  };
  return Object.freeze({connect:writing.connect,session:()=>writing.invoke('inspectSession'),projects:()=>writing.invoke('listProjects'),async read(position){
    const {projectId,objectId,revisionId,directionId,episode}=position;
    const input={projectId};for(const [k,v]of Object.entries({objectId,revisionId,directionId,episode}))if(v)input[k]=v;
    const [catalog,listing]=await Promise.all([navigation(input),writing.invoke('listDocuments',{projectId})]);
    let document=null,revision=null;const canonical={...position,episode:catalog.episode};
    if(objectId&&catalog.target?.type==='story') {
      document=await writing.invoke('readDocument',{projectId,objectId});
      if(document.project.projectId!==projectId||document.document.objectId!==objectId)fail('NAV_TARGET_NOT_FOUND');
      const direction=document.directions.find(d=>d.branchId===(directionId??document.branch.branchId));
      if(!direction)fail('NAV_DIRECTION_MISMATCH');
      canonical.directionId=direction.branchId;canonical.revisionId=revisionId??direction.head??null;
      if(canonical.revisionId){revision=document.revisions.find(r=>r.revisionId===canonical.revisionId);if(!revision)fail('NAV_REVISION_MISMATCH');}
    }
    return {position:canonical,catalog,listing,document,revision};
  }});
}
