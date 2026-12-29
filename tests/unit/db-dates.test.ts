import { describe, expect, it } from 'vitest';
import { parseDbDate } from '@/lib/format';
import { sourceMessageKey } from '@/modules/batches/lib/trace-graph';

describe('database values on screen', () => {
  it('reads every timestamp shape the API sends', () => {
    const at = Date.UTC(2026, 11, 28, 10, 0, 0);
    for (const text of ['2026-12-28 10:00:00+00', '2026-12-28T10:00:00+00', '2026-12-28 13:00:00+03', '2026-12-28 15:30:00+0530', '2026-12-28T10:00:00.000Z', '2026-12-28 10:00:00']) {
      expect(parseDbDate(text).getTime(), text).toBe(at);
    }
    expect(parseDbDate('2026-12-28').toISOString()).toBe('2026-12-28T00:00:00.000Z');
  });
  it('labels an unknown record source instead of failing', () => {
    expect(sourceMessageKey('manual')).toBe('trace.sources.manual');
    expect(sourceMessageKey('erp_import')).toBe('trace.sources.other');
  });
});
