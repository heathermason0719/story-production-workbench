import {canonical,hash,keys,id,name,fail,plain} from './contracts.mjs';
import {inspectProductionDraft,productionSpeechOccurrences} from './production-draft.mjs';

const points=s=>Array.from(s),bad=()=>fail('PRODUCTION_MODEL_INVALID');
function modelStructure(result){
 const exact=(value,fields)=>keys(value,fields,fields,'PRODUCTION_MODEL_INVALID');
 for(const key of ['entities','scenes','shots','adaptations'])if(!Array.isArray(result[key])||result[key].some(value=>!plain(value)))bad();
 for(const entity of result.entities){exact(entity,['key','kind','name','aliases','parentKey','sourceKey','start','end','reference']);if(!Array.isArray(entity.aliases))bad();}
 for(const scene of result.scenes)exact(scene,['key','sourceKey','title','start','end']);
 for(const adaptation of result.adaptations)exact(adaptation,['sourceKey','start','end','reason']);
 for(const shot of result.shots){
  exact(shot,['key','sourceKey','sceneKey','start','end','description','entityKeys','cues','requirements']);
  for(const key of ['entityKeys','cues','requirements'])if(!Array.isArray(shot[key]))bad();
  for(const cue of shot.cues)exact(cue,['key','kind','start','end','text','speakerKey','voiceKey','instruction']);
  for(const requirement of shot.requirements)exact(requirement,['key','medium','description','cueKey']);
 }
}
export function validateProductionOperation(o){
 keys(o,['schema','kind','sourceId','title','source'],['schema','kind','sourceId','title','source'],'INVALID_CREATION_OPERATION');
 if(!['production-conversion/v1','production-conversion/v2'].includes(o.schema)||o.kind!=='production')fail('INVALID_CREATION_OPERATION');name(o.sourceId);name(o.title);
 const s=o.source;keys(s,['key','documentId','documentVersion','revisionId','contentHash','episodeId','name','start','end','branchId','episodeNumber','episodeName','selection'],['key','documentId','documentVersion','revisionId','contentHash','episodeId','name','start','end','branchId'],'INVALID_CREATION_OPERATION');
 name(s.key);name(s.name);for(const k of ['documentId','revisionId','branchId'])id(s[k]);if(s.episodeId!==null)id(s.episodeId);
 if(!Number.isSafeInteger(s.documentVersion)||s.documentVersion<1||!/^[a-f0-9]{64}$/.test(s.contentHash)||!Number.isSafeInteger(s.start)||!Number.isSafeInteger(s.end)||s.start<0||s.end<=s.start||s.end>524288)bad();
}
function loadedSource(operation,snapshot,environment){
 const s=operation.source,b=environment.source(operation.sourceId);
 if(!b||b.objectId!==s.documentId||b.revisionId!==s.revisionId||b.contentHash!==s.contentHash)fail('PRODUCTION_MODEL_SOURCE_MISMATCH');
 const m=snapshot.materials.find(m=>m.status==='included'&&m.source?.documentId===s.documentId&&m.source.revisionId===s.revisionId&&m.source.contentHash===s.contentHash);
 if(!m||m.representation.type!=='excerpt'||m.representation.start!==s.start||m.representation.length!==s.end-s.start||points(m.text).length!==s.end-s.start)fail('PRODUCTION_MODEL_SOURCE_MISMATCH');
 // Only the actually loaded excerpt is used by the realizer. Padding preserves
 // absolute source coordinates without fetching or exposing unselected text.
 const text=' '.repeat(s.start)+m.text;return {...s,text,contentHash:hash(canonical({schema:'text/v1',text}))};
}
export function realizeProductionModel(operation,raw,snapshot,environment){
 validateProductionOperation(operation);const source=loadedSource(operation,snapshot,environment);let result;
 try{result=JSON.parse(raw.text);}catch{bad();}
 keys(result,['schema','entities','scenes','shots','adaptations'],['schema','entities','scenes','shots','adaptations'],'PRODUCTION_MODEL_INVALID');if(result.schema!=='production-model/v1')bad();
 modelStructure(result);
 if(!result.shots.length||result.shots.length>100||result.entities.length>100||result.scenes.length>100||result.adaptations.length>100||result.shots.reduce((n,s)=>n+(Array.isArray(s.cues)?s.cues.length:101),0)>100||result.shots.reduce((n,s)=>n+(Array.isArray(s.requirements)?s.requirements.length:101),0)>100)bad();
 if(result.entities.some(e=>e.reference!==null))fail('PRODUCTION_MODEL_MAPPING_NOT_AUTHORIZED');
 const draft={schema:'production-draft/v1',title:operation.title,sources:[structuredClone(operation.source)],...structuredClone(result),diagnostics:[]};draft.schema='production-draft/v1';
 const checking=structuredClone(draft);checking.sources[0].contentHash=source.contentHash;const inspection=inspectProductionDraft([source],checking,{legacyEpisodeHeadings:operation.schema==='production-conversion/v1'});
 // An adaptation explains cinematic choices, never a blanket omission waiver.
 if(!inspection.ok||inspection.coverage.sources.some(s=>s.coveredCodePoints!==s.substantiveCodePoints||s.overlapCodePoints))fail('PRODUCTION_MODEL_COVERAGE',{issues:inspection.issues,coverage:inspection.coverage});
 const cues=draft.shots.flatMap(s=>s.cues),entities=new Map(draft.entities.map(e=>[e.key,e]));
 for(const expected of productionSpeechOccurrences(source)){
  const found=cues.filter(c=>c.start===expected.start&&c.end===expected.end&&c.kind===expected.kind&&c.text===expected.text);
  if(found.length!==1)fail('PRODUCTION_MODEL_DIALOGUE_COVERAGE');
  if(expected.kind==='dialogue'&&expected.label!==null){const speaker=entities.get(found[0].speakerKey);if(!speaker||![speaker.name,...speaker.aliases].includes(expected.label))fail('PRODUCTION_MODEL_SPEAKER_MISMATCH');}
 }
 for(const shot of draft.shots)if(!shot.requirements.some(r=>r.medium==='image'||r.medium==='video')||shot.cues.some(c=>!shot.requirements.some(r=>r.medium==='audio'&&r.cueKey===c.key)))fail('PRODUCTION_MODEL_REQUIREMENTS');
 const names=new Map(draft.entities.map(e=>[e.key,e.name]));let text='# '+operation.title+'\n\n模型提出的镜头与声音方案；自动选用不等于人工认可。\n';
 for(const scene of draft.scenes){text+='\n## '+scene.title+'\n';for(const shot of draft.shots.filter(s=>s.sceneKey===scene.key)){text+='\n### 镜头 '+(draft.shots.indexOf(shot)+1)+'\n\n'+shot.description+'\n\n人物与地点：'+shot.entityKeys.map(k=>names.get(k)).join('、')+'\n';for(const c of shot.cues)text+='\n'+({dialogue:'对白',narration:'旁白',music:'音乐',effect:'音效',ambience:'环境声'}[c.kind])+(c.speakerKey?' · '+names.get(c.speakerKey):'')+'：'+(c.text??'')+'\n\n'+c.instruction+'\n';for(const r of shot.requirements)text+='\n素材需求：'+r.description+'\n';}}
 text+='\n## 准确依据\n\n'+operation.source.name+' · 所选第'+(operation.source.start+1)+'～'+operation.source.end+'字。\n';
 return {output:{schema:'text/v1',text},result:{schema:'production-model-result/v1',draft}};
}
export function productionModelContract(operation){
 validateProductionOperation(operation);const s=operation.source;
 return {operation,source:s,instruction:`你是分镜与声音设计者。将本次实际载入的普通剧本转成可直接编辑、继续制作的镜头方案，不按一行一个镜头机械抄写。安排景别、机位/运动、可见动作、约略时长与声音进入方式，保留人物关系、动作、每一次对白与集场边界。不能增加事实或静默省略。\n只返回严格 JSON 放入 text/v1.text，结构为 {"schema":"production-model/v1","entities":[],"scenes":[],"shots":[],"adaptations":[]}。来源标识 sourceKey 固定为 ${s.key}，绝对 Unicode 码点范围为 [${s.start},${s.end})；范围外原文没有授权，不推测或引用。\nentities 每项 {key,kind:"Character|Location|VoiceProfile",name,aliases:[],parentKey:null或人物key,sourceKey,start,end,reference:null}；start/end 是该身份在所选原文的准确依据范围，不能仅凭同名合并身份。人物声音用 VoiceProfile 并准确 parentKey。\nscenes 每项 {key,sourceKey,title,start,end}，场次范围不重叠，明确保留原场标或说明有界调整。\nshots 每项 {key,sourceKey,sceneKey,start,end,description,entityKeys:[],cues:[],requirements:[]}。description 用人话写清景别/镜头运动/动作与预计秒数；以连续准确原文区间分配镜头，覆盖全部动作与对白，不能重叠或用大范围改编说明吞掉内容。一次任务最多100镜、100声音与100素材需求，超出能力时应如实交回，不能截断。\ncues 每项 {key,kind:"dialogue|narration|music|effect|ambience",start,end,text,speakerKey,voiceKey,instruction}。对白/旁白引用完整准确话语，start/end为原文绝对码点且在所属镜头内；自然叙述中的引号对白也必须提取，重复同句按真实出现位置区分。音乐/音效/环境声可用 start:end:text=null，speakerKey=null，voiceKey=null。对白必须是正确人物及其 VoiceProfile，旁白须明确 VoiceProfile。\nrequirements 每项 {key,medium:"image|video|audio",description,cueKey}；每镜至少有 image/video 需求；每声音必须有 audio 需求且 cueKey 明确对应本镜的声音key，视觉需求cueKey=null。所有key在本次任务内唯一。\nadaptations 每项 {sourceKey,start,end,reason}；对镜头描述相对原文增加的视听表达说明具体理由，可说明机位/时长/分组，不能用一句全篇改编掩盖漏句、重复对白、改错说话人或动作遗漏。每次对白必须完整保真；结果会做独立覆盖校验，失败不会冒充完成。`};
}
export function combineProductionDrafts({title,sources,pieces,previous=null,shotKeys=[]}){
 const selected=new Set(shotKeys),draft=previous?structuredClone(previous):{schema:'production-draft/v1',title,sources:structuredClone(sources),entities:[],scenes:[],shots:[],adaptations:[],diagnostics:[]};
 if(previous){if(!selected.size||[...selected].some(k=>!previous.shots.some(s=>s.key===k)))fail('PRODUCTION_REPAIR_SCOPE');draft.shots=draft.shots.filter(s=>!selected.has(s.key));}
 for(const piece of pieces){const local=structuredClone(piece.draft),prefix=piece.id+'/',key=k=>k===null?null:prefix+k,original=sources.find(s=>s.documentId===local.sources[0].documentId&&s.revisionId===local.sources[0].revisionId);if(!original)fail('PRODUCTION_MODEL_SOURCE_MISMATCH');
  const replacement=previous?.shots.find(s=>selected.has(s.key)&&s.sourceKey===original.key&&s.start<=local.sources[0].start&&s.end>=local.sources[0].end),sceneKey=replacement?.sceneKey;
  draft.entities.push(...local.entities.map(e=>({...e,key:key(e.key),sourceKey:original.key,parentKey:key(e.parentKey)})));
  if(!sceneKey)draft.scenes.push(...local.scenes.map(s=>({...s,key:key(s.key),sourceKey:original.key})));
  const shots=local.shots.map(s=>({...s,key:key(s.key),sourceKey:original.key,sceneKey:sceneKey??key(s.sceneKey),entityKeys:s.entityKeys.map(key),cues:s.cues.map(c=>({...c,key:key(c.key),speakerKey:key(c.speakerKey),voiceKey:key(c.voiceKey)})),requirements:s.requirements.map(r=>({...r,key:key(r.key),cueKey:key(r.cueKey)}))}));
  draft.shots.push(...shots);draft.adaptations.push(...local.adaptations.map(a=>({...a,sourceKey:original.key})));
 }
 draft.title=title;draft.diagnostics=[];
 if(previous){const rank=s=>{const own=previous.shots.findIndex(x=>x.key===s.key);return own>=0?own:previous.shots.findIndex(x=>selected.has(x.key)&&x.sourceKey===s.sourceKey&&x.start<=s.start&&x.end>=s.end);};draft.shots.sort((a,b)=>rank(a)-rank(b)||a.start-b.start);}
 else draft.shots.sort((a,b)=>sources.findIndex(s=>s.key===a.sourceKey)-sources.findIndex(s=>s.key===b.sourceKey)||a.start-b.start);return draft;
}
