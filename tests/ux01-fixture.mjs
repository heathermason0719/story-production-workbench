import { mkdtempSync, cpSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { editFixture } from './edit-fixture.mjs';
import { setup } from './p0b-support.mjs';
import { Core, newId } from '../src/core.mjs';
import { request, material } from './context-fixture.mjs';
import { hash, canonical } from '../src/contracts.mjs';
import { fakeVideoConfig, fakeVideoProvider } from '../src/fake-video-provider.mjs';
import { videoMaterials, videoExecutor, prepareVideoRun, runVideoStep } from '../src/video-runner.mjs';

// Only fresh synthetic facts. Each donor here is an ephemeral test fixture.
export async function ux01Fixture(t) {
  const short = await editFixture(t, false), serial = await editFixture(t, true), empty = setup(t);
  const root = mkdtempSync(join(tmpdir(), 'ux01-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const [s, name] of [[short, '合成短片'], [serial, '合成连载'], [empty, '合成空作品']]) {
    s.core.execute(s.command('renameProject', { name }, { expectedVersion: s.query('project').version }));
    if (s !== empty) {
      const edit = s.create(); await s.adopt(edit.objectId, edit.revisionId);
      s.edit = edit;
      const historical = s.revision(s.doc.objectId, 'UX01 历史准确文本', [s.script.revisionId]);
      s.historical = historical;
      s.latest = s.revision(s.doc.objectId, 'UX01 后来的准确文本', [historical.revisionId]);
    }
    cpSync(join(s.root, s.projectId), join(root, s.projectId), { recursive: true });
  }
  const members = [...short.members, { actorId: newId(), name: '丙', uid: process.getuid() }];
  const projects = [short, serial, empty].map(s => ({ projectId: s.projectId, branchId: s.branch, members,
    access: members.map((m, i) => ({ actorId: m.actorId, actions: i === 1 ? [] : ['edit', 'approveRevision', 'adoptRevision', 'controlAgent', 'executeAgent'] })) }));
  const core = new Core(root, { members, confirm: async (_v, c) => c });
  // Duplicate names in one project and a second Episode discriminate ID routing.
  const c = (type, payload, extra = {}) => ({ projectId: serial.projectId, commandId: newId(), type, expectedVersion: null, payload, ...extra });
  const otherEpisode = core.execute(c('createEpisode', { name: '同名集', position: 20 }));
  const otherDoc = core.execute(c('createDocument', { name: '局部剧本', purpose: 'script', episodeId: otherEpisode.objectId }));
  core.execute(c('createRevision', { objectId: otherDoc.objectId, branchId: serial.branch, parentRevisionIds: [], expectedHead: null, content: { schema: 'text/v1', text: '邻集只作参考' }, inputs: [] }));
  const storyOperationDoc = core.execute(c('createDocument', { name: '独立文字文稿', purpose: 'script', episodeId: serial.episode.objectId }));
  core.execute(c('createRevision', { objectId: storyOperationDoc.objectId, branchId: serial.branch, parentRevisionIds: [], expectedHead: null, content: { schema: 'text/v1', text: '用于保存和独立人审，不改变媒体上游' }, inputs: [] }));
  const context = request(serial, [material(serial, serial.latest, 'exploration')]);
  const snap = core.execute(c('createContextSnapshot', context));
  const binding = { projectId: serial.projectId, branchId: serial.branch, documentId: serial.doc.objectId, snapshotId: snap.snapshotId,
    inputHash: snap.inputHash, expectedHead: serial.latest.revisionId, toolId: 'ux01-direct-proposal', allowedTools: ['readContext', 'submitCandidate', 'candidateResult'] };
  const basis = { schema: 'synthetic-control/v1', synthetic: true, fixtureId: 'ux01-direct-proposal', revision: '1', scope: binding, historicalDelegationHash: hash(canonical(context.delegation)) };
  const direct = core.agentTools(binding, () => basis).call({ tool: 'submitCandidate', arguments: { requestId: newId(), output: { schema: 'text/v1', text: 'UX01 无运行的直接提案' }, sources: context.materials.map(m => m.reference) } });
  const batch = core.execute(c('createVideoBatch', { branchId: serial.branch, planId: serial.planObject.objectId, revisionId: serial.planRevision.revisionId,
    requirementIds: [serial.body.requirements[0].requirementId], config: structuredClone(fakeVideoConfig) }));
  const targetId = batch.targets[0].objectId, session = core.openReviewSession(serial.projectId, members[0].actorId);
  const host = core.controlHost([{ actorId: members[0].actorId, actions: ['contract', 'override', 'authorize', 'revoke'] }]);
  const control = (type, payload) => host.execute(c(type, payload, { expectedVersion: core.query({ projectId: serial.projectId, type: 'projectControl' }).version }), session);
  const materials = videoMaterials(core, serial.projectId, targetId), scope = { branchId: serial.branch, documentIds: [targetId], responsibility: 'video' };
  control('setUserOverride', { text: 'UX01 只委派合成未知响应测试', scope, mode: 'delegate', rule: { ...scope, materials, actions: ['readContext', 'candidateResult', 'submitCandidate', 'execute'], maxIterations: 1 }, expiresAt: null, supersedes: [], startRevisionId: core.query({ projectId: serial.projectId, type: 'videoTarget', objectId: targetId }).state.head });
  const executor = videoExecutor(fakeVideoConfig), authorization = control('authorizeProduction', { text: 'UX01 本机合成仅一次，无外发', scope, materials, executor,
    controlHashes: [{ documentId: targetId, controlHash: core.query({ projectId: serial.projectId, type: 'effectiveControl', branchId: serial.branch, responsibility: 'video', documentId: targetId }).controlHash }],
    expiresAt: Date.now() + 3600000, limits: { maxCalls: 1, maxConcurrent: 1, maxInputBytes: 2097152, maxOutputBytes: 16384, maxAmount: null }, derivation: 'none' });
  const unknown = prepareVideoRun({ core, projectId: serial.projectId, objectId: targetId, authorizationId: authorization.id });
  await runVideoStep({ core, projectId: serial.projectId, workId: unknown.workId, policy: { authorizationId: authorization.id, responsibility: 'video', executor },
    executor: fakeVideoProvider(join(root, 'ux01-unknown.sqlite'), { mode: 'lost-response' }), workerId: 'ux01-synthetic' });
  const events = projectId => { const out = []; let after = 0; for (;;) { const rows = core.query({ projectId, type: 'events', after, limit: 200 }); out.push(...rows); if (rows.length < 200) return out; after = rows.at(-1).sequence; } };
  const facts = () => projects.map(p => ({ project: core.query({ projectId: p.projectId, type: 'project' }),
    overview: core.query({ projectId: p.projectId, type: 'workspaceOverview', branchId: p.branchId }),
    branch: core.query({ projectId: p.projectId, type: 'branch', branchId: p.branchId }),
    events: events(p.projectId),
    runs: core.query({ projectId: p.projectId, type: 'executionRuns' }).map(r => core.query({ projectId: p.projectId, type: 'executionRun', runId: r.runId })) }));
  const policy = { actorIds: members.map(m => m.actorId), projects };
  return { root, core, short, serial, empty, members, projects, policy, facts, otherEpisode, otherDoc, storyOperationDoc, direct, unknown, unknownTargetId: targetId };
}
