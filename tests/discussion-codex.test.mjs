import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
import {mkdirSync,mkdtempSync,writeFileSync,readFileSync,rmSync,realpathSync} from 'node:fs';
import {resolve,join,dirname} from 'node:path';
import {hash,newId} from '../src/contracts.mjs';
import {prepareDiscussionCodex,connectDiscussionCodex,startDiscussionCodex,recoverDiscussionCodex} from '../src/discussion-codex.mjs';

function fixture(t){
  const parent=resolve('tmp/u2/unit');mkdirSync(parent,{recursive:true,mode:0o700});
  const root=mkdtempSync(join(parent,'native-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
  const codexHome=join(root,'account'),bin=join(root,'bin'),stagingRoot=join(root,'stage');
  for(const p of [codexHome,bin,stagingRoot])mkdirSync(p,{mode:0o700});
  writeFileSync(join(codexHome,'auth.json'),JSON.stringify({auth_mode:'chatgpt',tokens:{account_id:'synthetic-native-account'}}),{mode:0o600});
  writeFileSync(join(codexHome,'installation_id'),newId(),{mode:0o644});
  const executable=join(bin,'codex');writeFileSync(executable,'synthetic-cli');writeFileSync(join(bin,'codex-code-mode-host'),'synthetic-tool-host');
  const selection={accountId:'main',accountHash:hash('synthetic-native-account'),cliVersion:'0.164.0',executableHash:hash('synthetic-cli'),codeModeHostHash:hash('synthetic-tool-host'),model:'catalog-model',reasoningEffort:'high'};
  const {accountId,accountHash,reasoningEffort,executableHash,codeModeHostHash}=selection;
  const runtime={mode:'synthetic',stagingRoot,codexHome,accountHash,model:selection.model,reasoningEffort,probe:{executable,version:selection.cliVersion,executableHash,codeModeHostHash},executor:{id:'codex-cli',version:selection.cliVersion,model:selection.model,configuration:{accountId,accountHash,reasoningEffort,executableHash,codeModeHostHash}}};
  const thread={threadId:newId(),nativeThreadId:null,selection};
  const turn={turnId:newId(),instruction:'讨论第二种人物选择，不修改作品。',snapshot:{schema:'discussion-snapshot/v1',project:{name:'合成作品'},object:{name:'合成文稿'},materials:[]}};
  return {root,runtime,thread,turn};
}
function transport(handler){
  const calls=[],responses=[];let child;
  const spawnImpl=(_command,args,options)=>{
    child=new EventEmitter();child.stdin=new PassThrough();child.stdout=new PassThrough();child.stderr=new PassThrough();child.pid=123456;child.killed=false;
    child.kill=()=>{if(child.killed)return;child.killed=true;queueMicrotask(()=>child.emit('close',0));};
    let buffer='';const notify=value=>child.stdout.write(JSON.stringify(value)+'\n');
    child.stdin.on('data',chunk=>{buffer+=chunk.toString('utf8');let at;while((at=buffer.indexOf('\n'))>=0){const row=JSON.parse(buffer.slice(0,at));buffer=buffer.slice(at+1);if(row.method)calls.push(row);else responses.push(row);Promise.resolve().then(()=>handler(row,{notify,args,options})).then(result=>{if(row.id!==undefined&&row.method&&result!==undefined)notify({id:row.id,result});},error=>notify({id:row.id,error:{code:-32000,message:error.message}}));}});
    return child;
  };
  return {spawnImpl,calls,responses,notify:message=>child.stdout.write(JSON.stringify(message)+'\n')};
}
const threadResponse=(s,options,extra={})=>({thread:{id:'native-thread',status:{type:'idle'}},model:s.runtime.model,modelProvider:'openai',reasoningEffort:s.runtime.reasoningEffort,approvalPolicy:'never',sandbox:{type:'readOnly',networkAccess:false},cwd:options.cwd,...extra});
const basic=(s,fn)=>async(row,ctx)=>{
  if(row.method==='initialize')return {codexHome:ctx.options.env.CODEX_HOME,userAgent:'test/'+s.runtime.probe.version+' darwin'};
  if(row.method==='account/read')return {account:{type:'chatgpt'},workspaceRouting:{chatgptAccountId:'synthetic-native-account'}};
  if(row.method==='thread/start'||row.method==='thread/resume')return threadResponse(s,ctx.options);
  if(row.method==='thread/read')return {thread:{id:'native-thread'}};
  return fn?.(row,ctx);
};

test('discussion client pins isolated account and observed model/effort; identity mismatch cannot submit',async t=>{
  const s=fixture(t),p=prepareDiscussionCodex(s);
  assert.equal(realpathSync(join(p.env.CODEX_HOME,'auth.json')),realpathSync(join(s.runtime.codexHome,'auth.json')));
  const profile=readFileSync(p.profilePath,'utf8');assert.ok(!profile.includes('/.codex/rules'));
  const wire=transport(basic(s));const client=await connectDiscussionCodex(p,{spawnImpl:wire.spawnImpl});t.after(()=>client.close());
  await client.openThread(null);assert.equal(wire.calls.filter(c=>c.method==='turn/start').length,0);
  const opened=wire.calls.find(c=>c.method==='thread/start');assert.equal(opened.params.allowProviderModelFallback,false);assert.equal(opened.params.config.model_reasoning_effort,'high');
  const bad=transport(async(row,ctx)=>row.method==='thread/start'?threadResponse(s,ctx.options,{model:'other-model'}):basic(s)(row,ctx));
  const second=await connectDiscussionCodex(p,{spawnImpl:bad.spawnImpl});t.after(()=>second.close());
  await assert.rejects(()=>second.openThread(null),/DISCUSSION_CLIENT_IDENTITY_MISMATCH/);
  assert.equal(bad.calls.filter(c=>c.method==='turn/start').length,0);
});
test('completion before start response is bound by exact native turn and persists only final discussion text',async t=>{
  const s=fixture(t),observations=[];let prompt;s.turn.snapshot.schema='discussion-snapshot/v2';s.turn.snapshot.replyReference={threadId:'quoted-thread',turnId:'quoted-turn',textHash:'f'.repeat(64),text:'准确的旧回复\n**钥匙**'};
  const wire=transport(basic(s,async(row,{notify})=>{
    if(row.method!=='turn/start')return;
    prompt=row.params.input[0].text;
    const user={type:'userMessage',id:'input',clientId:s.turn.turnId,content:row.params.input};
    const item={type:'agentMessage',id:'answer',phase:'final_answer',text:'合成：第二种选择保留人物的犹豫。'};
    const turn={id:'native-turn',status:'completed',items:[user,item],itemsView:'full'};
    notify({method:'turn/completed',params:{threadId:'native-thread',turn}});
    return {turn};
  }));
  const handle=await startDiscussionCodex({...s,onObservation:p=>observations.push(p)},{spawnImpl:wire.spawnImpl});
  const result=await handle.completion;
  assert.equal(result.status,'completed');assert.equal(result.assistantText,'合成：第二种选择保留人物的犹豫。');
  assert.equal(result.nativeTurnId,'native-turn');assert.ok(prompt.includes(s.turn.instruction));assert.equal(JSON.parse(prompt.split('【本轮准确参考】\n')[1].split('\n【创作者】')[0]).replyReference.text,'准确的旧回复\n**钥匙**');
  assert.equal(wire.calls.filter(c=>c.method==='turn/start').length,1);
  assert.ok(observations.some(p=>p.nativeThreadId==='native-thread'));
});
test('recovery pages beyond 500 turns, matches original client id and never starts or resumes a turn',async t=>{
  const s=fixture(t);prepareDiscussionCodex(s);s.thread.nativeThreadId='native-thread';
  let pages=0;
  const wire=transport(basic(s,row=>{
    if(row.method==='thread/turns/list'){
      pages++;
      if(pages<=11)return {data:Array.from({length:50},(_,i)=>({id:'past-'+pages+'-'+i,status:'completed',items:[],itemsView:'full'})),nextCursor:'page-'+pages};
      return {data:[{id:'original-native-turn',status:'completed',itemsView:'full',items:[{type:'userMessage',id:'original-input',clientId:s.turn.turnId,content:[]},{type:'agentMessage',id:'answer',phase:'final_answer',text:'合成：找回原请求'}]}],nextCursor:null};
    }
  }));
  const result=await recoverDiscussionCodex(s,{spawnImpl:wire.spawnImpl});
  assert.equal(result.status,'completed');assert.equal(result.assistantText,'合成：找回原请求');assert.equal(pages,12);
  assert.equal(wire.calls.filter(c=>['turn/start','thread/start','thread/resume'].includes(c.method)).length,0);
});
test('tool requests are rejected and cannot become successful prose',async t=>{
  const s=fixture(t);
  const wire=transport(basic(s,(row,{notify})=>{
    if(row.method==='turn/start'){
      notify({id:'unexpected-tool',method:'item/tool/call',params:{threadId:'native-thread'}});
      return {turn:{id:'native-turn',status:'inProgress',items:[]}};
    }
  }));
  const handle=await startDiscussionCodex({...s,onObservation:()=>{}},{spawnImpl:wire.spawnImpl,requestTimeoutMs:100,turnTimeoutMs:200});
  const result=await handle.completion;assert.notEqual(result.status,'completed');assert.equal(result.diagnostic,'DISCUSSION_TOOL_NOT_ALLOWED');
  assert.ok(wire.responses.some(r=>r.id==='unexpected-tool'&&r.error?.code===-32601));
  assert.equal(wire.calls.filter(c=>c.method==='turn/start').length,1);
});
test('streaming partial text cannot become a completed reply without a completed item or full persisted turn',async t=>{
  const s=fixture(t),observations=[];
  const wire=transport(basic(s,(row,{notify})=>{
    if(row.method==='turn/start'){
      notify({method:'item/agentMessage/delta',params:{threadId:'native-thread',turnId:'native-turn',itemId:'answer',delta:'未完成的开头'}});
      notify({method:'turn/completed',params:{threadId:'native-thread',turn:{id:'native-turn',status:'completed',items:[]}}});
      return {turn:{id:'native-turn',status:'inProgress',items:[]}};
    }
    if(row.method==='thread/turns/list')return {data:[],nextCursor:null};
  }));
  const handle=await startDiscussionCodex({...s,onObservation:p=>observations.push(p)},{spawnImpl:wire.spawnImpl});
  const result=await handle.completion;
  assert.equal(result.status,'unknown');assert.equal(result.diagnostic,'DISCUSSION_RESULT_NOT_FOUND');
  assert.ok(observations.some(p=>p.assistantText==='未完成的开头'));
});
test('missing start response and foreign notifications remain unknown without retrying dispatch',async t=>{
  const s=fixture(t);
  const wire=transport(basic(s,(row,{notify})=>{
    if(row.method==='turn/start'){
      notify({method:'turn/completed',params:{threadId:'another-thread',turn:{id:'other-turn',status:'completed',items:[{type:'agentMessage',id:'answer',text:'不能认领别的回复'}]}}});
    }
  }));
  const handle=await startDiscussionCodex({...s,onObservation:()=>{}},{spawnImpl:wire.spawnImpl,requestTimeoutMs:30,turnTimeoutMs:100});
  const result=await handle.completion;assert.equal(result.status,'unknown');assert.equal(result.diagnostic,'DISCUSSION_RESPONSE_UNKNOWN');
  assert.equal(wire.calls.filter(c=>c.method==='turn/start').length,1);
});
test('recovery rejects a known native turn whose stored user request belongs to a different client id',async t=>{
  const s=fixture(t);prepareDiscussionCodex(s);s.thread.nativeThreadId='native-thread';s.turn.nativeTurnId='native-turn';
  const wire=transport(basic(s,row=>row.method==='thread/turns/list'?{data:[{id:'native-turn',status:'completed',itemsView:'full',items:[{type:'userMessage',id:'input',clientId:'another-request',content:[]},{type:'agentMessage',id:'answer',text:'其他请求的结果'}]}],nextCursor:null}:undefined));
  await assert.rejects(()=>recoverDiscussionCodex(s,{spawnImpl:wire.spawnImpl}),/DISCUSSION_NATIVE_ID_MISMATCH/);
  assert.equal(wire.calls.filter(c=>c.method==='turn/start').length,0);
});
test('a tool request during initialization fails closed before opening any discussion thread',async t=>{
  const s=fixture(t),prepared=prepareDiscussionCodex(s);
  const wire=transport(async(row,ctx)=>{
    if(row.method==='initialize')ctx.notify({id:'early-tool',method:'item/tool/call',params:{}});
    return basic(s)(row,ctx);
  });
  await assert.rejects(()=>connectDiscussionCodex(prepared,{spawnImpl:wire.spawnImpl}),/DISCUSSION_TOOL_NOT_ALLOWED/);
  assert.equal(wire.calls.filter(c=>['thread/start','thread/resume','turn/start'].includes(c.method)).length,0);
});
test('completed start responses and notifications cannot claim an explicitly different user request',async t=>{
  for(const notification of [false,true]){
    const s=fixture(t),wire=transport(basic(s,(row,{notify})=>{
      if(row.method!=='turn/start')return;
      const remote={id:'native-turn',status:'completed',itemsView:'full',items:[{type:'userMessage',id:'input',clientId:'another-request',content:[]},{type:'agentMessage',id:'answer',phase:'final_answer',text:'明确属于其他请求'}]};
      if(notification)notify({method:'turn/completed',params:{threadId:'native-thread',turn:remote}});
      return {turn:notification?{id:'native-turn',status:'inProgress',items:[]}:remote};
    }));
    const handle=await startDiscussionCodex({...s,onObservation:()=>{}},{spawnImpl:wire.spawnImpl});
    const result=await handle.completion;assert.equal(result.status,'unknown');assert.equal(result.diagnostic,'DISCUSSION_NATIVE_ID_MISMATCH');
  }
});
test('explicit commentary and partial_answer phases never substitute for a final answer',async t=>{
  for(const phase of ['commentary','partial_answer']){
    const s=fixture(t),wire=transport(basic(s,row=>row.method==='turn/start'?{turn:{id:'native-turn',status:'completed',itemsView:'full',items:[{type:'agentMessage',id:'answer',phase,text:'这是未完成的中间消息'}]}}:undefined));
    const handle=await startDiscussionCodex({...s,onObservation:()=>{}},{spawnImpl:wire.spawnImpl});
    const result=await handle.completion;assert.equal(result.status,'unknown');assert.equal(result.diagnostic,'DISCUSSION_RESULT_INCOMPLETE');
  }
});
