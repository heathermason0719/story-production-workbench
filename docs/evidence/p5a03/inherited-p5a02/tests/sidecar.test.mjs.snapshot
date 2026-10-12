import test from 'node:test';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { assert } from './support.mjs';
import { setup } from './p0b-support.mjs';
import { createBackup, verifyBackup } from '../src/backup.mjs';

const original = { existsSync: fs.existsSync, lstatSync: fs.lstatSync };
function patch(t, methods) {
  Object.assign(fs, methods); syncBuiltinESMExports();
  t.after(() => { Object.assign(fs, original); syncBuiltinESMExports(); });
}
function operation(s, mode) {
  if (mode === 'query') return () => s.query('project');
  if (mode === 'command') return () => s.core.execute(s.command('renameProject', { name: '并发关闭后仍可写' }, { expectedVersion: 1 }));
  return () => createBackup({ root: s.root, projectId: s.projectId, destination: join(s.root, 'backup') });
}

// Schedule a real SQLite last-connection close at the filesystem observation boundary.
// No fake ENOENT or manual unlink: SQLite itself removes its WAL/SHM files.
// Reintroducing exists-then-lstat must make these operations fail with ENOENT.
for (const mode of ['query', 'command', 'backup']) {
  test(`${mode} survives SQLite closing after observing a live shm sidecar`, t => {
    const s = setup(t), path = join(mode === 'backup' ? fs.realpathSync(s.root) : s.root, s.projectId, 'metadata.sqlite');
    const holder = new DatabaseSync(path);
    holder.prepare('SELECT * FROM projects').all();
    let closed = false;
    t.after(() => { if (!closed) holder.close(); });
    assert.ok(original.existsSync(path + '-shm'));
    function closeAfterObservation(p, result) {
      if (p === path + '-shm' && !closed) {
        holder.close(); closed = true;
        assert.equal(original.existsSync(path + '-shm'), false);
      }
      return result;
    }
    patch(t, {
      existsSync: p => closeAfterObservation(p, original.existsSync(p)),
      lstatSync: (...args) => closeAfterObservation(args[0], original.lstatSync(...args))
    });
    const result = operation(s, mode)();
    assert.ok(closed);
    assert.equal(result.projectId, s.projectId);
    if (mode === 'backup') assert.equal(verifyBackup(join(s.root, 'backup')).projectId, s.projectId);
    else assert.equal(s.query('project').name, mode === 'command' ? '并发关闭后仍可写' : '合成-v1-作品');
  });

  // Catch replacing lstat with following links, omitting a sidecar, or accepting non-files.
  for (const suffix of ['-wal', '-shm', '-journal']) {
    test(`${mode} rejects linked, dangling and non-file ${suffix} sidecars`, t => {
      const s = setup(t), path = join(s.root, s.projectId, 'metadata.sqlite') + suffix;
      const target = join(s.root, 'synthetic-target'); fs.writeFileSync(target, 'unchanged');
      for (const kind of ['link', 'dangling', 'directory', 'fifo']) {
        if (kind === 'link' || kind === 'dangling') fs.symlinkSync(kind === 'link' ? target : target + '-absent', path);
        else if (kind === 'directory') fs.mkdirSync(path);
        else assert.equal(spawnSync('/usr/bin/mkfifo', [path]).status, 0);
        assert.throws(operation(s, mode), e => e.code === (mode === 'backup' ? 'UNSAFE_BACKUP_PATH' : 'UNSAFE_STORAGE_PATH'));
        fs.rmSync(path, { recursive: true });
        assert.equal(fs.readFileSync(target, 'utf8'), 'unchanged');
      }
    });
  }
  // Only ENOENT may represent an absent optional sidecar; all other I/O failures propagate.
  test(`${mode} propagates sidecar access and IO errors`, t => {
    const s = setup(t), path = join(mode === 'backup' ? fs.realpathSync(s.root) : s.root, s.projectId, 'metadata.sqlite-shm');
    let code;
    patch(t, { lstatSync: (...args) => {
      if (args[0] === path) throw Object.assign(new Error('synthetic ' + code), { code });
      return original.lstatSync(...args);
    } });
    for (code of ['EACCES', 'EIO', 'ENOTDIR']) assert.throws(operation(s, mode), e => e.code === code);
  });
}
