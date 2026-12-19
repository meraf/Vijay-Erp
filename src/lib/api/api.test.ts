import { describe, expect, it } from 'vitest';
import { AppError, describeError, mapError } from './errors';
import { isMutationId, isStorable, requestHash } from './idempotency';
import { redact } from './log';
import { clientIp } from './rate-limit';

class ModuleError extends Error {
  constructor(public code: string, public params: Record<string, unknown> = {}, public status = 422) { super(code); }
}
class FormulaLike extends Error { constructor(public code: string) { super(code); } }

describe('mapError', () => {
  it('keeps AppError code, params and status', () => {
    expect(mapError(new AppError('forbidden', { permission: 'x' }, 403))).toEqual({ status: 403, body: { code: 'forbidden', params: { permission: 'x' } }, unexpected: false });
  });
  it('maps module errors by shape, with their status or 422', () => {
    expect(mapError(new ModuleError('insufficient_stock', { item: 'A' }, 409))).toMatchObject({ status: 409, body: { code: 'insufficient_stock', params: { item: 'A' } } });
    expect(mapError(new FormulaLike('div_zero'))).toMatchObject({ status: 422, body: { code: 'div_zero', params: {} } });
  });
  it('does not treat database or network codes as business errors', () => {
    const pg = Object.assign(new Error('x'), { code: '42P01' });
    const net = Object.assign(new Error('x'), { code: 'ECONNRESET' });
    expect(mapError(pg)).toMatchObject({ status: 500, unexpected: true });
    expect(mapError(net)).toMatchObject({ status: 500, body: { code: 'server_error' }, unexpected: true });
  });
  it('maps unique and foreign-key violations, also when wrapped in a cause', () => {
    expect(mapError(Object.assign(new Error('x'), { code: '23505' }))).toMatchObject({ status: 409, body: { code: 'duplicate' } });
    expect(mapError(new Error('Failed query', { cause: Object.assign(new Error('y'), { code: '23503' }) }))).toMatchObject({ status: 409, body: { code: 'reference_violation' } });
    expect(mapError(Object.assign(new Error('x'), { code: '40001' }))).toMatchObject({ status: 503, body: { code: 'try_again' } });
  });
  it('ignores out-of-range statuses', () => {
    expect(mapError(new ModuleError('odd', {}, 99)).status).toBe(422);
  });
});

describe('describeError', () => {
  it('reports the root cause without query text or parameters', () => {
    const cause = Object.assign(new Error('duplicate key value violates unique constraint'), { code: '23505' });
    const outer = new Error('Failed query: insert into users ... params: ada,$2a$12$secrethash', { cause });
    const d = describeError(outer);
    expect(d.code).toBe('23505');
    expect(JSON.stringify(d)).not.toContain('secrethash');
    expect(describeError(new Error('boom params: hunter2')).message).toBe('boom ');
  });
});

describe('idempotency rules', () => {
  it('stores everything except 401, 5xx, 429, mutation_in_progress and checksum_mismatch', () => {
    expect(isStorable(200)).toBe(true);
    expect(isStorable(422, 'insufficient_stock')).toBe(true);
    expect(isStorable(403, 'forbidden')).toBe(true);
    expect(isStorable(401, 'unauthorized')).toBe(false);
    expect(isStorable(500, 'server_error')).toBe(false);
    expect(isStorable(503, 'try_again')).toBe(false);
    expect(isStorable(429, 'rate_limited')).toBe(false);
    expect(isStorable(409, 'mutation_in_progress')).toBe(false);
    expect(isStorable(422, 'checksum_mismatch')).toBe(false);
    expect(isStorable(409, 'duplicate')).toBe(true);
  });
  it('accepts only uuid mutation ids', () => {
    expect(isMutationId('0192f2c4-7e3a-7b1c-8d4e-123456789abc')).toBe(true);
    expect(isMutationId('not-a-uuid')).toBe(false);
    expect(isMutationId(null)).toBe(false);
  });
  it('hashes method, path and body, so any change gives a new hash', async () => {
    const a = await requestHash('post', '/api/x', '{"a":1}');
    expect(a).toBe(await requestHash('POST', '/api/x', '{"a":1}'));
    expect(a).not.toBe(await requestHash('POST', '/api/x', '{"a":2}'));
    expect(a).not.toBe(await requestHash('POST', '/api/y', '{"a":1}'));
  });
});

describe('logging', () => {
  it('redacts secret-looking fields at any depth', () => {
    const out = redact({ user: 'ada', password: 'x', nested: { apiToken: 'y', list: [{ Authorization: 'z', ok: 1 }] }, cookie: 'c' }) as Record<string, unknown>;
    expect(out).toEqual({ user: 'ada', password: '[redacted]', nested: { apiToken: '[redacted]', list: [{ Authorization: '[redacted]', ok: 1 }] }, cookie: '[redacted]' });
  });
});

describe('clientIp', () => {
  const headers = (h: Record<string, string>) => ({ get: (k: string) => h[k] ?? null });
  it('takes the first forwarded address and rejects junk', () => {
    expect(clientIp(headers({ 'x-forwarded-for': '203.0.113.7, 10.0.0.1' }))).toBe('203.0.113.7');
    expect(clientIp(headers({ 'x-real-ip': '2001:db8::1' }))).toBe('2001:db8::1');
    expect(clientIp(headers({ 'x-forwarded-for': '<script>' }))).toBe('unknown');
    expect(clientIp(headers({}))).toBe('unknown');
  });
});
