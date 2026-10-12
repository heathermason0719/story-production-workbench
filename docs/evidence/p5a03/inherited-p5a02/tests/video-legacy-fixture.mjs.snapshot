import { mediaFixture } from './media-fixture.mjs';
import { localPNG,localSource } from './local-images-fixture.mjs';
import { fakeImageProvider } from '../src/fake-image-provider.mjs';
import { hash } from '../src/contracts.mjs';
import { join } from 'node:path';

// Populated P4a/P4a-09 state built solely through original trusted APIs. The
// video layer is still empty here, so removing its tables yields a real v14
// predecessor with image, authorization, unknown and human history intact.
export async function videoLegacyFixture(t,serial=false){
 const s=await mediaFixture(t,serial),generated=s.batch.targets[0].objectId;
 const first=s.prepare(),done=await s.run(first.workId);await s.adopt(generated,done.received.revisionId);
 const p=await s.authorize(),two=s.prepare(generated,p),lost=fakeImageProvider(join(s.root,'fake-ledger.sqlite'),{mode:'lost-response'});
 await s.run(two.workId,p,lost);
 s.control('setUserOverride',{text:'保留原图像取消意图',scope:{branchId:s.branch,documentIds:[generated],responsibility:'image'},mode:'cancel',rule:null,expiresAt:null,supersedes:[],startRevisionId:null});
 const other=s.batch.targets[1].objectId,p2=await s.authorize([other]),unknown=s.prepare(other,p2);await s.run(unknown.workId,p2,lost);
 const session=s.core.openReviewSession(s.projectId,s.members[0].actorId);
 const receive=(seed,objectId=null,expectedHead=null)=>{const bytes=localPNG(seed);return s.core.receiveLocalImage(s.command('receiveLocalImage',{branchId:s.branch,planId:s.planObject.objectId,planRevisionId:s.planRevision.revisionId,requirementId:s.body.requirements[0].requirementId,objectId,expectedHead,contentHash:hash(bytes),source:localSource}),session,bytes);};
 const local=receive(40),second=receive(41,local.objectId,local.revisionId);await s.adopt(local.objectId,local.revisionId);
 await s.human('rejectRevision',{branchId:s.branch,objectId:local.objectId,revisionId:second.revisionId,expectedSelection:1,baseline:'current',reason:'旧本地图片拒用记录保全'});
 return {...s,legacy:{generated,localObjectId:local.objectId,unknownRunId:unknown.runId,cancelRunId:two.runId}};
}
