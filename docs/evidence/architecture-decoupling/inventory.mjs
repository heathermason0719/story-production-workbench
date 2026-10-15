import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
export function files(directory) {
  return readdirSync(join(root, directory), { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? files(join(directory, e.name)) : e.isFile() ? [join(directory, e.name)] : []).sort();
}
export function manifest(paths) {
  return Object.fromEntries(paths.map(p => [p, digest(readFileSync(join(root, p)))]));
}
export function protectedFiles() {
  return [...files('src'), ...files('web'), ...files('tests'), 'package.json', '.node-version',
    'docs/PROJECT.md', 'docs/domain.md', ...files('docs/evidence').filter(p =>
      !p.startsWith('docs/evidence/architecture-decoupling/'))].sort();
}
export function inventory() {
  const paths = files('src').filter(p => p.endsWith('.mjs'));
  const modules = paths.map(path => {
    const source = readFileSync(join(root, path), 'utf8');
    // Static import/export-from declarations only. No claim about runtime calls.
    const imports = [...source.matchAll(/(?:import|export)\s+[^;]*?from\s*['"]([^'"]+)['"]/g)]
      .map(m => m[1]).filter(s => s.startsWith('.'))
      .map(s => relative(root, resolve(root, dirname(path), s)));
    return { path, sha256: digest(source), bytes: Buffer.byteLength(source), lines: source.split('\n').length - 1,
      imports: [...new Set(imports)].sort(),
      exports: [...source.matchAll(/export\s+(?:async\s+)?(?:function|class|const)\s+(\w+)/g)].map(m => m[1]),
      routes: [...new Set([...source.matchAll(/['"](\/api\/[a-z-]+)['"]/g)].map(m => m[1]))].sort() };
  });
  const graph = new Map(modules.map(m => [m.path, m.imports]));
  const index = new Map(), low = new Map(), stack = [], on = new Set(), components = [];
  let n = 0;
  function visit(v) {
    index.set(v, n); low.set(v, n++); stack.push(v); on.add(v);
    for (const w of graph.get(v) ?? []) {
      if (!graph.has(w)) continue;
      if (!index.has(w)) { visit(w); low.set(v, Math.min(low.get(v), low.get(w))); }
      else if (on.has(w)) low.set(v, Math.min(low.get(v), index.get(w)));
    }
    if (low.get(v) === index.get(v)) {
      const group = []; let w;
      do { w = stack.pop(); on.delete(w); group.push(w); } while (w !== v);
      if (group.length > 1) components.push(group.sort());
    }
  }
  paths.forEach(p => { if (!index.has(p)) visit(p); });
  const protectedManifest = manifest(protectedFiles());
  return { schema: 'architecture-source-inventory/v1',
    head: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
    node: process.version, platform: process.platform, arch: process.arch,
    method: 'Static declarations are navigation evidence; findings require separately inspected call paths.',
    moduleCount: modules.length, localImportEdges: modules.reduce((n, m) => n + m.imports.length, 0),
    cyclicComponents: components, modules, protectedManifest };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  process.stdout.write(JSON.stringify(inventory(), null, 2) + '\n');
