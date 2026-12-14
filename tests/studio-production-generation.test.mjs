import test from 'node:test';
import assert from 'node:assert/strict';
import {createWritingClient} from '../web/writing-client.js';
import {createStudioAdapter} from '../web/studio-api.js';
import {createProductionGenerationRequests,createStudioProductionGeneration,generationCanInstall,generationStatusText,generationErrorText,productionGenerationRows,orderGenerationCards,generationActionAllowed} from '../web/studio-production-generation.js';

function clientFor(invoke,storage=new Map()){
  const io={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
  return createWritingClient({actorId:'member',storage:io,invoke,uid:()=> 'stop-'+storage.size});
}
const input=(id='one')=>({projectId:'project',commandId:id,title:'雨夜',instruction:'先看到手部动作，再给人物反应',sources:[{objectId:'script',revisionId:'exact',start:3,end:40}],selection:{accountId:'main',model:'model',reasoningEffort:'high'},maxCalls:2,expiresAt:null});

test('a double click sends one frozen generation request and a changed caller cannot replace it',async()=>{
  const calls=[];let release;const gate=new Promise(r=>release=r),client=clientFor(async(m,p)=>{calls.push([m,structuredClone(p)]);await gate;return {requestId:p.commandId,status:'running'};}),requests=createProductionGenerationRequests(client),original=input();
  const first=requests.start(original);original.instruction='later change';const second=requests.start(input());release();await Promise.all([first,second]);
  assert.equal(calls.length,1);assert.equal(calls[0][0],'startProductionGeneration');assert.equal(calls[0][1].instruction,input().instruction);assert.equal(requests.pending('project').length,0);
});

test('unknown start is only read until an explicit same-key retry after confirmed absence',async()=>{
  const calls=[];let first=true;const client=clientFor(async(m,p)=>{calls.push([m,structuredClone(p)]);if(m==='startProductionGeneration'){if(first){first=false;throw Object.assign(Error('lost'),{code:'CONNECTION_UNCERTAIN'});}return {requestId:p.commandId,status:'running'};}return {requestId:p.commandId,status:'absent'};}),requests=createProductionGenerationRequests(client);
  await assert.rejects(requests.start(input()));assert.equal(requests.pending('project')[0].input.commandId,'one');
  assert.equal((await requests.reconcile('project','one')).status,'absent');assert.equal(calls.filter(c=>c[0]==='startProductionGeneration').length,1);
  await requests.retryAbsent('project','one');const starts=calls.filter(c=>c[0]==='startProductionGeneration');assert.equal(starts.length,2);assert.deepEqual(starts[0][1],starts[1][1]);
});

test('failed reconciliation never resends or invents another command',async()=>{
  const calls=[],client=clientFor(async(m,p)=>{calls.push([m,p.commandId]);throw Object.assign(Error('offline'),{code:'CONNECTION_UNCERTAIN'});}),requests=createProductionGenerationRequests(client);
  await assert.rejects(requests.start(input()));await assert.rejects(requests.reconcile('project','one'));await assert.rejects(requests.retryAbsent('project','one'));
  assert.deepEqual(calls.map(x=>x[0]),['startProductionGeneration','readProductionGeneration','readProductionGeneration']);assert.equal(requests.pending('project')[0].input.commandId,'one');
});

test('accepted completion clears only its own uncertain request in shared member storage',async()=>{
  const storage=new Map(),a=createProductionGenerationRequests(clientFor(async(m,p)=>{if(m==='startProductionGeneration')throw Object.assign(Error(),{code:'CONNECTION_UNCERTAIN'});return {requestId:p.commandId,status:'complete',result:{handoffId:'h',version:1}};},storage)),b=createProductionGenerationRequests(clientFor(async()=>{throw Object.assign(Error(),{code:'CONNECTION_UNCERTAIN'});},storage));
  await assert.rejects(a.start(input('a')));await assert.rejects(b.start(input('b')));await a.read('project','a');assert.deepEqual(b.pending('project').map(x=>x.input.commandId),['b']);
});

test('a lost stop is replayed by its own key and another tab cannot erase it',async()=>{
  const storage=new Map(),calls=[];let loseB=true;
  const invoke=async(m,p)=>{calls.push([m,structuredClone(p)]);if(m==='readProductionGeneration')return {requestId:p.commandId,status:'running'};if(m==='takeoverProductionGeneration'){if(p.requestId==='b'&&loseB){loseB=false;throw Object.assign(Error(),{code:'CONNECTION_UNCERTAIN'});}return {requestId:p.requestId,status:'stopped'};}throw Error('must not start a model');};
  const a=createProductionGenerationRequests(clientFor(invoke,storage)),b=createProductionGenerationRequests(clientFor(invoke,storage));await assert.rejects(b.stop('project','b','保留现有结果'));await a.stop('project','a','停止A');await b.reconcile('project','b');
  const stops=calls.filter(c=>c[0]==='takeoverProductionGeneration');assert.equal(stops.length,3);assert.deepEqual(stops[0][1],stops[2][1]);assert.equal(stops[2][1].requestId,'b');assert.equal(a.pendingStop('project','a'),null);assert.equal(b.pendingStop('project','b'),null);
});

test('confirmed absent requests stop locally without sending durable cancellation',async()=>{
  const calls=[],client=clientFor(async(m,p)=>{calls.push(m);if(m==='startProductionGeneration')throw Object.assign(Error(),{code:'CONNECTION_UNCERTAIN'});return {requestId:p.commandId,status:'absent'};}),r=createProductionGenerationRequests(client);
  await assert.rejects(r.start(input()));const result=await r.stop('project','one','停止');assert.equal(result.status,'absent');assert.equal(r.pending('project').length,0);assert.deepEqual(calls,['startProductionGeneration','readProductionGeneration']);
});

test('forgetting an unsent request is read-only even if it was accepted after the dialog was drawn',async()=>{
  const calls=[],storage=new Map();let accepted=false;const client=clientFor(async(m,p)=>{calls.push(m);if(m==='startProductionGeneration')throw Object.assign(Error(),{code:'CONNECTION_UNCERTAIN'});return {requestId:p.commandId,status:accepted?'running':'absent',result:null};},storage),requests=createProductionGenerationRequests(client);
  await assert.rejects(requests.start(input('absent')));await requests.forgetAbsent('project','absent');assert.equal(requests.pending('project').length,0);
  await assert.rejects(requests.start(input('accepted')));accepted=true;const result=await requests.forgetAbsent('project','accepted');assert.equal(result.status,'running');assert.deepEqual(calls,['startProductionGeneration','readProductionGeneration','startProductionGeneration','readProductionGeneration']);
});

test('revoking generation permissions still permits authorized stopping and harmless local forgetting',()=>{
  const restricted=['read','controlAgent'];assert.equal(generationActionAllowed(restricted,'stop'),true);assert.equal(generationActionAllowed(['read'],'stop'),false);for(const action of ['retry','recover'])assert.equal(generationActionAllowed(restricted,action),false);assert.equal(generationActionAllowed(['read'],'forget'),true);assert.equal(generationActionAllowed(['edit','createWriting','controlAgent','executeAgent'],'retry'),true);
});

test('newest accepted generation and unaccepted local intent remain first without mutating server order',()=>{
  const old={requestId:'old',status:'complete'},newest={requestId:'new',status:'blocked',reason:'已用完次数'},server=[old,newest],pending=[{requestId:'unaccepted',status:'unknown'}],before=structuredClone(server);
  assert.deepEqual(productionGenerationRows(pending,server).map(r=>r.requestId),['unaccepted','new','old']);assert.deepEqual(productionGenerationRows([{requestId:'new',status:'unknown'}],server).map(r=>r.status),['blocked','complete']);assert.deepEqual(server,before);
});

test('record updates move the existing newest card to the front and leave stable card order untouched',()=>{
  const empty={id:'empty'},old={id:'old'},newest={id:'new'};let moves=0;const list={children:[empty,old,newest],insertBefore(node,anchor){moves++;this.children=this.children.filter(n=>n!==node);this.children.splice(anchor?this.children.indexOf(anchor):this.children.length,0,node);}};
  orderGenerationCards(list,[empty,newest,old]);assert.deepEqual(list.children,[empty,newest,old]);assert.equal(moves,1);orderGenerationCards(list,[empty,newest,old]);assert.equal(moves,1);
});

test('a list refresh publishes one complete newest-first view instead of incrementally rebuilding old records',async()=>{
  let state=[{requestId:'old',status:'complete',result:{handoffId:'old-plan',version:1}}];const views=[],w={projectId:'project'};
  const manager=createStudioProductionGeneration({client:clientFor(async()=>structuredClone(state)),notify:()=>{},active:()=>true,baseline:()=>({active:true,dirty:true}),onChange:()=>views.push(manager.rows(w).map(r=>r.requestId)),onResult:()=>false});
  try{await manager.mount(w);views.length=0;state.push({requestId:'new',status:'blocked',reason:'本次额度已用完',result:null});await manager.mount(w);assert.deepEqual(views,[['new','old']]);views.length=0;await manager.mount(w);assert.deepEqual(views,[['new','old']]);}finally{manager.unmount();}
});

test('completion can only replace the untouched active editing baseline',()=>{
  const baseline={projectId:'p',mount:4,serial:8,handoffId:'h',version:1},current={...baseline,dirty:false,pending:false,active:true};assert.equal(generationCanInstall(baseline,current),true);
  for(const change of [{projectId:'another'},{mount:5},{serial:9},{handoffId:'other'},{version:2},{dirty:true},{pending:true},{active:false}])assert.equal(generationCanInstall(baseline,{...current,...change}),false);
  assert.equal(generationCanInstall(null,current),false);
});

test('explicitly opening a generated result still protects edits made while the exact version loads',()=>{
  const approved={projectId:'p',mount:4,serial:8,handoffId:'h',version:1,dirty:true,pending:false,active:true};
  assert.equal(generationCanInstall(approved,approved,{discardConfirmed:true}),true);
  assert.equal(generationCanInstall(approved,{...approved,serial:9},{discardConfirmed:true}),false);
  assert.equal(generationCanInstall(approved,{...approved,pending:true},{discardConfirmed:true}),false);
});

test('normal generation messages never expose internal statuses or error codes',()=>{
  assert.equal(generationStatusText('running'),'正在生成镜头与声音');assert.match(generationStatusText('unknown'),/核对/);assert.doesNotMatch(generationStatusText('INTERNAL_ENUM'),/INTERNAL/);assert.doesNotMatch(generationErrorText({code:'SECRET_INTERNAL_CODE'}),/SECRET|CODE/);assert.match(generationErrorText({code:'ACTION_NOT_ALLOWED'}),/权限/);
  assert.equal(generationStatusText('needed'),'尚未生成，等待继续');
});

test('observed allowance exhaustion replaces stale running feedback once without changing editing state',async()=>{
  let state=[{requestId:'one',status:'running',result:null}],notices=[];const w={projectId:'project'},editing={serial:3,text:'尚未保存的人工修改'};
  const manager=createStudioProductionGeneration({client:clientFor(async()=>structuredClone(state)),notify:(text,bad)=>notices.push({text,bad}),active:()=>true,baseline:()=>({...editing,projectId:'project',active:true,dirty:true}),onChange:()=>{},onResult:()=>{throw Error('must not open or replace editing');}});
  try{await manager.mount(w);assert.deepEqual(notices,[]);state=[{requestId:'one',status:'blocked',reason:'本次共享调用次数已用完，另一集仍待处理。',result:null}];await manager.mount(w);assert.equal(notices.length,1);assert.match(notices[0].text,/已暂停/);assert.match(notices[0].text,/调用次数已用完/);assert.doesNotMatch(notices[0].text,/正在生成|会自动保存/);assert.equal(notices[0].bad,true);await manager.mount(w);assert.equal(notices.length,1);assert.deepEqual(editing,{serial:3,text:'尚未保存的人工修改'});}finally{manager.unmount();}
});

test('watched stopped and completed requests update feedback while historic terminal rows stay quiet',async()=>{
  let state=[{requestId:'historic',status:'complete',result:{handoffId:'old',version:1}},{requestId:'one',status:'running',result:null}],notices=[];
  const manager=createStudioProductionGeneration({client:clientFor(async()=>structuredClone(state)),notify:text=>notices.push(text),active:()=>true,baseline:()=>({active:true,dirty:true}),onChange:()=>{},onResult:()=>{throw Error('must retain current editing');}}),w={projectId:'project'};
  try{await manager.mount(w);assert.deepEqual(notices,[]);state[1]={requestId:'one',status:'stopped',result:null};await manager.mount(w);assert.equal(notices.length,1);assert.match(notices[0],/已停止/);state.push({requestId:'two',status:'running',result:null});await manager.mount(w);state[2]={requestId:'two',status:'complete',result:{handoffId:'new',version:1}};await manager.mount(w);assert.equal(notices.length,2);assert.match(notices[1],/已保存/);assert.match(notices[1],/生成记录/);await manager.mount(w);assert.equal(notices.length,2);}finally{manager.unmount();}
});

test('a malformed or unrelated response cannot release the original frozen request',async()=>{
  const client=clientFor(async(m,p)=>m==='startProductionGeneration'?{requestId:p.commandId,status:'unexpected'}:{requestId:'another',status:'complete'}),r=createProductionGenerationRequests(client);
  await assert.rejects(r.start(input()));await assert.rejects(r.read('project','one'));assert.equal(r.pending('project')[0].input.commandId,'one');
});

test('all generation operations use the original versioned studio application transport',async()=>{
  const sent=[],adapter=createStudioAdapter({fetchImpl:async(path,options)=>{sent.push({path,body:JSON.parse(options.body)});return {json:async()=>({ok:true,result:{read:true}})};}});
  for(const method of ['startProductionGeneration','readProductionGeneration','listProductionGenerations','recoverProductionGeneration','takeoverProductionGeneration','readProductionGenerationConfiguration'])await adapter.action(method,{projectId:'project'});
  assert.equal(sent.length,6);assert.ok(sent.every(x=>x.path==='/api/v1'&&x.body.version==='workbench/writing/v1'&&x.body.input.projectId==='project'));assert.deepEqual(sent.map(x=>x.body.method),['startProductionGeneration','readProductionGeneration','listProductionGenerations','recoverProductionGeneration','takeoverProductionGeneration','readProductionGenerationConfiguration']);
});

test('generation reads stop on a blocked result and resume only with an active job',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  let reads=0,status='running';
  const w={projectId:'project'};
  const manager=createStudioProductionGeneration({
    client:clientFor(async()=>{reads++;return [{requestId:'one',status,result:null}];}),
    notify:()=>{},active:()=>true,baseline:()=>({active:true,dirty:true}),onChange:()=>{},onResult:()=>false
  });
  const tick=async ms=>{t.mock.timers.tick(ms);await new Promise(resolve=>setImmediate(resolve));};
  try{
    await manager.mount(w);assert.equal(reads,1);
    status='blocked';await tick(1800);assert.equal(reads,2);
    await tick(30000);assert.equal(reads,2);
    status='preparing';await manager.mount(w);await tick(1800);assert.equal(reads,4);
    manager.unmount();await tick(30000);assert.equal(reads,4);
  }finally{manager.unmount();}
});
