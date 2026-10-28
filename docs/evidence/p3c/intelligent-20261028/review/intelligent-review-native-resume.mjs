import {join} from 'node:path';
import {writeFileSync} from 'node:fs';
import {setup} from '../../../../tests/p0b-support.mjs';
import {newId} from '../../../../src/contracts.mjs';
import {createWorkspaceApplication} from '../../../../src/workspace-application.mjs';
import {createWritingService} from '../../../../src/writing-service.mjs';
import {syntheticExecutor} from '../../../../tests/production-generation-support.mjs';
import {facts} from '../../../../tests/p0d-support.mjs';
const cleanups=[],s=setup({after:f=>cleanups.push(f)},'tmp/u2/p3c/control'),session=s.core.openReviewSession(s.projectId,s.members[0].actorId),entry={actorId:s.members[0].actorId,projectId:s.projectId,branchId:s.branch,session,members:s.members,actions:['edit','organize','createWriting','controlAgent','executeAgent','approveRevision','adoptRevision']};
let externalStarts=0,writing,app,report={};
const proxy=new Proxy(s.core,{get(t,k){const v=t[k];if(k==='execute')return c=>{if(c.type==='createContextSnapshot')throw Object.assign(Error('synthetic crash before snapshot'),{code:'SYNTHETIC_INTERRUPTION'});return v.call(t,c);};return typeof v==='function'?v.bind(t):v;}});
const start=async()=>{externalStarts++;throw Error('must never reach executor');};
try{
 writing=createWritingService({core:proxy,runtime:{executor:syntheticExecutor},start});app=createWorkspaceApplication({core:proxy,writingService:writing,reviewHost:()=>s.core});const context=app.createContext({actorId:entry.actorId,entries:new Map([[s.projectId,entry]])}),call=(method,input={})=>app.invoke(context,{version:'workbench/writing/v1',method,input:{projectId:s.projectId,...input}});
 const d=s.core.execute(s.command('createDocument',{name:'合成依据',purpose:'reference',episodeId:null})).objectId,r=s.revision(d,'一段合成想法'),organized=await call('organizeCreation',{commandId:newId(),title:'原先尚未完成的创作',instruction:'整理成一份大纲',basis:{objectId:d,revisionId:r.revisionId,branchId:s.branch},episodeIds:[],output:'outline',existing:[]});
 const launched=await call('startCreation',{commandId:newId(),planId:organized.planId,expectedPlanVersion:1,selection:null,maxCalls:1,expiresAt:null});await new Promise(r=>setTimeout(r,100));
 s.core.controlHost([{actorId:entry.actorId,actions:['revoke']}]).execute({...s.command('revokeProductionAuthorization',{authorizationId:launched.authorizationId,text:'明确撤销此旧创作许可'}),expectedVersion:s.query('projectControl').version},session);
 await writing.close();app.close();
 const before=facts(join(s.root,s.projectId));report.preflight={runningAttempts:before.execution_attempts.filter(r=>r.status==='running').length,unresolvedDispatches:before.execution_dispatches.filter(r=>['reserved','submitted','unknown','cancel_requested'].includes(r.status)).length,unresolvedDiscussions:before.discussion_turns.filter(r=>['submitted','running','unknown','cancel_requested'].includes(r.status)).length,typedProductionGeneration:before.creation_requests.filter(r=>String(JSON.parse(r.intent).schema??'').startsWith('production-generation')).length,revoked:true,unboundTargets:1,acceptedByNativeQuiescentRule:true};
 writing=createWritingService({core:s.core,runtime:{executor:syntheticExecutor},start});writing.resumeCreations([entry]);await writing.close();
 const after=facts(join(s.root,s.projectId));report.changedTables=Object.keys(before).filter(k=>JSON.stringify(before[k])!==JSON.stringify(after[k]));report.contextSnapshotsBefore=before.context_snapshots.length;report.contextSnapshotsAfter=after.context_snapshots.length;report.newEvents=after.events.filter(e=>!before.events.some(b=>b.command_id===e.command_id)).map(e=>e.type);report.externalStarts=externalStarts;
}finally{await writing?.close();app?.close();for(const f of cleanups.reverse())f();writeFileSync('tmp/u2/p3c/control/intelligent-review-native-resume.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));}
