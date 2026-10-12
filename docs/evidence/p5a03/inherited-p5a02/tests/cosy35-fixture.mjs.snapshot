import { avFixture } from './av-fixture.mjs';
import { addAudioFixture } from './audio-fixture.mjs';
import { cosy35Config } from '../src/bailian-contract.mjs';
import { designedVoiceProfile,cosy35Model,designBody } from '../src/cosy-design-contract.mjs';
import { bailianVoiceDesign } from '../src/bailian-voice-design.mjs';
import { syntheticNonvoice } from './audio-legacy-fixture.mjs';

export const cosy35Workspace='ws-bbvmt4369h4054cj',fixtureVoiceId='cosyvoice-v3.5-flash-vd-p4b03vd-synthetic';
export function previewWav(){const bytes=syntheticNonvoice();bytes.writeUInt32LE(24000,24);bytes.writeUInt32LE(48000,28);return bytes;}
export function designTransport({mode='success',calls=[]}={}){return async r=>{
 calls.push(r);if(mode==='lost')throw Error('private error');if(mode==='timeout')return new Promise((_resolve,reject)=>r.signal.addEventListener('abort',()=>reject(Error('timeout')),{once:true}));
 const first=r.body.input.action==='create_voice',body=designBody();
 if(mode==='401'||mode==='500')return {status:Number(mode),bytes:Buffer.from(JSON.stringify({code:'Rejected',request_id:'reject-id',message:'private message'}))};
 if(mode==='malformed')return {status:200,bytes:Buffer.from('not json')};
 let output=first?{voice_id:fixtureVoiceId,target_model:cosy35Model,preview_audio:{data:previewWav().toString('base64'),sample_rate:24000,response_format:'wav'}}:{voice_id:fixtureVoiceId,target_model:cosy35Model,status:'OK',voice_prompt:body.input.voice_prompt,preview_text:body.input.preview_text};
 if(mode==='wrong-model')output.target_model='cosyvoice-v3-plus';
 if(mode==='system-voice')output.voice_id='longxiaobai';
 if(mode==='foreign-voice')output.voice_id='cosyvoice-v3.5-flash-vd-other-synthetic';
 if(first&&mode==='url-preview')output.preview_audio.data='https://private.invalid/audio';
 if(first&&mode==='bad-preview')output.preview_audio.data=Buffer.from('RIFF broken').toString('base64');
 if(first&&mode==='wrong-rate')output.preview_audio.sample_rate=22050;
 if(!first&&['DEPLOYING','UNDEPLOYED','unrecognized'].includes(mode))output.status=mode;
 if(!first&&mode==='query-lost')throw Error('lost query');
 if(!first&&mode==='query-mismatch')output.voice_prompt='wrong description';
 return {status:200,bytes:Buffer.from(JSON.stringify({output,request_id:first?'design-create':'design-query',usage:{count:1}}))};
};}
export async function fixtureDesignedVoice(){return (await bailianVoiceDesign({workspaceId:cosy35Workspace,getApiKey:()=> 'synthetic',transport:designTransport()}).create()).receipt;}
export async function cosy35Fixture(t,voiceDesign,serial=false,options={}){
 const {base,...audioOptions}=options;const s=base??avFixture(t,serial),original=s.proposal;
 const voice=s.core.execute(s.command('createAVReference',{kind:'VoiceProfile',name:'文字设计音色资格测试',parentId:s.character.objectId,text:designedVoiceProfile(voiceDesign),branchId:s.branch}));
 s.proposal=()=>{const p=original();p.cues[0].voice=s.reference(voice);p.cues[0].instruction='正常语速，准确朗读合成台词。';return p;};
 const fixture=await addAudioFixture(s,cosy35Config(cosy35Workspace,voiceDesign),{targetCount:1,maxCalls:1,authorizationText:'离线文字设计音色协议测试，未授权外部创建或合成',...audioOptions});return {...fixture,designedVoice:voice};
}
