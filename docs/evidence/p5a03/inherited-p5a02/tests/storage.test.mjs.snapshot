import test from 'node:test';
import { assert, invoke } from './support.mjs';
import { Core, newId } from '../src/core.mjs';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync, existsSync, readdirSync, mkdirSync, copyFileSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
function setup(t) {
  const root = mkdtempSync(join(tmpdir(), 'p0a-storage-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const core = new Core(root), projectId = newId();
  const command = (type, payload, expectedVersion = null, commandId = newId()) =>
    ({ projectId, commandId, type, expectedVersion, payload });
  core.execute(command('createProject', { name: '合成' }));
  return { root, core, projectId, command, path: join(root, projectId, 'metadata.sqlite') };
}

// Detects a split commit across business row, command receipt and persistent event.
test('event insertion failure rolls back object and receipt; same key can retry safely', t => {
  const s = setup(t);
  const request = s.command('createObject', { kind: 'Episode', name: '事务合成' });
  const db = new DatabaseSync(s.path);
  t.after(() => db.close());
  db.exec("CREATE TRIGGER fail_event BEFORE INSERT ON events BEGIN SELECT RAISE(ABORT, 'synthetic event failure'); END;");
  assert.throws(() => s.core.execute(request), /synthetic event failure/);
  assert.equal(db.prepare('SELECT count(*) AS n FROM objects').get().n, 0);
  assert.equal(db.prepare('SELECT count(*) AS n FROM receipts').get().n, 1);
  assert.equal(db.prepare('SELECT count(*) AS n FROM events').get().n, 1);
  db.exec('DROP TRIGGER fail_event');
  const retry = s.core.execute(request);
  assert.deepEqual(s.core.execute(request), retry);
  assert.equal(db.prepare('SELECT count(*) AS n FROM objects').get().n, 1);
  assert.equal(db.prepare('SELECT count(*) AS n FROM receipts').get().n, 2);
  assert.equal(db.prepare('SELECT count(*) AS n FROM events').get().n, 2);
});

// Detects missing transaction serialization / durable idempotency across independent processes.
test('20 concurrent processes replay one command with one object, receipt and event', async t => {
  const s = setup(t);
  const request = s.command('createObject', { kind: 'Episode', name: '并发重放' });
  const results = await Promise.all(Array.from({ length: 20 }, () => invoke(s.root, 'command', request)));
  assert.ok(results.every(r => r.status === 0 && r.body.ok));
  assert.equal(new Set(results.map(r => r.body.result.objectId)).size, 1);
  assert.equal(s.core.query({ projectId: s.projectId, type: 'objects' }).length, 1);
  assert.equal(s.core.query({ projectId: s.projectId, type: 'events' }).length, 2);
  const restart = await invoke(s.root, 'command', request);
  assert.deepEqual(restart.body.result, results[0].body.result);
});

// Detects allocation by max(counter), path/name identity or overwrites under contention.
test('20 concurrent allocations keep all identities despite identical labels', async t => {
  const s = setup(t);
  const results = await Promise.all(Array.from({ length: 20 }, () => invoke(s.root, 'command',
    s.command('createObject', { kind: 'Episode', name: '相同名称', displayNumber: 1 }))));
  assert.ok(results.every(r => r.status === 0 && r.body.ok));
  assert.equal(new Set(results.map(r => r.body.result.objectId)).size, 20);
  assert.equal(s.core.query({ projectId: s.projectId, type: 'objects' }).length, 20);
  assert.equal(s.core.query({ projectId: s.projectId, type: 'events' }).length, 21);
});

// Detects a check-then-write race outside the transaction. Metadata CAS is not P0b revision CAS.
test('two competing metadata renames yield one success and one explicit conflict', async t => {
  const s = setup(t);
  const object = s.core.execute(s.command('createObject', { kind: 'Episode', name: '原名' }));
  const results = await Promise.all(['甲', '乙'].map(name => invoke(s.root, 'command',
    s.command('renameObject', { objectId: object.objectId, name }, 1))));
  assert.deepEqual(results.map(r => r.status).sort(), [0, 1]);
  const failed = results.find(r => r.status === 1);
  assert.equal(failed.body.error.code, 'VERSION_CONFLICT');
  assert.equal(failed.body.error.details.currentVersion, 2);
  assert.equal(s.core.query({ projectId: s.projectId, type: 'object', objectId: object.objectId }).name,
    results.find(r => r.status === 0).body.result.name);
  assert.equal(s.core.query({ projectId: s.projectId, type: 'events' }).length, 3);
});

// Detects unsafe bootstrap races and accidental duplicate project creation.
test('concurrent project bootstrap replays the same project and persists one creation', async t => {
  const s = setup(t);
  const projectId = newId();
  const request = { ...s.command('createProject', { name: '并发建项目' }), projectId };
  const results = await Promise.all(Array.from({ length: 8 }, () => invoke(s.root, 'command', request)));
  assert.ok(results.every(r => r.status === 0 && r.body.ok), JSON.stringify(results));
  assert.ok(results.every(r => r.body.result.projectId === projectId));
  assert.equal(s.core.query({ projectId, type: 'events' }).length, 1);
});

// Detects data lookup by DB location without validating the stored project ID.
test('copied foreign database is rejected, including cached command results', t => {
  const s = setup(t);
  const request = s.command('createObject', { kind: 'Episode', name: 'A的对象' });
  s.core.execute(request);
  const other = newId();
  mkdirSync(join(s.root, other));
  copyFileSync(s.path, join(s.root, other, 'metadata.sqlite'));
  assert.throws(() => s.core.query({ projectId: other, type: 'events' }), e => e.code === 'PROJECT_MISMATCH');
  assert.throws(() => s.core.execute({ ...request, projectId: other }), e => e.code === 'PROJECT_MISMATCH');
});

// Detects permissive schema fallback, SQL errors exposed as successful empty results, or destructive reinit.
test('unknown schema fails closed without replacing existing data', t => {
  const s = setup(t);
  const db = new DatabaseSync(s.path);
  db.exec('PRAGMA user_version=999'); db.close();
  assert.throws(() => s.core.query({ projectId: s.projectId, type: 'project' }), e => e.code === 'UNSUPPORTED_SCHEMA');
  assert.throws(() => s.core.execute(s.command('createProject', { name: '覆盖' })), e => e.code === 'UNSUPPORTED_SCHEMA');
  const check = new DatabaseSync(s.path);
  assert.equal(check.prepare('SELECT name FROM projects').get().name, '合成');
  assert.equal(check.prepare('PRAGMA user_version').get().user_version, 999);
  check.close();
});

// Detects traversal, symlink writes, and creating an empty project during failed reads.
test('invalid project paths and symlinked stores fail before writes; missing reads create nothing', t => {
  const s = setup(t);
  const missing = newId();
  assert.throws(() => s.core.query({ projectId: missing, type: 'project' }), e => e.code === 'PROJECT_NOT_FOUND');
  assert.equal(existsSync(join(s.root, missing)), false);
  assert.throws(() => s.core.execute({ ...s.command('createProject', { name: 'x' }), projectId: '../../escape' }), e => e.code === 'INVALID_COMMAND');
  assert.deepEqual(readdirSync(s.root), [s.projectId]);
  const linked = newId();
  symlinkSync(join(s.root, s.projectId), join(s.root, linked));
  assert.throws(() => s.core.execute({ ...s.command('createProject', { name: 'x' }), projectId: linked }), e => e.code === 'UNSAFE_STORAGE_PATH');
  assert.equal(s.core.query({ projectId: s.projectId, type: 'project' }).name, '合成');
});

// Detects bypassing strict validation through the actual JSON/process boundary.
test('CLI returns structured failure and nonzero exit for malformed JSON and forbidden fields', async t => {
  const s = setup(t);
  const invalid = await invoke(s.root, 'command', '{');
  assert.equal(invalid.status, 1);
  assert.equal(invalid.body.error.code, 'INVALID_JSON');
  const spoof = await invoke(s.root, 'command', { ...s.command('renameProject', { name: '伪造' }, 1), actorId: 'human' });
  assert.equal(spoof.status, 1);
  assert.equal(spoof.body.error.code, 'INVALID_COMMAND');
  const query = await invoke(s.root, 'query', { projectId: s.projectId, type: 'project' });
  assert.equal(query.status, 0);
  assert.equal(query.body.result.name, '合成');
});
