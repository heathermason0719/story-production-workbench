import {createConnection} from 'node:net';
import {readFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {fail,id,keys} from '../src/contracts.mjs';

const root=resolve(fileURLToPath(new URL('..',import.meta.url)));
export async function nativeEditorLink(directory){
 const path=join(resolve(directory),'private','control.sock');
 return new Promise((resolve,reject)=>{
  let data='';const socket=createConnection(path,()=>socket.write('open\n'));
  socket.setTimeout(4000,()=>socket.destroy(Object.assign(new Error('NATIVE_ENTRY_TIMEOUT'),{code:'NATIVE_ENTRY_TIMEOUT'})));
  socket.setEncoding('utf8');socket.on('error',reject);
  socket.on('data',chunk=>{data+=chunk;if(data.length>4096)socket.destroy(Object.assign(new Error('INVALID_NATIVE_REPLY'),{code:'INVALID_NATIVE_REPLY'}));});
  socket.on('end',()=>{try{
   const r=JSON.parse(data);if(!r.ok)fail(r.code??'NATIVE_ENTRY_FAILED');
   const link=new URL(r.url);if(link.protocol!=='http:'||link.hostname!=='127.0.0.1'||!link.port||link.username||link.password||!/^#[a-f0-9]{64}$/.test(link.hash))fail('INVALID_NATIVE_REPLY');
   resolve(link);
  }catch(error){reject(error);}});
 });
}
export async function useProductionPreview(stage,input,{directory=join(root,'workspace-data')}={}){
 if(!['start','status','assemble'].includes(stage))fail('UNKNOWN_PREVIEW_STAGE');
 id(input.projectId);
 // A start is an explicit, single-call opt-in, never a side effect of status or assemble.
 if(stage==='start'){
  keys(input,['projectId','commandId','title','instruction','sources','selection','maxCalls','expiresAt'],['projectId','commandId','title','instruction','sources','selection','maxCalls','expiresAt']);
  id(input.commandId);
  if(!Array.isArray(input.sources)||input.sources.length!==1||!input.selection||input.maxCalls!==1||!Number.isSafeInteger(input.expiresAt)||input.expiresAt<=Date.now())fail('ONE_SCENE_AND_ONE_CURRENT_MODEL_CALL_REQUIRED');
  const s=input.sources[0];id(s.objectId);id(s.revisionId);
  if(!Number.isSafeInteger(s.start)||!Number.isSafeInteger(s.end)||s.start<0||s.end<=s.start)fail('EXACT_SCRIPT_RANGE_REQUIRED');
 }
 if(stage==='status'){keys(input,['projectId','generationId'],['projectId','generationId']);id(input.generationId);}
 const link=await nativeEditorLink(directory),Origin=link.origin;
 const post=async(path,p,Cookie)=>{const r=await fetch(Origin+path,{method:'POST',redirect:'error',headers:{Origin,'Content-Type':'application/json',...(Cookie?{Cookie}:{})},body:JSON.stringify(p),signal:AbortSignal.timeout(15000)});const body=await r.json();if(!body.ok)fail(body.error?.code??'LOCAL_REQUEST_FAILED');return {result:body.result,cookie:r.headers.get('set-cookie')?.split(';')[0]};};
 const {cookie}=await post('/api/connect',{key:link.hash.slice(1)});if(!cookie)fail('NATIVE_MEMBER_SESSION_MISSING');
 const app=(method,input)=>post('/api/v1',{version:'workbench/writing/v1',method,input},cookie).then(r=>r.result),projectId=input.projectId;
 if(stage==='start'){
  const preflight=await app('previewProduction',{projectId,title:input.title,sources:input.sources});
  if(preflight.draft.sources.length!==1||preflight.draft.scenes.length!==1)fail('EXACTLY_ONE_SOURCE_SCENE_REQUIRED');
  return app('startProductionGeneration',input);
 }
 if(stage==='assemble'){
  const result=await app('assembleProductionPreview',input);
  return result.status==='ready'?{...result,localUrl:Origin+result.href}:result;
 }
 const g=await app('readProductionGeneration',{projectId,commandId:input.generationId});
 if(g.status!=='complete')return g;
 const handoff=await app('readProduction',{projectId,...g.result}),plans=[];
 for(const plan of handoff.plans){
  const {result}=await post('/api/edit-materials',{projectId,planId:plan.objectId,planRevisionId:plan.revisionId},cookie);
  plans.push({objectId:plan.objectId,revisionId:plan.revisionId,shots:plan.proposal.shots.map(({shotId,description})=>({shotId,description})),cues:plan.proposal.cues.map(({cueId,kind,instruction})=>({cueId,kind,instruction})),candidates:result.map(m=>({revisionId:m.reference.revisionId,kind:m.kind,targetId:m.basis.requirement.targetId,readable:m.readable}))});
 }
 return {...g,plans};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const [stage,file,directory,...extra]=process.argv.slice(2);
 if(!stage||!file||extra.length){process.stderr.write('用法：node scripts/production-preview.mjs <start|status|assemble> <请求.json> [宿主数据目录]\n');process.exitCode=2;}
 else try{const result=await useProductionPreview(stage,JSON.parse(readFileSync(file,'utf8')),{directory});console.log(JSON.stringify(result,null,2));}
 catch(error){console.error(JSON.stringify({error:error.code??'LOCAL_PREVIEW_FAILED'}));process.exitCode=1;}
}
