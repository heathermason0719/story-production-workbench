import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { Core } from '../../../src/core.mjs';

const fixture = JSON.parse(readFileSync(new URL('./fixture.json', import.meta.url), 'utf8'));
const root = mkdtempSync(join(tmpdir(), 'p0a-demo-'));
try {
  const core = new Core(root);
  const project = core.execute(fixture.commands[0]);
  const episode = core.execute(fixture.commands[1]);
  const replay = new Core(root).execute(fixture.commands[1]);
  const events = core.query({ projectId: fixture.projectId, type: 'events' });
  assert.deepEqual(replay, episode);
  assert.equal(events.length, 2);
  assert.equal(core.query({ projectId: fixture.projectId, type: 'objects' }).length, 1);
  console.log(JSON.stringify({ scope: 'P0a identity-only', project, episode, replay,
    observations: { sameObjectOnReplay: replay.objectId === episode.objectId,
      storedObjects: 1, events: events.length, eventSequences: events.map(x => x.sequence) },
    temporaryStorageRemovedOnExit: true }, null, 2));
} finally { rmSync(root, { recursive: true, force: true }); }
