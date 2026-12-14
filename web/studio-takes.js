import {control,node,takeLocations,newTakeForm,takeInput,repeatTake,renderTakeForm} from './studio-take-form.js';
import {phase,working,renderResult,takeError,fromBase64} from './studio-take-results.js';
import {createWorkPoll} from './studio-state.js';
import {uncertain} from './writing-client.js';

// Unsent directions stay in this member's live editor. No prompts, image
// bytes or credentials are written to browser storage.
const workspaces=new WeakMap();
function draftStore(client){
  if(!workspaces.has(client))workspaces.set(client,new Map());
  return workspaces.get(client);
}
function updateServices(form,defaults){
  const {config,choices}=defaults;
  for(const [medium,choice]of Object.entries(form.choices)){
    if(config.profiles?.some(p=>p.available&&p.id===choice.profileId))choices[medium]=choice;
  }
  form.config=config;form.choices=choices;form.library=defaults.library;
}
const history=(client,projectId,cut)=>client.invoke('listShotTakes',{projectId,summary:true,planRevisionIds:cut.plans.map(p=>p.revisionId)});
const short=text=>Array.from((text??'').trim()).slice(0,24).join('');
function shotLabel(t,labels){
  const shots=t.request.shots;
  const current=shots.find(s=>s.shotId===(t.shotId??t.current?.shotId));
  const s=current??shots[0],name=short(s.direction)||short(s.description);
  const scope=shots.length===1||current?labels.get(s.shotId):null;
  return (scope??shots.length+' 个镜头')+(name?' · '+name:'');
}
const jobLabel=(t,labels)=>shotLabel(t,labels)+' · '+phase(t);
const priority=t=>t.status==='picking'?0:working(t)?1:t.status==='checking'?2:t.status==='blocked'?3:4;

export async function mountShotTakes({node:region,client,projectId,cut,onOpenSettings,notify,compact=false,create}){
  if(!cut?.plans?.length||!cut.shots?.length)return;
  const labels=new Map(takeLocations(cut).filter(x=>x.shot).map(x=>[x.shot.shotId,x.label]));
  let active=false,visible=false,observer=null,serial=0,signature;
  const poll=createWorkPoll({delay:5000,needed:()=>active&&visible&&region.isConnected&&!document.getElementById('studio-take'),read:update});
  function follow(running){
    active=running;
    if(!running||!region.isConnected){
      poll.stop();observer?.disconnect();observer=null;return;
    }
    if(!observer){
      let wasShown=false;
      observer=new IntersectionObserver((entries,self)=>{
        if(self!==observer)return;
        const returning=wasShown&&!visible;
        visible=entries.at(-1).isIntersecting;
        if(!region.isConnected)follow(false);
        else poll.sync(returning&&visible);
        if(visible)wasShown=true;
      });
      observer.observe(region);
    }
    poll.sync();
  }
  function open(requestId){
    ++serial;poll.stop();
    return openShotTake({client,projectId,cut,keys:cut.shots.map(s=>s.key),onOpenSettings,
      ...(requestId?{requestId}:{goal:'preview'}),notify,refresh:()=>update().catch(()=>follow(active))});
  }
  async function update(){
    if(!region.isConnected)return;
    const ticket=++serial,rows=await history(client,projectId,cut);
    if(!region.isConnected||ticket!==serial)return;
    // Only the current film and visible, active work need another read.
    const display=rows.filter(t=>t.status!=='stopped'&&(compact||t.request.goal==='preview'||t.status!=='complete'));
    const shown=display.sort((a,b)=>priority(a)-priority(b)).slice(0,compact?1:5);
    const links=shown.map(t=>[t.requestId,phase(t)+'　'+shotLabel(t,labels)]);
    const key=JSON.stringify(links);
    if(signature!==key){
      signature=key;
      region.replaceChildren(...links.map(([id,label])=>control(label,()=>open(id),'take-history-link')));
      if(!links.length&&!compact){
        region.append(control(create?'保存分镜，做到试映':'把这组分镜做到试映',create??(()=>open()),'take-history-link'));
      }
    }
    follow(shown.some(working));
  }
  await update();
}

export async function openShotTake({client,projectId,cut,keys,notify,onOpenSettings,refresh,requestId,goal,picture}){
  if(document.getElementById('studio-take'))return;
  const invoke=client.invoke,base={projectId,handoffId:cut.id,version:cut.version},pendingKey='take-pending/'+projectId;
  const dialog=node('dialog','take-window');dialog.id='studio-take';
  const head=node('header','take-head'),title=node('h2','',keys.length===1?'做这一镜':'做这组分镜');
  const picker=node('select','take-history');picker.setAttribute('aria-label','查看之前的制作');
  const body=node('div','take-body'),foot=node('footer','take-foot'),message=node('div','take-message');
  title.id='take-title';dialog.setAttribute('aria-labelledby',title.id);message.setAttribute('role','alert');
  const close=()=>{if(!busy)dialog.close();};
  const exit=control('×',close,'take-close');exit.setAttribute('aria-label','关闭制作窗口');
  head.append(title,picker,exit);dialog.append(head,message,body,foot);
  const cache=new Map(),urls=new Set(),labels=new Map();
  const shotKeys=new Map(),drafts=draftStore(client);
  const draftKey=JSON.stringify([projectId,cut.id,cut.version,keys,goal,picture?.ref]);
  let initial;
  function saveDraft(){
    if(!form||take||!initial)return;
    drafts.delete(draftKey);
    if(JSON.stringify(takeInput(form))===initial)return;
    if(drafts.size>=12)drafts.delete(drafts.keys().next().value);
    drafts.set(draftKey,{form,initial});
  }
  let busy=false,changed=false,closed=false,player=null,poll=null,ticket=0;
  let prep,config,form,take=null,rows=[],result={},recover=null;
  const ownPlayer=next=>{if(player)void player.close();player=next;};
  function release(){
    for(const el of body.querySelectorAll('video,audio'))el.pause();
    ownPlayer(null);
  }
  function stopReads(){clearTimeout(poll);poll=null;ticket++;}
  function report(e){message.textContent=takeError(e);}
  function waitForProgress(){
    stopReads();
    if(!working(take)||document.hidden||closed||busy)return;
    const stamp=ticket,current=take;
    poll=setTimeout(async()=>{
      try{
        const live=await invoke('readShotTake',{projectId,requestId:current.requestId});
        if(stamp!==ticket||closed)return;
        if(live.status!==current.status||live.following!==current.following||live.calls!==current.calls||live.done!==current.done||live.current?.status!==current.current?.status)show(live);
        else waitForProgress();
      }catch(e){if(stamp===ticket&&!closed){report(e);message.append(control('重新查看',()=>run(()=>select(current.requestId))));}}
    },take.following?5200:take.current?.medium==='video'?4000:1600);
  }
  function visibility(){
    if(document.hidden){stopReads();if(player?.running){player.stop();player.onState('已停止');}}
    else if(working(take)&&!busy)void run(()=>select(take.requestId));
  }
  function asset(x){
    const medium=x.medium??'image',container=node('div','take-asset');
    const el=node(medium==='image'?'img':medium);
    if(medium==='image')el.alt=x.label;
    else{el.controls=true;el.preload='metadata';el.onplay=()=>{
      if(player?.running){player.stop();player.onState('已停止');}
      for(const other of body.querySelectorAll('.take-asset video,.take-asset audio'))if(other!==el)other.pause();
    };}
    container.append(el);
    const load=async()=>{
      if(!container.isConnected||closed)return;
      const {imageId,revisionId,objectId}=x.ref,id=imageId??revisionId;
      if(!cache.has(id)){
        const request=imageId?invoke('readVisualPrepImage',{...base,imageId}):
          invoke('readMediaBytes',{...x.scope,objectId,revisionId});
        cache.set(id,request.then(({base64})=>{
          if(closed)return;
          const url=URL.createObjectURL(new Blob([fromBase64(base64)],{type:{image:'image/png',audio:'audio/wav',video:'video/mp4'}[medium]}));
          urls.add(url);return url;
        }).catch(e=>{cache.delete(id);throw e;}));
      }
      try{
        const url=await cache.get(id);
        if(container.isConnected&&!closed)el.src=url;
      }catch{if(container.isConnected)container.replaceChildren(control('重新读取',()=>{container.replaceChildren(el);void load();}));}
    };
    queueMicrotask(()=>{
      const group=container.closest('details:not([open])');
      if(group)group.addEventListener('toggle',()=>{if(group.open)void load();},{once:true});
      else void load();
    });
    return container;
  }
  function render(){
    if(closed)return;
    release();stopReads();body.replaceChildren();foot.replaceChildren();message.replaceChildren();
    picker.replaceChildren(new Option('新做一版',''));
    const names=rows.map(t=>jobLabel(t,labels));
    for(const [i,t]of rows.entries()){
      const name=names[i],duplicate=names.indexOf(name)!==names.lastIndexOf(name);
      picker.append(new Option(name+(duplicate?'（第 '+(rows.length-i)+' 次）':''),t.requestId));
    }
    picker.hidden=!rows.length;picker.value=take?.requestId??'';
    dialog.dataset.phase=take?.status??'setup';
    const tools={body,foot,render,run,close,projectId,invoke,asset,openSettings,start,ownPlayer,act,report,reset,labels,result,changed:()=>{changed=true;}};
    if(take)renderResult(take,tools);
    else if(recover){
      body.append(node('p','take-line','先查清上一次有没有开始，避免重复调用服务。'));
      foot.append(control('核对制作进度',()=>run(checkPending),'btn btn-primary'));
    }else renderTakeForm(form,tools);
    waitForProgress();
  }
  function reset(pic,shotId){
    const previous=take?.request;take=null;result={};
    const again=previous?.shots.map(s=>shotKeys.get(s.shotId));
    form=newTakeForm(cut,shotId?[shotKeys.get(shotId)]:again?.every(Boolean)?again:keys,prep,config);
    initial=JSON.stringify(takeInput(form));
    if(!pic&&previous)repeatTake(form,previous,projectId);
    if(pic){form.shots[0].first=pic;form.shots[0].pictures.push(pic);form.mode='frames';form.goal='video';}
    title.textContent=form.shots.length===1?'做这一镜':'做这组分镜';
    body.scrollTop=0;render();
  }
  function show(t){
    if(!t||t.status==='absent')throw Error('这次制作没有开始，可以重新安排。');
    if(t.requestId!==take?.requestId||t.shotId!==take?.shotId||t.status!==take?.status){result={};body.scrollTop=0;}
    changed=true;take=t;recover=null;
    const i=rows.findIndex(r=>r.requestId===t.requestId);
    if(i===-1)rows.unshift(t);else rows[i]=t;
    title.textContent=t.request.shots.length===1?(labels.get(t.request.shots[0].shotId)??'这一镜')+' · 制作':t.request.shots.length+' 镜 · 制作';
    render();
  }
  const select=async id=>show(await invoke('readShotTake',{projectId,requestId:id}));
  async function run(fn){
    if(closed||busy)return;
    busy=true;stopReads();message.replaceChildren();
    dialog.setAttribute('aria-busy','true');body.inert=foot.inert=true;picker.disabled=exit.disabled=true;
    try{await fn();}catch(e){report(e);}
    finally{
      busy=false;dialog.removeAttribute('aria-busy');body.inert=foot.inert=false;picker.disabled=exit.disabled=false;waitForProgress();
    }
  }
  async function openSettings(){
    if(!onOpenSettings){report(Error('请在作品顶部打开服务设置。'));return;}
    await onOpenSettings({projectId});
    const settings=document.getElementById('studio-settings-dialog');
    settings?.addEventListener('close',()=>run(async()=>{
      config=await invoke('readMediaConfiguration',{projectId});
      const updated=newTakeForm(cut,keys,prep,config);
      updateServices(form,updated);render();
    }),{once:true});
  }
  async function checkPending(){
    const outstanding=recover;
    if(!outstanding)return;
    const t=await invoke('readShotTake',{projectId,requestId:outstanding.commandId});
    if(t.status==='absent'){
      // A late response can race a read. Keep the same command identity
      // until accepted or definitively rejected, even across a reload.
      recover=null;render();
      report(Error('暂时没查到上次的制作记录。再次开始会沿用上次请求，避免重复生成。'));return;
    }
    client.removeIf(pendingKey,outstanding);drafts.delete(draftKey);show(t);
  }
  async function start(input){
    const existing=client.get(pendingKey);
    if(existing){
      const found=await invoke('readShotTake',{projectId,requestId:existing.commandId});
      if(found.status!=='absent'){
        client.removeIf(pendingKey,existing);drafts.delete(draftKey);show(found);return;
      }
    }
    const {preparationHash}=await invoke('prepareShotTake',{projectId,input});
    const commandId=existing?.commandId??client.uid(),pending={commandId};
    if(!client.replaceIf(pendingKey,existing,pending)){
      recover=client.get(pendingKey);
      if(recover)return checkPending();
      throw Error('制作进度有了变化，请再看一下。');
    }
    try{
      const t=await invoke('startShotTake',{projectId,input,preparationHash,commandId});
      client.removeIf(pendingKey,pending);drafts.delete(draftKey);show(t);
    }catch(e){
      if(!uncertain(e)&&e.code!=='IDEMPOTENCY_CONFLICT'){client.removeIf(pendingKey,pending);throw e;}
      recover=pending;render();await checkPending();
    }
  }
  async function act(method,extra={}){
    const requestId=take.requestId;
    try{show(await invoke(method,{projectId,requestId,...extra}));}
    catch(e){
      if(uncertain(e)||e.code==='SHOT_FRAME_ALREADY_FIXED')return select(requestId);
      throw e;
    }
  }
  picker.onchange=()=>run(()=>{
    if(picker.value){saveDraft();return select(picker.value);}
    if(drafts.has(draftKey)){
      take=null;result={};form=drafts.get(draftKey).form;
      title.textContent=form.shots.length===1?'做这一镜':'做这组分镜';render();return;
    }
    reset();
  });
  dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
  dialog.addEventListener('click',e=>{
    if(e.target!==dialog)return;
    const r=dialog.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close();
  });
  document.addEventListener('visibilitychange',visibility);
  dialog.addEventListener('close',()=>{
    saveDraft();closed=true;stopReads();release();urls.forEach(URL.revokeObjectURL);cache.clear();
    document.removeEventListener('visibilitychange',visibility);
    dialog.remove();if(changed||requestId)refresh?.();
  },{once:true});
  document.body.append(dialog);body.append(node('p','take-hint','正在打开分镜…'));picker.hidden=true;dialog.showModal();
  await run(async()=>{
    try{
      [prep,config,rows]=await Promise.all([invoke('readVisualPrep',base),invoke('readMediaConfiguration',{projectId}),history(client,projectId,cut)]);
      form=newTakeForm(cut,keys,prep,config);
      if(goal)form.goal=goal;
      if(picture){
        const shot=form.shots[0];
        shot.pictures.push(picture);shot.first=picture;
        if(goal==='video')form.mode='frames';
      }
      initial=JSON.stringify(takeInput(form));
      const draft=drafts.get(draftKey);
      if(draft){
        updateServices(draft.form,form);form=draft.form;initial=draft.initial;
      }
      const all=newTakeForm(cut,cut.shots.map(s=>s.key),prep,config);
      all.shots.forEach((s,i)=>{labels.set(s.shotId,s.label);shotKeys.set(s.shotId,cut.shots[i].key);});
      const ids=new Set(form.shots.map(s=>s.shotId));
      rows=rows.filter(t=>t.request.shots.some(s=>ids.has(s.shotId)));
      recover=client.get(pendingKey);
      if(recover)return checkPending();
      if(requestId)return select(requestId);
      const current=rows.find(t=>!['complete','stopped','blocked'].includes(t.status))??
        rows.find(t=>t.request.shots.length===ids.size&&t.request.shots.every(s=>ids.has(s.shotId)));
      if(current&&!goal&&!draft)await select(current.requestId);else render();
    }catch(e){body.replaceChildren();foot.append(control('关闭',close,'btn btn-secondary'));throw e;}
  });
}
