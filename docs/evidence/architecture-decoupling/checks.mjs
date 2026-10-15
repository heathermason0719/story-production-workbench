import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { manifest } from './inventory.mjs';
const out = resolve(process.argv[2] ?? '');
if (!process.argv[2]) throw Error('NEW_RESULT_DIRECTORY_REQUIRED');
mkdirSync(out);
if (process.version !== 'v22.23.2') throw Error('PINNED_NODE_REQUIRED');
const inventory = JSON.parse(readFileSync(new URL('./source-inventory.json', import.meta.url)));
const before = manifest(Object.keys(inventory.protectedManifest));
const suites = ['core', 'revisions', 'review-storage', 'candidates', 'creator-tools', 'workspace',
  'workspace-av-browse', 'workspace-materials', 'workspace-edit'];
const args = ['--test', '--test-reporter=tap', ...suites.map(n => 'tests/' + n + '.test.mjs')];
const child = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
let stdout = '', stderr = '';
child.stdout.on('data', b => { stdout += b; }); child.stderr.on('data', b => { stderr += b; });
const exitCode = await new Promise((resolve, reject) => { child.once('error', reject); child.once('close', resolve); });
writeFileSync(join(out, 'behavior.stdout.txt'), stdout, { flag: 'wx' });
writeFileSync(join(out, 'behavior.stderr.txt'), stderr, { flag: 'wx' });
const counts = Object.fromEntries(['tests', 'pass', 'fail', 'skipped'].map(k => [k, Number(stdout.match(new RegExp('# ' + k + ' (\\d+)'))?.[1] ?? 0)]));
const unchanged = JSON.stringify(before) === JSON.stringify(manifest(Object.keys(before)));
const passed = exitCode === 0 && counts.tests > 0 && counts.fail === 0 && counts.skipped === 0 && unchanged;
const report = { passed, command: [process.execPath, ...args], node: process.version, exitCode, counts,
  protectedFiles: Object.keys(before).length, protectedFilesUnchanged: unchanged,
  purpose: 'Audit evidence for existing authority, transaction/replay, immutable revisions, member review, limited creator tools and HTTP projections. No implementation was refactored.',
  notRun: ['full npm test', 'historical P0/P1/P2 combinations or stress', 'new OS-isolated backup recovery', 'real AI/media', 'future-architecture gates'] };
writeFileSync(join(out, 'results.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify(report, null, 2)); process.exitCode = passed ? 0 : 1;
