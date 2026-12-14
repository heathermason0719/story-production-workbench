// The map is a projection of existing work. Its only persistent preferences are
// locations. Drafts, selected revisions and frozen production sources stay separate.
import {draftIdentity} from './writing-client.js';
import {quickDraftName} from './studio-presentation.js';

export function projectTitle(name,idea){
  if(name?.trim())return name.trim();
  const line=String(idea??'').trim().split(/[\n。！？!?]/u,1)[0].replace(/^[\s#]+/u,'').replace(/\p{Cc}/gu,' ').trim();
  return Array.from(line).slice(0,20).join('')||'未命名作品';
}
export function filmLibrary(documents,processIds=[],section=()=>null){
  const process=new Set(processIds),main=documents.filter(d=>!d.trashed&&!process.has(d.objectId));
  const setting=main.filter(d=>d.purpose==='setting');
  const sound=main.filter(d=>d.purpose==='reference'&&(section(d.objectId)==='sound'||/^声音笔记(?: \d+)?$/u.test(d.name)));
  const fields=new Map(setting.map(d=>[d.objectId,section(d.objectId)]));
  const filed=(d,id,excluded)=>{
    const saved=fields.get(d.objectId);
    return saved==='characters'||saved==='scenes'?saved===id:!excluded.test(d.name);
  };
  return {
    all:main,
    story:main.filter(d=>!['script','setting'].includes(d.purpose)&&!sound.includes(d)),sound,
    script:main.filter(d=>d.purpose==='script'),
    // Legacy setting notes have no person/location discriminator. Keep them
    // discoverable in both places, with the actual names, never invent entities.
    characters:setting.filter(d=>filed(d,'characters',/^(场景|地点|场地)[ ·｜：]/u)),
    scenes:setting.filter(d=>filed(d,'scenes',/^(人物|角色)[ ·｜：]/u)),
  };
}
export function chooseScript(scripts,place={},cut=null,shotKey=null){
  const explicit=scripts.find(d=>d.objectId===place?.objectId);
  if(explicit)return explicit;
  const shot=cut?.draft?.shots.find(s=>s.key===shotKey);
  const sources=cut?.draft?.sources??cut?.sources??[];
  const linked=shot&&sources.find(s=>s.key===shot.sourceKey);
  const inCut=d=>sources.some(s=>d.objectId===s.documentId);
  const inEpisode=d=>d.episodeId&&d.episodeId===place?.episode;
  return scripts.find(d=>d.objectId===linked?.documentId)
    ??scripts.find(d=>inEpisode(d)&&inCut(d))
    ??scripts.find(inCut)??scripts.find(inEpisode)
    ??scripts.find(d=>d.hasDraft||d.revisionId)??scripts[0]??null;
}
export function chooseCut(handoffs,script,lastId,documents){
  const forScript=(s)=>script&&s.documentId===script.objectId;
  const ids=new Set(documents.filter(d=>!d.trashed).map(d=>d.objectId));
  const related=s=>ids.has(s.documentId)&&(!script||forScript(s));
  const candidates=handoffs.filter(h=>h.sources?.some(related));
  return candidates.find(h=>h.id===lastId)
    ??candidates.find(h=>h.sources.some(s=>forScript(s)&&s.revisionId===script.revisionId))
    ??candidates[0]??null;
}

const refs=items=>(items??[]).map(({objectId,revisionId,role})=>({objectId,revisionId,role}));
const sameInputs=(a,b)=>JSON.stringify(refs(a))===JSON.stringify(refs(b));
export function manuscript(record,local=null){
  const {project,document,story}=record,{objectId}=document,{projectId}=project;
  const path=record.directions.find(d=>d.branchId===story.branchId);
  const revision=record.revisions.find(r=>r.revisionId===story.revisionId)??null;
  const live=local?.projectId===projectId&&local.objectId===objectId&&local.branchId===story.branchId?local:null;
  const draft=live??path?.draft,text=draft?.text??revision?.content.text??'';
  const changed=draft!=null&&(!revision||text!==revision.content.text||!sameInputs(revision.inputs,draft.inputs));
  return {projectId,objectId,branchId:story.branchId,document,documentVersion:story.documentVersion,
    text,revision,changed,version:draft?.version??0,baseRevisionId:draft?draft.baseRevisionId:story.revisionId,
    inputs:refs(draft?.inputs??revision?.inputs),unconfirmed:Boolean(live?.dirty||live?.needsReload)};
}

// Called only for an explicit creative action. A read, tab change, or comparison
// never produces a revision. Capture the exact displayed draft or stop in place.
export async function screenplaySource(shown,{client,route,read,active=()=>true}){
  const {projectId,objectId,branchId}=shown;
  if(shown.document.purpose!=='script'||projectId!==route.projectId||!shown.text.trim())throw Error('先写下这一场的剧本。');
  const fresh=manuscript(await read(objectId));
  if(!active()||fresh.document.trashed||fresh.objectId!==objectId||fresh.projectId!==projectId||
      fresh.documentVersion!==shown.documentVersion||fresh.branchId!==branchId||
      fresh.revision?.revisionId!==shown.revision?.revisionId||fresh.text!==shown.text||
      !sameInputs(shown.inputs,fresh.inputs))throw Error('剧本有变化，重新打开地图看一眼，再排分镜。');
  if(!fresh.changed&&fresh.revision)return {objectId,revisionId:fresh.revision.revisionId};
  if(!branchId||fresh.baseRevisionId!==(fresh.revision?.revisionId??null))throw Error('有另一份修改，请先回到剧本核对。');
  const key=draftIdentity({projectId,objectId,branchId});
  if(client.get('request/retain/'+key)||client.get('request/'+key)||client.get(key))throw Error('上次保存还没核对完，请先回到剧本。');
  const versionName=quickDraftName(fresh.text,fresh.revision?.content.text);
  const result=await client.operation('retain/'+key,'retainVersion',{
    ...(versionName?{versionName}:{}),
    projectId,objectId,branchId,commandId:client.uid(),expectedDraftVersion:fresh.version,
  });
  return {objectId,revisionId:result.revisionId};
}
