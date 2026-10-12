import { canonical,fail,keys } from './contracts.mjs';
export const cosy35Model='cosyvoice-v3.5-flash';
export const voicePrompt='成年女性的中文普通话声音，音色温暖清晰，中等音调，语速自然平稳，吐字准确，适合简短对白。不模仿任何具体人物。';
export const previewText='你好，今天阳光很好，我们一起开始这段简短的声音测试。';
export const designedSpeechText='你好。';
export const designBody=()=>({model:'voice-enrollment',input:{action:'create_voice',target_model:cosy35Model,voice_prompt:voicePrompt,preview_text:previewText,prefix:'p4b03vd',language_hints:['zh']},parameters:{sample_rate:24000,response_format:'wav'}});
const identity=v=>typeof v==='string'&&/^[a-zA-Z0-9._-]{1,160}$/.test(v);
export const designedVoiceId=v=>identity(v)&&/^cosyvoice-v3\.5-flash-vd-p4b03vd-[a-zA-Z0-9-]+$/.test(v);
export function validateDesignedVoice(v,workspaceId){
 const bad=()=>fail('INVALID_DESIGNED_VOICE');
 keys(v,['schema','kind','service','request','createRequestId','queryRequestId','voiceId','targetModel','status','preview','usage'],['schema','kind','service','request','createRequestId','queryRequestId','voiceId','targetModel','status','preview','usage'],'INVALID_DESIGNED_VOICE');
 if(v.schema!=='cosyvoice-designed-voice/v1'||v.kind!=='text-design'||v.targetModel!==cosy35Model||v.status!=='OK'||!designedVoiceId(v.voiceId)||!identity(v.createRequestId)||!identity(v.queryRequestId)||canonical(v.service)!==canonical({region:'cn-beijing',workspaceId})||canonical(v.request)!==canonical(designBody()))bad();
 const p=v.preview;keys(p,['contentHash','byteLength','sampleRate','channels','bitsPerSample','sampleFrames','durationMs'],['contentHash','byteLength','sampleRate','channels','bitsPerSample','sampleFrames','durationMs'],'INVALID_DESIGNED_VOICE');
 if(!/^[a-f0-9]{64}$/.test(p.contentHash)||p.sampleRate!==24000||p.channels!==1||p.bitsPerSample!==16||!Number.isSafeInteger(p.byteLength)||p.byteLength<46||p.byteLength>4*1024*1024||!Number.isSafeInteger(p.sampleFrames)||p.sampleFrames<1||p.durationMs!==p.sampleFrames*1000/24000||p.durationMs>30000)bad();
 keys(v.usage,['createCount','queryCount'],['createCount','queryCount'],'INVALID_DESIGNED_VOICE');
 if(![null,1].includes(v.usage.createCount)||![null,1].includes(v.usage.queryCount))bad();
 return v;
}
export const designedVoiceProfile=v=>canonical({schema:'designed-voice-profile/v1',description:voicePrompt,source:v});
