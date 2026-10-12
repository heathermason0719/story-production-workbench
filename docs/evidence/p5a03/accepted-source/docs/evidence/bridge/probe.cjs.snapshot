// Audit only. Loads donor code in a VM with child_process replaced before evaluation.
// No AI subprocess, network, donor write, or dependency installation.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const source = process.argv[2];
if (!source) throw new Error('usage: node probe.cjs WRITER_ROOT');
let responses = [], calls = 0;
const fakeSpawn = () => {
  calls++;
  const child = new EventEmitter();
  child.stdout = new EventEmitter(); child.stderr = new EventEmitter();
  queueMicrotask(() => {
    if (!responses.length) return child.emit('error', new Error('Unexpected AI call'));
    child.stdout.emit('data', Buffer.from(JSON.stringify(responses.shift())));
    child.emit('close', 0);
  });
  return child;
};
const context = { module: { exports: {} }, process: { env: {} }, require: (name) => {
  if (name === 'child_process') return { spawn: fakeSpawn };
  if (name === 'path') return path;
  if (name === 'fs') return { readFileSync: fs.readFileSync };
  throw new Error('Blocked dependency: ' + name);
}};
vm.runInNewContext(fs.readFileSync(path.join(source, 'server/video-export-engine.js'), 'utf8'), context);
const api = context.module.exports;
const plain = x => JSON.parse(JSON.stringify(x));
const registry = { characters: [{ name: '小林', variants: ['常服'] }], scenes: [{ name: '书房', variants: ['日'] }] };
const episode = (n, text) => ({ ep_num: n, title: '测试集', scenes: [{ scene_num: `${n}-1`, location: '书房', time_of_day: '日', interior: '内', shots: [{ duration: 8, characters: [{ name: '小林', variant: '常服' }], scene_variant: '日', lines: [{ type: 'action', content: '△ 小林推门' }, { type: 'dialogue', speaker: '小林', content: text }] }] }] });
const checks = [];
function check(id, observed) { checks.push({ id, observed }); }
(async () => {
  const script = '## 第1集\n小林：你好\n## 第2集\n小林：再见\n';
  responses = [registry, ['## 第1集', '## 第2集'], episode(1, '你好'), episode(2, '再见')];
  const result = await api.convertScriptToJson({ workbenchRoot: source, config: {}, script, title: '审计合成样本' });
  assert.equal(result.episodeCount, 2); assert.equal(result.errors.length, 0); assert.equal(result.contentAudit.length, 0);
  check('B01-positive-conversion', { episodes: result.final.episodes.length, calls, errors: result.errors, contentAudit: result.contentAudit });
  fs.writeFileSync(path.join(__dirname, 'synthetic-export.json'), JSON.stringify(result.final, null, 2) + '\n');
  fs.writeFileSync(path.join(__dirname, 'synthetic-export.md'), '```json\n' + JSON.stringify(result.final, null, 2) + '\n```\n');
  const reordered = episode(1, '乙'); reordered.scenes[0].shots[0].lines.push({ type: 'dialogue', speaker: '小林', content: '甲' });
  const audit = plain(api.auditContent('小林：甲\n小林：乙', reordered));
  assert.deepEqual(audit, { dropped: [], added: [] });
  check('B02-reordered-dialogue-not-detected', audit);
  const duplicate = episode(1, '甲'); duplicate.scenes[0].shots[0].lines.push({ type: 'dialogue', speaker: '小林', content: '甲' });
  assert.deepEqual(plain(api.auditContent('小林：甲', duplicate)), { dropped: [], added: [] });
  check('B03-duplicated-dialogue-not-detected', plain(api.auditContent('小林：甲', duplicate)));
  const wrong = { ...registry, episodes: [episode(99, '你好'), episode(99, '你好')] };
  wrong.episodes[0].scenes[0].scene_num = '1-1';
  wrong.episodes[0].scenes[0].shots[0].lines[1].speaker = '未注册人物';
  assert.equal(api.validate(wrong).length, 0);
  check('B04-invalid-identity-and-speaker-accepted', { epNums: [99, 99], sceneNum: '1-1', speaker: '未注册人物', errors: api.validate(wrong) });
  const seconds = api.computeDuration({ lines: [{ type: 'dialogue', content: '字'.repeat(120) }] });
  assert.equal(seconds, 15);
  check('B05-overlength-clamped', { estimatedSeconds: 30, returnedSeconds: seconds });
  responses = [['## 第1集']];
  const split = await api.splitByEpisode({ config: {}, script, splitPrompt: '{{SCRIPT}}' });
  assert.equal(split.chunks.length, 1); assert.equal(split.head + split.chunks.join(''), script);
  check('B06-omitted-episode-boundary-passes-integrity', { chunks: split.chunks.length, sourceEpisodes: 2, losslessConcat: true });
  const markers = Array.from({ length: 60 }, (_, i) => `## 第${i + 1}集`);
  const longScript = markers.map(m => `${m}\n小林：你好\n`).join('');
  responses = [registry, markers, ...markers.map((_, i) => episode(i + 1, '你好'))];
  const before = calls;
  const longResult = await api.convertScriptToJson({ workbenchRoot: source, config: {}, script: longScript, title: '六十集合成样本' });
  assert.equal(longResult.final.episodes.length, 60); assert.equal(longResult.errors.length, 0);
  check('B09-sixty-episode-mocked-orchestration', { episodes: 60, fakeCalls: calls - before, ruleErrors: longResult.errors.length, note: 'No real model, timing, cost, or quality validation.' });
  console.log(JSON.stringify({ node: process.version, checks, externalCalls: 0, note: 'Assertions confirm observations, including defects; not a donor correctness suite.' }, null, 2));
})().catch(e => { console.error(e); process.exitCode = 1; });
