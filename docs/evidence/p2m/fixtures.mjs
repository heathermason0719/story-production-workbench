import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {controlledCreator} from '../../../src/controlled-creator.mjs';
import {hash} from '../../../src/contracts.mjs';
import {syntheticRuntime,initialIdea as baseIdea,manualOutline,syntheticText} from '../p2k/fixtures.mjs';
export {syntheticRuntime,manualOutline};
export const initialIdea=baseIdea+'\n\n补充明确范围：镇外另有一位同名的林晚，她没有到过钟铺，不把这位同名人合并为回乡的林晚。重复台词必须按准确出现范围检查，不因字面相同就替换另一处。推断和迟到原因的未决歧义保持明示。';
export const duplicate='“等雨停了再走。”';
export const unresolved='回信迟到原因未定。';
const facts=[
 {known:'林晚不知道钟底有回信。',wrong:'林晚已经知道钟底有回信。',fixed:'林晚此刻不知道钟底有回信，保持信息差。',state:'林晚仍与沈舟保持距离。',time:'雨夜刚开始，尚未跨到深夜。',object:'铜钥匙仍由沈舟保管，尚未交给林晚。'},
 {known:'林晚已经读过日期。',wrong:'林晚还没有读过日期。',fixed:'林晚知道日期，却没有告诉沈舟。',state:'林晚要求沈舟明早同行。',time:'此时是同一夜深夜，并未跨过数月。',object:'铜钥匙暂放柜台，明早由林晚取回。'},
 {known:'沈舟此刻知道她早已读过日期。',wrong:'沈舟仍不知道她读过日期。',fixed:'沈舟此刻已知道林晚早已读过日期。',state:'林晚主动告别，不再以等待代替选择。',time:'同一夜之后到清晨，二人在站台交信。',object:'铜钥匙由林晚重新取回并带往站台。'}
];
export const manualObjectFact='铜钥匙已由林晚收进口袋，明早不再回柜台取。';
export function storyFacts(position=1){return facts[Math.max(0,Math.min(2,position-1))];}
export function span(material,quote,last=false){
 const index=last?material.text.lastIndexOf(quote):material.text.indexOf(quote);assert.ok(index>=0,'actual input lacks expected quote: '+quote);
 const source=material.representation.type==='summary'?material.summarySource:material.source,offset=material.representation.type==='excerpt'?material.representation.start:0;
 return {objectId:source.documentId,revisionId:source.revisionId,start:offset+Array.from(material.text.slice(0,index)).length,length:Array.from(quote).length,quote};
}
export function draftText({name,episode,inputText=''}){
 const position=episode?.position??1,f=storyFacts(position),changed=inputText.includes(manualObjectFact);let base=syntheticText({purpose:'script',name,episode});
 if(position===3&&changed)base=base.replaceAll('回到柜台拿起铜钥匙','直接从口袋摸到铜钥匙');
 return base+'\n## 合成预埋冲突与来源范围\n\n😀'+f.known+'\n'+f.wrong+'\n'+duplicate+'\n'+duplicate+'\n'+f.state+'\n'+f.time+'\n'+(position===3&&changed?'铜钥匙从林晚口袋带往站台，离店前不再取柜台。':f.object)+'\n'+unresolved+'\n镇外的同名林晚未到场。\n\n【未选范围尾标 '+position+'】此段和原来的所有场景、行动、对白均须完整保全，不因局部返修被截短。\n';
}
function response({target,snapshot,sourceMaterial,episode}){
 const op=target.operation,position=episode?.position??1,f=storyFacts(position),m=sourceMaterial,inputText=snapshot.materials.filter(m=>m.status==='included').map(m=>m.text).join('\n');
 if(!op)return target.role==='outline'?'# '+target.id+' 合成新大纲\n\n'+f.known+' '+f.state+' '+f.time+'\n\n'+(inputText.includes(manualObjectFact)?manualObjectFact:f.object)+' '+unresolved+'\n':draftText({name:target.id+' 本次完整初稿',episode,inputText});
 assert.ok(m,'operation source must actually be included');let result;
 if(op.kind==='summary'){
  const isBasis=op.sourceId==='basis',objectQuote=m.text.includes(manualObjectFact)?manualObjectFact:position===3&&m.text.includes('铜钥匙从林晚口袋带往站台，离店前不再取柜台。')?'铜钥匙从林晚口袋带往站台，离店前不再取柜台。':f.object,quote=isBasis?'故事以人物的知情先后推动，不让每个人同时知道所有秘密。':m.text.includes(f.known)?f.known:Array.from(m.text).slice(0,25).join('');
  result={schema:'creation-summary/v1',text:isBasis?'依据要求分清林晚和沈舟的知情先后；同一雨夜走到清晨。回信迟到原因保留歧义，同名人物不合并。':f.known+' '+f.state+' '+f.time+' '+objectQuote+' '+unresolved,evidence:[span(m,quote),...(!isBasis?[span(m,objectQuote),span(m,unresolved)]:[])]};
 }
 if(op.kind==='continuity'){
  const objectQuote=m.text.includes(manualObjectFact)?manualObjectFact:position===3&&m.text.includes('铜钥匙从林晚口袋带往站台，离店前不再取柜台。')?'铜钥匙从林晚口袋带往站台，离店前不再取柜台。':f.object;
  result={schema:'creation-continuity/v1',facts:[['knowledge','linwan-returned','林晚（回乡者）',f.known,'stated'],['state','linwan-returned','林晚（回乡者）',f.state,'inferred'],['time','story-night','本次雨夜',f.time,'stated'],['clue','letter-delayed','回信',unresolved,'unresolved'],['object','key-copper','铜钥匙',objectQuote,'stated'],['knowledge','linwan-other-town','林晚（镇外同名人）','未到场者的知情保持未定，不与回乡者合并。','unresolved']].map(([category,subjectKey,subject,statement,certainty])=>({category,subjectKey,subject,statement,certainty,evidence:[span(m,category==='object'?objectQuote:subjectKey==='linwan-other-town'?'镇外的同名林晚未到场。':category==='clue'?unresolved:category==='time'?f.time:category==='state'?f.state:f.known)]}))};
 }
 if(op.kind==='check')result={schema:'creation-check/v1',findings:[{source:span(m,f.wrong),kind:'人物知情',description:'准确初稿这一句与先前明确知情冲突，仅修此范围。',blocking:true,evidence:[span(m,f.known)]},{source:span(m,duplicate,true),kind:'重复台词范围',description:'只改第二次相同台词，第一次出现与未选内容保留。',blocking:true,evidence:[span(m,duplicate)]}]};
 if(op.kind==='repair'){
  const contract=JSON.parse(snapshot.request.tools.text);assert.ok(Array.isArray(contract.repairRanges),'real repair contract required');
  result={schema:'creation-repair/v1',patches:contract.repairRanges.map(s=>({...s,replacement:s.quote===f.wrong?f.fixed:s.quote===duplicate?'林晚：雨停了，也该把话说清楚。':assert.fail('unrecognized actual repair span')}))};
 }
 if(op.kind==='recheck')result={schema:'creation-check/v1',findings:[{source:span(m,unresolved),kind:'未决歧义',description:'原阻断问题已按准确范围修复；迟到原因继续保持歧义，交给创作者判断。',blocking:false,evidence:[span(m,unresolved)]}]};
 assert.ok(result,'unknown actual operation');return JSON.stringify(result);
}
export function continuityExecutors(){
 const records={writing:[],held:[]};return {records,releaseAll(){for(const h of records.held)h.release();records.held=[];},async writingStart({core,projectId,policy,binding,commandId}){
  const command=(type,payload,key=randomUUID())=>({projectId,commandId:key,type,expectedVersion:null,payload}),host=core.controlledExecutionHost(policy),run=host.execute(command('createExecutionRun',{responsibility:'writing',binding,maxIterations:1,maxAttempts:1},commandId)),workerId='continuity-browser-synthetic';
  const attempt=host.execute(command('claimExecutionWork',{workId:run.workId,workerId,leaseMs:60000}));host.submit(command('admitControlledSubmission',{attemptId:attempt.attemptId,workerId}),attempt.leaseKey,()=>({processId:process.pid}));
  const snapshot=core.query({projectId,type:'contextSnapshot',snapshotId:binding.snapshotId}),version=core.query({projectId,type:'creationPlanVersion',planVersionId:snapshot.request.creation.planVersionId}),target=version.payload.targets.find(t=>t.id===snapshot.request.creation.targetId),plan=core.query({projectId,type:'creationPlan',planId:version.plan_id}),source=target.operation&&plan.bindings.filter(b=>snapshot.request.creation.bindingIds.includes(b.bindingId)&&b.targetId===target.operation.sourceId).at(-1),sourceMaterial=source&&snapshot.materials.find(m=>m.status==='included'&&m.source.documentId===source.objectId&&m.source.revisionId===source.revisionId),doc=core.query({projectId,type:'document',objectId:binding.documentId}),episode=doc.episodeId?core.query({projectId,type:'episode',objectId:doc.episodeId}):null;
  const port=controlledCreator({core,projectId,policy,runId:run.runId,...attempt,workerId,provenance:{executorId:policy.executor.id,adapterVersion:'continuity-browser-synthetic/v1',cliVersion:policy.executor.version,model:policy.executor.model,sessionId:'synthetic-only',...(policy.executor.configuration?{configuration:policy.executor.configuration}:{})}});
  const completion=(async()=>{const input=await port.call({tool:'readContext',arguments:{}}),text=response({target,snapshot,sourceMaterial,episode}),record={projectId,runId:run.runId,authorizationId:policy.authorizationId,target,documentId:binding.documentId,expectedHead:binding.expectedHead,sourceBinding:source??null,snapshot,input,rawResponse:text,inputBytes:snapshot.inputBytes,outputBytes:Buffer.byteLength(text),outputCodePoints:Array.from(text).length,outputHash:hash(text),executor:policy.executor};records.writing.push(record);assert.ok(input.sources.length);return port.call({tool:'submitCandidate',arguments:{requestId:input.requestId,output:{schema:'text/v1',text},sources:input.sources}});})();return {runId:run.runId,completion,cancel:()=>{}};
 }};
}
