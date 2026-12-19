import { describe, expect, it } from 'vitest';
import { checkFormat, isFormatKey, normalizeFormat, NUMBER_FORMAT_KEYS, previewFormat, sameFormat } from './formats';

const at = new Date('2026-03-05T09:00:00Z');

describe('number formats', () => {
  it('lists the ten editable formats', () => {
    expect(NUMBER_FORMAT_KEYS).toHaveLength(10);
    expect(isFormatKey('batch')).toBe(true);
    expect(isFormatKey('nope')).toBe(false);
  });

  it('previews with prefix, date and zero-padded sequence', () => {
    expect(previewFormat({ prefix: 'SM', template: '{PREFIX}-{YYYY}-{SEQ:6}' }, 1, at, 'Africa/Addis_Ababa')).toBe('SM-2026-000001');
    expect(previewFormat({ prefix: 'WB', template: '{PREFIX}/{YY}{MM}/{SEQ:4}' }, 42, at, 'UTC')).toBe('WB/2603/0042');
  });

  it('accepts valid formats', () => {
    expect(checkFormat({ prefix: 'SM', template: '{PREFIX}-{YYYY}-{SEQ:6}', reset: 'yearly' })).toBeNull();
    expect(checkFormat({ prefix: '', template: '{YYYY}{MM}-{SEQ:5}', reset: 'monthly' })).toBeNull();
    expect(checkFormat({ prefix: 'EMP', template: '{PREFIX}-{SEQ:5}', reset: 'never' })).toBeNull();
  });

  it('rejects formats that would repeat numbers', () => {
    expect(checkFormat({ prefix: 'SM', template: '{PREFIX}-{SEQ:6}', reset: 'yearly' })).toBe('template_date_required');
    expect(checkFormat({ prefix: 'SM', template: '{PREFIX}-{YYYY}-{SEQ:6}', reset: 'monthly' })).toBe('template_date_required');
    expect(checkFormat({ prefix: 'SM', template: '{YYYY}{MM}-{SEQ:6}', reset: 'daily' })).toBe('template_date_required');
  });

  it('rejects bad tokens, missing or double counters, bad characters and long numbers', () => {
    expect(checkFormat({ prefix: 'SM', template: '{PREFIX}-{NOPE}-{SEQ:6}', reset: 'never' })).toBe('template_unknown_token');
    expect(checkFormat({ prefix: 'SM', template: '{PREFIX}-{YYYY}', reset: 'yearly' })).toBe('template_seq_required');
    expect(checkFormat({ prefix: 'SM', template: '{SEQ:3}{SEQ:3}', reset: 'never' })).toBe('template_seq_required');
    expect(checkFormat({ prefix: 'S M', template: '{SEQ:6}', reset: 'never' })).toBe('prefix_invalid');
    expect(checkFormat({ prefix: 'SM', template: '{PREFIX} #{SEQ:6}', reset: 'never' })).toBe('template_chars_invalid');
    expect(checkFormat({ prefix: 'ABCDEFGHIJKL', template: '{PREFIX}-ABCDEFGHIJKLMNOP-{SEQ:9}', reset: 'never' })).toBe('template_too_long');
  });

  it('normalizes and compares', () => {
    const a = normalizeFormat({ prefix: 'sm', template: ' {PREFIX}-{SEQ:5} ', reset: 'never' });
    expect(a).toEqual({ prefix: 'SM', template: '{PREFIX}-{SEQ:5}', reset: 'never' });
    expect(sameFormat(a, { prefix: 'SM', template: '{PREFIX}-{SEQ:5}', reset: 'never' })).toBe(true);
    expect(sameFormat(a, { ...a, reset: 'yearly' })).toBe(false);
  });
});
