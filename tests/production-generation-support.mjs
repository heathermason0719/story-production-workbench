import {controlledCreator} from '../src/controlled-creator.mjs';
import {newId} from '../src/contracts.mjs';

export const naturalScript='林晚走进车站，沈舟收起雨伞。林晚轻声说：“等雨停了再走。”沈舟回答：“好。”';
export const syntheticExecutor={id:'codex-cli',version:'synthetic',model:'synthetic-production'};
// Independently authored expected cinematic proposal, never built with the
// production organizer/realizer. Coordinate lookup only anchors the fixture.
export function cinematicProposal(source,text){
 const points=Array.from(text),selected=points.slice(source.start,source.end).join(''),span=word=>{const index=selected.indexOf(word);if(index<0)return null;const start=source.start+Array.from(selected.slice(0,index)).length;return {start,end:start+Array.from(word).length};};
 const entities=[];for(const [key,kind,name] of [['lin','Character','林晚'],['shen','Character','沈舟'],['station','Location','车站']]){const at=span(name);if(at)entities.push({key,kind,name,aliases:[],parentKey:null,sourceKey:source.key,...at,reference:null});}
 for(const person of ['lin','shen']){const e=entities.find(e=>e.key===person);if(e)entities.push({...e,key:person+'-voice',kind:'VoiceProfile',name:e.name+'声音',parentKey:person});}
 const boundary=span('雨伞。')?.end,intervals=boundary&&boundary<source.end?[[source.start,boundary],[boundary,source.end]]:[[source.start,source.end]];
 const shots=intervals.map(([start,end],i)=>({key:'shot-'+i,sourceKey:source.key,sceneKey:'scene',start,end,description:i===0?'约4秒，全景固定镜头。人物相向进入画面，收伞动作留出停顿；保持视线方向。':'约6秒，中近景缓慢推进。林晚说话后停一拍，沈舟看向她再回答。',entityKeys:entities.filter(e=>e.kind!=='VoiceProfile').map(e=>e.key),cues:[],requirements:[{key:'image-'+i,medium:'image',description:'雨夜人物位置连续的镜头画面。',cueKey:null}]}));
 for(const [key,words,person] of [['lin-line','等雨停了再走。','lin'],['shen-line','好。','shen']]){const at=span(words);if(!at)continue;const shot=shots.find(s=>at.start>=s.start&&at.end<=s.end);shot.cues.push({key,kind:'dialogue',...at,text:words,speakerKey:person,voiceKey:person+'-voice',instruction:'低声自然说出原台词，停顿不改变文字。'});shot.requirements.push({key:key+'-audio',medium:'audio',description:'人物准确对白录音。',cueKey:key});}
 shots[0].cues.push({key:'rain',kind:'ambience',start:null,end:null,text:null,speakerKey:null,voiceKey:null,instruction:'低音量连续细雨，不盖住对白。'});shots[0].requirements.push({key:'rain-audio',medium:'audio',description:'细雨环境底声。',cueKey:'rain'});
 return {schema:'production-model/v1',entities,scenes:[{key:'scene',sourceKey:source.key,title:'雨夜相遇',start:source.start,end:source.end}],shots,adaptations:shots.map(s=>({sourceKey:source.key,start:s.start,end:s.end,reason:'为原动作与对白安排景别、时长、画面停顿和环境声音，原事实与每次对白保留。'}))};
}
export function syntheticStart({records,holds,proposal=cinematicProposal,unknown=false}){
 return async({core,projectId,policy,binding,commandId})=>{
  const command=(type,payload,key=newId())=>({projectId,commandId:key,type,expectedVersion:null,payload}),host=core.controlledExecutionHost(policy),run=host.execute(command('createExecutionRun',{responsibility:'writing',binding,maxIterations:1,maxAttempts:1},commandId)),workerId='synthetic-production',a=host.execute(command('claimExecutionWork',{workId:run.workId,workerId,leaseMs:60000}));host.submit(command('admitControlledSubmission',{attemptId:a.attemptId,workerId}),a.leaseKey,()=>({processId:process.pid}));
  const port=controlledCreator({core,projectId,policy,runId:run.runId,...a,workerId,provenance:{executorId:syntheticExecutor.id,adapterVersion:'fixture',cliVersion:syntheticExecutor.version,model:syntheticExecutor.model,sessionId:'synthetic-only'}}),context=await port.call({tool:'readContext',arguments:{}}),snapshot=core.query({projectId,type:'contextSnapshot',snapshotId:binding.snapshotId}),tools=JSON.parse(snapshot.request.tools.text),source=tools.operation.source,material=snapshot.materials.find(m=>m.source?.documentId===source.documentId),raw=proposal(source,' '.repeat(source.start)+material.text);
  const i=records.push({policy,binding,context,snapshot,raw}),completion=(async()=>{if(holds.has(i))await holds.get(i).promise;if(unknown)return host.execute(command('recordControlledOutcome',{attemptId:a.attemptId,workerId,status:'unknown',diagnostic:'SYNTHETIC_CONNECTION_LOST',usage:null}),a.leaseKey);return port.call({tool:'submitCandidate',arguments:{requestId:context.requestId,output:{schema:'text/v1',text:JSON.stringify(raw)},sources:context.sources}});})();return {runId:run.runId,completion,cancel:()=>holds.get(i)?.resolve()};
 };
}
