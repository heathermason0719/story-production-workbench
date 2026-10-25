import { createConnection } from 'node:net';
import { spawn } from 'node:child_process';
import { resolve,join,dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync,lstatSync,unlinkSync,mkdirSync,rmdirSync,renameSync,writeFileSync,openSync,closeSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { privateDirectory,readPrivate } from './project-provisioning.mjs';
import { fail } from './contracts.mjs';
export function nativeRequest(path,action){return new Promise((resolve,reject)=>{
  const client=createConnection(path),timer=setTimeout(()=>{client.destroy();reject(Error('WRITING_HOST_TIMEOUT'));},4000);let response='';
  client.on('connect',()=>client.write(action+'\n'));client.on('data',b=>{response+=b;if(response.length>65536)client.destroy();});
  client.on('error',e=>{clearTimeout(timer);reject(e);});client.on('end',()=>{clearTimeout(timer);try{const data=JSON.parse(response);if(!data.ok)throw Error(data.code);resolve(data);}catch(e){reject(e);}});
});}
export function acquireStartupLock(privateRoot){
  const lock=join(privateRoot,'startup.lock'),nonce=randomUUID();
  try{mkdirSync(lock,{mode:0o700});}
  catch(e){
    if(e.code!=='EEXIST')throw e;privateDirectory(lock);
    const ownerPath=join(lock,'owner.json'),owner=existsSync(ownerPath)?readPrivate(ownerPath):null;
    let alive=false;if(owner){if(!Number.isSafeInteger(owner.pid)||owner.pid<1)fail('UNTRUSTED_STARTUP_LOCK');try{process.kill(owner.pid,0);alive=true;}catch(error){if(error.code!=='ESRCH')throw error;}}
    if(alive||(!owner&&Date.now()-lstatSync(lock).mtimeMs<15000))fail('WRITING_STARTUP_IN_PROGRESS');
    // A killed launcher may leave this private lock. Never signal its PID or
    // touch a live owner; the Unix listener still fences concurrent hosts.
    const stale=join(privateRoot,'stale-startup-'+nonce);renameSync(lock,stale);
    if(owner)unlinkSync(join(stale,'owner.json'));rmdirSync(stale);mkdirSync(lock,{mode:0o700});
  }
  writeFileSync(join(lock,'owner.json'),JSON.stringify({pid:process.pid,nonce}),{flag:'wx',mode:0o600});
  return ()=>{if(existsSync(lock)&&readPrivate(join(lock,'owner.json')).nonce===nonce){unlinkSync(join(lock,'owner.json'));rmdirSync(lock);}};
}
export async function launchWriter({directory,stop=false,open=true,studio=false}={}){
  directory=resolve(directory);privateDirectory(directory);const privateRoot=join(directory,'private');privateDirectory(privateRoot);
  const socket=join(privateRoot,'control.sock');let response;
  try{response=await nativeRequest(socket,stop?'stop':'open');}
  catch(error){
    if(!['ENOENT','ECONNREFUSED'].includes(error.code))throw error;
    if(stop)return {stopped:true};
    const release=acquireStartupLock(privateRoot);
    try{
      if(existsSync(socket)){const st=lstatSync(socket);if(!st.isSocket()||st.uid!==process.getuid())fail('UNTRUSTED_WRITING_SOCKET');unlinkSync(socket);}
      const log=openSync(join(privateRoot,'host.log'),'a',0o600);
      const child=spawn(process.execPath,[fileURLToPath(new URL('./writer-host.mjs',import.meta.url)),directory],{stdio:['ignore',log,log],detached:true});closeSync(log);child.unref();
      writeFileSync(join(privateRoot,'host.pid'),String(child.pid),{mode:0o600});
      for(let i=0;i<100;i++){try{response=await nativeRequest(socket,'open');break;}catch(e){if(!['ENOENT','ECONNREFUSED'].includes(e.code))throw e;await new Promise(r=>setTimeout(r,100));}}
      if(!response)fail('WRITING_STARTUP_FAILED');
    }finally{release();}
  }
  if(stop)return {stopped:true};
  if(studio){const url=new URL(response.url);url.pathname='/studio';response={...response,url:url.href};}
  if(open){const child=spawn('/usr/bin/open',['-a','Google Chrome',response.url],{stdio:'ignore'});await new Promise((res,rej)=>{child.on('error',rej);child.on('exit',code=>code===0?res():rej(Error('BROWSER_OPEN_FAILED')));});}
  return response;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const repository=resolve(dirname(fileURLToPath(import.meta.url)),'..');
  try{await launchWriter({directory:join(repository,'workspace-data'),stop:process.argv.includes('--stop'),studio:process.argv.includes('--studio')});console.log(process.argv.includes('--stop')?'写作间已停止。作品保留在本机。':process.argv.includes('--studio')?'统一工作台已在 Chrome 打开。此窗口可以关闭。':'写作间已在 Chrome 打开。此窗口可以关闭。');}
  catch(e){console.error('无法打开写作间：'+(e.code??e.message));process.exitCode=1;}
}
