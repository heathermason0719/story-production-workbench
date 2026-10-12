import strict from 'node:assert/strict';
import { after } from 'node:test';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
let assertions = 0;
export const assert = new Proxy(strict, {
  get(target, key) {
    const value = target[key];
    if (typeof value !== 'function') return value;
    return (...args) => { assertions++; return value(...args); };
  }
});
after(() => console.log(`P0A_ASSERTIONS=${assertions}`));
const cli = fileURLToPath(new URL('../src/cli.mjs', import.meta.url));
export function invoke(root, mode, request) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cli, root, mode], { env: { PATH: process.env.PATH } });
    let stdout = '', stderr = '';
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', status => {
      try { resolve({ status, body: JSON.parse(stdout), stderr }); }
      catch (error) { reject(new Error(`CLI returned invalid JSON: ${stdout}; ${stderr}`, { cause: error })); }
    });
    child.stdin.on('error', reject);
    child.stdin.end(typeof request === 'string' ? request : JSON.stringify(request));
  });
}
