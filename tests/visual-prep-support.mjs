import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID as uid} from 'node:crypto';
import {syntheticExecutor,syntheticStart} from './production-generation-support.mjs';
import {startWriterHost} from '../src/writer-host.mjs';

export async function prepFixture({parent=tmpdir(),serviceRegistry,runtime=()=>({describe:()=>({available:false})})}={}){
 const directory=mkdtempSync(join(parent,'yjp-'));
 const start=()=>startWriterHost({directory,writingRuntime:{executor:syntheticExecutor},writingStart:syntheticStart({records:[],holds:new Map()}),serviceRegistry,mediaRuntime:runtime(directory)});
 let host=await start();
 let cookie;
 function link(path='/studio'){const u=new URL(host.host.reenterConnected(host.owner.actorId).url);return u.origin+path+u.hash;}
 let origin;
 async function connect(){origin=new URL(link()).origin;const res=await fetch(origin+'/api/connect',{method:'POST',headers:{Connection:'close',Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({key:new URL(link()).hash.slice(1)})}); assert.equal(res.status,200); cookie=res.headers.get('set-cookie').split(';')[0];}
 async function invoke(method,input){const x=await (await fetch(origin+'/api/v1',{method:'POST',headers:{Connection:'close',Origin:origin,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify({version:'workbench/writing/v1',method,input})})).json();if(!x.ok)throw Object.assign(Error(x.error.code),x.error);return x.result;}
 async function close(){await host.close();rmSync(directory,{recursive:true,force:true});}
 try{
 await connect();
 const {projectId,targetId}=await invoke('createProject',{commandId:uid(),name:'最后一格 · 美术筹备试做',format:'short',episodeName:null,idea:'一封晚到的信',targetName:'最后一格 · 剧本',purpose:'script'});await connect();
 const call=(method,p={})=>invoke(method,{projectId,...p});
 const text='# 最后一格\n\n第一场 内景·档案室 夜\n△ 许宁看向投递口。\n许宁：谁？\n△ 信封落地。\n许宁：怎么是我的名字？\n';
 const r=await call('saveRevision',{objectId:targetId,commandId:uid(),expectedHead:null,text});
 const preview=await call('previewProduction',{title:'档案室 · 投递口',sources:[{objectId:targetId,revisionId:r.revisionId}]});
 const {draft,previewHash}=preview, person=draft.entities.find(x=>x.kind==='Character'),room=draft.entities.find(x=>x.kind==='Location');
 assert.ok(person&&room&&draft.shots.length>=2,JSON.stringify(draft.entities));
 for(const shot of draft.shots.slice(0,2))shot.entityKeys=[...new Set([...shot.entityKeys,person.key,room.key])];
 const saved=await call('saveProduction',{commandId:uid(),draft,previewHash});
 const handoff=await call('readProduction',saved);
 return {call,invoke,connect,close,link,get host(){return host;},async reopen(){await host.close();host=await start();await connect();},directory,projectId,saved,handoff,person:handoff.entities.find(x=>x.key===person.key),room:handoff.entities.find(x=>x.key===room.key)};
 }catch(e){await close();throw e;}
}
