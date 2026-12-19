import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { ReportColumn } from '@/lib/registry-types';
import { filterFields } from './filter-fields';
import { activeFilterCount, cleanPreset, filtersFromParams, filtersToParams, presetBodySchema, viewQuerySchema } from './query';
import { sortReportRows } from './sort';

const schema = z.object({
  type: z.enum(['raw', 'scrap']).optional().catch(undefined),
  lowOnly: z.boolean().default(false),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().catch(undefined),
  itemId: z.uuid().optional().catch(undefined),
  search: z.string().trim().max(100).optional().catch(undefined),
  limit: z.number().int().optional(),
});

describe('filterFields', () => {
  const fields = filterFields(schema);
  const kind = (key: string) => fields.find((f) => f.key === key);
  it('derives one field per property with the right kind', () => {
    expect(fields.map((f) => f.key)).toEqual(['type', 'lowOnly', 'from', 'itemId', 'search', 'limit']);
    expect(kind('type')).toEqual({ key: 'type', kind: 'enum', options: ['raw', 'scrap'] });
    expect(kind('lowOnly')?.kind).toBe('boolean');
    expect(kind('from')?.kind).toBe('date');
    expect(kind('itemId')?.kind).toBe('uuid');
    expect(kind('search')).toMatchObject({ kind: 'text', max: 100 });
    expect(kind('limit')?.kind).toBe('number');
  });
});

describe('filter query helpers', () => {
  const fields = filterFields(schema);
  it('types the values and drops empty and unknown ones', () => {
    const params = new URLSearchParams({ type: 'raw', lowOnly: 'true', from: '2026-03-01', search: '  ', limit: '5', evil: 'x' });
    expect(filtersFromParams(fields, (k) => params.get(k))).toEqual({ type: 'raw', lowOnly: true, from: '2026-03-01', limit: 5 });
  });
  it('ignores a boolean that is neither true nor false', () => {
    expect(filtersFromParams(fields, (k) => (k === 'lowOnly' ? 'maybe' : null))).toEqual({});
  });
  it('builds a query string without empty values and counts the active ones', () => {
    expect(filtersToParams({ a: '1', b: ' ', c: ' x ' }).toString()).toBe('a=1&c=x');
    expect(activeFilterCount({ a: '1', b: '', c: 'x' })).toBe(2);
  });
  it('cleans a preset saved for an older version of the report', () => {
    expect(cleanPreset(fields, { type: 'raw', gone: 'x', search: '', lowOnly: true })).toEqual({ type: 'raw' });
  });
  it('validates paging and preset bodies', () => {
    expect(viewQuerySchema.parse({})).toEqual({ page: 1, pageSize: 25, dir: 'asc' });
    expect(viewQuerySchema.safeParse({ pageSize: '1000' }).success).toBe(false);
    expect(presetBodySchema.safeParse({ name: '  ', filters: {} }).success).toBe(false);
    expect(presetBodySchema.safeParse({ name: 'Daily', filters: { a: 'b' } }).success).toBe(true);
  });
});

describe('sortReportRows', () => {
  const columns: ReportColumn[] = [
    { key: 'name', titleKey: 'x', type: 'text' },
    { key: 'qty', titleKey: 'x', type: 'quantity' },
    { key: 'at', titleKey: 'x', type: 'datetime' },
  ];
  const rows = [
    { name: 'b10', qty: '10.500', at: '2026-03-02T08:00:00Z' },
    { name: 'b9', qty: '9.000', at: '2026-03-01T08:00:00Z' },
    { name: 'b2', qty: null, at: '2026-03-03T08:00:00Z' },
  ];
  it('compares quantities as exact decimals, not text', () => {
    expect(sortReportRows(rows, columns, 'qty', 'asc').map((r) => r.name)).toEqual(['b9', 'b10', 'b2']);
  });
  it('keeps empty values last in both directions', () => {
    expect(sortReportRows(rows, columns, 'qty', 'desc').map((r) => r.name)).toEqual(['b10', 'b9', 'b2']);
  });
  it('sorts text naturally and dates by time', () => {
    expect(sortReportRows(rows, columns, 'name', 'asc').map((r) => r.name)).toEqual(['b2', 'b9', 'b10']);
    expect(sortReportRows(rows, columns, 'at', 'desc').map((r) => r.name)).toEqual(['b2', 'b10', 'b9']);
  });
  it('returns the rows unchanged for an unknown column', () => {
    expect(sortReportRows(rows, columns, 'nope', 'asc')).toBe(rows);
  });
});
