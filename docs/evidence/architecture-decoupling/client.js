// Audit-only replacement view, installed by CDP into an empty same-origin page.
// It imports no existing page/controller, owns no database, and implements no
// approval, candidate, source, permission, or transaction rule.
(async () => {
  document.title = '独立客户端合同探针';
  document.body.replaceChildren();
  const make = (tag, id, text = '') => {
    const el = document.createElement(tag); el.id = id; el.textContent = text;
    document.body.append(el); return el;
  };
  make('h1', 'title', '独立客户端 · 合成作品');
  make('p', 'boundary', '架构验证界面。全部写入和人审由原工作台接口核验。');
  make('p', 'status'); make('pre', 'view');
  const text = make('textarea', 'text'); text.rows = 5; text.cols = 70;
  const save = make('button', 'save', '保存明确版本');
  make('pre', 'review');
  const answer = make('input', 'answer'); answer.setAttribute('aria-label', '本次确认码');
  const confirm = make('button', 'confirm', '确认所示动作');
  const screen = make('div', 'screen');
  const play = make('button', 'play', '连续播放准确计划');
  const log = [], trace = []; let current, pending, player, last, error;
  async function send(path, payload) {
    const response = await fetch('/api/' + path, { method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const body = await response.json();
    log.push({ path, status: response.status, ok: body.ok, code: body.error?.code ?? null });
    if (!body.ok) throw Object.assign(Error(body.error.code), body.error);
    return body.result;
  }
  async function show(projectId, objectId) {
    const doc = await send('document', { projectId, objectId });
    current = { projectId, objectId, expectedHead: doc.state.head };
    text.value = doc.revisions.find(r => r.revisionId === doc.state.head)?.content.text ?? '';
    document.querySelector('#view').textContent = JSON.stringify({ project: doc.project.name,
      document: doc.document.name, head: doc.state.head, selection: doc.state.selection }, null, 2);
    return doc;
  }
  save.onclick = async () => { try {
    last = await send('save', { ...current, commandId: crypto.randomUUID(), text: text.value });
    await show(current.projectId, current.objectId);
    document.querySelector('#status').textContent = '版本已保存，采用仍是独立事实';
  } catch (e) { error = e.code ?? e.message; } };
  async function review(intent) {
    pending = await send('review', intent);
    document.querySelector('#review').textContent = JSON.stringify(pending.view, null, 2) + '\n确认码：' + pending.challenge;
    return { reviewId: pending.reviewId, challenge: pending.challenge, view: pending.view };
  }
  confirm.onclick = async () => { try {
    last = await send('confirm', { reviewId: pending.reviewId, answer: answer.value });
    pending = null; answer.value = ''; document.querySelector('#review').textContent = '';
  } catch (e) { error = e.code ?? e.message; } };
  async function loadPlayback(params) {
    if (player) await player.close();
    trace.length = 0;
    // Existing playback engine is reusable; the original edit page is absent.
    const { EditPlayer } = await import('/edit-player.js');
    const playback = await send('edit-playback', params);
    player = new EditPlayer(screen, (message, state) => {
      document.querySelector('#status').textContent = message;
      if (state) trace.push(state);
    });
    await player.load(playback, async materialRevisionId => {
      const r = await send('edit-bytes', { ...params, materialRevisionId });
      return Uint8Array.from(atob(r.base64), c => c.charCodeAt(0));
    });
    return { ready: playback.ready, clips: playback.clips.length, sounds: playback.sounds.length };
  }
  play.onclick = () => player.play().catch(e => { error = e.message; });
  window.audit = { send, show, review, loadPlayback, log, trace,
    get last() { return last; }, get error() { return error; },
    reset() { last = null; error = null; }, snapshot: () => player?.snapshot(),
    close: () => player?.close() };
})();
