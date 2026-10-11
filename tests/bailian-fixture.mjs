import { avFixture } from './av-fixture.mjs';
import { addVideoFixture } from './video-fixture.mjs';
import { addAudioFixture } from './audio-fixture.mjs';
import { wanConfig,cosyConfig } from '../src/bailian-contract.mjs';

export const probeWorkspace='ws-bbvmt4369h4054cj';
export const videoPrompt='清晨的公园里，一片绿色树叶随微风轻轻摇动，背景是柔和的阳光。固定镜头，画面平稳，无人物，无文字，无声音。';
export const speechText='你好。';
// Only synthetic text. Existing synthetic upstream human fixture decisions
// authorize the test baseline, never a generated media candidate.
export async function bailianFixture(t,kind,serial=false,base=null,options={}){
 const s=base??avFixture(t,serial),original=s.proposal;
 const voice=s.core.execute(s.command('createAVReference',{kind:'VoiceProfile',name:'中文系统音色测试',parentId:s.character.objectId,text:'合成测试：使用百炼系统音色longxiaobai，正常语速，不模仿真人。',branchId:s.branch}));
 s.proposal=()=>{const p=original();p.requirements[0].description=videoPrompt;p.cues[0].voice=s.reference(voice);p.cues[0].instruction='正常语速，准确朗读合成台词。';return p;};
 return kind==='video'?addVideoFixture(s,wanConfig(probeWorkspace),{targetCount:1,maxCalls:1,authorizationText:'百炼合成材料资格验证，单次机会，外部调用须另有当前明确授权',...options}):addAudioFixture(s,cosyConfig(probeWorkspace),{targetCount:1,maxCalls:1,authorizationText:'百炼合成材料资格验证，单次机会，外部调用须另有当前明确授权',...options});
}

export function fakeSocket(wav,{mode='success',chunks=3}={}){
 const sent=[];let connections=0;
 const transport=o=>{connections++;let closed=false;
  const emit=(event,payload={},extra={})=>o.onMessage(JSON.stringify({header:{task_id:sent[0].header.task_id,event,...extra},payload}),false);
  queueMicrotask(()=>mode==='auth'?o.onError({code:'BAILIAN_AUTH_REJECTED'}):o.onOpen());
  return {send(m){sent.push(m);queueMicrotask(()=>{if(closed)return;
   if(m.header.action==='run-task'){
    if(mode==='timeout')return;
    if(mode==='early-bytes'){o.onMessage(wav,true);return;}
    if(mode==='wrong-id'){o.onMessage(JSON.stringify({header:{task_id:'wrong',event:'task-started'},payload:{}}),false);return;}
    emit('task-started');if(mode==='duplicate-start')emit('task-started');
   }
   if(m.header.action==='finish-task'){
    if(mode==='failure'){emit('task-failed',{}, {error_code:'InvalidParameter',error_message:'secret-not-retained'});return;}
    for(let i=0;i<chunks;i++)o.onMessage(wav.subarray(Math.floor(i*wav.length/chunks),Math.floor((i+1)*wav.length/chunks)),true);
    if(mode==='disconnect'){o.onClose();return;}
    emit('result-generated',{usage:{characters:2},output:{type:'sentence-end'}});
    emit('task-finished');
   }
  });},close(){closed=true;}};
 };
 return {transport,sent,get connections(){return connections;}};
}
