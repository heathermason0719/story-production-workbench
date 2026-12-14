import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {mkdirSync} from 'node:fs';
import {prepFixture} from './visual-prep-support.mjs';
import {syntheticMediaRuntime} from './media-service-fixture.mjs';
import {newId} from '../src/contracts.mjs';
import {syntheticPNG} from '../src/image-codec.mjs';
const parent=resolve('tmp/u2/takes');mkdirSync(parent,{recursive:true});
export async function fixture(t,options={},runtime=dir=>syntheticMediaRuntime(dir,options)){
  const f=await prepFixture({parent,runtime});t.after(f.close);
  const {objectId:planId,revisionId:planRevisionId,proposal}=f.handoff.plans[0];
  const add=async n=>{
    const value=await f.call('saveVisualPrepImage',{...f.saved,entityId:f.person.reference.objectId,
      commandId:newId(),filename:'定妆.png',shotId:null,base64:syntheticPNG(288,304,n).toString('base64')});
    return {imageId:value.id,contentHash:value.image.contentHash};
  };
  const ref=await add(1);
  const shots=proposal.shots.map(s=>({planId,planRevisionId,shotId:s.shotId,direction:'月光从门缝透进来',references:[ref],firstFrame:null,lastFrame:null}));
  const input={goal:'preview',mode:'generate',count:4,pick:'manual',speech:true,shots:[shots[1]],
    services:Object.fromEntries(Object.entries({image:'openai-image',video:'wan-video',audio:'qwen-voice'}).map(([k,profileId])=>[k,{profileId,options:{}}])),
    externalMaterialsAllowed:true};
  const start=async (what=input)=>{
    const {preparationHash}=await f.call('prepareShotTake',{input:what}),commandId=newId();
    const start=()=>f.call('startShotTake',{input:what,preparationHash,commandId});
    const r=await start();
    assert.equal(r.requestId,commandId);
    const read=()=>f.call('readShotTake',{requestId:commandId});
    const until=async status=>{
      const end=Date.now()+45000;
      for(;;){
        const x=await read();
        if(x.status===status)return x;
        if(x.status==='blocked'||x.status==='checking'&&!x.following&&status!=='checking'||Date.now()>end)throw Error('Waiting for '+status+': '+JSON.stringify({status:x.status,reason:x.reason,current:x.current}));
        await new Promise(resolve=>setTimeout(resolve,80));
      }
    };
    return {requestId:commandId,preparationHash,start,read,until};
  };
  return {...f,start,shots,input,add,ref,planId,planRevisionId};
}
