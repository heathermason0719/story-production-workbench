import {control,node} from './studio-take-form.js';
import {EditPlayer} from './edit-player.js';

export const phase=t=>({
  picking:'等你挑首帧',checking:t.following?'服务正在制作':'等待服务确认',blocked:'需要你接手',stopped:'已停止',assembling:'正在剪辑',
  running:({image:'正在出图',video:'正在拍摄',audio:'正在配音'})[t.current?.medium]??'正在制作',
  complete:({images:'图片已出好',video:'视频已拍好',preview:'可以试映了'})[t.request.goal]
})[t.status]??'正在读取';
export const working=t=>['running','assembling'].includes(t?.status)||!!t?.following;
export const shotScope=(projectId,s,requirementId)=>({projectId,planId:s.planId,planRevisionId:s.planRevisionId,requirementId});
export const fromBase64=base64=>Uint8Array.fromBase64?Uint8Array.fromBase64(base64):Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
export const takeError=e=>({
  SHOT_TAKE_LIMIT:'这次要做的内容太多了，请分成两次制作。',
  MEDIA_RUNTIME_NOT_CONFIGURED:'还没有可用的服务。请先连接需要的服务。',
  MEDIA_CONFIGURATION_MISMATCH:'服务配置变了。请重新选择这次要用的服务。',
  SHOT_IMAGE_CHANGED:'参考图已经变化。请重新选图，原图仍在素材里。',
  SHOT_IMAGE_SIZE:'所选服务不支持这张图的尺寸或大小。请换一张，或选择其他服务。',
  INVALID_SHOT_IMAGES:'这组参考图或文字超出了模型支持的范围。请减少参考图或缩短补充要求。',
  INVALID_SHOT_FRAMES:'请先选首帧。直接参考图片拍摄时无需指定首尾帧。',
  SHOT_FRAME_ALREADY_FIXED:'这一镜已经选过首帧，请查看最新进度。',
  EDIT_SOUND_OUTSIDE_RANGE:'台词比分镜长。视频和配音都已保存，可以在剪辑里调整时长。',
  SHOT_PREVIEW_UNAVAILABLE:'暂时无法播放这一版。请检查镜头和配音素材。',
  SHOT_REQUIREMENT_MISSING:'请在分镜里补上缺少的画面或声音要求。',
  BAILIAN_SPEECH_TEXT_LIMIT:'配音一次最多 500 字，不能带标记。可以把长台词拆开，或先关掉配音拍画面。',
  MEDIA_VOICE_ASSIGNMENT_REQUIRED:'这句台词还没有说话人。请在分镜里补上，或先拍不配音的版本。',
  MEDIA_PREPARATION_CHANGED:'开拍前服务或素材有了变化。请核对后重新开始。',
  ACTION_NOT_ALLOWED:'当前成员没有进行这项操作的权限。',
  SHOT_TAKE_INTERRUPTED:'提交前制作被打断了。已完成的内容还在，可以停止后另做一版。',
  SHOT_TAKE_REVOKED:'这次制作的授权已经撤销。已完成的内容还在。',
  CONNECTION_UNCERTAIN:'暂时没连上工作台。重新连接后会先查上一次是否已开始。',
  SESSION_EXPIRED:'请重新打开工作台。制作记录和已有素材都在。'
})[e?.code]??(!e?.code&&e?.message?e.message:'这一步还没完成。已做好的内容会保留。');

async function screening(t,cut,tools,area){
  const {projectId,invoke,run,ownPlayer}=tools;
  const info=await invoke('readShotScreening',{projectId,requestId:t.requestId,planId:cut.planId});
  if(!area.isConnected)return;
  const stage=node('div','take-stage'),bar=node('div','take-between');
  const playerLabel=node('span','take-hint','正在准备播放…');
  const play=control('播放试映',()=>run(async()=>{
    if(player.running){player.stop();play.textContent='重新播放';playerLabel.textContent='已停止';}
    else await player.play();
  }),'btn btn-primary take-play');
  play.disabled=true;
  const open=node('a','take-link','在剪辑里打开 ↗');
  open.href=info.href;open.target='_blank';open.rel='noopener';
  const seconds=us=>(us/1e6).toFixed(1)+' 秒';
  bar.append(play,playerLabel,open);
  area.replaceChildren(stage,bar);
  const held=info.clips.filter(c=>c.holdTicks);
  if(held.length)area.append(node('small','take-hint',held.length+' 个镜头的台词较长，试映时会停在最后一帧，等台词说完。原视频时长不变。'));
  if(info.missing.length)area.append(node('small','take-hint',info.missing.length+' 处声音暂时留白，剪辑里可以继续补。'));
  const player=new EditPlayer(stage,(status,state)=>{
    if(!area.isConnected)return;
    play.disabled=false;
    play.textContent=player.running?'停止播放':status==='素材已就绪'?'播放试映':'重新播放';
    const label=state?seconds(state.tick)+' / '+seconds(info.durationTicks):
      status==='素材已就绪'?info.clips.length+' 镜 · '+seconds(info.durationTicks):status;
    if(playerLabel.textContent!==label)playerLabel.textContent=label;
  });
  ownPlayer(player);
  const items=[...info.clips,...info.sounds];
  await player.load(info,async revisionId=>{
    const item=items.find(i=>i.material.revisionId===revisionId);
    const {base64}=await invoke('readMediaBytes',{projectId,planId:info.plan.objectId,planRevisionId:info.plan.revisionId,
      requirementId:item.media.requirementId,objectId:item.material.objectId,revisionId});
    return fromBase64(base64);
  });
  if(area.isConnected&&player.elements.length)player.elements[0].element.hidden=false;
}

function inspectFrames(pics,index,choose,tools){
  const pane=node('dialog','take-window take-lightbox'),area=node('div','take-large'),bar=node('footer','take-foot');
  pane.setAttribute('aria-label','放大查看构图');
  function change(i){
    index=i;
    const pic=pics[i],prev=control('上一张',()=>change(i-1),'btn btn-secondary'),next=control('下一张',()=>change(i+1),'btn btn-secondary');
    prev.disabled=i===0;next.disabled=i===pics.length-1;
    bar.replaceChildren(prev,node('span','take-hint',pic.label+' / '+pics.length),next);
    if(choose)bar.append(control('用这张做首帧',()=>{pane.close();choose(pic.ref.revisionId);},'btn btn-primary'));
    bar.append(control('返回',()=>pane.close(),'take-link'));
    area.replaceChildren(tools.asset(pic));
  }
  pane.onkeydown=e=>{
    if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
      e.preventDefault();e.stopPropagation();
      change(Math.max(0,Math.min(index+(e.key==='ArrowRight'?1:-1),pics.length-1)));
    }
  };
  pane.onclose=()=>pane.remove();pane.append(area,bar);tools.body.closest('dialog').append(pane);
  change(index);pane.showModal();
}

export function renderResult(t,tools){
  const {body,foot,projectId,run,act,render,asset,reset,labels,result,report}=tools;
  const picking=t.status==='picking',title=node('div','take-between');
  const heading=node('h3','take-result-title',picking?'选一张做首帧':phase(t));
  title.append(heading,node('span','take-hint','已用 '+t.calls+' / '+t.request.maxCalls+' 次调用'));body.append(title);
  if(working(t)){
    const p=node('progress','take-progress');p.max=t.request.maxCalls;p.value=t.done;p.setAttribute('aria-label','制作进度');body.append(p);
    body.append(node('p','take-hint','可以先去做别的。关掉这个窗口，工作台仍会继续制作。'));
  }
  if(t.status==='checking'&&!t.following)body.append(node('p','take-hint',t.canQuery?
    '还没确认服务是否已经完成。查询原任务不会重新生成。':
    '服务没有返回确定结果，也不支持查询。请先去服务方核对用量。这里不会自动重发。'));
  if(t.status==='blocked')body.append(node('p','take-hint',takeError({code:t.reason})));
  if(picking)body.append(node('p','take-hint',t.request.shots.length>1?'每镜选一张。选完后，按分镜顺序继续拍。':
    t.request.goal==='preview'?'选好就会用这张继续拍，剪好后可以直接试映。':'选好就会用这张继续拍。'));
  if(t.cuts.length){
    const area=node('div','take-screening','正在打开试映…');body.append(area);
    if(t.cuts.length>1){
      const switcher=node('div','take-tabs');
      for(const [i,c]of t.cuts.entries())switcher.append(control('第 '+(i+1)+' 段',()=>{result.cut=i;render();},'take-tab'));
      area.before(switcher);
    }
    screening(t,t.cuts[result.cut??0],tools,area).catch(e=>{if(area.isConnected){area.replaceChildren();report(e);}});
  }
  const gallery=node('section','take-gallery');
  if(t.cuts.length){
    const detail=node('details','take-options');detail.append(node('summary','','看单镜素材'));
    detail.append(gallery);body.append(detail);
  }else body.append(gallery);
  const shotTitle=id=>labels.get(id)??'分镜';
  // Browsing individual takes must leave the cut, playhead and disclosure intact.
  function drawGallery(){
    const focused=gallery.contains(document.activeElement);
    for(const el of gallery.querySelectorAll('video,audio'))el.pause();
    gallery.replaceChildren();
    const selected=t.request.shots.find(s=>s.shotId===(t.shotId??result.shotId??t.current?.shotId))??t.request.shots[0];
    const shotId=selected.shotId;
    const rows=t.steps.filter(x=>x.shotId===shotId&&x.status==='complete');
    const chosen=t.picks.find(p=>p.shotId===shotId);
    if(t.request.shots.length>1&&!picking){
      const strip=node('nav','take-strip');
      for(const s of t.request.shots){
        const b=control(shotTitle(s.shotId),()=>{result.shotId=s.shotId;result.page=0;drawGallery();},'take-pill');
        b.setAttribute('aria-pressed',String(s.shotId===shotId));strip.append(b);
      }
      gallery.append(strip);
      const active=strip.querySelector('[aria-pressed=true]');
      if(active)strip.scrollLeft=Math.max(0,active.offsetLeft-strip.offsetLeft-(strip.clientWidth-active.offsetWidth)/2);
    }
    gallery.append(node('p','take-line',shotTitle(shotId)+'　'+selected.description));
    const pics=rows.filter(x=>x.medium==='image'),grid=node('div','take-variants');
    const media=(step,label)=>({scope:shotScope(projectId,selected,step.requirementId),
      ref:{objectId:step.objectId,revisionId:step.revisionId,contentHash:step.contentHash},medium:step.medium,label,selected:false});
    for(const s of rows.filter(s=>s.medium!=='image')){
      const player=asset(media(s,s.medium==='video'?'这一镜的视频':'这一镜的配音'));player.classList.add('take-clip');gallery.append(player);
    }
    const page=result.page??0,pictures=pics.map((step,i)=>media(step,'构图 '+(i+1)));
    const choose=revisionId=>run(()=>act('chooseShotFrame',{shotId,revisionId}));
    if(pics.length>2)grid.classList.add('take-many');
    for(const [i,step]of pics.entries()){
      if(i<page*8||i>=(page+1)*8)continue;
      const current=step.revisionId===chosen?.revisionId;
      const frame=node('article','take-variant'),pic=pictures[i],caption=node('div','take-between');
      caption.append(node('strong','',pic.label+(current?' · 已用作首帧':'')));
      if(picking)caption.append(control('用这张做首帧',()=>choose(step.revisionId),'btn btn-primary take-choose'));
      else if(!working(t)&&t.status!=='checking')caption.append(control('用这张拍',()=>reset(pic,shotId)));
      const enlarge=control('',()=>inspectFrames(pictures,i,picking?choose:null,tools),'take-enlarge');
      enlarge.setAttribute('aria-label','放大查看'+pic.label);enlarge.append(asset(pic));
      frame.append(enlarge,caption);grid.append(frame);
    }
    if(pics.length)gallery.append(grid);
    if(pics.length>8){
      const pages=node('div','take-between');
      const prev=control('上一页',()=>{result.page--;drawGallery();}),next=control('下一页',()=>{result.page=page+1;drawGallery();});
      prev.disabled=page===0;next.disabled=(page+1)*8>=pics.length;
      pages.append(prev,node('span','take-hint',(page+1)+' / '+Math.ceil(pics.length/8)),next);gallery.append(pages);
    }
    if(focused)gallery.querySelector('.take-pill[aria-pressed=true]')?.focus({preventScroll:true});
  }
  drawGallery();
  if(!['complete','stopped'].includes(t.status)){
    foot.append(control('停止后续制作',()=>run(()=>act('stopShotTake')),'take-link take-stop'));
    if(t.status==='checking'&&t.canQuery&&!t.following||t.status==='blocked'&&!t.interrupted&&!['failed','late','conflict','cancelled','cancel_requested'].includes(t.current?.status))
      foot.append(control(t.status==='checking'?'查询结果':'继续制作',()=>run(()=>act('continueShotTake')),'btn btn-primary'));
    else foot.append(control('先收起',tools.close,'btn btn-secondary'));
  }else{
    foot.append(control('再做一版',()=>reset(),'btn btn-secondary'),control('回到作品',tools.close,'btn btn-primary'));
  }
}
