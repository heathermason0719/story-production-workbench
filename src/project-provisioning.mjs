import { mkdirSync,lstatSync,readFileSync,readdirSync,writeFileSync,linkSync,unlinkSync,openSync,fsyncSync,closeSync } from 'node:fs';
import { join } from 'node:path';
import { Core } from './core.mjs';
import { canonical,hash,id,keys,name,fail,newId } from './contracts.mjs';
import { creatorCommandId } from './controlled-creator.mjs';
import { documentPurposes } from './creation.mjs';

export function privateDirectory(path){
  mkdirSync(path,{recursive:true,mode:0o700});const s=lstatSync(path);
  if(!s.isDirectory()||s.isSymbolicLink()||s.uid!==process.getuid()||(s.mode&0o077))fail('UNTRUSTED_PROVISIONING_DIRECTORY');
}
export function readPrivate(path){
  const s=lstatSync(path);if(!s.isFile()||s.isSymbolicLink()||s.uid!==process.getuid()||(s.mode&0o077))fail('UNTRUSTED_PROVISIONING_RECORD');
  return JSON.parse(readFileSync(path,'utf8'));
}
export function immutableRecord(directory,file,value){
  const path=join(directory,file),temporary=join(directory,'.'+newId());
  writeFileSync(temporary,canonical(value),{flag:'wx',mode:0o600});const fd=openSync(temporary,'r');try{fsyncSync(fd);}finally{closeSync(fd);}
  try{linkSync(temporary,path);}catch(e){if(e.code!=='EEXIST')throw e;if(canonical(readPrivate(path))!==canonical(value))fail('IDEMPOTENCY_CONFLICT');}
  finally{unlinkSync(temporary);}
  const dir=openSync(directory,'r');try{fsyncSync(dir);}finally{closeSync(dir);}
  return value;
}

// Operator capability, separate from ordinary member edit/organize permission.
// Only stable request identity and connection configuration live here. Content,
// initialization receipts, revisions and all later work live in the original Core.
export function createProjectProvisioner({core,privateDirectory:directory,owner,fault=()=>{}}){
  id(owner.actorId);name(owner.name);if(owner.uid!==process.getuid())fail('PROJECT_PROVISIONING_DENIED');
  privateDirectory(core.root);
  privateDirectory(directory);const intents=join(directory,'provisioning'),projects=join(directory,'projects');privateDirectory(intents);privateDirectory(projects);
  const actions=['edit','organize','approveRevision','adoptRevision','controlAgent','executeAgent','createWriting'];
  return Object.freeze({owner:structuredClone(owner),projects:()=>readdirSync(projects).filter(f=>/^[0-9a-f-]{36}\.json$/.test(f)).sort().map(f=>readPrivate(join(projects,f)).project),
    create:(p,actorId)=>{
      if(actorId!==owner.actorId)fail('PROJECT_PROVISIONING_DENIED');
      keys(p,['commandId','name','format','episodeName','idea','targetName','purpose'],['commandId','name','format','episodeName','idea','targetName','purpose'],'INVALID_PROJECT_REQUEST');
      id(p.commandId);name(p.name);name(p.targetName);
      if(!['short','serial'].includes(p.format)||!documentPurposes.includes(p.purpose))fail('INVALID_PROJECT_REQUEST');
      if(p.format==='serial')name(p.episodeName);else if(p.episodeName!==null)fail('INVALID_PROJECT_REQUEST');
      if(typeof p.idea!=='string'||!p.idea.trim()||Buffer.byteLength(p.idea)>65536)fail('INVALID_PROJECT_IDEA');
      const projectId=creatorCommandId(p.commandId,owner.actorId+':project');
      immutableRecord(intents,p.commandId+'.json',{schema:'provisioning-intent/v1',commandId:p.commandId,actorId,projectId,fingerprint:hash(canonical(p))});fault('intent-recorded');
      const command=(type,payload,step)=>({projectId,commandId:creatorCommandId(p.commandId,step),type,expectedVersion:null,payload});
      core.execute(command('createProject',{name:p.name},'project'));fault('project-created');
      const branchId=core.execute(command('createBranch',{name:'初稿',fromBranchId:null,expectedSourceVersion:null},'branch')).branchId;fault('branch-created');
      const episodeId=p.format==='serial'?core.execute(command('createEpisode',{name:p.episodeName,position:1},'episode')).objectId:null;
      const intentId=core.execute(command('createDocument',{name:'故事想法',purpose:'intent',episodeId:null},'intent')).objectId;fault('intent-created');
      const host=new Core(core.root,{members:[owner],confirm:()=>{fail('UI_CONFIRMATION_REQUIRED');}}),session=host.openReviewSession(projectId,actorId);
      const intentRevisionId=host.executeHumanRevision(command('createRevision',{objectId:intentId,branchId,expectedHead:null,parentRevisionIds:[],content:{schema:'text/v1',text:p.idea},inputs:[]},'idea'),session).revisionId;fault('idea-saved');
      const targetId=core.execute(command('createDocument',{name:p.targetName,purpose:p.purpose,episodeId},'target')).objectId;fault('target-created');
      const receipt={projectId,branchId,episodeId,intentId,intentRevisionId,targetId};
      const project={projectId,branchId,members:[structuredClone(owner)],access:[{actorId,actions}]};
      fault('before-connect');immutableRecord(projects,projectId+'.json',{project,receipt});fault('connected');
      return receipt;
    }
  });
}
