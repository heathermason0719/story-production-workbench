export class EditPlayer {
 constructor(container,onState){this.container=container;this.onState=onState;this.elements=[];this.urls=[];this.nodes=[];this.events=[];this.closed=false;this.frame=0;}
 async load(playback,fetchBytes){
  this.playback=playback;if(!playback.ready)throw Error('计划存在阻塞，请核对素材诊断');
  this.context=new AudioContext();this.analyser=this.context.createAnalyser();this.analyser.fftSize=256;this.analyser.connect(this.context.destination);this.meter=new Float32Array(256);this.buffers=new Map();
  for(const item of [...playback.clips,...playback.sounds]){
   const bytes=await fetchBytes(item.material.revisionId);if(this.closed)return;
   if(item.media.kind==='audio'){this.buffers.set(item.cueId,await this.context.decodeAudioData(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)));continue;}
   const element=document.createElement(item.kind==='video'?'video':'img'),url=URL.createObjectURL(new Blob([bytes],{type:item.media.manifest.mimeType}));this.urls.push(url);element.src=url;element.hidden=true;element.setAttribute('aria-label',item.kind==='still'?'主动选择的静帧片段':'准确镜头视频');
   if(item.kind==='video'){element.muted=true;element.preload='auto';element.playsInline=true;}
   this.container.append(element);this.elements.push({item,element});
   await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('素材解码超时')),10000);const done=()=>{clearTimeout(timer);resolve();},bad=()=>{clearTimeout(timer);reject(Error('浏览器无法解码此准确素材'));};element.addEventListener(item.kind==='video'?'canplaythrough':'load',done,{once:true});element.addEventListener('error',bad,{once:true});if(item.kind==='video'&&element.readyState>=4||item.kind==='still'&&element.complete&&element.naturalWidth)done();});
  }
  if(!this.closed){this.loaded=true;this.onState('素材已就绪');}
 }
 async play(){
  if(!this.loaded||this.closed)throw Error('素材尚未就绪');this.stop();this.events=[];await this.context.resume();if(this.context.state!=='running')throw Error('声音设备未开始运行');
  // A stopped or completed preview still displays its last frame. Clear it
  // on replay before starting the first shot, including after an early stop.
  for(const {element} of this.elements)element.hidden=true;
  this.running=true;this.origin=this.context.currentTime+0.08;this.active=null;
  for(const s of this.playback.sounds){const source=this.context.createBufferSource(),gain=this.context.createGain();source.buffer=this.buffers.get(s.cueId);gain.gain.value=s.gain;source.connect(gain);gain.connect(this.analyser);const rate=s.media.manifest.sampleRate,when=this.origin+s.startTick/1000000;
   source.start(when,s.sourceIn/rate,(s.sourceOut-s.sourceIn)/rate);source.onended=()=>{if(this.running)this.events.push({kind:'audio-ended',cueId:s.cueId,tick:Math.round((this.context.currentTime-this.origin)*1000000)});};this.nodes.push(source);this.events.push({kind:'audio-scheduled',cueId:s.cueId,startTick:s.startTick,endTick:s.startTick+s.durationTicks,sourceIn:s.sourceIn,sourceOut:s.sourceOut,sampleRate:rate});
  }
  this.onState('连续播放中');this.update();
 }
 update(){
  if(!this.running||this.closed)return;const tick=Math.max(0,Math.round((this.context.currentTime-this.origin)*1000000));
  if(tick>=this.playback.durationTicks){this.last={tick:this.playback.durationTicks,ended:true,rms:0};this.stop();this.onState('播放完成');return;}
  const current=this.elements.find(({item})=>tick>=item.startTick&&tick<item.startTick+item.durationTicks);
  const holding=this.playback.mode==='workprint'&&current?.item.holdTicks>0&&
    tick>=current.item.startTick+current.item.durationTicks-current.item.holdTicks;
  if(!current){this.failure(Error('这段画面缺失，请检查剪辑。'));return;}
  if(current!==this.active){if(this.active){this.active.element.hidden=true;this.active.element.pause?.();}this.active=current;const {item,element}=current;element.hidden=false;this.events.push({kind:'shot-start',shotId:item.shotId,plannedTick:item.startTick,actualTick:tick,kindOfClip:item.kind});
   if(item.kind==='video'&&!holding){element.currentTime=item.sourceIn/item.media.manifest.fps+Math.max(0,tick-item.startTick)/1000000;element.play().catch(e=>{if(this.running)this.failure(e);});}
  }
  const {item,element}=current;let drift=0;
  if(holding&&item.kind==='video'){
   if(element.error){this.failure(Error('视频解码失败'));return;}
   if(!element.paused)element.pause();
   const finalFrame=(item.sourceOut-1)/item.media.manifest.fps;
   if(!element.seeking&&Math.abs(element.currentTime-finalFrame)>.5/item.media.manifest.fps)element.currentTime=finalFrame;
  }else if(item.kind==='video'){const wanted=item.sourceIn/item.media.manifest.fps+(tick-item.startTick)/1000000;drift=element.currentTime-wanted;if(element.error){this.failure(Error('视频解码失败'));return;}if(Math.abs(drift)>0.12)element.currentTime=wanted;}
  this.analyser.getFloatTimeDomainData(this.meter);const rms=Math.sqrt(this.meter.reduce((n,x)=>n+x*x,0)/this.meter.length);
  this.last={tick,shotId:item.shotId,kind:item.kind,videoTime:element.currentTime??null,videoDrift:drift,rms,activeCueIds:this.playback.sounds.filter(s=>tick>=s.startTick&&tick<s.startTick+s.durationTicks).map(s=>s.cueId)};this.onState('连续播放中',this.last);this.frame=requestAnimationFrame(()=>this.update());
 }
 failure(e){this.stop();this.onState('播放停止：'+e.message);}
 stop(){this.running=false;cancelAnimationFrame(this.frame);for(const n of this.nodes)try{n.stop();}catch{}this.nodes=[];for(const {element} of this.elements)element.pause?.();}
 snapshot(){return {running:this.running,clock:this.context?.state,...this.last,events:this.events};}
 async close(){this.closed=true;this.stop();this.elements.forEach(({element})=>{element.removeAttribute('src');element.load?.();element.remove();});this.urls.forEach(URL.revokeObjectURL);if(this.context&&this.context.state!=='closed')await this.context.close();}
}
