import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, mkdtempSync, mkdirSync, copyFileSync, writeFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir, platform, arch, release } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const root = fileURLToPath(new URL('../../../', import.meta.url));
function files(directory) {
  return readdirSync(join(root, directory), { withFileTypes: true }).flatMap(entry =>
    entry.isDirectory() ? files(join(directory, entry.name)) : [join(directory, entry.name)]);
}
const targets = [ 'package.json', '.node-version', '.gitignore', 'AGENTS.md', 'README.md',
  'docs/PROJECT.md', 'docs/CURRENT.md', 'docs/domain.md', 'docs/architecture.md', 'docs/delivery.md', 'docs/DECISIONS.md',
  'docs/evidence/README.md', ...files('src'), ...files('tests'),
  ...files('docs/evidence/p0a').filter(path => !path.endsWith('results.json') && !path.endsWith('.log')) ].sort();
const hashes = Object.fromEntries(targets.map(path => [path, createHash('sha256').update(readFileSync(join(root, path))).digest('hex')]));
function run(args, cwd = root) {
  const result = spawnSync(process.execPath, args, { cwd, encoding: 'utf8',
    env: { PATH: process.env.PATH }, maxBuffer: 8 * 1024 * 1024, timeout: 60000 });
  return { command: ['node', ...args].join(' '), exitCode: result.status,
    stdout: result.stdout ?? '', stderr: result.stderr ?? '', error: result.error?.message ?? null };
}
const testFiles = files('tests').filter(path => path.endsWith('.test.mjs'));
const suite = run(['--test', '--test-reporter=tap', ...testFiles]);
const syntax = files('src').map(path => run(['--check', path]));
const demo = run(['docs/evidence/p0a/demo.mjs']);
const db = new DatabaseSync(':memory:');
const sqlite = db.prepare('SELECT sqlite_version() AS version').get().version; db.close();
const source = readFileSync(join(root, 'src/core.mjs'), 'utf8');
const mutations = [
  { name: 'accept changed payload under same command ID',
    from: "if (receipt.fingerprint !== fingerprint) fail('IDEMPOTENCY_CONFLICT');", to: '',
    test: 'tests/core.test.mjs', pattern: 'command replay is canonical' },
  { name: 'omit metadata expected-version check',
    from: 'if (row.version !== expected)', to: 'if (false)',
    test: 'tests/core.test.mjs', pattern: 'rename preserves stable identity' },
  { name: 'commit partial business data on event failure',
    from: "} catch (error) { if(!committed) db.exec('ROLLBACK'); throw error; }", to: "} catch (error) { if(!committed) db.exec('COMMIT'); throw error; }",
    test: 'tests/storage.test.mjs', pattern: 'event insertion failure' },
  { name: 'permit incompatible parent object kind',
    from: "if (!parents[p.kind].includes(parent.kind)) fail('INVALID_PARENT');", to: '',
    test: 'tests/core.test.mjs', pattern: 'object parents must exist' }
];
const mutationResults = [];
for (const mutant of mutations) {
  const dir = mkdtempSync(join(tmpdir(), 'p0a-mutation-'));
  try {
    for (const path of [...files('src'), ...files('tests')]) {
      mkdirSync(resolve(dir, path, '..'), { recursive: true });
      copyFileSync(join(root, path), join(dir, path));
    }
    if (!source.includes(mutant.from)) throw new Error(`Mutation target missing: ${mutant.name}`);
    writeFileSync(join(dir, 'src/core.mjs'), source.replaceAll(mutant.from, mutant.to));
    const result = run(['--test', `--test-name-pattern=${mutant.pattern}`, mutant.test], dir);
    mutationResults.push({ name: mutant.name, replacement: { from: mutant.from, to: mutant.to },
      ...result, detected: result.exitCode === 1 && /ERR_ASSERTION/.test(result.stdout) });
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
const assertionCount = [...suite.stdout.matchAll(/P0A_ASSERTIONS=(\d+)/g)].reduce((total, match) => total + Number(match[1]), 0);
const tests = Number(suite.stdout.match(/^# tests (\d+)$/m)?.[1] ?? 0);
const unchanged = targets.every(path => createHash('sha256').update(readFileSync(join(root, path))).digest('hex') === hashes[path]);
const passed = suite.exitCode === 0 && tests > 0 && assertionCount > 0 && syntax.every(x => x.exitCode === 0) &&
  demo.exitCode === 0 && mutationResults.every(x => x.detected) && unchanged;
console.log(JSON.stringify({ schema: 1, scope: 'P0a only; AC01 command/query/path subset, AC04 command subset, metadata concurrency',
  environment: { node: process.version, sqlite, platform: platform(), arch: arch(), osRelease: release(),
    dependencies: 'No third-party packages; built-in node:sqlite is experimental in pinned Node 22.23.2' },
  fixture: 'docs/evidence/p0a/fixture.json; tests contain synthetic generated fixtures only',
  sourceSha256: hashes, targetUnchangedDuringRun: unchanged,
  results: { passed, tests, assertions: assertionCount, mutantsDetected: mutationResults.filter(x => x.detected).length },
  syntax, suite, demo, mutationResults,
  limits: [ 'No P0b revisions, branches, selection, authentication or approval gateway',
    'No import receipts, media files, tasks, workers, production authorization, network or provider calls',
    'Reopen and SQLite abort rollback are not full process/power-loss crash or backup/restore gates',
    '60 identity rows are not a 60-episode production/performance acceptance',
    'Root is trusted local operator configuration; no protection against a same-OS-user hostile filesystem race',
    'No third-party donor source reused; no frontend, installer or distribution validation' ] }, null, 2));
process.exitCode = passed ? 0 : 1;
