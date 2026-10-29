import {fail} from './contracts.mjs';
import {reuseRevisionPort} from './media-reuse.mjs';
import {editRevisionPort} from './edit-plan.mjs';
import {avRevisionPort} from './audiovisual.mjs';
import {generatedRevisionPort} from './media-dispatch.mjs';
import {localImageRevisionPort} from './local-images.mjs';
import {localAudioRevisionPort} from './local-audio.mjs';

const required=['reuse','edit','av','generated-media','local-image','local-audio'];
export function productionRevisionPorts(){return [reuseRevisionPort(),editRevisionPort(),avRevisionPort(),generatedRevisionPort(),localImageRevisionPort(),localAudioRevisionPort()];}
// Order is deliberate: it preserves the original typed validation precedence.
// Generic Revision never interprets a source's schema, receipt or provider.
export function assembleRevisionGuards(ports,{required:expected=required}={}){
 const ids=new Set();for(const p of ports){if(ids.has(p?.id))fail('REVISION_GUARD_DUPLICATE');if(!p||typeof p.id!=='string'||typeof p.revision!=='function'||(p.review!==null&&typeof p.review!=='function')||p.reviewInputs!==undefined&&typeof p.reviewInputs!=='function')fail('INVALID_REVISION_GUARD');ids.add(p.id);}for(const id of expected)if(!ids.has(id))fail('REVISION_GUARD_MISSING',{domain:id});
 const installed=Object.freeze([...ports]);return Object.freeze({revision(db,p,actor){for(const port of installed)port.revision(db,p,actor);},review(db,p){for(const port of installed)port.review?.(db,p);},reviewInputs(db,p){const found=installed.map(port=>port.reviewInputs?.(db,p)??null).filter(x=>x!==null);if(found.length>1)fail('REVISION_GUARD_AMBIGUOUS');return found[0]??null;}});
}
export const validateTypedRevision=(...args)=>assembleRevisionGuards(productionRevisionPorts()).revision(...args);
export const validateTypedReview=(...args)=>assembleRevisionGuards(productionRevisionPorts()).review(...args);
export const typedReviewInputStatus=(...args)=>assembleRevisionGuards(productionRevisionPorts()).reviewInputs(...args);
