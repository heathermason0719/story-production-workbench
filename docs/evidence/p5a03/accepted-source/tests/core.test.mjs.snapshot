import test from 'node:test';
import { assert } from './support.mjs';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Core, newId } from '../src/core.mjs';

// Detects missing durable command receipts / duplicate effects after service restart.
test('replaying project creation after reopen returns one identity and one event', t => {
  const root = mkdtempSync(join(tmpdir(), 'p0a-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const projectId = newId();
  const command = { projectId, commandId: newId(), type: 'createProject', expectedVersion: null,
    payload: { name: '../作品-v1- / 合成' } };
  const first = new Core(root).execute(command);
  assert.equal(first.projectId, projectId);
  assert.equal(first.name, '../作品-v1- / 合成');
  assert.deepEqual(new Core(root).execute(command), first);
  assert.equal(new Core(root).query({ projectId, type: 'events' }).length, 1);
});

function setup(t) {
  const root = mkdtempSync(join(tmpdir(), 'p0a-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const core = new Core(root);
  const projectId = newId();
  const send = (type, payload, expectedVersion = null, commandId = newId(), id = projectId) =>
    core.execute({ projectId: id, commandId, type, expectedVersion, payload });
  send('createProject', { name: '合成-v1-项目' });
  const create = (kind = 'Episode', name = '第一集', extra = {}) => send('createObject', { kind, name, ...extra });
  const query = (type, extra = {}, id = projectId) => core.query({ projectId: id, type, ...extra });
  return { root, core, projectId, send, create, query };
}
const code = expected => error => error.code === expected;

// Detects name/number-based identity, cross-project fallbacks, or leaked project events.
test('duplicate display numbers across projects never become identity or cross-project access', t => {
  const s = setup(t);
  const other = newId();
  s.send('createProject', { name: '合成-v1-项目' }, null, newId(), other);
  const a = s.create('Episode', '同名', { displayNumber: 1 });
  const b = s.send('createObject', { kind: 'Episode', name: '同名', displayNumber: 1 }, null, newId(), other);
  assert.notEqual(a.objectId, b.objectId);
  assert.throws(() => s.query('object', { objectId: a.objectId }, other), code('OBJECT_NOT_FOUND'));
  assert.throws(() => s.send('renameObject', { objectId: a.objectId, name: '串写' }, 1, newId(), other), code('OBJECT_NOT_FOUND'));
  assert.deepEqual(s.query('objects').map(x => x.objectId), [a.objectId]);
  assert.deepEqual(s.query('objects', {}, other).map(x => x.objectId), [b.objectId]);
  assert.ok(s.query('events', {}, other).every(e => e.projectId === other && e.subjectId !== a.objectId));
  assert.equal(s.query('object', { objectId: a.objectId }).name, '同名');
});

// Detects overwrite by stale callers or interpreting labels as paths/IDs.
test('rename preserves stable identity and rejects stale metadata versions', t => {
  const s = setup(t);
  const a = s.create('Episode', '../同名-v1-', { displayNumber: 1 });
  const updated = s.send('renameObject', { objectId: a.objectId, name: '改名', displayNumber: 12 }, 1);
  assert.equal(updated.objectId, a.objectId);
  assert.equal(updated.version, 2);
  assert.equal(updated.displayNumber, 12);
  assert.throws(() => s.send('renameObject', { objectId: a.objectId, name: '覆盖' }, 1), error => {
    assert.equal(error.code, 'VERSION_CONFLICT');
    assert.equal(error.details.currentVersion, 2);
    return true;
  });
  assert.deepEqual(s.query('object', { objectId: a.objectId }), updated);
  const p = s.send('renameProject', { name: '新名字' }, 1);
  assert.equal(p.projectId, s.projectId);
  assert.equal(p.version, 2);
  assert.throws(() => s.send('renameProject', { name: '旧客户端' }, 1), code('VERSION_CONFLICT'));
});

// Detects a receipt keyed only by command ID without payload binding or project scoping.
test('command replay is canonical, durable and payload-bound, with per-project keys', t => {
  const s = setup(t);
  const commandId = newId();
  const payload = { kind: 'Episode', name: '第1集', displayNumber: 1 };
  const original = s.send('createObject', payload, null, commandId);
  assert.deepEqual(s.send('createObject', { displayNumber: 1, name: '第1集', kind: 'Episode' }, null, commandId), original);
  s.send('renameObject', { objectId: original.objectId, name: '后来的名称' }, 1);
  assert.deepEqual(new Core(s.root).execute({ type: 'createObject', commandId, projectId: s.projectId,
    expectedVersion: null, payload }), original);
  assert.throws(() => s.send('createObject', { ...payload, name: '偷换' }, null, commandId), code('IDEMPOTENCY_CONFLICT'));
  assert.throws(() => s.send('renameProject', { name: '改项目' }, 1, commandId), code('IDEMPOTENCY_CONFLICT'));
  const other = newId();
  s.send('createProject', { name: 'B' }, null, newId(), other);
  const b = s.send('createObject', payload, null, commandId, other);
  assert.notEqual(b.objectId, original.objectId);
  assert.equal(s.query('objects').length, 1);
  assert.equal(s.query('events').length, 3);
});

// Detects accepting caller identity, arbitrary content/SQL/paths or future-stage operations.
test('strict command envelopes reject spoofed identity and P0b/production operations', t => {
  const s = setup(t);
  for (const type of ['createRevision', 'adoptRevision', 'proposeBatch', 'recordResult', 'executeReadyItems']) {
    assert.throws(() => s.send(type, {}), code('INVALID_COMMAND'));
  }
  for (const invalid of [
    { actorId: 'creator' }, { projectId: '../escape' }, { commandId: '' }, { expectedVersion: undefined },
    { payload: { kind: 'Episode', name: 'x', content: '正文越界' } },
    { payload: { kind: 'Unsupported', name: 'x' } }, { payload: { kind: 'Episode', name: ' ' } },
    { payload: { kind: 'Episode', name: 'x', displayNumber: -1 } },
    { payload: { kind: 'Episode', name: 'x', objectId: newId() } }
  ]) {
    assert.throws(() => s.core.execute({ projectId: s.projectId, commandId: newId(), type: 'createObject',
      expectedVersion: null, payload: { kind: 'Episode', name: 'x' }, ...invalid }), code('INVALID_COMMAND'));
  }
  assert.equal(s.query('objects').length, 0);
  assert.equal(s.query('events').length, 1);
});

// Detects dangling, wrong-kind, and cross-project parent references.
test('object parents must exist in the same project with compatible kinds', t => {
  const s = setup(t);
  const episode = s.create();
  const shot = s.create('Shot', '镜头', { parentId: episode.objectId });
  const voiceCharacter = s.create('Character', '人物');
  const voice = s.create('VoiceProfile', '声音身份', { parentId: voiceCharacter.objectId });
  const cue = s.create('AudioCue', '对白需求', { parentId: episode.objectId });
  const edit = s.create('EditPlan', '视听装配', { parentId: episode.objectId });
  assert.equal(shot.parentId, episode.objectId);
  assert.equal(voice.parentId, voiceCharacter.objectId);
  assert.equal(cue.parentId, episode.objectId);
  assert.equal(edit.parentId, episode.objectId);
  assert.throws(() => s.create('Shot', '悬空', { parentId: newId() }), code('OBJECT_NOT_FOUND'));
  assert.throws(() => s.create('Shot', '错父类型', { parentId: voiceCharacter.objectId }), code('INVALID_PARENT'));
  assert.throws(() => s.create('Variant', '缺父对象'), code('INVALID_PARENT'));
  const other = newId();
  s.send('createProject', { name: 'B' }, null, newId(), other);
  assert.throws(() => s.send('createObject', { kind: 'Shot', name: '串项目', parentId: episode.objectId }, null, newId(), other), code('OBJECT_NOT_FOUND'));
});

// Detects truncation, duplicate pages, global event cursors or 60-episode identity collisions.
test('60 synthetic episodes can be paged and events resumed without duplicate effects', t => {
  const s = setup(t);
  for (let i = 1; i <= 60; i++) s.create('Episode', `第${i}集`, { displayNumber: i });
  const first = s.query('objects', { kind: 'Episode', limit: 23 });
  const second = s.query('objects', { kind: 'Episode', limit: 23, after: first.at(-1).objectId });
  const third = s.query('objects', { kind: 'Episode', limit: 23, after: second.at(-1).objectId });
  assert.deepEqual([first.length, second.length, third.length], [23, 23, 14]);
  assert.equal(new Set([...first, ...second, ...third].map(x => x.objectId)).size, 60);
  const events = s.query('events', { after: 23, limit: 100 });
  assert.deepEqual(events.map(x => x.sequence), Array.from({ length: 38 }, (_, i) => i + 24));
  assert.equal(s.query('objects', { kind: 'AudioCue' }).length, 0);
  assert.throws(() => s.query('events', { after: -1 }), code('INVALID_QUERY'));
  assert.throws(() => s.query('objects', { limit: 201 }), code('INVALID_QUERY'));
});
