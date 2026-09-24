import { workspaceFixture } from './workspace-fixture.mjs';
import { newId } from '../src/core.mjs';

export async function organizationFixture(parent) {
  const f=await workspaceFixture(parent);
  for(const p of f.projects) {
    const cmd=(type,payload)=>({projectId:p.projectId,commandId:newId(),type,expectedVersion:null,payload});
    p.support=[];
    for(const purpose of ['reference','setting','outline']) {
      const d=f.core.execute(cmd('createDocument',{name:'同名创作材料',purpose,episodeId:null}));
      f.core.execute(cmd('createRevision',{branchId:p.branchId,objectId:d.objectId,parentRevisionIds:[],expectedHead:null,content:{schema:'text/v1',text:`合成${purpose}正文`},inputs:[]}));p.support.push(d);
    }
    if(!p.serial)continue;
    p.episodes=f.core.query({projectId:p.projectId,type:'episodes'});
    for(const position of [2,30])p.episodes.push(f.core.execute(cmd('createEpisode',{name:'重复的集名',position})));
    p.extra=[];
    for(const episodeId of [p.episodes[1].objectId,p.episodes[0].objectId,null]) {
      const d=f.core.execute(cmd('createDocument',{name:'同名剧本方案',purpose:'script',episodeId}));
      const r=f.core.execute(cmd('createRevision',{branchId:p.branchId,objectId:d.objectId,parentRevisionIds:[],expectedHead:null,content:{schema:'text/v1',text:episodeId===null?'未采用方案 · 不应出现在正式正文':`合成分集 ${episodeId} 的正式正文`},inputs:[]}));p.extra.push({...d,revision:r});
      if(episodeId!==null){
        const session=f.core.openReviewSession(p.projectId,f.member.actorId);
        for(const type of ['approveRevision','adoptRevision']){const c=cmd(type,{objectId:d.objectId,branchId:p.branchId,revisionId:r.revisionId,expectedSelection:0,baseline:'current',reason:'合成多集连续阅读基线'});f.core.execute({...c,approvalToken:await f.core.confirmReview(c,session)});}
        f.core.execute(cmd('createRevision',{branchId:p.branchId,objectId:d.objectId,parentRevisionIds:[r.revisionId],expectedHead:r.revisionId,content:{schema:'text/v1',text:'未采用方案 · 不应出现在正式正文'},inputs:[]}));
      }
    }
  }
  return f;
}
