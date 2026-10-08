import { mkdtempSync,writeFileSync,readFileSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fail } from './contracts.mjs';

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

export function inspectVideo(value,{maxBytes=maxFileBytes}={}) {
  const bytes=Buffer.from(value);
  if(!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>maxFileBytes||bytes.length<32||bytes.length>maxBytes)fail('INVALID_VIDEO_BYTES');
  container(bytes);
  const directory=mkdtempSync(join(tmpdir(),'workbench-video-'));
  try {
    const file=join(directory,'input.mp4');writeFileSync(file,bytes,{flag:'wx',mode:0o600});
    let probe;
    try {probe=JSON.parse(tool(videoTools.ffprobe,['-v','error',...inputArgs(file),'-show_streams','-show_format','-of','json'],{encoding:'utf8'}));}
    catch(e){if(e.code)throw e;fail('INVALID_VIDEO_BYTES');}
    if(probe.streams?.length!==1)fail('UNSUPPORTED_VIDEO_FORMAT');
    const s=probe.streams[0],fps=rate(s.avg_frame_rate),frameCount=Number(s.nb_frames),duration=Number(s.duration);
    if(s.codec_type!=='video'||s.codec_name!=='h264'||s.pix_fmt!=='yuv420p'||s.disposition?.attached_pic||s.side_data_list?.length||s.sample_aspect_ratio!=='1:1')fail('UNSUPPORTED_VIDEO_FORMAT');
    if(!Number.isInteger(s.width)||!Number.isInteger(s.height)||s.width<2||s.height<2||s.width>640||s.height>640||s.width%2||s.height%2)fail('VIDEO_BOUNDS_EXCEEDED');
    if(!Number.isInteger(fps)||fps<1||fps>30||rate(s.r_frame_rate)!==fps||!Number.isSafeInteger(frameCount)||frameCount<1||frameCount>300||duration<=0||duration>10||Number(s.start_time)!==0||Math.abs(duration-frameCount/fps)>0.001||Math.abs(Number(probe.format?.duration)-duration)>0.001)fail('VIDEO_BOUNDS_EXCEEDED');
    // Decode every packet/frame, with strict decoder error handling. Hash muxer
    // output is bounded; no giant raw frame buffer is retained by Node.
    const decoded=tool(videoTools.ffmpeg,['-v','error','-nostdin','-xerror','-err_detect','explode','-threads','1',...inputArgs(file),'-map','0:v:0','-an','-sn','-dn','-fps_mode','passthrough','-pix_fmt','rgb24','-c:v','rawvideo','-threads','1','-f','framehash','-hash','sha256','pipe:1'],{encoding:'utf8'});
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
