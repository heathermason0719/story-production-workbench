import { spawn } from 'node:child_process';
import { readdirSync, readFileSync, mkdirSync, writeFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createHash } from 'node:crypto';
import { platform, arch, release } from 'node:os';

const root = new URL('../../../', import.meta.url).pathname;
const out = process.argv[2];
if (!out) throw Error('A new result directory is required');
mkdirSync(out, { recursive: false });
const paths = ['src', 'web', 'tests'].flatMap(dir => readdirSync(join(root, dir)).filter(f => /\.(mjs|js|html|css)$/.test(f)).map(f => join(dir, f)))
  .concat(['package.json', '.node-version', 'AGENTS.md', 'docs/PROJECT.md', 'docs/domain.md', 'docs/architecture.md', 'docs/delivery.md', ...readdirSync(join(root, 'docs/evidence/ux01')).filter(f => f.endsWith('.mjs')).map(f => 'docs/evidence/ux01/' + f)]);
const digest = file => createHash('sha256').update(readFileSync(join(root, file))).digest('hex');
const sourceSha256 = Object.fromEntries(paths.map(p => [p, digest(p)]));
const evidencePaths = readdirSync(join(root, 'docs/evidence'), { recursive: true }).map(p => join('docs/evidence', p))
  .filter(p => statSync(join(root, p)).isFile() && !join(root, p).startsWith(join(root, out) + '/'));
const evidenceSha256 = Object.fromEntries(evidencePaths.map(p => [p, digest(p)]));
const run = async (name, executable, args) => {
  const started = Date.now(); const child = spawn(executable, args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
  let stdout = '', stderr = ''; child.stdout.on('data', b => stdout += b); child.stderr.on('data', b => stderr += b);
  const exitCode = await new Promise((resolve, reject) => { child.once('error', reject); child.once('close', resolve); });
  const files = { stdout: name + '.stdout.txt', stderr: name + '.stderr.txt' };
  writeFileSync(join(out, files.stdout), stdout, { flag: 'wx' }); writeFileSync(join(out, files.stderr), stderr, { flag: 'wx' });
  const counts = Object.fromEntries(['tests', 'pass', 'fail', 'skipped'].map(k => [k, Number(stdout.match(new RegExp('# ' + k + ' (\\d+)'))?.[1] ?? 0)]));
  return { command: [executable, ...args], exitCode, elapsedMs: Date.now() - started, counts, files };
};
const targeted = ['navigation-state', 'workspace-navigation'].map(n => 'tests/' + n + '.test.mjs');
const related = ['workspace', 'workspace-agent', 'workspace-av', 'workspace-images', 'workspace-local-images', 'workspace-videos', 'workspace-audio', 'workspace-local-audio', 'workspace-edit',
  'drafts', 'session-reentry', 'collaboration', 'candidates', 'control', 'control-boundaries', 'execution-control', 'creator-tools'].map(n => 'tests/' + n + '.test.mjs');
const smokePattern = 'duplicate display numbers across projects|command replay is canonical|immutable content and decision history survive|event failure rolls back approval|candidate, preview, approval and adoption remain independent';
const results = {};
try {
  results.targeted = await run('targeted', process.execPath, ['--test', '--test-reporter=tap', ...targeted]);
  results.related = await run('related', process.execPath, ['--test', '--test-reporter=tap', ...related]);
  results.smoke = await run('smoke', process.execPath, ['--test', '--test-reporter=tap', '--test-name-pattern=' + smokePattern, 'tests/core.test.mjs', 'tests/revisions.test.mjs', 'tests/review-storage.test.mjs']);
  results.syntax = await run('syntax', 'npm', ['run', 'check']);
  for (const path of ['tests/ux01-fixture.mjs', ...paths.filter(p => p.startsWith('docs/evidence/ux01/') && p.endsWith('.mjs'))]) {
    const name = 'syntax-' + path.split('/').at(-1).replace('.mjs', ''); results[name] = await run(name, process.execPath, ['--check', path]);
  }
  results.browser = await run('browser', process.execPath, ['docs/evidence/ux01/browser.mjs', join(out, 'screenshots')]);
  results.initialExpiry = await run('initial-expiry', process.execPath, ['docs/evidence/ux01/browser.mjs', '--initial-expiry', join(out, 'initial-expiry')]);
  results.pendingExpiry = await run('pending-expiry', process.execPath, ['docs/evidence/ux01/browser.mjs', '--pending-expiry', join(out, 'pending-expiry')]);
  results.storyReentry = await run('story-reentry', process.execPath, ['docs/evidence/ux01/browser.mjs', '--story-reentry', join(out, 'story-reentry')]);
  results.interruptedDeepLink = await run('interrupted-deeplink', process.execPath, ['docs/evidence/ux01/browser.mjs', '--interrupted-deeplink', join(out, 'interrupted-deeplink')]);
  results.media = await run('media', process.execPath, ['docs/evidence/ux01/media.mjs', join(out, 'media')]);
} catch (e) { results.error = { message: e.message, stack: e.stack }; }
const targetUnchangedDuringRun = paths.every(p => digest(p) === sourceSha256[p]);
const priorEvidenceUnchangedDuringRun = evidencePaths.every(p => digest(p) === evidenceSha256[p]);
const browserGates = Object.fromEntries(['screenshots', 'initial-expiry', 'pending-expiry', 'story-reentry', 'interrupted-deeplink', 'media'].map(name => {
  const path = join(out, name, 'results.json'); let evidence;
  try { evidence = JSON.parse(readFileSync(path)); } catch { return [name, { passed: false, missingResult: true }]; }
  return [name, { passed: evidence.passed, targetUnchangedDuringRun: evidence.targetUnchangedDuringRun, namedGateCount: Object.keys(evidence.gates ?? {}).length, gates: evidence.gates ?? evidence.oracle.required }];
}));
const passed = !results.error && Object.values(results).every(r => r.exitCode === 0)
  && ['targeted', 'related', 'smoke'].every(name => results[name]?.counts.tests > 0 && results[name].counts.fail === 0 && results[name].counts.skipped === 0)
  && results.smoke?.counts.tests === 5 && targetUnchangedDuringRun && priorEvidenceUnchangedDuringRun
  && Object.values(browserGates).every(g => g.passed === true && g.targetUnchangedDuringRun === true);
const report = { schema: 'ux01-acceptance/v1', oracle: { source: 'docs/delivery.md UX-01a–e; docs/domain.md UX-01作品位置与概览合同',
  required: 'Exact scoped navigation and historical targets; no implicit first/head fallback, truthful project/member names and pending/runtime facts, original actions and buffers preserved.' },
  environment: { node: process.version, executable: process.execPath, platform: platform(), arch: arch(), release: release() }, sourceSha256, targetUnchangedDuringRun, priorEvidenceUnchangedDuringRun, evidenceSha256, passed, results, browserGates,
  regressionSelection: { smokePattern, reason: 'Shared frontend routes and read-only workspace aggregate affect workspace/draft/session/control/candidate/creator interfaces. Run these related behavior gates and existing five core smoke. No storage/lease/sidecar changes.',
    notRun: ['Full suite (unless a new observed fault justifies it)', 'Historical P0 100-round/P1f/P2i combinations', 'Real providers or user assets'] },
  countsBasis: 'Node TAP counts are tests, not individual assertions. Browser results list named behavior gates; targeted regression modes each validate their stated oracle.',
  limits: ['Synthetic small works; Chrome engineering evidence does not claim two human creator trial or long-form production performance.'] };
writeFileSync(join(out, 'results.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ passed, targetUnchangedDuringRun, results, report: relative(root, join(out, 'results.json')) }, null, 2));
process.exitCode = passed ? 0 : 1;
