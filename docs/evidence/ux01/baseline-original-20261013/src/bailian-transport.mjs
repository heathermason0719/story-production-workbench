import { request as httpsRequest } from 'node:https';
import { createHash,randomBytes } from 'node:crypto';
import { fail } from './contracts.mjs';

export async function bailianHTTP({url,method='GET',headers={},body,signal,maxBytes=65536}){
 const r=await fetch(url,{method,headers,body:body===undefined?undefined:JSON.stringify(body),signal,redirect:'error'});
 const chunks=[];let length=0;
 if(r.body)for await(const chunk of r.body){length+=chunk.length;if(length>maxBytes)fail('BAILIAN_RESPONSE_LIMIT');chunks.push(chunk);}
 return {status:r.status,bytes:Buffer.concat(chunks)};
}
// A bounded RFC6455 client for the authenticated duplex TTS stream. No SDK,
// redirects, reconnects, extensions or implicit environment/credential lookup.
// request injection is solely for loopback transport tests.
export function bailianSocket({url,headers,signal,onOpen,onMessage,onError,onClose,maxBytes=4*1024*1024,request=httpsRequest}){
 const u=new URL(url);if(u.protocol!=='wss:')fail('INVALID_BAILIAN_ENDPOINT');u.protocol='https:';
 const key=randomBytes(16).toString('base64');let socket,buffer=Buffer.alloc(0),closed=false,total=0,fragments=[],fragmentOpcode=0,fragmentSize=0;
 const stop=()=>{if(closed)return;closed=true;req.destroy();socket?.destroy();signal?.removeEventListener('abort',abort);};
 const error=code=>{if(closed)return;stop();onError({code});};
 const abort=()=>{if(closed)return;stop();onClose();};
 function sendFrame(opcode,data){
  if(closed||!socket)fail('BAILIAN_SOCKET_CLOSED');
  const bytes=Buffer.from(data);if(bytes.length>65536)fail('BAILIAN_MESSAGE_LIMIT');
  const mask=randomBytes(4),n=bytes.length,header=Buffer.alloc(n<126?6:8);header[0]=0x80|opcode;
  if(n<126){header[1]=0x80|n;mask.copy(header,2);}else{header[1]=0xfe;header.writeUInt16BE(n,2);mask.copy(header,4);}
  const encoded=Buffer.from(bytes);for(let i=0;i<n;i++)encoded[i]^=mask[i%4];socket.write(Buffer.concat([header,encoded]));
 }
 function consume(chunk){
  if(closed)return;
  total+=chunk.length;if(total>maxBytes+1024*1024)return error('BAILIAN_STREAM_LIMIT');
  buffer=Buffer.concat([buffer,chunk]);
  try{while(buffer.length>=2&&!closed){
   const first=buffer[0],opcode=first&15,fin=!!(first&128);let size=buffer[1]&127,offset=2;
   if(first&112||buffer[1]&128||![0,1,2,8,9,10].includes(opcode))return error('BAILIAN_FRAME_PROTOCOL');
   if(size===126){if(buffer.length<4)return;size=buffer.readUInt16BE(2);offset=4;if(size<126)return error('BAILIAN_FRAME_PROTOCOL');}
   else if(size===127){if(buffer.length<10)return;const n=buffer.readBigUInt64BE(2);if(n>BigInt(maxBytes)||n<65536n)return error('BAILIAN_FRAME_LIMIT');size=Number(n);offset=10;}
   if(size>maxBytes||opcode>=8&&(!fin||size>125))return error('BAILIAN_FRAME_LIMIT');
   if(buffer.length<offset+size)return;
   const data=buffer.subarray(offset,offset+size);buffer=buffer.subarray(offset+size);
   if(opcode===8){if(size===1)return error('BAILIAN_FRAME_PROTOCOL');stop();onClose();return;}
   if(opcode===9){sendFrame(10,data);continue;}if(opcode===10)continue;
   if(opcode===0&&!fragmentOpcode||opcode!==0&&fragmentOpcode)return error('BAILIAN_FRAME_PROTOCOL');
   if(opcode)fragmentOpcode=opcode;fragments.push(data);fragmentSize+=size;
   if(fragmentSize>maxBytes)return error('BAILIAN_FRAME_LIMIT');
   if(fin){const payload=Buffer.concat(fragments),kind=fragmentOpcode;fragments=[];fragmentSize=0;fragmentOpcode=0;
    onMessage(kind===1?new TextDecoder('utf-8',{fatal:true}).decode(payload):payload,kind===2);
   }
  }}catch{error('BAILIAN_FRAME_PROTOCOL');}
 }
 const req=request(u,{method:'GET',headers:{...headers,Connection:'Upgrade',Upgrade:'websocket','Sec-WebSocket-Version':'13','Sec-WebSocket-Key':key}});
 req.on('upgrade',(r,s,head)=>{
  socket=s;
  const expected=createHash('sha1').update(key+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  if(closed){s.destroy();return;}
  if(r.statusCode!==101||r.headers['sec-websocket-accept']!==expected||String(r.headers.upgrade).toLowerCase()!=='websocket'||!String(r.headers.connection).toLowerCase().split(/\s*,\s*/).includes('upgrade')||r.headers['sec-websocket-extensions'])return error('BAILIAN_HANDSHAKE_INVALID');
  s.on('data',consume);s.on('error',()=>error('BAILIAN_SOCKET_ERROR'));s.on('close',()=>{if(!closed){stop();onClose();}});
  try{onOpen();if(head.length)consume(head);}catch{error('BAILIAN_SOCKET_PROTOCOL');}
 });
 req.on('response',r=>{r.resume();error(r.statusCode===401||r.statusCode===403?'BAILIAN_AUTH_REJECTED':'BAILIAN_HANDSHAKE_FAILED');});
 req.on('error',()=>error('BAILIAN_SOCKET_ERROR'));
 signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();else req.end();
 return {send:message=>sendFrame(1,Buffer.from(JSON.stringify(message))),close:stop};
}
