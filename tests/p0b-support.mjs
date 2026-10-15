import { Core, newId } from '../src/core.mjs';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
export function setup(t, parent=tmpdir()) {
  const root = mkdtempSync(join(parent, 'p0b-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const members = ['甲', '乙'].map(name => ({ actorId: newId(), name, uid: process.getuid() }));
  const core = new Core(root, { members, confirm: async (_view, challenge) => challenge });
  const projectId = newId();
  const command = (type, payload, extra = {}) => ({ projectId, commandId: newId(), type, expectedVersion: null, payload, ...extra });
  core.execute(command('createProject', { name: '合成-v1-作品' }));
  const object = (kind = 'Document', name = '合成正文') => core.execute(command('createObject', { kind, name })).objectId;
  const branch = core.execute(command('createBranch', { name: '主线', fromBranchId: null, expectedSourceVersion: null })).branchId;
  const query = (type, args = {}) => core.query({ projectId, type, ...args });
  const revision = (objectId, text, parentRevisionIds = [], inputs = [], branchId = branch) => core.execute(command('createRevision', {
    objectId, branchId, parentRevisionIds, expectedHead: query('branchObject', { branchId, objectId }).head,
    content: { schema: 'text/v1', text }, inputs
  }));
  const human = async (type, payload, member = 0) => {
    const c = command(type, payload);
    const session = core.openReviewSession(projectId, members[member].actorId);
    const approvalToken = await core.confirmReview(c, session);
    return core.execute({ ...c, approvalToken });
  };
  const adopt = async (objectId, revisionId, branchId = branch, member = 0, baseline = 'current') => {
    const p = { branchId, objectId, revisionId, expectedSelection: query('branchObject', { branchId, objectId }).selectionVersion, baseline, reason: '合成创作者明确决定' };
    await human('approveRevision', p, member);
    return human('adoptRevision', p, member);
  };
  return { root, core, projectId, command, object, branch, query, revision, human, adopt, members };
}

