import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {canonical,hash} from '../src/contracts.mjs';
import {validateCreationOperation,realizeCreationText,creationTextContract,creationCandidateOutput,validateCreationCandidateOutput} from '../src/creation-text.mjs';

const original='# 雨夜\r\n\r\n甲😀说：“别走。”  \r\n\r\n> 旧声：别走。\r\n\r\n甲😀说：“别走。”\r\n\r\n尾声 e\u0301\t  \r\n';
const expected='# 雨夜\r\n\r\n甲😀说：“别走。”  \r\n\r\n> 旧声：别走。\r\n\r\n  甲😀停下。\n\n**等天亮。**  \r\n\r\n尾声 e\u0301\t  \r\n';
const operation={schema:'story-rewrite/v1',kind:'rewrite',sourceId:'basis',range:{start:35,length:9,quote:'甲😀说：“别走。”'}};
const raw=replacement=>({schema:'text/v1',text:JSON.stringify({schema:'story-rewrite-result/v1',replacement})});
function fixture(body=original){
 const source={targetId:'basis',objectId:'document',revisionId:'frozen-revision',contentHash:hash(canonical({schema:'text/v1',text:body}))};
 const material={status:'included',source:{documentId:source.objectId,revisionId:source.revisionId,contentHash:source.contentHash,documentName:'雨夜'},representation:{type:'full'},text:body,textHash:hash(body)};
 return {source,snapshot:{materials:[material]},environment:{source:id=>id==='basis'?source:null}};
}

test('rewrite replaces only the selected repeated Unicode phrase and preserves surrounding Markdown bytes',()=>{
 const f=fixture(),input=raw('  甲😀停下。\n\n**等天亮。**  '),before=structuredClone({input,snapshot:f.snapshot,operation});
 const value=realizeCreationText(operation,input,f.snapshot,f.environment);
 assert.deepEqual(value.output,{schema:'text/v1',text:expected});
 assert.deepEqual(Buffer.from(value.output.text.slice(0,36)),Buffer.from('# 雨夜\r\n\r\n甲😀说：“别走。”  \r\n\r\n> 旧声：别走。\r\n\r\n'));
 assert.deepEqual(Buffer.from(value.output.text.slice(-14)),Buffer.from('\r\n\r\n尾声 e\u0301\t  \r\n'));
 assert.deepEqual(value.result,{schema:'story-rewrite-result/v1',replacement:'  甲😀停下。\n\n**等天亮。**  '});
 assert.deepEqual({input,snapshot:f.snapshot,operation},before);
});

test('rewrite permits exact whitespace selections and empty replacement without normalizing the remaining body',()=>{
 const f=fixture('甲\r\n\r\n😀尾  '),op={...operation,range:{start:1,length:4,quote:'\r\n\r\n'}};
 assert.equal(realizeCreationText(op,raw(''),f.snapshot,f.environment).output.text,'甲😀尾  ');
 const whole={...operation,range:{start:0,length:9,quote:'甲\r\n\r\n😀尾  '}};
 assert.equal(realizeCreationText(whole,raw('  新稿\n'),f.snapshot,f.environment).output.text,'  新稿\n');
 for(const replacement of ['', ' \r\n\t '])assert.throws(()=>realizeCreationText(whole,raw(replacement),f.snapshot,f.environment),/INVALID_CREATION_TEXT/);
});

test('rewrite operation validates exact fields and Unicode coordinate shape before execution',()=>{
 assert.doesNotThrow(()=>validateCreationOperation(operation));
 const invalid=[null,{...operation,schema:'story-rewrite/v2'},{...operation,kind:'repair'},{...operation,checkId:'check'},{...operation,sourceId:''},{...operation,range:null}];
 for(const change of [{start:-1},{start:1.5},{start:Number.MAX_SAFE_INTEGER+1},{length:0},{length:1.5},{length:10},{quote:null},{quote:'甲😀说：“别走。'},{start:undefined},{extra:true}])invalid.push({...operation,range:{...operation.range,...change}});
 for(const value of invalid)assert.throws(()=>validateCreationOperation(value),error=>error.code==='INVALID_CREATION_OPERATION');
 const missing=structuredClone(operation);delete missing.range.quote;
 assert.throws(()=>validateCreationOperation(missing),error=>error.code==='INVALID_CREATION_OPERATION');
});

test('rewrite rejects a shifted or wrong exact quote instead of searching repeated text',()=>{
 const f=fixture();
 for(const range of [{...operation.range,start:34},{...operation.range,start:36},{...operation.range,start:100},{...operation.range,quote:'乙😀说：“别走。”'}]){
  assert.throws(()=>realizeCreationText({...operation,range},raw('新句'),f.snapshot,f.environment),error=>error.code==='CREATION_SPAN_MISMATCH');
 }
});

test('rewrite requires the actual full frozen source including its content hash',()=>{
 const mutations=[
  m=>m.status='omitted',
  m=>m.representation={type:'excerpt',start:0,length:Array.from(original).length},
  m=>m.representation={type:'summary'},
  m=>m.source.documentId='another-document',
  m=>m.source.revisionId='newer-revision',
  m=>m.source.contentHash='0'.repeat(64),
  m=>m.text=m.text.replace('雨夜','晴天'),
 ];
 for(const mutate of mutations){
  const f=fixture();mutate(f.snapshot.materials[0]);
  assert.throws(()=>realizeCreationText(operation,raw('新句'),f.snapshot,f.environment),/CREATION_REWRITE_(FULL_SOURCE_REQUIRED|SOURCE_MISMATCH)/);
 }
 const f=fixture();f.snapshot.materials=[];
 assert.throws(()=>realizeCreationText(operation,raw('新句'),f.snapshot,f.environment),/CREATION_REWRITE_FULL_SOURCE_REQUIRED/);
 assert.throws(()=>realizeCreationText(operation,raw('新句'),fixture().snapshot,{source:()=>null}),/CREATION_BINDING_NOT_AUTHORIZED/);
});

test('rewrite accepts only the replacement result schema and rejects unexpected fields or malformed output',()=>{
 const f=fixture(),invalid=[null,[],{}, {schema:'story-rewrite-result/v2',replacement:'新句'}, {schema:'story-rewrite-result/v1',replacement:3}, {schema:'story-rewrite-result/v1',replacement:'新句',text:'整篇'}, {schema:'story-rewrite-result/v1',replacement:'新句',range:operation.range}];
 for(const result of invalid)assert.throws(()=>realizeCreationText(operation,{schema:'text/v1',text:JSON.stringify(result)},f.snapshot,f.environment),/INVALID_CREATION_TEXT/);
 for(const input of [{...raw('新句'),extra:true},{schema:'other',text:raw('新句').text},{schema:'text/v1',text:'not JSON'}])assert.throws(()=>realizeCreationText(operation,input,f.snapshot,f.environment),/INVALID_CREATION_TEXT/);
});

test('rewrite enforces the original text byte ceiling on the final body, including unchanged source bytes',()=>{
 const f=fixture('甲'+'a'.repeat(512*1024-3)),op={...operation,range:{start:0,length:1,quote:'甲'}};
 assert.equal(Buffer.byteLength(realizeCreationText(op,raw('乙'),f.snapshot,f.environment).output.text),512*1024);
 assert.throws(()=>realizeCreationText(op,raw('乙。'),f.snapshot,f.environment),/INVALID_CREATION_TEXT/);
 assert.throws(()=>realizeCreationText(op,raw('a'.repeat(512*1024+1)),f.snapshot,f.environment),/INVALID_CREATION_TEXT/);
});

test('creation contract carries the exact rewrite range through the generic operation field',()=>{
 const f=fixture(),contract=creationTextContract(operation,f.source);
 assert.deepEqual(contract.operation,{schema:'story-rewrite/v1',kind:'rewrite',sourceId:'basis',range:{start:35,length:9,quote:'甲😀说：“别走。”'}});
 assert.deepEqual(contract.source,f.source);
 assert.match(contract.instruction,/story-rewrite-result\/v1/);
 assert.match(contract.instruction,/replacement/);
 assert.match(contract.instruction,/Unicode/);
});

test('Candidate v2 reconstruction remains pinned to the original binding after a newer revision and plan exist',t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec('CREATE TABLE creation_plan_versions(id TEXT PRIMARY KEY,payload TEXT NOT NULL); CREATE TABLE creation_plan_bindings(id TEXT PRIMARY KEY,payload TEXT NOT NULL); CREATE TABLE agent_candidates(id TEXT PRIMARY KEY,payload TEXT NOT NULL);');
 const f=fixture(),next=fixture(original.replace('雨夜','晴天'));next.source.revisionId='newer-revision';next.snapshot.materials[0].source.revisionId='newer-revision';
 const rows={creation_plan_versions:[{id:'original-plan',payload:canonical({targets:[{id:'rewrite',operation}]})},{id:'newer-plan',payload:canonical({targets:[{id:'rewrite',operation:{...operation,range:{start:8,length:9,quote:'甲😀说：“别走。”'}}}]})}],creation_plan_bindings:[{id:'frozen-binding',payload:canonical(f.source)},{id:'newer-binding',payload:canonical(next.source)}],agent_candidates:[]};
 for(const [table,records]of Object.entries(rows))for(const record of records)db.prepare(`INSERT INTO ${table} VALUES (?,?)`).run(record.id,record.payload);
 f.snapshot.request={schema:'context-request/v3',creation:{planVersionId:'original-plan',targetId:'rewrite',bindingIds:['frozen-binding']}};
 f.snapshot.materials.unshift(next.snapshot.materials[0]);
 const input={schema:'text/v1',text:'\n {"schema":"story-rewrite-result/v1","replacement":"  甲😀停下。\\n\\n**等天亮。**  "} \n'},before=structuredClone(input),realized=creationCandidateOutput(db,f.snapshot,input);
 assert.equal(realized.output.text,expected);
 const candidate={schema:'agent-candidate/v2',output:input,revisionOutput:realized.output,revisionOutputHash:hash(canonical(realized.output)),creationResult:realized.result};
 assert.doesNotThrow(()=>validateCreationCandidateOutput(rows,f.snapshot,candidate));
 assert.deepEqual(input,before);
 for(const mutate of [c=>c.revisionOutput.text+='外部改写',c=>c.creationResult.replacement='另一个返回',c=>c.revisionOutputHash='0'.repeat(64)]){
  const bad=structuredClone(candidate);mutate(bad);
  assert.throws(()=>validateCreationCandidateOutput(rows,f.snapshot,bad),/CREATION_CANDIDATE_RELATION_MISMATCH/);
 }
 const missing=structuredClone(f.snapshot);missing.request.creation.bindingIds=['newer-binding'];
 assert.throws(()=>validateCreationCandidateOutput(rows,missing,candidate),/CREATION_CANDIDATE_RELATION_MISMATCH/);
});
