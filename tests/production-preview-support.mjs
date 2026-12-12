import assert from 'node:assert/strict';
import {randomUUID as uid} from 'node:crypto';
import {startWriterHost} from '../src/writer-host.mjs';
import {syntheticExecutor,syntheticStart} from './production-generation-support.mjs';
import {editTone} from './edit-fixture.mjs';
import {syntheticPNG} from '../src/image-codec.mjs';

const beat='音效：门上的投递口响两下，一轻一重。\n△一封信落地。信封上是她的名字，字迹像她小时候写的。她没有开门，透过门上窄窗看出去，走廊没人。';
export const scriptSample='# 最后一格\n人物：许宁\n\n第一场 内景·档案室 夜\n'+beat+'\n许宁：还有一格。\n\n第二场 内景·档案室 夜\n△她打开录音机。';
function storyboard(source,text){
 const {key:sourceKey,start,end}=source,selected=Array.from(text).slice(start,end).join('');assert.equal(selected,beat);
 const split=start+Array.from(selected.split('\n')[0]+'\n').length,sceneKey='door',sound=selected.split('\n')[0].slice('音效：'.length);
 const shots=[
  {key:'door-locked',sourceKey,sceneKey,start,end:split,description:'固定机位，正对关着的投递口，不揭示敲门人。先听一轻一重两下，保留短暂停顿。',entityKeys:[],cues:[{key:'knocks',kind:'effect',start:start+3,end:split-1,text:sound,speakerKey:null,voiceKey:null,instruction:'两下敲击，一轻一重；先听见，后切落地。'}],requirements:[{key:'door-still',medium:'image',description:'档案室内，固定机位朝向关上的门与投递口。',cueKey:null},{key:'knocks-wav',medium:'audio',description:'投递口一轻一重两下敲击。',cueKey:'knocks'}]},
  {key:'envelope-cut',sourceKey,sceneKey,start:split,end,description:'切地面低角度，先见信封落在地上；停一拍才让观众认出名字。许宁不打开门，经窄窗确认走廊是空的。',entityKeys:[],cues:[],requirements:[{key:'envelope-still',medium:'image',description:'门边地面低角度，信封落在观众视线中央。',cueKey:null}]}
 ];
 return {schema:'production-model/v1',entities:[],scenes:[{key:sceneKey,sourceKey,title:'第一场 · 投递口',start,end}],shots,adaptations:shots.map(({start,end})=>({sourceKey,start,end,reason:'这个镜头划分安排了先听见敲门、下一镜才揭示落地信封的顺序与停顿，保留源文字事实。'}))};
}

export async function productionPreviewFixture({directory,script=scriptSample,assets=[syntheticPNG(32,32,9),editTone(),syntheticPNG(32,32,17)]}){
 const runtime={executor:syntheticExecutor},records=[],holds=new Map(),host=await startWriterHost({directory,writingRuntime:runtime,writingStart:syntheticStart({records,holds,proposal:storyboard}),mediaRuntime:{describe:()=>({available:false})}});
 try{
  let cookie;
  const getLink=path=>{const url=new URL(host.host.reenterConnected(host.owner.actorId).url);const page=new URL(path,url.origin);page.hash=url.hash;return page.href;};
  const connect=async()=>{const url=new URL(getLink('/studio'));const response=await fetch(url.origin+'/api/connect',{method:'POST',headers:{Origin:url.origin,'Content-Type':'application/json'},body:JSON.stringify({key:url.hash.slice(1)})});assert.equal(response.status,200);cookie=response.headers.get('set-cookie').split(';')[0];return url.origin;};
  const origin=await connect();
  const invoke=async(method,input)=>{const response=await fetch(origin+'/api/v1',{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify({version:'workbench/writing/v1',method,input})}),r=await response.json();if(!r.ok)throw Object.assign(Error(r.error.code),{code:r.error.code});return r.result;};
  const p=await invoke('createProject',{commandId:uid(),name:'最后一格 · 托管隔离试片',format:'short',episodeName:null,idea:'一封晚到的信',targetName:'最后一格 · 剧本',purpose:'script'});
  await connect();
  const call=(method,input={})=>invoke(method,{projectId:p.projectId,...input});
  const original=await call('saveRevision',{objectId:p.targetId,commandId:uid(),expectedHead:null,text:script});
  const offset=script.indexOf(beat);assert.ok(offset>=0);
  const start=Array.from(script.slice(0,offset)).length,end=start+Array.from(beat).length,request={commandId:uid(),title:'最后一格 · 投递口两镜',instruction:'先听见两下敲击，再切地面信封。仅设计选定原文片段，保留走廊无人。',sources:[{objectId:p.targetId,revisionId:original.revisionId,start,end}],selection:null,maxCalls:1,expiresAt:null};
  await call('startProductionGeneration',request);
  let g;for(let i=0;i<240;i++){g=await call('readProductionGeneration',{commandId:request.commandId});if(g.status==='complete'||g.status==='blocked')break;await new Promise(r=>setTimeout(r,20));}
  assert.equal(g.status,'complete',JSON.stringify(g));assert.equal(records.length,1);
  const handoff=await call('readProduction',g.result),[plan]=handoff.plans;
  assert.equal(handoff.sources[0].revisionId,original.revisionId);
  async function importAsset(index,bytes=assets[index]){
   const req=plan.proposal.requirements[index];assert.ok(req&&bytes);
   const entry={planId:plan.objectId,planRevisionId:plan.revisionId,requirementId:req.requirementId,medium:req.medium,base64:bytes.toString('base64')};
   const {previewHash}=await call('previewMediaFile',entry);
   return call('importMediaFile',{...entry,commandId:uid(),previewHash,source:{description:'专为隔离试片制作的本地素材',origin:'本机测试',creator:'测试作者',permission:'仅用于隔离验收'},...(req.medium==='audio'?{timing:{anchorShotId:plan.proposal.cues[0].shotIds[0],startMs:300,intendedDurationMs:1000}}:{})});
  }
  return {host,getLink,call,origin,p,original,handoff,plan,g,importAsset,close:host.close,request:(mediaRevisionIds=[],commandId=uid())=>({commandId,generationId:request.commandId,mediaRevisionIds})};
 }catch(error){await host.close();throw error;}
}
