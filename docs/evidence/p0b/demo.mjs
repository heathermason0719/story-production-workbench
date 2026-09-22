import { Core,newId } from '../../../src/core.mjs';
import { mkdtempSync,rmSync,readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const fixture=JSON.parse(readFileSync(new URL('./fixture.json',import.meta.url),'utf8'));
const root=mkdtempSync(join(tmpdir(),'p0b-demo-'));
try {
  const projectId=newId(),members=fixture.members.map(name=>({actorId:newId(),name,uid:process.getuid()}));
  const core=new Core(root,{members,confirm:async(_view,challenge)=>challenge});
  const c=(type,payload)=>({projectId,commandId:newId(),type,expectedVersion:null,payload});
  const q=(type,args={})=>core.query({projectId,type,...args});
  core.execute(c('createProject',{name:fixture.project}));
  const objectId=core.execute(c('createObject',{kind:'Document',name:'合成剧本'})).objectId;
  const branchId=core.execute(c('createBranch',{name:'主线',fromBranchId:null,expectedSourceVersion:null})).branchId;
  const state=()=>q('branchObject',{branchId,objectId});
  const make=(text,parents)=>core.execute(c('createRevision',{branchId,objectId,parentRevisionIds:parents,expectedHead:state().head,content:{schema:'text/v1',text},inputs:[]}));
  const a=make(fixture.texts[0],[]),b=make(fixture.texts[1],[a.revisionId]);
  const proposed=state();
  const human=async(type,payload,member=0)=>{
    const cmd=c(type,payload),session=core.openReviewSession(projectId,members[member].actorId);
    return core.execute({...cmd,approvalToken:await core.confirmReview(cmd,session)});
  };
  const adopt=async(revisionId)=>{
    const p={branchId,objectId,revisionId,expectedSelection:state().selectionVersion,baseline:'current',reason:fixture.reason};
    await human('approveRevision',p);return human('adoptRevision',p);
  };
  await adopt(a.revisionId);
  const fork=core.execute(c('createBranch',{name:fixture.branch,fromBranchId:branchId,expectedSourceVersion:q('branch',{branchId}).version}));
  await adopt(b.revisionId);const rollback=await adopt(a.revisionId);
  await human('setLock',{branchId,objectId,revisionId:a.revisionId,expectedSelection:state().selectionVersion,locked:true,reason:'合成锁定'});
  let lockedRefusal;
  try {core.execute(c('previewRevision',{branchId,objectId,revisionId:b.revisionId}));}catch(e){lockedRefusal=e.code;}
  console.log(JSON.stringify({scope:'Synthetic P0b, no actual human acceptance or generation',projectId,objectId,
    candidates:q('revisions',{objectId}).map(r=>({revisionId:r.revisionId,contentHash:r.contentHash,text:r.content.text})),
    beforeAdoption:proposed,rollback,lockedRefusal,finalState:state(),
    forkState:q('branchObject',{branchId:fork.branchId,objectId}),history:q('selectionHistory',{branchId,objectId}),
    decisions:q('reviewHistory',{branchId,objectId}),events:q('events',{limit:200}).map(e=>({sequence:e.sequence,type:e.type}))},null,2));
}finally {rmSync(root,{recursive:true,force:true});}
