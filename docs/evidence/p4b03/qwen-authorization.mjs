import { qwenSpeechConfig,qwenSpeechBody,qwenSpeechEndpoint } from '../../../src/qwen-speech-contract.mjs';
import { costBoundary,probeAuthorization } from './probe-authorization.mjs';
export const qwenWorkspace='ws-bbvmt4369h4054cj',qwenText='你好。';
const config=qwenSpeechConfig(qwenWorkspace);
export const qwenBoundary={region:'cn-beijing',workspaceId:qwenWorkspace,config,endpoint:qwenSpeechEndpoint(config),body:qwenSpeechBody(config,qwenText),maxSubmissions:1,maxInitialDownloads:1,remoteQuery:false,remoteCancel:false,costPolicy:costBoundary,amount:null,externalMaterials:'Only the frozen synthetic text, model, system voice and synthesis parameters. No recordings, photos, script, VoiceProfile body, full context or private paths.',credentials:'explicit trusted DASHSCOPE_API_KEY environment only',download:'Exact documented Beijing OSS host only, HTTPS (documented HTTP locator explicitly upgraded), no API Key, no redirects, bounded original bytes',automaticRetry:false,automaticModelSwitch:false};
export function qwenAuthorization(args){
 if(!args.length)return {mode:'summary'};
 if(args.includes('--video')||args.includes('--speech'))throw Error('QWEN_FIXED_SPEECH_ONLY');
 const serial=args.includes('--serial');if(args.filter(a=>a==='--serial').length>1)throw Error('DUPLICATE_PROBE_ARGUMENT');if(serial&&!args.includes('--fixture'))throw Error('SERIAL_FIXTURE_ONLY');
 const v=probeAuthorization([...args.filter(a=>a!=='--serial'),'--speech']);
 if(v.costAuthorization.userConsoleConfirmation)Object.assign(v.costAuthorization.userConsoleConfirmation,{region:'cn-beijing',workspaceId:qwenWorkspace,model:config.model,voice:config.parameters.voice});
 return {...v,serial};
}
