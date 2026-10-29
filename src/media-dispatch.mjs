import {fail} from './contracts.mjs';
import {imageProductionPort} from './media.mjs';
import {videoProductionPort} from './video.mjs';
import {audioProductionPort} from './audio.mjs';

// Fixed host composition, not a service locator or a browser/Agent registry.
// Original domain validators and transactional reception remain unchanged.
export function assembleMediaDispatch(ports,{required=['image','video','audio']}={}){
 const ids=new Set();
 for(const p of ports){if(ids.has(p?.id))fail('MEDIA_PORT_DUPLICATE');if(!p||typeof p.id!=='string'||!['owns','binding','submission','receive','revision','review'].every(k=>typeof p[k]==='function')||p.reviewInputs!==undefined&&typeof p.reviewInputs!=='function')fail('INVALID_MEDIA_PORT');ids.add(p.id);}
 for(const id of required)if(!ids.has(id))fail('MEDIA_PORT_MISSING',{medium:id});
 function owner(db,objectId){const found=ports.filter(p=>p.owns(db,objectId));if(found.length>1)fail('MEDIA_TARGET_AMBIGUOUS');return found[0]??null;}
 return Object.freeze({binding(db,b,policy,s){return owner(db,b.documentId)?.binding(db,b,policy,s);},submission(db,b){return owner(db,b.documentId)?.submission(db,b)??null;},receive(db,c,host,request){const p=owner(db,request.binding.documentId);if(!p){if(host.mediaBytes!==undefined)fail('MEDIA_TARGET_REQUIRED');return;}return p.receive(db,c,host,request);},revision(db,p,actor){return owner(db,p.objectId)?.revision(db,p,actor);},review(db,p){return owner(db,p.objectId)?.review(db,p);},reviewInputs(db,p){return owner(db,p.objectId)?.reviewInputs?.(db,p)??null;}});
}
export function productionMediaDispatch(){return assembleMediaDispatch([imageProductionPort(),videoProductionPort(),audioProductionPort()]);}
export const validateMediaBinding=(...args)=>productionMediaDispatch().binding(...args);
export const mediaSubmission=(...args)=>productionMediaDispatch().submission(...args);
export const receiveMedia=(...args)=>productionMediaDispatch().receive(...args);
export const validateMediaRevision=(...args)=>productionMediaDispatch().revision(...args);
export const validateMediaReview=(...args)=>productionMediaDispatch().review(...args);

export function generatedRevisionPort(){return {id:'generated-media',revision:validateMediaRevision,review:validateMediaReview,reviewInputs:(...args)=>productionMediaDispatch().reviewInputs(...args)};}
