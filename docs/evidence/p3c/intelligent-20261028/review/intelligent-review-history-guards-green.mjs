import {join} from 'node:path';
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {setup} from '../../../../tests/p0b-support.mjs';
import {newId} from '../../../../src/contracts.mjs';
import {createWorkspaceApplication} from '../../../../src/workspace-application.mjs';
import {createWritingService} from '../../../../src/writing-service.mjs';
import {naturalScript,syntheticExecutor,syntheticStart} from '../../../../tests/production-generation-support.mjs';
import {createBackup} from '../../../../src/backup.mjs';
import {facts} from '../../../../tests/p0d-support.mjs';
import {validateProductionFacts} from '../../../../src/production.mjs';
const cleanups=[],s=setup({after:f=>cleanups.push(f)},'tmp/u2/p3c/control'),session=s.core.openReviewSession(s.projectId,s.members[0].actorId),entry={actorId:s.members[0].actorId,projectId:s.projectId,branchId:s.branch,session,members:s.members,actions:['edit','organize','createWriting','controlAgent','executeAgent','approveRevision','adoptRevision']},records=[],writing=createWritingService({core:s.core,runtime:{executor:syntheticExecutor},start:syntheticStart({records,holds:new Map()})}),app=createWorkspaceApplication({core:s.core,writingService:writing,reviewHost:()=>s.core}),context=app.createContext({actorId:entry.actorId,entries:new Map([[s.projectId,entry]])});
const call=(method,input={})=>app.invoke(context,{version:'workbench/writing/v1',method,input:{projectId:s.projectId,...input}}),report={};
try{
 const documentId=s.core.execute(s.command('createDocument',{name:'合成短片',purpose:'script',episodeId:null})).objectId,revision=s.revision(documentId,naturalScript),request={commandId:newId(),title:'合成镜头',instruction:'保留所有对白并设计镜头',sources:[{objectId:documentId,revisionId:revision.revisionId}],selection:null,maxCalls:1,expiresAt:null};
 await call('startProductionGeneration',request);let done;for(let i=0;i<300;i++){done=await call('readProductionGeneration',{commandId:request.commandId});if(done.status==='complete')break;await new Promise(r=>setTimeout(r,10));}if(done.status!=='complete')throw Error(JSON.stringify(done));
 createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'before-backup')});report.beforeBackup='pass';
 const plan=await call('readCreationPlan',{planId:done.planId}),target=plan.targets.find(t=>t.role==='production');report.planListed=(await call('listCreationPlans')).some(p=>p.planId===done.planId);
 const attached=await call('attachCreationResult',{commandId:newId(),planId:done.planId,expectedPlanVersion:plan.version,targetId:target.id,reference:{objectId:target.objectId,revisionId:target.binding.revisionId,branchId:target.branchId}});report.attachedOrigin=attached.origin;
 try{createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'after-backup')});report.afterBackup='pass';}catch(e){report.afterBackup=e.code??e.message;report.stack=e.stack;}
 const rows=facts(join(s.root,s.projectId)),basis=plan.targets.find(t=>t.role==='basis'),cases=[
 ['missing original v1',r=>r.creation_plan_versions.splice(r.creation_plan_versions.findIndex(v=>v.plan_id===done.planId&&v.version===1),1)],
 ['missing original basis',r=>r.creation_plan_bindings.splice(r.creation_plan_bindings.findIndex(b=>b.id===basis.binding.bindingId),1)],
 ['missing original automatic binding',r=>r.creation_plan_bindings.splice(r.creation_plan_bindings.findIndex(b=>b.id===target.binding.bindingId),1)],
 ['missing original authorization',r=>r.production_authorizations.splice(r.production_authorizations.findIndex(a=>a.id===target.binding.authorizationId),1)],
 ['changed original candidate authority',r=>{const c=r.agent_candidates.find(c=>c.id===target.binding.candidateId),p=JSON.parse(c.payload);p.basis.policy.authorizationId=newId();c.payload=JSON.stringify(p);}],
 ['binding after saved output',r=>{const e=r.events.find(e=>e.command_id===target.binding.bindingId);e.sequence=Math.max(...r.events.map(e=>e.sequence))+1;}]
 ];report.corruptClosuresRejected=[];for(const [label,mutate] of cases){const corrupted=structuredClone(rows);mutate(corrupted);assert.throws(()=>validateProductionFacts(corrupted,s.projectId),/PRODUCTION_|CREATION_|CONTROL_/);report.corruptClosuresRejected.push(label);}
 const saved=s.query('productionRecords',{branchId:s.branch}).find(r=>r.intent.schema==='production-request/v2'),{schema,capture,...payload}=saved.intent;
 assert.throws(()=>s.core.executeGeneratedProduction({...s.command('recordProductionRequest',payload),commandId:saved.requestId},session,request.commandId),/CONTROL_NOT_CURRENT|CREATION_BINDING_SUPERSEDED|AUTHORIZATION_REVOKED/);report.currentHumanReselectionFencesAutomaticWrite=true;
 report.generationState=(await call('readProductionGeneration',{commandId:request.commandId})).status;report.externalCalls=0;report.syntheticModelCalls=records.length;assert.equal(report.afterBackup,'pass');assert.equal(report.attachedOrigin,'human');assert.equal(report.generationState,'complete');report.ok=true;
}finally{await writing.close();app.close();for(const f of cleanups.reverse())f();writeFileSync('tmp/u2/p3c/control/intelligent-review-history-guards-green.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));}
