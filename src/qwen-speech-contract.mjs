import { canonical,hash,fail } from './contracts.mjs';
import { bailianService,bailianOrigin,protocolFacts } from './bailian-contract.mjs';
export const qwenSpeechProvider='bailian-qwen-speech',qwenSpeechModel='qwen-audio-3.1-tts-flash',qwenSpeechVoice='xieshurou_v3.1';
export const qwenSpeechConfig=workspaceId=>({provider:qwenSpeechProvider,adapterVersion:'1',model:qwenSpeechModel,service:bailianService(workspaceId),parameters:{voice:qwenSpeechVoice,rate:1,pitch:1,volume:50,sampleRate:22050,channels:1,outputFormat:'wav'},maxBytes:4*1024*1024,maxDurationMs:30000});
export function validateQwenSpeechConfig(c){if(canonical(c)!==canonical(qwenSpeechConfig(c?.service?.workspaceId)))fail('INVALID_QWEN_SPEECH_CONFIG');}
export const qwenSpeechEndpoint=c=>bailianOrigin(c.service)+'/api/v1/services/audio/tts/SpeechSynthesizer';
export function validateQwenSpeechText(text){
 if(typeof text!=='string'||!text.trim()||[...text].length>500||/[<>\[\]\\\u0000-\u001f]/u.test(text))fail('BAILIAN_SPEECH_TEXT_LIMIT');
}
export const qwenSpeechBody=(c,text)=>({model:c.model,input:{text,voice:c.parameters.voice,format:'wav',sample_rate:22050,rate:1,pitch:1,volume:50}});
export const qwenSystemVoiceProfile=c=>canonical({schema:'system-voice-profile/v1',provider:qwenSpeechProvider,model:qwenSpeechModel,service:c.service,voice:qwenSpeechVoice,name:'谢舒柔',kind:'provider-system-voice',language:'zh',source:'https://help.aliyun.com/zh/model-studio/qwen-audio-tts-voice-list'});
// Only the exact Beijing OSS host documented for this HTTP service. The docs
// show HTTP links; explicitly record the transport-only upgrade, never send
// a signed locator over plaintext or forward API credentials to OSS.
export function qwenAudioDownload(value){
 if(typeof value!=='string'||value.length>4096||/[\s\u0000-\u001f\\]/.test(value))fail('QWEN_DOWNLOAD_ORIGIN');
 let u;try{u=new URL(value);}catch{fail('QWEN_DOWNLOAD_ORIGIN');}
 if(!['https:','http:'].includes(u.protocol)||u.hostname!=='dashscope-result-bj.oss-cn-beijing.aliyuncs.com'||u.username||u.password||u.port||u.hash||!/^https?:\/\/dashscope-result-bj\.oss-cn-beijing\.aliyuncs\.com\//.test(value))fail('QWEN_DOWNLOAD_ORIGIN');
 const upgraded=u.protocol==='http:';u.protocol='https:';
 return {url:u.href,sourceHash:hash(value),downloadHash:hash(u.href),httpsUpgrade:upgraded?1:0};
}
export function requireQwenCompletion(events,m){
 const f=protocolFacts(events).filter(e=>e.path==='qwen-speech'&&e.taskId===m.requestId),stages=['submit-intent','http-response','response-complete','download-source','original-bytes'];
 const indices=stages.map(stage=>f.findIndex(e=>e.stage===stage));
 if(indices.some((n,i)=>n<0||(i&&n<=indices[i-1]))||stages.some(s=>f.filter(e=>e.stage===s).length!==1))fail('MEDIA_HTTP_COMPLETION_REQUIRED');
 const http=f[indices[1]],response=f[indices[2]],download=f[indices[3]],original=f[indices[4]];
 // A historical post-download strict-codec rejection does not undo successful
 // HTTP completion. It is accepted only for this explicit packaging profile;
 // the receiving layer independently verifies the invertible raw bytes.
 const failures=f.filter(e=>['remote-failed','transport-error','local-stop'].includes(e.stage));
 if(failures.length&&!(m.packaging?.schema==='qwen-tts-wav-lengths/v1'&&failures.length===1&&failures[0].stage==='transport-error'&&failures[0].code==='INVALID_AUDIO_BYTES'&&f.indexOf(failures[0])>indices[4]))fail('MEDIA_HTTP_COMPLETION_REQUIRED');
 const raw=m.packaging?{hash:m.packaging.originalContentHash,length:m.packaging.originalByteLength}:{hash:m.contentHash,length:m.byteLength};
 if(http.httpStatus!==200||http.requestId!==m.remoteId||http.code||response.requestId!==m.remoteId||!response.audioId||download.requestId!==m.remoteId||original.requestId!==m.remoteId||original.streamHash!==raw.hash||original.streamBytes!==raw.length||!/^[a-f0-9]{64}$/.test(download.sourceHash)||!/^[a-f0-9]{64}$/.test(download.downloadHash)||![0,1].includes(download.httpsUpgrade))fail('MEDIA_CONTENT_MISMATCH');
}
