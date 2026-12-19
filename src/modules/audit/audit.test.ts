import { describe, expect, it } from 'vitest';
import { auditCsvHeader, auditCsvLine, csvCell } from './lib/audit-csv';
import { auditListQuery, escapeLike, nextCursor, rangeBounds, redactSecrets } from './lib/audit-query';
import { dayRangeToIso } from './lib/audit-range';
import { diffJson, formatValue, leafName, stableStringify } from './lib/diff';
import { filterQuery, emptyFilters, exportUrl } from './components/audit-client';

describe('audit query', () => {
  it('treats empty text as no filter and applies page defaults', () => {
    const q = auditListQuery.parse({ q: '', user: '', from: '', limit: '' });
    expect(q.q).toBeUndefined();
    expect(q.user).toBeUndefined();
    expect(q.limit).toBe(50);
  });
  it('rejects bad cursors, users and limits', () => {
    expect(auditListQuery.safeParse({ cursor: '12; DROP' }).success).toBe(false);
    expect(auditListQuery.safeParse({ user: 'not-a-uuid' }).success).toBe(false);
    expect(auditListQuery.safeParse({ limit: '500' }).success).toBe(false);
    expect(auditListQuery.safeParse({ cursor: '123456', limit: '25' }).success).toBe(true);
  });
  it('accepts days and instants only', () => {
    expect(auditListQuery.safeParse({ from: '2026-12-01', to: '2026-12-19T10:00:00.000Z' }).success).toBe(true);
    expect(auditListQuery.safeParse({ from: '2026-13-45' }).success).toBe(false);
    expect(auditListQuery.safeParse({ from: 'yesterday' }).success).toBe(false);
  });
  it('turns days into an inclusive start and exclusive end', () => {
    expect(rangeBounds('2026-12-01', '2026-12-01')).toEqual({ from: '2026-12-01T00:00:00.000Z', to: '2026-12-02T00:00:00.000Z' });
    expect(rangeBounds(undefined, '2026-12-31T21:00:00Z')).toEqual({ from: null, to: '2026-12-31T21:00:00.000Z' });
  });
  it('escapes LIKE wildcards', () => expect(escapeLike('50%_off\\')).toBe('50\\%\\_off\\\\'));
  it('gives a next cursor only for a full page', () => {
    const rows = [{ seq: '9' }, { seq: '8' }];
    expect(nextCursor(rows, 2)).toBe('8');
    expect(nextCursor(rows, 3)).toBeNull();
    expect(nextCursor([], 2)).toBeNull();
  });
  it('hides secret-looking keys at any depth', () => {
    expect(redactSecrets({ a: 1, passwordHash: 'x', n: { apiKey: 'k', list: [{ token: 't', ok: 2 }] } })).toEqual({ a: 1, passwordHash: '[hidden]', n: { apiKey: '[hidden]', list: [{ token: '[hidden]', ok: 2 }] } });
  });
});

describe('audit day range', () => {
  it('uses the plant time zone for the start and end of the day', () => {
    expect(dayRangeToIso('2026-12-19', '2026-12-19', 'Africa/Addis_Ababa')).toEqual({ from: '2026-12-18T21:00:00.000Z', to: '2026-12-19T21:00:00.000Z' });
    expect(dayRangeToIso(null, null, 'UTC')).toEqual({});
  });
});

describe('audit csv', () => {
  it('quotes commas, quotes and line breaks', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('x\ny')).toBe('"x\ny"');
    expect(csvCell(null)).toBe('');
    expect(csvCell({ a: 1 })).toBe('"{""a"":1}"');
  });
  it('neutralises spreadsheet formulas', () => {
    expect(csvCell('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csvCell('@cmd')).toBe("'@cmd");
  });
  it('writes one line per record in header order', () => {
    const line = auditCsvLine({ seq: '1', at: '2026-12-19T00:00:00.000Z', actorLabel: 'Abebe', action: 'user.update', entityType: 'user', entityId: 'u1', reason: null, ip: null, summary: null, before: { a: 1 }, after: { a: 2 }, rowHash: 'h' });
    expect(line.endsWith('\r\n')).toBe(true);
    expect(line.split(',').length).toBeGreaterThanOrEqual(auditCsvHeader().trim().split(',').length);
    expect(line.startsWith('1,2026-12-19T00:00:00.000Z,Abebe,user.update,user,u1,')).toBe(true);
  });
});

describe('json diff', () => {
  it('lists changed, added and removed fields with dotted paths', () => {
    const d = diffJson({ name: 'A', profile: { email: 'a@x.com', phone: '1' }, roles: ['x'] }, { name: 'B', profile: { email: 'a@x.com', city: 'Addis' }, roles: ['x', 'y'] });
    expect(d).toEqual([
      { path: 'name', kind: 'changed', before: 'A', after: 'B' },
      { path: 'profile.city', kind: 'added', after: 'Addis' },
      { path: 'profile.phone', kind: 'removed', before: '1' },
      { path: 'roles', kind: 'changed', before: ['x'], after: ['x', 'y'] },
    ]);
  });
  it('ignores key order and equal values', () => expect(diffJson({ a: 1, b: { c: 2, d: 3 } }, { b: { d: 3, c: 2 }, a: 1 })).toEqual([]));
  it('shows a one-sided row as all added or all removed', () => {
    expect(diffJson(null, { a: 1, b: null })).toEqual([{ path: 'a', kind: 'added', after: 1 }]);
    expect(diffJson({ a: 1 }, null)).toEqual([{ path: 'a', kind: 'removed', before: 1 }]);
    expect(diffJson(null, null)).toEqual([]);
  });
  it('compares lists of objects by index', () => {
    expect(diffJson({ l: [{ q: '1.000' }] }, { l: [{ q: '2.000' }] })).toEqual([{ path: 'l[0].q', kind: 'changed', before: '1.000', after: '2.000' }]);
  });
  it('names and formats values', () => {
    expect(leafName('profile.fullName')).toBe('fullName');
    expect(leafName('l[0].q')).toBe('q');
    expect(formatValue(null)).toBe('');
    expect(formatValue(true)).toBe('true');
    expect(formatValue({ a: 1 })).toBe('{"a":1}');
    expect(stableStringify({ b: 1, a: [2] })).toBe('{"a":[2],"b":1}');
  });
});

describe('audit screen requests', () => {
  it('leaves out "all" and blank filters', () => {
    expect(filterQuery(emptyFilters, {})).toEqual({});
    expect(filterQuery({ ...emptyFilters, q: ' pump ', user: 'u1', entityId: ' 7 ' }, { from: '2026-12-01T00:00:00.000Z' })).toEqual({ q: 'pump', user: 'u1', entityId: '7', from: '2026-12-01T00:00:00.000Z' });
  });
  it('builds the export link from the same filters', () => {
    expect(exportUrl({})).toBe('/api/audit/export');
    expect(exportUrl({ q: 'a b' })).toBe('/api/audit/export?q=a+b');
  });
});
