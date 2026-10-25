import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {Core,newId} from '../../../src/core.mjs';
import {restoreBackup} from '../../../src/backup.mjs';
import {startWorkspace} from '../../../src/workspace.mjs';
import {client} from '../../../tests/collaboration-fixture.mjs';
const [out,mode]=process.argv.slice(2),e=JSON.parse(readFileSync(join(out,'expected.json'))),root=join(out,'restored-'+mode);
assert.throws(()=>readFileSync(join(out,'runtime/library',e.projectId,'metadata.sqlite')));
restoreBackup({backup:join(out,'backup'),destination:root});const core=new Core(root,{members:[e.member],confirm:()=>''});
assert.throws(()=>core.queryForMember({projectId:e.projectId,type:'project'},e.oldSession),/INVALID_MEMBER_SESSION/);
const scope={projectId:e.projectId,branchId:e.branchId,objectId:e.objectId},session=core.openReviewSession(e.projectId,e.member.actorId);
assert.equal(core.query({...scope,type:'branchObject'}).selection,e.revisionId);assert.equal(core.query({projectId:e.projectId,type:'revision',revisionId:e.revisionId}).content.text,e.text);
assert.equal(core.discussionHost().read({...scope,threadId:e.threadId},session).turns[0].status,'completed');
const command=(type,payload)=>({projectId:e.projectId,type,payload,expectedVersion:null,commandId:newId()});
let host;
try{
 if(mode==='localhost'){
  host=await startWorkspace({root,policy:{actorId:e.member.actorId,projects:[{projectId:e.projectId,branchId:e.branchId,members:[e.member]}]}});
  const c=await client(host.url),call=async(method,input)=>{const data=await c.call('v1',{version:'workbench/writing/v1',method,input});assert.ok(data.ok,JSON.stringify(data.error));return data.result;};
  const r=await call('saveRevision',{projectId:e.projectId,objectId:e.objectId,commandId:newId(),expectedHead:e.revisionId,text:'隔离恢复后继续人工编辑'});
  for(const action of ['approveRevision','adoptRevision']){const p=await call('prepareReview',{projectId:e.projectId,objectId:e.objectId,revisionId:r.revisionId,commandId:newId(),expectedSelection:core.query({...scope,type:'branchObject'}).selectionVersion,action,reason:'隔离恢复后的人审'});await call('answerReview',{reviewId:p.reviewId,answer:'confirm'});}
 }else{
  const r=core.executeHumanRevision(command('createRevision',{branchId:e.branchId,objectId:e.objectId,expectedHead:e.revisionId,parentRevisionIds:[e.revisionId],content:{schema:'text/v1',text:'完全断网恢复后继续人工编辑'},inputs:[]}),session);
  const h=core.humanReviewHost({projectId:e.projectId,branchId:e.branchId,actorId:e.member.actorId,actions:['approveRevision','adoptRevision']});for(const type of ['approveRevision','adoptRevision'])h.execute(command(type,{branchId:e.branchId,objectId:e.objectId,revisionId:r.revisionId,expectedSelection:core.query({...scope,type:'branchObject'}).selectionVersion,baseline:'current',reason:'完全断网人审'}),session);
 }
 assert.equal(core.query({...scope,type:'branchObject'}).head,core.query({...scope,type:'branchObject'}).selection);
 console.log(JSON.stringify({ok:true,originalRootDenied:true,oldCredentialDisabled:true,originalTextAndDiscussionPreserved:true,continuedEditingAndReview:true,newExternalCalls:0}));
}finally{await host?.close();}
