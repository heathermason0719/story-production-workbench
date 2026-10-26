import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { once } from 'node:events';

// Isolated real Chrome, no npm/browser package and no user's browser profile.
export async function browser({profileRoot=tmpdir()}={}) {
  const profile=mkdtempSync(join(profileRoot,'p1b-chrome-'));
  const executable=process.env.WORKBENCH_CHROME??'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  const child=spawn(executable,['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-component-update','--disable-sync','--disable-extensions','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:['ignore','ignore','pipe']});
  const done=once(child,'exit');let stderr='';
  const url=await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('Chrome startup timeout: '+stderr.slice(-500))),15000);
    child.once('error',reject);child.stderr.on('data',b=>{stderr+=b;const match=stderr.match(/DevTools listening on (ws:\/\/\S+)/);if(match){clearTimeout(timer);resolve(match[1]);}});
    child.once('exit',()=>{clearTimeout(timer);reject(Error('Chrome exited before debugger: '+stderr.slice(-500)));});
  }).catch(async e=>{child.kill('SIGKILL');await done.catch(()=>{});rmSync(profile,{recursive:true,force:true});throw e;});
  const ws=new WebSocket(url);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
  let next=1;const pending=new Map(),errors=[],beforeUnload=new Set();
  ws.onmessage=event=>{const m=JSON.parse(event.data);if(m.id){const p=pending.get(m.id);if(!p)return;pending.delete(m.id);clearTimeout(p.timer);m.error?p.reject(Error(JSON.stringify(m.error))):p.resolve(m.result);}else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails);else if(m.method==='Page.javascriptDialogOpening'&&m.params.type==='beforeunload'&&beforeUnload.delete(m.sessionId))send('Page.handleJavaScriptDialog',{accept:true},m.sessionId).catch(e=>errors.push({message:e.message}));};
  function send(method,params={},sessionId) {return new Promise((resolve,reject)=>{const id=next++,timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout '+method));},10000);pending.set(id,{resolve,reject,timer});ws.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));});}
  async function page(url) {
    const {targetId}=await send('Target.createTarget',{url:'about:blank'}),{sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});
    const cdp=(method,params)=>send(method,params,sessionId);
    await cdp('Runtime.enable');await cdp('Page.enable');await cdp('Emulation.setDeviceMetricsOverride',{width:1200,height:1000,deviceScaleFactor:1,mobile:false});
    const evaluate=async expression=>{const r=await cdp('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;};
    async function wait(expression) {const start=Date.now();while(Date.now()-start<10000){if(await evaluate(expression))return;await new Promise(r=>setTimeout(r,40));}throw Error('UI wait failed: '+expression+'; '+await evaluate('document.body.innerText'));}
    async function click(selector){await wait(`!!document.querySelector(${JSON.stringify(selector)}) && !document.querySelector(${JSON.stringify(selector)}).disabled`);const rect=await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);await cdp('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...rect});await cdp('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...rect});}
    async function fill(selector,text){await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.focus();e.select();})()`);await cdp('Input.insertText',{text});}
    await cdp('Page.navigate',{url});
    return {evaluate,wait,click,fill,cdp,acceptNextBeforeUnload:()=>beforeUnload.add(sessionId),screenshot:async()=>Buffer.from((await cdp('Page.captureScreenshot',{format:'png',captureBeyondViewport:true})).data,'base64'),close:()=>send('Target.closeTarget',{targetId})};
  }
  return {page,errors,version:await send('Browser.getVersion'),close:async()=>{ws.close();child.kill('SIGKILL');await done;for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error('Browser closed'));}rmSync(profile,{recursive:true,force:true});}};
}
