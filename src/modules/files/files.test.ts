import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FILE_PURPOSES, PURPOSE_KEYS, checkUpload, etagMatches, extensionFor, isPurpose, matchesSignature, parseRange } from './lib/purposes';

const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
const jpg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
const pdf = new TextEncoder().encode('%PDF-1.7\n');
const webp = Uint8Array.from([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50]);

describe('purposes', () => {
  it('keeps every limit under the Vercel body limit and names real permissions', () => {
    for (const key of PURPOSE_KEYS) {
      expect(FILE_PURPOSES[key].maxBytes).toBeLessThanOrEqual(3_500_000);
      expect(FILE_PURPOSES[key].read).toMatch(/^[a-z]+\.[a-z_]+$/);
      expect(FILE_PURPOSES[key].write).toMatch(/^[a-z]+\.[a-z_]+$/);
      for (const mime of FILE_PURPOSES[key].mimes) expect(extensionFor(mime), mime).toBeTruthy();
    }
    expect(isPurpose('company-image')).toBe(true);
    expect(isPurpose('toString')).toBe(false);
  });
  it('recognises real file signatures', () => {
    expect(matchesSignature('image/png', png)).toBe(true);
    expect(matchesSignature('image/jpeg', jpg)).toBe(true);
    expect(matchesSignature('application/pdf', pdf)).toBe(true);
    expect(matchesSignature('image/webp', webp)).toBe(true);
    expect(matchesSignature('image/png', jpg)).toBe(false);
    expect(matchesSignature('text/html', pdf)).toBe(false);
  });
});

describe('checkUpload', () => {
  it('accepts a matching file', () => expect(checkUpload('company-image', 'image/png', png)).toBeNull());
  it('refuses unknown purposes, empty, oversized, wrong type and disguised files', () => {
    expect(checkUpload('nope', 'image/png', png)?.problem).toBe('unknown_purpose');
    expect(checkUpload('company-image', 'image/png', new Uint8Array())?.problem).toBe('empty_file');
    expect(checkUpload('company-image', 'image/png', new Uint8Array(1_000_001).fill(1))?.problem).toBe('file_too_large');
    expect(checkUpload('company-image', 'application/pdf', pdf)?.problem).toBe('mime_not_allowed');
    expect(checkUpload('company-image', 'image/png', pdf)?.problem).toBe('content_mismatch');
    expect(checkUpload('attachment', 'application/pdf', pdf)).toBeNull();
  });
});

describe('parseRange', () => {
  it('serves everything without a usable header', () => {
    expect(parseRange(null, 100)).toBeNull();
    expect(parseRange('items=0-5', 100)).toBeNull();
    expect(parseRange('bytes=-', 100)).toBeNull();
  });
  it('parses closed, open and suffix ranges', () => {
    expect(parseRange('bytes=0-9', 100)).toEqual({ start: 0, end: 9 });
    expect(parseRange('bytes=90-', 100)).toEqual({ start: 90, end: 99 });
    expect(parseRange('bytes=50-500', 100)).toEqual({ start: 50, end: 99 });
    expect(parseRange('bytes=-10', 100)).toEqual({ start: 90, end: 99 });
    expect(parseRange('bytes=-500', 100)).toEqual({ start: 0, end: 99 });
  });
  it('refuses unsatisfiable ranges', () => {
    expect(parseRange('bytes=100-', 100)).toBe('unsatisfiable');
    expect(parseRange('bytes=9-2', 100)).toBe('unsatisfiable');
    expect(parseRange('bytes=-0', 100)).toBe('unsatisfiable');
    expect(parseRange('bytes=0-1', 0)).toBe('unsatisfiable');
  });
});

describe('etagMatches', () => {
  it('matches the strong tag, a list, weak tags and *', () => {
    expect(etagMatches('"abc"', '"abc"')).toBe(true);
    expect(etagMatches('"x", "abc"', '"abc"')).toBe(true);
    expect(etagMatches('W/"abc"', '"abc"')).toBe(true);
    expect(etagMatches('*', '"abc"')).toBe(true);
    expect(etagMatches('"other"', '"abc"')).toBe(false);
    expect(etagMatches(null, '"abc"')).toBe(false);
  });
});

describe('storage messages', () => {
  const codes = ['unknown_purpose', 'empty_file', 'file_too_large', 'mime_not_allowed', 'content_mismatch', 'checksum_mismatch', 'invalid_upload', 'file_not_found', 'file_in_use'];
  for (const locale of ['en', 'hi', 'am', 'om']) {
    it(`${locale} translates every file error and purpose`, () => {
      const m = JSON.parse(readFileSync(new URL(`../../../messages/${locale}/storage.json`, import.meta.url), 'utf8'));
      for (const code of codes) expect(m.errors[code], code).toBeTruthy();
      for (const key of PURPOSE_KEYS) expect(m.purposes[key], key).toBeTruthy();
    });
  }
});
