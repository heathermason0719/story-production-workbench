import { mkdtempSync,writeFileSync,readFileSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fail,hash } from './contracts.mjs';

// Trusted host executables, never request/provider supplied. No shell or URL
// inputs. This first profile deliberately supports a single silent CFR track.
export const videoTools=Object.freeze({ffmpeg:process.env.WORKBENCH_FFMPEG||'ffmpeg',ffprobe:process.env.WORKBENCH_FFPROBE||'ffprobe'});
const maxFileBytes=16*1024*1024;
function tool(executable,args,options={}) {
  const r=spawnSync(executable,args,{timeout:15000,maxBuffer:1024*1024,...options});
  if(r.error?.code==='ENOENT') fail('VIDEO_TOOL_UNAVAILABLE');
  if(r.error||r.status!==0||r.stderr?.length) fail('INVALID_VIDEO_BYTES');
  return r.stdout;
}
function container(bytes) {
  // Refuse trailing garbage, missing data, fragmented/unsupported containers
  // and truncation before invoking a demuxer that might salvage a partial file.
  const counts={};let offset=0;
  while(offset<bytes.length) {
    if(bytes.length-offset<8)fail('INVALID_VIDEO_BYTES');
    const size=bytes.readUInt32BE(offset),kind=bytes.toString('ascii',offset+4,offset+8);
    if(size<8||offset+size>bytes.length||!['ftyp','moov','mdat','free'].includes(kind))fail('INVALID_VIDEO_BYTES');
    if(offset===0&&kind!=='ftyp')fail('INVALID_VIDEO_BYTES');
    counts[kind]=(counts[kind]||0)+1;
    if(kind==='mdat'&&size===8)fail('INVALID_VIDEO_BYTES');
    offset+=size;
  }
  if(counts.ftyp!==1||counts.moov!==1||counts.mdat!==1)fail('INVALID_VIDEO_BYTES');
}
const inputArgs=file=>['-protocol_whitelist','file','-enable_drefs','0','-use_absolute_path','0','-f','mov','-i',file];
const rate=value=>{const [a,b]=String(value).split('/').map(Number);return b>0?a/b:NaN;};

// A missing codec SAR is not a declaration of square pixels. This narrow
// container profile proves native, unscaled display geometry independently.
// Keep original bytes and the missing declaration; never insert a pasp or VUI.
export function nativeVideoDisplay(bytes,width,height) {
  const reject=()=>fail('UNSUPPORTED_VIDEO_FORMAT');
  const boxes=(start,end)=>{const out=[];while(start<end){
    if(end-start<8)reject();const size=bytes.readUInt32BE(start);
    if(size<8||size>end-start)reject();out.push({kind:bytes.toString('ascii',start+4,start+8),start,end:start+size});start+=size;
  }return out;};
  const one=(list,kind)=>{const found=list.filter(b=>b.kind===kind);if(found.length!==1)reject();return found[0];};
  const children=b=>boxes(b.start+8,b.end),top=boxes(0,bytes.length),moov=children(one(top,'moov'));
  const mvhd=one(moov,'mvhd'),trak=children(one(moov,'trak')),tkhd=one(trak,'tkhd');
  const identity=[65536,0,0,0,65536,0,0,0,1073741824];
  if(mvhd.end-mvhd.start!==108||bytes[mvhd.start+8]!==0||tkhd.end-tkhd.start!==92||bytes[tkhd.start+8]!==0)reject();
  for(const [box,offset] of [[mvhd,44],[tkhd,48]])if(identity.some((v,i)=>bytes.readUInt32BE(box.start+offset+i*4)!==v))reject();
  if(trak.some(b=>!['tkhd','edts','mdia'].includes(b.kind))||bytes.readUInt32BE(tkhd.start+84)!==width*65536||bytes.readUInt32BE(tkhd.start+88)!==height*65536)reject();
  let list=trak;for(const kind of ['mdia','minf','stbl'])list=children(one(list,kind));
  const stsd=one(list,'stsd');if(stsd.end-stsd.start<16||bytes.readUInt32BE(stsd.start+8)!==0||bytes.readUInt32BE(stsd.start+12)!==1)reject();
  const entries=boxes(stsd.start+16,stsd.end),entry=one(entries,'avc1');
  if(entries.length!==1||entry.end-entry.start<86||bytes.readUInt16BE(entry.start+32)!==width||bytes.readUInt16BE(entry.start+34)!==height)reject();
  const extensions=boxes(entry.start+86,entry.end);one(extensions,'avcC');
  // Unknown geometry extensions, pasp, clap, alternate sample descriptions
  // and track aperture modes require their own evidence, not this fallback.
  if(extensions.some(b=>!['avcC','btrt'].includes(b.kind)))reject();
  return {basis:'native-mp4-display/v1',declaredSAR:null,trackWidth:width,trackHeight:height,movieMatrix:'identity',trackMatrix:'identity',sampleEntry:'avc1',pixelAspectAtom:'absent',transformation:'none'};
}

// Keep only decoded facts for unchanged bytes, never the video or its URL.
// Re-opening a shot, choosing it and playing it can otherwise decode the
// same full movie many times in a single request. Backup checks bypass this.
const decodedFacts=new Map();
export function inspectConfiguredVideo(value,config,{cache=true}={}){
  const extended=config?.provider==='bailian-wan'&&config.adapterVersion==='2';
  const adaptive=config?.parameters?.ratio==='adaptive',maxBytes=config?.maxBytes??maxFileBytes;
  const key=cache?[maxBytes,adaptive,extended,hash(value)].join('/') :null;
  if(key&&decodedFacts.has(key))return structuredClone(decodedFacts.get(key));
  const facts=inspectVideo(value,{maxBytes,adaptive,extended});
  if(key){
    if(decodedFacts.size>=64)decodedFacts.delete(decodedFacts.keys().next().value);
    decodedFacts.set(key,structuredClone(facts));
  }
  return facts;
}

export function inspectVideo(value,{maxBytes=maxFileBytes,adaptive=false,extended=false}={}) {
  const bytes=Buffer.from(value);
  if(!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>(extended?64*1024*1024:maxFileBytes)||bytes.length<32||bytes.length>maxBytes)fail('INVALID_VIDEO_BYTES');
  container(bytes);
  const directory=mkdtempSync(join(tmpdir(),'workbench-video-'));
  try {
    const file=join(directory,'input.mp4');writeFileSync(file,bytes,{flag:'wx',mode:0o600});
    let probe;
    try {probe=JSON.parse(tool(videoTools.ffprobe,['-v','error',...inputArgs(file),'-show_streams','-show_format','-of','json'],{encoding:'utf8'}));}
    catch(e){if(e.code)throw e;fail('INVALID_VIDEO_BYTES');}
    if(probe.streams?.length!==1)fail('UNSUPPORTED_VIDEO_FORMAT');
    const s=probe.streams[0],fps=rate(s.avg_frame_rate),frameCount=Number(s.nb_frames),duration=Number(s.duration);
    if(s.codec_type!=='video'||s.codec_name!=='h264'||s.pix_fmt!=='yuv420p'||s.disposition?.attached_pic||s.side_data_list?.length)fail('UNSUPPORTED_VIDEO_FORMAT');
    if(!Number.isInteger(s.width)||!Number.isInteger(s.height)||s.width<2||s.height<2||(extended?(s.width>4096||s.height>4096||s.width*s.height>3072*1080):adaptive?(s.width>1280||s.height>1280||s.width*s.height>1280*640):(s.width>640||s.height>640))||s.width%2||s.height%2)fail('VIDEO_BOUNDS_EXCEEDED');
    if(!Number.isInteger(fps)||fps<1||fps>30||rate(s.r_frame_rate)!==fps||!Number.isSafeInteger(frameCount)||frameCount<1||frameCount>(extended?900:300)||duration<=0||duration>(extended?30:10)||Number(s.start_time)!==0||Math.abs(duration-frameCount/fps)>0.001||Math.abs(Number(probe.format?.duration)-duration)>0.001)fail('VIDEO_BOUNDS_EXCEEDED');
    if(s.sample_aspect_ratio!=='1:1') {
      if(s.sample_aspect_ratio!==undefined)fail('UNSUPPORTED_VIDEO_FORMAT');
      nativeVideoDisplay(bytes,s.width,s.height);
      const frames=JSON.parse(tool(videoTools.ffprobe,['-v','error',...inputArgs(file),'-select_streams','v:0','-show_entries','frame=width,height,pix_fmt,sample_aspect_ratio','-of','json'],{encoding:'utf8'})).frames;
      if(frames?.length!==frameCount||frames.some(f=>f.width!==s.width||f.height!==s.height||f.pix_fmt!=='yuv420p'||(f.sample_aspect_ratio!==undefined&&f.sample_aspect_ratio!=='1:1')))fail('UNSUPPORTED_VIDEO_FORMAT');
    }
    // Decode every packet/frame, with strict decoder error handling. Hash muxer
    // output is bounded; no giant raw frame buffer is retained by Node.
    const decoded=tool(videoTools.ffmpeg,['-v','error','-nostdin','-xerror','-err_detect','explode','-threads','1',...inputArgs(file),'-map','0:v:0','-an','-sn','-dn','-fps_mode','passthrough','-pix_fmt','rgb24','-c:v','rawvideo','-threads','1','-f','framehash','-hash','sha256','pipe:1'],{encoding:'utf8',timeout:extended?90000:15000});
    const frames=decoded.split('\n').filter(line=>line.trim()&&!line.startsWith('#')).map(line=>line.split(',').map(x=>x.trim()));
    const timeBase=decoded.match(/^#tb 0: (\d+)\/(\d+)$/m);
    if(!timeBase||Number(timeBase[1])/Number(timeBase[2])!==1/fps||frames.length!==frameCount||frames.some((f,i)=>f.length!==6||Number(f[0])!==0||Number(f[1])!==i||Number(f[2])!==i||Number(f[3])!==1||Number(f[4])!==s.width*s.height*3||!/^[a-f0-9]{64}$/.test(f[5])))fail('INVALID_VIDEO_BYTES');
    return {mimeType:'video/mp4',byteLength:bytes.length,width:s.width,height:s.height,durationMs:frameCount*1000/fps,frameCount,fps,streams:[{index:0,type:'video',codec:'h264',pixelFormat:'yuv420p',timeBase:s.time_base}]};
  } finally {rmSync(directory,{recursive:true,force:true});}
}

export function syntheticVideo({width=64,height=48,fps=4,frameCount=8,seed=1}={}) {
  if(![width,height,fps,frameCount,seed].every(Number.isSafeInteger)||width<2||height<2||width>640||height>640||width%2||height%2||fps<1||fps>30||frameCount<1||frameCount>300||frameCount/fps>10)fail('INVALID_MEDIA_REQUEST');
  const directory=mkdtempSync(join(tmpdir(),'workbench-video-fake-'));
  try {
    // Real moving RGB frames, separately encoded into an ordinary MP4. Seed
    // changes each candidate's pixels, not just its filename or metadata.
    const raw=Buffer.alloc(width*height*3*frameCount);
    for(let frame=0;frame<frameCount;frame++)for(let y=0;y<height;y++)for(let x=0;x<width;x++) {
      const at=((frame*height+y)*width+x)*3;
      raw[at]=(seed+x*3+frame*29)%256;raw[at+1]=(seed*7+y*5+frame*13)%256;raw[at+2]=(seed*11+x+y+frame*47)%256;
    }
    const output=join(directory,'synthetic.mp4');
    tool(videoTools.ffmpeg,['-v','error','-nostdin','-f','rawvideo','-pixel_format','rgb24','-video_size',`${width}x${height}`,'-framerate',String(fps),'-i','pipe:0','-frames:v',String(frameCount),'-an','-c:v','libx264','-threads','1','-preset','ultrafast','-pix_fmt','yuv420p','-vf','setsar=1','-movflags','+faststart','-map_metadata','-1',output],{input:raw});
    return readFileSync(output);
  } finally {rmSync(directory,{recursive:true,force:true});}
}
