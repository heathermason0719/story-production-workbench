import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Core, newId } from '../src/core.mjs';

// Only synthetic data. Also usable for an operator-owned local demo.
export async function workspaceFixture(directory) {
  const root=join(directory,'projects');mkdirSync(root);
  const member={actorId:newId(),name:'合成创作者',uid:process.getuid()},members=[member];
  const core=new Core(root,{members,confirm:async(_v,c)=>c}),projects=[];
  for(const serial of [false,true]) {
    const projectId=newId(),cmd=(type,payload)=>({projectId,commandId:newId(),type,expectedVersion:null,payload});
    core.execute(cmd('createProject',{name:serial?'连载 · 风的来信':'短片 · 雨夜微光'}));
    const branch=core.execute(cmd('createBranch',{name:'主创作线',fromBranchId:null,expectedSourceVersion:null}));
    const episode=serial?core.execute(cmd('createEpisode',{name:'第十二集 · 来信',position:12})):null;
    const doc=core.execute(cmd('createDocument',{name:serial?'来信剧本':'雨夜剧本',purpose:'script',episodeId:episode?.objectId??null}));
    core.execute(cmd('createDocument',{name:'创作意图',purpose:'intent',episodeId:null}));
    const session=core.openReviewSession(projectId,member.actorId);
    const edit=(text,head=null)=>core.executeHumanRevision(cmd('createRevision',{objectId:doc.objectId,branchId:branch.branchId,parentRevisionIds:head?[head]:[],expectedHead:head,content:{schema:'text/v1',text},inputs:[]}),session);
    const first=edit('夜。窗外下着雨。\n她把信放在灯下。');
    for(const type of ['approveRevision','adoptRevision']) {const c=cmd(type,{objectId:doc.objectId,branchId:branch.branchId,revisionId:first.revisionId,expectedSelection:0,baseline:'current',reason:'合成初稿基线'});core.execute({...c,approvalToken:await core.confirmReview(c,session)});}
    const candidate=edit('夜。窗外下着雨。\n她拆开信，迟迟没有开口。',first.revisionId);
    projects.push({projectId,branchId:branch.branchId,members,objectId:doc.objectId,first,candidate,serial});
  }
  const policy={actorId:member.actorId,projects:projects.map(({projectId,branchId,members})=>({projectId,branchId,members}))};
  const policyFile=join(directory,'workspace-policy.json');writeFileSync(policyFile,JSON.stringify(policy,null,2),{mode:0o600,flag:'wx'});
  return {root,policy,policyFile,projects,member,core};
}
