import { createServer } from 'node:net';
import { join,resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { existsSync,chmodSync,unlinkSync } from 'node:fs';
import { homedir } from 'node:os';
import { Core,newId } from './core.mjs';
import { privateDirectory,readPrivate,immutableRecord,createProjectProvisioner } from './project-provisioning.mjs';
import { startWorkspace } from './workspace.mjs';
import { currentWritingAccount } from './writing-codex.mjs';
import { probeCodex } from './codex-executor.mjs';
import { fail } from './contracts.mjs';

export async function startWriterHost({directory,writingRuntime,writingStart,sessionLifetimeMs}={}){
  directory=resolve(directory);privateDirectory(directory);
  const privateRoot=join(directory,'private'),root=join(directory,'library');privateDirectory(privateRoot);privateDirectory(root);
  const ownerFile=join(privateRoot,'owner.json');
  if(!existsSync(ownerFile))immutableRecord(privateRoot,'owner.json',{actorId:newId(),name:'创作者',uid:process.getuid()});
  const owner=readPrivate(ownerFile),core=new Core(root),provisioning=createProjectProvisioner({core,privateDirectory:privateRoot,owner});
  const addressFile=join(privateRoot,'address.json'),listenPort=existsSync(addressFile)?readPrivate(addressFile).port:0;
  const host=await startWorkspace({root,policy:{actorIds:[owner.actorId],projects:provisioning.projects()},provisioning,writingRuntime,writingStart,sessionLifetimeMs,listenPort});
  if(!listenPort)immutableRecord(privateRoot,'address.json',{port:Number(new URL(host.url).port)});
  const path=join(privateRoot,'control.sock');let closing=false;
  const native=createServer(socket=>{
    let input='';socket.setEncoding('utf8');socket.setTimeout(3000,()=>socket.destroy());
    socket.on('error',()=>{});socket.on('data',chunk=>{
      input+=chunk;if(input.length>100){socket.destroy();return;}if(!input.includes('\n'))return;
      try{
        if(input.trim()==='open')socket.end(JSON.stringify({ok:true,url:host.reenterConnected(owner.actorId).url})+'\n');
        else if(input.trim()==='stop'){socket.end(JSON.stringify({ok:true})+'\n');setTimeout(()=>close().catch(()=>{}),50);}
        else socket.end(JSON.stringify({ok:false,code:'NATIVE_ACTION_NOT_ALLOWED'})+'\n');
      }catch(e){socket.end(JSON.stringify({ok:false,code:e.code??'NATIVE_ACTION_FAILED'})+'\n');}
    });
  });
  try{await new Promise((resolve,reject)=>{native.once('error',reject);native.listen(path,resolve);});chmodSync(path,0o600);}catch(error){await host.close();throw error;}
  let resolveClosed;const closed=new Promise(r=>resolveClosed=r);
  async function close(){if(closing)return closed;closing=true;await host.close();await new Promise(r=>native.close(r));if(existsSync(path))unlinkSync(path);resolveClosed();}
  return {host,owner,root,path,closed,close};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  if(process.version!=='v22.23.2')fail('NODE_VERSION_REQUIRED');
  const directory=process.argv[2];if(!directory)fail('WRITING_DIRECTORY_REQUIRED');
  privateDirectory(resolve(directory));const privateRoot=join(resolve(directory),'private');privateDirectory(privateRoot);
  const probe=probeCodex(join(homedir(),'.codex/packages/app-server-daemon/releases/0.160.1-x86_64-apple-darwin/bin/codex'));
  if(probe.version!=='0.160.1')fail('WRITING_CLI_VERSION_CHANGED');
  const account=currentWritingAccount();
  const bindingFile=join(privateRoot,'codex-binding.json');
  if(!existsSync(bindingFile))immutableRecord(privateRoot,'codex-binding.json',{accountHash:account.accountHash,version:probe.version,model:'gpt-6-astra',reasoningEffort:'max'});
  const binding=readPrivate(bindingFile);
  if(binding.accountHash!==account.accountHash||binding.version!==probe.version||binding.model!=='gpt-6-astra'||binding.reasoningEffort!=='max')fail('WRITING_IDENTITY_CHANGED');
  const stagingRoot=join(resolve(directory),'private','clients');privateDirectory(stagingRoot);
  const writingRuntime={probe,model:'gpt-6-astra',reasoningEffort:'max',accountHash:account.accountHash,stagingRoot,executor:{id:'codex-cli',version:probe.version,model:'gpt-6-astra'},accountLabel:'当前本机 ChatGPT 账户',mode:'real'};
  const server=await startWriterHost({directory,writingRuntime});
  for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>server.close().catch(()=>{}));
  await server.closed;
}
