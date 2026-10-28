import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {controlledCreator} from '../../../src/controlled-creator.mjs';
export {syntheticRuntime} from '../u2/ux-fixtures.mjs';

// Deliberately ordinary prose, with three dialogue occurrences in one paragraph.
// This is an independent, authored executor fixture, not the production parser.
export const prose=[
 '第一场 外景·车站 夜\n林夏（又名小夏）走进车站，把铜钥匙放在左侧衣袋。沈舟收起雨伞。林夏轻声说：“等雨停了再走。”沈舟回答：“好。”小夏又说：“等雨停了再走。”\n',
 '第一场 外景·车站 晨\n林夏（又名小夏）走进车站，把回信放在左侧衣袋。沈舟收起雨伞。林夏轻声说：“现在就出发吧。”沈舟回答：“好。”小夏又说：“现在就出发吧。”\n'
];
const cp=text=>Array.from(text),length=text=>cp(text).length;
export function authoredModelResult(operation,text,{repair=false,omitLastLine=false}={}){
 const source=operation.source,base=source.start,chars=cp(text),full=chars.join('');
 const span=(word,from=0)=>{const pos=full.indexOf(word,from);assert.ok(pos>=0,'synthetic expected words');return {start:base+length(full.slice(0,pos)),end:base+length(full.slice(0,pos))+length(word),index:pos};};
 const entities=[];
 function entity(key,kind,name,word,parentKey=null,aliases=[]){if(!full.includes(word))return;const range=span(word);delete range.index;entities.push({key,kind,name,aliases,parentKey,sourceKey:source.key,...range,reference:null});}
 entity('lin','Character','林夏','林夏',null,['小夏']);entity('shen','Character','沈舟','沈舟');entity('station','Location','车站','车站');
 entity('lin-voice','VoiceProfile','林夏声音','林夏','lin');entity('shen-voice','VoiceProfile','沈舟声音','沈舟','shen');
 const cut1=full.indexOf('林夏轻声说'),cut2=full.indexOf('小夏又说');
 const ends=[...(cut1>0?[base+length(full.slice(0,cut1))]:[]),...(cut2>0?[base+length(full.slice(0,cut2))]:[]),source.end];
 const descriptions=[repair?'约3秒，低机位特写推向左侧衣袋，再抬至车站中的两人，保留钥匙位置与收伞动作。':'约4秒，全景固定镜头：林夏从左侧进入车站，钥匙入左侧衣袋的动作清楚可见，沈舟在右侧收伞。','约6秒，中近景缓慢推进：林夏低声开口，停半拍，再以同一视线方向接住沈舟的回应。','约3秒，林夏的面部特写保持停顿，重复台词以第二次真实发声呈现，雨声在句尾渐弱。'];
 let start=source.start;
 const shots=ends.map((end,i)=>{const key='shot-'+(i+1),shot={key,sourceKey:source.key,sceneKey:'station-scene',start,end,description:descriptions[i],entityKeys:entities.filter(e=>e.kind!=='VoiceProfile').map(e=>e.key),cues:[],requirements:[{key:key+'-visual',medium:'image',description:'按本镜景别与机位制作车站画面，保持人物轴线与手中物品。',cueKey:null}]};start=end;return shot;});
 const expected=[];for(const [label,words,speaker]of [['林夏轻声说','等雨停了再走。','lin'],['沈舟回答','好。','shen'],['小夏又说','等雨停了再走。','lin']]){
  const at=full.indexOf(label);if(at<0)continue;const actual=words==='等雨停了再走。'&&full.includes('现在就出发吧。')?'现在就出发吧。':words,range=span(actual,at);delete range.index;expected.push({label,words:actual,speaker,...range});
 }
 for(const [i,line]of expected.entries()){
  if(omitLastLine&&i===expected.length-1)continue;
  const shot=shots.find(s=>s.start<=line.start&&s.end>=line.end);assert.ok(shot);const key='line-'+(i+1);shot.cues.push({key,kind:'dialogue',start:line.start,end:line.end,text:line.words,speakerKey:line.speaker,voiceKey:line.speaker+'-voice',instruction:'按原台词自然发声，保留这一次准确出现的位置和停顿。'});shot.requirements.push({key:key+'-audio',medium:'audio',description:'录制这一次准确对白，不合并相同句子。',cueKey:key});
 }
 shots[0].cues.push({key:'rain',kind:'ambience',start:null,end:null,text:null,speakerKey:null,voiceKey:null,instruction:'细雨和收伞声先入，低于对白，不增加剧情事件。'});shots[0].requirements.push({key:'rain-audio',medium:'audio',description:'车站环境底声，配合镜头时长。',cueKey:'rain'});
 return {schema:'production-model/v1',entities,scenes:[{key:'station-scene',sourceKey:source.key,title:full.includes(' 晨')?'外景·车站·清晨':'外景·车站·雨夜',start:source.start,end:source.end}],shots,adaptations:shots.map(s=>({sourceKey:source.key,start:s.start,end:s.end,reason:'用明确机位、景别、时长和声音进入方式表现这一段原动作；准确台词和人物事件不变。'}))};
}

export function generationExecutors(){
 const records=[],held=[];let delay=180,hold=false,invalid=false;
 return {records,held,setDelay(ms){delay=ms;},holdNext(){hold=true;},invalidNext(){invalid=true;},release(){const r=held.shift();assert.ok(r,'a synthetic model result is waiting');r();},
 async writingStart({core,projectId,policy,binding,commandId}){
  const execution=core.controlledExecutionHost(policy),command=(type,payload,id=randomUUID())=>({projectId,commandId:id,type,expectedVersion:null,payload});
  const run=execution.execute(command('createExecutionRun',{responsibility:'writing',binding,maxIterations:1,maxAttempts:1},commandId)),workerId='p3c-synthetic-model',attempt=execution.execute(command('claimExecutionWork',{workId:run.workId,workerId,leaseMs:60000}));
  execution.submit(command('admitControlledSubmission',{attemptId:attempt.attemptId,workerId}),attempt.leaseKey,()=>({processId:process.pid}));
  const port=controlledCreator({core,projectId,policy,runId:run.runId,...attempt,workerId,provenance:{executorId:policy.executor.id,adapterVersion:'p3c-model-fixture/v1',cliVersion:policy.executor.version,model:policy.executor.model,sessionId:'synthetic-only',configuration:policy.executor.configuration}});
  const waitHeld=hold,omitLastLine=invalid;hold=false;invalid=false;const record={projectId,runId:run.runId,documentId:binding.documentId,authorizationId:policy.authorizationId,cancelRequested:false};records.push(record);
  const completion=(async()=>{const context=await port.call({tool:'readContext',arguments:{}}),snapshot=core.query({projectId,type:'contextSnapshot',snapshotId:binding.snapshotId}),operation=JSON.parse(snapshot.request.tools.text).operation;record.operation=operation?.kind??'writing';
   if(waitHeld)await new Promise(r=>held.push(r));else await new Promise(r=>setTimeout(r,delay));
   let output;if(operation?.kind==='production'){const material=snapshot.materials.find(m=>m.status==='included'&&m.source.documentId===operation.source.documentId),result=authoredModelResult(operation,material.text,{repair:operation.source.end-operation.source.start<length(prose[0]),omitLastLine});record.source=operation.source;record.raw=result;output={schema:'text/v1',text:JSON.stringify(result)};}
   else{const document=core.query({projectId,type:'document',objectId:binding.documentId}),episode=document.episodeId?core.query({projectId,type:'episode',objectId:document.episodeId}):null;output={schema:'text/v1',text:document.purpose==='script'?prose[(episode?.position??1)-1]:'两集创作依据：林夏与沈舟从雨夜写到清晨，准确保留左侧衣袋的物品与重复话语。'};}
   return port.call({tool:'submitCandidate',arguments:{requestId:context.requestId,output,sources:context.sources}});
  })();return {runId:run.runId,completion,cancel:()=>{record.cancelRequested=true;}};
 }};
}

export async function seedGenerationFixture({call,reconnect,runtime}){
 const short=await call('createProject',{commandId:randomUUID(),name:'合成智能分镜 · 雨停以前',format:'short',episodeName:null,idea:'一场短片，重复话语各自有意义。',targetName:'雨夜 · 普通剧本',purpose:'script'});await reconnect();
 const revision=await call('saveRevision',{projectId:short.projectId,objectId:short.targetId,commandId:randomUUID(),expectedHead:null,text:prose[0]});short.revisionId=revision.revisionId;
 const serial=await call('createProject',{commandId:randomUUID(),name:'合成智能分镜 · 两集',format:'serial',episodeName:'第1集 雨夜',idea:'雨夜到清晨的两集故事。',targetName:'创作依据',purpose:'intent'});await reconnect();
 const basis=await call('saveRevision',{projectId:serial.projectId,objectId:serial.targetId,commandId:randomUUID(),expectedHead:null,text:'两集内写到清晨；人物称呼为林夏、小夏、沈舟。每集的重复台词按准确位置分别保留。'});
 await call('createEpisode',{projectId:serial.projectId,commandId:randomUUID(),name:'第2集 清晨',position:2});const docs=await call('listDocuments',{projectId:serial.projectId});
 const plan=await call('organizeCreation',{projectId:serial.projectId,commandId:randomUUID(),title:'两集普通剧本',instruction:'按准确两集范围写出完整剧本，不必按一行一句排版。',basis:{objectId:serial.targetId,revisionId:basis.revisionId,branchId:serial.branchId},episodeIds:docs.episodes.map(e=>e.objectId),output:'script',existing:[]});
 await call('startCreation',{projectId:serial.projectId,commandId:randomUUID(),planId:plan.planId,expectedPlanVersion:1,selection:runtime.selection(),maxCalls:4,expiresAt:null});
 for(let i=0;i<200;i++){const current=await call('readCreationPlan',{projectId:serial.projectId,planId:plan.planId});if(current.targets.filter(t=>t.output).every(t=>t.binding&&!t.pendingGeneration)){serial.scripts=current.targets.filter(t=>t.output).map(t=>({objectId:t.objectId,revisionId:t.binding.revisionId,bindingId:t.binding.bindingId,planId:plan.planId,episodeId:t.episodeId}));break;}await new Promise(r=>setTimeout(r,40));}
 assert.equal(serial.scripts?.length,2);return {short,serial};
}
