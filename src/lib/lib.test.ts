import { describe, expect, it } from 'vitest';
import { parseEnv } from '@/config/env';
import { add, div, toDb } from './decimal';
import { formatDate, formatDuration, formatNumber } from './format';
import { canonicalJson, sha256Hex } from './hash';
import { newId } from './ids';

describe('foundation libs', () => {
  it('creates ordered UUIDv7 ids', () => {
    const ids = Array.from({ length: 5000 }, () => newId());
    expect(ids[0]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect([...ids].sort()).toEqual(ids);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('does exact decimal maths', () => {
    expect(toDb(add('0.1', '0.2'))).toBe('0.300');
    expect(() => div('1', '0')).toThrow('division_by_zero');
  });
  it('hashes canonically', async () => {
    expect(canonicalJson({ b: 1, a: [undefined], c: undefined })).toBe('{"a":[null],"b":1}');
    expect(await sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
  it('formats with Latin digits and the plant timezone', () => {
    expect(formatNumber('1234567890123.125', { locale: 'en' })).toBe('1,234,567,890,123.125');
    for (const locale of ['hi', 'am', 'om']) expect(formatNumber('15', { locale })).toBe('15');
    expect(formatDate('2026-12-11T22:00:00Z', { locale: 'en', timeZone: 'Africa/Addis_Ababa' })).toBe('Dec 12, 2026');
    expect(formatDuration(3660, { locale: 'en' })).toContain('1 hr');
  });
  it('applies env defaults', () => {
    expect(parseEnv({ APP_SECRET: '' }).STORAGE_DRIVER).toBe('local');
    expect(parseEnv({ BLOB_READ_WRITE_TOKEN: 'x' }).STORAGE_DRIVER).toBe('vercel-blob');
  });
});
