import {filmVersions} from './studio-film-versions.js';

export const filmTabs=[
  ['home','全片'],['story','故事'],['characters','人物'],['scenes','场景'],['script','剧本'],
  ['shots','分镜'],['sound','声音'],['materials','素材'],['screening','试映'],
];
const glyphs={
  home:'M3 4h7v7H3z M14 4h7v5h-7z M3 15h7v5H3z M14 13h7v7h-7z',
  story:'M12 6C9 4 5 4 2 5v14c3-1 7-1 10 1 3-2 7-2 10-1V5c-3-1-7-1-10 1v14',
  characters:'M16 20a7 7 0 00-14 0 M13 8a4 4 0 11-8 0 4 4 0 118 0 M16 5a3 3 0 010 6 M17 14c3 .5 5 3 5 6',
  scenes:'M3 19l6-9 4 5 3-4 5 8H3z M18 6a2 2 0 11-4 0 2 2 0 114 0',
  script:'M15 4H4v17h16V10 M10 14l1-4 8-8 3 3-8 8-4 1z M8 17h8',
  shots:'M2 4h20v16H2z M2 8h20 M2 16h20 M7 4v4 M12 4v4 M17 4v4 M7 16v4 M12 16v4 M17 16v4 M12 8v8',
  sound:'M3 10v4 M7 6v12 M12 2v20 M17 7v10 M21 10v4',
  materials:'M3 6h7l2 2h9v12H3z M6 3h6l2 2h5',
  screening:'M2 4h20v14H2z M10 8l5 3-5 3V8z M8 21h8',
  play:'M7 4l12 8-12 8z',arrow:'M4 12h16m-6-6 6 6-6 6',back:'M20 12H4m6-6-6 6 6 6',
};
export function filmIcon(name){
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
  path.setAttribute('d',glyphs[name]);svg.append(path);return svg;
}
export function element(tag,cls='',text){
  const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;
}
const button=(text,action,cls='film-light')=>{
  const b=element('button',cls,text);b.type='button';b.onclick=action;return b;
};
const short=(s,n=28)=>{
  const chars=Array.from(String(s??'').replace(/^\s*(?:#+|[-*>△])\s*/gmu,'').replace(/\s+/gu,' ').trim());
  return chars.length>n?chars.slice(0,n).join('')+'…':chars.join('');
};
const number=i=>String(i+1).padStart(2,'0');
const sounds={dialogue:'对白',narration:'旁白',music:'音乐',effect:'音效',ambience:'环境声'};
const media={image:'画面',video:'视频',audio:'声音'};
const shotTitle=s=>short(s.description?.split(/[。！？；，\n]/u).find(x=>x.trim()),12)||'画面待写';
const userTitle=item=>!item?.changed&&item?.revision?.nameVersion>0?item.revision.versionName:null;
const productionSummary=f=>f.shots.length?f.scenes.length+' 场 · '+f.shots.length+' 镜':'';
function materialSummary(needs){
  const kinds=[...new Set(needs.map(item=>media[item.need.medium]).filter(Boolean))];
  return kinds.join(' · ');
}
export function stageSummary(f){
  const cast=f.entities.filter(e=>e.kind==='Character'),places=f.entities.filter(e=>e.kind==='Location');
  const names=items=>short(items.slice(0,3).map(i=>i.name).join(' · '),13);
  return {home:'',story:short(f.story?.name,12),characters:names(cast.length?cast:f.library.characters),
    scenes:names(places.length?places:f.library.scenes)||short(f.scenes[0]?.title,12),
    script:short(f.episode(f.script)??(f.script?.name==='剧本'?f.script?.hasDraft?'正在写':'':f.script?.name),12),shots:productionSummary(f),
    sound:f.cues.length?f.cues.length+' 处声音':names(f.library.sound),materials:materialSummary(f.needs),
    screening:f.shots.length?'分镜预演':''};
}

export function createFilmPages(context){
  const {film:f,page,production,actions,enter,active,report,renderDocument,show:go,status,returnable,resume}=context;
  let stage,serial=0,reel,versions,player,tab;
  const canWrite=f.permissions.includes('createWriting'),canEdit=f.permissions.includes('edit');
  const documents=new Map(),progress=new Map(context.here?[[context.here.tab,context.here.scroll]]:[]);
  const title=id=>filmTabs.find(t=>t[0]===id)[1];
  function release(){
    versions?.destroy();versions=null;player?.destroy();player=null;
    for(const media of page.querySelectorAll('audio,video'))media.pause();
    reel?.close();reel=null;
  }
  function show(id,options={}){
    if(tab&&!player&&!versions?.preview)progress.set(tab,page.scrollTop);
    release();const ticket=++serial;tab=id;
    stage=element('div','film-stage film-'+id);stage.dataset.filmStage=id;stage.id='film-current-stage';
    page.replaceChildren(stage);
    if(f.cut)reel=production?.createFilmReel(page,f.cut,f.scope.projectId);
    const alive=()=>active()&&serial===ticket;
    const routes={
      home,story:()=>writing('story',options,alive),script:()=>writing('script',options,alive),
      characters:()=>people('characters',alive),scenes:()=>people('scenes',alive),
      shots:()=>shots(alive),sound:()=>sound(alive),materials:()=>materials(alive),screening:()=>screening(alive),
    };
    Promise.resolve().then(()=>alive()&&routes[id]()).then(()=>{
      if(alive())page.scrollTop=progress.get(tab)??0;
    }).catch(e=>{
      if(!alive())return;
      stage.replaceChildren(element('p','film-note','这一页暂时没能翻开。'),button('再试一次',()=>show(tab)));
      report(e);
    });
  }
  function header(label,subtitle){
    const row=element('header','film-row film-heading'),group=element('div');
    if(subtitle)group.append(element('p','film-caption',subtitle));
    group.append(element('h1','film-title',label));row.append(group);stage.append(row);return row;
  }
  const write=(d,primary=true)=>{
    const b=button(!canEdit?'读这篇':d.purpose==='script'?d.hasDraft||d.revisionId?'接着写':'开始写剧本':'接着写',()=>enter(()=>actions.write(d)),primary?'film-primary':'film-light');
    b.dataset.filmWrite=d.objectId;return b;
  };
  const create=(type,label,style='film-primary')=>button(label,()=>enter(()=>actions.create(type,f)),style);
  const produce=(args={})=>enter(()=>actions.produce(f,args));
  function toBoard(item){
    const b=button(f.cut?'另排一组分镜':'按这稿排分镜',()=>enter(active=>actions.arrange(f,item,active)),f.cut?'film-light':'film-primary');
    b.dataset.filmArrange=item.objectId;return b;
  }
  function preview(shot,i,{mode='picture',requirement,emptyLabel}={}){
    const wrap=element('span','film-frame'),plate=element('span','film-art'),badge=element('span','film-pick');
    wrap.dataset.medium=mode;
    if(emptyLabel)plate.dataset.emptyLabel=emptyLabel;
    if(mode!=='audio')wrap.append(element('span','film-frame-line',short(shot.description,28)));
    wrap.append(plate,badge);
    reel?.frame(plate,badge,shot,i,mode,requirement);
    return wrap;
  }
  function watch(label='看一遍'){
    const b=button(label,()=>play(0),'film-light film-watch');
    b.prepend(filmIcon('play'));b.dataset.filmWatch='';return b;
  }
  function strip({detailed=false,watchMode=false}={}){
    const group=element('div',detailed?'film-grid':'film-strip');
    for(const [i,shot] of f.shots.entries()){
      const b=button('',()=>watchMode?play(i):produce({shotKey:shot.key}),'film-shot');
      b.dataset.filmShot=shot.key;b.setAttribute('aria-label',(watchMode?'从这里放映，':'打开')+'第 '+(i+1)+' 镜，'+short(shot.description,25));
      if(shot===f.focus)b.setAttribute('aria-current','true');
      const caption=element('span','film-frame-caption');
      caption.append(element('b','film-number',number(i)),element('span','',detailed?shot.description:shotTitle(shot)));
      b.append(preview(shot,i),caption);
      if(detailed&&shot.cues.length)b.append(element('small','film-note',shot.cues.map(c=>sounds[c.kind]).join(' · ')));
      group.append(b);
    }
    stage.append(group);
    if(!detailed){
      const selected=group.querySelector('[aria-current=true]');
      if(selected)group.scrollLeft=Math.max(0,selected.offsetLeft-group.offsetLeft-group.clientWidth/2);
    }
  }
  async function home(){
    const root=stage,poster=element('section','film-hero'),cover=element('div','film-cover');
    const focus=f.focus,index=f.shots.indexOf(focus),recent=f.recent;
    if(focus)poster.append(preview(focus,index));
    const kind=f.episodes.length?f.episodes.length+' 集':'短片';
    cover.append(element('p','film-reel',[kind,productionSummary(f)].filter(Boolean).join('  /  ')),element('h1',f.project.name.length>12?'long-title':'',f.project.name));
    const line=element('p','film-logline');
    let label,action;
    if(f.place?.panel==='materials'){label='继续看素材';action=()=>enter(()=>actions.materials(f));}
    else if(recent){label=recent.purpose==='script'?'继续写剧本':'继续写'+short(recent.name,10);action=()=>enter(()=>actions.write(recent));}
    else if(focus){label='继续第 '+(index+1)+' 镜';action=()=>produce({shotKey:focus.key});}
    else if(f.script||f.story){label=f.script?(f.script.hasDraft||f.script.revisionId?'继续写剧本':'写第一场戏'):'继续写故事';action=()=>enter(()=>actions.write(f.script??f.story));}
    else{label='写下故事';action=()=>enter(()=>actions.create('story',f));}
    if(!canEdit)label=focus&&!recent?'回看分镜':'继续阅读';
    if(returnable&&!recent&&!focus&&f.place?.panel!=='materials')label='回到创作';
    const next=button(label,returnable?resume:action,'film-continue');next.dataset.filmContinue='';next.append(filmIcon('arrow'));
    cover.append(line);if(returnable||recent||focus||f.script||f.story||canWrite)cover.append(next);
    if(f.cut?.id&&actions.takes)cover.append(actions.takes(f));
    poster.append(cover);root.append(poster);
    const idea=f.load(f.story).then(value=>{
      line.textContent=short(value?.text,90);
      if(value?.text)status('story',short(value.text,12));
    }).catch(()=>{line.textContent='故事暂时没能读到';});
    if(focus){
      const row=element('header','film-row'),scene=f.scenes.find(s=>s.key===focus.sceneKey);
      row.append(element('h2','film-subtitle',scene?.title||'分镜'),watch());root.append(row);strip();
    }else if(f.cutUnavailable)root.append(element('p','film-note','分镜暂时没读到，文稿可以继续写。'));
    const trace=element('div','film-trace');
    if(f.dirty&&focus)trace.append(element('span','','第 '+(index+1)+' 镜 · 修改还在本页'),element('p','',short(focus.description,68)));
    else if(recent||f.script){
      const d=recent??f.script;
      const load=f.load(d).then(value=>{
        const last=value?.text.trim().split('\n').filter(Boolean).at(-1);
        if(!last)return;
        trace.append(element('span','',recent?'上次写到':'剧本里'),element('p','',short(last,66)));
        if(d.purpose==='script'&&userTitle(value))status('script',short(userTitle(value),12));
      }).catch(()=>{trace.textContent='这篇稿暂时没能读到。';});
      await load;
    }
    if(!focus&&f.script&&!f.script.hasDraft&&!f.script.revisionId&&f.story){
      const prompt=element('section','film-starter');
      prompt.append(element('h2','film-subtitle','故事从这里开始'),element('p','film-note','先写一场戏，或者去想想片里的人和地方。'));
      const shortcuts=element('div','film-row');shortcuts.append(button('写故事',()=>go('story')),button('人物',()=>go('characters')),button('场景',()=>go('scenes')));
      prompt.append(shortcuts);root.append(prompt);
    }
    root.append(trace);await idea;
  }
  function otherDocuments(top,id,list,selected){
    if(list.length<2)return;
    const label=id==='script'?(f.episodes.length?'分集目录':'其他剧本'):'其他文稿';
    const opener=button(label,()=>{
      const dialog=element('dialog','film-directory'),row=element('header','film-row');
      dialog.setAttribute('aria-label',label);
      row.append(element('h2','film-subtitle',label),button('关闭',()=>dialog.close(),'film-link'));
      const input=element('input'),results=element('div','film-directory-list');
      input.type='search';input.autofocus=true;
      input.placeholder=id==='script'&&f.episodes.length?'找集数或剧本名':'找文稿名';
      input.setAttribute('aria-label',input.placeholder);
      const normalize=s=>s.normalize('NFKC').toLowerCase().replace(/\s+/gu,'');
      function filter(){
        const query=normalize(input.value),items=document.createDocumentFragment();
        for(const d of list){
          const episode=f.episode(d);
          if(!normalize([episode,d.name].join(' ')).includes(query))continue;
          const b=button('',()=>{
            dialog.close();
            if(d===selected)return;
            if(id==='script')context.inspect(d);
            else{documents.set(id,d);progress.set(id,0);go(id);}
          },'film-directory-entry');
          if(episode)b.append(element('small','',episode));
          b.append(element('span','',d.name));b.dataset.filmBrowse=d.objectId;
          if(d===selected){b.setAttribute('aria-current','true');b.append(element('small','','正在看'));}
          items.append(b);
        }
        if(!items.childElementCount)items.append(element('p','film-note','没找到，试试更短的名字。'));
        results.replaceChildren(items);results.scrollTop=0;
        if(!query)results.querySelector('[aria-current]')?.scrollIntoView({block:'nearest'});
      }
      input.oninput=filter;
      dialog.onkeydown=e=>{
        if(e.keyCode===229||e.isComposing)return;
        if(e.target===input&&e.key==='Enter'&&input.value.trim()){
          e.preventDefault();results.querySelector('button')?.click();
        }
        if(e.key==='ArrowUp'||e.key==='ArrowDown'){
          e.preventDefault();
          const next=e.target===input?results.querySelector('button'):e.key==='ArrowUp'?e.target.previousElementSibling:e.target.nextElementSibling;
          (next??(e.key==='ArrowUp'?input:e.target)).focus();
        }
      };
      dialog.onclose=()=>dialog.remove();
      dialog.append(row,input,results);stage.append(dialog);dialog.showModal();filter();
    });
    opener.dataset.filmDirectory='';top.append(opener);
  }
  // A temporary visit can be several episodes away from the editor underneath.
  function manuscriptFor(id){
    if(id==='home')return f.recent??f.script??f.story;
    if(id==='story'||id==='script')return documents.get(id)??f.library[id].find(d=>d===f.recent)??f[id];
    if(id==='characters'||id==='scenes')return f.library[id].find(d=>d===f.recent)??f.library[id][0];
    return f.script;
  }
  async function writing(id,options,alive){
    const list=f.library[id],d=manuscriptFor(id);
    const top=header(title(id),d?f.episode(d):null);
    if(!d){empty(id);return;}
    otherDocuments(top,id,list,d);
    const item=await f.load(d);if(!alive())return;
    const bar=d.name===title(id)&&list.length===1?top:element('header','film-row film-action-row');
    if(bar===top)bar.classList.add('film-action-row');
    else{bar.append(element('h2','film-subtitle',d.name));stage.append(bar);}
    if(id==='script'){
      versions=filmVersions({...context,stage,item,element,button,container:bar,active:alive});
      if(options.versions)versions.toggle();
    }else top.append(button('历史版本',()=>actions.history(d),'film-link'));
    bar.append(write(d));
    const sheet=element('article','film-prose film-sheet');sheet.dataset.filmManuscript=d.objectId;
    if(item.text)renderDocument(sheet,item.text);
    else{
      if(id==='script'&&f.story){
        const idea=await f.load(f.story);if(!alive())return;
        sheet.append(element('span','film-caption','最初的想法'),element('blockquote','',short(idea.text,180)));
      }
      sheet.append(element('p','film-note',id==='script'?'第一场戏，观众先看见什么？':'把最想留下来的那句话写下来。'));
    }
    stage.append(sheet);
    const actionsRow=element('footer','film-row film-secondary-actions');
    if(id==='script'&&canEdit&&item.text.trim())actionsRow.append(toBoard(item));
    if(canWrite)actionsRow.append(button(id==='script'?'另写一篇剧本':'另写一篇',()=>actions.newDocument(id,f),'film-link'));
    if(id==='story')actionsRow.append(button('查看所有文稿',()=>actions.history(),'film-link'));
    if(id==='script'&&f.episodes.length)actionsRow.append(button('连读正式采用的剧本',()=>actions.readAdopted(),'film-link'));
    stage.append(actionsRow);
  }
  function empty(id){
    const hints={story:['心里最清楚的是哪一幕？','写下故事'],characters:['镜头里第一个出现的人是谁？','写人物'],
      scenes:['故事发生在什么地方？','写场景'],script:['第一场戏，观众先看见什么？','写剧本']};
    const box=element('section','film-blank'),[hint,label]=hints[id];
    box.append(filmIcon(id),element('h2','film-subtitle',hint));if(canWrite)box.append(create(id,label));stage.append(box);
  }
  async function people(id,alive){
    const scenes=id==='scenes',list=f.library[id],entities=f.entities.filter(e=>e.kind===(scenes?'Location':'Character'));
    const top=header(title(id)),rows=scenes?f.scenes:[],group=element('div','film-cards');
    if(!entities.length&&!list.length&&!rows.length){empty(id);return;}
    if(canWrite)top.append(create(id,scenes?'写场景':'写人物'));
    for(const entity of entities){
      const appear=f.shots.filter(s=>s.entityKeys.includes(entity.key));
      const row=button('',()=>produce({stage:'entities',entityKey:entity.key}),'film-card');
      row.append(element('small','film-caption',[scenes?'地点':'出场人物',appear.length?appear.length+' 镜':''].filter(Boolean).join(' · ')),
        element('h2','film-subtitle',entity.name),element('p','',short(appear[0]?.description??entity.aliases?.join('、'),65)),filmIcon('arrow'));group.append(row);
    }
    for(const scene of rows){
      const list=f.shots.filter(s=>s.sceneKey===scene.key);if(!list.length)continue;
      const row=button('',()=>produce({shotKey:list[0].key}),'film-card');
      row.append(element('small','film-caption',list.length+' 镜'),element('h2','film-subtitle',scene.title),element('p','',short(list[0].description,80)),filmIcon('arrow'));group.append(row);
    }
    for(const d of list){
      const row=button('',()=>enter(()=>actions.write(d)),'film-card');
      row.append(element('small','film-caption',f.episode(d)??'设定'),element('h2','film-subtitle',d.name),filmIcon('arrow'));
      group.append(row);
    }
    stage.append(group);
    if(list.length){
      const item=await f.load(manuscriptFor(id));if(!alive()||!item.text)return;
      const sheet=element('article','film-prose film-sheet');renderDocument(sheet,item.text);stage.append(sheet);
    }
  }
  async function beforeShots(id,alive){
    if(f.cutUnavailable){
      stage.append(element('p','film-note','分镜暂时没能读到。'),button('打开分镜台',()=>produce()));return;
    }
    const copy={shots:'从剧本里排出第一个镜头',sound:'先听见什么声音？',materials:'为镜头准备画面和声音',screening:'把第一场戏连起来看'};
    const box=element('section','film-blank');box.append(filmIcon(id),element('h2','film-subtitle',copy[id]));
    stage.append(box);
    const item=await f.load(f.script);if(!alive())return;
    if(item?.text.trim()){
      box.append(element('p','',short(item.text,96)));
      if(canEdit&&id==='screening'){
        const screen=button('按这稿排分镜，做到试映',()=>enter(active=>actions.arrange(f,item,active,true)),'film-primary');
        screen.dataset.filmTake='';box.append(screen,element('p','film-caption','先在本机排好并保存分镜，选好服务和用量后再开始拍。'));
      }else if(canEdit)box.append(toBoard(item));
      box.append(write(f.script,false));
    }else{
      if(f.script)box.append(write(f.script,false));else if(canWrite)box.append(create('script','写第一场戏'));
    }
    if(id==='materials')box.append(button('看作品里的素材',()=>enter(()=>actions.materials(f))));
    if(id==='screening')box.append(actions.screening(f));
    if(id==='shots')box.append(button('已有分镜与更多排法',()=>produce(),'film-link'));
  }
  function sourceNote(){
    const sources=f.cut?.draft.sources??[],script=f.script;
    const match=sources.find(s=>s.documentId===script?.objectId);
    if(f.dirty)stage.append(element('p','film-note','正在改的分镜还没保存，画面与声音来自保存时的素材。'));
    else if(match){
      const message='剧本有了新写法，这组分镜保留了当时的安排。';
      if(script.revisionId!==match.revisionId)stage.append(element('p','film-note',message));
      else if(script.hasDraft||f.recent===script){
        const note=element('p','film-note');note.hidden=true;stage.append(note);
        f.load(script).then(item=>{if(note.isConnected&&item.changed){note.textContent=message;note.hidden=false;}}).catch(()=>{});
      }
    }
  }
  function shots(alive){
    const top=header('分镜',productionSummary(f));
    if(!f.shots.length)return beforeShots('shots',alive);
    top.append(watch());sourceNote();strip({detailed:true});
    stage.append(button('打开整组分镜',()=>produce(),'film-link'));
  }
  async function sound(alive){
    const top=header('声音');
    if(canWrite)top.append(create('sound',f.library.sound.length?'再记一条':'记下声音',f.shots.length?'film-light':'film-primary'));
    if(f.library.sound.length){
      const notes=element('section','film-sound-notes');stage.append(notes);
      for(const [i,d] of f.library.sound.entries()){
        const row=button('',()=>enter(()=>actions.write(d)),'film-sound-entry');
        row.dataset.soundNote=d.objectId;
        row.append(element('span','film-caption',d.name));notes.append(row);
        if(i>=4&&f.recent!==d)continue;
        f.load(d).then(item=>{if(alive())row.append(element('p','',short(item.text,105)||'继续写下听到的声音'));})
          .catch(()=>{if(alive())row.append(element('p','film-note','打开笔记'));});
      }
    }
    if(!f.shots.length)return f.library.sound.length?undefined:beforeShots('sound',alive);
    top.append(button('为这一镜配声音',()=>produce({stage:'sound',shotKey:f.focus.key}),'film-primary'));
    sourceNote();
    for(const {shot,cue,index} of f.cues){
      const row=element('article','film-sound-row'),label=button('',()=>produce({stage:'sound',shotKey:shot.key,cueKey:cue.key}),'film-sound-entry');
      label.append(element('span','film-caption','第 '+(index+1)+' 镜  ·  '+(sounds[cue.kind]??'声音')),element('h2','film-subtitle',cue.text||cue.instruction||'写下这处声音'));
      if(cue.text&&cue.instruction)label.append(element('p','film-note',cue.instruction));
      row.append(label);
      const req=shot.requirements.find(n=>n.medium==='audio'&&n.cueKey===cue.key);
      if(req){
        const matching=reel?.rows(shot).find(r=>r.key===req.key);
        if(matching)row.append(preview(shot,index,{mode:'audio',requirement:matching.scope.requirementId}));
      }
      stage.append(row);
    }
    if(!f.cues.length)stage.append(element('p','film-note','还没有安排声音。可以从环境声、对白或一段音乐开始。'));
  }
  function materials(alive){
    const top=header('素材');
    if(!f.shots.length)return beforeShots('materials',alive);
    top.append(button('挑选素材',()=>enter(()=>actions.materials(f)),'film-primary'));
    sourceNote();
    const grid=element('div','film-grid');
    const kinds=Object.keys(media).filter(kind=>f.needs.some(n=>n.need.medium===kind));
    if(kinds.length>1){
      const filters=element('div','film-filters');filters.setAttribute('role','group');filters.setAttribute('aria-label','按素材种类查看');
      for(const kind of ['all',...kinds]){
        const choose=button(media[kind]??'全部',()=>{
          for(const entry of filters.children)entry.setAttribute('aria-pressed',String(entry===choose));
          for(const card of grid.children){
            card.hidden=kind!=='all'&&card.dataset.kind!==kind;
            if(card.hidden)for(const player of card.querySelectorAll('audio,video'))player.pause();
          }
        },'film-filter');
        choose.dataset.filmFilter=kind;choose.setAttribute('aria-pressed',String(kind==='all'));filters.append(choose);
      }
      stage.append(filters);
    }
    for(const {shot,index,need}of f.needs){
      const matching=reel?.rows(shot).find(r=>r.key===need.key);
      const card=element('article','film-asset');card.dataset.kind=need.medium;
      const open=()=>matching?enter(()=>actions.materials(f,matching.scope)):produce({shotKey:shot.key});
      // Wrap stills in the same button as the caption. Sound and video keep
      // their independent native playback controls.
      const still=need.medium==='image';
      const label=still?element('span','film-asset-caption'):button('',open,'film-asset-caption');
      const container=still?button('',open,'film-open-image'):card;
      if(still)card.append(container);
      if(matching)container.append(preview(shot,index,{mode:need.medium==='audio'?'audio':'player',
        requirement:matching.scope.requirementId,emptyLabel:'还没有'+media[need.medium]}));
      const defaultNote=['为本镜头准备画面参考','按本镜头画面与动作准备视频'].includes(need.description);
      const description=defaultNote?shot.description:need.description;
      label.append(element('small','film-caption','第 '+(index+1)+' 镜 · '+media[need.medium]),
        element('span','',short(description,38)||'补充素材说明'));
      container.append(label);grid.append(card);
    }
    if(!f.needs.length)stage.append(element('p','film-note','可以在每一镜里写下需要的画面与声音。'));
    stage.append(grid,button('为分镜准备素材',()=>produce({stage:'media'}),'film-link'));
  }
  function screening(alive){
    const top=header('试映');
    if(!f.shots.length)return beforeShots('screening',alive);
    top.append(watch('从头看分镜'));sourceNote();
    stage.append(actions.screening(f));
    const cover=element('div','film-cinema'),i=f.shots.indexOf(f.focus);
    cover.append(preview(f.focus,i,{mode:'player'}),element('p','',f.focus.description));stage.append(cover);
    strip({watchMode:true});stage.append(element('p','film-note','按分镜顺序预演。没有画面的镜头会显示文字，节奏可以自己控制。'));
  }
  function play(from){
    const screen=element('section','film-player'),bar=element('header','film-row'),content=element('div','film-projection');
    screen.dataset.filmPlayer='';
    const saved=page.scrollTop,focused=document.activeElement;
    let index=from,timer,playing=false;
    const exit=button('结束试映',stop),position=element('span','film-caption'),prev=button('上一镜',()=>move(-1)),next=button('下一镜',()=>move(1)),run=button('连续看',toggle,'film-primary');
    bar.append(exit,element('strong','',f.project.name),position);
    const foot=element('footer','film-row');foot.append(prev,run,next);
    screen.append(bar,content,foot);stage.hidden=true;page.append(screen);page.scrollTop=0;
    function pause(){clearInterval(timer);playing=false;run.textContent='连续看';}
    function toggle(){
      if(playing){pause();return;}
      playing=true;run.textContent='暂停';
      if(index===f.shots.length-1&&f.shots.length>1){index=0;draw();}
      timer=setInterval(()=>{if(index===f.shots.length-1){pause();return;}index++;draw();},4000);
    }
    function move(delta){pause();index=Math.max(0,Math.min(f.shots.length-1,index+delta));draw();}
    function draw(){
      for(const m of content.querySelectorAll('video,audio'))m.pause();
      const shot=f.shots[index];position.textContent=number(index)+' / '+f.shots.length;
      prev.disabled=!index;next.disabled=index===f.shots.length-1;
      const frame=preview(shot,index,{mode:'player'}),line=element('div','film-player-notes');
      line.append(element('h2','',shot.description));
      for(const c of shot.cues)line.append(element('p','',(sounds[c.kind]??'声音')+' · '+(c.text||c.instruction||'待写')));
      if(shot.requirements.some(n=>n.medium==='audio'))line.append(preview(shot,index,{mode:'audio'}));
      content.replaceChildren(frame,line);
    }
    function stop(){
      pause();for(const m of screen.querySelectorAll('video,audio'))m.pause();
      screen.remove();stage.hidden=false;page.scrollTop=saved;focused?.focus({preventScroll:true});player=null;
    }
    screen.onkeydown=e=>{if(e.target.matches('audio,video'))return;
      if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();move(e.key==='ArrowRight'?1:-1);}
    };
    player={destroy:stop,pause};draw();run.focus({preventScroll:true});
  }
  return {show,get manuscriptId(){return manuscriptFor(tab)?.objectId;},updateTitle(){
    const title=page.querySelector('.film-cover h1');
    if(title){title.textContent=f.project.name;title.classList.toggle('long-title',f.project.name.length>12);}
    const nowPlaying=page.querySelector('.film-player>header strong');
    if(nowPlaying)nowPlaying.textContent=f.project.name;
  },dismiss(){
    if(player){player.destroy();return true;}
    return versions?.dismiss()??false;
  },pause(){player?.pause();for(const media of page.querySelectorAll('audio,video'))media.pause();},destroy(){serial++;release();}};
}
