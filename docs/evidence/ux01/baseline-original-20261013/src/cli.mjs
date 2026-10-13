import { Core, DomainError } from './core.mjs';

// One JSON request per local process. Storage root is operator configuration, not payload.
try {
  const [root, mode, ...extra] = process.argv.slice(2);
  if (!root || !['command', 'query'].includes(mode) || extra.length) throw new DomainError('USAGE');
  let bytes = 0;
  const chunks = [];
  for await (const chunk of process.stdin) {
    bytes += chunk.length;
    if (bytes > 1024 * 1024) throw new DomainError('REQUEST_TOO_LARGE');
    chunks.push(chunk);
  }
  let request;
  try { request = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new DomainError('INVALID_JSON'); }
  const core = new Core(root);
  const result = mode === 'command' ? core.execute(request) : core.query(request);
  process.stdout.write(JSON.stringify({ ok: true, result }) + '\n');
} catch (error) {
  const detail = error instanceof DomainError ? { code: error.code, details: error.details } : { code: 'STORAGE_ERROR' };
  process.stdout.write(JSON.stringify({ ok: false, error: detail }) + '\n');
  process.exitCode = 1;
}
