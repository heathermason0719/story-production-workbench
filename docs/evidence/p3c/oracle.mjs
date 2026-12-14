import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';

// Independent evidence reader: it never calls the production builder, inspector,
// metadata decoder or backup validators to derive expected relationships.
export function productionRelations(tables,blobs){
 const digest=b=>createHash('sha256').update(b).digest('hex');
 const content=h=>{assert.ok(blobs[h],'referenced content exists');const b=Buffer.from(blobs[h],'base64');assert.equal(digest(b),h);return JSON.parse(b);};
 const revision=id=>{const r=tables.revisions.find(r=>r.id===id);assert.ok(r,'referenced revision exists');return {...r,content:content(r.content_hash)};};
 const sourceText=s=>{const r=revision(s.revisionId);assert.equal(r.object_id,s.documentId);assert.equal(r.content_hash,s.contentHash);assert.equal(r.content.schema,'text/v1');return Array.from(r.content.text);};
 const records=tables.creation_requests.map(r=>({id:r.id,actor:r.actor_id,...JSON.parse(r.intent)}));
 const versions=records.filter(r=>r.schema==='production-handoff/v1');assert.ok(versions.length,'a real saved handoff is required');
 const cancellations=records.filter(r=>r.schema==='production-cancellation/v1');for(const stop of cancellations){const original=records.find(r=>r.id===stop.requestId&&['production-request/v1','production-request/v3','production-request/v4'].includes(r.schema)&&!r.generationId);assert.ok(original,'stopped request remains readable');assert.equal(stop.actor,original.actor);assert.equal(stop.handoffId,original.handoffId);assert.equal(stop.expectedVersion,original.expectedVersion);assert.ok(stop.reason.trim());assert.equal(versions.some(v=>v.requestId===stop.requestId),false,'stopped request never completes');const event=tables.events.find(e=>e.command_id===stop.id);assert.equal(event?.type,'recordProductionCancellation');assert.equal(JSON.parse(event.result).cancelledRequestId,stop.requestId);assert.ok(event.sequence>tables.events.find(e=>e.command_id===stop.requestId).sequence);}

 let shotCount=0,cueCount=0,automaticSourceVersions=0;
 for(const m of versions){
  const request=records.find(r=>r.id===m.requestId&&['production-request/v1','production-request/v2','production-request/v3','production-request/v4'].includes(r.schema));assert.ok(request);assert.equal(request.handoffId,m.handoffId);assert.equal(request.expectedVersion+1,m.version);assert.equal(request.actor,m.actor);
  assert.equal(m.plans.length,m.sources.length);
  for(const source of m.sources){
   const points=sourceText(source);assert.ok(source.start>=0&&source.end<=points.length&&source.end>source.start);
   if(source.selection){const row=tables.creation_plan_bindings.find(b=>b.id===source.selection.bindingId);assert.ok(row);const b=JSON.parse(row.payload);assert.equal(b.revisionId,source.revisionId);assert.equal(b.objectId,source.documentId);assert.equal(b.contentHash,source.contentHash);assert.equal(b.origin,source.selection.origin);if(b.origin==='automatic'){assert.ok(b.authorizationId&&b.candidateId);automaticSourceVersions++;}}
   const plan=m.plans.find(p=>p.sourceKey===source.key);assert.ok(plan);const r=revision(plan.revisionId);assert.equal(r.object_id,plan.objectId);assert.equal(r.content_hash,plan.contentHash);const av=JSON.parse(r.content.text);assert.equal(av.schema,'av-plan/v1');assert.equal(av.episodeId,source.episodeId);
   const registration=tables.av_documents.find(p=>p.object_id===plan.objectId);assert.ok(registration);assert.equal(registration.episode_id,source.episodeId);
   const shots=m.shots.filter(s=>s.sourceKey===source.key);assert.deepEqual(JSON.parse(registration.shot_ids),shots.map(s=>s.shotId));assert.deepEqual(av.shots.map(s=>s.shotId),shots.map(s=>s.shotId));
   const spoken=new Set();
   for(const shot of shots){shotCount++;
    const row=tables.shot_sources.find(s=>s.object_id===shot.shotId);assert.ok(row,'every displayed shot is registered');const bound=JSON.parse(row.payload);assert.equal(bound.documentId,source.documentId);assert.equal(bound.revisionId,source.revisionId);assert.equal(bound.contentHash,source.contentHash);assert.equal(bound.episodeId,source.episodeId);assert.equal(bound.start,shot.start);assert.equal(bound.end,shot.end);assert.equal(bound.text,points.slice(shot.start,shot.end).join(''));assert.ok(shot.start>=source.start&&shot.end<=source.end);
    const scene=m.scenes.find(s=>s.key===shot.sceneKey);assert.ok(scene&&scene.sourceKey===source.key&&shot.start>=scene.start&&shot.end<=scene.end);
    for(const cue of shot.cues){cueCount++;const actual=av.cues.find(c=>c.cueId===cue.cueId);assert.ok(actual);assert.deepEqual(actual.shotIds,[shot.shotId]);assert.equal(actual.kind,cue.kind);
     if(cue.start===null)assert.equal(actual.source,null);else{assert.equal(actual.source.shotId,shot.shotId);assert.equal(actual.source.start,cue.start);assert.equal(actual.source.end,cue.end);assert.ok(cue.start>=shot.start&&cue.end<=shot.end);assert.equal(actual.source.text,points.slice(cue.start,cue.end).join(''));const occurrence=cue.kind+':'+cue.start+':'+cue.end;assert.equal(spoken.has(occurrence),false,'each source occurrence appears once');spoken.add(occurrence);}
     if(cue.voiceKey){const voice=m.entities.find(e=>e.key===cue.voiceKey);assert.ok(voice);assert.deepEqual(actual.voice,voice.reference);const vr=revision(voice.reference.revisionId);assert.equal(vr.object_id,voice.reference.objectId);assert.equal(vr.content_hash,voice.reference.contentHash);if(cue.speakerKey){const speaker=m.entities.find(e=>e.key===cue.speakerKey);assert.equal(voice.parentKey,speaker.key);assert.equal(tables.objects.find(o=>o.id===voice.reference.objectId).parent_id,speaker.reference.objectId);}}
    }
    for(const need of shot.requirements){const actual=av.requirements.find(n=>n.requirementId===need.requirementId);assert.ok(actual);assert.equal(actual.medium,need.medium);assert.ok(actual.description.trim());
     if(need.medium==='audio'){const cue=shot.cues.find(c=>c.key===need.cueKey);assert.ok(cue,'audio requirement has an explicit cue');assert.equal(actual.targetType,'cue');assert.equal(actual.targetId,cue.cueId);}else{assert.equal(need.cueKey,null);assert.equal(actual.targetType,'shot');assert.equal(actual.targetId,shot.shotId);}
    }
   }
  }
 }
 return {versions:versions.length,cancelledRequests:cancellations.length,shotReferences:shotCount,cueReferences:cueCount,automaticSourceVersions};
}
