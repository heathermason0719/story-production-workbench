import test from 'node:test';
import assert from 'node:assert/strict';
import {canonical,hash,newId} from '../src/contracts.mjs';
import {realizeProductionModel,productionModelContract,validateProductionOperation,combineProductionDrafts} from '../src/production-model.mjs';
import {productionSpeechOccurrences} from '../src/production-draft.mjs';

export function modelFixture({text='林晚走进车站，沈舟收起雨伞。林晚轻声说：“等雨停了再走。”沈舟回答：“好。”',start=0,end=Array.from(text).length}={}){
 const objectId=newId(),revisionId=newId(),source={key:'source-1',documentId:objectId,documentVersion:1,revisionId,contentHash:hash(canonical({schema:'text/v1',text})),episodeId:null,branchId:newId(),name:'雨夜剧本',start,end},operation={schema:'production-conversion/v2',kind:'production',sourceId:'script-1',title:'雨夜镜头与声音',source};
 const snapshot={materials:[{status:'included',source:{documentId:objectId,revisionId,contentHash:source.contentHash},representation:{type:'excerpt',start,length:end-start},text:Array.from(text).slice(start,end).join('')}]};
 const span=word=>{const n=Array.from(text.slice(0,text.indexOf(word))).length;return {start:n,end:n+Array.from(word).length};};
 const entity=(key,kind,name,parentKey=null)=>({key,kind,name,aliases:[],parentKey,sourceKey:source.key,...span(kind==='VoiceProfile'?(parentKey==='lin'?'林晚':'沈舟'):name),reference:null});
 const entities=[entity('lin','Character','林晚'),entity('shen','Character','沈舟'),entity('station','Location','车站'),entity('lin-voice','VoiceProfile','林晚声音','lin'),entity('shen-voice','VoiceProfile','沈舟声音','shen')];
 const firstEnd=span('雨伞。').end,cue=(key,words,person)=>({key,kind:'dialogue',...span(words),text:words,speakerKey:person,voiceKey:person+'-voice',instruction:'自然低声对白，保留停顿。'});
 const shot=(key,a,b,description)=>({key,sourceKey:source.key,sceneKey:'station-scene',start:a,end:b,description,entityKeys:['lin','shen','station'],cues:[],requirements:[{key:key+'-image',medium:'image',description:'雨夜车站画面，人物位置延续。',cueKey:null}]});
 const shots=[shot('arrival',start,firstEnd,'约4秒，全景固定镜头：林晚进入车站，沈舟在画面右侧收伞，雨声在背后延续。'),shot('conversation',firstEnd,end,'约6秒，中近景缓慢推进：保留两人的视线方向，林晚说完后切沈舟的回应动作。')];
 shots[1].cues=[cue('lin-line','等雨停了再走。','lin'),cue('shen-line','好。','shen')];for(const c of shots[1].cues)shots[1].requirements.push({key:c.key+'-audio',medium:'audio',description:'按准确台词录制人物声音。',cueKey:c.key});
 shots[0].cues.push({key:'rain',kind:'ambience',start:null,end:null,text:null,speakerKey:null,voiceKey:null,instruction:'持续细雨与远处车站广播底声，不盖过对白。'});shots[0].requirements.push({key:'rain-audio',medium:'audio',description:'雨夜车站环境声。',cueKey:'rain'});
 const result={schema:'production-model/v1',entities,scenes:[{key:'station-scene',sourceKey:source.key,title:'外景·车站·雨夜',start,end}],shots,adaptations:shots.map(s=>({sourceKey:source.key,start:s.start,end:s.end,reason:'将原动作与对白安排为明确的景别、时长和机位，人物事件与台词不改。'}))};
 return {text,source,operation,snapshot,result,span,raw:{schema:'text/v1',text:JSON.stringify(result)}};
}

test('ordinary prose produces a cinematic editable plan with natural quoted speech and a readable Revision',()=>{
 const f=modelFixture(),value=realizeProductionModel(f.operation,f.raw,f.snapshot,{source:()=>({objectId:f.source.documentId,revisionId:f.source.revisionId,contentHash:f.source.contentHash})});
 assert.equal(value.result.schema,'production-model-result/v1');assert.equal(value.result.draft.shots.length,2);assert.match(value.output.text,/全景固定镜头/);assert.match(value.output.text,/等雨停了再走。/);assert.doesNotMatch(value.output.text,/"schema"|source-1/);assert.equal(value.result.draft.sources[0].contentHash,f.source.contentHash);
 assert.match(productionModelContract(f.operation).instruction,/镜头/);validateProductionOperation(f.operation);
});
test('model cannot turn a whole-range adaptation reason into permission to drop actions, duplicate text or misquote speech',()=>{
 for(const mutate of [r=>r.shots.shift(),r=>r.shots.push(structuredClone(r.shots[0])),r=>r.shots[1].cues[0].text='错句',r=>r.shots[1].cues.pop()]){
  const f=modelFixture();mutate(f.result);assert.throws(()=>realizeProductionModel(f.operation,{schema:'text/v1',text:JSON.stringify(f.result)},f.snapshot,{source:()=>({objectId:f.source.documentId,revisionId:f.source.revisionId,contentHash:f.source.contentHash})}),/PRODUCTION_|INVALID_/);
 }
});
test('accurate loaded excerpt and selected binding must match frozen operation before model output is accepted',()=>{
 const f=modelFixture(),env={source:()=>({objectId:f.source.documentId,revisionId:f.source.revisionId,contentHash:f.source.contentHash})};
 const wrong=structuredClone(f.snapshot);wrong.materials[0].representation.start=1;assert.throws(()=>realizeProductionModel(f.operation,f.raw,wrong,env),/PRODUCTION_MODEL_SOURCE/);
 assert.throws(()=>realizeProductionModel(f.operation,f.raw,f.snapshot,{source:()=>({objectId:newId(),revisionId:f.source.revisionId})}),/PRODUCTION_MODEL_SOURCE/);
});
test('combination namespaces model keys and preserves unselected repair shots and exact source metadata',()=>{
 const f=modelFixture(),v=realizeProductionModel(f.operation,f.raw,f.snapshot,{source:()=>({objectId:f.source.documentId,revisionId:f.source.revisionId,contentHash:f.source.contentHash})}),full=combineProductionDrafts({title:'新方案',sources:[f.source],pieces:[{id:'part-1',draft:v.result.draft}],previous:null,shotKeys:[]});
 assert.equal(full.shots.length,2);assert.notEqual(full.shots[0].key,'arrival');assert.deepEqual(full.sources,[f.source]);
 const first=full.shots[0],part=structuredClone(v.result.draft);part.sources[0]={...f.source,end:first.end};part.scenes[0].end=first.end;part.shots=part.shots.slice(0,1);part.adaptations=part.adaptations.slice(0,1);part.entities=part.entities.filter(e=>e.end<=first.end);part.shots[0].description='约3秒，特写鞋尖踩过车站积水，雨声先入。';
 const repaired=combineProductionDrafts({title:full.title,sources:full.sources,pieces:[{id:'repair-1',draft:part}],previous:full,shotKeys:[first.key]});assert.deepEqual(repaired.shots.at(-1),full.shots.at(-1));assert.equal(repaired.shots[0].description,part.shots[0].description);assert.deepEqual(repaired.sources,full.sources);
});
test('natural speech attribution distinguishes modifiers, consecutive speakers and repeated alias occurrences',()=>{
 const text='林夏轻声说：“等雨停了再走。”沈舟回答：“好。”小夏又说：“等雨停了再走。”',source={text,start:0,end:Array.from(text).length},occurrences=productionSpeechOccurrences(source);assert.deepEqual(occurrences.map(o=>o.label),['林夏','沈舟','小夏']);assert.equal(occurrences[0].text,occurrences[2].text);assert.notEqual(occurrences[0].start,occurrences[2].start);
 const after='“等雨停了再走。”林夏低声说。';assert.equal(productionSpeechOccurrences({text:after,start:0,end:Array.from(after).length})[0].label,'林夏');
});
test('malformed model collection elements fail with a domain error before property access',()=>{
 for(const mutate of [r=>r.shots=[null],r=>r.entities=[null],r=>r.scenes=[null],r=>r.adaptations=[null],r=>r.shots[0].cues=[null],r=>r.shots[0].requirements=[null],r=>r.shots[0].cues=null,r=>r.shots[0].entityKeys=null,r=>r.entities[0].aliases=null]){
  const f=modelFixture();mutate(f.result);assert.throws(()=>realizeProductionModel(f.operation,{schema:'text/v1',text:JSON.stringify(f.result)},f.snapshot,{source:()=>({objectId:f.source.documentId,revisionId:f.source.revisionId,contentHash:f.source.contentHash})}),e=>e.code==='PRODUCTION_MODEL_INVALID');
 }
});

test('conversion syntax is frozen: old v1 can replay its bracket heading, new v2 rejects the mismatched episode',()=>{
 const f=modelFixture({text:'【第1集】\n林晚走进车站，沈舟收起雨伞。林晚轻声说：“等雨停了再走。”沈舟回答：“好。”'}),env={source:()=>({objectId:f.source.documentId,revisionId:f.source.revisionId,contentHash:f.source.contentHash})};
 assert.throws(()=>realizeProductionModel(f.operation,f.raw,f.snapshot,env),/PRODUCTION_MODEL_COVERAGE/);
 assert.equal(realizeProductionModel({...f.operation,schema:'production-conversion/v1'},f.raw,f.snapshot,env).result.draft.shots.length,2);
});
