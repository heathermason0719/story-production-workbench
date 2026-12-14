// A second presentation of the production module's live buffer. All edits,
// source checks, media and saves still go through the shared production desk.
const el=(tag,cls,text)=>{
  const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;
};
const pad=i=>String(i+1).padStart(2,'0');
const cueName={effect:'音效',ambience:'环境声',music:'音乐',dialogue:'对白',narration:'旁白'};
export function renderShotFocus({root,draft,shot,mode,source,control,field,edit,save,full,open,addCue,updateCue,undoCue,added,reason,desk,rows,storyboard,dirty,makeShot}){
  const index=draft.shots.indexOf(shot),scene=draft.scenes.find(s=>s.key===shot.sceneKey);
  const wrap=el('section','shot-focus'),head=el('header','shot-focus-top'),name=el('div','shot-focus-name');
  wrap.dataset.shotFocus=shot.key;root.append(wrap);
  const all=control('‹  整组分镜',()=>full(false),{id:'focus-all'});
  const state=el('span','shot-focus-status');state.dataset.productionStatus='';
  name.append(el('p','',scene?.title??draft.title),el('h1','','第 '+(index+1)+' 镜'));
  head.append(all,name,state,control('保存分镜',save,{id:'production-save',mutate:true,primary:true}));
  const body=el('div','shot-focus-body'),picture=el('section','shot-focus-picture'),text=el('section','shot-focus-writing');
  const plate=el('div','shot-focus-stage'),art=el('div','shot-focus-art'),badge=el('span','shot-focus-badge');
  const description=el('p','',shot.description);
  plate.append(art,description,badge);picture.append(plate);
  desk.cover(art,badge,rows(shot),index+1,'player');
  if(dirty&&storyboard)picture.append(el('small','shot-focus-origin','画面与声音来自上次保存的分镜'));
  const sourceNote=el('details','shot-focus-original');
  sourceNote.append(el('summary','','看这段剧本'),el('blockquote','',source));
  const tools=el('div','take-toolbar');
  if(makeShot)tools.append(control('做这一镜',makeShot,{id:'focus-take',primary:true}));
  tools.append(sourceNote);picture.append(tools);
  const visual=el('div','shot-focus-visual');
  const area=field(visual,'画面',shot.description,value=>{
    edit(d=>d.description=value);description.textContent=value;
    caption.textContent=label(shot);
  },{id:'production-description-'+shot.key,rows:5});
  area.placeholder='观众会先看见什么？';
  reason(visual);
  const audio=el('div','shot-focus-audio'),heading=el('div','shot-focus-line');
  heading.append(el('h2','','声音'),control('＋ 加声音',addCue,{mutate:true,className:'production-add-cue'}));audio.append(heading);
  for(const cue of shot.cues){
    const card=el('div','shot-focus-cue'),speaker=draft.entities.find(e=>e.key===cue.speakerKey);
    card.dataset.cueKey=cue.key;
    if(cue.text)card.append(el('p','shot-focus-quote',(speaker?speaker.name+'　':'')+cue.text));
    const cueField=field(card,cueName[cue.kind]??'声音',cue.instruction,value=>updateCue(cue,value),{id:'production-cue-instruction-'+cue.key,rows:2});
    cueField.placeholder='什么时候响起？在哪里停？';
    if(added(cue))card.append(control('撤回这条声音',()=>undoCue(cue),{mutate:true,className:'shot-focus-revert'}));
    const needs=shot.requirements.filter(r=>r.medium==='audio'&&r.cueKey===cue.key);
    const audioRows=rows(shot).filter(r=>needs.some(n=>n.key===r.key));
    if(audioRows.length){
      const player=el('div','shot-focus-audio-art'),tag=el('span','shot-focus-origin');
      card.append(player,tag);desk.cover(player,tag,audioRows,index+1,'audio');
    }
    audio.append(card);
  }
  if(!shot.cues.length)audio.append(el('p','shot-focus-prompt','这一镜还没有声音。'));
  if(mode==='sound')text.append(audio,visual);else text.append(visual,audio);
  const advanced=control('调整人物、声音类型与镜头范围  ›',()=>full(true),{id:'focus-detail'});
  text.append(advanced);
  const foot=el('nav','shot-focus-nav'),strip=el('div','shot-focus-strip');
  const prev=control('上一镜',()=>open(draft.shots[index-1]),{id:'focus-shot-prev'}),next=control('下一镜',()=>open(draft.shots[index+1]),{id:'focus-shot-next'});
  prev.disabled=index===0;next.disabled=index===draft.shots.length-1;
  const label=s=>Array.from(s.description.replace(/^\s*△/u,'').trim()).slice(0,24).join('')||'待写';
  let caption,current;
  for(const [i,s]of draft.shots.entries()){
    const b=control('',()=>open(s),{className:'focus-frame'});
    const line=el('span','',label(s));line.dataset.shotSummary=s.key;
    b.setAttribute('aria-label','第 '+(i+1)+' 镜');b.append(el('b','',pad(i)),line);
    if(s===shot){b.setAttribute('aria-current','true');caption=line;current=b;}
    strip.append(b);
  }
  foot.setAttribute('aria-label','切换镜头');foot.append(prev,strip,next);
  body.append(picture,text);wrap.append(head,body,foot);
  if(current)strip.scrollLeft=Math.max(0,current.offsetLeft-strip.clientWidth/2+current.offsetWidth/2);
  return wrap;
}
