import { inflateSync, deflateSync } from 'node:zlib';
import { fail } from './contracts.mjs';

const signature=Buffer.from([137,80,78,71,13,10,26,10]);
export function crc32(bytes) {
  let crc=0xffffffff;
  for(const byte of bytes){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
  return (crc^0xffffffff)>>>0;
}
// Deliberately narrow first receiver: non-interlaced, 8-bit RGB/RGBA PNG.
// Every chunk, compressed stream, scanline and filter is checked; a signature
// or a vendor MIME declaration alone never constitutes readable media.
export function inspectPNG(bytes,options) { return decodePNG(bytes,options).metadata; }
function decodePNG(bytes,{maxBytes=16*1024*1024,maxPixels=4096*4096}={}) {
  if(!Buffer.isBuffer(bytes)||bytes.length>maxBytes||!bytes.subarray(0,8).equals(signature))fail('INVALID_IMAGE_BYTES');
  let offset=8,header=null,ended=false,dataEnded=false;const parts=[];
  while(offset<bytes.length){
    if(offset+12>bytes.length)fail('INVALID_IMAGE_BYTES');
    const size=bytes.readUInt32BE(offset),type=bytes.toString('ascii',offset+4,offset+8),end=offset+12+size;
    if(end>bytes.length||crc32(bytes.subarray(offset+4,end-4))!==bytes.readUInt32BE(end-4))fail('INVALID_IMAGE_BYTES');
    const body=bytes.subarray(offset+8,end-4);
    if(!header&&type!=='IHDR')fail('INVALID_IMAGE_BYTES');
    if(type==='IHDR'){
      if(header||size!==13)fail('INVALID_IMAGE_BYTES');
      const width=body.readUInt32BE(0),height=body.readUInt32BE(4),channels=body[9]===2?3:body[9]===6?4:0;
      if(!width||!height||width>4096||height>4096||width*height>maxPixels||body[8]!==8||!channels||body[10]||body[11]||body[12])fail('UNSUPPORTED_IMAGE_FORMAT');
      header={width,height,channels};
    }else if(type==='IDAT'){
      if(dataEnded)fail('INVALID_IMAGE_BYTES');parts.push(body);
    }else if(type==='IEND'){
      if(size||!parts.length||end!==bytes.length)fail('INVALID_IMAGE_BYTES');ended=true;
    }else {
      // These ancillary metadata chunks do not alter decoded RGB pixels.
      // Animated PNG control/frame chunks and unknown critical chunks fail.
      if(!['cHRM','gAMA','sRGB','pHYs','iCCP','eXIf','tEXt','zTXt','iTXt','caBX'].includes(type))fail('UNSUPPORTED_IMAGE_FORMAT');
    }
    if(parts.length&&type!=='IDAT')dataEnded=true;
    offset=end;
  }
  if(!ended)fail('INVALID_IMAGE_BYTES');
  const {width,height,channels}=header,stride=width*channels,expected=(stride+1)*height;
  let decoded;
  try{const compressed=Buffer.concat(parts),result=inflateSync(compressed,{maxOutputLength:expected,info:true});if(result.engine.bytesWritten!==compressed.length)fail('INVALID_IMAGE_BYTES');decoded=result.buffer;}catch{fail('INVALID_IMAGE_BYTES');}
  if(decoded.length!==expected)fail('INVALID_IMAGE_BYTES');
  const pixels=Buffer.alloc(stride*height);
  for(let y=0;y<height;y++){
    const filter=decoded[y*(stride+1)];if(filter>4)fail('INVALID_IMAGE_BYTES');
    for(let x=0;x<stride;x++){
      const a=x>=channels?pixels[y*stride+x-channels]:0,b=y?pixels[(y-1)*stride+x]:0,c=y&&x>=channels?pixels[(y-1)*stride+x-channels]:0;
      const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c),paeth=pa<=pb&&pa<=pc?a:pb<=pc?b:c;
      pixels[y*stride+x]=(decoded[y*(stride+1)+1+x]+[0,a,b,Math.floor((a+b)/2),paeth][filter])&255;
    }
  }
  return {metadata:{mimeType:'image/png',byteLength:bytes.length,width,height},pixels,channels};
}
function rgbPNG(width,height,raw){
  const chunk=(type,body)=>{const b=Buffer.alloc(body.length+12);b.writeUInt32BE(body.length);b.write(type,4);body.copy(b,8);b.writeUInt32BE(crc32(b.subarray(4,-4)),b.length-4);return b;};
  const h=Buffer.alloc(13);h.writeUInt32BE(width);h.writeUInt32BE(height,4);h[8]=8;h[9]=2;
  return Buffer.concat([signature,chunk('IHDR',h),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}
// Some platforms produce an alpha channel for opaque photos as well. Strip
// it at the Wan boundary, compositing translucent pixels on white.
export function opaquePNG(bytes){
  if(bytes[25]===2)return bytes;
  const {metadata:{width,height},pixels}=decodePNG(bytes);
  const raw=Buffer.alloc((width*3+1)*height);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const i=(y*width+x)*4,alpha=pixels[i+3],dest=(y*(width*3+1))+1+x*3;
    for(let c=0;c<3;c++)raw[dest+c]=Math.round(pixels[i+c]*alpha/255+255-alpha);
  }
  return rgbPNG(width,height,raw);
}
export function syntheticPNG(width=32,height=32,seed=0){
  const raw=Buffer.alloc((width*3+1)*height);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){const i=y*(width*3+1)+1+x*3;raw[i]=(x*7+seed*53)&255;raw[i+1]=(y*9+seed*37)&255;raw[i+2]=(x+y+seed*71)&255;}
  return rgbPNG(width,height,raw);
}
