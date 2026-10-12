import { setup } from './p0b-support.mjs';
export function shotFixture(t,serial=false) {
  const s=setup(t);
  const episode=serial?s.core.execute(s.command('createEpisode',{name:'同名集',position:12})):null;
  const doc=s.core.execute(s.command('createDocument',{name:'局部剧本',purpose:'script',episodeId:episode?.objectId??null}));
  const rev=s.revision(doc.objectId,'甲😀进门。\n乙重复。\n乙重复。');
  return {...s,episode,doc,rev,shotCommand:(extra={},source={})=>s.command('createShot',{
    name:'同名镜头',displayNumber:1,episodeId:episode?.objectId??null,position:1,
    source:{documentId:doc.objectId,documentVersion:doc.version,revisionId:rev.revisionId,contentHash:rev.contentHash,start:1,end:2,text:'😀',...source},...extra})};
}
