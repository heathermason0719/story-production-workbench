import { avFixture } from './av-fixture.mjs';
import { addAudioFixture } from './audio-fixture.mjs';
import { qwenSpeechConfig,qwenSystemVoiceProfile } from '../src/qwen-speech-contract.mjs';
import { syntheticNonvoice } from './audio-legacy-fixture.mjs';
export const qwenWorkspace='ws-bbvmt4369h4054cj',qwenText='你好。';
export function qwenFixtureWav(){const b=syntheticNonvoice();b.writeUInt32LE(22050,24);b.writeUInt32LE(44100,28);return b;}
export function qwenPlaceholderWav(){const b=qwenFixtureWav();b.writeUInt32LE(0x7fffffbf,4);b.writeUInt32LE(0x7fffff9b,40);return b;}
export function qwenTransport({mode='success',calls=[],bytes=qwenFixtureWav(),url='https://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/pre/qwen-audio-3.1-tts-flash/synthetic.wav?synthetic-signature=private'}={}){return async r=>{
 calls.push(r);if(mode==='timeout')return new Promise((_resolve,reject)=>r.signal.addEventListener('abort',()=>reject(Error('timeout')),{once:true}));if(mode==='lost')throw Error('synthetic secret');
 if(r.method==='GET'){if(mode==='download-lost')throw Error('lost');return {status:mode==='redirect'?302:mode==='expired'?403:200,bytes};}
 if(mode==='401'||mode==='403'||mode==='500')return {status:Number(mode),bytes:Buffer.from(JSON.stringify({code:mode==='403'?'AllocationQuota.FreeTierOnly':'Rejected',request_id:'qwen-rejected',message:'private detail'}))};
 if(mode==='malformed')return {status:200,bytes:Buffer.from('invalid')};
 const result={request_id:'qwen-request',output:{finish_reason:'stop',audio:{id:'audio-qwen-request',url,data:'',expires_at:1772697707}},usage:{input_tokens:4,output_tokens:24,total_tokens:28}};
 if(mode==='unfinished')result.output.finish_reason=null;if(mode==='missing-id')delete result.request_id;if(mode==='missing-audio-id')delete result.output.audio.id;if(mode==='inline-data')result.output.audio.data='unexpected';if(mode==='bad-usage')result.usage={input_tokens:-1,output_tokens:'secret',total_tokens:Infinity};
 return {status:200,bytes:Buffer.from(JSON.stringify(result))};
};}
export async function qwenFixture(t,serial=false,options={}){
 const {base,...extra}=options,s=base??avFixture(t,serial),original=s.proposal,config=qwenSpeechConfig(qwenWorkspace);
 const voice=s.core.execute(s.command('createAVReference',{kind:'VoiceProfile',name:'谢舒柔系统音色资格测试',parentId:s.character.objectId,text:qwenSystemVoiceProfile(config),branchId:s.branch}));
 s.proposal=()=>{const p=original();p.cues[0].voice=s.reference(voice);p.cues[0].instruction='正常语速，准确朗读合成台词。';return p;};
 return {...await addAudioFixture(s,config,{targetCount:1,maxCalls:1,authorizationText:'仅离线Qwen系统音色协议fixture，未授权真实调用',...extra}),systemVoice:voice};
}
