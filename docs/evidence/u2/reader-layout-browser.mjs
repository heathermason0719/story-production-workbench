import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {hash} from '../../../src/contracts.mjs';
import {createMediaRuntime} from '../../../src/media-runtime.mjs';
import {startWriterHost} from '../../../src/writer-host.mjs';
import {browser} from '../../../tests/browser-driver.mjs';
import {syntheticRuntime} from './ux-fixtures.mjs';

const out = resolve(process.argv[2] ?? '');
assert.ok(out.startsWith(resolve('tmp/u2/editor') + '/'), 'supply a new short directory under tmp/u2/editor/');
mkdirSync(dirname(out), {recursive: true});
mkdirSync(out, {mode: 0o700});
const sources = ['web/studio-focus.css', 'web/studio.css', 'web/studio.html', 'web/studio.js',
  'web/studio-editor.js', 'web/editor.bundle.js', 'web/vendor/screenwriter-1.8.8/markdown.css',
  'docs/evidence/u2/reader-layout-browser.mjs'];
const report = {sourceSha256: Object.fromEntries(sources.map(f => [f, hash(readFileSync(f))])),
  catalogOrModelAttempts: 0, readings: []};
const examples = [
  {key: 'check', title: '连续性检查', paragraph: '停电前林晚把铜钥匙交给了沈舟，直到天亮才从他手里取回。夜里她摸黑走到仓库门口时，应该先敲门等他来开。若她在这一场直接从口袋里掏出同一把钥匙，观众便无法判断钥匙是什么时候回到她手中的。'},
  {key: 'brief', title: '创作简报', paragraph: '清晨的渡口只剩一班船，林晚想在开船前把旧信送到修钟铺。她一路追着熟悉的钟声穿过街市，却在柜台前遇到了当年替母亲寄信的人。两个人都记得那天的大雨，却各自把最后一句话记成了不同的意思。'}
];
let host, chrome, page;
const content = example => '# ' + example.title + '\n\n' + example.paragraph + '\n\n## 备忘\n\n- 核对清晨开船的时间。\n- 保留两人记忆里的差异。';

// Use the application to prepare saved versions and a genuine process target, without starting the plan.
async function seed() {
  let origin, cookie;
  async function connect() {
    const url = new URL(host.host.reenterConnected(host.owner.actorId).url);
    origin = url.origin;
    const response = await fetch(origin + '/api/connect', {method: 'POST',
      headers: {Origin: origin, 'Content-Type': 'application/json'}, body: JSON.stringify({key: url.hash.slice(1)})});
    assert.equal(response.status, 200);
    cookie = response.headers.get('set-cookie').split(';')[0];
  }
  async function call(method, input) {
    const response = await fetch(origin + '/api/v1', {method: 'POST',
      headers: {Origin: origin, Cookie: cookie, 'Content-Type': 'application/json'},
      body: JSON.stringify({version: 'workbench/writing/v1', method, input})});
    const result = await response.json();
    assert.ok(result.ok, method + ' ' + JSON.stringify(result.error));
    return result.result;
  }
  await connect();
  const [check, brief] = examples;
  const {projectId, targetId, branchId} = await call('createProject', {commandId: randomUUID(), name: '渡口来信 · 合成排版样稿',
    format: 'short', episodeName: null, idea: '在渡口的最后一班船开走前送到旧信。', targetName: brief.title, purpose: 'intent'});
  await connect();
  const save = example => call('saveRevision', {projectId, commandId: randomUUID(), objectId: example.objectId,
    expectedHead: null, text: content(example)});
  brief.objectId = targetId;
  brief.revisionId = (await save(brief)).revisionId;
  const {planId} = await call('organizeCreation', {projectId, commandId: randomUUID(), title: '渡口短片',
    instruction: '核对人物所知和铜钥匙的去向。', basis: {objectId: targetId, revisionId: brief.revisionId, branchId},
    episodeIds: [], output: 'script', existing: [], continuity: 'continuity/v1'});
  const plan = await call('readCreationPlan', {projectId, planId});
  check.objectId = plan.targets.find(t => t.operation?.kind === 'check').objectId;
  check.revisionId = (await save(check)).revisionId;
  return projectId;
}

// Called inside Chrome. Count the actual glyphs on each visual line of the saved sample.
function measure(paragraph) {
  const reader = document.querySelector('#studio-reader');
  const block = [...reader.querySelectorAll('p')].find(p => p.textContent === paragraph);
  const node = block.firstChild, range = new Range(), lines = new Map();
  let firstGlyphVisible = false;
  for (let i = 0; i < node.length; i++) {
    range.setStart(node, i);
    range.setEnd(node, i + 1);
    const rect = range.getBoundingClientRect();
    lines.set(rect.top, (lines.get(rect.top) ?? 0) + 1);
    if (i === 0) firstGlyphVisible = rect.width > 0 && rect.height > 0 &&
      block.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
  }
  const style = getComputedStyle(reader);
  return {theme: document.body.classList.contains('dark') ? 'dark' : 'light', viewport: innerWidth,
    container: reader.parentElement.getBoundingClientRect().width, reader: reader.getBoundingClientRect().width,
    maxWidth: style.maxWidth, paddingLeft: parseFloat(style.paddingLeft), paddingRight: parseFloat(style.paddingRight),
    paragraph: block.getBoundingClientRect().width, lineCounts: [...lines.values()], firstGlyphVisible,
    horizontalOverflow: Math.max(reader.scrollWidth - reader.clientWidth, document.documentElement.scrollWidth - innerWidth)};
}

async function resize(width) {
  await page.cdp('Emulation.setDeviceMetricsOverride', {width, height: width < 600 ? 844 : 1000, deviceScaleFactor: 1, mobile: false});
  await page.evaluate('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))');
}

try {
  const runtime = syntheticRuntime();
  const forbidModel = () => {
    report.catalogOrModelAttempts++;
    throw Error('Reading must not request a catalog or start a model');
  };
  runtime.catalog = forbidModel;
  host = await startWriterHost({directory: join(out, 'w'), writingRuntime: runtime, writingStart: forbidModel,
    discussionStart: forbidModel, mediaRuntime: createMediaRuntime()});
  const projectId = await seed();
  chrome = await browser({profileRoot: out});
  report.browser = chrome.version.product;
  const entry = new URL(host.host.reenterConnected(host.owner.actorId).url);
  entry.pathname = '/studio';
  page = await chrome.page(entry.href);
  const click = selector => page.click(selector);
  await click(`.project-card[data-project-id="${projectId}"]`);
  await page.wait("document.body.dataset.status === 'ready'");
  if (!await page.evaluate("document.body.classList.contains('dark')")) await click('#btn-theme-toggle');
  for (const example of examples) {
    await resize(1554);
    await click('#studio-project-menu > summary');
    await click('#studio-files-menu');
    await page.wait("document.querySelector('#studio-files-dialog').open && document.querySelector('#studio-files-dialog').getAttribute('aria-busy') === 'false'");
    const group = example.key === 'check' ? '#studio-process-documents' : '#document-tree';
    if (example.key === 'check' && !await page.evaluate("document.querySelector('#studio-process-documents')?.open"))
      await click('#studio-process-documents > summary');
    const row = `${group} > button[data-object-id="${example.objectId}"]`;
    assert.ok((await page.evaluate(`document.querySelector(${JSON.stringify(row)}).innerText`)).includes(example.title));
    await click(row);
    await page.wait(`!document.querySelector('#studio-files-dialog').open && document.querySelector('#studio-reader')?.dataset.revisionId === ${JSON.stringify(example.revisionId)}`);
    await click('.studio-editor-more > summary');
    await click('#studio-mode-read');
    await page.wait("document.querySelector('#studio-reader').checkVisibility() && document.querySelector('#studio-mode-read').getAttribute('aria-selected') === 'true'");
    for (const targetWidth of [1554, 2048, 390]) {
      await resize(targetWidth);
      if (targetWidth > 390) {
        const area = await page.evaluate("document.querySelector('.vmod-reader-area').getBoundingClientRect().width");
        if (area !== targetWidth) await resize(Math.round(2 * targetWidth - area));
      }
      const sample = await page.evaluate(`(${measure})(${JSON.stringify(example.paragraph)})`);
      assert.equal(sample.theme, 'dark');
      assert.equal(sample.firstGlyphVisible, true, 'must hit the glyph of the displayed saved paragraph');
      assert.ok(targetWidth === 390 ? sample.viewport === 390 : Math.abs(sample.container - targetWidth) <= 1);
      assert.equal(sample.lineCounts.reduce((a,b) => a + b, 0), example.paragraph.length);
      sample.screenshot = example.key + '-' + targetWidth + '.png';
      writeFileSync(join(out, sample.screenshot), await page.screenshot());
      report.readings.push({title: example.title, ...sample});
    }
    await click('#toggle-source');
    await page.wait("document.querySelector('#studio-raw').checkVisibility()");
    assert.equal(await page.evaluate("document.querySelector('#studio-raw').value"), content(example));
    await click('#toggle-source');
    await click('#studio-return-draft');
    await page.wait("document.querySelector('#studio-editor .tiptap').checkVisibility()");
  }
  assert.deepEqual(chrome.errors, []);
  assert.equal(report.catalogOrModelAttempts, 0);
  for (const r of report.readings) {
    const minChars = r.viewport === 390 ? 10 : 25;
    const fullLines = r.lineCounts.length > 1 ? r.lineCounts.slice(0, -1) : r.lineCounts;
    assert.ok(Math.min(...fullLines) >= minChars, `${r.title} at ${r.container}px wraps after ${Math.min(...fullLines)} characters`);
    assert.ok(r.horizontalOverflow <= 1, 'reading requires horizontal scrolling');
  }
  report.passed = true;
} catch (error) {
  report.passed = false;
  report.error = error.message;
  process.exitCode = 1;
} finally {
  await chrome?.close();
  await host?.close();
  writeFileSync(join(out, 'results.json'), JSON.stringify(report, null, 2), {flag: 'wx'});
  console.log(JSON.stringify({out, passed: report.passed, error: report.error, measurements: report.readings.map(
    r => [r.title, r.container, r.paragraph, r.lineCounts.slice(0, 3)])}));
}
