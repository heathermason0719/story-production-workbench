import {join} from 'node:path';
import {canonical,fail} from '../src/contracts.mjs';
import {fakeImageConfig,fakeImageProvider} from '../src/fake-image-provider.mjs';
import {fakeVideoConfig,fakeVideoProvider} from '../src/fake-video-provider.mjs';
import {fakeAudioConfig,fakeAudioProvider} from '../src/fake-audio-provider.mjs';

// Test host injection only; original generated-media Run/Attempt/receive paths
// stay real. Synthetic supplier ledgers are isolated under the test directory.
export function syntheticMediaRuntime(directory,options={}){
 const specs={image:{id:'openai-image',label:'合成图片（工程验收）',config:fakeImageConfig,create:fakeImageProvider},video:{id:'wan-video',label:'合成视频（工程验收）',config:fakeVideoConfig,create:fakeVideoProvider},audio:{id:'qwen-voice',label:'合成人声（工程验收）',config:fakeAudioConfig,create:fakeAudioProvider}};
 const adapters=Object.fromEntries(Object.entries(specs).map(([medium,s])=>{const opts=options[medium]??{},adapter=s.create(join(directory,`synthetic-${medium}.sqlite`),opts);
  if(!opts.hold&&!opts.transform)return [medium,adapter];
  return [medium,{...adapter,launch(input,callbacks){const handle=adapter.launch(input,callbacks),completion=(async()=>{const result=await handle.completion;if(opts.hold)await opts.hold(input);return opts.transform?opts.transform(result,input):result;})();return {...handle,completion};}}];
 }));
 const resolve=({medium,configuration})=>{const s=specs[medium];if(!s||configuration.profileId!==s.id||canonical(configuration.options)!=='{}')fail('MEDIA_CONFIGURATION_MISMATCH');return {medium,profileId:s.id,configuration:structuredClone(configuration),config:structuredClone(s.config),available:true,external:false,voice:medium==='audio'?{id:s.config.parameters.voice,label:'合成测试声音'}:null,reason:null};};
 return {describe:()=>({profiles:Object.entries(specs).map(([medium,s])=>({id:s.id,medium,label:s.label,model:s.config.model,configured:true,available:true,reason:null,defaults:{},options:{},voice:medium==='audio'?{id:s.config.parameters.voice,label:'合成测试声音'}:null})),cost:{amountGuaranteed:false,message:'仅工程合成执行，无外部供应商调用。'},externalMaterialNotice:'仅隔离合成执行，不外发作品。'}),resolve,executor:frozen=>{const r=resolve(frozen);if(canonical(r.config)!==canonical(frozen.config))fail('MEDIA_CONFIGURATION_MISMATCH');return adapters[frozen.medium];},queryPolicy:()=>({automatic:false,maxQueries:0,intervalMs:0}),adapters};
}
