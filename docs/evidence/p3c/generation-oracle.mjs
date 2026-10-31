import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {productionRelations} from './oracle.mjs';

// Independent relational oracle: reads original tables and content bytes. It
// never uses production-model, the production inspector or backup validators.
export function generationRelations(tables,blobs){
 const prior=productionRelations(tables,blobs),digest=b=>createHash('sha256').update(b).digest('hex');
 const content=h=>{assert.ok(blobs[h]);const bytes=Buffer.from(blobs[h],'base64');assert.equal(digest(bytes),h);return JSON.parse(bytes);};
 const revision=id=>{const r=tables.revisions.find(r=>r.id===id);assert.ok(r);return {...r,body:content(r.content_hash)};};
 const records=tables.creation_requests.map(r=>({id:r.id,actor:r.actor_id,...JSON.parse(r.intent)})),generations=records.filter(r=>['production-generation/v1','production-generation/v2'].includes(r.schema));assert.ok(generations.length);
 let acceptedModels=0,registeredModels=0,stopped=0,repairs=0;
 for(const g of generations){
  assert.equal(g.id,g.request.commandId);assert.ok(g.request.maxCalls>0);const stop=records.find(r=>r.schema==='production-generation-stop/v1'&&r.generationId===g.id),save=records.find(r=>['production-request/v2','production-request/v3'].includes(r.schema)&&r.generationId===g.id),handoff=save&&records.find(r=>r.schema==='production-handoff/v1'&&r.requestId===save.id);
  if(save)assert.equal(save.schema,g.schema==='production-generation/v1'?'production-request/v2':'production-request/v3');
  const event=tables.events.find(e=>e.command_id===g.id);assert.equal(event?.type,'recordProductionGeneration');const planId=JSON.parse(event.result).planId,versions=tables.creation_plan_versions.filter(v=>v.plan_id===planId);const v=versions.find(v=>v.version===1);assert.ok(v);const plan=JSON.parse(v.payload);assert.equal(v.actor_id,g.actor);
  // Compare the first frozen start even if its model result was rejected or
  // stopped before binding. Candidate-only checks miss those valid histories.
  const starts=records.filter(r=>r.prepared&&r.request?.planId===planId&&r.request.expectedPlanVersion===1).sort((a,b)=>tables.events.find(e=>e.command_id===a.id).sequence-tables.events.find(e=>e.command_id===b.id).sequence),start=starts[0];assert.ok(start);assert.equal(start.actor,g.actor);assert.equal(start.request.maxCalls,g.request.maxCalls);assert.equal(start.request.expiresAt,g.request.expiresAt);assert.deepEqual(start.request.selection,g.request.selection);
  const bindings=tables.creation_plan_bindings.filter(b=>b.plan_id===planId).map(b=>({id:b.id,...JSON.parse(b.payload)}));
  if(stop){stopped++;assert.equal(stop.actor,g.actor);assert.ok(stop.reason.trim());assert.equal(handoff,undefined);assert.ok(tables.events.find(e=>e.command_id===stop.id).sequence>event.sequence);}
  if(g.previous){repairs++;const old=records.find(r=>r.schema==='production-handoff/v1'&&r.handoffId===g.previous.handoffId&&r.version===g.previous.version);assert.ok(old);assert.deepEqual(g.request.repair.shotKeys,g.pieces.map(p=>p.shotKey));for(const p of g.pieces){const s=old.shots.find(s=>s.key===p.shotKey);assert.ok(s);assert.equal(s.start,p.source.start);assert.equal(s.end,p.source.end);}}
  for(const piece of g.pieces){
   const target=plan.targets.find(t=>t.id===piece.id);assert.ok(target&&target.role==='production');assert.equal(target.operation.schema,g.schema==='production-generation/v1'?'production-conversion/v1':'production-conversion/v2');assert.deepEqual(target.operation.source,piece.source);assert.deepEqual(target.context,[{targetId:piece.sourceId,kind:'range',start:piece.source.start,length:piece.source.end-piece.source.start}]);
   const source=revision(piece.source.revisionId);assert.equal(source.object_id,piece.source.documentId);assert.equal(source.content_hash,piece.source.contentHash);const binding=bindings.filter(b=>b.targetId===piece.id&&b.origin==='automatic').sort((a,b)=>tables.events.find(e=>e.command_id===a.id).sequence-tables.events.find(e=>e.command_id===b.id).sequence)[0];if(!binding){assert.equal(handoff,undefined);continue;}
   assert.equal(binding.origin,'automatic');const candidateRow=tables.agent_candidates.find(c=>c.id===binding.candidateId);assert.ok(candidateRow);const c=JSON.parse(candidateRow.payload);assert.equal(c.schema,'agent-candidate/v2');assert.equal(c.status,'accepted');assert.equal(c.revisionId,binding.revisionId);assert.equal(c.creationResult.schema,'production-model-result/v1');assert.deepEqual(c.creationResult.draft.sources,[piece.source]);const raw=JSON.parse(c.output.text);assert.equal(raw.schema,'production-model/v1');assert.equal(c.revisionOutput.schema,'text/v1');assert.ok(c.revisionOutput.text.startsWith('# '));assert.doesNotMatch(c.revisionOutput.text,/"schema"\s*:/);assert.deepEqual(revision(c.revisionId).body,c.revisionOutput);
   const authority=tables.production_authorizations.find(a=>a.id===binding.authorizationId);assert.ok(authority);const a=JSON.parse(authority.payload);assert.equal(a.creation.planVersionId,v.id);assert.equal(a.limits.maxCalls,g.request.maxCalls);assert.equal(a.executor.configuration.accountId,g.request.selection.accountId);assert.equal(a.executor.model,g.request.selection.model);assert.ok(a.creation.targetIds.includes(piece.id));
   const points=Array.from(source.body.text),cues=c.creationResult.draft.shots.flatMap(s=>s.cues);for(const cue of cues.filter(c=>c.start!==null))assert.equal(cue.text,points.slice(cue.start,cue.end).join(''));
   // Fixture-specific independent expected occurrences. Same words twice must
   // retain different positions, and the reply must preserve its own speaker.
   const chosen=points.slice(piece.source.start,piece.source.end).join(''),expected=[...chosen.matchAll(/“([^”]+)”/gu)].map(m=>({text:m[1],start:piece.source.start+Array.from(chosen.slice(0,m.index+1)).length}));
   assert.equal(cues.filter(c=>c.kind==='dialogue').length,expected.length);for(const e of expected)assert.equal(cues.filter(c=>c.kind==='dialogue'&&c.text===e.text&&c.start===e.start).length,1);
   acceptedModels++;
  }
  if(handoff){registeredModels++;assert.equal(handoff.actor,g.actor);assert.deepEqual(handoff.sources,g.sources);assert.equal(handoff.version,g.previous?g.previous.version+1:1);assert.ok(g.pieces.every(p=>bindings.some(b=>b.targetId===p.id)));}
 }
 return {...prior,generations:generations.length,acceptedModels,registeredModels,stoppedGenerations:stopped,modelRepairs:repairs};
}
