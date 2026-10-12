import test from 'node:test';
import assert from 'node:assert/strict';
import { CodexProtocol } from '../src/codex-protocol.mjs';
import { readFileSync } from 'node:fs';

test('recorded real successful turn is not an auth failure because stderr timestamp contains 401',()=>{
  const recorded=JSON.parse(readFileSync(new URL('../docs/evidence/p2e/real-development-5.json',import.meta.url))).observed;
  const p=new CodexProtocol();for(const e of recorded.events)p.push(Buffer.from(JSON.stringify(e)+'\n'));
  const r=p.finish(recorded);assert.equal(r.status,'succeeded');assert.equal(r.sessionId,recorded.sessionId);assert.deepEqual(r.output,recorded.output);
});

test('Codex JSONL accepts split UTF8 chunks and binds final schema usage session',()=>{
  const parser=new CodexProtocol();
  const bytes=Buffer.from([
    {type:'thread.started',thread_id:'synthetic-session'},
    {type:'turn.started'},
    {type:'item.completed',item:{id:'item_1',type:'agent_message',text:JSON.stringify({schema:'text/v1',text:'合成正文'})}},
    {type:'turn.completed',usage:{input_tokens:123,cached_input_tokens:100,output_tokens:12,reasoning_output_tokens:0}}
  ].map(JSON.stringify).join('\n')+'\n');
  for(let i=0;i<bytes.length;i+=3)parser.push(bytes.subarray(i,i+3));
  const r=parser.finish({exitCode:0,signal:null});assert.equal(r.status,'succeeded');assert.equal(r.output.text,'合成正文');
  assert.equal(r.sessionId,'synthetic-session');assert.deepEqual(r.usage,{inputTokens:123,cachedInputTokens:100,outputTokens:12});
});
test('Codex malformed missing final unsupported events auth and rate errors remain diagnostics',()=>{
  const cases=[
    ['{bad}\n','BAD_JSONL'],
    [JSON.stringify({type:'turn.completed'})+'\n','EMPTY_FINAL_OUTPUT'],
    [JSON.stringify({type:'item.completed',item:{type:'agent_message',text:'{"schema":"unknown","text":"bad"}'}})+'\n','BAD_OUTPUT_SCHEMA'],
    [JSON.stringify({type:'error',message:'401 unauthorized'})+'\n','AUTHENTICATION_FAILED'],
    [JSON.stringify({type:'turn.failed',error:{message:'429 rate limit'}})+'\n','RATE_LIMITED']
  ];
  for(const [wire,code]of cases){const p=new CodexProtocol();p.push(Buffer.from(wire));assert.equal(p.finish({exitCode:1,signal:null}).diagnostic,code);}
  const p=new CodexProtocol();p.push(Buffer.from('{"type":"future.event","value":1}\n'));const r=p.finish({exitCode:null,signal:'SIGKILL'});
  assert.ok(r.diagnostics.some(d=>d.code==='UNKNOWN_EVENT'));assert.equal(r.status,'unknown');assert.equal(r.usage,null);
});
test('Codex exit zero cannot succeed with empty final or missing turn completion',()=>{
  const p=new CodexProtocol();p.push(Buffer.from(JSON.stringify({type:'item.completed',item:{type:'agent_message',text:'{"schema":"text/v1","text":""}'}})+'\n'));
  assert.equal(p.finish({exitCode:0,signal:null}).status,'failed');
  const interrupted=new CodexProtocol();interrupted.push(Buffer.from(JSON.stringify({type:'item.completed',item:{type:'agent_message',text:'{"schema":"text/v1","text":"合成"}'}})+'\n'));
  assert.equal(interrupted.finish({exitCode:null,signal:'SIGTERM'}).status,'unknown');
});
