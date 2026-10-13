import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ux01Fixture } from '../../../tests/ux01-fixture.mjs';
import { browser } from '../../../tests/browser-driver.mjs';

export async function baseline(out) {
  mkdirSync(out, { recursive: false });
  const cleanup = [], fixture = await ux01Fixture({ after: f => cleanup.push(f) });
  const snapshot = join(import.meta.dirname, 'baseline-original-20261013');
  const { startWorkspace } = await import(pathToFileURL(join(snapshot, 'src/workspace.mjs')));
  let chrome, host; const observations = [];
  const report = { oracle: { source: 'Alpha创作者工作台UX规划/plan.html U2/U3, E02/E03', required: 'Cross-page links preserve exact selected project; project labels use project names rather than member names.' }, snapshotManifest: JSON.parse(readFileSync(join(snapshot, 'manifest.json'))), observations };
  try {
    host = await startWorkspace({ root: fixture.root, policy: fixture.policy }); chrome = await browser();
    const page = await chrome.page(host.url.replace('/#', '/images#'));
    await page.wait("document.querySelector('#status').textContent==='事实已刷新'");
    await page.evaluate(`document.querySelector('#project').value=${JSON.stringify(fixture.serial.projectId)};document.querySelector('#project').dispatchEvent(new Event('change'))`);
    await page.wait(`document.querySelector('#project').value===${JSON.stringify(fixture.serial.projectId)} && document.querySelector('#status').textContent==='事实已刷新'`);
    writeFileSync(join(out, 'e02-before.png'), await page.screenshot(), { flag: 'wx' });
    const before = await page.evaluate("document.querySelector('#project').value");
    await page.click('a[href="/videos"]'); await page.wait("document.querySelector('#status').textContent==='事实已刷新'");
    const after = await page.evaluate("document.querySelector('#project').value");
    writeFileSync(join(out, 'e02-after.png'), await page.screenshot(), { flag: 'wx' });
    assert.equal(before, fixture.serial.projectId); assert.equal(after, fixture.short.projectId); assert.notEqual(after, before);
    observations.push({ failure: 'E02', beforeProjectId: before, afterProjectId: after, expected: before, actual: after, reproduced: true });
    await page.cdp('Page.navigate', { url: host.url.replace('/#', '/reuse#') });
    await page.wait("document.querySelector('#status').textContent==='事实已刷新'");
    const labels = await page.evaluate("[...document.querySelector('#project').options].map(o=>({projectId:o.value,label:o.textContent}))");
    assert.deepEqual(labels.map(x => x.label), ['甲', '甲', '甲']);
    writeFileSync(join(out, 'e03-reuse.png'), await page.screenshot(), { flag: 'wx' });
    observations.push({ failure: 'E03', expected: ['合成短片', '合成连载', '合成空作品'], actual: labels, reproduced: true });
    assert.deepEqual(chrome.errors, []); report.browser = chrome.version; report.red = true;
  } catch (e) { report.error = { message: e.message, stack: e.stack }; throw e; }
  finally { writeFileSync(join(out, 'results.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' }); if (host) await host.close(); if (chrome) await chrome.close(); cleanup.reverse().forEach(f => f()); }
  return report;
}
if (process.argv[1] === new URL(import.meta.url).pathname) baseline(process.argv[2] ?? join(import.meta.dirname, 'baseline-run-' + Date.now())).then(r => console.log(JSON.stringify({ red: r.red, observations: r.observations }, null, 2))).catch(e => { console.error(e.message); process.exitCode = 1; });
