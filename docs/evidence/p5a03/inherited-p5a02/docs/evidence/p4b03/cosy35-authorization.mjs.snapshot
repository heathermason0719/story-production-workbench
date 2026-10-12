import { designBody,cosy35Model,designedSpeechText } from '../../../src/cosy-design-contract.mjs';
export const cosy35Boundary={region:'cn-beijing',workspaceId:'ws-bbvmt4369h4054cj',design:{endpoint:'https://ws-bbvmt4369h4054cj.cn-beijing.maas.aliyuncs.com/api/v1/services/audio/tts/customization',body:designBody(),maxCreateRequests:1,maxReadinessQueries:1},speech:{endpoint:'wss://ws-bbvmt4369h4054cj.cn-beijing.maas.aliyuncs.com/api-ws/v1/inference',model:cosy35Model,text:designedSpeechText,voice:'exact returned voice_id, separately accepted by user',parameters:{text_type:'PlainText',format:'wav',sample_rate:22050,volume:50,rate:1,pitch:1},maxTasks:1},externalMaterials:'Design description and preview text to customization; exact short cue and accepted voice_id to TTS. No real recordings, photos, script, full context or private paths.',credentials:'explicit trusted DASHSCOPE_API_KEY environment only',additionalPaidChargesAuthorized:false,automaticRetry:false,automaticModelSwitch:false,accountStateVerifiedByProgram:false,providerZeroCostGuaranteeVerified:false};
export function cosy35Authorization(args){
 if(!args.length)return {mode:'summary'};
 const switches=new Set(['--real','--fixture','--serial','--design','--speech','--free-only','--user-confirm-design-free','--user-confirm-free-balance','--user-confirm-free-stop-effective','--user-accept-designed-voice']);
 const values=new Set(['--output','--voice-result','--voice-id']),seen=new Set(),fields={};
 for(let i=0;i<args.length;i++){const a=args[i];if(a==='--accept-unknown-cost')throw Error('PAID_RISK_NOT_AUTHORIZED');if(seen.has(a))throw Error('DUPLICATE_PROBE_ARGUMENT');seen.add(a);if(values.has(a)){const v=args[++i];if(!v||v.startsWith('--'))throw Error('PROBE_VALUE_REQUIRED');fields[a]=v;}else if(!switches.has(a))throw Error('UNKNOWN_PROBE_ARGUMENT');}
 if(seen.has('--real')===seen.has('--fixture'))throw Error('EXACTLY_ONE_MODE_REQUIRED');
 if(seen.has('--design')===seen.has('--speech'))throw Error('EXACTLY_ONE_STAGE_REQUIRED');
 if(seen.has('--real')&&seen.has('--serial'))throw Error('SERIAL_FIXTURE_ONLY');
 const real=seen.has('--real'),stage=seen.has('--design')?'design':'speech';
 if(!fields['--output'])throw Error('NEW_RESULT_DIRECTORY_REQUIRED');
 if(stage==='design'&&['--voice-result','--voice-id','--user-accept-designed-voice','--user-confirm-free-balance','--user-confirm-free-stop-effective'].some(k=>seen.has(k)))throw Error('DESIGN_AUTHORIZATION_IS_NOT_SYNTHESIS');
 if(stage==='speech'&&seen.has('--user-confirm-design-free'))throw Error('SYNTHESIS_AUTHORIZATION_IS_NOT_DESIGN');
 if(stage==='speech'&&(!fields['--voice-result']||!fields['--voice-id']))throw Error('EXACT_DESIGNED_VOICE_REQUIRED');
 const declarations=['--free-only','--user-confirm-design-free','--user-confirm-free-balance','--user-confirm-free-stop-effective','--user-accept-designed-voice'];
 if(!real&&declarations.some(k=>seen.has(k)))throw Error('FIXTURE_CANNOT_CONFIRM_ACCOUNT_STATE');
 if(real){if(!seen.has('--free-only'))throw Error('FREE_ONLY_AUTHORIZATION_REQUIRED');
  if(stage==='design'&&!seen.has('--user-confirm-design-free'))throw Error('USER_DESIGN_FREE_CONFIRMATION_REQUIRED');
  if(stage==='speech')for(const [flag,error] of [['--user-confirm-free-balance','USER_FREE_BALANCE_CONFIRMATION_REQUIRED'],['--user-confirm-free-stop-effective','USER_FREE_STOP_CONFIRMATION_REQUIRED'],['--user-accept-designed-voice','USER_DESIGNED_VOICE_ACCEPTANCE_REQUIRED']])if(!seen.has(flag))throw Error(error);
 }
 return {mode:real?'real':'fixture',stage,serial:seen.has('--serial'),output:fields['--output'],voiceResult:fields['--voice-result']??null,voiceId:fields['--voice-id']??null,costAuthorization:{mode:real?'free-only':'offline-fixture',stage,model:stage==='design'?'voice-enrollment':cosy35Model,targetModel:cosy35Model,additionalPaidChargesAuthorized:false,userConfirmation:!real?null:{source:'user-declaration-via-trusted-host',...(stage==='design'?{designAndReadinessQueryFree:true}:{freeBalanceSufficient:true,freeQuotaExhaustionStopEffective:true,acceptedVoiceId:fields['--voice-id']})},accountStateVerifiedByProgram:false,providerZeroCostGuaranteeVerified:false}};
}
