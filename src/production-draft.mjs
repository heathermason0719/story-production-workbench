import {canonical,fail,hash,plain} from './contracts.mjs';

// Local organization keeps story lines and exact source ranges. Opening
// production metadata is not picture content; nonverbal sound rows attach to
// a picture within their own scene.
// These functions neither read a project nor run a model.
const sourceFields=['key','documentId','documentVersion','revisionId','contentHash','episodeId','name','start','end','branchId','episodeNumber','episodeName','selection'];
const kinds=new Set(['Character','Location','VoiceProfile']);
const cueKinds=new Set(['dialogue','narration','music','effect','ambience']);
const nonvisualKinds=new Set(['music','effect','ambience']);
const metadataKinds=new Set(['episode','title','declaration','production-note']);
const soundKinds=new Map([['旁白','narration'],['画外音','narration'],['解说','narration'],['独白','narration'],['VO','narration'],['V.O.','narration'],['音乐','music'],['配乐','music'],['BGM','music'],['音效','effect'],['声音','effect'],['SFX','effect'],['环境声','ambience'],['环境音','ambience']]);
const pointLength=value=>Array.from(value).length;
const bounded=value=>typeof value==='string'&&value.trim().length>0&&Buffer.byteLength(value)<=16384;
const identifier=value=>typeof value==='string'&&value.length>0&&value.length<=500;
const integer=Number.isSafeInteger;
const snapshot=source=>Object.fromEntries(sourceFields.filter(k=>Object.hasOwn(source,k)).map(k=>[k,structuredClone(source[k])]));
const exactRange=(x,s)=>integer(x?.start)&&integer(x?.end)&&x.start>=s.start&&x.end>x.start&&x.end<=s.end;
const within=(inner,outer)=>inner.start>=outer.start&&inner.end<=outer.end;
const intersects=(a,b)=>a.start<b.end&&b.start<a.end;
const slice=(source,start,end)=>Array.from(source.text).slice(start,end).join('');

function sourceProblems(sources){
 const issues=[];
 if(!Array.isArray(sources)||!sources.length||sources.length>30)return [{severity:'error',code:'INVALID_SOURCES',message:'请明确选择一至三十份已保存剧本。',sourceKey:null,start:null,end:null}];
 const keys=new Set();
 for(const s of sources){
  let valid=plain(s)&&identifier(s.key)&&identifier(s.documentId)&&identifier(s.revisionId)&&integer(s.documentVersion)&&s.documentVersion>0&&bounded(s.name)&&typeof s.text==='string'&&Buffer.byteLength(s.text)<=512*1024&&(s.episodeId===null||identifier(s.episodeId))&&integer(s.start)&&integer(s.end)&&s.start>=0&&s.end>s.start&&s.end<=pointLength(s.text);
  if(valid)valid=/^[a-f0-9]{64}$/.test(s.contentHash)&&hash(canonical({schema:'text/v1',text:s.text}))===s.contentHash;
  if(valid&&s.episodeNumber!==undefined)valid=integer(s.episodeNumber)&&s.episodeNumber>0;
  if(valid&&s.branchId!==undefined)valid=identifier(s.branchId);
  if(valid&&s.episodeName!==undefined)valid=bounded(s.episodeName);
  if(valid&&s.selection!==undefined)valid=plain(s.selection)&&identifier(s.selection.planId)&&identifier(s.selection.bindingId)&&['human','automatic'].includes(s.selection.origin);
  if(!valid||keys.has(s?.key))issues.push({severity:'error',code:'INVALID_SOURCE',message:'剧本来源、保存版本或所选范围无法核对，请重新选择。',sourceKey:identifier(s?.key)?s.key:null,start:null,end:null});
  if(valid)keys.add(s.key);
 }
 return issues;
}

function numeral(value){
 if(/^\d+$/.test(value))return Number(value);
 const digits={'零':0,'〇':0,'一':1,'二':2,'两':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9};let number=0,part=0;
 for(const char of value){if(char==='百'){number+=(part||1)*100;part=0;}else if(char==='十'){number+=(part||1)*10;part=0;}else if(Object.hasOwn(digits,char))part=digits[char];else return null;}return number+part;
}

function classify(text,{legacyEpisodeHeadings=false}={}){
 const clean=text.replace(/^#{1,6}\s*/,'').replace(/^\*\*(.*?)\*\*$/,'$1').trim();
 const episodeLine=legacyEpisodeHeadings?clean:clean.replace(/^【(.*)】$/,'$1');
 const episode=episodeLine.match(/^(?:第\s*([〇零一二两三四五六七八九十百\d]+)\s*集|EP(?:ISODE)?\.?\s*(\d+))(?:\s|[：:·—\-]|$)/i);
 if(episode)return {kind:'episode',number:numeral(episode[1]??episode[2]),label:clean};
 const explicit=/^(?:(?:第\s*[〇零一二两三四五六七八九十百\d]+\s*场|场次\s*[〇零一二两三四五六七八九十百\d]+|场景\s*[〇零一二两三四五六七八九十百\d]*|\d+\s*[-—.]\s*\d+)(?:\s|[：:·]|$)|(?:内景|外景|内外景|INT\.?|EXT\.?|INT\.?\/EXT\.?)(?:\s|[：:·.\-]|$))/i;
 if(explicit.test(clean)){
  const location=clean.replace(/^(?:第\s*[〇零一二两三四五六七八九十百\d]+\s*场|场次\s*[〇零一二两三四五六七八九十百\d]+|场景\s*[〇零一二两三四五六七八九十百\d]*|\d+\s*[-—.]\s*\d+)\s*[：:·]?\s*/,'').replace(/^(?:内外景|内景|外景|INT\.?\/EXT\.?|INT\.?|EXT\.?)\s*[：:·.\-]?\s*/i,'').replace(/(?:\s|[·—\-])(?:内外景|内景|外景|内外|内|外)\s*$/,'').replace(/(?:\s|[·—\-])(?:雨夜|雪夜|深夜|午后|正午|凌晨|日|夜|晨|傍晚|黄昏|清晨|白天|晚上|DAY|NIGHT)\s*$/i,'').trim();
  return {kind:'scene',label:clean,location:location||null};
 }
 const declaration=clean.match(/^(?:人物|角色|出场人物)\s*[：:]\s*(.*)$/);
 if(declaration)return {kind:'declaration',label:clean,entries:declaration[1]};
 const dialogue=clean.match(/^([^：:\n]{1,40}?)(?:\s*[（(]([^）)]*)[）)])?\s*[：:]\s*(\S[\s\S]*)$/);
 if(dialogue&&!/^[△▲（(]/.test(clean)){
  const label=dialogue[1].trim().replace(/^\*\*(.*)\*\*$/,'$1');
   if(/(?:说道|问道|回答|答道|说|问|答|喊)[：:]?$/.test(label))return {kind:'action',label:clean};
  // Natural prose before a colon is not sufficient evidence of a speaker.
  if(!/[，。！？!?；;]/.test(label)&&pointLength(label)<=24){
   const kind=soundKinds.get(label.toUpperCase())??soundKinds.get(label)??'dialogue';
   const colon=text.search(/[：:]/),wholeEmphasis=/^\*\*[^*]+\*\*$/.test(text),tail=text.slice(colon+1,wholeEmphasis?-2:undefined),leading=tail.length-tail.trimStart().length;
   const spoken=tail.trim();return {kind,label,instruction:dialogue[2]?.trim()??'',spoken,offset:pointLength(text.slice(0,colon+1+leading))};
  }
 }
 return {kind:'action',label:clean};
}

function linesOf(source,options){
 const points=Array.from(source.text),selected=points.slice(source.start,source.end).join(''),lines=[];let position=source.start;
 for(const raw of selected.split('\n')){
  const length=pointLength(raw),leading=pointLength(raw)-pointLength(raw.trimStart()),trimmed=raw.trim();
  if(trimmed){const line={start:position+leading,end:position+leading+pointLength(trimmed),text:trimmed,...classify(trimmed,options)};if(!lines.length&&line.kind==='action'&&/^#\s+\S/.test(trimmed))line.kind='title';lines.push(line);}
  position+=length+1;
 }
 // Only recognize a production preamble before a declared first scene.
 // Ordinary pre-scene dramatic prose (and a prose-only source) still makes shots.
 const firstScene=lines.findIndex(line=>line.kind==='scene');
 if(source.start===0&&firstScene>0)for(const line of lines.slice(0,firstScene)){
  if(/^(?:制作说明|制作备注|拍摄说明|拍摄备注|时长|预计时长|片长|类型|体裁|片型)\*{0,2}\s*[：:]/.test(line.text.replace(/^#{1,6}\s*|^\*\*/g,''))||
     /^(?:短片|微短剧|短剧|长片|纪录片)\s*[，,；;：:]\s*(?:总?时长(?:约|[：:])?|约|大约)\s*(?:[\d.]+|[〇零一二两三四五六七八九十百半]+)\s*(?:分钟|分半|秒|小时)/.test(line.label))line.kind='production-note';
 }
 return lines;
}

function shotDescriptionWithoutSound(source,shot,lines){
 const soundStarts=new Set(lines.filter(line=>nonvisualKinds.has(line.kind)&&within(line,shot)).map(line=>line.start));
 if(!soundStarts.size)return null;
 let position=shot.start;
 return slice(source,shot.start,shot.end).split('\n').filter(raw=>{
  const length=pointLength(raw),start=position+length-pointLength(raw.trimStart());position+=length+1;
  return !soundStarts.has(start);
 }).join('\n').trim();
}

// Natural quoted dialogue remains anchored to its actual occurrence. A simple
// attribution is checked when explicit; semantic attribution otherwise stays
// visible in the model proposal for human review, never guessed by same name.
export function productionQuotedSpeech(source){
 const text=slice(source,source.start,source.end),found=[];
 for(const m of text.matchAll(/“([^”\n]+)”|"([^"\n]+)"/g)){
  const spoken=m[1]??m[2],prefix=text.slice(0,m.index),suffix=text.slice(m.index+m[0].length),before=prefix.match(/(?:^|[。！？!?；;\n，,”"])\s*([\p{Script=Han}]{1,4}?|[A-Za-z·]{1,24}?)(?:(?:轻声|低声|大声|悄声|笑着|哭着|缓缓|又|再|接着))*(?:说道|问道|回答|答道|说|问|答|喊|道)[：:，,\s]*$/u),after=suffix.match(/^[，,。\s]*([\p{Script=Han}]{1,4}?|[A-Za-z·]{1,24}?)(?:(?:轻声|低声|大声|悄声|又|再))*(?:说道|问道|回答|答道|说|问|答|喊|道)(?=[。！？!?；;，,]|$)/u),speech=before||after||/(?:说道|问道|回答|答道|说|问|答|喊)[：:，,\s]*$/.test(prefix);
  const start=source.start+pointLength(prefix)+1;
  found.push({kind:'dialogue',label:before?.[1]??after?.[1]??null,spoken,start,end:start+pointLength(spoken),offset:0,natural:true,expected:!!speech});
 }
 return found;
}
export function productionSpeechOccurrences(source){
 const lines=linesOf(source),declared=lines.filter(l=>cueKinds.has(l.kind)).map(l=>({...l,start:l.start+l.offset,end:l.start+l.offset+pointLength(l.spoken),text:l.spoken}));
 return [...declared,...productionQuotedSpeech(source).filter(q=>q.expected&&!lines.some(l=>l.kind==='production-note'&&within(q,l))&&!declared.some(l=>q.start>=l.start&&q.end<=l.end)).map(q=>({...q,text:q.spoken}))];
}

function declaredAliases(line){
 if(line.kind!=='declaration')return [];
 const entries=[];let entry='',depth=0;
 for(const char of line.entries){if('（('.includes(char))depth++;if('）)'.includes(char))depth=Math.max(0,depth-1);if(!depth&&'、，,；;'.includes(char)){entries.push(entry);entry='';}else entry+=char;}entries.push(entry);
 return entries.map(value=>{const name=value.split(/[（(]/)[0].trim(),match=value.match(/[（(]\s*(?:又名|别名|昵称|化名)\s*[：:]?\s*([^）)]+)[）)]/);return {name,aliases:match?[...new Set(match[1].split(/[、，,\/]/).map(x=>x.trim()).filter(Boolean))]:[]};}).filter(x=>x.name&&pointLength(x.name)<=24);
}

/** Produce an editable local proposal without changing the source or inventing identities. */
export function buildProductionDraft(sources,{title='制作方案'}={}){
 const invalid=sourceProblems(sources);if(invalid.length)fail('PRODUCTION_SOURCE_INVALID',{issues:invalid});
 if(!bounded(title))fail('PRODUCTION_DRAFT_INVALID',{issues:[{severity:'error',code:'INVALID_TITLE',message:'请填写制作方案名称。',sourceKey:null,start:null,end:null}]});
 const draft={schema:'production-draft/v1',title,sources:sources.map(snapshot),entities:[],scenes:[],shots:[],adaptations:[],diagnostics:[]};
 for(const [sourceIndex,source]of sources.entries()){
  const prefix=`source-${sourceIndex+1}`,lines=linesOf(source),entities=new Map(),aliases=new Map();let scene=null,locationKey=null,sceneNumber=0,shotNumber=0,lastShot=null,openingSounds=[];
  const addEntity=(kind,name,line,parentKey=null,declared=[])=>{
   const identity=kind+'/'+name+'/'+(parentKey??'');if(entities.has(identity)){const entity=entities.get(identity);entity.aliases=[...new Set([...entity.aliases,...declared])];return entity;}
   const entity={key:`${prefix}-entity-${entities.size+1}`,kind,name,aliases:declared,parentKey,sourceKey:source.key,start:line.start,end:line.end,reference:null};entities.set(identity,entity);draft.entities.push(entity);return entity;
  };
  const bindAlias=(label,character)=>{if(!aliases.has(label))aliases.set(label,character);else if(aliases.get(label)!==character)aliases.set(label,null);};
  for(const line of lines)for(const declaration of declaredAliases(line)){
   const character=addEntity('Character',declaration.name,line,null,declaration.aliases);bindAlias(declaration.name,character);for(const alias of declaration.aliases)bindAlias(alias,character);
  }
  const openScene=(line,title)=>{
   if(scene)scene.end=line.start;
   scene={key:`${prefix}-scene-${++sceneNumber}`,sourceKey:source.key,title,start:line.start,end:source.end};draft.scenes.push(scene);locationKey=null;lastShot=null;openingSounds=[];
   if(line.kind==='scene'&&line.location)locationKey=addEntity('Location',line.location,line).key;
  };
  const attachCue=(shot,line)=>{
   let speaker=null,voice=null;
   if(line.kind==='dialogue'){
    speaker=aliases.get(line.label)??addEntity('Character',line.label,line);if(!aliases.has(line.label))aliases.set(line.label,speaker);shot.entityKeys.push(speaker.key);
    voice=addEntity('VoiceProfile',speaker.name+'的声音',line,speaker.key);
   }else if(line.kind==='narration')voice=addEntity('VoiceProfile',line.label+'声音',line);
   const cue={key:shot.key+'-cue-'+(shot.cues.length+1),kind:line.kind,start:line.start+line.offset,end:line.start+line.offset+pointLength(line.spoken),text:line.spoken,speakerKey:speaker?.key??null,voiceKey:voice?.key??null,instruction:line.instruction||({dialogue:'按照原文表达对白',narration:'按照原文表达旁白',music:'按此要求准备配乐',effect:'按此要求准备音效',ambience:'按此要求准备环境声'}[line.kind])};
   shot.cues.push(cue);
   shot.requirements.push({key:cue.key+'-audio',medium:'audio',cueKey:cue.key,description:cue.instruction});
  };
  for(const line of lines){
   if(metadataKinds.has(line.kind))continue;
   if(line.kind==='scene'){openScene(line,line.label);continue;}
   if(!scene)openScene({start:source.start,kind:'implicit'},'场次 1');
   if(nonvisualKinds.has(line.kind)){
    if(lastShot){lastShot.end=line.end;attachCue(lastShot,line);}else openingSounds.push(line);
    continue;
   }
   const shot={key:`${prefix}-shot-${++shotNumber}`,sourceKey:source.key,sceneKey:scene.key,start:openingSounds[0]?.start??line.start,end:line.end,description:line.text,entityKeys:locationKey?[locationKey]:[],cues:[],requirements:[]};
   shot.requirements.push({key:shot.key+'-image',medium:'image',cueKey:null,description:'为本镜头准备画面参考'},{key:shot.key+'-video',medium:'video',cueKey:null,description:'按本镜头画面与动作准备视频'});
   for(const sound of openingSounds)attachCue(shot,sound);
   openingSounds=[];
   if(cueKinds.has(line.kind))attachCue(shot,line);
   draft.shots.push(shot);lastShot=shot;
  }
 }
 draft.diagnostics=inspectProductionDraft(sources,draft).issues;return draft;
}

// A framing instruction only modifies how an intact line is photographed.
// This never gives the shot an adaptation range (which could suppress other
// checks such as word-for-word speech, coverage, speaker or source order).
const framingTerm=/^(?:(?:固定|手持|移动)?(?:大远景|远景|大全景|全景|中全景|中景|中近景|近景|大特写|特写|空镜|长镜头)|固定机位|固定镜头|仰拍|俯拍|平拍|跟拍|俯视|平视|仰视|(?:缓慢|慢慢|快速)?(?:推近|拉远|推进|后拉|摇镜|移镜|跟移|横移|升镜|降镜))$/u;
function framed(description,action){
 if(!action)return false;
 if(action.startsWith('△')&&description.startsWith('△')){
  action=action.slice(1).trimStart();description=description.slice(1).trimStart();
 }
 if(!action||!description.endsWith(action))return false;
 const lead=description.slice(0,-action.length).trim();
 if(lead.length>48||!/[。，：、,:.]$/u.test(lead))return false;
 const terms=lead.slice(0,-1).split(/[。，：、,:.]/u);
 return terms.length<=4&&terms.every(term=>framingTerm.test(term.trim()));
}
function preservesAction(source,shot,lines,options){
 const raw=slice(source,shot.start,shot.end).trim();
 if(shot.description===raw)return true;
 const action=shotDescriptionWithoutSound(source,shot,lines);
 return shot.description===action||Boolean(options?.allowCameraDirections&&
   (framed(shot.description,raw)||framed(shot.description,action)));
}
export function unchangedShotActions(sources,options){
 const byKey=new Map(sources.map(s=>[s.key,{source:s,lines:linesOf(s,options)}]));
 return shot=>{
  const item=byKey.get(shot.sourceKey);
  return Boolean(item&&bounded(shot.description)&&exactRange(shot,item.source)&&preservesAction(item.source,shot,item.lines,options));
 };
}

/** The inspector derives expected content from sources, never from saved diagnostics. */
export function inspectProductionDraft(sources,draft,options){
 const issues=sourceProblems(sources),coverage={sources:[],shots:0,cues:0,requirements:0};
 const add=(code,message,sourceKey=null,start=null,end=null,extra={},severity='error')=>issues.push({severity,code,message,sourceKey,start,end,...extra});
 if(issues.length)return {ok:false,issues,coverage};
 const sourceMap=new Map(sources.map(s=>[s.key,s])),lineMap=new Map(sources.map(s=>[s.key,linesOf(s,options)]));
 if(!plain(draft)||draft.schema!=='production-draft/v1'||!bounded(draft.title)||!['sources','entities','scenes','shots','adaptations','diagnostics'].every(k=>Array.isArray(draft[k]))){add('INVALID_DRAFT','制作提案结构不完整，请重新整理或恢复上一版。');return {ok:false,issues,coverage};}
 if(draft.sources.length!==sources.length||draft.sources.some((s,i)=>!plain(s)||canonical(s)!==canonical(snapshot(sources[i]))))add('SOURCE_IDENTITY_MISMATCH','提案引用的剧本或范围已经改变，请重新读取准确来源。');
 const entityMap=new Map(),sceneMap=new Map(),shotKeys=new Set(),cueKeys=new Set(),requirementKeys=new Set(),usedEntities=new Set(),validShots=[],allCues=[],adaptations=[];
 const validateKeys=(values,label)=>{
  if(!Array.isArray(values)||values.some(v=>!identifier(v))||new Set(values).size!==values.length){add('INVALID_REFERENCE_LIST',`${label}的引用不完整或重复。`);return false;}return true;
 };
 for(const adaptation of draft.adaptations){
  const source=sourceMap.get(adaptation?.sourceKey);
  if(!plain(adaptation)||!source||!exactRange(adaptation,source)||!bounded(adaptation.reason)){add('INVALID_ADAPTATION','改编说明需要准确原文范围和具体理由。',source?.key??null);continue;}
  adaptations.push(adaptation);add('EXPLICIT_ADAPTATION',`此处有明确改编：${Array.from(adaptation.reason).slice(0,160).join('')}`,source.key,adaptation.start,adaptation.end,{},'warning');
 }
 const adapted=(sourceKey,range)=>adaptations.some(a=>a.sourceKey===sourceKey&&within(range,a));
 for(const entity of draft.entities){
  const source=sourceMap.get(entity?.sourceKey);
  if(!plain(entity)||!identifier(entity.key)||entityMap.has(entity.key)||!kinds.has(entity.kind)||!bounded(entity.name)||!source||!exactRange(entity,source)||!Array.isArray(entity.aliases)||entity.aliases.some(x=>!bounded(x))||new Set(entity.aliases).size!==entity.aliases.length||(entity.parentKey!==null&&!identifier(entity.parentKey))){add('INVALID_ENTITY','人物、地点或声音身份信息不完整。',source?.key??null);continue;}
  if(entity.reference!==null&&(!plain(entity.reference)||!identifier(entity.reference.objectId)||!identifier(entity.reference.revisionId)||!/^[a-f0-9]{64}$/.test(entity.reference.contentHash)))add('INVALID_ENTITY_MAPPING','已有身份映射必须指向准确保存版本。',source.key,entity.start,entity.end);
  entityMap.set(entity.key,entity);
 }
 for(const entity of entityMap.values())if(entity.parentKey!==null){const parent=entityMap.get(entity.parentKey);if(entity.kind!=='VoiceProfile'||parent?.kind!=='Character'||parent.sourceKey!==entity.sourceKey)add('ENTITY_PARENT_MISMATCH','人物声音需要对应同一来源中明确的人物身份。',entity.sourceKey,entity.start,entity.end);}
 for(const scene of draft.scenes){
  const source=sourceMap.get(scene?.sourceKey);
  if(!plain(scene)||!identifier(scene.key)||sceneMap.has(scene.key)||!bounded(scene.title)||!source||!exactRange(scene,source)){add('INVALID_SCENE','场次范围或名称不完整。',source?.key??null);continue;}
  sceneMap.set(scene.key,scene);
 }
 for(const shot of draft.shots){
  const source=sourceMap.get(shot?.sourceKey),scene=sceneMap.get(shot?.sceneKey);
  if(!plain(shot)||!identifier(shot.key)||shotKeys.has(shot.key)||!source||!Array.isArray(shot.cues)||!Array.isArray(shot.requirements)){add('INVALID_SHOT','镜头信息不完整或身份重复。',source?.key??null);continue;}shotKeys.add(shot.key);
  if(!exactRange(shot,source)){add('SHOT_SOURCE_RANGE','镜头超出了所选剧本范围。',source.key,shot.start,shot.end,{shotKey:shot.key});continue;}
  validShots.push(shot);
  if(!scene||scene.sourceKey!==source.key||!within(shot,scene))add('SHOT_SCENE_MISMATCH','镜头与所属场次的原文范围不一致。',source.key,shot.start,shot.end,{shotKey:shot.key});
  if(!bounded(shot.description))add('SHOT_DESCRIPTION_REQUIRED','请保留镜头的画面与动作描述。',source.key,shot.start,shot.end,{shotKey:shot.key});
  else if(!preservesAction(source,shot,lineMap.get(source.key),options)&&!adapted(source.key,shot))add('ADAPTATION_REASON_REQUIRED','画面描述与原文不同，请说明这处改编的理由。',source.key,shot.start,shot.end,{shotKey:shot.key});
  if(validateKeys(shot.entityKeys,'镜头'))for(const key of shot.entityKeys){const entity=entityMap.get(key);if(!entity)add('ENTITY_REFERENCE_MISSING','镜头引用的人物或地点尚未登记。',source.key,shot.start,shot.end,{shotKey:shot.key});else {usedEntities.add(key);if(entity.sourceKey!==source.key&&!entity.reference)add('ENTITY_MAPPING_REQUIRED','跨稿使用人物或地点时，请明确对应的已有身份。',source.key,shot.start,shot.end,{shotKey:shot.key});}}
  for(const cue of shot.cues){
   if(!plain(cue)||!identifier(cue.key)||cueKeys.has(cue.key)||!cueKinds.has(cue.kind)||!bounded(cue.instruction)){add('INVALID_CUE','镜头的声音需求不完整或重复。',source.key,shot.start,shot.end,{shotKey:shot.key});continue;}cueKeys.add(cue.key);allCues.push({cue,shot,source});
   if(cue.start===null&&cue.end===null&&cue.text===null){if(['dialogue','narration'].includes(cue.kind))add('CUE_SOURCE_REQUIRED','对白和旁白必须有准确原文。',source.key,shot.start,shot.end,{shotKey:shot.key});}
   else if(!exactRange(cue,source)||!within(cue,shot))add('CUE_SOURCE_SCOPE','声音原文不在当前镜头的准确范围内。',source.key,cue.start,cue.end,{shotKey:shot.key});
   else if(typeof cue.text!=='string'||slice(source,cue.start,cue.end)!==cue.text)add('CUE_TEXT_MISMATCH','声音引文与该位置的原文不一致。',source.key,cue.start,cue.end,{shotKey:shot.key});
   if(cue.kind==='dialogue'){
    const speaker=entityMap.get(cue.speakerKey),voice=entityMap.get(cue.voiceKey);
    if(speaker?.kind!=='Character'||voice?.kind!=='VoiceProfile'||voice.parentKey!==speaker.key)add('DIALOGUE_SPEAKER_MISMATCH','对白的人物与声音身份不一致。',source.key,cue.start,cue.end,{shotKey:shot.key});
   }else if(cue.kind==='narration'&&entityMap.get(cue.voiceKey)?.kind!=='VoiceProfile')add('NARRATION_VOICE_REQUIRED','请为旁白明确声音身份。',source.key,cue.start,cue.end,{shotKey:shot.key});
   else if(cue.speakerKey!==null)add('CUE_SPEAKER_UNEXPECTED','非对白声音不应冒用对白人物。',source.key,cue.start,cue.end,{shotKey:shot.key});
   for(const key of [cue.speakerKey,cue.voiceKey])if(key!==null){const entity=entityMap.get(key);if(!entity)add('ENTITY_REFERENCE_MISSING','声音引用的身份尚未登记。',source.key,cue.start,cue.end,{shotKey:shot.key});else usedEntities.add(key);}
  }
  for(const requirement of shot.requirements){
   if(!plain(requirement)||!identifier(requirement.key)||requirementKeys.has(requirement.key)||!['image','video','audio'].includes(requirement.medium)||!bounded(requirement.description)){add('INVALID_REQUIREMENT','素材需求不完整或重复。',source.key,shot.start,shot.end,{shotKey:shot.key});continue;}requirementKeys.add(requirement.key);
   if(requirement.medium==='audio'&&(!identifier(requirement.cueKey)||!shot.cues.some(c=>c?.key===requirement.cueKey)))add('AUDIO_REQUIREMENT_CUE_REQUIRED','请为这项声音素材明确选择本镜中的对白或声音需求。',source.key,shot.start,shot.end,{shotKey:shot.key});
   if(requirement.medium!=='audio'&&requirement.cueKey!==null)add('VISUAL_REQUIREMENT_CUE_UNEXPECTED','图片与视频素材应对应镜头，不能冒用声音位置。',source.key,shot.start,shot.end,{shotKey:shot.key});
  }
 }
 for(const source of sources){
  // Older saved drafts may already contain a note as a picture or labelled
  // dialogue. Validate its original classification in that exact case.
  const lines=lineMap.get(source.key).map(line=>line.kind==='production-note'&&draft.shots.some(shot=>shot?.sourceKey===source.key&&exactRange(shot,source)&&within(line,shot))?{...line,...classify(line.text,options)}:line),shots=validShots.filter(x=>x.sourceKey===source.key),cues=allCues.filter(x=>x.source.key===source.key),declared=lines.filter(x=>cueKinds.has(x.kind)),quoted=productionQuotedSpeech(source).filter(q=>!lines.some(l=>l.kind==='production-note'&&within(q,l))).filter(q=>!declared.some(l=>q.start>=l.start+l.offset&&q.end<=l.start+l.offset+pointLength(l.spoken))),expected=[...declared,...quoted.filter(q=>q.expected)],points=Array.from(source.text),counts=new Uint16Array(source.end-source.start),content=new Uint8Array(counts.length),adaptationMask=new Uint8Array(counts.length),sceneRanges=[...sceneMap.values()].filter(s=>s.sourceKey===source.key);
  const declaredNames=new Map();for(const line of lines)for(const entity of declaredAliases(line))for(const label of [entity.name,...entity.aliases]){if(!declaredNames.has(label))declaredNames.set(label,new Set());declaredNames.get(label).add(entity.name);}
  const episodeHeadings=lines.filter(l=>l.kind==='episode'),expectedEpisode=source.episodeNumber??(source.episodeName?.match(/第\s*([〇零一二两三四五六七八九十百\d]+)\s*集/)?.[1]?numeral(source.episodeName.match(/第\s*([〇零一二两三四五六七八九十百\d]+)\s*集/)[1]):null);
  for(const line of episodeHeadings)if(source.episodeId===null||expectedEpisode!==null&&line.number!==expectedEpisode||new Set(episodeHeadings.map(x=>x.number)).size>1)add('EPISODE_BOUNDARY_MISMATCH','原文集标记与所选集不一致，请更正范围或选择正确剧本。',source.key,line.start,line.end);
  for(const line of lines.filter(l=>l.kind!=='scene'&&!metadataKinds.has(l.kind)))for(let i=line.start;i<line.end;i++)if(!/\s/u.test(points[i]))content[i-source.start]=1;
  for(const shot of shots)for(let i=shot.start;i<shot.end;i++)counts[i-source.start]++;
  for(const adaptation of adaptations.filter(a=>a.sourceKey===source.key))for(let i=adaptation.start;i<adaptation.end;i++)adaptationMask[i-source.start]=1;
  const addRuns=(code,message,predicate)=>{let start=null;for(let i=0;i<=counts.length;i++){if(i<counts.length&&predicate(i)){if(start===null)start=i;}else if(start!==null){add(code,message,source.key,start+source.start,i+source.start);start=null;}}};
  addRuns('SOURCE_COVERAGE_GAP','这段原文尚未进入镜头，也没有改编说明。',i=>content[i]&&counts[i]===0&&!adaptationMask[i]);
  addRuns('SOURCE_COVERAGE_OVERLAP','这段原文被重复分配到多个镜头。',i=>content[i]&&counts[i]>1);
  for(let i=1;i<shots.length;i++)if(shots[i].start<shots[i-1].start&&!adapted(source.key,shots[i]))add('SOURCE_ORDER_CHANGED','镜头顺序改变了原文顺序，请明确说明改编意图。',source.key,shots[i].start,shots[i].end,{shotKey:shots[i].key});
  for(let i=1;i<sceneRanges.length;i++)if(sceneRanges[i].start<sceneRanges[i-1].end)add('SCENE_RANGE_OVERLAP','场次范围互相重叠，请核对边界。',source.key,sceneRanges[i].start,sceneRanges[i].end);
  const declaredScenes=lines.filter(l=>l.kind==='scene');
  for(const [index,line]of declaredScenes.entries()){
   const original={start:line.start,end:declaredScenes[index+1]?.start??source.end};
   if(!sceneRanges.some(s=>s.start===original.start&&s.end===original.end)&&!adapted(source.key,original))add('SCENE_BOUNDARY_CHANGED','场次划分与原剧本不同，请保留原边界或说明这段范围的改编理由。',source.key,original.start,original.end);
  }
  for(const line of expected){
   const range={start:line.start+line.offset,end:line.start+line.offset+pointLength(line.spoken)},matches=cues.filter(({cue})=>cue.start===range.start&&cue.end===range.end&&cue.kind===line.kind&&cue.text===line.spoken);
   if(matches.length===0&&!adapted(source.key,range))add(line.kind==='dialogue'?'DIALOGUE_OCCURRENCE_MISSING':'SOUND_OCCURRENCE_MISSING','这一次出现的对白或声音没有准确进入需求。',source.key,range.start,range.end);
   if(matches.length>1)add('CUE_OCCURRENCE_DUPLICATE','同一处声音原文被重复使用。',source.key,range.start,range.end);
   for(const {cue,shot}of matches)if(line.kind==='dialogue'){
    const speaker=entityMap.get(cue.speakerKey),isAdapted=adapted(source.key,range);
    if((declaredNames.get(line.label)?.size??0)>1)add(isAdapted?'ENTITY_ALIAS_RESOLVED':'ENTITY_ALIAS_AMBIGUOUS',isAdapted?'此别名对应多个人物，当前按改编说明明确了本句身份。':'此别名对应多个人物，请明确本句身份并说明依据。',source.key,range.start,range.end,{shotKey:shot.key},isAdapted?'warning':'error');
    if(!speaker||speaker.sourceKey!==source.key&&!speaker.reference)add('DIALOGUE_SPEAKER_MISMATCH','这句对白的人物未明确登记到当前来源。',source.key,range.start,range.end,{shotKey:shot.key});
    else if(line.label!==null&&![speaker.name,...speaker.aliases].includes(line.label))add(isAdapted?'DIALOGUE_SPEAKER_ADAPTED':'DIALOGUE_SPEAKER_MISMATCH',isAdapted?'此处按改编说明更换了说话人，原对白仍保留用于核对。':'这句对白的说话人与原文不一致，请核对人物或明确别名。',source.key,range.start,range.end,{shotKey:shot.key},isAdapted?'warning':'error');
   }
  }
  for(const {cue,shot}of cues)if(['dialogue','narration'].includes(cue.kind)&&![...expected,...quoted].some(l=>l.kind===cue.kind&&cue.start===l.start+l.offset&&cue.end===l.start+l.offset+pointLength(l.spoken)))add('CUE_UNDECLARED_TEXT','此声音没有对应原文中的完整对白或旁白，需先明确来源。',source.key,cue.start,cue.end,{shotKey:shot.key});
  const requirementCount=shots.reduce((n,s)=>n+s.requirements.length,0);if(shots.length>100||cues.length>100||requirementCount>100)add('PLAN_ITEM_LIMIT','本次范围超过单份制作方案容量，请按场次缩小范围或分次整理。',source.key,source.start,source.end);
  const stats={sourceKey:source.key,start:source.start,end:source.end,substantiveCodePoints:0,coveredCodePoints:0,adaptedCodePoints:0,missingCodePoints:0,overlapCodePoints:0,shots:shots.length,cues:cues.length,requirements:requirementCount};
  for(let i=0;i<content.length;i++)if(content[i]){stats.substantiveCodePoints++;if(counts[i]>0)stats.coveredCodePoints++;else if(adaptationMask[i])stats.adaptedCodePoints++;else stats.missingCodePoints++;if(counts[i]>1)stats.overlapCodePoints++;}
  coverage.sources.push(stats);coverage.shots+=shots.length;coverage.cues+=cues.length;coverage.requirements+=requirementCount;
 }
 for(const entity of entityMap.values()){
  if(!usedEntities.has(entity.key))add('ENTITY_UNUSED','此身份暂未被镜头或声音使用，可保留作待确认资料。',entity.sourceKey,entity.start,entity.end,{},'warning');
  const sameName=[...entityMap.values()].filter(e=>e.key!==entity.key&&e.kind===entity.kind&&e.name===entity.name&&e.sourceKey!==entity.sourceKey);
  if(sameName.length&&!entity.reference)add('ENTITY_NAME_AMBIGUOUS','不同剧本出现同名身份，当前分别保留；如为同一人或地点，请明确映射。',entity.sourceKey,entity.start,entity.end,{},'warning');
 }
 if(!validShots.length)add('NO_PRODUCTION_SHOTS','所选范围没有可制作的正文，请选择包含动作或对白的场次。');
 return {ok:!issues.some(x=>x.severity==='error'),issues,coverage};
}

export function validateProductionDraft(sources,draft,options){
 const result=inspectProductionDraft(sources,draft,options);if(!result.ok)fail('PRODUCTION_DRAFT_INVALID',{issues:result.issues,coverage:result.coverage});return result;
}
