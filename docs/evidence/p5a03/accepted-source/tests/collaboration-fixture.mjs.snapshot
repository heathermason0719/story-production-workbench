import { workspaceFixture } from './workspace-fixture.mjs';
import { Core, newId } from '../src/core.mjs';

export async function collaborationFixture(directory,count=3) {
  const f=await workspaceFixture(directory);
  const members=[f.member,...Array.from({length:count-1},(_,i)=>({actorId:newId(),name:`合成成员 ${i+2}`,uid:process.getuid()}))];
  const policy={actorIds:members.map(m=>m.actorId),projects:f.projects.map(p=>({projectId:p.projectId,branchId:p.branchId,members,access:members.map(m=>({actorId:m.actorId,actions:['edit','organize','approveRevision','adoptRevision']}))}))};
  const core=new Core(f.root,{members,confirm:async(_v,c)=>c});
  return {...f,core,members,policy};
}
export async function client(url) {
  const u=new URL(url),origin=u.origin;
  const r=await fetch(origin+'/api/connect',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({key:u.hash.slice(1)})});
  if(r.status!==200)throw Error('Synthetic client connection failed');
  const cookie=r.headers.get('set-cookie').split(';')[0];
  const call=async(path,p={})=>{
    const r=await fetch(origin+'/api/'+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify(p)});
    return {status:r.status,...await r.json()};
  };
  return {call}; // Never return credentials in evidence.
}
