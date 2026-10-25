import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {join} from 'node:path';
const hash=value=>createHash('sha256').update(value).digest('hex');
export const scriptText=`# 雨夜来信

## 第一场 老街·雨夜·外

雨水沿着旧街的屋檐落下。林晚把一封泛黄的信藏进大衣内袋，在已经停业的修钟铺前停住。门上的铜铃被风推着，响了一声，又静下来。

沈舟从街角走来，手里没有伞。他看见她按住衣袋的动作，却先问：“你也来等钟声？”林晚没有回答。十二年前，她就是在这扇门外答应替母亲送信，却一直没有走进这家店。

`+Array.from({length:10},(_,i)=>`林晚望向玻璃后的钟面。第${i+1}盏路灯倒映在雨里，把她的影子切成两半。她记得母亲说过，修钟的人最明白迟到，可这封信迟了整整十二年。沈舟站在一步之外，没有催促，只把手里那把生锈的钥匙放在窗台上。他说店明天就要拆了，今晚是最后一次开门。林晚想问他这些年为什么没有离开，却先听见自己问：“里面还有灯吗？”他点头，像是早就为这个问题等了很久。她伸手摸信封的边缘，纸角已经被折得柔软，收信人的名字却仍清清楚楚。\n\n`).join('')+`## 第二场 修钟铺·深夜·内

柜台上排着停摆的钟。林晚终于取出信，沈舟却把钥匙推回给她：“先看看你母亲留下的那一只。”钟底压着另一封没有寄出的信。两人隔着工作台站着，第一次发现他们记住的是同一场离别的不同部分。

## 第三场 站台·清晨·外

天快亮了。列车还没有进站，林晚把回信交给沈舟。她没有承诺留下，他也没有要求。远处钟声响起，她说：“这一封，不等了。”
`;
export const revisedScene='【合成受控写作候选，供界面验收】\n\n## 第一场 老街·雨夜·外\n\n'+Array.from({length:12},()=> '雨落在铜铃上，声音比林晚预想的轻。她把信封往衣袋深处推了推。沈舟站在店门的另一边，先递过一块干净的布，再把钥匙放到她面前。“你可以明天再来。”他说。林晚看向门上的拆迁通知，摇了摇头：“明天，就不是这里了。”她终于叫出他的名字，两个人都没有再用多年未见作为开场白。\n\n').join('');
export const discussionReplies=[
`【合成创作讨论】\n\n我建议让开场的冲突落在“今晚必须决定要不要送出信”上。林晚藏信的动作已经有吸引力，但她需要一个当下的压力：修钟铺明天拆除，沈舟今晚回来取最后一件东西。\n\n林晚以为沈舟会追问信，沈舟却只问钟还走不走。两人谈同一间店，回避的是不同的往事。这样既有悬念，也能让重逢显得克制。\n\n你可以保留雨声与铜铃，让人物的第一次选择是走进店里，而不是立刻解释十二年前发生了什么。`,
`【合成创作讨论】\n\n## 三拍悬念\n\n1. **看见秘密**：林晚按住口袋，沈舟注意到了，却没有问。\n2. **误认动机**：沈舟说他回来拿钟，林晚以为他已经忘了母亲。\n3. **改变问题**：钟底出现另一封信，问题从“为什么没送”变成“谁一直在等”。\n\n> 悬念的答案应该改变关系，而不只是补充信息。\n\n### 可以延后的解释\n\n先不要交代信的全文。用拆迁通知、钥匙和停摆的钟推动动作，让信息在人物必须选择时出现。\n\n下面是安全渲染用的字面量：<img src=x onerror="window.__fixtureUnsafe=true"> <script>window.__fixtureUnsafe=true</script>\n\n![合成远程图片，禁止加载](https://example.invalid/ux-fixture-never-fetch.png)`,
`【合成创作讨论】\n\n## 把重逢写成一次新的行动\n\n林晚不是回来补交作业，她是在决定是否继续替上一代保管秘密。沈舟也不应该只是等待答案的人。给他一个主动的动作：他决定在拆店之前修好那只钟，因此必须请林晚帮忙找到遗失的零件。\n\n| 场次 | 表面行动 | 关系变化 |\n| --- | --- | --- |\n| 老街 | 开门避雨 | 从陌生到试探 |\n| 店内 | 合力修钟 | 从回避到共同承担 |\n| 站台 | 递出回信 | 从等候到各自选择 |\n\n### 场景试写\n\n林晚把信放在桌上，没有松手。\n\n“你想听我解释吗？”\n\n沈舟拧亮台灯。“先帮我扶一下。这里一松，整只钟都要散。”\n\n她伸出另一只手。两个人终于靠近，却仍隔着一只等待修好的钟。\n\n`+Array.from({length:6},()=> '这段关系的情绪可以在共同动作中慢慢变化。让林晚先学会扶住钟，再学会承认她害怕收到回信；让沈舟先接受她的帮助，再承认自己也曾写过一封没有寄出的信。不要让任何一个人替另一个人完成选择。\n\n').join('')];
export function syntheticRuntime(){
 const accounts=['main','alt'].map((id,i)=>({id,label:i?'合成副账号 · 无模型调用':'合成主账号 · 无模型调用',available:true,accountId:id,accountHash:hash('ux-fixture/'+id),cliVersion:'0.164.0',executableHash:hash('ux-synthetic-cli'),codeModeHostHash:hash('ux-synthetic-host'),models:[{model:i?'fixture-sol':'fixture-luna',label:i?'合成 Sol':'合成 Luna',defaultEffort:'medium',efforts:[{value:'medium'},{value:'high'}]},{model:i?'fixture-luna':'fixture-sol',label:i?'合成 Luna':'合成 Sol',defaultEffort:'high',efforts:[{value:'medium'},{value:'high'}]}]}));
 return {mode:'synthetic',catalog:async()=>structuredClone(accounts),resolve:async selection=>{const a=accounts.find(a=>a.id===selection.accountId);assert.ok(a&&selection.accountHash===a.accountHash&&selection.cliVersion===a.cliVersion&&selection.executableHash===a.executableHash&&selection.codeModeHostHash===a.codeModeHostHash&&a.models.some(m=>m.model===selection.model&&m.efforts.some(e=>e.value===selection.reasoningEffort)),'synthetic frozen selection');const {accountId,accountHash,reasoningEffort,executableHash,codeModeHostHash}=selection;return {mode:'synthetic',selection:structuredClone(selection),executor:{id:'codex-cli',version:selection.cliVersion,model:selection.model,configuration:{accountId,accountHash,reasoningEffort,executableHash,codeModeHostHash}},accountLabel:a.label};},selection:(id='main')=>{const a=accounts.find(a=>a.id===id);return {accountId:id,accountHash:a.accountHash,cliVersion:a.cliVersion,executableHash:a.executableHash,codeModeHostHash:a.codeModeHostHash,model:a.models[0].model,reasoningEffort:'medium'};}};
}
export async function richExecutors(sourceRoot){
 const {controlledCreator}=await import(pathToFileURL(join(sourceRoot,'src/controlled-creator.mjs')));
 const records={writing:[],discussion:[]};
 async function writingStart({core,projectId,policy,binding,commandId}){
  const host=core.controlledExecutionHost(policy),command=(type,payload,key=randomUUID())=>({projectId,commandId:key,type,expectedVersion:null,payload});
  const run=host.execute(command('createExecutionRun',{responsibility:'writing',binding,maxIterations:1,maxAttempts:1},commandId)),workerId='ux-synthetic-writer';
  const attempt=host.execute(command('claimExecutionWork',{workId:run.workId,workerId,leaseMs:60000}));host.submit(command('admitControlledSubmission',{attemptId:attempt.attemptId,workerId}),attempt.leaseKey,()=>({processId:process.pid}));
  records.writing.push({projectId,binding,selection:policy.executor});
  const port=controlledCreator({core,projectId,policy,runId:run.runId,...attempt,workerId,provenance:{executorId:'codex-cli',adapterVersion:'ux-synthetic-fixture',cliVersion:policy.executor.version,model:policy.executor.model,sessionId:'synthetic-only',configuration:policy.executor.configuration}});
  const completion=(async()=>{await new Promise(r=>setTimeout(r,350));const c=await port.call({tool:'readContext',arguments:{}});return port.call({tool:'submitCandidate',arguments:{requestId:c.requestId,output:{schema:'text/v1',text:revisedScene},sources:c.sources}});})();return {runId:run.runId,completion,cancel:()=>{}};
 }
 const answer=({thread,turn})=>({status:'completed',nativeTurnId:'fixture-turn-'+turn.turnId,assistantText:discussionReplies[(turn.sequence-1)%3],diagnostic:null});
 async function discussionStart(args){const {thread,turn,onObservation}=args;records.discussion.push({thread,turn});onObservation({nativeThreadId:'fixture-thread-'+thread.threadId});onObservation({status:'running',nativeTurnId:'fixture-turn-'+turn.turnId});return {completion:new Promise(r=>setTimeout(()=>r(answer(args)),180)),cancel:async()=>{}};}
 return {writingStart,discussionStart,discussionRecover:async args=>answer(args),records};
}
export async function seedFixture({call,runtime,versionNames=false}){
 const create=(name,format='short')=>call('createProject',{commandId:randomUUID(),name,format,episodeName:format==='serial'?'第一集 雨停之前':null,idea:'【合成故事想法】一封迟到十二年的信，让两个人在即将拆除的修钟铺重逢。',targetName:'雨夜来信',purpose:'script'});
 const short=await create('雨夜来信');
 const first=await call('saveRevision',{projectId:short.projectId,objectId:short.targetId,commandId:randomUUID(),expectedHead:null,text:scriptText});
 const second=await call('saveRevision',{projectId:short.projectId,objectId:short.targetId,commandId:randomUUID(),expectedHead:first.revisionId,text:scriptText+'\n\n### 修订说明\n这一稿让沈舟主动递出钥匙，让林晚的选择先于解释。'});
 if(versionNames){for(const [revisionId,versionName] of [[first.revisionId,'雨夜初稿'],[second.revisionId,'重逢的第二种写法']])await call('renameRevision',{projectId:short.projectId,objectId:short.targetId,revisionId,commandId:randomUUID(),expectedNameVersion:0,versionName});}
 const character=await call('createDocument',{projectId:short.projectId,commandId:randomUUID(),name:'人物小传',purpose:'reference',episodeId:null});
 await call('saveRevision',{projectId:short.projectId,objectId:character.objectId,commandId:randomUUID(),expectedHead:null,text:'# 人物小传\n\n## 林晚\n三十二岁，旧书修复师。习惯替别人保管记忆，害怕自己的选择会改变别人。\n\n## 沈舟\n三十四岁，修钟匠。表面沉静，愿意以实际行动替代长久的等待。'});
 const serial=await create('第七封信','serial');const episode=await call('createEpisode',{projectId:serial.projectId,commandId:randomUUID(),name:'第二集 没有寄出的回信',position:2});
 await call('createDocument',{projectId:serial.projectId,commandId:randomUUID(),name:'第二集剧本',purpose:'script',episodeId:episode.objectId});
 const empty=await create('新的故事');
 const before=await call('readDocument',{projectId:short.projectId,objectId:short.targetId});let threadId=null,lastTurnId=null;
 for(const instruction of ['开场重逢有点平，怎样让林晚藏信这个动作形成冲突？','沿着这个方向，帮我拆出三拍悬念。不要直接改稿。','第三场如何回应第一场？用表格梳理，再给一个克制的片段。']){const prepared=await call('prepareDiscussion',{projectId:short.projectId,objectId:short.targetId,commandId:randomUUID(),threadId,expectedLastTurnId:lastTurnId,selection:runtime.selection(),instruction,materials:[{documentId:short.targetId,revisionId:second.revisionId}]});threadId=prepared.thread.threadId;lastTurnId=prepared.turn.turnId;const locator={projectId:short.projectId,objectId:short.targetId,threadId,turnId:lastTurnId};await call('startDiscussion',locator);for(let n=0;n<100;n++){const read=await call('readDiscussion',{projectId:short.projectId,objectId:short.targetId,threadId});if(read.turns.at(-1)?.status==='completed')break;await new Promise(r=>setTimeout(r,30));}}
 assert.deepEqual(await call('readDocument',{projectId:short.projectId,objectId:short.targetId}),before,'discussion cannot mutate writing facts');
 assert.ok(scriptText.length>=1500&&revisedScene.length>=900);
 return {short,serial,empty,characterId:character.objectId,revisions:[first.revisionId,second.revisionId],threadId,versionNames,scriptChars:scriptText.length,candidateChars:revisedScene.length,discussionPreservesDocument:true};
}
