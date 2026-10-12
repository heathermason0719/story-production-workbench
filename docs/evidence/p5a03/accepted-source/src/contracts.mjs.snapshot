import { randomUUID, createHash } from 'node:crypto';
export const newId = () => randomUUID();
export class DomainError extends Error {
  constructor(code, details = {}) { super(code); this.code = code; this.details = details; }
}
export const fail = (code, details) => { throw new DomainError(code, details); };
export const plain = value => value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype;
export function keys(value, allowed, required, error = 'INVALID_COMMAND') {
  if (!plain(value) || Object.keys(value).some(k => !allowed.includes(k)) || required.some(k => !Object.hasOwn(value, k))) fail(error);
}
export function id(value, error = 'INVALID_COMMAND') {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value)) fail(error);
}
export function name(value, error = 'INVALID_COMMAND') {
  if (typeof value !== 'string' || !value.trim() || value.length > 500 || /\p{Cc}/u.test(value)) fail(error);
}
export function number(value, error) { if (value !== null && (!Number.isSafeInteger(value) || value < 1)) fail(error); }
export function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (plain(value)) return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
  return JSON.stringify(value);
}
export const hash = value => createHash('sha256').update(value).digest('hex');
