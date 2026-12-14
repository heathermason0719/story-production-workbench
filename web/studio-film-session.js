import {groupCreationDocuments,filmSectionKey} from './studio-state.js';
import {chooseCut,chooseScript,filmLibrary,manuscript} from './studio-film-model.js';
import {draftIdentity} from './writing-client.js';

// One temporary, read-only view of one film. Drop it on close. Do not ask the
// editor to open, flush or resolve a direction in order to look around.
export async function readFilm({view,client,production,editor,place,material,active}){
  const {projectId,routeId}=view.position,scope={projectId,routeId};
  const invoke=(method,input)=>client.invoke(method,{projectId,...input});
  const snapshot=production?.filmSnapshot(projectId,routeId)??{};
  const catalog=async()=>{
    // Even with a live shot buffer, another episode may have its own cut.
    try{return await invoke('readProductionState',{summary:true});}
    catch(e){
      // A running pre-map host may still serve updated static files. It can
      // supply the original production directory but has no compact index.
      if(e.code!=='INVALID_COMMAND')throw e;
      const {handoffs}=await invoke('readProductionState',{routeId});
      return {handoffs:[...handoffs].reverse(),legacy:true};
    }
  };
  const [route,plans,index]=await Promise.all([
    invoke('readStoryRoute',{routeId}),view.creationPlans??view.creationPlansTask??[],
    catalog().catch(()=>null),
  ]);
  if(!active())return;
  const {process}=groupCreationDocuments(route.documents,plans);
  const library=filmLibrary(route.documents,process.map(d=>d.objectId),id=>client.get(filmSectionKey(projectId,id)));
  const story=library.story.find(d=>d.purpose==='intent')??library.story[0];
  const cuts=new Map();
  // One index per map. Looking into another episode reads only the chosen
  // script and its own breakdown, and never changes the editor's address.
  async function inspectScript(browsing=null){
    const position=browsing?{panel:'script',objectId:browsing.objectId,episode:browsing.episodeId}:place;
    const atDesk=['production','materials'].includes(position?.panel);
    const preferred=browsing??library.script.find(d=>d.objectId===position?.objectId)
      ??(!atDesk?library.script.find(d=>d.episodeId&&d.episodeId===position?.episode):null);
    const media=position?.panel==='materials'?material:null;
    const lastId=media?.handoffId??snapshot.handoffId;
    const linked=chooseCut(index?.handoffs??[],preferred,lastId,library.all);
    const legacy=index?.legacy&&!browsing&&(index.handoffs.find(h=>h.id===snapshot.handoffId)??(route.isDefault&&index.handoffs[0]));
    const selected=linked??legacy;
    const here=(!media?.handoffId||media.handoffId===snapshot.value?.id)&&
      (!preferred||snapshot.value?.draft.sources.some(s=>s.documentId===preferred.objectId));
    let cut=here?snapshot.value:null,cutUnavailable=!index&&!cut;
    if(!cut&&selected){
      if(!cuts.has(selected.id))cuts.set(selected.id,invoke('readProduction',{handoffId:selected.id,version:selected.version}));
      try{cut=await cuts.get(selected.id);}
      catch{cuts.delete(selected.id);cutUnavailable=true;}
    }
    if(!active())return;
    const recent=library.all.find(d=>d.objectId===position?.objectId);
    const shots=cut?.draft.shots??[],scenes=cut?.draft.scenes??[],entities=cut?.draft.entities??[];
    const cues=shots.flatMap((shot,index)=>shot.cues.map(cue=>({shot,index,cue})));
    const needs=shots.flatMap((shot,index)=>shot.requirements.map(need=>({shot,index,need})));
    const mediaShot=media?.shotId&&cut?.id===media.handoffId&&shots.find(s=>snapshot.shotIdFor?.(cut,s)===media.shotId);
    const shotKey=mediaShot?.key??(cut&&cut===snapshot.value?snapshot.shotKey:snapshot.storedShot?.(cut));
    const script=chooseScript(library.script,position,cut,atDesk?shotKey:null);
    const matches=shot=>cut?.draft.sources.find(x=>x.key===shot.sourceKey)?.documentId===script?.objectId;
    const focus=shots.find(s=>s.key===shotKey&&(!preferred||matches(s)))??shots.find(matches)??shots[0];
    return {...shared,place:position,script,recent,focus,focusId:snapshot.shotIdFor?.(cut,focus),
      cut,shots,scenes,cues,needs,entities,dirty:Boolean(here&&snapshot.dirty),cutUnavailable};
  }
  const read=objectId=>invoke('readStoryDocument',{routeId,objectId,directionId:null,revisionId:null});
  const cache=new Map();
  function load(d){
    if(!d)return Promise.resolve(null);
    if(!cache.has(d.objectId)){
      const request=read(d.objectId).then(record=>{
        if(record.document.trashed)throw Error('文稿已移到回收站。');
        const value=manuscript(record,editor?.current);
        const key=draftIdentity(value),buffer=value.branchId&&client.get(key);
        if(!buffer||editor?.current?.key===key)return value;
        return manuscript(record,{...buffer,projectId,objectId:value.objectId,branchId:value.branchId,dirty:true});
      }).catch(e=>{cache.delete(d.objectId);throw e;});
      cache.set(d.objectId,request);
    }
    return cache.get(d.objectId);
  }
  const episodes=new Map(view.catalog.episodes.map(e=>[e.objectId,e.name]));
  const shared={scope,route,library,story,inspectScript,episode:d=>episodes.get(d?.episodeId),
    project:view.catalog.project,episodes:view.catalog.episodes,permissions:view.catalog.actions,load,read,
    history:(d,offset)=>invoke('readStoryHistory',{routeId,objectId:d.objectId,offset,limit:12}),
    revision:(d,revisionId)=>invoke('readStoryRevision',{objectId:d.objectId,revisionId}),
  };
  return inspectScript();
}
