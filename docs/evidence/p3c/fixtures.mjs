import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {controlledCreator} from '../../../src/controlled-creator.mjs';
export {syntheticRuntime} from '../u2/ux-fixtures.mjs';

// All prose in this fixture is synthetic and may be shared with its evidence.
export const shortScript=`# 雨停以前
人物：林夏（又名：小夏）
第一场 外景·老街 夜
△雨水从屋檐滴下，林夏把铜钥匙放进左侧口袋。
林夏：等雨停了再走。
沈舟（轻声）：你听见钟声了吗？🌧️
小夏：等雨停了再走。
音效：远处传来三声钟响。
第二场 内景·修钟铺 夜
△沈舟推开门，林夏先把铜钥匙放到柜台上。
沈舟：这一次，我来开门。
林夏：好。
环境声：屋檐雨声渐弱。
旁白：他们终于不再把等待当作回答。
音乐：单音钢琴，随雨声结束。
`;
export const episodes=[
`# 第1集 雨夜的来信
人物：林夏（又名：小夏）
第一场 外景·车站 夜
△林夏收起湿伞，把未拆封的信放进左侧衣袋。
林夏：等雨停了再走。
沈舟：这封信还要等多久？
小夏：等雨停了再走。
音效：广播连续两次响起列车延误通知。
第二场 内景·修钟铺 夜
△沈舟把铜钥匙放到柜台上。林夏望向门口，没有伸手。
沈舟：今晚，我陪你等。
环境声：街边的排水管持续滴水。
`,
`# 第2集 清晨的回信
人物：林夏（又名：小夏）
第一场 内景·修钟铺 晨
△林夏拿起柜台上的铜钥匙，打开钟底的小盒。
林夏：等雨停了再走。
沈舟：雨已经停了。
小夏：那就现在走。
音乐：轻柔的弦乐进入。
第二场 外景·车站 晨
△林夏把回信交给沈舟，铜钥匙留在自己的左侧口袋。
沈舟：这一次，我不会再等。
旁白：列车到站时，他们第一次向不同方向走去。
音效：一次清晰的列车进站铃。
`];
export const wrongBoundary=episodes[0].replace('第1集','第2集');

// This is an executor substitute only. Admission, shared allowance, snapshots,
// candidates, revision storage and automatic bindings use the real engine.
export function productionExecutors(){
 const records=[];
 return {records,async writingStart({core,projectId,policy,binding,commandId}){
  const execution=core.controlledExecutionHost(policy);
  const command=(type,payload,id=randomUUID())=>({projectId,commandId:id,type,expectedVersion:null,payload});
  const run=execution.execute(command('createExecutionRun',{responsibility:'writing',binding,maxIterations:1,maxAttempts:1},commandId));
  const workerId='p3c-synthetic-writer',attempt=execution.execute(command('claimExecutionWork',{workId:run.workId,workerId,leaseMs:60000}));
  execution.submit(command('admitControlledSubmission',{attemptId:attempt.attemptId,workerId}),attempt.leaseKey,()=>({processId:process.pid}));
  const document=core.query({projectId,type:'document',objectId:binding.documentId});
  const episode=document.episodeId?core.query({projectId,type:'episode',objectId:document.episodeId}):null;
  const text=document.purpose==='script'?episodes[(episode?.position??1)-1]:`# 合成大纲\n林夏与沈舟在雨夜交换信件，第${episode?.position??1}集保留各自的知情先后、铜钥匙去向与车站场次。`;
  assert.ok(text,'fixture handles exactly two selected episodes');
  const port=controlledCreator({core,projectId,policy,runId:run.runId,...attempt,workerId,provenance:{executorId:policy.executor.id,adapterVersion:'p3c-synthetic/v1',cliVersion:policy.executor.version,model:policy.executor.model,sessionId:'synthetic-only',configuration:policy.executor.configuration}});
  records.push({projectId,runId:run.runId,authorizationId:policy.authorizationId,documentId:document.objectId,episodeId:document.episodeId});
  const completion=(async()=>{const context=await port.call({tool:'readContext',arguments:{}});assert.ok(context.sources.length);return port.call({tool:'submitCandidate',arguments:{requestId:context.requestId,output:{schema:'text/v1',text},sources:context.sources}});})();
  return {runId:run.runId,completion,cancel:()=>{}};
 }};
}

export async function seedProductionFixture({call,reconnect,runtime}){
 const short=await call('createProject',{commandId:randomUUID(),name:'合成短片 · 雨停以前',format:'short',episodeName:null,idea:'雨停之前交换一封信。',targetName:'雨停以前 · 完整剧本',purpose:'script'});
 await reconnect();
 const first=await call('saveRevision',{projectId:short.projectId,objectId:short.targetId,commandId:randomUUID(),expectedHead:null,text:shortScript});
 await call('renameRevision',{projectId:short.projectId,objectId:short.targetId,revisionId:first.revisionId,commandId:randomUUID(),expectedNameVersion:0,versionName:'准确待制作稿'});
 const later=await call('saveRevision',{projectId:short.projectId,objectId:short.targetId,commandId:randomUUID(),expectedHead:first.revisionId,text:shortScript.replace('三声钟响','五声钟响')});
 await call('renameRevision',{projectId:short.projectId,objectId:short.targetId,revisionId:later.revisionId,commandId:randomUUID(),expectedNameVersion:0,versionName:'后续探索稿，未选制作'});
 // Exercise the original explicit human review path; do not fabricate a
 // Selection row to make the automatic-output case look equivalent.
 for(const action of ['approveRevision','adoptRevision']){const review=await call('prepareReview',{projectId:short.projectId,objectId:short.targetId,revisionId:first.revisionId,commandId:randomUUID(),expectedSelection:0,action,baseline:'retain',reason:'合成创作者明确审阅并采用准确待制作稿'});await call('answerReview',{reviewId:review.reviewId,answer:review.challenge});}
 short.revisionId=first.revisionId;short.laterRevisionId=later.revisionId;
 const serial=await call('createProject',{commandId:randomUUID(),name:'合成连载 · 两封信',format:'serial',episodeName:'第1集 雨夜的来信',idea:'两集以内从雨夜写到清晨。',targetName:'创作依据',purpose:'intent'});
 await reconnect();
 const basis=await call('saveRevision',{projectId:serial.projectId,objectId:serial.targetId,commandId:randomUUID(),expectedHead:null,text:'林夏与沈舟在两个连续时段交换信件。第1集在雨夜，铜钥匙暂放柜台；第2集清晨林夏带走钥匙。重复台词不是重复段落，应各自保留准确出现位置。'});
 const ep2=await call('createEpisode',{projectId:serial.projectId,commandId:randomUUID(),name:'第2集 清晨的回信',position:2});
 const docs=await call('listDocuments',{projectId:serial.projectId});
 const episodeIds=docs.episodes.map(e=>e.objectId);
 assert.equal(episodeIds.length,2);assert.ok(episodeIds.includes(ep2.objectId));
 const organized=await call('organizeCreation',{projectId:serial.projectId,commandId:randomUUID(),title:'两集完整剧本',instruction:'按两集准确范围写出剧本；每集含两场、重复台词、声音和人物动作。',basis:{objectId:serial.targetId,revisionId:basis.revisionId,branchId:serial.branchId},episodeIds,output:'script',existing:[]});
 serial.planId=organized.planId;
 await call('startCreation',{projectId:serial.projectId,commandId:randomUUID(),planId:serial.planId,expectedPlanVersion:1,selection:runtime.selection(),maxCalls:4,expiresAt:null});
 let plan;const started=Date.now();
 do{plan=await call('readCreationPlan',{projectId:serial.projectId,planId:serial.planId});if(plan.targets.filter(t=>t.output).every(t=>t.binding&&!t.pendingGeneration))break;await new Promise(r=>setTimeout(r,30));}while(Date.now()-started<15000);
 const scripts=plan.targets.filter(t=>t.output);assert.equal(scripts.length,2);assert.ok(scripts.every(t=>t.binding?.origin==='automatic'&&t.humanSelection===null));
 serial.scripts=scripts.map(t=>({objectId:t.objectId,revisionId:t.binding.revisionId,bindingId:t.binding.bindingId,planId:serial.planId,episodeId:t.episodeId}));
 return {short,serial};
}
