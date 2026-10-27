import {fail} from '../src/contracts.mjs';
import {materialSourcePort} from '../src/material-source.mjs';
import {inspectPNG} from '../src/image-codec.mjs';

// An isolated prospective domain, installed by trusted test composition only.
// Production schema, Revision and page controllers do not enumerate this kind.
export function isolatedContactSource(){return materialSourcePort({id:'isolated-contact-image',source:'local',schemas:['isolated-contact-image/v1'],tables:['isolated_image_targets','isolated_image_receipts'],targets:'isolated_image_targets',receipts:'isolated_image_receipts',receiptMode:'revision',medium:'image',list:(q,branchId)=>q('isolatedImageTargets',{branchId}),read:(q,m)=>q('isolatedImageBytes',{objectId:m.reference.objectId,revisionId:m.reference.revisionId}),inspect:(_kind,bytes)=>inspectPNG(bytes)});}

export function isolatedContactGuards(){return {id:'isolated-contact-image',revision(db,p){if(db.prepare('SELECT 1 FROM isolated_image_targets WHERE object_id=?').get(p.objectId))fail('ISOLATED_IMAGE_RECEIPT_REQUIRED');},review(db,p){if(db.prepare('SELECT 1 FROM isolated_image_targets WHERE object_id=?').get(p.objectId)&&!db.prepare('SELECT 1 FROM isolated_image_receipts WHERE object_id=? AND revision_id=?').get(p.objectId,p.revisionId))fail('ISOLATED_IMAGE_RECEIPT_REQUIRED');}};}
