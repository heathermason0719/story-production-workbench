import test from 'node:test';
import assert from 'node:assert/strict';
import { writingFixture } from './writing-fixture.mjs';
import { contextSources } from '../src/candidates.mjs';
import { newId } from '../src/core.mjs';

test('empty target first delegation uses a persistent contract and human idea, never a fake baseline or relaxed redelegation',t=>{
  const s=writingFixture(t),before=s.query('branchObject',{branchId:s.branch,objectId:s.documentId});
  assert.equal(before.head,null);assert.equal(s.effective().reason.kind,'contract');
  assert.throws(()=>s.control('setUserOverride',{text:'不能以空起点重新委派',scope:{branchId:s.branch,documentIds:[s.documentId],responsibility:'writing'},mode:'delegate',rule:s.rule,expiresAt:null,supersedes:[],startRevisionId:null}),/REDELEGATION_START_REQUIRED/);
  const tools=s.core.agentTools(s.binding,s.policy),context=tools.call({tool:'readContext',arguments:{}});
  assert.equal(context.snapshotId,s.binding.snapshotId);
  const sources=contextSources(s.query('contextSnapshot',{snapshotId:s.binding.snapshotId}));
  assert.deepEqual(sources,[{projectId:s.projectId,documentId:s.intent,revisionId:s.idea.revisionId}]);
  const result=tools.call({tool:'submitCandidate',arguments:{requestId:newId(),output:{schema:'text/v1',text:'离线协议测试正文（不是真实创作证据）'},sources}});
  const revision=s.query('revision',{revisionId:result.revisionId});
  assert.equal(result.status,'accepted');assert.deepEqual(revision.parentRevisionIds,[]);
  assert.deepEqual(revision.author,{kind:'tool',toolId:'codex-writer'});
  assert.equal(revision.inputs[0].revisionId,s.idea.revisionId);
  assert.equal(s.query('branchObject',{branchId:s.branch,objectId:s.documentId}).selection,null);
});

test('MCP transport exposes only bound writing capabilities and rejects forged authority',async t=>{
  const {startCreatorBridge}=await import('../src/creator-bridge.mjs');
  const s=writingFixture(t),tools=s.core.agentTools(s.binding,s.policy);
  const bridge=await startCreatorBridge({call:raw=>tools.call(raw)});t.after(()=>bridge.close());
  let sequence=0;
  const rpc=async(method,params={},headers={})=>{
    const r=await fetch(bridge.url,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+bridge.secret,...headers},body:JSON.stringify({jsonrpc:'2.0',id:++sequence,method,params})});
    return {status:r.status,body:await r.json()};
  };
  assert.equal((await rpc('initialize',{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'synthetic-client',version:'1'}})).body.result.protocolVersion,'2025-03-26');
  const listed=await rpc('tools/list');assert.deepEqual(listed.body.result.tools.map(t=>t.name),['read_context','submit_candidate','candidate_result','status']);
  assert.equal((await rpc('tools/call',{name:'read_context',arguments:{}})).body.result.isError,false);
  const denied=await rpc('tools/call',{name:'approveRevision',arguments:{}});assert.equal(denied.body.result.isError,true);
  assert.match(denied.body.result.content[0].text,/TOOL_NOT_ALLOWED/);
  assert.equal((await rpc('tools/call',{name:'read_context',arguments:{actorId:s.members[0].actorId}})).body.result.isError,true);
  assert.equal((await rpc('tools/list',{}, {Authorization:'Bearer wrong'})).status,401);
  assert.equal((await rpc('tools/list',{}, {Origin:'https://untrusted.example'})).status,403);
  for(const params of [null,[],true,'bad']){
    assert.equal((await rpc('initialize',params)).status,400);
    assert.equal((await rpc('ping')).body.result.constructor,Object);
  }
});
