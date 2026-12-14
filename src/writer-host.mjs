import { createServer } from 'node:net';
import { join,resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { existsSync,chmodSync,unlinkSync,realpathSync } from 'node:fs';
import { Core,newId } from './core.mjs';
import { privateDirectory,readPrivate,immutableRecord,createProjectProvisioner } from './project-provisioning.mjs';
import { startWorkspace } from './workspace.mjs';
import { createWritingConfiguration } from './writing-configuration.mjs';
import { fail } from './contracts.mjs';
import {shotTakeLeases} from './shot-take-leases.mjs';
import {createMediaRuntime} from './media-runtime.mjs';
import {createServiceCredentialStore} from './service-credentials.mjs';
import {createServiceRegistry} from './service-registry.mjs';
import {createServiceSettingsApplication} from './service-settings-application.mjs';

export async function startWriterHost({directory,writingRuntime,writingStart,discussionRuntime=writingRuntime,discussionStart,discussionRecover,notePicker,mediaRuntime,serviceRegistry,serviceCheckTransport}={}){
  directory=resolve(directory);privateDirectory(directory);directory=realpathSync(directory);
  const privateRoot=join(directory,'private'),root=join(directory,'library');privateDirectory(privateRoot);privateDirectory(root);
  const ownerFile=join(privateRoot,'owner.json');
  if(!existsSync(ownerFile))immutableRecord(privateRoot,'owner.json',{actorId:newId(),name:'创作者',uid:process.getuid()});
  const owner=readPrivate(ownerFile),core=new Core(root),provisioning=createProjectProvisioner({core,privateDirectory:privateRoot,owner});
  const registry=serviceRegistry??createServiceRegistry({directory:join(privateRoot,'services','registry'),credentialStore:createServiceCredentialStore({directory:join(privateRoot,'services','credentials')})});
  mediaRuntime??=createMediaRuntime({registry,actorId:owner.actorId,allowNetwork:true});
  const serviceSettings=createServiceSettingsApplication({registry,mediaRuntime,checkTransport:serviceCheckTransport});
  const addressFile=join(privateRoot,'address.json'),listenPort=existsSync(addressFile)?readPrivate(addressFile).port:0;
  const host=await startWorkspace({root,policy:{actorIds:[owner.actorId],projects:provisioning.projects()},provisioning,writingRuntime,writingStart,discussionRuntime,discussionStart,discussionRecover,listenPort,notesDirectory:join(privateRoot,'notes'),notePicker,mediaRuntime,serviceSettings,mediaLeases:shotTakeLeases(join(privateRoot,'shot-leases'))});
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
  // Explicit native host startup resumes only the durable, still-authorized
  // plans. Building an application or restoring a backup never dispatches.
  host.resumeCreations();
  host.resumeMedia();
  return {host,owner,root,path,closed,close};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  if(process.version!=='v22.23.2')fail('NODE_VERSION_REQUIRED');
  const directory=process.argv[2];if(!directory)fail('WRITING_DIRECTORY_REQUIRED');
  privateDirectory(resolve(directory));const privateRoot=join(resolve(directory),'private');privateDirectory(privateRoot);
  // Keep the former codex-binding.json byte-for-byte as historical local state.
  // New task authorizations carry their own immutable configuration.
  const stagingRoot=join(resolve(directory),'private','clients');privateDirectory(stagingRoot);
  const writingRuntime=createWritingConfiguration({stagingRoot});
  const server=await startWriterHost({directory,writingRuntime});
  for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>server.close().catch(()=>{}));
  await server.closed;
}
