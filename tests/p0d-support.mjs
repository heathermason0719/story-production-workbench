import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { newId } from '../src/core.mjs';
export const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
export function facts(directory) {
  const db=new DatabaseSync(join(directory,'metadata.sqlite'),{readOnly:true});
  try {
    return Object.fromEntries(db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map(({name})=>{
      const rows=db.prepare(`SELECT * FROM "${name}"`).all().map(row=>{
        const r={...row};
        // v21 null is the exact legacy inheritance sentinel, not a source fact.
        // Keep non-null source metadata in every comparison; dedicated migration
        // tests separately verify the installed columns and null backfill.
        if(['working_drafts','edit_conflicts'].includes(name)&&r.source_inputs===null)delete r.source_inputs;
        if(name==='review_sessions') delete r.token_hash;
        if(name==='approval_grants') {delete r.token_hash;delete r.session_hash;}
        if(name==='execution_attempts') delete r.lease_key_hash;
        return r;
      }).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b),'en'));
      return [name,rows];
    }));
  } finally {db.close();}
}
export function contentBytes(directory) {
  return Object.fromEntries(readdirSync(join(directory,'blobs')).sort().map(file=>[file,readFileSync(join(directory,'blobs',file)).toString('base64')]));
}
export async function richFixture(s) {
  const objectId=s.object(), a=s.revision(objectId,'第一稿，保留所有历史');
  const b=s.revision(objectId,'第二稿，随后回退',[a.revisionId]);
  await s.adopt(objectId,a.revisionId);
  await s.adopt(objectId,b.revisionId,s.branch,1);
  await s.adopt(objectId,a.revisionId);
  const fork=s.core.execute(s.command('createBranch',{name:'独立探索',fromBranchId:s.branch,expectedSourceVersion:s.query('branch',{branchId:s.branch}).version}));
  const c=s.revision(objectId,'分支未采用候选',[b.revisionId],[],fork.branchId);
  s.core.execute(s.command('previewRevision',{branchId:fork.branchId,objectId,revisionId:c.revisionId}));
  await s.human('setLock',{branchId:s.branch,objectId,revisionId:a.revisionId,expectedSelection:3,locked:true,reason:'保留第一稿'});
  const dependent=s.object('Document','准确引用');
  s.revision(dependent,'依赖第一稿',[],[{objectId,revisionId:a.revisionId,role:'script'}]);
  const source={namespace:newId(),sourceProject:'旧作品',sourceSnapshot:'快照一',format:'writer-text',files:[{sourceKey:'old-1',path:'作品-v1-正文.md',content:'原始导入正文\r\n保留换行\n',documentKey:'old-script',version:1,episodeNumber:null}]};
  const importCommand=s.command('importLegacy',{branchId:s.branch,source,expectedPlanHash:s.query('dryRunImport',{branchId:s.branch,source}).planHash});
  const receipt=s.core.execute(importCommand);
  const source2=structuredClone(source);source2.sourceSnapshot='快照二';source2.files[0]={...source.files[0],sourceKey:'old-2',version:2,content:'原始第二稿\n'};
  s.core.execute(s.command('importLegacy',{branchId:s.branch,source:source2,expectedPlanHash:s.query('dryRunImport',{branchId:s.branch,source:source2}).planHash}));
  const directory=join(s.root,s.projectId), bytes=Buffer.concat([Buffer.from('事务回滚后留下的完整内容'),Buffer.from([0,255,128,13,10])]);
  writeFileSync(join(directory,'blobs',digest(bytes)),bytes);
  writeFileSync(join(directory,'blobs','.pending-'+newId()),Buffer.from('写入中断的实际字节'));
  const session=s.core.openReviewSession(s.projectId,s.members[0].actorId);
  const command=s.command('approveRevision',{branchId:s.branch,objectId,revisionId:b.revisionId,expectedSelection:4,baseline:'current',reason:'尚未消费的明确批准'});
  const token=await s.core.confirmReview(command,session);
  return {directory,objectId,a,b,c,receipt,importCommand,session,token,command,expected:{projectId:s.projectId,tables:facts(directory),blobs:contentBytes(directory)}};
}
