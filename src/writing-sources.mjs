import {keys,id,name,fail,canonical,hash} from './contracts.mjs';
import {revision} from './revisions.mjs';
// Null means the pre-v21 inheritance contract. [] is an explicit clear.
export const writingSourceSchema=`
ALTER TABLE working_drafts ADD COLUMN source_inputs TEXT;
ALTER TABLE edit_conflicts ADD COLUMN source_inputs TEXT;
PRAGMA user_version=21;`;
export function validateSourceInputs(inputs){
 if(!Array.isArray(inputs)||inputs.length>200)fail('INVALID_SOURCE_INPUTS');const seen=new Set();
 for(const x of inputs){keys(x,['objectId','revisionId','role'],['objectId','revisionId','role'],'INVALID_SOURCE_INPUTS');id(x.objectId);id(x.revisionId);name(x.role);if(seen.has(x.objectId))fail('DUPLICATE_INPUT');seen.add(x.objectId);}
}
export function resolveSourceInputs(db,objectId,inputs){
 validateSourceInputs(inputs);return inputs.map(x=>{if(x.objectId===objectId)fail('SELF_REFERENCE');const r=revision(db,x.revisionId,x.objectId);if(r.content.schema!=='text/v1')fail('UNKNOWN_CONTENT_SCHEMA');return {...x,contentHash:r.contentHash};});
}
export const rawSourceInputs=inputs=>inputs.map(({objectId,revisionId,role})=>({objectId,revisionId,role}));
export function validateWritingSourceFacts(rows){
 for(const d of [...(rows.working_drafts??[]),...(rows.edit_conflicts??[])]){
  const events=(rows.events??[]).filter(e=>['saveDraft','saveDraftVersion','createDirection','createRevision'].includes(e.type)).map(e=>({...e,result:JSON.parse(e.result)})).sort((a,b)=>a.sequence-b.sequence);
  const event=d.command_id?events.find(e=>e.command_id===d.command_id):events.filter(e=>e.result.objectId===d.object_id&&e.result.branchId===d.branch_id&&e.result.author?.actorId===d.actor_id&& !e.result.conflict).at(-1);
  if(event?.result.sourceInputsHash&&hash(d.source_inputs??'null')!==event.result.sourceInputsHash)fail('WRITING_SOURCE_RELATION_MISMATCH');
  if(d.source_inputs==null)continue;
  let inputs;try{inputs=JSON.parse(d.source_inputs);}catch{fail('WRITING_SOURCE_RELATION_MISMATCH');}
  validateSourceInputs(rawSourceInputs(inputs));
  if(canonical(inputs)!==d.source_inputs)fail('WRITING_SOURCE_RELATION_MISMATCH');
  for(const x of inputs){const r=rows.revisions.find(r=>r.id===x.revisionId&&r.object_id===x.objectId);if(x.objectId===d.object_id||!r||r.content_hash!==x.contentHash)fail('WRITING_SOURCE_RELATION_MISMATCH');}
 }
}
