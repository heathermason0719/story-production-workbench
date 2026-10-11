import test from 'node:test';
import assert from 'node:assert/strict';
import { bailianWanAdapter } from '../src/bailian-wan-adapter.mjs';
import { bailianEvent,wanConfig } from '../src/bailian-contract.mjs';
import { syntheticVideo } from '../src/video-codec.mjs';
const workspaceId='ws-bbvmt4369h4054cj';
const good='https://dashscope-a717.oss-accelerate.aliyuncs.com/result.mp4?signature=synthetic-private';
for(const url of [good,'https://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/x',
 'https://other.oss-accelerate.aliyuncs.com/x','https://dashscope-a717.oss-accelerate.aliyuncs.com.evil.test/x','https://sub.dashscope-a717.oss-accelerate.aliyuncs.com/x','https://dashscope-a717.oss-accelerate.aliyuncs.com@evil.test/x','https://user@dashscope-a717.oss-accelerate.aliyuncs.com/x','https://dashscope-a717.oss-accelerate.aliyuncs.com:444/x','http://dashscope-a717.oss-accelerate.aliyuncs.com/x','https://127.0.0.1/x','https://dashscope-a717.oss-accelerate.aliyuncs.com./x'])test('Wan artifact host boundary '+url.replace(/\?.*/,''),async()=>{
 const allowed=[good,'https://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/x'].includes(url),events=[],calls=[],artifacts=[];
 const adapter=bailianWanAdapter({workspaceId,getApiKey:()=> 'test-key-never-to-oss',onArtifact:a=>artifacts.push(a),transport:async r=>{calls.push(r);if(calls.length===1)return {status:200,bytes:Buffer.from(JSON.stringify({output:{task_id:'old-task',task_status:'SUCCEEDED',video_url:url}}))};assert.deepEqual(r.headers,{});assert.equal(r.method,'GET');return {status:200,bytes:syntheticVideo()};}});
 const r=await adapter.query({requestId:'synthetic-request',media:{requestHash:'0'.repeat(64),request:{config:wanConfig(workspaceId)}},events:[{payload:{event:bailianEvent({bailian:{path:'wan',stage:'submitted',taskId:'old-task'}})}}],onEvent:e=>events.push(e)});
 assert.equal(calls.length,allowed?2:1);assert.equal(r.status,allowed?'succeeded':'unknown');assert.equal(artifacts.length,allowed?1:0);assert.ok(!JSON.stringify(events).includes('signature='));assert.ok(!JSON.stringify(events).includes('test-key'));
});
test('allowed OSS redirect is not treated as downloaded media',async()=>{let calls=0;const adapter=bailianWanAdapter({workspaceId,getApiKey:()=> 'synthetic',transport:async()=>++calls===1?{status:200,bytes:Buffer.from(JSON.stringify({output:{task_id:'t',task_status:'SUCCEEDED',video_url:good}}))}:{status:302,bytes:Buffer.alloc(0)}});const r=await adapter.query({media:{request:{config:wanConfig(workspaceId)}},events:[{payload:{event:bailianEvent({bailian:{path:'wan',stage:'submitted',taskId:'t'}})}}]});assert.equal(calls,2);assert.equal(r.status,'unknown');});
