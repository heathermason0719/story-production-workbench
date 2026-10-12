import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createHash } from 'node:crypto';
import { bailianSocket } from '../src/bailian-transport.mjs';

function frame(opcode,data,fin=true){const b=Buffer.from(data),h=Buffer.alloc(b.length<126?2:4);h[0]=(fin?128:0)|opcode;h[1]=b.length<126?b.length:126;if(h.length===4)h.writeUInt16BE(b.length,2);return Buffer.concat([h,b]);}
function mockWire({status=101,badAccept=false}={}){
 const socket=new EventEmitter(),sent=[];socket.destroy=()=>{};socket.write=b=>sent.push(b);
 let options,req,url;
 const request=(target,o)=>{url=target.href;options=o;req=new EventEmitter();req.destroy=()=>{};req.end=()=>queueMicrotask(()=>{
  if(status!==101){req.emit('response',{statusCode:status,resume(){}});return;}
  const accept=createHash('sha1').update(o.headers['Sec-WebSocket-Key']+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  req.emit('upgrade',{statusCode:101,headers:{upgrade:'websocket',connection:'Upgrade','sec-websocket-accept':badAccept?'invalid':accept}},socket,Buffer.alloc(0));
 });return req;};
 return {request,socket,sent,get options(){return options;},get url(){return url;}};
}
const tick=()=>new Promise(r=>setImmediate(r));
const opts={url:'wss://ws-bbvmt4369h4054cj.cn-beijing.maas.aliyuncs.com/api-ws/v1/inference',headers:{Authorization:'Bearer synthetic-only','X-DashScope-WorkSpace':'ws-bbvmt4369h4054cj'}};

test('Bailian websocket handshake masks outbound frames and reassembles fragmented binary with ping',async()=>{
 const w=mockWire(),messages=[],errors=[];let opened=0,closed=0;
 const client=bailianSocket({...opts,request:w.request,onOpen(){opened++;},onMessage:(...args)=>messages.push(args),onError:e=>errors.push(e),onClose:()=>closed++});await tick();
 assert.equal(opened,1);assert.equal(w.options.headers.Authorization,opts.headers.Authorization);
 assert.equal(w.url,'https://ws-bbvmt4369h4054cj.cn-beijing.maas.aliyuncs.com/api-ws/v1/inference');assert.equal(w.options.headers['X-DashScope-WorkSpace'],'ws-bbvmt4369h4054cj');
 client.send({text:'中文'});const b=w.sent[0],offset=(b[1]&127)<126?2:4,mask=b.subarray(offset,offset+4),plain=Buffer.from(b.subarray(offset+4));for(let i=0;i<plain.length;i++)plain[i]^=mask[i%4];assert.equal(b[1]&128,128);assert.deepEqual(JSON.parse(plain),{text:'中文'});
 const stream=Buffer.concat([frame(2,'abc',false),frame(9,'ping'),frame(0,'def'),frame(1,'{"ok":true}')]);for(const byte of stream)w.socket.emit('data',Buffer.from([byte]));
 assert.deepEqual(messages,[[Buffer.from('abcdef'),true],['{"ok":true}',false]]);assert.equal(w.sent[1][0],138);assert.deepEqual(errors,[]);
 w.socket.emit('data',frame(8,Buffer.alloc(0)));assert.equal(closed,1);client.close();
});
for(const mode of ['401','403','500','bad-accept','masked-server','orphan-continuation','invalid-utf8','oversize','fragment-overflow','socket-error','aborted'])test('Bailian websocket bounded failure '+mode,async()=>{
 const w=mockWire({status:Number(mode)||101,badAccept:mode==='bad-accept'}),errors=[],messages=[],abort=new AbortController();let closed=0;
 const client=bailianSocket({...opts,request:w.request,signal:abort.signal,maxBytes:256,onOpen(){},onMessage:x=>messages.push(x),onError:e=>errors.push(e.code),onClose:()=>closed++});await tick();
 if(mode==='masked-server')w.socket.emit('data',Buffer.from([130,128]));
 if(mode==='orphan-continuation')w.socket.emit('data',frame(0,'x'));
 if(mode==='invalid-utf8')w.socket.emit('data',frame(1,Buffer.from([255])));
 if(mode==='oversize')w.socket.emit('data',frame(2,Buffer.alloc(257)));
 if(mode==='fragment-overflow'){w.socket.emit('data',frame(2,Buffer.alloc(200),false));w.socket.emit('data',frame(0,Buffer.alloc(100)));}
 if(mode==='socket-error')w.socket.emit('error',Error('secret'));
 if(mode==='aborted')abort.abort();
 assert.equal(errors.length+closed,1);assert.equal(messages.length,0);if(mode==='401'||mode==='403')assert.deepEqual(errors,['BAILIAN_AUTH_REJECTED']);assert.ok(!JSON.stringify(errors).includes('secret'));client.close();
});
