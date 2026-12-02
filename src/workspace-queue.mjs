// Wake local dispatchers after durable queue/control changes. This signal is only
// a hint: workers still check the database, permissions and leases before launch.
const listenersByRoot = new Map();
const queueCommands = new Set([
  'createExecutionRun', 'advanceExecutionRun', 'reconcileExecutionWork',
  'completeExecutionAttempt', 'failExecutionAttempt', 'receiveControlledResult',
  'recordControlledOutcome', 'reconcileControlledAttempt',
  'reconcileImageSubmission', 'reconcileAudioSubmission', 'reconcileVideoSubmission',
]);

export function wakeWorkspaceQueue(root, projectId, type, controlChanged = false) {
  if (!controlChanged && !queueCommands.has(type)) return;
  for (const wake of listenersByRoot.get(root) ?? []) wake(projectId);
}

export function watchWorkspaceQueue(core, projects, tick) {
  const {root} = core;
  const listeners = listenersByRoot.get(root) ?? new Set();
  listenersByRoot.set(root, listeners);
  const pending = new Set();
  let scheduled = null;
  let running = null;
  let stopped = false;
  const schedule = () => {
    if (stopped || running || scheduled || !pending.size) return;
    scheduled = setImmediate(() => {
      scheduled = null;
      const batch = new Set(pending);
      pending.clear();
      running = Promise.resolve().then(() => stopped ? undefined : tick(batch))
        .catch(() => { /* a subsequent durable change can retry the scan */ })
        .finally(() => { running = null; schedule(); });
    });
  };
  const wake = projectId => {
    if (stopped || !projects.some(p => p.projectId === projectId)) return;
    pending.add(projectId);
    schedule();
  };
  listeners.add(wake);
  for (const {projectId} of projects) wake(projectId);
  return async () => {
    stopped = true;
    if (scheduled) clearImmediate(scheduled);
    pending.clear();
    listeners.delete(wake);
    if (!listeners.size) listenersByRoot.delete(root);
    await running;
  };
}
