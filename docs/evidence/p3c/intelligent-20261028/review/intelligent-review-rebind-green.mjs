import {join} from 'node:path';
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {setup} from '../../../../tests/p0b-support.mjs';
import {newId} from '../../../../src/contracts.mjs';
import {createWorkspaceApplication} from '../../../../src/workspace-application.mjs';
import {createWritingService} from '../../../../src/writing-service.mjs';
import {naturalScript,syntheticExecutor,syntheticStart} from '../../../../tests/production-generation-support.mjs';
import {createBackup} from '../../../../src/backup.mjs';
const cleanups=[],s=setup({after:f=>cleanups.push(f)},'tmp/u2/p3c/control'),session=s.core.openReviewSession(s.projectId,s.members[0].actorId),entry={actorId:s.members[0].actorId,projectId:s.projectId,branchId:s.branch,session,members:s.members,actions:['edit','organize','createWriting','controlAgent','executeAgent','approveRevision','adoptRevision']},records=[],writing=createWritingService({core:s.core,runtime:{executor:syntheticExecutor},start:syntheticStart({records,holds:new Map()})}),app=createWorkspaceApplication({core:s.core,writingService:writing,reviewHost:()=>s.core}),context=app.createContext({actorId:entry.actorId,entries:new Map([[s.projectId,entry]])});
const call=(method,input={})=>app.invoke(context,{version:'workbench/writing/v1',method,input:{projectId:s.projectId,...input}}),report={};
try{
 const documentId=s.core.execute(s.command('createDocument',{name:'合成短片',purpose:'script',episodeId:null})).objectId,revision=s.revision(documentId,naturalScript),request={commandId:newId(),title:'合成镜头',instruction:'保留所有对白并设计镜头',sources:[{objectId:documentId,revisionId:revision.revisionId}],selection:null,maxCalls:1,expiresAt:null};
 await call('startProductionGeneration',request);let done;for(let i=0;i<300;i++){done=await call('readProductionGeneration',{commandId:request.commandId});if(done.status==='complete')break;await new Promise(r=>setTimeout(r,10));}if(done.status!=='complete')throw Error(JSON.stringify(done));
 createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'before-backup')});report.beforeBackup='pass';
 const plan=await call('readCreationPlan',{planId:done.planId}),target=plan.targets.find(t=>t.role==='production');report.planListed=(await call('listCreationPlans')).some(p=>p.planId===done.planId);
 const attached=await call('attachCreationResult',{commandId:newId(),planId:done.planId,expectedPlanVersion:plan.version,targetId:target.id,reference:{objectId:target.objectId,revisionId:target.binding.revisionId,branchId:target.branchId}});report.attachedOrigin=attached.origin;
 try{createBackup({root:s.root,projectId:s.projectId,destination:join(s.root,'after-backup')});report.afterBackup='pass';}catch(e){report.afterBackup=e.code??e.message;report.stack=e.stack;}
 report.generationState=(await call('readProductionGeneration',{commandId:request.commandId})).status;report.externalCalls=0;report.syntheticModelCalls=records.length;assert.equal(report.afterBackup,'pass');assert.equal(report.attachedOrigin,'human');assert.equal(report.generationState,'complete');report.ok=true;
}finally{await writing.close();app.close();for(const f of cleanups.reverse())f();writeFileSync('tmp/u2/p3c/control/intelligent-review-rebind-green.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));}
