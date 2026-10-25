import { readFileSync, lstatSync } from 'node:fs';
import { keys, id, fail } from './contracts.mjs';
import { validateReviewHost } from './review.mjs';
import { memberActions } from './control.mjs';

// Config grants a ceiling; a durable local operator decision may narrow it.
export function currentMemberActions(core,e) {
  const record=core.query({projectId:e.projectId,type:'projectControl'}).history.filter(r=>r.kind==='setMemberPermissions'&&r.payload.actorId===e.actorId).at(-1);
  const configured=e.configuredActions??e.actions;
  return record?configured.filter(a=>record.payload.actions.includes(a)):configured;
}

export function readWorkspacePolicy(path) {
  const stat=lstatSync(path);
  if(!stat.isFile()||stat.isSymbolicLink()||stat.uid!==process.getuid()||(stat.mode&0o077)) fail('UNTRUSTED_MEMBER_POLICY');
  return JSON.parse(readFileSync(path,'utf8'));
}
export function validatePolicy(policy,{provisioningActorId}={}) {
  const multi=Object.hasOwn(policy,'actorIds');
  keys(policy,[multi?'actorIds':'actorId','projects'],[multi?'actorIds':'actorId','projects'],'INVALID_WORKSPACE_POLICY');
  const actorIds=multi?policy.actorIds:[policy.actorId];
  if(!Array.isArray(actorIds)||!actorIds.length||new Set(actorIds).size!==actorIds.length)fail('INVALID_WORKSPACE_POLICY');
  actorIds.forEach(a=>id(a));
  if(provisioningActorId!==undefined&&!actorIds.includes(provisioningActorId))fail('INVALID_WORKSPACE_POLICY');
  if(!Array.isArray(policy.projects)||(!policy.projects.length&&!provisioningActorId)) fail('INVALID_WORKSPACE_POLICY');
  const seen=new Set();
  for(const p of policy.projects) {
    keys(p,['projectId','branchId','members','access','avCodex'],['projectId','branchId','members',...(multi?['access']:[])],'INVALID_WORKSPACE_POLICY');id(p.projectId);id(p.branchId);
    if(Object.hasOwn(p,'avCodex')){keys(p.avCodex,['model','version','reasoningEffort'],['model','version','reasoningEffort'],'INVALID_WORKSPACE_POLICY');if(typeof p.avCodex.model!=='string'||!p.avCodex.model.trim()||typeof p.avCodex.version!=='string'||!p.avCodex.version.trim()||!['low','medium','high'].includes(p.avCodex.reasoningEffort))fail('INVALID_WORKSPACE_POLICY');}
    validateReviewHost({members:p.members,confirm:()=>{}});
    if(seen.has(p.projectId)) fail('INVALID_WORKSPACE_POLICY');seen.add(p.projectId);
    if(p.access){
      if(!Array.isArray(p.access)||new Set(p.access.map(a=>a.actorId)).size!==p.access.length)fail('INVALID_WORKSPACE_POLICY');
      for(const a of p.access){
        keys(a,['actorId','actions'],['actorId','actions'],'INVALID_WORKSPACE_POLICY');
        if(!actorIds.includes(a.actorId)||!p.members.some(m=>m.actorId===a.actorId&&m.uid===process.getuid()))fail('NOT_PROJECT_MEMBER');
        if(!Array.isArray(a.actions)||new Set(a.actions).size!==a.actions.length||a.actions.some(v=>!memberActions.includes(v)))fail('INVALID_WORKSPACE_POLICY');
      }
    }else if(!p.members.some(m=>m.actorId===policy.actorId&&m.uid===process.getuid()))fail('NOT_PROJECT_MEMBER');
  }
  for(const a of actorIds)if(a!==provisioningActorId&&!policy.projects.some(p=>p.access?p.access.some(x=>x.actorId===a):a===policy.actorId))fail('NOT_PROJECT_MEMBER');
  return actorIds;
}
