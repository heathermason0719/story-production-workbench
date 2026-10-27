import {validateMaterialReference} from './material-source.mjs';
import {fail} from './contracts.mjs';
import {imageMaterialSource} from './media.mjs';
import {videoMaterialSource} from './video.mjs';
import {audioMaterialSource} from './audio.mjs';
import {localImageMaterialSource} from './local-images.mjs';
import {localAudioMaterialSource} from './local-audio.mjs';
import {reusedMaterialSource} from './media-reuse.mjs';

const required=['generated-image','generated-video','generated-audio','local-image','local-audio','reused-media'];
// Trusted, finite assembly. No transport exposes factories or registrations.
export function productionMaterialSources(){return [imageMaterialSource(),videoMaterialSource(),audioMaterialSource(),localImageMaterialSource(),localAudioMaterialSource(),reusedMaterialSource()];}
export function assembleMaterialSources(sources,{required:expected=required}={}){
 const byId=new Map(),bySchema=new Map();
 for(const source of sources){if(byId.has(source?.id))fail('MATERIAL_SOURCE_DUPLICATE');if(!source||typeof source.id!=='string'||!['generated','local','reuse'].includes(source.source)||!['list','medium','manifest','resolve','bytes','inspect','read'].every(k=>typeof source[k]==='function')||!Array.isArray(source.schemas)||!source.schemas.length||!Array.isArray(source.tables))fail('INVALID_MATERIAL_SOURCE');byId.set(source.id,source);for(const schema of source.schemas){if(bySchema.has(schema))fail('MATERIAL_SOURCE_DUPLICATE');bySchema.set(schema,source);}}
 for(const id of expected)if(!byId.has(id))fail('MATERIAL_SOURCE_MISSING',{sourceId:id});
 const owner=schema=>{const source=bySchema.get(schema);if(!source)fail('EDIT_MEDIA_RECEIPT_REQUIRED');return source;};
 return Object.freeze({sources:Object.freeze([...byId.values()]),tables:Object.freeze([...new Set(sources.flatMap(s=>s.tables))]),owner,
  resolve(a,reference,projectId){validateMaterialReference(reference);const revision=a.revision(reference.revisionId);if(!revision||revision.object_id!==reference.objectId||revision.content_hash!==reference.contentHash||a.object(reference.objectId)?.project_id!==projectId)fail('EDIT_REFERENCE_MISMATCH');let manifest;try{manifest=JSON.parse(a.content(revision.content_hash).text);}catch(e){if(e.code)throw e;fail('INVALID_EDIT_PLAN');}return owner(manifest.schema).resolve(a,reference,manifest);},
  read(db,material){return owner(material.manifest.schema).read(db,material);}
 });
}
export const materialSources=()=>assembleMaterialSources(productionMaterialSources());
