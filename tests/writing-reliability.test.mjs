import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {writingFixture} from './writing-fixture.mjs';
import {controlledCreator} from '../src/controlled-creator.mjs';
import {startCreatorBridge} from '../src/creator-bridge.mjs';

function start(s,policy=s.policy){
  const host=s.core.controlledExecutionHost(policy),run=host.execute(s.command('createExecutionRun',{responsibility:'writing',binding:s.binding,maxIterations:1,maxAttempts:1}));
  const workerId='reliable-writer',a=host.execute(s.command('claimExecutionWork',{workId:run.workId,workerId,leaseMs:60000}));
  host.submit(s.command('admitControlledSubmission',{attemptId:a.attemptId,workerId}),a.leaseKey,()=>({processId:process.pid}));
  const binding={projectId:s.projectId,policy,runId:run.runId,attemptId:a.attemptId,leaseKey:a.leaseKey,workerId,provenance:{executorId:'codex-cli',adapterVersion:'mcp-1',cliVersion:'0.160.1',model:'gpt-6-astra',sessionId:'synthetic-reliability'}};
  return {run,a,binding,port:controlledCreator({...binding,core:s.core})};
}
async function submission(port,text='合成故障验证，非真实创作'){
  const c=await port.call({tool:'readContext',arguments:{}});return {tool:'submitCandidate',arguments:{requestId:c.requestId,output:{schema:'text/v1',text},sources:c.sources}};
}
function child(s,r,request,extra={}){
  const p=spawn(process.execPath,[new URL('./writing-worker.mjs',import.meta.url).pathname],{stdio:['pipe','pipe','pipe'],env:{PATH:process.env.PATH}});p.stdin.end(JSON.stringify({root:s.root,binding:r.binding,request,...extra}));
  let out='',err='';p.stdout.on('data',b=>out+=b);p.stderr.on('data',b=>err+=b);return new Promise(resolve=>p.on('exit',(code,signal)=>resolve({code,signal,...(out?JSON.parse(out):{}),stderr:err})));
}
test('managed first result survives lost process response and eight independent reconnects without new IDs or revisions',async t=>{
  const s=writingFixture(t),r=start(s),p=await submission(r.port);
  assert.equal((await child(s,r,p,{killAfterCommit:true})).signal,'SIGKILL');
  const results=await Promise.all(Array.from({length:8},()=>child(s,r,p)));
  assert.ok(results.every(x=>x.code===0&&x.result.status==='succeeded'),JSON.stringify(results));assert.equal(new Set(results.map(x=>x.result.candidateId)).size,1);
  assert.equal(s.query('revisions',{objectId:s.documentId}).length,1);
  const got=await child(s,r,{tool:'candidateResult',arguments:{}});assert.equal(got.result.candidateId,results[0].result.candidateId);
  assert.equal((await child(s,r,{...p,arguments:{...p.arguments,output:{schema:'text/v1',text:'同键变更'}}})).error,'IDEMPOTENCY_CONFLICT');
});
test('two managed sessions at an empty head preserve the losing original output as a candidate conflict',async t=>{
  const s=writingFixture(t),first=start(s);
  const secondAuth=s.control('authorizeProduction',{...s.current().authorizations[0].payload,text:'第二独立合成授权'});
  const second=start(s,{...s.policy,authorizationId:secondAuth.id});
  const a=await submission(first.port,'合成第一份原文'),b=await submission(second.port,'合成第二份原文');
  const results=await Promise.all([child(s,first,a),child(s,second,b)]);assert.ok(results.every(r=>r.code===0),JSON.stringify(results));
  const candidates=results.map(r=>s.query('agentCandidate',{candidateId:r.result.candidateId}));
  assert.deepEqual(candidates.map(c=>c.status).sort(),['accepted','conflict']);
  assert.equal(s.query('revisions',{objectId:s.documentId}).length,1);
  const conflict=candidates.find(c=>c.status==='conflict');assert.equal(conflict.output.schema,'text/v1');assert.ok(['合成第一份原文','合成第二份原文'].includes(conflict.output.text));
});
for(const table of ['revisions','agent_candidates','execution_deliveries','receipts','events'])test('managed receiver recovers exact observed output after '+table+' failure',async t=>{
  const s=writingFixture(t),r=start(s),p=await submission(r.port),database=join(s.root,s.projectId,'metadata.sqlite');
  const db=new DatabaseSync(database);db.exec(`CREATE TRIGGER writing_fault BEFORE INSERT ON ${table} BEGIN SELECT RAISE(ABORT,'writing receiver failure'); END;`);db.close();
  await assert.rejects(()=>r.port.call(p),/writing receiver failure/);assert.equal(s.query('revisions',{objectId:s.documentId}).length,0);assert.equal(s.query('branchObject',{branchId:s.branch,objectId:s.documentId}).head,null);
  const repair=new DatabaseSync(database);repair.exec('DROP TRIGGER writing_fault');repair.close();
  const next=controlledCreator({...r.binding,core:s.core}),got=await next.call(p);assert.equal(got.status,'succeeded');assert.equal(s.query('revisions',{objectId:s.documentId}).length,1);assert.deepEqual(await next.call(p),got);
});
test('two MCP connections cannot rebind each other and old revoked capability rejects read and lookup',async t=>{
  const a=writingFixture(t),b=writingFixture(t),ar=start(a),br=start(b),ap=await submission(ar.port),bp=await submission(br.port);
  const bridges=await Promise.all([ar,br].map(r=>startCreatorBridge({call:r.port.call})));t.after(()=>Promise.all(bridges.map(b=>b.close())));
  const rpc=async(bridge,name,args,secret=bridge.secret)=>{const response=await fetch(bridge.url,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+secret},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})});return {status:response.status,data:await response.json()};};
  assert.equal((await rpc(bridges[1],'read_context',{},bridges[0].secret)).status,401);
  const wrong=await rpc(bridges[1],'submit_candidate',ap.arguments);assert.match(wrong.data.result.content[0].text,/SUBMISSION_REQUEST_MISMATCH/);
  assert.equal((await rpc(bridges[1],'submit_candidate',bp.arguments)).data.result.isError,false);
  a.control('revokeProductionAuthorization',{authorizationId:a.policy.authorizationId,text:'明确撤销测试'});
  for(const name of ['read_context','candidate_result'])assert.equal((await rpc(bridges[0],name,{})).data.result.isError,true);
  const late=await ar.port.call(ap);assert.equal(late.late,true);assert.equal(a.query('revisions',{objectId:a.documentId}).length,0);
});
