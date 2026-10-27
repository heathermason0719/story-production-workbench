import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {controlledCreator} from '../../../src/controlled-creator.mjs';
import {syntheticRuntime} from '../u2/ux-fixtures.mjs';
export {syntheticRuntime};
export const initialIdea=`# 雨停以前\n\n林晚回到即将拆除的修钟铺，想把母亲十二年前托付的信交给沈舟。她只知道母亲临终前仍在等回音，并不知道沈舟也写过回信。旧钟的底座藏着第二封信，店铺拆迁给二人的重逢设下清晨之前的时限。故事以人物的知情先后推动，不让每个人同时知道所有秘密。\n\n第一集：林晚到店，拒绝立刻打开旧钟；沈舟看见她藏信，却误以为她是来取走母亲的遗物。第二集：暴雨停电，两人合力修钟。林晚先发现回信中的日期，沈舟仍以为她没有读过。第三集：清晨，二人在站台交出各自的新信。林晚没有承诺留下，沈舟也不再让等待代替选择。\n\n连续性约束：第一集结束前，林晚不能知道旧钟底有回信。母亲留下的铜钥匙一直在沈舟手里，第二集修钟前才交到林晚手中。第二集开始时已是同一夜深夜，第三集到清晨，不能突然跨过数月。沈舟的台词“等雨停了再走”在第一集是回避，第三集须由林晚回应且不简单重复。未解伏笔：回信为何迟了十二年，先保留歧义，不把推测写成既定事实。`;
export const manualOutline=`# 第二集大纲 · 人工已有稿\n\n停电之后，林晚与沈舟在台灯的余光中拆开旧钟。林晚负责扶住齿轮，沈舟找出母亲留下的铜钥匙，第一次亲手交给她。二人对“保管”有不同理解：林晚认为保管是让东西完好无损，沈舟认为保管必须在合适的时候交到需要它的人手里。\n\n林晚从钟底取出回信，先看见落款日期，却没有当场读完。她此时才知道沈舟曾经回过信，而沈舟仍不知道她已经看见日期。外面传来拆迁车辆试车的声音，将两人从解释过去拉回眼前的选择。结尾林晚把钥匙放回柜台，要求沈舟明早陪她去站台。\n\n本集保留回信迟到的原因，不把沈舟解释为故意隐瞒。铜钥匙在本集从沈舟转交给林晚，又被林晚暂放柜台；第三集出门前必须交代她重新带走。这个大纲是明确复用的人工成果，自动执行不应重新生成本项。`;
const sceneTexts=[
 ['门口的铜铃','林晚将伞倚在门框边，先擦去信封上的雨水。沈舟让出门口，却没有伸手接信。她问钟铺为何还亮着灯，他说只是来检查最后一遍电路。铜铃被两人经过时带起的风推了一下，林晚抬头看它，像在等一个迟到的开场。','沈舟把拆迁通知压在台灯下面。林晚只看见红色日期，没有读出声。她拿起柜台上的布擦钟面，动作比说话自然。他提醒她玻璃边缘有裂口，她停了一下，换了另一只手。两个人都记得旧习惯，却不肯先承认自己仍然记得。','林晚说自己只是替母亲跑一趟，不会留下。沈舟没有挽留，只问她要不要先坐。她选了离门最近的凳子，把装信的大衣压在膝上。沈舟转身调亮台灯，光恰好停在她双手之间，信封仍未露出。'],
 ['停电的钟铺','灯忽然熄灭，雨声在停电的一瞬间变得更近。林晚摸到柜台边缘，沈舟先叫她别动，再从抽屉里取出应急灯。她笑他连停电都准备得这样周到，他回答说旧街经常停电，随即又补了一句，今晚应该是最后一次。','沈舟把铜钥匙放在林晚掌心，告诉她钟底的锁不能硬拧。林晚接过钥匙，冰凉的金属在指缝里转了半圈。她扶住钟座，他慢慢松开螺丝。两人的影子在墙上交叠，争执却仍围绕“谁有权打开母亲留下的东西”。','林晚取出回信，看见日期时呼吸停了半拍。她没有把信全部展开，只把落款折在手心。沈舟低头检查齿轮，以为她还在犹豫要不要读。林晚让他先把钟修好，她的声音恢复平稳，动作却已经与先前不同。'],
 ['清晨的站台','出门前，林晚回到柜台拿起铜钥匙，把它与新写的信放在一起。沈舟关掉台灯，没有拉下卷帘门。旧街已经开始亮起来，昨夜看不清的裂缝和台阶都显出轮廓。林晚走在前面，第一次没有等他替她决定该走哪条路。','站台广播响起时，沈舟将自己的新信交给林晚。她看了看信封，没有问里面写了什么。沈舟说这次不需要谁替谁保管，她可以读，也可以带走以后再读。林晚把旧信收回大衣，手里只留着要交出的那一封。','列车进站前，林晚把新信递过去。她说雨已经停了，谁都不能再把天气当作拖延的理由。沈舟点头，把信放进靠近胸口的口袋。两人没有约定下一次重逢的日期，却都在此刻完成了各自应该完成的动作。']
];
export function syntheticText({purpose,name,episode}){
 const n=Math.max(0,Math.min(2,(episode?.position??1)-1)),parts=sceneTexts[n];
 if(purpose==='outline')return `【合成执行器完整大纲，仅验证工程交接】\n\n# ${name}\n\n## 本集冲突\n${parts[1]}\n\n## 推进\n${parts[2]}\n\n## 收束\n${parts[3]}\n\n## 已知与未知\n${n===0?'林晚尚不知道回信藏在钟底，铜钥匙仍由沈舟持有。':n===1?'林晚先看见回信日期，沈舟并不知道她已看见；钥匙暂放柜台。':'林晚出门前重新带上钥匙，二人交出各自的新信。'}\n\n## 与相邻成果的关系\n本集沿所选准确依据继续。未解决的回信迟到原因保留为歧义；这份大纲未签人工批准，不移动正式采用。`;
 return `【合成执行器完整剧本，仅验证工程交接】\n\n# ${name}\n\n`+parts.slice(1).map((paragraph,i)=>`## 第${i+1}场 ${i===2&&n===2?'站台·清晨·外':'修钟铺·'+(n===2?'清晨':'雨夜')+'·内'}\n\n${paragraph}\n\n林晚：${['你还记得她交给你的东西吗？','先别解释，让我把这里扶住。','这一封，我不再替谁保管。'][n]}\n\n沈舟：${['有些东西一直放在原处。','你松手以后，我再把钟放下。','好，交到这里就够了。'][n]}\n\n${paragraph.replaceAll('林晚','她').replaceAll('沈舟','他')}\n\n（两人各自完成当下动作，原材料中没有确认的往事保持未定，不由本次合成响应补作真相。）\n\n`).join('')+`## 收场\n\n${parts[3]}\n\n${['林晚把未交出的信重新放回衣袋，却把大衣从膝上拿开。她的身体第一次离开门口，走向旧钟所在的柜台。沈舟站到灯的另一侧，让她自己选择是否靠近。门外的雨没有变小，屋内却不再只有一种等待的声音。她说今晚还没有结束，他没有追问这句话是不是承诺，只将桌上的工具依次摆开。','林晚把钥匙放回柜台，位置离沈舟更远，离自己更近。应急灯的光照着她手中折起的信，沈舟终于发现她已经做过某种选择，却仍不知道她看见了什么。她先问明早最早一班车的时间，再说钟可以暂时停着，人不能一直等。沈舟合上工具箱，没有替她回答尚未问出口的问题。','列车门打开，林晚没有立刻上车。她回头看见沈舟低头摸了摸口袋里的新信，那个动作让昨夜所有没有说完的话有了落点。她把铜钥匙带走，旧钟却留在钟铺；遗物和关系不必沿着同一条路离开。广播催促旅客上车时，她转过身，终于能把告别说成一个新的开始。'][n]}\n\n本稿作为本次工作可阅读成果保留，等待创作者判断；未签人审、未自动正式采用。\n`;
}
export function creationExecutors(){
 const records={writing:[],discussion:[],held:[]};let hold=null;
 return {records,holdWhen:fn=>{hold=fn;},releaseAll:()=>{for(const x of records.held)x.release();records.held=[];},
 async writingStart({core,projectId,policy,binding,commandId}){
  const host=core.controlledExecutionHost(policy),command=(type,payload,key=randomUUID())=>({projectId,commandId:key,type,expectedVersion:null,payload}),run=host.execute(command('createExecutionRun',{responsibility:'writing',binding,maxIterations:1,maxAttempts:1},commandId)),workerId='creation-synthetic-writer';
  const attempt=host.execute(command('claimExecutionWork',{workId:run.workId,workerId,leaseMs:60000}));host.submit(command('admitControlledSubmission',{attemptId:attempt.attemptId,workerId}),attempt.leaseKey,()=>({processId:process.pid}));
  const snapshot=core.query({projectId,type:'contextSnapshot',snapshotId:binding.snapshotId}),doc=core.query({projectId,type:'document',objectId:binding.documentId}),episode=doc.episodeId?core.query({projectId,type:'episode',objectId:doc.episodeId}):null,text=syntheticText({purpose:doc.purpose,name:doc.name,episode});
  const record={projectId,runId:run.runId,authorizationId:policy.authorizationId,documentId:doc.objectId,name:doc.name,purpose:doc.purpose,episodeId:doc.episodeId,expectedHead:binding.expectedHead,inputBytes:snapshot.inputBytes,outputBytes:Buffer.byteLength(text),outputCodePoints:Array.from(text).length,materials:snapshot.materials.map(m=>({reference:m.reference,baseline:m.baseline,representation:m.representation,textHash:m.textHash})),executor:policy.executor};records.writing.push(record);
  const port=controlledCreator({core,projectId,policy,runId:run.runId,...attempt,workerId,provenance:{executorId:policy.executor.id,adapterVersion:'creation-browser-synthetic/v1',cliVersion:policy.executor.version,model:policy.executor.model,sessionId:'synthetic-only',...(policy.executor.configuration?{configuration:policy.executor.configuration}:{})}});
  let release;const shouldHold=hold?.(record);
  const completion=(async()=>{const c=await port.call({tool:'readContext',arguments:{}});if(shouldHold)await new Promise(r=>{release=r;records.held.push({record,release:r});});assert.ok(c.sources.length);return port.call({tool:'submitCandidate',arguments:{requestId:c.requestId,output:{schema:'text/v1',text},sources:c.sources}});})();return {runId:run.runId,completion,cancel:()=>release?.()};
 },
 async discussionStart({thread,turn,onObservation}){records.discussion.push({threadId:thread.threadId,turnId:turn.turnId});onObservation({nativeThreadId:'synthetic-thread-'+thread.threadId});return {completion:Promise.resolve({status:'completed',nativeTurnId:'synthetic-turn-'+turn.turnId,assistantText:'## 明确的创作决定\n\n保留“母亲的回信为何迟到”这一歧义。先让林晚在第二集知道回信日期，沈舟到第三集才知道她已读过。\n\n这段之外的私人讨论不应转交到作品。',diagnostic:null}),cancel:async()=>{}};}
 };
}
