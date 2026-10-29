import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {syntheticPNG} from '../../../src/image-codec.mjs';
export {syntheticRuntime,productionExecutors} from '../p3c/fixtures.mjs';

// Authored synthetic content only. Prior-stage plans are saved through the
// original application. No media targets, human approvals or selections are
// seeded, and the two episode scripts use the original controlled writer.
export const shortText=`# 雨停以前
人物：林夏（又名：小夏）
第一场 外景·车站 夜
△林夏把铜钥匙放进左侧衣袋，沈舟收起雨伞。
林夏：等雨停了再走。
沈舟：好。
小夏：等雨停了再走。
环境声：细雨从车站屋檐落下，低于对白。
`;
export const imageBytes=seed=>syntheticPNG(48,32,seed);
export function soundBytes(seed=1){
 const count=8000,bytes=Buffer.alloc(44+count*2);bytes.write('RIFF');bytes.writeUInt32LE(bytes.length-8,4);bytes.write('WAVEfmt ',8);bytes.writeUInt32LE(16,16);bytes.writeUInt16LE(1,20);bytes.writeUInt16LE(1,22);bytes.writeUInt32LE(8000,24);bytes.writeUInt32LE(16000,28);bytes.writeUInt16LE(2,32);bytes.writeUInt16LE(16,34);bytes.write('data',36);bytes.writeUInt32LE(count*2,40);
 for(let i=0;i<count;i++)bytes.writeInt16LE(Math.round(900*Math.sin(i*seed/13)),44+i*2);return bytes;
}
export function mediaFaults(){
 let hold=false,invalid=false,unknown=false;const waiting=[],submissions=[];
 return {submissions,waiting,holdNext(){hold=true;},invalidNext(){invalid=true;},unknownNext(){unknown=true;},release(){assert.ok(waiting.length);waiting.shift()();},releaseAll(){while(waiting.length)waiting.shift()();},
  options:{image:{mode:'late',delayMs:150,onSubmit:input=>submissions.push({medium:'image',requestId:input.requestId}),hold:async()=>{if(hold){hold=false;await new Promise(r=>waiting.push(r));}},transform:result=>{if(unknown){unknown=false;return {status:'unknown',output:null,usage:null,diagnostic:'SYNTHETIC_REPLY_LOST'};}if(!invalid)return result;invalid=false;return {...result,bytes:Buffer.from('synthetic invalid image bytes')};}},video:{delayMs:150,onSubmit:input=>submissions.push({medium:'video',requestId:input.requestId})},audio:{delayMs:150,onSubmit:input=>submissions.push({medium:'audio',requestId:input.requestId})}}
 };
}
async function waitFor(fn,label){for(let i=0;i<400;i++){const result=await fn();if(result)return result;await new Promise(r=>setTimeout(r,30));}throw Error('Fixture timed out: '+label);}
async function savePlan(call,work,sources){
 const preview=await call('previewProduction',{projectId:work.projectId,title:work.format==='short'?'雨夜短片 · 媒体制作':'两集来信 · 媒体制作',sources});
 // The short sample deliberately represents a manually saved older plan with
 // one missing video need. The browser must add it through the original editor.
 // No separately seeded media targets or duplicate requirements are introduced.
 if(work.format==='short')preview.draft.shots[0].requirements=preview.draft.shots[0].requirements.filter(r=>r.medium!=='video');
 const saved=await call('saveProduction',{projectId:work.projectId,commandId:randomUUID(),previewHash:preview.previewHash,draft:preview.draft});
 const production=await call('readProduction',{projectId:work.projectId,handoffId:saved.handoffId});
 assert.ok(production.plans.every(p=>p.state.selection===null&&p.review.length===0));
 return {...work,handoffId:saved.handoffId,plans:production.plans.map(p=>({objectId:p.objectId,revisionId:p.revisionId,episodeId:p.proposal.episodeId})),requests:[]};
}
export async function seedMediaFixture({call,reconnect,runtime}){
 const short=await call('createProject',{commandId:randomUUID(),name:'媒体合成验收 · 雨停以前',format:'short',episodeName:null,idea:'一场短片，重复台词各有位置。',targetName:'雨夜剧本',purpose:'script'});await reconnect();
 const first=await call('saveRevision',{projectId:short.projectId,objectId:short.targetId,commandId:randomUUID(),expectedHead:null,text:shortText});short.revisionId=first.revisionId;
 const serial=await call('createProject',{commandId:randomUUID(),name:'媒体合成验收 · 两封信',format:'serial',episodeName:'第1集 雨夜',idea:'从雨夜到清晨的两集故事。',targetName:'创作依据',purpose:'intent'});await reconnect();
 const basis=await call('saveRevision',{projectId:serial.projectId,objectId:serial.targetId,commandId:randomUUID(),expectedHead:null,text:'两集以内写到清晨，分别保留林夏与沈舟的对白、动作、物品和声音需要。'});
 await call('createEpisode',{projectId:serial.projectId,commandId:randomUUID(),name:'第2集 清晨',position:2});const docs=await call('listDocuments',{projectId:serial.projectId});
 const arranged=await call('organizeCreation',{projectId:serial.projectId,commandId:randomUUID(),title:'两集媒体准备的剧本',instruction:'每集按准确场次保留人物、对白和非人声需求。',basis:{objectId:serial.targetId,revisionId:basis.revisionId,branchId:serial.branchId},episodeIds:docs.episodes.map(e=>e.objectId),output:'script',existing:[]});
 await call('startCreation',{projectId:serial.projectId,commandId:randomUUID(),planId:arranged.planId,expectedPlanVersion:1,selection:runtime.selection(),maxCalls:4,expiresAt:null});
 const plan=await waitFor(async()=>{const p=await call('readCreationPlan',{projectId:serial.projectId,planId:arranged.planId});return p.targets.filter(t=>t.output).every(t=>t.binding&&!t.pendingGeneration)?p:null;},'two automatic scripts');
 const scripts=plan.targets.filter(t=>t.output);assert.equal(scripts.length,2);assert.ok(scripts.every(t=>t.binding.origin==='automatic'&&t.humanSelection===null));
 const references=scripts.map(t=>({objectId:t.objectId,revisionId:t.binding.revisionId,planId:arranged.planId,bindingId:t.binding.bindingId}));
 return {short:await savePlan(call,{...short,format:'short'},[{objectId:short.targetId,revisionId:short.revisionId}]),serial:await savePlan(call,{...serial,format:'serial',scripts:references},references)};
}
