import { test } from 'node:test';
import { assert } from './support.mjs';
import { parseLegacy } from '../src/legacy-parser.mjs';

const namespace = '11111111-1111-4111-8111-111111111111';
const json = JSON.stringify({
  format_version: 1,
  title: '审计合成样本',
  characters: [{ name: '小林', variants: ['常服'] }],
  scenes: [{ name: '书房', variants: ['日'] }],
  episodes: [{ ep_num: 1, title: '测试集', scenes: [{
    scene_num: '1-1', location: '书房', time_of_day: '日', interior: '内',
    shots: [{ duration: 5, characters: [{ name: '小林', variant: '常服' }], scene_variant: '日', lines: [
      { type: 'action', content: '小林推门' }, { type: 'dialogue', speaker: '小林', content: '你好' }
    ] }]
  }] }]
});
const source = (content = json) => ({ namespace, sourceProject:"legacy-project", sourceSnapshot:"snapshot-1", format: 'legacy-json-v1', files: [{ sourceKey: 'export-a', path: 'export.json', content }] });

// Would fail if a JSON export loses source order, provenance, or dependency references.
test('legacy JSON maps registry, scene and shot facts into deterministic text entities', () => {
  const result = parseLegacy(source());
  assert.equal(result.diagnostics.filter(d => d.severity === 'error').length, 0);
  assert.equal(result.files[0].hash.length, 64);
  const episode = result.entities.find(e => e.kind === 'Episode');
  const scene = result.entities.find(e => e.semanticType === 'StoryScene');
  const shot = result.entities.find(e => e.kind === 'Shot');
  assert.equal(episode.displayNumber, 1);
  assert.equal(scene.parentKey, episode.key);
  assert.equal(shot.parentKey, episode.key);
  assert.equal(scene.content.schema, 'text/v1');
  assert.match(shot.content.text, /"index":0/);
  assert.match(shot.content.text, /"duration":5/);
  assert.ok(shot.refs.some(ref => ref.role === 'scene' && ref.key === scene.key));
  assert.ok(shot.refs.some(ref => ref.role === 'character'));
  assert.ok(shot.refs.some(ref => ref.role === 'location-variant' && result.entities.some(e=>e.key===ref.key&&e.semanticType==='LocationVariant')));
  assert.equal(new Set(result.entities.map(e => e.key)).size, result.entities.length);
  assert.equal(result.topology, result.entities.map(e => e.key).join('\n'));
});

// Would fail if markdown code fences, duplicate JSON keys, or invalid semantic links are accepted silently.
test('legacy JSON parses one fenced document and reports rejectable malformed facts with source locations', () => {
  const fenced = `notes\n\`\`\`json\n${json}\n\`\`\``;
  assert.equal(parseLegacy(source(fenced)).entities.filter(e => e.kind === 'Episode').length, 1);
  const bad = JSON.stringify({ ...JSON.parse(json), episodes: [{ ep_num: 1, title: 'x', scenes: [{ scene_num: '2-1', location: '未知', shots: [{ duration: 16, characters: [], lines: [] }] }] }] });
  const result = parseLegacy(source(bad));
  assert.ok(result.diagnostics.some(d => d.code === 'SCENE_EPISODE_MISMATCH' && d.pointer));
  assert.ok(result.diagnostics.some(d => d.code === 'UNKNOWN_LOCATION'));
  assert.ok(result.diagnostics.some(d => d.code === 'DURATION_REVIEW_REQUIRED'));
  assert.ok(result.diagnostics.some(d => d.code === 'EMPTY_SHOT'));
  const duplicate = parseLegacy(source('{"format_version":1,"format_version":1}'));
  assert.ok(duplicate.diagnostics.some(d => d.code === 'INVALID_JSON'));
});

// Would fail if writer file names are treated as identity or missing explicit revision metadata is guessed.
test('writer text keeps explicit document identity and rejects ambiguous same document versions', () => {
  const writer = { namespace, sourceProject:"legacy-project", sourceSnapshot:"snapshot-1", format: 'writer-text', files: [
    { sourceKey: 'writer-a', path: '第1集-v1-终稿.txt', content: '正文原样保留', documentKey: 'episode-one', version: 1, episodeNumber: 1 },
    { sourceKey: 'writer-b', path: 'renamed.txt', content: '另一个版本', documentKey: 'episode-one', version: 1, episodeNumber: 1 }
  ] };
  const result = parseLegacy(writer);
  const doc = result.entities.find(e => e.kind === 'Document');
  assert.equal(doc.key, `${namespace}:document:episode-one`);
  assert.equal(doc.sourceVersion, 1);
  assert.equal(doc.content.text, '正文原样保留');
  assert.ok(result.diagnostics.some(d => d.code === 'DUPLICATE_DOCUMENT_VERSION'));
});

// Would fail if the distinct published A/B grammars lose repeated dialogue or invent character facts.
test('legacy text A and B preserve ordered source lines while leaving unregistered speakers unresolved', () => {
  const a = parseLegacy({ namespace, sourceProject:"legacy-project", sourceSnapshot:"snapshot-1", format: 'legacy-text-a', files: [{ sourceKey: 'a', path: 'a.md', content: '# 第 1 集 · 《标题》\n### 场景 1-1 · 书房(日 / 内)\n**镜 1【特写 · 3s】**\n[对白]小林(低声):你好\n[对白]小林(低声):再见\n[旁白]门缓缓打开' }] });
  const aShot = a.entities.find(e => e.kind === 'Shot');
  assert.equal(aShot.duration, 3);
  assert.match(aShot.content.text, /再见/);
  assert.equal(a.entities.filter(e => e.kind === 'Character').length, 0);
  assert.ok(a.diagnostics.some(d => d.code === 'UNRESOLVED_SPEAKER' && d.line === 4));
  const b = parseLegacy({ namespace, sourceProject:"legacy-project", sourceSnapshot:"snapshot-1", format: 'legacy-text-b', files: [{ sourceKey: 'b', path: 'b.txt', content: '【第1集：标题】\n场景 1-1 书房 日 内\n△小林推门\n小林（低声）：你好\nbeat_0001 | 13s\n小林（低声）：再见\n【本集结尾钩子：秘密】' }] });
  assert.equal(b.entities.find(e => e.kind === 'Shot').duration, 13);
  assert.match(b.entities.find(e => e.kind === 'Shot').content.text, /再见/);
  assert.ok(b.diagnostics.filter(d => d.code === 'UNRESOLVED_SPEAKER').length === 2);
});

// Would fail if malformed source claims can throw, silently degrade to visual text, or create an empty import.
test('strict source envelopes and malformed nested legacy facts are rejected as diagnostics', () => {
  assert.throws(() => parseLegacy({ namespace, sourceProject:"legacy-project", sourceSnapshot:"snapshot-1", format: 'legacy-json-v1', files: [{ sourceKey: 'a', path: '../escape.json', content: json }] }), e => e.code === 'INVALID_IMPORT_SOURCE');
  assert.throws(() => parseLegacy({ namespace, sourceProject:"legacy-project", sourceSnapshot:"snapshot-1", format: 'legacy-json-v1', files: [{ sourceKey: 'same', path: 'a.json', content: json }, { sourceKey: 'same', path: 'b.json', content: json }] }), e => e.code === 'INVALID_IMPORT_SOURCE');
  const malformed = JSON.stringify({ format_version: 1, characters: [], scenes: [], episodes: [{ ep_num: 1, scenes: [null, { scene_num: '1-1', location: 'x', shots: [{ duration: 5, characters: [], lines: [{ type: 'dialogue', content: '话' }] }] }] }] });
  const result = parseLegacy(source(malformed));
  assert.ok(result.diagnostics.some(d => d.code === 'INVALID_SCENE'));
  assert.ok(result.diagnostics.some(d => d.code === 'INVALID_SPEAKER'));
  assert.doesNotThrow(() => parseLegacy(source(JSON.stringify({ format_version: 1, characters: [], scenes: [], episodes: [] }))));
  assert.ok(parseLegacy(source(JSON.stringify({ format_version: 1, characters: [], scenes: [], episodes: [] }))).diagnostics.some(d => d.code === 'EMPTY_IMPORT'));
  const text = parseLegacy({ namespace, sourceProject:"legacy-project", sourceSnapshot:"snapshot-1", format: 'legacy-text-a', files: [{ sourceKey: 'a', path: 'a.md', content: '# 第 1 集 · 《标题》\n### 场景 1-1 · 书房(日 / 内)\n**镜 1【特写 · -3s】**\n[对白]小林:' }] });
  assert.ok(text.diagnostics.some(d => d.code === 'INVALID_DURATION'));
  assert.ok(text.diagnostics.some(d => d.code === 'INVALID_DIALOGUE'));
});

// Would fail if duplicate aliases/appearances silently change the dependency graph or optional variants are invented.
test('registry aliases, appearance refs, optional variants and line fields remain explicit', () => {
  const input = { format_version: 1, characters: [{ name: '甲', aliases: ['甲'], variants: '常服' }, { name: '乙', aliases: ['甲'] }], scenes: [{ name: '屋', variants: [] }], episodes: [{ ep_num: 1, scenes: [{ scene_num: '1-1', location: '屋', shots: [{ duration: 5, characters: [{ name: '甲' }, { name: '甲' }], lines: [{ type: 'dialogue', speaker: '甲', content: '你好', extra: true }] }] }] }] };
  const result = parseLegacy(source(JSON.stringify(input)));
  for (const code of ['DUPLICATE_ALIAS', 'ALIAS_CONFLICT', 'INVALID_VARIANTS', 'DUPLICATE_APPEARANCE', 'VARIANT_NOT_PROVIDED', 'UNKNOWN_FIELD']) assert.ok(result.diagnostics.some(d => d.code === code));
  const shot = result.entities.find(e => e.kind === 'Shot');
  assert.equal(shot.refs.filter(r => r.role === 'character').length, 1);
});

// Would fail if A/B headings silently merge duplicate numbers, mismatch scene parents, or accept empty shots.
test('legacy text detects duplicate episode and scene headings, scene parent mismatch, and empty shots', () => {
  const content = '# 第 1 集 · 《一》\n### 场景 2-1 · 屋(日 / 内)\n**镜 1【近景 · 3s】**\n# 第 1 集 · 《二》\n### 场景 1-1 · 屋(日 / 内)\n**镜 2【近景 · 3s】**';
  const result = parseLegacy({ namespace, sourceProject:"legacy-project", sourceSnapshot:"snapshot-1", format: 'legacy-text-a', files: [{ sourceKey: 'a', path: 'a.md', content }] });
  for (const code of ['SCENE_EPISODE_MISMATCH', 'DUPLICATE_EPISODE', 'EMPTY_SHOT']) assert.ok(result.diagnostics.some(d => d.code === code));
  const noState = parseLegacy({ namespace, sourceProject:"legacy-project", sourceSnapshot:"snapshot-1", format: 'legacy-text-b', files: [{ sourceKey: 'b', path: 'b.txt', content: '【第1集：一】\n场景 1-1 屋 日 内\nbeat_0001 | 3s\n小林：你好' }] });
  assert.match(noState.entities.find(e => e.kind === 'Shot').content.text, /小林/);
});

test('multiline writer bodies and long dialogue stay intact; malformed line containers diagnose instead of throwing', () => {
  const body='# 原稿\n\n'+ '长正文。'.repeat(180);
  const writer={namespace,sourceProject:'W',sourceSnapshot:'v1',format:'writer-text',files:[{sourceKey:'v1',path:'剧本/v1.md',documentKey:'script',version:1,episodeNumber:null,content:body}]};
  const parsed=parseLegacy(writer);
  assert.equal(parsed.diagnostics.filter(d=>d.severity==='error').length,0);
  assert.equal(parsed.entities[0].content.text,body);
  for(const malformed of [null,{},42,'text']) {
    const value=JSON.parse(json);value.episodes[0].scenes[0].shots[0].lines=malformed;
    assert.ok(parseLegacy(source(JSON.stringify(value))).diagnostics.some(d=>d.code==='EMPTY_SHOT'));
  }
  const value=JSON.parse(json);value.episodes[0].scenes[0].lines={unexpected:true};
  assert.ok(parseLegacy(source(JSON.stringify(value))).diagnostics.some(d=>d.code==='UNKNOWN_FIELD'));
  value.episodes[0].scenes[0].shots[0].lines[1].content='对白\n原文。'.repeat(120);
  const long=parseLegacy(source(JSON.stringify(value)));
  assert.ok(long.diagnostics.some(d=>d.code==='LONG_DIALOGUE'));
  assert.equal(long.diagnostics.filter(d=>d.severity==='error').length,0);
});

test('legacy identity and relation diagnostics pinpoint each independently invalid source claim', () => {
  const cases=[
    [v=>v.characters[0].id=-1,'INVALID_LEGACY_ID','/characters/0/id'],
    [v=>{v.characters[0].id=1;v.scenes[0].id=1;},'DUPLICATE_LEGACY_ID','/scenes/0/id'],
    [v=>v.episodes.push(v.episodes[0]),'DUPLICATE_EPISODE','/episodes/1/ep_num'],
    [v=>v.episodes[0].scenes.push(v.episodes[0].scenes[0]),'DUPLICATE_SCENE','/episodes/0/scenes/1/scene_num'],
    [v=>v.episodes[0].scenes[0].scene_num='1-bad','INVALID_SCENE_NUMBER','/episodes/0/scenes/0/scene_num'],
    [v=>v.episodes[0].scenes[0].shots[0].lines[1].speaker='不存在','INVALID_SPEAKER','/episodes/0/scenes/0/shots/0/lines/1/speaker'],
    [v=>v.episodes[0].scenes[0].shots[0].characters[0].variant='未注册','UNKNOWN_CHARACTER_VARIANT','/episodes/0/scenes/0/shots/0/characters/0'],
    [v=>v.episodes[0].scenes[0].shots[0].scene_variant='夜','UNKNOWN_LOCATION_VARIANT','/episodes/0/scenes/0/shots/0/scene_variant'],
    [v=>v.episodes[0].scenes[0].shots[0].duration=-4,'INVALID_DURATION','/episodes/0/scenes/0/shots/0/duration'],
    [v=>v.episodes[0].scenes[0].shots[0].duration='5s','INVALID_DURATION','/episodes/0/scenes/0/shots/0/duration']
  ];
  for(const [change,code,pointer] of cases) {
    const input=JSON.parse(json);change(input);
    const diagnostic=parseLegacy(source(JSON.stringify(input))).diagnostics.find(d=>d.code===code&&d.pointer===pointer);
    assert.ok(diagnostic,code);assert.equal(diagnostic.path,'export.json');assert.equal(diagnostic.severity,'error');
  }
});

test('text scene numbers and repeated episode identities across files never merge silently', () => {
  const base={namespace,sourceProject:'text',sourceSnapshot:'v1',format:'legacy-text-a',files:[{sourceKey:'one',path:'one.md',content:'# 第 1 集 · 《一》\n### 场景 1-bad · 屋(日 / 内)\n**镜 1【近景 · 3s】**\n画面'}]};
  assert.ok(parseLegacy(base).diagnostics.some(d=>d.code==='INVALID_SCENE_NUMBER'&&d.line===2));
  base.files[0].content=base.files[0].content.replace('1-bad','1-1');
  base.files.push({sourceKey:'two',path:'two.md',content:base.files[0].content.replace('1-1','1-2')});
  assert.ok(parseLegacy(base).diagnostics.some(d=>d.code==='DUPLICATE_EPISODE'&&d.sourceKey==='two'));
});
