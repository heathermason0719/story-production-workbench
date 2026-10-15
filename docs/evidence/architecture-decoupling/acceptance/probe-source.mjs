import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browser } from '../../../tests/browser-driver.mjs';
import { ux01Fixture } from '../../../tests/ux01-fixture.mjs';
import { startWorkspace } from '../../../src/workspace.mjs';
import { Core, newId } from '../../../src/core.mjs';
import { hash } from '../../../src/contracts.mjs';
import { syntheticPNG } from '../../../src/image-codec.mjs';
import { workspaceMaterials } from '../../../src/workspace-materials.mjs';
import { manifest } from './inventory.mjs';

// No product file is edited. All project/session/production facts are synthetic.
// The browser receives only JSON/byte routes and the optional existing player.
const out = resolve(process.argv[2] ?? '');
if (!process.argv[2] || existsSync(out)) throw Error('NEW_RESULT_DIRECTORY_REQUIRED');
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'probe-source.mjs'), readFileSync(fileURLToPath(import.meta.url)), { flag: 'wx' });
const baseline = JSON.parse(readFileSync(new URL('./source-inventory.json', import.meta.url)));
// The evidence navigation index is intentionally updated with the final report.
const protectedPaths = Object.keys(baseline.protectedManifest).filter(p => p !== 'docs/evidence/README.md');
const before = manifest(protectedPaths);
assert.deepEqual(before, Object.fromEntries(protectedPaths.map(p => [p, baseline.protectedManifest[p]])));
const cleanup = [], t = { after: f => cleanup.push(f) }, results = [];
const record = (name, detail = {}) => { results.push({ name, passed: true, ...detail }); process.stderr.write(name + '\n'); };
let host, chrome, page, success = false;
const clientSource = readFileSync(new URL('./client.js', import.meta.url), 'utf8');
const method = (name, ...args) => `audit.${name}(${args.map(JSON.stringify).join(',')})`;
try {
  const s = await ux01Fixture(t);
  const projects = [s.short, s.serial];
  // Explicit host-only setup demonstrates createProject/createDocument are not
  // browser routes; new UX must get a separately authorized application use case.
  const documents = projects.map(p => {
    const c = (type, payload) => ({ projectId: p.projectId, commandId: newId(), type, expectedVersion: null, payload });
    const object = s.core.execute(c('createDocument', { name: '独立客户端创作', purpose: 'script', episodeId: p.episode?.objectId ?? null }));
    const session = s.core.openReviewSession(p.projectId, s.members[0].actorId);
    const revision = s.core.executeHumanRevision(c('createRevision', { objectId: object.objectId, branchId: p.branch,
      expectedHead: null, parentRevisionIds: [], content: { schema: 'text/v1', text: '合成开场😀。\n人物走入车站。' }, inputs: [] }), session);
    return { ...p, document: object, initial: revision };
  });
  record('host-created-projects-and-documents', { forms: ['zero-Episode', 'serial-local-Episode'], browserCreationAvailable: false });
  host = await startWorkspace({ root: s.root, policy: s.policy });
  chrome = await browser();
  async function install(connect = true) {
    const url = new URL(host.sessions.find(x => x.actorId === s.members[0].actorId).url);
    page = await chrome.page(url.origin + '/__architecture_probe__');
    await page.wait('document.readyState === "complete"');
    await page.evaluate(clientSource); await page.wait('!!window.audit');
    if (connect) await page.evaluate(method('send', 'connect', { key: url.hash.slice(1) }));
  }
  await install();
  const send = (path, p) => page.evaluate(method('send', path, p));
  async function rejection(path, p, code) {
    const actual = await page.evaluate(`(async()=>{try{await ${method('send', path, p)};return null;}catch(e){return e.code??e.message;}})()`);
    assert.equal(actual, code); return actual;
  }
  async function review(p, action, objectId, revisionId) {
    const current = s.core.query({ projectId: p.projectId, type: 'branchObject', branchId: p.branch, objectId });
    await page.evaluate('audit.reset()');
    const view = await page.evaluate(method('review', { projectId: p.projectId, objectId, revisionId,
      expectedSelection: current.selectionVersion, action, reason: '独立客户端合成人审', commandId: newId() }));
    assert.equal(view.view.target.revisionId, revisionId);
    await page.fill('#answer', view.challenge); await page.click('#confirm');
    await page.wait('audit.last !== null || audit.error !== null');
    assert.equal(await page.evaluate('audit.error'), null);
    return page.evaluate('audit.last');
  }
  assert.equal((await send('projects', {})).length, 3);
  await rejection('create-project', { name: '不能通过未定义入口创建' }, 'NOT_FOUND');
  await rejection('document', { projectId: newId(), objectId: newId() }, 'PROJECT_NOT_ALLOWED');
  record('no-unscoped-project-route-or-project-fallback');

  for (const [i, p] of documents.entries()) {
    const scope = { projectId: p.projectId, objectId: p.document.objectId };
    const old = await page.evaluate(method('show', p.projectId, p.document.objectId));
    assert.equal(old.state.selection, null);
    await page.fill('#text', '合成开场😀。\n新前端保存的一版剧本。');
    await page.evaluate('audit.reset()'); await page.click('#save');
    await page.wait('audit.last !== null || audit.error !== null');
    assert.equal(await page.evaluate('audit.error'), null);
    const saved = await page.evaluate('audit.last');
    assert.equal(saved.author.actorId, s.members[0].actorId);
    assert.deepEqual(saved.parentRevisionIds, [p.initial.revisionId]);
    assert.equal((await send('document', scope)).state.selection, null);
    const retry = { ...scope, commandId: newId(), expectedHead: saved.revisionId, text: '合成开场😀。\n明确重试与准确来源。' };
    const version = await send('save', retry);
    assert.deepEqual(await send('save', retry), version);
    await rejection('save', { ...retry, text: '同键不同正文' }, 'IDEMPOTENCY_CONFLICT');
    await rejection('save', { ...retry, commandId: newId(), author: '伪造成员' }, 'INVALID_COMMAND');
    await rejection('save', { ...retry, commandId: newId(), text: '保留过时写入正文' }, 'HEAD_CONFLICT');
    const afterConflict = await send('document', scope);
    assert.equal(afterConflict.state.head, version.revisionId);
    assert.ok(afterConflict.conflicts.some(c => c.text === '保留过时写入正文'));
    await review(p, 'approveRevision', p.document.objectId, version.revisionId);
    assert.equal((await send('document', scope)).state.selection, null);
    await review(p, 'adoptRevision', p.document.objectId, version.revisionId);
    assert.equal((await send('document', scope)).state.selection, version.revisionId);
    const draft = { ...scope, branchId: p.branch, commandId: newId(), expectedDraftVersion: 0,
      baseRevisionId: version.revisionId, text: '仅草稿，尚未成为版本' };
    const count = (await send('document', scope)).revisions.length;
    await send('draft', draft); assert.equal((await send('document', scope)).revisions.length, count);
    const retained = await send('save-version', { ...scope, branchId: p.branch, commandId: newId(), expectedDraftVersion: 1 });
    assert.equal((await send('document', scope)).state.selection, version.revisionId);
    const direction = await send('direction', { ...scope, commandId: newId(), sourceRevisionId: version.revisionId, name: '另一种开场' });
    assert.ok(direction.branchId);
    // Shot source comes directly from the chosen server Revision, never head.
    const shot = await send('av-shot', { projectId: p.projectId, commandId: newId(), name: '准确表情', episodeId: p.episode?.objectId ?? null,
      source: { documentId: p.document.objectId, documentVersion: p.document.version, revisionId: version.revisionId,
        contentHash: version.contentHash, start: 4, end: 5, text: '😀' } });
    assert.ok(shot.objectId);
    const currentCore = new Core(s.root);
    assert.equal(currentCore.query({ projectId: p.projectId, type: 'revision', revisionId: version.revisionId }).content.text, retry.text);
    record('writing-review-shot-' + i, { head: retained.revisionId, adopted: version.revisionId,
      sourceRevisionId: version.revisionId, savedAuthorKind: version.author.kind, conflictPreserved: true,
      immutableOldText: currentCore.query({ projectId: p.projectId, type: 'revision', revisionId: p.initial.revisionId }).content.text });
    p.saved = version; p.head = retained;
    const browse = await send('av-browse', { projectId: p.projectId, objectId: p.planObject.objectId, revisionId: p.planRevision.revisionId });
    assert.equal(browse.proposal.shots.length, 2);
    const decoded = [];
    for (const medium of ['image', 'video', 'audio']) {
      const requirement = p.body.requirements.find(x => x.medium === medium);
      const ms = { projectId: p.projectId, planId: p.planObject.objectId, planRevisionId: p.planRevision.revisionId, requirementId: requirement.requirementId };
      const state = await send('material-state', ms), candidate = state.candidates.find(c => c.readable && c.exactPlan);
      assert.ok(candidate); const bytes = await send('material-bytes', { ...ms, objectId: candidate.objectId, revisionId: candidate.revisionId });
      const content = Buffer.from(bytes.base64, 'base64'); assert.equal(hash(content), candidate.manifest.contentHash);
      decoded.push({ medium, byteLength: content.length, sha256: hash(content), revisionId: candidate.revisionId });
    }
    const png = syntheticPNG(32, 32, 17), imported = await send('image-import', { projectId: p.projectId, commandId: newId(),
      planId: p.planObject.objectId, planRevisionId: p.planRevision.revisionId, requirementId: p.body.requirements.find(x => x.medium === 'image').requirementId,
      objectId: p.image.objectId, expectedHead: p.image.revisionId, source: { description: '架构合成PNG', creator: 'fixture', origin: '本机', permission: '仅合成验证' }, base64: png.toString('base64') });
    const compared = await send('material-state', { projectId: p.projectId, planId: p.planObject.objectId,
      planRevisionId: p.planRevision.revisionId, requirementId: p.body.requirements.find(x => x.medium === 'image').requirementId });
    assert.equal(compared.candidates.length, 2);
    assert.equal(compared.candidates.find(c => c.revisionId === imported.revisionId).adopted, false);
    assert.equal(compared.candidates.find(c => c.revisionId === p.image.revisionId).adopted, true);
    record('three-media-read-and-image-compare-' + i, { decoded, independentCandidates: compared.candidates.length });
    const playback = { projectId: p.projectId, objectId: p.edit.objectId, revisionId: p.edit.revisionId, mode: 'formal' };
    const loaded = await page.evaluate(method('loadPlayback', playback)); assert.deepEqual(loaded, { ready: true, clips: 2, sounds: 2 });
    await page.click('#play'); await page.wait('audit.snapshot()?.ended === true || audit.error !== null');
    assert.equal(await page.evaluate('audit.error'), null);
    const snap = await page.evaluate('audit.snapshot()'), trace = await page.evaluate('audit.trace');
    assert.equal(snap.events.filter(e => e.kind === 'shot-start').length, 2);
    assert.equal(snap.events.filter(e => e.kind === 'audio-scheduled').length, 2);
    assert.ok(trace.some(x => x.rms > 0.001));
    record('continuous-playback-' + i, { events: snap.events, ended: snap.ended, nonzeroAudio: true });
    await page.evaluate(method('show', p.projectId, p.document.objectId));
    writeFileSync(join(out, 'replacement-' + i + '.png'), await page.screenshot(), { flag: 'wx' });
    await page.evaluate('audit.close()');
  }
  // Same browser app delegates to the existing persistent mock, with exact material
  // and separate permission. No CLI/provider is launched.
  const p = documents[0], scope = { projectId: p.projectId, objectId: p.document.objectId, responsibility: 'writing' };
  const state = () => send('agent-state', scope);
  const materials = [{ documentId: p.document.objectId, revisionId: p.head.revisionId, descendants: true }];
  const controlScope = { branchId: p.branch, documentIds: [p.document.objectId], responsibility: 'writing' };
  const control = async (type, payload) => send('agent-control', { projectId: p.projectId, commandId: newId(),
    expectedVersion: (await state()).control.version, type, payload });
  await control('setUserOverride', { text: '仅委派合成两轮文本提案', scope: controlScope, mode: 'delegate',
    rule: { ...controlScope, materials, actions: ['readContext', 'candidateResult', 'submitCandidate', 'execute', 'derive'], maxIterations: 2 },
    expiresAt: null, supersedes: [], startRevisionId: p.head.revisionId });
  const st = await state(), grant = await control('authorizeProduction', { text: '只允本机mock，无外发', scope: controlScope,
    materials, executor: st.executor, controlHashes: [{ documentId: p.document.objectId, controlHash: st.effective.controlHash }],
    expiresAt: Date.now() + 600000, limits: { maxCalls: 2, maxConcurrent: 1, maxInputBytes: 262144, maxOutputBytes: 16384, maxAmount: null }, derivation: 'within-scope' });
  const run = await send('agent-start', { ...scope, commandId: newId(), authorizationId: grant.id,
    revisionId: p.head.revisionId, materials, maxIterations: 2 });
  await page.wait(`(async()=>{const s=await ${method('send', 'agent-state', scope)};return s.runs.some(r=>r.runId===${JSON.stringify(run.runId)}&&r.status==='completed');})()`);
  const completed = (await state()).runs.find(r => r.runId === run.runId);
  assert.equal(completed.candidates.length, 2);
  assert.equal((await send('document', { projectId: p.projectId, objectId: p.document.objectId })).state.selection, p.saved.revisionId);
  await control('setUserOverride', { text: '明确接管', scope: controlScope, mode: 'takeover', rule: null, expiresAt: null, supersedes: [], startRevisionId: null });
  const blocked = await rejection('agent-start', { ...scope, commandId: newId(), authorizationId: grant.id,
    revisionId: completed.candidates.at(-1).revisionId,
    materials: [{ ...materials[0], revisionId: completed.candidates.at(-1).revisionId }], maxIterations: 1 }, 'CONTROL_NOT_CURRENT');
  record('shared-agent-two-iterations-and-takeover', { candidateCount: 2, blocked, selectionUnchanged: true });
  // A projection accepts an explicit query port; instrument real calls instead of
  // inferring query cost from import counts. No change to production implementation.
  let queryCount = 0; const queryTypes = {};
  const projection = workspaceMaterials({ query(q) { queryCount++; queryTypes[q.type] = (queryTypes[q.type] ?? 0) + 1; return s.core.query(q); } });
  projection.api('/api/material-state', { projectId: p.projectId, planId: p.planObject.objectId,
    planRevisionId: p.planRevision.revisionId, requirementId: p.body.requirements[2].requirementId },
  { projectId: p.projectId, branchId: p.branch, actorId: s.members[0].actorId, actions: ['edit'] });
  record('projection-query-observation', { queryCount, queryTypes, performanceClaim: false });
  const resources = await page.evaluate('performance.getEntriesByType("resource").map(x=>new URL(x.name).pathname)');
  assert.deepEqual([...new Set(resources.filter(x => /\.(js|mjs|css)$/.test(x)))], ['/edit-player.js']);
  writeFileSync(join(out, 'http-trace.json'), JSON.stringify(await page.evaluate('audit.log'), null, 2) + '\n', { flag: 'wx' });
  record('no-original-page-controller-loaded', { reusedEngine: '/edit-player.js', noClientAuthority: true });
  await page.close(); await host.close();
  host = await startWorkspace({ root: s.root, policy: s.policy }); await install();
  for (const p of documents) {
    const doc = await page.evaluate(method('show', p.projectId, p.document.objectId));
    assert.equal(doc.state.selection, p.saved.revisionId);
    assert.ok(doc.revisions.some(r => r.revisionId === p.head.revisionId));
  }
  record('new-client-and-service-reopen-from-authority');
  // Independent read-only member, no browser controller or shared cookie.
  const ro = new URL(host.sessions.find(x => x.actorId === s.members[1].actorId).url);
  const connection = await fetch(ro.origin + '/api/connect', { method: 'POST', headers: { Origin: ro.origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ key: ro.hash.slice(1) }) });
  const response = await fetch(ro.origin + '/api/save', { method: 'POST', headers: { Origin: ro.origin, 'Content-Type': 'application/json', Cookie: connection.headers.get('set-cookie').split(';')[0] },
    body: JSON.stringify({ projectId: p.projectId, objectId: p.document.objectId, commandId: newId(), expectedHead: null, text: '无权写入' }) });
  assert.equal((await response.json()).error.code, 'ACTION_NOT_ALLOWED');
  record('read-only-member-cannot-write');
  success = true;
} catch (error) {
  results.push({ passed: false, error: error.code ?? error.message, stack: String(error.stack).replaceAll(process.cwd(), '<repo>').replaceAll(/\/private\/var\/folders\/\S+/g, '<temporary>') });
  process.exitCode = 1;
} finally {
  await page?.evaluate('audit?.close()').catch(() => {});
  await chrome?.close().catch(() => {});
  await host?.close().catch(() => {});
  for (const f of cleanup.reverse()) await f();
  const after = manifest(protectedPaths), unchanged = JSON.stringify(before) === JSON.stringify(after);
  if (!unchanged) { success = false; process.exitCode = 1; }
  writeFileSync(join(out, 'results.json'), JSON.stringify({ schema: 'architecture-replacement-evidence/v1', passed: success,
    node: process.version, browser: chrome?.version, syntheticOnly: true, realCalls: 0, results,
    protectedFiles: protectedPaths.length, protectedFilesUnchanged: unchanged,
    probeHash: hash(readFileSync(fileURLToPath(import.meta.url))), clientHash: hash(clientSource),
    limitation: 'Synthetic contract feasibility with reused player; not a new product frontend, real creative quality, performance, recovery requalification or target-architecture implementation.' }, null, 2) + '\n', { flag: 'wx' });
}
