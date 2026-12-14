import assert from 'node:assert/strict';
import {execFileSync, fork} from 'node:child_process';
import {createHash, randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {chmodSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {platform, release, arch} from 'node:os';
import {join, relative, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {browser} from '../../../tests/browser-driver.mjs';

const repo = fileURLToPath(new URL('../../../', import.meta.url));
const baselineCommit = '9db8b1da17314267e833910aef39d9ba8df33c48';
const scaleRoot = resolve(repo, 'tmp/u2/sm/scale');
const script = fileURLToPath(import.meta.url);
if (process.argv[2] === '--host') {
  try {
    await serve(process.argv[3], process.argv[4]);
  } catch (error) {
    process.send?.({error: error.message});
    process.exitCode = 1;
  }
  process.exit(process.exitCode ?? 0);
}
const out = resolve(process.argv[2] ?? '');
const mode = process.argv[3];
assert.ok(out.startsWith(scaleRoot + '/') && !existsSync(out), 'provide a new result directory below tmp/u2/sm/scale/');
assert.ok(['--baseline', '--current'].includes(mode), 'specify --baseline or --current');
const baseline = mode === '--baseline';
const codeRoot = baseline ? resolve(repo, 'tmp/u2/sm/before-source') : repo;
const fixtureOption = process.argv.slice(4).find(arg => arg.startsWith('--fixture='));
const fixtureSource = fixtureOption && resolve(fixtureOption.slice('--fixture='.length));
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const pause = ms => new Promise(done => setTimeout(done, ms));
const sourceRoots = ['src', 'web', 'package.json', 'package-lock.json'];
const episodeCount = 60, documentCount = 300, revisionCount = 20;
const editorSelector = '#studio-editor .ProseMirror';
const scenario = {episode: 60, sequential: [296, 297, 298, 299, 296, 297, 295, 299], rapid: [[297, 298], [296, 299]]};

function sources(root) {
  return sourceRoots.flatMap(name => [name, ...(['src', 'web'].includes(name)
    ? readdirSync(join(root, name), {recursive: true, withFileTypes: true})
      .filter(item => item.isFile() && item.name !== '.DS_Store')
      .map(item => relative(root, join(item.parentPath, item.name)))
    : [])]).filter(name => !['src', 'web'].includes(name)).sort();
}

function verifyBaseline() {
  const tree = execFileSync('git', ['ls-tree', '-rz', baselineCommit, '--', ...sourceRoots], {cwd: repo}).toString();
  const entries = tree.split('\0').filter(Boolean).map(line => {
    const [object, file] = line.split('\t');
    return [file, object.split(' ')[2]];
  }).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
  assert.deepEqual(sources(codeRoot), entries.map(([file]) => file), 'baseline archive files differ from the specified commit');
  for (const [file, expected] of entries) {
    const bytes = readFileSync(join(codeRoot, file));
    const blob = createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex');
    assert.equal(blob, expected, 'baseline archive blob differs from Git: ' + file);
  }
}

function fingerprint() {
  const from = (root, files) => Object.fromEntries(files.map(file => [file, sha256(readFileSync(join(root, file)))]));
  return {
    product: from(codeRoot, sources(codeRoot)),
    harness: from(repo, ['docs/evidence/u2/story-map-scale.mjs', 'tests/browser-driver.mjs']),
  };
}

async function serve(codeRoot, directory) {
  const {startWriterHost} = await import(pathToFileURL(join(codeRoot, 'src/writer-host.mjs')));
  const counts = {catalogReads: 0, catalogRefreshes: 0, executorCalls: 0};
  const forbiddenExecution = () => {
    counts.executorCalls++;
    throw Error('scale probe cannot execute models');
  };
  const runtime = {mode: 'synthetic', catalog: async ({refresh} = {}) => {
    counts.catalogReads++;
    if (refresh) counts.catalogRefreshes++;
    return [];
  }, resolve: forbiddenExecution};
  const host = await startWriterHost({directory, writingRuntime: runtime, writingStart: forbiddenExecution, discussionStart: forbiddenExecution});
  try {
    process.send({ready: true});
    const disconnected = once(process, 'disconnect');
    process.on('message', ({request, id}) => {
      if (request === 'entry') process.send({id, result: host.host.reenterConnected(host.owner.actorId).url});
      else if (request === 'stats') process.send({id, result: counts});
      else if (request === 'close') process.disconnect();
    });
    await disconnected;
  } finally { await host.close(); }
}

async function startScaleHost(directory) {
  const child = fork(script, ['--host', codeRoot, directory], {stdio: ['ignore', 'inherit', 'inherit', 'ipc']});
  const exited = once(child, 'exit');
  const [first] = await Promise.race([once(child, 'message'), exited]);
  assert.equal(first?.ready, true, first?.error ?? 'synthetic host exited during startup');
  let id = 0;
  async function request(name) {
    child.send({request: name, id: ++id});
    const [response] = await Promise.race([once(child, 'message'), exited]);
    assert.equal(response?.id, id, 'synthetic host exited before replying');
    return response.result;
  }
  return {request, async close() {
    if (child.connected) child.send({request: 'close'});
    await exited;
  }};
}

const prose = [
  '林晚拢起湿透的袖口，先擦干铜铃，再把那封没拆开的回信压在灯下。门外响起推车的轮声，她从玻璃倒影里看见沈舟站了起来。🌧',
  '沈舟把工具匣往她手边推了一寸。他们记得同一个雨夜，却把各自后来做的决定藏在完全不同的地方。窗沿滴下的水敲了三次。',
  '柜台下有一截旧车票，纸背写着车站和还没敲定的日期。她捏住车票边缘，没有急着问谁把它塞进钟底，只请他重新点亮桌灯。',
  '卷闸门外有人报站，整条旧街像是先一步醒来。她打开窗子，让凉风吹进店里；那几页被压平的信纸仍在两人之间，等人开口。',
];
const label = (doc, version) => String(doc).padStart(3, '0') + ' / ' + String(version).padStart(2, '0');
const marker = (doc, version) => '【合成尾标 ' + label(doc, version) + '】';
function body(doc, version) {
  const paragraphs = Array.from({length: 8 + (doc + version) % 3}, (_, i) =>
    '第' + (i + 1) + '段｜' + prose[(doc + version + i) % prose.length]);
  return ['# 雨夜钟铺 ' + label(doc, version), ...paragraphs, marker(doc, version)].join('\n\n') + '\n';
}

const textDistributionHash = docs => sha256(docs.flatMap(d =>
  d.revisions.map((_, i) => body(d.index, i + 1))).join('\0'));
const expectedCounts = {episodes: episodeCount, documents: documentCount, revisions: documentCount * revisionCount, documentsWith20: documentCount};

function copyFixture(directory) {
  assert.ok(fixtureSource.startsWith(scaleRoot + '/'), 'only a prior synthetic scale baseline can be copied');
  const result = JSON.parse(readFileSync(join(fixtureSource, 'results.json'), 'utf8'));
  assert.equal(result.schema, 'story-map-scale/v1');
  assert.equal(result.mode, '--baseline');
  assert.equal(result.baselineCommit, baselineCommit);
  assert.equal(result.closed, true);
  assert.equal(result.stableTarget, true);
  const fixture = JSON.parse(readFileSync(join(fixtureSource, 'fixture.json'), 'utf8'));
  assert.deepEqual(fixture.counts, expectedCounts);
  assert.equal(fixture.textDistributionSha256, textDistributionHash(fixture.docs));
  assert.deepEqual(result.fixture.counts, expectedCounts);
  const source = join(fixtureSource, 'w');
  mkdirSync(join(directory, 'private'), {recursive: true, mode: 0o700});
  cpSync(join(source, 'library'), join(directory, 'library'), {recursive: true});
  for (const entry of ['owner.json', 'projects']) cpSync(join(source, 'private', entry), join(directory, 'private', entry), {recursive: true});
  chmodSync(join(directory, 'library'), 0o700);
  chmodSync(join(directory, 'private', 'projects'), 0o700);
  assert.deepEqual(fixtureCounts(directory, fixture.project.projectId), expectedCounts);
  return fixture;
}

function fixtureCounts(directory, projectId) {
  const db = new DatabaseSync(join(directory, 'library', projectId, 'metadata.sqlite'), {readOnly: true});
  try {
    const {n: episodes} = db.prepare("SELECT count(*) AS n FROM objects WHERE kind='Episode'").get();
    const {n: documents} = db.prepare("SELECT count(*) AS n FROM objects WHERE kind='Document'").get();
    const {n: revisions} = db.prepare('SELECT count(*) AS n FROM revisions').get();
    const {n: documentsWith20} = db.prepare(`SELECT count(*) AS n FROM (
      SELECT r.object_id FROM revisions r JOIN objects o ON r.object_id=o.id WHERE o.kind='Document'
      GROUP BY r.object_id HAVING count(*)=20
    )`).get();
    return {episodes, documents, revisions, documentsWith20};
  } finally { db.close(); }
}

async function seed(call, connect, directory) {
  const nameFor = index => '钟铺文稿 ' + String(index).padStart(3, '0');
  const project = await call('createProject', {
    commandId: randomUUID(), name: '钟铺故事地图规模验收', format: 'serial', episodeName: '第01集',
    idea: body(0, 1), targetName: nameFor(1), purpose: 'script',
  });
  await connect();
  const docs = [], distribution = [], bodySizes = [];
  for (let episode = 1; episode <= episodeCount; episode++) {
    const episodeId = episode === 1 ? project.episodeId : (await call('createEpisode', {
      projectId: project.projectId, commandId: randomUUID(), name: '第' + String(episode).padStart(2, '0') + '集', position: episode,
    })).objectId;
    const count = episode === 1 ? 4 : 5;
    distribution.push(count);
    for (let slot = episode === 1 ? -1 : 0; slot < count; slot++) {
      const index = docs.length;
      const objectId = index === 0 ? project.intentId : index === 1 ? project.targetId : (await call('createDocument', {
        projectId: project.projectId, commandId: randomUUID(), name: nameFor(index), purpose: 'script', episodeId,
      })).objectId;
      const revisions = index === 0 ? [project.intentRevisionId] : [];
      for (let version = 1; version <= revisionCount; version++) {
        const text = body(index, version);
        bodySizes.push(Buffer.byteLength(text));
        if (index === 0 && version === 1) continue;
        const saved = await call('saveRevision', {
          projectId: project.projectId, commandId: randomUUID(), objectId, expectedHead: revisions.at(-1) ?? null, text,
        });
        revisions.push(saved.revisionId);
      }
      docs.push({index, objectId, episodeId: index === 0 ? null : episodeId, revisions});
    }
  }
  const counts = fixtureCounts(directory, project.projectId);
  assert.deepEqual(counts, expectedCounts);
  const bodyBytes = {min: Math.min(...bodySizes), max: Math.max(...bodySizes), total: bodySizes.reduce((a, b) => a + b, 0)};
  return {project, docs, counts, distribution, bodyBytes, textDistributionSha256: textDistributionHash(docs)};
}

// Runs in Chrome. Resource Timing counts bytes without taking a second copy of a response.
// Map payloads are inspected after their normal JSON parse, outside the switch measurements.
function instrument(editorSelector) {
  const state = window.scale = {requests: [], clicks: [], watch: null, hold: null, inspect: false};
  performance.setResourceTimingBufferSize(4096);
  const original = fetch.bind(window);
  const encoder = new TextEncoder();
  const encode = text => encoder.encode(text).byteLength;
  window.fetch = async (path, options) => {
    const url = new URL(path, location.href);
    if (url.origin !== location.origin) throw Error('external fetch forbidden');
    if (!url.pathname.startsWith('/api/')) return original(path, options);
    const raw = options?.body;
    const value = typeof raw === 'string' && raw.startsWith('{') ? JSON.parse(raw) : null;
    const method = value?.method ?? url.pathname;
    const record = {method, input: value?.input ?? value, start: performance.now(), requestBodyBytes: raw ? encode(raw) : 0};
    state.requests.push(record);
    const response = await original(path, options);
    record.headers = performance.now();
    record.status = response.status;
    if (state.hold && ['/api/navigation', 'readStoryCatalog'].includes(method) && record.input?.objectId === state.hold) {
      state.hold = null;
      record.held = true;
      await new Promise(done => { state.release = done; });
    }
    const inspect = state.inspect;
    const parse = response.json.bind(response);
    response.json = async () => {
      const result = await parse();
      record.end = performance.now();
      if (inspect) {
        const root = result.result;
        const bodyMarkers = new Set();
        const visit = value => {
          if (typeof value === 'string') {
            for (const match of value.matchAll(/【合成尾标 \d{3} \/ \d{2}】/g)) bodyMarkers.add(match[0]);
          } else if (value && typeof value === 'object') Object.values(value).forEach(visit);
        };
        visit(root);
        record.payload = {
          ok: result.ok,
          error: result.error?.code,
          documents: root?.documents?.length ?? root?.storyRoute?.documents?.length,
          revisions: root?.revisions?.map(r => r.revisionId),
          routeId: root?.routeId,
          total: root?.total,
          bodyMarkers: [...bodyMarkers],
        };
      }
      return result;
    };
    return response;
  };

  function shown(element) {
    return element?.getClientRects().length > 0 && getComputedStyle(element).visibility === 'visible';
  }
  document.addEventListener('click', event => {
    const node = event.target.closest('#document-tree [data-object-id]');
    if (node) state.clicks.push({at: performance.now(), objectId: node.dataset.objectId, trusted: event.isTrusted});
  }, true);

  function frame() {
    const watch = state.watch;
    if (watch && state.clicks.length > watch.clickIndex) {
      const editor = document.querySelector(editorSelector);
      const text = shown(editor) ? editor.textContent : '';
      const objectId = new URLSearchParams(location.search).get('object');
      const targetClicked = state.clicks.slice(watch.clickIndex).some(click => click.objectId === watch.target);
      const at = performance.now();
      const exact = targetClicked && objectId === watch.target && text.includes(watch.marker);
      watch.frames.push({
        at, objectId, visibleBody: text.match(/【合成尾标 \d{3} \/ \d{2}】/)?.[0] ?? null,
        treeBlank: (!document.querySelector('#studio-files-dialog') || document.querySelector('#studio-files-dialog').open) && !shown(document.querySelector('#document-tree [data-object-id]')),
        editorBlank: !text.trim(), exact,
      });
      if (exact && watch.readyAt === null) watch.readyAt = at;
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

function summarize(samples) {
  const sorted = samples.map(s => s.clickToVisibleBodyMs).sort((a, b) => a - b);
  const sum = key => samples.reduce((n, sample) => n + sample[key], 0);
  return {
    medianClickToVisibleBodyMs: (sorted[(sorted.length - 1) >> 1] + sorted[sorted.length >> 1]) / 2,
    maxClickToVisibleBodyMs: sorted.at(-1), requestCount: sum('requestCount'),
    requestBodyBytes: sum('requestBodyBytes'), responseBodyBytes: sum('responseBodyBytes'),
    encodedResponseBodyBytes: sum('encodedResponseBodyBytes'), editorBlankFrames: sum('editorBlankFrames'),
    treeBlankFrames: sum('treeBlankFrames'), sampledFrames: sum('sampledFrames'),
  };
}

mkdirSync(out, {recursive: true, mode: 0o700});
const report = {
  schema: 'story-map-scale/v1', mode, ...(baseline ? {baselineCommit} : {}), out, scenario,
  environment: {node: process.version, os: platform() + ' ' + release(), arch: arch(), viewport: '1200x1000'},
  catalogReads: 0, catalogRefreshes: 0, executorCalls: 0, samples: [], rapid: [], map: {}, gates: {},
};
let host, chrome, page, stage = 'source binding';
try {
  if (baseline) verifyBaseline();
  report.sourceSha256 = fingerprint();
  const directory = join(out, 'w');
  stage = 'synthetic fixture copy';
  const copied = fixtureSource ? copyFixture(directory) : null;
  if (copied) report.fixtureSource = fixtureSource;
  stage = 'synthetic host';
  host = await startScaleHost(directory);
  let cookie;
  const entry = async () => new URL(await host.request('entry'));
  const origin = (await entry()).origin;
  async function connect() {
    const response = await fetch(origin + '/api/connect', {
      method: 'POST', headers: {Origin: origin, 'Content-Type': 'application/json'},
      body: JSON.stringify({key: (await entry()).hash.slice(1)}),
    });
    assert.equal((await response.json()).ok, true, 'fixture connection');
    cookie = response.headers.get('set-cookie').split(';')[0];
  }
  async function call(method, input) {
    const response = await fetch(origin + '/api/v1', {
      method: 'POST', headers: {Origin: origin, Cookie: cookie, 'Content-Type': 'application/json'},
      body: JSON.stringify({version: 'workbench/writing/v1', method, input}),
    });
    const result = await response.json();
    assert.ok(result.ok, method + ': ' + JSON.stringify(result.error));
    return result.result;
  }
  stage = 'fixture API provisioning';
  await connect();
  const {project, docs, ...fixture} = copied ?? await seed(call, connect, directory);
  const {projectId} = project;
  report.fixture = fixture;
  writeFileSync(join(out, 'fixture.json'), JSON.stringify({project, docs, ...fixture}, null, 2));

  stage = 'fixture routes and independent editor payload shape';
  const first = docs[295], head = d => d.revisions.at(-1);
  let routes;
  if (!baseline) {
    const listed = await call('listStoryRoutes', {projectId});
    const primary = listed.routes.find(route => route.isDefault);
    const scope = await call('readStoryRoute', {projectId, routeId: primary.routeId});
    for (const name of ['另一条故事 · 雨未停', '第三条故事 · 站台']) {
      await call('forkStoryRoute', {projectId, routeId: primary.routeId, expectedVersion: scope.version,
        expectedToken: scope.token, commandId: randomUUID(), name});
    }
    routes = (await call('listStoryRoutes', {projectId})).routes;
    assert.equal(routes.length, 3);
    assert.equal(routes[0].routeId, primary.routeId);
    report.fixture.routes = routes.map(({routeId, name, isDefault}) => ({routeId, name, isDefault}));
  }
  const editorRead = baseline
    ? await call('readDocument', {projectId, objectId: first.objectId})
    : await call('readStoryDocument', {projectId, objectId: first.objectId, routeId: routes[0].routeId, directionId: null, revisionId: null});
  const full = editorRead.revisions.filter(r => typeof r.content?.text === 'string');
  report.editorPayload = {revisions: editorRead.revisions.length, fullBodies: full.length,
    bodyBytes: full.reduce((n, r) => n + Buffer.byteLength(r.content.text), 0)};
  assert.equal(full.find(r => r.revisionId === head(first))?.content.text, body(first.index, revisionCount));
  if (baseline) {
    assert.equal(full.length, revisionCount);
    report.gates.baselineEagerlyReturnsHistoryBodies = true;
  } else {
    assert.deepEqual(full.map(r => r.revisionId), [head(first)]);
    report.gates.editorReadsOneExactBodyInFixture = true;
  }

  stage = 'open original studio';
  chrome = await browser({profileRoot: out});
  report.environment.chrome = chrome.version.product;
  page = await chrome.page('about:blank');
  const js = expression => page.evaluate(expression);
  const wait = async (expression, timeout = baseline ? 120_000 : 20_000) => {
    const start = Date.now();
    do {
      if (await js(`(()=>{try{return Boolean(${expression})}catch{return false}})()`)) return;
      await pause(40);
    } while (Date.now() - start < timeout);
    throw Error('UI wait failed after ' + timeout + ' ms: ' + expression);
  };
  const click = selector => page.click(selector);
  const snap = async name => writeFileSync(join(out, name + '.png'), await page.screenshot());
  const fileButton = d => '#document-tree [data-object-id="' + d.objectId + '"]';
  const editor = 'document.querySelector(' + JSON.stringify(editorSelector) + ')';
  await page.cdp('Page.addScriptToEvaluateOnNewDocument', {source: `(${instrument})(${JSON.stringify(editorSelector)})`});
  const url = await entry();
  url.pathname = '/studio';
  url.search = new URLSearchParams({project: projectId, object: first.objectId, episode: first.episodeId, panel: 'script'});
  await page.cdp('Page.navigate', {url: url.href});
  await wait(`${editor}?.textContent.includes(${JSON.stringify(marker(first.index, revisionCount))})`);
  const filesDialog = await js("Boolean(document.querySelector('#studio-files-dialog'))");
  async function openFiles() {
    if (filesDialog) {
      if (!await js("document.querySelector('#studio-files-dialog').open")) {
        await click('#studio-project-menu summary');
        await click('#studio-files-menu');
      }
      await wait("document.querySelector('#studio-files-dialog').getAttribute('aria-busy')==='false'");
    } else if (await js("document.querySelector('#toggle-tree').getAttribute('aria-expanded') !== 'true'")) {
      await click('#toggle-tree');
    }
  }
  await openFiles();
  const episodeDocs = docs.filter(d => d.episodeId === first.episodeId);
  await wait(`${JSON.stringify(episodeDocs.map(fileButton))}.every(selector=>document.querySelector(selector))`);
  await pause(150);

  async function assertEditor(doc) {
    if(baseline)assert.equal(await js("new URLSearchParams(location.search).get('revision')"),head(doc));
    else{
      assert.equal(await js("new URLSearchParams(location.search).get('object')"),doc.objectId);
      assert.equal(await js("new URLSearchParams(location.search).get('revision')"),null,'ordinary editing must follow the current draft');
      assert.equal(await js("document.querySelector('.studio-version.active')?.dataset.revisionId"),head(doc));
    }
    const expected = body(doc.index, revisionCount).trimEnd().split('\n\n').map(s => s.replace(/^# /, ''));
    assert.deepEqual(await js(`[...${editor}.querySelectorAll('h1,p')].map(node=>node.textContent)`), expected);
  }

  async function measure(targets, rapid = false) {
    await openFiles();
    const last = targets.at(-1), from = await js(`(()=>{
      const from = {at:performance.now(), request:scale.requests.length, click:scale.clicks.length};
      scale.watch = {target:${JSON.stringify(last.objectId)},marker:${JSON.stringify(marker(last.index, revisionCount))},
        clickIndex:from.click,readyAt:null,frames:[]};
      scale.hold = ${JSON.stringify(rapid ? targets[0].objectId : null)};
      return from;
    })()`);
    await click(fileButton(targets[0]));
    if (rapid) {
      await wait(`scale.requests.slice(${from.request}).some(r => r.input?.objectId===${JSON.stringify(targets[0].objectId)}
        && ['/api/navigation','readStoryCatalog'].includes(r.method))`);
      await click(fileButton(last));
    }
    await wait('scale.watch.readyAt !== null');
    if (rapid) {
      await wait("typeof scale.release === 'function'");
      await js('scale.release(); scale.release = null');
    }
    await wait(`scale.requests.slice(${from.request}).every(r=>r.end!==undefined)`);
    await pause(rapid ? 150 : 50);
    await assertEditor(last);
    const data = await js(`(()=>{
      const end=performance.now(), watch=scale.watch;
      scale.watch=null;
      return {from:${from.at},end,watch,clicks:scale.clicks.slice(${from.click}),
        requests:scale.requests.slice(${from.request}), resources:performance.getEntriesByType('resource')
          .filter(e=>e.startTime>=${from.at}&&e.startTime<=end&&new URL(e.name).pathname.startsWith('/api/'))
          .map(({name,startTime,responseEnd,decodedBodySize,encodedBodySize,transferSize})=>
            ({path:new URL(name).pathname,startTime,responseEnd,decodedBodySize,encodedBodySize,transferSize}))};
    })()`);
    assert.deepEqual(data.clicks.map(c => c.objectId), targets.map(d => d.objectId));
    assert.ok(data.clicks.every(c => c.trusted), 'timing requires actual Chrome click input');
    const readyFrames = data.watch.frames.filter(f => f.at <= data.watch.readyAt);
    const afterReady = data.watch.frames.filter(f => f.at >= data.watch.readyAt);
    const metric = {
      targets: targets.map(d => d.index),
      clickToVisibleBodyMs: data.watch.readyAt - data.clicks.at(-1).at,
      sampledFrames: readyFrames.length,
      treeBlankFrames: readyFrames.filter(f => f.treeBlank).length,
      editorBlankFrames: readyFrames.filter(f => f.editorBlank).length,
      requestCount: data.requests.length,
      requestBodyBytes: data.requests.reduce((n, r) => n + r.requestBodyBytes, 0),
      responseBodyBytes: data.resources.reduce((n, r) => n + r.decodedBodySize, 0),
      encodedResponseBodyBytes: data.resources.reduce((n, r) => n + r.encodedBodySize, 0),
      data,
    };
    (rapid ? report.rapid : report.samples).push(metric);
    assert.equal(data.resources.length, data.requests.length, 'incomplete browser API byte accounting');
    assert.ok(data.requests.every(r => r.end !== undefined && r.status === 200), 'all observed API requests must settle');
    if (rapid) {
      const held = data.requests.find(r => r.held);
      assert.ok(held && held.end > data.watch.readyAt, 'first response must finish after the final body becomes visible');
      assert.ok(afterReady.every(frame => frame.exact), 'late response displaced the last clicked document');
    }
  }

  stage = 'eight actual sidebar switches';
  const warm = episodeDocs[2];
  await click(fileButton(warm)); // unmeasured warm-up; the first measured click changes document
  await wait(`${editor}?.textContent.includes(${JSON.stringify(marker(warm.index, revisionCount))})`);
  await pause(150);
  for (const index of scenario.sequential) await measure([docs[index]]);
  report.summary = summarize(report.samples);
  report.gates.visibleExactEditorAfterEverySequentialClick = true;
  stage = 'two rapid sidebar bursts with a late first response';
  for (const indexes of scenario.rapid) await measure(indexes.map(index => docs[index]), true);
  report.gates.lastRapidClickRemainsAfterLateBody = true;
  await snap('editor');

  if (!baseline) {
    stage = 'map open and route browsing are metadata only';
    const current = docs[scenario.rapid.at(-1).at(-1)];
    const scope = selector => 'document.querySelector(' + JSON.stringify(selector) + ')';
    await js(`window.scaleEditor = ${editor}; scale.inspect = true`);
    async function observe(name, operation, ready) {
      const from = await js('scale.requests.length');
      await operation();
      await wait(ready);
      await wait(`scale.requests.slice(${from}).every(r=>r.end!==undefined)`);
      const requests = await js(`scale.requests.slice(${from})`);
      report.map[name] = requests;
      assert.ok(requests.length && requests.every(r => r.payload?.ok), name + ' needs successful inspected API responses');
      assert.equal(await js(`window.scaleEditor===${editor}`), true, name + ' replaced the editor');
      const background = requests.filter(r => r.method === 'readDiscussionState');
      assert.ok(background.every(r => !r.payload.bodyMarkers.length), 'assistant polling must not carry fixture manuscript bodies');
      return requests.filter(r => r.method !== 'readDiscussionState');
    }
    function metadataOnly(requests) {
      assert.ok(requests.every(r => !r.payload.bodyMarkers.length), 'map metadata read returned stored story text');
    }
    stage = 'film menu reads only the current episode script and the story';
    const entered = await js('performance.now()');
    const film = await observe('film', () => click('#studio-map-open'),
      "document.querySelector('.film-home .film-trace p') && document.querySelector('.film-home .film-logline')?.textContent");
    report.filmOpenMs = await js('performance.now()') - entered;
    const contents = film.filter(r => r.method==='readStoryDocument');
    assert.deepEqual(contents.map(r=>r.input.objectId).sort(),[docs[0].objectId,current.objectId].sort());
    assert.deepEqual(contents.flatMap(r=>r.payload.bodyMarkers).sort(),[marker(0,revisionCount),marker(current.index,revisionCount)].sort());
    metadataOnly(film.filter(r=>r.method!=='readStoryDocument'));
    assert.equal(film.filter(r=>r.method==='readProductionState' && r.input.summary===true).length,1);
    assert(!film.some(r=>r.method==='readStoryHistory'||r.method==='readStoryRevision'));
    await snap('film');
    await click('[data-film-tab="script"]');
    await wait(`${scope('[data-film-manuscript]')}?.dataset.filmManuscript===${JSON.stringify(current.objectId)}`);
    assert(await js(`${scope('[data-film-manuscript]')}.textContent.includes(${JSON.stringify(marker(current.index,revisionCount))})`));
    await snap('film-script');
    stage='look up episode 17 without leaving the current scene in episode 60';
    assert.equal(await js("document.querySelectorAll('[data-film-browse]').length"),0);
    assert.equal(await js("document.querySelector('[data-film-directory]')?.textContent"),'分集目录');
    await click('[data-film-directory]');
    await wait("document.querySelector('.film-directory[open] input')===document.activeElement");
    await page.fill('.film-directory input','第17集');
    const other=docs[82];
    await wait("document.querySelectorAll('[data-film-browse]').length===5");
    assert(await js("(()=>{const box=document.querySelector('.film-directory').getBoundingClientRect();return box.top>0 && Math.abs(innerWidth-box.left-box.right)<2 && box.bottom<innerHeight;})()"));
    await snap('find-episode');
    const lookup=await observe('episode',()=>click('[data-film-browse="'+other.objectId+'"]'),
      `${scope('[data-film-manuscript]')}?.dataset.filmManuscript===${JSON.stringify(other.objectId)}`);
    assert.deepEqual(lookup.map(r=>r.method),['readStoryDocument']);
    assert.deepEqual(lookup[0].payload.bodyMarkers,[marker(other.index,revisionCount)]);
    assert.equal(await js("document.querySelector('[data-film-tab=script] small').textContent"),'第17集');
    stage='navigation follows the episode being viewed without replacing the script being written';
    const fromPreview=await observe('mapFromPreview',()=>click('#studio-history-open'),
      `${scope('#studio-map-body')}?.getAttribute('aria-busy')==='false' && ${scope('.sm-focus-card')}?.dataset.mapObject`);
    assert.deepEqual(fromPreview.map(r=>r.method).sort(),['listStoryRoutes','readStoryRoute']);
    metadataOnly(fromPreview);
    assert.equal(await js(`${scope('.sm-focus-card')}.dataset.mapObject`),other.objectId);
    await snap('map-at-episode-17');
    await click('#studio-map-close');
    await wait(`!${scope('#studio-film-map')}.hidden && ${scope('[data-film-manuscript]')}?.dataset.filmManuscript===${JSON.stringify(other.objectId)}`);
    report.gates.mapFollowsBrowsedEpisodeWithoutSelectingIt=true;
    await click('[data-film-tab="shots"]');
    await wait(`${scope('[data-film-arrange]')}?.dataset.filmArrange===${JSON.stringify(other.objectId)}`);
    await click('#studio-film-back');
    await wait(`${scope('#studio-film-map')}.hidden && ${editor}===window.scaleEditor`);
    await assertEditor(current);
    report.gates.filmReadsOnlyStoryAndCurrentScriptAndRestoresEditor=true;
    stage = 'archive and route browsing are metadata only';
    const loaded = `${scope('#studio-map-body')}?.getAttribute('aria-busy')==='false' && ${scope('[data-map-object="' + current.objectId + '"]')}`;
    const open = await observe('open', () => click('#studio-history-open'), loaded);
    assert.deepEqual(open.map(r => r.method).sort(), ['listStoryRoutes', 'readStoryRoute']);
    assert.equal(open.find(r => r.method === 'readStoryRoute')?.payload.documents, documentCount);
    metadataOnly(open);
    await snap('map');

    for (const route of routes.slice(1)) {
      const requests = await observe('browse-' + route.name, () => js(`(()=>{
        const select=${scope('#studio-map-route')};select.value=${JSON.stringify(route.routeId)};
        select.dispatchEvent(new Event('change',{bubbles:true}));
      })()`), `${loaded} && ${scope('#studio-map-route')}?.value===${JSON.stringify(route.routeId)}`);
      const summary = requests.filter(r => r.method === 'readStoryRoute');
      assert.equal(summary.length, 1);
      assert.equal(summary[0].payload.documents, documentCount);
      assert.equal(summary[0].payload.routeId, route.routeId);
      metadataOnly(requests);
    }
    report.gates.mapAndTwoAlternateRouteReadsContainMetadataOnly = true;
    stage = 'history metadata page';
    const historyButton = filesDialog ? '.sm-focus-card .sm-card-actions button:last-child' : '#studio-map-tab-history';
    const history = await observe('history', () => click(historyButton),
      `document.querySelectorAll('[data-map-revision]').length===${revisionCount}`);
    assert.deepEqual(history.map(r => r.method), ['readStoryHistory']);
    assert.ok(history[0].input.limit <= 30);
    assert.equal(history[0].payload.total, revisionCount);
    assert.deepEqual(history[0].payload.revisions, [...current.revisions].reverse());
    metadataOnly(history);
    // The production UI's 30-slot page fits 20 records. Exercise nonzero offset
    // separately through the production API with a smaller page size on the same data.
    const historyInput = {projectId, routeId: routes.at(-1).routeId, objectId: current.objectId, limit: 10};
    for (const offset of [0, 10]) {
      const result = await call('readStoryHistory', {...historyInput, offset});
      assert.equal(result.total, revisionCount);
      assert.deepEqual(result.revisions.map(r => r.revisionId), [...current.revisions].reverse().slice(offset, offset + 10));
      assert.ok(result.revisions.every(r => !Object.hasOwn(r, 'content') && !Object.hasOwn(r, 'text')));
    }
    report.gates.historyPagesReturnBoundedOrderedMetadata = true;
    stage = 'explicit historical body read';
    const oldVersion = revisionCount - 1, oldId = current.revisions[oldVersion - 1];
    const explicit = await observe('exact-reader', () => click('[data-map-revision="' + oldId + '"] button'),
      `${scope('#studio-map-reader')}?.dataset.revisionId===${JSON.stringify(oldId)}`);
    assert.deepEqual(explicit.map(r => r.method), ['readStoryRevision']);
    assert.equal(explicit[0].input.revisionId, oldId);
    assert.deepEqual(explicit[0].payload.bodyMarkers, [marker(current.index, oldVersion)]);
    assert.ok(await js(`${scope('#studio-map-reader')}.textContent.includes(${JSON.stringify(marker(current.index, oldVersion))})`));
    await assertEditor(current);
    report.gates.explicitReadShowsRequestedHistoricalBodyAndKeepsEditor = true;
    await snap('history-reader');
  }
  stage = 'ordinary read execution isolation';
  Object.assign(report, await host.request('stats'));
  report.gates.ordinaryReadDoesNotRefreshCatalogOrCallModel = report.catalogRefreshes === 0 && report.executorCalls === 0;
  assert.equal(report.gates.ordinaryReadDoesNotRefreshCatalogOrCallModel, true);
  if (!baseline) {
    assert.equal(report.catalogReads, 0);
    report.gates.currentOrdinaryReadsDoNotReadCatalog = true;
  }
  assert.deepEqual(chrome.errors, []);
  report.pass = true;
} catch (error) {
  report.pass = false;
  report.failure = {stage, message: error.message, stack: error.stack};
  if (page) {
    report.failure.visible = await page.evaluate('document.body?.innerText').catch(() => null);
    report.failure.browser = await page.evaluate('window.scale').catch(() => null);
    const screenshot = await page.screenshot().catch(() => null);
    if (screenshot) writeFileSync(join(out, 'failure.png'), screenshot);
  }
  process.exitCode = 1;
} finally {
  try {
    await chrome?.close();
  } finally {
    if (host) {
      if (!report.pass) Object.assign(report, await host.request('stats').catch(() => ({})));
      await host.close();
    }
  }
  report.closed = true;
  if (report.sourceSha256) {
    const end = fingerprint();
    report.changedSources = Object.entries(end).flatMap(([kind, files]) =>
      [...new Set([...Object.keys(files), ...Object.keys(report.sourceSha256[kind])])]
        .filter(file => files[file] !== report.sourceSha256[kind][file]).map(file => kind + '/' + file));
    report.stableTarget = report.changedSources.length === 0;
    if (!report.stableTarget) {
      report.pass = false;
      process.exitCode = 1;
    }
  }
  writeFileSync(join(out, 'results.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({pass: report.pass, stableTarget: report.stableTarget, stage, summary: report.summary,
    changedSources: report.changedSources, error: report.failure?.message, out}));
}
