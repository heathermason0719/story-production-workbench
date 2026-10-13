// Client proposal arithmetic only. Core revalidates every saved Revision.
export function secondsToTicks(value){
  if(!/^\d+(\.\d{1,6})?$/.test(String(value)))throw Error('时间需为非负秒数，最多六位小数');
  const tick=Math.round(Number(value)*1000000);if(!Number.isSafeInteger(tick)||tick>3600000000)throw Error('时间超出一小时范围');return tick;
}
export function adjustEdit(proposal,raw,materials){
  const result=structuredClone(proposal),integer=(value,min,max)=>{const n=Number(value);if(String(value).trim()===''||!Number.isSafeInteger(n)||n<min||n>max)throw Error('源入出点与长度必须为范围内的整数');return n;};
  let tick=0;
  for(const c of result.clips){
    const fields=raw.clips[c.shotId],m=materials.find(m=>m.reference.revisionId===c.material?.revisionId);
    if(c.kind==='still')c.durationTicks=integer(secondsToTicks(fields.duration),1,3600000000);
    else if(m){c.sourceIn=integer(fields.sourceIn,0,m.sourceLength-1);c.sourceOut=integer(fields.sourceOut,c.sourceIn+1,m.sourceLength);c.durationTicks=Math.round((c.sourceOut-c.sourceIn)*m.sourceTimeBase.numerator*1000000/m.sourceTimeBase.denominator);}
    c.startTick=tick;tick+=c.durationTicks;if(tick>3600000000)throw Error('计划超出一小时范围');
  }
  for(const s of result.sounds){
    const fields=raw.sounds[s.cueId],m=materials.find(m=>m.reference.revisionId===s.material?.revisionId);
    s.startTick=secondsToTicks(fields.start);s.gain=Number(fields.gain);
    if(String(fields.gain).trim()===''||!Number.isFinite(s.gain)||s.gain<0||s.gain>2)throw Error('增益需在0到2之间');
    if(m){s.sourceIn=integer(fields.sourceIn,0,m.sourceLength-1);s.sourceOut=s.sourceIn+integer(fields.length,1,m.sourceLength-s.sourceIn);s.durationTicks=Math.round((s.sourceOut-s.sourceIn)*m.sourceTimeBase.numerator*1000000/m.sourceTimeBase.denominator);}
  }
  return result;
}
export function adjustmentFields(proposal){return {
  clips:Object.fromEntries(proposal.clips.map(c=>[c.shotId,{sourceIn:String(c.sourceIn),sourceOut:String(c.sourceOut),duration:String(c.durationTicks/1000000)}])),
  sounds:Object.fromEntries(proposal.sounds.map(s=>[s.cueId,{start:String(s.startTick/1000000),sourceIn:String(s.sourceIn),length:String(s.sourceOut-s.sourceIn),gain:String(s.gain)}]))
};}
