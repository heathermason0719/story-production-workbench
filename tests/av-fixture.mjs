import { shotFixture } from './shots-fixture.mjs';
import { newId } from '../src/core.mjs';
export function avFixture(t,serial=false){const s=shotFixture(t,serial);const text='你好。你好。';const script=s.revision(s.doc.objectId,text,[s.rev.revisionId]);
 const shots=[0,3].map(start=>s.core.execute(s.shotCommand({}, {revisionId:script.revisionId,contentHash:script.contentHash,start,end:start+3,text:'你好。'})));
 const ref=(kind,name,parentId=null)=>s.core.execute(s.command('createAVReference',{kind,name,parentId,text:'合成'+name,branchId:s.branch}));
 const character=ref('Character','甲'),appearance=ref('Variant','红衣',character.objectId),otherAppearance=ref('Variant','蓝衣',character.objectId),voice=ref('VoiceProfile','低沉',character.objectId),otherVoice=ref('VoiceProfile','轻快',character.objectId),location=ref('Location','车站');
 const reference=r=>({objectId:r.objectId,revisionId:r.revisionId,contentHash:r.contentHash});
 const create=(name='方案')=>s.core.execute(s.command('createAVPlan',{name,branchId:s.branch,episodeId:s.episode?.objectId??null,shotIds:shots.map(s=>s.objectId)}));
 const proposal=(look=appearance,sound=voice)=>({schema:'av-plan/v1',projectId:s.projectId,episodeId:s.episode?.objectId??null,shots:shots.map((s,i)=>({shotId:s.objectId,description:'镜头'+i,references:i===0?[{role:'character',...reference(character)},{role:'appearance',...reference(look)},{role:'location',...reference(location)}]:[]})),cues:[{cueId:newId(),kind:'dialogue',shotIds:[shots[0].objectId],source:{shotId:shots[0].objectId,start:0,end:3,text:'你好。'},voice:reference(sound),instruction:'第一句低声说'},{cueId:newId(),kind:'dialogue',shotIds:[shots[1].objectId],source:{shotId:shots[1].objectId,start:3,end:6,text:'你好。'},voice:reference(otherVoice),instruction:'第二句回应'}],requirements:[{requirementId:newId(),targetType:'shot',targetId:shots[0].objectId,medium:'image',description:'车站近景',references:[]}]});
 const save=(objectId,body,head=null)=>s.core.execute(s.command('saveAVRevision',{objectId,branchId:s.branch,expectedHead:head,proposal:body}));
 const query=objectId=>s.query('avPlan',{objectId,branchId:s.branch});
 return {...s,script,shots,character,appearance,otherAppearance,voice,otherVoice,location,reference,create,proposal,save,plan:query};}
