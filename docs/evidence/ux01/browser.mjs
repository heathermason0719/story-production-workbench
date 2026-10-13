import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { ux01Fixture } from '../../../tests/ux01-fixture.mjs';
import { startWorkspace } from '../../../src/workspace.mjs';
import { browser } from '../../../tests/browser-driver.mjs';
import { watch } from '../p5a01/browser.mjs';
import { editTone } from '../../../tests/edit-fixture.mjs';
import { syntheticPNG } from '../../../src/image-codec.mjs';
import { newId } from '../../../src/core.mjs';
import { setup } from '../../../tests/p0b-support.mjs';

const pause = ms => new Promise(r => setTimeout(r, ms));
const waitLong = async (page, expression, timeout = 30000) => { const started = Date.now(); while (Date.now() - started < timeout) { if (await page.evaluate(expression)) return; await pause(100); } throw Error('Timed wait failed: ' + expression); };
const ready = page => page.wait("document.body?.dataset.workspaceReady==='true' && document.querySelector('#workspace-notice')?.dataset.state==='ready' && !!document.querySelector('#workspace-project')?.value");
const readyAt = async (page, path) => { await page.wait(`location.pathname===${JSON.stringify(path)}`); await ready(page); };
const settled = page => page.wait("document.querySelector('#status')?.textContent==='事实已刷新'");
const select = async (page, selector, value) => page.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
const api = (page, path, payload) => page.evaluate(`fetch(${JSON.stringify('/api/' + path)},{method:'POST',headers:{'Content-Type':'application/json'},body:${JSON.stringify(JSON.stringify(payload))}}).then(r=>r.json())`);
const key = (page, name, code = name) => page.cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: name, code }).then(() => page.cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: name, code }));
const files = ['src', 'web'].flatMap(d => readdirSync(new URL('../../../' + d, import.meta.url)).filter(f => /\.(mjs|js|html|css)$/.test(f)).map(f => d + '/' + f));
const hash = p => createHash('sha256').update(readFileSync(new URL('../../../' + p, import.meta.url))).digest('hex');
const sourceSha256 = Object.fromEntries(files.map(p => [p, hash(p)]));

export async function acceptance(out) {
  mkdirSync(out, { recursive: false });
  const cleanup = [], gates = {}, observations = [], s = await ux01Fixture({ after: f => cleanup.push(f) });
  let chrome, roChrome, writerChrome, host, page; const serial = s.serial;
  const targetURL = (path, project = serial, extra = {}) => {
    const params = new URLSearchParams({ project: project.projectId, episode: project.episode?.objectId ?? 'project', ...extra });
    return new URL(path + '?' + params, host.url).href;
  };
  const navigate = async (path, project, extra) => { await page.evaluate('window.__ux01NavigationMarker=true'); await page.cdp('Page.navigate', { url: targetURL(path, project, extra) }); await page.wait("!window.__ux01NavigationMarker"); await ready(page); };
  const screenshot = async name => writeFileSync(join(out, name + '.png'), await page.screenshot(), { flag: 'wx' });
  const record = async label => {
    const row = await page.evaluate("({path:location.pathname,search:location.search,projectId:document.querySelector('#workspace-project').value,episode:document.querySelector('#workspace-episode').value,member:document.querySelector('#workspace-member').textContent,projectLabel:document.querySelector('#workspace-project').selectedOptions[0]?.textContent,position:document.querySelector('#workspace-location').textContent})");
    assert.equal(row.projectId, serial.projectId, label); assert.equal(row.episode, serial.episode.objectId, label); assert.match(row.projectLabel, /合成连载/); assert.match(row.member, /成员 甲/); observations.push({ label, ...row }); return row;
  };
  const report = { schema: 'ux01-chrome/v1', oracle: { source: 'task-4-brief; Alpha创作者工作台UX规划 U1–U11/E02/E03', required: 'Exact scoped targets, truthful names and facts, retained operations and interrupted input.' }, sourceSha256, gates, observations, syntheticOnly: true, realProviderCalls: 0 };
  try {
    host = await startWorkspace({ root: s.root, policy: s.policy }); chrome = await browser();
    page = await chrome.page(host.url); await page.wait("!!document.querySelector('#workspace-chooser') && !document.querySelector('#workspace-chooser').hidden");
    await page.cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    assert.equal(await page.evaluate("document.querySelector('#workspace-project').value"), '');
    assert.equal(await page.evaluate("document.querySelector('main').hidden"), true);
    const choices = await page.evaluate("[...document.querySelectorAll('.workbench-project-card strong')].map(e=>e.textContent)");
    assert.deepEqual(choices, ['合成短片', '合成连载', '合成空作品']); gates.chooserAndNames = true;
    await navigate('/images'); await record('E02 before');
    await screenshot('serial-images');
    for (const path of ['/videos', '/audio', '/edit', '/reuse', '/', '/av', '/overview']) {
      await page.click(`#workspace-navigation a[data-page="${path}"]`); await readyAt(page, path); await record('cycle ' + path);
      assert.equal(await page.evaluate('location.pathname'), path);
      await screenshot('serial-' + (path === '/' ? 'story' : path.slice(1)));
    }
    gates.sevenRouteCycle = true; gates.e02Green = true;
    await navigate('/reuse');
    const reuseNames = await page.evaluate("[...document.querySelector('#project').options].map(e=>e.textContent)");
    assert.ok(reuseNames.every((n, i) => n.includes(choices[i]) && n !== '甲')); gates.e03Green = true;
    const before = s.facts();
    const nav = await api(page, 'navigation', { projectId: serial.projectId, episode: serial.episode.objectId, path: '/overview' });
    assert.equal(nav.ok, true); assert.equal(nav.result.pending.find(p => p.revisionId === s.direct.revisionId)?.runId, null);
    assert.ok(nav.result.attention.some(a => a.runId === s.unknown.runId && a.status === 'unknown'), JSON.stringify(nav.result.attention));
    assert.ok(!nav.result.objects.some(o => o.objectId === s.otherDoc.objectId));
    for (const path of ['/', '/av', '/images', '/videos', '/audio', '/edit', '/reuse']) assert.equal((await api(page, 'navigation', { projectId: serial.projectId, episode: serial.episode.objectId, path })).ok, true);
    assert.deepEqual(s.facts(), before); gates.readOnlyNavigationAndRuntimeFacts = true;
    await navigate('/overview');
    assert.match(await page.evaluate('document.body.innerText'), /unknown|待核对|未知/);
    await page.click(`a[href*="revision=${s.direct.revisionId}"]`); await readyAt(page, '/');
    await page.wait(`document.querySelector('#right-revision')?.value===${JSON.stringify(s.direct.revisionId)}`);
    assert.equal(new URL(await page.evaluate('location.href')).searchParams.get('revision'), s.direct.revisionId);
    gates.directProposalDeepLink = true;
    await navigate('/', serial, { object: serial.doc.objectId, revision: serial.historical.revisionId });
    await page.wait(`document.querySelector('#right-revision').value===${JSON.stringify(serial.historical.revisionId)}`);
    assert.match(await page.evaluate("document.querySelector('#right-content').textContent"), /UX01 历史准确文本/);
    await record('historical story');
    await page.click('#workspace-navigation a[data-page="/av"]'); await readyAt(page, '/av');
    await page.click('#workspace-navigation a[data-page="/"]'); await readyAt(page, '/');
    assert.equal(await page.evaluate("document.querySelector('#right-revision').value"), serial.historical.revisionId);
    // New authority facts update the summary, while the exact comparison stays old.
    await page.evaluate("(()=>{const original=fetch;window.fetch=async(...args)=>{const response=await original(...args);if(args[0]==='/api/navigation')window.__ux01LastNavigation=await response.clone().json();return response;};})()");
    const head = s.core.query({ projectId: serial.projectId, type: 'branchObject', branchId: serial.branch, objectId: serial.doc.objectId }).head;
    writerChrome = await browser(); const writer = await writerChrome.page(targetURL('/overview') + new URL(host.sessions[2].url).hash); await ready(writer);
    const updated = await api(writer, 'save', { projectId: serial.projectId, objectId: serial.doc.objectId, commandId: newId(), expectedHead: head, text: 'UX01 另一成员更新的准确正文' });
    assert.equal(updated.ok, true); const external = updated.result; await writer.close();
    await waitLong(page, `window.__ux01LastNavigation?.result?.saved.some(r=>r.revisionId===${JSON.stringify(external.revisionId)})`);
    assert.equal(await page.evaluate("document.querySelector('#right-revision').value"), serial.historical.revisionId);
    assert.match(await page.evaluate("document.querySelector('#right-content').textContent"), /UX01 历史准确文本/);
    observations.push({ label: 'background update', newRevisionId: external.revisionId, viewedRevisionId: serial.historical.revisionId }); gates.backgroundRefreshKeepsHistoricalView = true;
    await page.evaluate('window.__ux01ReloadMarker=true'); await page.cdp('Page.reload', { ignoreCache: true }); await page.wait("!window.__ux01ReloadMarker && document.body.dataset.workspaceReady==='true'");
    assert.equal(await page.evaluate("document.querySelector('#right-revision').value"), serial.historical.revisionId);
    const remembered = await page.evaluate('location.href'); await page.close(); page = await chrome.page(remembered); await ready(page);
    assert.equal(await page.evaluate("document.querySelector('#right-revision').value"), serial.historical.revisionId);
    await page.click('#workspace-navigation a[data-page="/av"]'); await readyAt(page, '/av');
    await page.cdp('Page.navigate', { url: remembered }); await ready(page);
    const history = await page.cdp('Page.getNavigationHistory'); const previous = history.entries[history.currentIndex - 1];
    if (previous) {
      await page.cdp('Page.navigateToHistoryEntry', { entryId: previous.id });
      // Existing pageshow intentionally reloads BFCache entries. Wait through
      // that transition, then use the same visible authority oracle.
      await pause(500); await readyAt(page, new URL(previous.url).pathname);
      await page.wait(`document.querySelector('#workspace-project')?.value===${JSON.stringify(serial.projectId)} && document.querySelector('#workspace-episode')?.value===${JSON.stringify(serial.episode.objectId)}`);
      await record('browser back');
    }
    gates.historicalVersionReloadReopenReturn = true;
    // Explicit bad identifiers remain in the URL and suppress the editor.
    await page.cdp('Page.navigate', { url: targetURL('/videos', serial, { object: serial.doc.objectId, revision: serial.historical.revisionId }) });
    await page.wait("document.querySelector('#workspace-notice-text')?.textContent.includes('NAV_ROUTE_MISMATCH')");
    assert.equal(await page.evaluate("document.querySelector('main').hidden"), true);
    assert.equal(new URL(await page.evaluate('location.href')).searchParams.get('object'), serial.doc.objectId);
    await page.cdp('Page.navigate', { url: targetURL('/', serial, { object: s.short.doc.objectId }) });
    await page.wait("document.querySelector('#workspace-notice-text')?.textContent.includes('NAV_TARGET_NOT_FOUND')");
    await page.cdp('Page.navigate', { url: targetURL('/overview', { projectId: newId() }) });
    await page.wait("document.querySelector('#workspace-notice-text')?.textContent.includes('PROJECT_NOT_ALLOWED')");
    gates.invalidTargetsNoFallback = true;
    // The same scoped project must stay visible at all target viewport sizes.
    for (const [width, height] of [[1280, 800], [1440, 900], [390, 844]]) {
      await navigate('/overview'); await page.cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      const layout = await page.evaluate("(()=>{const e=document.querySelector('#workspace-project').getBoundingClientRect(),n=document.querySelector('#workspace-navigation').getBoundingClientRect();return {width:innerWidth,projectVisible:e.width>0&&e.top>=0&&e.bottom<=innerHeight,navigationVisible:n.width>0,scrollWidth:document.documentElement.scrollWidth};})()");
      assert.equal(layout.projectVisible, true); assert.equal(layout.navigationVisible, true); observations.push({ label: 'viewport', ...layout }); await screenshot('overview-' + width);
    }
    await page.cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await page.evaluate("document.querySelector('#workspace-navigation a[data-page=\"/images\"]').focus()"); await key(page, 'Enter'); await readyAt(page, '/images'); await record('keyboard navigation');
    await key(page, 'Tab'); assert.ok(await page.evaluate('!!document.activeElement')); gates.keyboardAndViewports = true;
    for (const project of [s.short, s.empty]) { await navigate('/overview', project); assert.equal(await page.evaluate("document.querySelector('#workspace-project').value"), project.projectId); await screenshot(project === s.short ? 'short-overview' : 'empty-overview'); }
    await navigate('/images', s.empty); assert.ok(await page.evaluate("!document.querySelector('#workspace-empty').hidden")); await screenshot('empty-images'); gates.shortAndEmpty = true;
    for (const [path, candidate, medium] of [['/videos', serial.videos[0], 'video'], ['/audio', serial.speech, 'audio']]) {
      const revision = s.core.query({ projectId: serial.projectId, type: 'revision', revisionId: candidate.revisionId });
      await navigate(path, serial, { object: revision.objectId, revision: revision.revisionId }); await settled(page);
      await page.wait(`document.querySelector('article[data-revision-id="${revision.revisionId}"]')?.dataset.navSelected==='true'`);
      await page.wait(`document.querySelector('article[data-revision-id="${revision.revisionId}"] ${medium}')?.readyState>0`);
      assert.equal(new URL(await page.evaluate('location.href')).searchParams.get('revision'), revision.revisionId);
      await page.click(`article[data-revision-id="${revision.revisionId}"] button[data-action="preview"]`); await settled(page);
      await screenshot('retained-' + medium + '-candidate');
    }
    gates.exactFakeVideoAudioCandidatesPreview = true;

    // Actual retained story save/fork and independent human decisions.
    await navigate('/', serial, { object: s.storyOperationDoc.objectId });
    await page.evaluate("(()=>{const original=fetch;window.__ux01DraftRequests=[];window.fetch=async(...args)=>{if(args[0]==='/api/draft'){window.__ux01DraftRequests.push(JSON.parse(args[1].body));const response=await original(...args);if(window.__ux01DraftRequests.length<=2)throw Error('UX01 synthetic confirmed save response lost');return response;}return original(...args);};})()");
    await page.fill('#editor', 'UX01 未确认草稿保留'); await page.wait("document.querySelector('#message').textContent.includes('连接中断')");
    const storyURL = await page.evaluate('location.href'); await page.click('#workspace-navigation a[data-page="/images"]'); await pause(100);
    assert.equal(await page.evaluate('location.href'), storyURL); assert.equal(await page.evaluate("document.querySelector('#editor').value"), 'UX01 未确认草稿保留');
    await page.click('#save-draft'); await page.wait("document.querySelector('#message').textContent.includes('草稿已保存')");
    const draftKeys = await page.evaluate('window.__ux01DraftRequests.map(r=>r.commandId)'); assert.ok(draftKeys.length >= 2); assert.equal(draftKeys[0], draftKeys[1]); gates.storyLostResponseSameKeyGuard = true;
    await page.fill('#editor', 'UX01 Chrome 显式留存正文'); await page.click('#save');
    await page.wait("document.querySelector('#message').textContent.startsWith('已保存版本 ')");
    const savedStory = await page.evaluate("document.querySelector('#right-revision').value");
    const storyState = () => s.core.query({ projectId: serial.projectId, type: 'branchObject', branchId: serial.branch, objectId: s.storyOperationDoc.objectId });
    assert.equal(storyState().head, savedStory); assert.equal(s.core.query({ projectId: serial.projectId, type: 'revision', revisionId: savedStory }).content.text, 'UX01 Chrome 显式留存正文');
    assert.notEqual(storyState().selection, savedStory);
    const originalDirection = await page.evaluate("document.querySelector('#direction').value");
    await page.fill('#direction-name', 'UX01 Chrome 历史新写法'); await page.click('#fork');
    await page.wait("document.querySelector('#message').textContent.startsWith('已从指定历史版本开始新写法')");
    assert.notEqual(await page.evaluate("document.querySelector('#direction').value"), originalDirection); assert.ok((await page.evaluate("document.querySelector('#direction-source').textContent")).includes(savedStory));
    for (const button of ['approve', 'adopt']) {
      await page.click('#' + button); await page.wait("document.querySelector('#review-dialog').open");
      await page.fill('#answer', await page.evaluate("document.querySelector('#challenge').textContent")); await page.click('#confirm'); await page.wait("!document.querySelector('#review-dialog').open");
      if (button === 'approve') assert.notEqual(storyState().selection, savedStory); else assert.equal(storyState().selection, savedStory);
    }
    gates.storySaveForkReview = true;
    await navigate('/av', serial, { object: serial.planObject.objectId, revision: serial.planRevision.revisionId });
    const description = await page.evaluate("document.querySelector('#shots textarea')?.value");
    const avEditor = '#shots textarea'; await page.fill(avEditor, description + ' UX01 未保存修改');
    const avURL = await page.evaluate('location.href'); await page.click('#workspace-navigation a[data-page="/images"]');
    await pause(100); assert.equal(await page.evaluate('location.href'), avURL); assert.ok(await page.evaluate("document.querySelector('#shots textarea').value.includes('UX01 未保存修改')")); gates.avNavigationGuard = true;
    await page.click('#save'); await page.wait("document.querySelector('#status').textContent.includes('提案版本已保存')"); gates.avExplicitSave = true;
    // The old selected plan is still independently addressable after the new save.
    await navigate('/edit', serial, { object: serial.edit.objectId, revision: serial.edit.revisionId }); await settled(page);
    await page.click('#load'); await settled(page); const playback = await watch(page); assert.equal(playback.twoVideoShots, true); gates.actualVideoAudioPlayback = true;
    const gainSelector = '#soundAdjustments input[data-field="gain"]'; await page.fill(gainSelector, '0.6');
    const editURL = await page.evaluate('location.href'); await page.click('#workspace-navigation a[data-page="/images"]'); await pause(100);
    assert.equal(await page.evaluate('location.href'), editURL); assert.equal(await page.evaluate(`document.querySelector(${JSON.stringify(gainSelector)}).value`), '0.6'); gates.editNavigationGuard = true;
    await page.click('#save'); await settled(page); gates.editTimingSave = true;

    // File selection/permission text is unconfirmed work until receipt succeeds.
    const pngFile = join(s.root, 'ux01-explicit-synthetic.png'), wavFile = join(s.root, 'ux01-explicit-synthetic.wav');
    writeFileSync(pngFile, syntheticPNG(32, 32, 22)); writeFileSync(wavFile, editTone());
    for (const [path, file] of [['/images', pngFile], ['/audio', wavFile]]) {
      await navigate(path); await settled(page);
      const doc = await page.cdp('DOM.getDocument'), input = await page.cdp('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#localFile' });
      await page.cdp('DOM.setFileInputFiles', { nodeId: input.nodeId, files: [file] });
      await page.fill('#localDescription', 'UX01 明确合成文件'); const url = await page.evaluate('location.href');
      await page.click('#workspace-navigation a[data-page="/overview"]'); await pause(100); assert.equal(await page.evaluate('location.href'), url);
      assert.equal(await page.evaluate("document.querySelector('#localFile').files.length"), 1); gates[path + 'LocalFileGuard'] = true;
      if (path === '/images') {
        const previous = s.core.query({ projectId: serial.projectId, type: 'localImageTarget', objectId: serial.image.objectId }).state.selection;
        await page.fill('#localCreator', '合成测试生成器'); await page.fill('#localOrigin', '隔离本机'); await page.fill('#localPermission', '仅合成验收'); await page.click('#localConsent'); await page.click('#localReceive'); await settled(page);
        const target = s.core.query({ projectId: serial.projectId, type: 'localImageTarget', objectId: serial.image.objectId }), received = target.state.head;
        assert.notEqual(received, previous); assert.equal(target.state.selection, previous);
        for (const action of ['preview', 'rejectRevision', 'approveRevision', 'adoptRevision']) {
          await page.click(`article[data-revision-id="${received}"] button[data-action="${action}"]`);
          if (action !== 'preview') { await page.wait("document.querySelector('#review').open"); await page.click('#confirm'); await page.wait("!document.querySelector('#review').open"); }
          await settled(page);
          if (action === 'rejectRevision') assert.equal(s.core.query({ projectId: serial.projectId, type: 'localImageTarget', objectId: serial.image.objectId }).state.selection, previous);
        }
        assert.equal(s.core.query({ projectId: serial.projectId, type: 'localImageTarget', objectId: serial.image.objectId }).state.selection, received);
        await navigate('/images', serial, { object: serial.image.objectId, revision: previous }); await settled(page);
        assert.equal(await page.evaluate(`document.querySelector('article[data-revision-id="${previous}"]').dataset.navSelected`), 'true');
        gates.localImageReceivePreviewRejectApproveAdoptRepair = true;
      }
      // Leave the buffer explicitly without changing facts; a new tab starts clean.
      page.acceptNextBeforeUnload(); await page.close(); page = await chrome.page(targetURL('/overview')); await ready(page);
    }
    roChrome = await browser(); const ro = await roChrome.page(targetURL('/images') + new URL(host.sessions[1].url).hash); await ready(ro); await settled(ro);
    const roBefore = s.facts(); assert.match(await ro.evaluate("document.querySelector('#workspace-member').textContent"), /只读/);
    assert.equal(await ro.evaluate("document.querySelector('#localReceive').disabled"), true);
    for (const path of ['/videos', '/audio', '/edit', '/reuse', '/', '/av']) { await ro.click(`#workspace-navigation a[data-page="${path}"]`); await readyAt(ro, path); }
    assert.deepEqual(s.facts(), roBefore); await ro.close(); gates.readonlyMemberFactsUnchanged = true;
    // Network loss is shown in-place, preserving an explicit target.
    await navigate('/overview'); await page.cdp('Network.enable'); await page.cdp('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
    await page.click('#overview-refresh'); await page.wait("document.querySelector('#workspace-notice-text').textContent.includes('无法确认')");
    assert.equal(await page.evaluate("document.querySelector('#workspace-project').value"), serial.projectId); gates.offlineNotEmpty = true;
    await page.cdp('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }); await page.click('#workspace-retry');
    await page.wait("document.querySelector('#workspace-notice').dataset.state==='ready'");
    await page.close(); await host.close();
    host = await startWorkspace({ root: s.root, policy: s.policy, sessionLifetimeMs: 5000 });
    page = await chrome.page(targetURL('/edit', serial, { object: serial.edit.objectId }) + new URL(host.url).hash); await ready(page); await settled(page);
    await page.fill('#soundAdjustments input[data-field="gain"]', '0.7');
    await page.wait("document.querySelector('#workspace-notice-text').textContent.includes('SESSION_EXPIRED')");
    assert.equal(await page.evaluate("document.querySelector('#save').disabled"), true);
    await page.fill('#workspace-reentry-link', host.issueReentry(s.members[0].actorId).url); await page.click('#workspace-reenter');
    await page.wait("document.querySelector('#workspace-notice-text').textContent.startsWith('已以原成员重新进入')");
    assert.equal(await page.evaluate("document.querySelector('#soundAdjustments input[data-field=gain]').value"), '0.7');
    assert.equal(await page.evaluate("document.querySelector('#save').disabled"), false);
    gates.naturalExpiryReentryBuffer = true;
    assert.deepEqual(chrome.errors, []); assert.deepEqual(roChrome.errors, []); assert.deepEqual(writerChrome.errors, []); report.browser = chrome.version;
    report.targetUnchangedDuringRun = files.every(p => hash(p) === sourceSha256[p]); report.passed = report.targetUnchangedDuringRun;
  } catch (e) {
    report.passed = false; report.error = { message: e.message, stack: e.stack };
    if (page) { try { report.failureDOM = await page.evaluate('document.body.innerText'); await screenshot('failure'); } catch { /* Browser failure already recorded. */ } }
  } finally {
    report.gaps = report.passed ? ['Human creator trial excluded by explicit task scope; synthetic small works only.'] : ['All gates after the first observed failure remain unverified.'];
    writeFileSync(join(out, 'results.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
    if (host) await host.close(); if (chrome) await chrome.close(); if (roChrome) await roChrome.close(); if (writerChrome) await writerChrome.close(); cleanup.reverse().forEach(f => f());
  }
  return report;
}
export async function initialExpiryAcceptance(out) {
  mkdirSync(out, { recursive: false }); const cleanup = [], s = setup({ after: f => cleanup.push(f) });
  const doc = s.core.execute(s.command('createDocument', { name: '首次到期精确文稿', purpose: 'script', episodeId: null })), revision = s.revision(doc.objectId, '首次载入到期后仍须进入这份准确文稿');
  let host, chrome, page;
  const report = { schema: 'ux01-initial-expiry/v1', oracle: { source: 'Main identified failure and UX-01 U9: first-load expiry followed by trusted same-member reentry', required: 'Reentry initializes the page, reveals main and retains exact project/object/revision with restored write permission.' }, sourceSha256, projectId: s.projectId, objectId: doc.objectId, revisionId: revision.revisionId, trustedSessionLifetimeMs: 5000, noFakeClockOrRowPatch: true };
  try {
    host = await startWorkspace({ root: s.root, policy: { actorId: s.members[0].actorId, projects: [{ projectId: s.projectId, branchId: s.branch, members: s.members }] }, sessionLifetimeMs: 5000 });
    await pause(5100); chrome = await browser();
    const link = new URL(host.url); link.search = new URLSearchParams({ project: s.projectId, episode: 'project', object: doc.objectId, revision: revision.revisionId });
    page = await chrome.page(link.href); await page.wait("document.querySelector('#workspace-notice-text')?.textContent.includes('SESSION_EXPIRED')");
    report.expiredInitialLoad = await page.evaluate("({mainHidden:document.querySelector('main').hidden,notice:document.querySelector('#workspace-notice-text').textContent})"); assert.equal(report.expiredInitialLoad.mainHidden, true);
    writeFileSync(join(out, 'initial-expired.png'), await page.screenshot(), { flag: 'wx' });
    await page.fill('#workspace-reentry-link', host.issueReentry(s.members[0].actorId).url); await page.click('#workspace-reenter');
    await page.wait("document.querySelector('#workspace-notice-text').textContent.startsWith('已以原成员重新进入')");
    report.afterReentry = await page.evaluate("({mainHidden:document.querySelector('main').hidden,projectId:document.querySelector('#workspace-project').value,objectId:new URL(location.href).searchParams.get('object'),revisionId:document.querySelector('#right-revision').value,saveDisabled:document.querySelector('#save').disabled,editorReadOnly:document.querySelector('#editor').readOnly,editorText:document.querySelector('#editor').value,ready:document.body.dataset.workspaceReady})");
    writeFileSync(join(out, 'after-reentry.png'), await page.screenshot(), { flag: 'wx' });
    assert.equal(report.afterReentry.mainHidden, false); assert.equal(report.afterReentry.projectId, s.projectId); assert.equal(report.afterReentry.objectId, doc.objectId); assert.equal(report.afterReentry.revisionId, revision.revisionId); assert.equal(report.afterReentry.editorText, '首次载入到期后仍须进入这份准确文稿'); assert.equal(report.afterReentry.editorReadOnly, false);
    await page.fill('#editor', report.afterReentry.editorText + '（重新进入后可继续编辑）'); await page.wait("document.querySelector('#save').disabled===false");
    report.writePermissionRestored = await page.evaluate("({editorReadOnly:document.querySelector('#editor').readOnly,saveDisabled:document.querySelector('#save').disabled})"); assert.equal(report.writePermissionRestored.editorReadOnly, false);
    report.passed = true;
  } catch (e) { report.passed = false; report.error = { message: e.message, stack: e.stack }; if (page) report.failureDOM = await page.evaluate('document.body.innerText').catch(() => 'Unavailable'); }
  finally { report.changedSources = files.filter(p => hash(p) !== sourceSha256[p]); report.targetUnchangedDuringRun = report.changedSources.length === 0; report.passed = report.passed && report.targetUnchangedDuringRun; writeFileSync(join(out, 'results.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' }); if (host) await host.close(); if (chrome) await chrome.close(); cleanup.reverse().forEach(f => f()); }
  return report;
}
export async function pendingExpiryAcceptance(out) {
  mkdirSync(out, { recursive: false }); const cleanup = [], s = setup({ after: f => cleanup.push(f) });
  const doc = s.core.execute(s.command('createDocument', { name: '到期前待确认草稿', purpose: 'script', episodeId: null })), revision = s.revision(doc.objectId, '原始正文');
  let host, chrome, page;
  const report = { schema: 'ux01-pending-expiry/v1', oracle: { source: 'Review identified story controls locking the shared reentry button; UX-01 U8/U9', required: 'An accepted draft with a lost response survives natural expiry; trusted same-member reentry remains available and retry reuses the original commandId.' }, sourceSha256, trustedSessionLifetimeMs: 5000, noFakeClockOrRowPatch: true };
  try {
    host = await startWorkspace({ root: s.root, policy: { actorId: s.members[0].actorId, projects: [{ projectId: s.projectId, branchId: s.branch, members: s.members }] }, sessionLifetimeMs: 5000 });
    chrome = await browser(); const link = new URL(host.url); link.search = new URLSearchParams({ project: s.projectId, episode: 'project', object: doc.objectId, revision: revision.revisionId });
    page = await chrome.page(link.href); await ready(page);
    await page.evaluate("(()=>{const original=fetch;window.__ux01DraftRequests=[];window.fetch=async(...args)=>{if(args[0]==='/api/draft'){window.__ux01DraftRequests.push(JSON.parse(args[1].body));const response=await original(...args);if(window.__ux01DraftRequests.length===1)throw Error('UX01 accepted draft response lost');return response;}return original(...args);};})()");
    await page.fill('#editor', '到期后仍须保留的待确认草稿'); await page.wait("document.querySelector('#message').textContent.includes('连接中断')");
    await page.wait("document.querySelector('#workspace-notice-text').textContent.includes('SESSION_EXPIRED')");
    report.expiredPending = await page.evaluate("({reenterDisabled:document.querySelector('#workspace-reenter').disabled,editorText:document.querySelector('#editor').value,requests:window.__ux01DraftRequests})");
    writeFileSync(join(out, 'pending-expired.png'), await page.screenshot(), { flag: 'wx' });
    assert.equal(report.expiredPending.reenterDisabled, false, 'Trusted reentry must remain clickable while a draft response is unconfirmed');
    const expiredURL = await page.evaluate('location.href');
    await page.click('#workspace-navigation a[data-page="/images"]');
    await page.wait("document.querySelector('#workspace-notice-text').textContent.includes('SESSION_EXPIRED')");
    assert.equal(await page.evaluate('location.href'), expiredURL);
    assert.equal(await page.evaluate("document.querySelector('#editor').value"), report.expiredPending.editorText);
    // An unsuccessful leave attempt after expiry must not replace the key of
    // the already accepted draft when the member later reenters.
    report.requestsAfterExpiredNavigation = await page.evaluate('window.__ux01DraftRequests');
    await page.fill('#workspace-reentry-link', host.issueReentry(s.members[0].actorId).url); await page.click('#workspace-reenter');
    await page.wait("document.querySelector('#workspace-notice-text').textContent.startsWith('已以原成员重新进入')");
    assert.equal(await page.evaluate("document.querySelector('#editor').value"), report.expiredPending.editorText);
    await page.click('#save-draft'); await page.wait("document.querySelector('#message').textContent.startsWith('草稿已保存')");
    report.retriedRequests = await page.evaluate('window.__ux01DraftRequests'); assert.ok(report.retriedRequests.length >= 2); for (const request of report.retriedRequests) assert.deepEqual(request, report.retriedRequests[0]);
    const persisted = s.query('workspaceDocument', { objectId: doc.objectId, branchId: s.branch });
    report.persistedDraft = persisted.directions.find(d => d.branchId === s.branch).draft;
    assert.equal(report.persistedDraft.text, report.expiredPending.editorText); assert.equal(report.persistedDraft.version, 1);
    writeFileSync(join(out, 'pending-reentered-retried.png'), await page.screenshot(), { flag: 'wx' }); assert.deepEqual(chrome.errors, []); report.passed = true;
  } catch (e) { report.passed = false; report.error = { message: e.message, stack: e.stack }; if (page) report.failureDOM = await page.evaluate('document.body.innerText').catch(() => 'Unavailable'); }
  finally { report.changedSources = files.filter(p => hash(p) !== sourceSha256[p]); report.targetUnchangedDuringRun = report.changedSources.length === 0; report.passed = report.passed && report.targetUnchangedDuringRun; writeFileSync(join(out, 'results.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' }); if (host) await host.close(); if (chrome) await chrome.close(); cleanup.reverse().forEach(f => f()); }
  return report;
}
export async function storyReentryAcceptance(out) {
  mkdirSync(out, { recursive: false }); const cleanup = [], s = setup({ after: f => cleanup.push(f) });
  const doc = s.core.execute(s.command('createDocument', { name: '重新进入后的故事操作', purpose: 'script', episodeId: null })), revision = s.revision(doc.objectId, '已留存的原始正文');
  let host, chrome, page;
  const gates = {}, report = { schema: 'ux01-story-reentry/v1', oracle: { source: 'UX-01b/d/e and independent review: story reentry must restore current operation availability', required: 'After natural expiry, clean historical viewing, editing, version save, historical fork and independent approval/adoption remain usable; permissions and unsaved-state guards still apply.' }, sourceSha256, gates, trustedSessionLifetimeMs: 8000, noFakeClockOrRowPatch: true, syntheticOnly: true, realProviderCalls: 0 };
  try {
    host = await startWorkspace({ root: s.root, policy: { actorId: s.members[0].actorId, projects: [{ projectId: s.projectId, branchId: s.branch, members: s.members }] }, sessionLifetimeMs: 8000 });
    chrome = await browser(); const link = new URL(host.url); link.search = new URLSearchParams({ project: s.projectId, episode: 'project', object: doc.objectId, revision: revision.revisionId });
    page = await chrome.page(link.href); await ready(page);
    await page.wait("document.querySelector('#workspace-notice-text').textContent.includes('SESSION_EXPIRED')");
    assert.equal(await page.evaluate("document.querySelector('#approve').disabled && document.querySelector('#adopt').disabled && document.querySelector('#fork').disabled && document.querySelector('#editor').readOnly"), true);
    gates.expiredWritesBlocked = true;
    await page.fill('#workspace-reentry-link', host.issueReentry(s.members[0].actorId).url); await page.click('#workspace-reenter');
    await page.wait("document.querySelector('#workspace-notice-text').textContent.startsWith('已以原成员重新进入')");
    report.afterReentry = await page.evaluate("({objectId:new URL(location.href).searchParams.get('object'),revisionId:document.querySelector('#right-revision').value,editorReadOnly:document.querySelector('#editor').readOnly,editorDisabled:document.querySelector('#editor').disabled,saveDisabled:document.querySelector('#save').disabled,approveDisabled:document.querySelector('#approve').disabled,adoptDisabled:document.querySelector('#adopt').disabled,forkDisabled:document.querySelector('#fork').disabled})");
    assert.deepEqual(report.afterReentry, { objectId: doc.objectId, revisionId: revision.revisionId, editorReadOnly: false, editorDisabled: false, saveDisabled: true, approveDisabled: false, adoptDisabled: false, forkDisabled: false });
    gates.cleanStoryControlsRestored = true;
    await page.fill('#editor', '重新进入后显式留存的新正文'); await page.click('#save');
    await page.wait("document.querySelector('#message').textContent.startsWith('已保存版本 ')");
    const saved = await page.evaluate("document.querySelector('#right-revision').value");
    const state = () => s.query('branchObject', { branchId: s.branch, objectId: doc.objectId });
    assert.equal(state().head, saved); assert.notEqual(state().selection, saved); assert.equal(s.query('revision', { revisionId: saved }).content.text, '重新进入后显式留存的新正文');
    gates.editAndVersionSave = true;
    await select(page, '#right-revision', revision.revisionId); await page.fill('#direction-name', '重入后从准确历史分叉'); await page.click('#fork');
    await page.wait("document.querySelector('#message').textContent.startsWith('已从指定历史版本开始新写法')");
    const direction = await page.evaluate("document.querySelector('#direction').value");
    assert.notEqual(direction, s.branch); assert.equal(new URL(await page.evaluate('location.href')).searchParams.get('direction'), direction);
    assert.equal(await page.evaluate("document.querySelector('#editor').value"), '已留存的原始正文');
    gates.historicalFork = true;
    for (const button of ['approve', 'adopt']) {
      await page.click('#' + button); await page.wait("document.querySelector('#review-dialog').open");
      await page.fill('#answer', await page.evaluate("document.querySelector('#challenge').textContent")); await page.click('#confirm'); await page.wait("!document.querySelector('#review-dialog').open");
      if (button === 'approve') assert.notEqual(state().selection, revision.revisionId); else assert.equal(state().selection, revision.revisionId);
    }
    assert.equal(state().head, saved); gates.independentHistoricalApproveAdopt = true;
    writeFileSync(join(out, 'story-reentered-actions.png'), await page.screenshot(), { flag: 'wx' }); assert.deepEqual(chrome.errors, []); report.browser = chrome.version; report.passed = true;
  } catch (e) { report.passed = false; report.error = { message: e.message, stack: e.stack }; if (page) report.failureDOM = await page.evaluate('document.body.innerText').catch(() => 'Unavailable'); }
  finally { report.changedSources = files.filter(p => hash(p) !== sourceSha256[p]); report.targetUnchangedDuringRun = report.changedSources.length === 0; report.passed = report.passed && report.targetUnchangedDuringRun; writeFileSync(join(out, 'results.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' }); if (host) await host.close(); if (chrome) await chrome.close(); cleanup.reverse().forEach(f => f()); }
  return report;
}
export async function interruptedDeepLinkAcceptance(out) {
  mkdirSync(out, { recursive: false }); const cleanup = [], s = setup({ after: f => cleanup.push(f) });
  const doc = s.core.execute(s.command('createDocument', { name: '准确历史深链', purpose: 'script', episodeId: null })), historical = s.revision(doc.objectId, '须保留的准确历史正文');
  s.revision(doc.objectId, '禁止替代历史版本的最新正文', [historical.revisionId]);
  const direction = s.core.executeHumanRevision(s.command('createDirection', { homeBranchId: s.branch, objectId: doc.objectId, sourceRevisionId: historical.revisionId, name: '准确历史写法' }), s.core.openReviewSession(s.projectId, s.members[0].actorId)); let host, chrome, page;
  const report = { schema: 'ux01-interrupted-deeplink/v1', oracle: { source: 'Review identified story openProject clearing the route before exact document initialization; UX-01 U2/U3/U9', required: 'A failed first document read retains explicit object/revision in the URL; retry enters that exact historical version.' }, sourceSha256, objectId: doc.objectId, revisionId: historical.revisionId };
  try {
    host = await startWorkspace({ root: s.root, policy: { actorId: s.members[0].actorId, projects: [{ projectId: s.projectId, branchId: s.branch, members: s.members }] } });
    chrome = await browser(); page = await chrome.page('about:blank');
    await page.cdp('Page.addScriptToEvaluateOnNewDocument', { source: "(()=>{const original=fetch;let once=true;window.fetch=async(...args)=>{if(args[0]==='/api/document'&&once){once=false;throw TypeError('UX01 first exact document read connection lost');}return original(...args);};})()" });
    const link = new URL(host.url); link.search = new URLSearchParams({ project: s.projectId, episode: 'project', object: doc.objectId, revision: historical.revisionId, direction: direction.branchId });
    await page.cdp('Page.navigate', { url: link.href }); await page.wait("document.querySelector('#workspace-notice-text')?.textContent.includes('无法确认')");
    report.failedInitialRead = await page.evaluate("({search:location.search,notice:document.querySelector('#workspace-notice-text').textContent})"); writeFileSync(join(out, 'interrupted-deeplink.png'), await page.screenshot(), { flag: 'wx' });
    const params = new URLSearchParams(report.failedInitialRead.search); assert.equal(params.get('object'), doc.objectId, 'A failed exact document read must not erase its object from the URL'); assert.equal(params.get('revision'), historical.revisionId); assert.equal(params.get('direction'), direction.branchId); assert.equal(params.get('project'), s.projectId); assert.equal(params.get('episode'), 'project');
    await page.click('#workspace-retry'); await ready(page); assert.equal(await page.evaluate("document.querySelector('#right-revision').value"), historical.revisionId); assert.equal(await page.evaluate("document.querySelector('#right-content').textContent"), '须保留的准确历史正文');
    assert.equal(await page.evaluate("document.querySelector('#direction').value"), direction.branchId); assert.equal(await page.evaluate("document.querySelector('#editor').value"), '须保留的准确历史正文');
    report.afterRetry = await page.evaluate("({search:location.search,revisionId:document.querySelector('#right-revision').value,text:document.querySelector('#right-content').textContent})"); writeFileSync(join(out, 'retried-exact-deeplink.png'), await page.screenshot(), { flag: 'wx' }); assert.deepEqual(chrome.errors, []); report.passed = true;
  } catch (e) { report.passed = false; report.error = { message: e.message, stack: e.stack }; if (page) report.failureDOM = await page.evaluate('document.body.innerText').catch(() => 'Unavailable'); }
  finally { report.changedSources = files.filter(p => hash(p) !== sourceSha256[p]); report.targetUnchangedDuringRun = report.changedSources.length === 0; report.passed = report.passed && report.targetUnchangedDuringRun; writeFileSync(join(out, 'results.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' }); if (host) await host.close(); if (chrome) await chrome.close(); cleanup.reverse().forEach(f => f()); }
  return report;
}
if (process.argv[1] === new URL(import.meta.url).pathname) {
  const modes = { '--initial-expiry': initialExpiryAcceptance, '--pending-expiry': pendingExpiryAcceptance, '--story-reentry': storyReentryAcceptance, '--interrupted-deeplink': interruptedDeepLinkAcceptance }, special = modes[process.argv[2]], run = special ?? acceptance;
  run(process.argv[special ? 3 : 2] ?? join(import.meta.dirname, 'browser-' + Date.now())).then(r => { console.log(JSON.stringify({ passed: r.passed, gates: r.gates, afterReentry: r.afterReentry, expiredPending: r.expiredPending, failedInitialRead: r.failedInitialRead, error: r.error, gaps: r.gaps }, null, 2)); process.exitCode = r.passed ? 0 : 1; }).catch(e => { console.error(e); process.exitCode = 1; });
}
