import { avFixture } from './av-fixture.mjs';
import { hash } from '../src/contracts.mjs';
import { syntheticPNG } from '../src/image-codec.mjs';
export const localSource={description:'合成工程 fixture；不是获准真实创作样例',creator:null,origin:null,permission:'仅本机工程测试'};
export async function localFixture(t,serial=false){
 const s=avFixture(t,serial),plan=s.create(),body=s.proposal(),planRevision=s.save(plan.objectId,body);
 for(const i of planRevision.inputs)await s.adopt(i.objectId,i.revisionId);await s.adopt(plan.objectId,planRevision.revisionId);
 const session=s.core.openReviewSession(s.projectId,s.members[0].actorId);
 const command=(bytes,objectId=null,expectedHead=null,extra={})=>s.command('receiveLocalImage',{branchId:s.branch,planId:plan.objectId,planRevisionId:planRevision.revisionId,requirementId:body.requirements[0].requirementId,objectId,expectedHead,contentHash:hash(bytes),source:localSource,...extra});
 const receive=(bytes,c=command(bytes))=>s.core.receiveLocalImage(c,session,bytes);
 return {...s,planObject:plan,body,planRevision,session,localCommand:command,receive};
}
export const localPNG=seed=>syntheticPNG(32,32,seed);
