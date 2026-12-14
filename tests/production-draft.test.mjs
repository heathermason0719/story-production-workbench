import test from 'node:test';
import assert from 'node:assert/strict';
import {hash,canonical} from '../src/contracts.mjs';
import {buildProductionDraft,inspectProductionDraft,validateProductionDraft} from '../src/production-draft.mjs';

const source=(text,extra={})=>({key:'short',documentId:'document-a',documentVersion:1,revisionId:'revision-a',contentHash:hash(canonical({schema:'text/v1',text})),episodeId:null,name:'雨夜来信',text,start:0,end:Array.from(text).length,...extra});
const codes=(s,d)=>inspectProductionDraft(s,d).issues.map(x=>x.code);
const short=()=>source('# 第一场 外景·河边 夜\n△雨落在长椅上。\n小林：你听见了吗？🌧️\n小泽（轻声）：听见了。\n小林：你听见了吗？🌧️\n音效：远处一声汽笛。\n');

test('local preparation preserves exact Unicode dialogue occurrences, sound and zero-Episode scope',()=>{
 const s=short(),before=structuredClone(s),d=buildProductionDraft([s]);
 assert.deepEqual(s,before);assert.equal(d.schema,'production-draft/v1');assert.equal(d.sources[0].episodeId,null);assert.ok(!Object.hasOwn(d.sources[0],'text'));
 const lines=d.shots.flatMap(x=>x.cues).filter(c=>c.kind==='dialogue');assert.equal(lines.length,3);assert.equal(lines[0].text,lines[2].text);assert.notEqual(lines[0].start,lines[2].start);
 for(const c of lines)assert.equal(Array.from(s.text).slice(c.start,c.end).join(''),c.text);
 assert.equal(d.shots.flatMap(x=>x.cues).filter(c=>c.kind==='effect').length,1);assert.ok(d.entities.some(e=>e.kind==='Location'&&e.name==='河边'));assert.equal(validateProductionDraft([s],d).ok,true);
});

test('two episodes retain distinct same-name identities and original automatic selection metadata',()=>{
 const a=source('第1集\n第一场 内景·车站 日\n小林：等我。',{key:'ep1',episodeId:'episode-one',episodeNumber:1}),b=source('第2集\n第一场 外景·车站 夜\n小林：等我。',{key:'ep2',documentId:'document-b',revisionId:'revision-b',episodeId:'episode-two',episodeNumber:2,selection:{planId:'plan',bindingId:'binding',origin:'automatic'},branchId:'direction'}),d=buildProductionDraft([a,b]);
 const characters=d.entities.filter(e=>e.kind==='Character');assert.equal(characters.length,2);assert.notEqual(characters[0].key,characters[1].key);assert.equal(d.sources[1].selection.origin,'automatic');assert.equal(d.sources[1].branchId,'direction');assert.equal(inspectProductionDraft([a,b],d).ok,true);assert.ok(codes([a,b],d).includes('ENTITY_NAME_AMBIGUOUS'));
});

test('explicit aliases in one source join speaker references without guessing identities across sources',()=>{
 const s=source('人物：林夏（又名：小夏）\n第一场 内景·屋里 夜\n林夏：灯坏了。\n小夏：我来修。'),d=buildProductionDraft([s]),characters=d.entities.filter(e=>e.kind==='Character');
 assert.equal(characters.length,1);assert.equal(characters[0].name,'林夏');assert.deepEqual(characters[0].aliases,['小夏']);assert.equal(new Set(d.shots.flatMap(x=>x.cues).filter(c=>c.kind==='dialogue').map(c=>c.speakerKey)).size,1);assert.equal(validateProductionDraft([s],d).ok,true);
});

test('scene selection stays inside the selected exact range and carries complete scoped sources',()=>{
 const text='第一场 外景·河边 日\n甲：早安。\n第二场 内景·车站 夜\n乙：晚安。',start=Array.from(text.slice(0,text.indexOf('第二场'))).length,s=source(text,{start}),d=buildProductionDraft([s]);
 assert.equal(d.scenes.length,1);assert.ok(d.shots.every(x=>x.start>=start));assert.equal(d.shots.flatMap(x=>x.cues).filter(x=>x.kind==='dialogue').length,1);assert.equal(validateProductionDraft([s],d).ok,true);
});

test('independent inspection detects omitted action even when draft diagnostics falsely claim success',()=>{
 const s=short(),d=buildProductionDraft([s]);d.shots=d.shots.filter(x=>!x.description.includes('雨落'));d.diagnostics=[];
 assert.ok(codes([s],d).includes('SOURCE_COVERAGE_GAP'));assert.throws(()=>validateProductionDraft([s],d),e=>e.code==='PRODUCTION_DRAFT_INVALID'&&e.details.issues.some(i=>i.code==='SOURCE_COVERAGE_GAP'));
});

test('duplicate or reordered source coverage cannot pass by concatenating normalized dialogue',()=>{
 const s=short(),d=buildProductionDraft([s]);d.shots.push({...structuredClone(d.shots[0]),key:'copy'});assert.ok(codes([s],d).includes('SOURCE_COVERAGE_OVERLAP'));
 const ordered=buildProductionDraft([s]);[ordered.shots[0],ordered.shots[1]]=[ordered.shots[1],ordered.shots[0]];assert.ok(codes([s],ordered).includes('SOURCE_ORDER_CHANGED'));
});

test('repeated dialogue requires each source occurrence and the correct speaker',()=>{
 const s=short(),d=buildProductionDraft([s]),spoken=d.shots.filter(x=>x.cues.some(c=>c.kind==='dialogue')),first=spoken[0].cues[0],last=spoken[2].cues[0];last.start=first.start;last.end=first.end;
 assert.ok(codes([s],d).includes('CUE_SOURCE_SCOPE'));assert.ok(codes([s],d).includes('DIALOGUE_OCCURRENCE_MISSING'));
 const wrong=buildProductionDraft([s]),dialogue=wrong.shots.flatMap(x=>x.cues).filter(c=>c.kind==='dialogue');dialogue[0].speakerKey=dialogue[1].speakerKey;
 assert.ok(codes([s],wrong).includes('DIALOGUE_SPEAKER_MISMATCH'));
});

test('forged source identity, quote and cross-scope ranges are diagnosed separately',()=>{
 const s=short(),d=buildProductionDraft([s]);d.sources[0].revisionId='later-revision';assert.ok(codes([s],d).includes('SOURCE_IDENTITY_MISMATCH'));
 const quote=buildProductionDraft([s]);quote.shots[1].cues[0].text='不是原文';assert.ok(codes([s],quote).includes('CUE_TEXT_MISMATCH'));
 const range=buildProductionDraft([s]);range.shots[0].end=s.end+1;assert.ok(codes([s],range).includes('SHOT_SOURCE_RANGE'));
});

test('wrong or mixed episode headings block conversion rather than assigning another episode',()=>{
 const wrong=source('第2集\n甲：你来了。',{episodeId:'ep-one',episodeNumber:1}),d=buildProductionDraft([wrong]);assert.ok(codes([wrong],d).includes('EPISODE_BOUNDARY_MISMATCH'));assert.equal(inspectProductionDraft([wrong],d).ok,false);
 const mixed=source('第1集\n甲：早安。\n第2集\n甲：晚安。',{episodeId:'ep-one'});assert.ok(codes([mixed],buildProductionDraft([mixed])).includes('EPISODE_BOUNDARY_MISMATCH'));
});

test('changed visual description requires a bounded adaptation reason and remains visible',()=>{
 const s=short(),d=buildProductionDraft([s]),shot=d.shots[0];shot.description='从雨水的倒影推近长椅。';assert.ok(codes([s],d).includes('ADAPTATION_REASON_REQUIRED'));
 d.adaptations.push({sourceKey:s.key,start:shot.start,end:shot.end,reason:'保留雨和长椅，改为倒影开场。'});const result=validateProductionDraft([s],d);assert.ok(result.issues.some(x=>x.code==='EXPLICIT_ADAPTATION'&&x.severity==='warning'));
});

test('an explicitly omitted source span is reported as adapted, not silently counted as covered',()=>{
 const s=short(),d=buildProductionDraft([s]),shot=d.shots.shift();d.adaptations.push({sourceKey:s.key,start:shot.start,end:shot.end,reason:'开场雨景由下一镜环境表达。'});const result=inspectProductionDraft([s],d);
 assert.equal(result.ok,true);assert.ok(result.coverage.sources[0].adaptedCodePoints>0);assert.ok(result.coverage.sources[0].coveredCodePoints<result.coverage.sources[0].substantiveCodePoints);assert.ok(result.issues.some(x=>x.code==='EXPLICIT_ADAPTATION'));
});

test('empty adaptation reasons and unused or invalid entity references fail without losing source diagnostics',()=>{
 const s=short(),d=buildProductionDraft([s]);d.adaptations.push({sourceKey:s.key,start:0,end:1,reason:' '});assert.ok(codes([s],d).includes('INVALID_ADAPTATION'));
 const entity=buildProductionDraft([s]);entity.entities.push({...structuredClone(entity.entities[0]),key:'unused'});assert.ok(codes([s],entity).includes('ENTITY_UNUSED'));
 const invalid=buildProductionDraft([s]);invalid.shots[0].entityKeys.push('does-not-exist');assert.ok(codes([s],invalid).includes('ENTITY_REFERENCE_MISSING'));
});

test('known narrative and nonverbal sound labels are not mistaken for character names',()=>{
 const s=source('第一场 外景·海边 晨\n旁白：那年，他还年轻。\n音乐：舒缓钢琴。\n环境声：海浪。\n（他合上信。）'),d=buildProductionDraft([s]);
 assert.deepEqual(d.shots.flatMap(x=>x.cues).map(c=>c.kind),['narration','music','ambience']);assert.equal(d.entities.filter(e=>e.kind==='Character').length,0);assert.equal(validateProductionDraft([s],d).ok,true);
});

test('preparation is deterministic and does not truncate a source exceeding AV limits',()=>{
 const s=source(Array.from({length:101},(_,i)=>`画面${i}。`).join('\n')),d=buildProductionDraft([s]);assert.equal(d.shots.length,101);assert.ok(codes([s],d).includes('PLAN_ITEM_LIMIT'));assert.deepEqual(buildProductionDraft([short()]),buildProductionDraft([short()]));
});

test('malformed source or draft returns structured diagnostic and cannot crash the inspector',()=>{
 const s=short();for(const draft of [null,{},[],{schema:'production-draft/v1',sources:null}, {...buildProductionDraft([s]),shots:[null]}]){const result=inspectProductionDraft([s],draft);assert.equal(result.ok,false);assert.ok(result.issues.length);}
 assert.throws(()=>buildProductionDraft([{...s,contentHash:'0'.repeat(64)}]),e=>e.code==='PRODUCTION_SOURCE_INVALID');
 assert.equal(inspectProductionDraft([{...s,start:-1}],buildProductionDraft([s])).ok,false);
});

test('a shared alias does not silently choose the last declared character',()=>{
 const s=source('人物：林夏（又名：小夏）、夏晴（又名：小夏）\n小夏：是我。'),d=buildProductionDraft([s]);
 const result=inspectProductionDraft([s],d);assert.equal(result.ok,false);assert.ok(result.issues.some(i=>i.code==='ENTITY_ALIAS_AMBIGUOUS'));
 const cue=d.shots.flatMap(x=>x.cues)[0],speaker=d.entities.find(e=>e.kind==='Character'&&e.name==='林夏');cue.speakerKey=speaker.key;
 const voice=d.entities.find(e=>e.key===cue.voiceKey);voice.parentKey=speaker.key;
 d.adaptations.push({sourceKey:s.key,start:cue.start,end:cue.end,reason:'本场的小夏特指林夏；夏晴的别名在其他场次使用。'});
 assert.equal(validateProductionDraft([s],d).ok,true);
});

test('plain declared cast and repeated alias declarations preserve every explicit identity',()=>{
 const s=source('人物：林夏、夏晴（女，二十岁）\n角色：林夏（昵称：小夏）\n角色：林夏（化名：阿夏）\n小夏：灯亮了。\n阿夏：进来吧。'),d=buildProductionDraft([s]),characters=d.entities.filter(e=>e.kind==='Character');
 assert.deepEqual(characters.map(c=>c.name),['林夏','夏晴']);assert.deepEqual(characters[0].aliases,['小夏','阿夏']);
 assert.equal(new Set(d.shots.flatMap(x=>x.cues).map(c=>c.speakerKey)).size,1);assert.equal(validateProductionDraft([s],d).ok,true);
});

test('exact adapted speaker reassignment is visible while the original dialogue quote remains immutable',()=>{
 const s=source('甲：等我。\n乙：好的。'),d=buildProductionDraft([s]),first=d.shots[0].cues[0],second=d.shots[1].cues[0];first.speakerKey=second.speakerKey;first.voiceKey=second.voiceKey;
 assert.ok(codes([s],d).includes('DIALOGUE_SPEAKER_MISMATCH'));
 d.adaptations.push({sourceKey:s.key,start:first.start,end:first.end,reason:'两句改为由乙接连说出，原对白仍保留用于核对。'});
 first.instruction='实际配音改为：你等我。';const result=validateProductionDraft([s],d);assert.ok(result.issues.some(i=>i.code==='DIALOGUE_SPEAKER_ADAPTED'&&i.severity==='warning'));
 first.text='你等我。';assert.ok(codes([s],d).includes('CUE_TEXT_MISMATCH'));
});

test('merged shots and an explicitly reordered scene retain complete original occurrence coverage',()=>{
 const s=source('第一场 内景·屋内 夜\n甲走进房间。\n甲：好久不见。\n乙：是啊。'),d=buildProductionDraft([s]),a=d.shots[0],b=d.shots[1];
 a.end=b.end;a.description=Array.from(s.text).slice(a.start,a.end).join('');a.cues.push(...b.cues);a.entityKeys=[...new Set([...a.entityKeys,...b.entityKeys])];a.requirements.push(...b.requirements);d.shots.splice(1,1);
 assert.equal(validateProductionDraft([s],d).ok,true);
 d.shots.reverse();assert.ok(codes([s],d).includes('SOURCE_ORDER_CHANGED'));d.adaptations.push({sourceKey:s.key,start:d.scenes[0].start,end:d.scenes[0].end,reason:'先听见乙的回应，再回到甲进门的镜头。'});assert.equal(validateProductionDraft([s],d).ok,true);
});

test('Markdown whole-line emphasis is not spoken aloud but source offsets still select exact words',()=>{
 const s=source('### 第一场 外景·街头 夜\n**甲：你好。🌙**\n**乙**：晚安。'),d=buildProductionDraft([s]),cues=d.shots.flatMap(x=>x.cues);
 assert.deepEqual(cues.map(c=>c.text),['你好。🌙','晚安。']);for(const c of cues)assert.equal(Array.from(s.text).slice(c.start,c.end).join(''),c.text);assert.equal(validateProductionDraft([s],d).ok,true);
});

test('opening title and cast remain source metadata, not scenes or media demands',()=>{
 const s=source('# 雨停以前\n人物：林夏（又名：小夏）、夏晴\n## 第一场 老街·雨夜·外\n小夏：灯亮了。\n## 第二场 仓库·夹层·深夜·内\n夏晴：进来吧。'),d=buildProductionDraft([s]);
 assert.equal(d.scenes.length,2);assert.equal(d.shots.length,2);assert.ok(d.shots.every(s=>!s.description.includes('人物：')&&!s.description.includes('雨停以前')));
 assert.deepEqual(d.entities.filter(e=>e.kind==='Location').map(e=>e.name),['老街','仓库·夹层']);assert.equal(validateProductionDraft([s],d).ok,true);
});

test('nested malformed scene, entity, cue and reference shapes produce diagnostics without throwing',()=>{
 const s=short(),variants=[];
 for(const field of ['entities','scenes','shots','adaptations'])for(const value of [null,0,'',[],{}]){const d=buildProductionDraft([s]);d[field]=[value];variants.push(d);}
 for(const field of ['cues','requirements'])for(const value of [null,0,'',[],{}]){const d=buildProductionDraft([s]);d.shots[1][field]=[value];variants.push(d);}
 for(const field of ['entityKeys'])for(const value of [null,0,'',{},[null],[{}]]){const d=buildProductionDraft([s]);d.shots[1][field]=value;variants.push(d);}
 for(const value of [null,0,'',{},[null]]){const d=buildProductionDraft([s]);d.entities[0].aliases=value;variants.push(d);}
 for(const d of variants){const result=inspectProductionDraft([s],d);assert.equal(result.ok,false);assert.ok(result.issues.some(x=>x.severity==='error'));}
});

test('audio demands explicitly target one sound cue and cannot pass as a silent shot-level demand',()=>{
 const s=short(),draft=buildProductionDraft([s]),shot=draft.shots.find(s=>s.cues.length),audio=shot.requirements.find(r=>r.medium==='audio');
 assert.equal(audio.cueKey,shot.cues[0].key);
 audio.cueKey=null;assert.ok(codes([s],draft).includes('AUDIO_REQUIREMENT_CUE_REQUIRED'));
 audio.cueKey='another-shot-cue';assert.ok(codes([s],draft).includes('AUDIO_REQUIREMENT_CUE_REQUIRED'));
 const good=buildProductionDraft([s]);assert.equal(validateProductionDraft([s],good).ok,true);
});

test('dropping or merging a source scene boundary requires an explicit bounded adaptation',()=>{
 const s=source('第一场 外景·车站 夜\n甲：等我。\n第二场 内景·屋里 夜\n甲：我回来了。'),d=buildProductionDraft([s]),second=structuredClone(d.scenes[1]);
 d.scenes[0].end=second.end;d.scenes.pop();for(const shot of d.shots)shot.sceneKey=d.scenes[0].key;
 assert.ok(codes([s],d).includes('SCENE_BOUNDARY_CHANGED'));
 d.adaptations.push({sourceKey:s.key,start:d.scenes[0].start,end:d.scenes[0].end,reason:'本次将两场合为连续空间，保留两次对白并明确展示改编。'});
 assert.equal(inspectProductionDraft([s],d).ok,true);
});

test('bracket and plain episode headings preserve Unicode speech without becoming shots',()=>{
 for(const heading of ['【第1集】','【第一集】','第1集','第一集']){
  const text=heading+'\r\n第一场 内景·修钟铺 夜\r\n林晚：🌧️今晚就交给你。',s=source(text,{episodeId:'episode-one',episodeNumber:1}),d=buildProductionDraft([s]);assert.ok(!d.shots.some(shot=>shot.description===heading));assert.equal(inspectProductionDraft([s],d).ok,true);const cue=d.shots.flatMap(s=>s.cues)[0];assert.equal(Array.from(text).slice(cue.start,cue.end).join(''),'🌧️今晚就交给你。');
 }
 const s=source('第一场 内景·铺子 夜\n林晚：他说“【第1集】”，并不是标题。\n△第一集只是他提到的名称。'),d=buildProductionDraft([s]);assert.equal(d.shots.length,2);assert.equal(inspectProductionDraft([s],d).ok,true);
 const mixed=source('【第1集】\n第一场 外景·街口 夜\n甲：走。\n【第2集】\n第二场 内景·铺子 日\n甲：停。');assert.ok(codes([mixed],buildProductionDraft([mixed])).includes('EPISODE_BOUNDARY_MISMATCH'));
});

test('capacity independently counts requirements and cues per source while preserving the 100 boundary',()=>{
 const s=source('第一场 内景·铺子 夜\n'+Array.from({length:100},(_,i)=>'林晚：第'+i+'次钟响。').join('\n')),d=buildProductionDraft([s]);for(const shot of d.shots)shot.requirements=[];assert.equal(inspectProductionDraft([s],d).ok,true);
 d.shots[0].requirements=Array.from({length:101},(_,i)=>({key:'need-'+i,medium:'image',description:'明确的合成图片需求',cueKey:null}));let result=inspectProductionDraft([s],d);assert.equal(result.coverage.sources[0].shots,100);assert.equal(result.coverage.sources[0].cues,100);assert.equal(result.coverage.sources[0].requirements,101);assert.ok(result.issues.some(i=>i.code==='PLAN_ITEM_LIMIT'));
 d.shots[0].requirements.pop();assert.equal(inspectProductionDraft([s],d).ok,true);
 const more=source(s.text+'\n林晚：最后一次。'),extra=buildProductionDraft([more]),a=extra.shots[0],b=extra.shots[1];a.end=b.end;a.description=Array.from(more.text).slice(a.start,a.end).join('').trim();a.cues.push(...b.cues);extra.shots.splice(1,1);for(const shot of extra.shots)shot.requirements=[];result=inspectProductionDraft([more],extra);assert.equal(result.coverage.sources[0].shots,100);assert.equal(result.coverage.sources[0].cues,101);assert.equal(result.coverage.sources[0].requirements,0);assert.ok(result.issues.some(i=>i.code==='PLAN_ITEM_LIMIT'));
});

test('local preparation retains opening production notes as metadata and anchors standalone sound without picture demands',()=>{
 const text='# 最后一格\r\n短片，约五分钟。两名演员，一间档案室。钟声、录音机和投递口承担画外信息。\r\n制作说明：无外景。\r\n人物：许宁、周师傅\r\n第一场 内景·档案室 夜\r\n环境声：雨。\r\n△许宁倒带。🌧️\r\n音效：投递口响两下。\r\n音乐（很轻）：钢琴。\r\n第二场 内景·走廊 夜\r\n周师傅：我听见了。\r\n音效：回声。';
 const s=source(text),d=buildProductionDraft([s]),shots=d.shots;
 assert.equal(d.scenes.length,2);
 assert.deepEqual(shots.map(x=>x.description),['△许宁倒带。🌧️','周师傅：我听见了。']);
 assert.deepEqual(shots.map(x=>x.cues.map(c=>c.kind)),[['ambience','effect','music'],['dialogue','effect']]);
 assert.deepEqual(shots.map(x=>x.requirements.map(r=>r.medium)),[['image','video','audio','audio','audio'],['image','video','audio','audio']]);
 assert.equal(shots[0].cues[2].instruction,'很轻');
 for(const shot of shots)for(const cue of shot.cues){
  assert.ok(shot.start<=cue.start&&cue.end<=shot.end);
  assert.equal(Array.from(s.text).slice(cue.start,cue.end).join(''),cue.text);
 }
 assert.equal(inspectProductionDraft([s],d).ok,true);
 const missing=structuredClone(d);missing.shots[0].cues.splice(1,1);
 assert.ok(codes([s],missing).includes('SOUND_OCCURRENCE_MISSING'));
});

test('a meaningful unlabelled opening and unstructured prose still make pictures',()=>{
 for(const text of ['远处的门开了。\n第一场 内景·档案室 夜\n许宁：是谁？','那天夜里，许宁一个人守档案室。\n门外有人敲了两下。']){
  const s=source(text),d=buildProductionDraft([s]);assert.deepEqual(d.shots.map(x=>x.description),text.split('\n').filter(x=>!x.startsWith('第一场')));assert.equal(inspectProductionDraft([s],d).ok,true);
 }
});

test('a sound-only scene does not borrow a picture from a different scene',()=>{
 const s=source('第一场 内景·档案室 夜\n音效：钟响。\n第二场 内景·走廊 夜\n△许宁开门。'),d=buildProductionDraft([s]);
 assert.deepEqual(d.shots.map(x=>x.description),['△许宁开门。']);
 assert.ok(codes([s],d).includes('SOUND_OCCURRENCE_MISSING'));
});

test('a camera note can frame an intact action without excusing any changed words, cues or order',()=>{
 const s=source('第一场 内景·理发店 夜\n△镜子里，空椅子高了一截。🌒\n音效：一声轻响。\n她关了灯。\n小林：别忘了我。');
 const d=buildProductionDraft([s]),shot=d.shots[0],action=shot.description;
 const review=()=>inspectProductionDraft([s],d,{allowCameraDirections:true});
 for(const framing of ['固定全景。','固定机位，特写。','近景：','俯拍，缓慢推近。\n']){
  shot.description=framing+action;
  assert.equal(review().ok,true,framing);
  assert.ok(codes([s],d).includes('ADAPTATION_REASON_REQUIRED'),'historical validation stays strict');
 }
 shot.description='△固定全景。'+action.slice(1);
 assert.equal(review().ok,true);
 for(const description of ['固定全景。'+action.replace('空椅子','新椅子'),'她离开。'+action,'固定全景。'+action.slice(0,-2),'固定全景。']){
  shot.description=description;
  assert.ok(review().issues.some(i=>i.code==='ADAPTATION_REASON_REQUIRED'),description);
 }
 shot.description='固定全景。'+action;
 const last=d.shots.at(-1),cue=last.cues[0];
 cue.text='改台词';
 assert.ok(review().issues.some(i=>i.code==='CUE_TEXT_MISMATCH'));
 last.cues=[];
 assert.ok(review().issues.some(i=>i.code==='DIALOGUE_OCCURRENCE_MISSING'));
 shot.cues=[];
 assert.ok(review().issues.some(i=>i.code==='SOUND_OCCURRENCE_MISSING'));
 d.shots.reverse();
 assert.ok(review().issues.some(i=>i.code==='SOURCE_ORDER_CHANGED'));
 assert.deepEqual(d.adaptations,[]);
});
