import {createMediaRuntime} from '../src/media-runtime.mjs';
import {syntheticPNG} from '../src/image-codec.mjs';
import {syntheticVideo} from '../src/video-codec.mjs';
import {qwenTransport,qwenFixtureWav} from './qwen-speech-fixture.mjs';
export function dialogue(seconds){
  const sample=qwenFixtureWav(),bytes=Buffer.alloc(44+seconds*44100);
  sample.copy(bytes,0,0,44);bytes.writeUInt32LE(bytes.length-8,4);bytes.writeUInt32LE(bytes.length-44,40);
  bytes.fill(sample.subarray(44),44);
  return bytes;
}
const reply=value=>({status:200,bytes:Buffer.from(JSON.stringify(value))});
const remotePNG=syntheticPNG(1024,1024,31);
let video;
export function providers({pending=false,footage,speechBytes,intervalMs=35,serviceRegistry,still}={}){
  const records=['openai','bailian'].map(provider=>({id:provider,name:provider,revision:1,enabled:true,hasSecret:true,
    provider,workspaceId:'synthetic-space',region:'beijing'}));
  const registry=serviceRegistry??{read:()=>({services:records,defaults:{}}),resolve:({serviceId})=>({
    service:records.find(r=>r.id===serviceId),getApiKey:()=> 'synthetic-offline'
  })};
  const submissions=[],queries=[],speech=qwenTransport({bytes:speechBytes}),urls={
    image:'https://dashscope-result.oss-cn-beijing.aliyuncs.com/output.png',
    video:'https://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/result.mp4'
  };
  let unresolved=pending;
  const transports={
    async openai({url,body}){
      submissions.push({url,body});
      const png=still?still(submissions.length-1):syntheticPNG(1024,1024,31+submissions.length);
      return {status:200,remoteId:'test-'+submissions.length,body:JSON.stringify({data:[{b64_json:png.toString('base64')}]})};
    },
    async bailian(r){
      const {url,body}=r;
      if(url===urls.image)return {status:200,bytes:remotePNG};
      if(url===urls.video){
        if(footage)return {status:200,bytes:typeof footage==='function'?footage():footage};
        video??=syntheticVideo({width:640,height:480,fps:30,frameCount:150});
        return {status:200,bytes:video};
      }
      if(url.includes('synthetic.wav'))return speech(r);
      if(url.includes('/tasks/')){
        const task=url.split('/').at(-1);queries.push(task);
        const result=task.startsWith('image')?{choices:[{finish_reason:'stop',message:{role:'assistant',content:[{type:'image',image:urls.image}]}}]}:{video_url:urls.video};
        const keep=unresolved;unresolved=false;
        return reply({request_id:'req-'+queries.length,output:{task_id:task,task_status:keep?'RUNNING':'SUCCEEDED',...result}});
      }
      submissions.push({url,body});
      if(url.endsWith('SpeechSynthesizer')){
        const data=JSON.parse((await speech(r)).bytes.toString('utf8'));
        data.request_id+='-'+submissions.length;
        data.output.audio.id+='-'+submissions.length;
        return reply(data);
      }
      const type=url.endsWith('video-synthesis')?'video':'image';
      return reply({request_id:'request-'+submissions.length,output:{task_id:type+'-'+submissions.length,task_status:'PENDING'}});
    }
  };
  function runtime(){
    const delegate=createMediaRuntime({registry,transports});
    return {forActor:actorId=>{
      const r=delegate.forActor(actorId);
      return {...r,queryPolicy:(...args)=>({...r.queryPolicy(...args),intervalMs,maxQueries:4})};
    }};
  }
  return {runtime,submissions,queries};
}
