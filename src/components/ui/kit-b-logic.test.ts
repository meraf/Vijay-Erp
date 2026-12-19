import { describe, expect, it } from 'vitest';
import { isoToLocalInput, localInputToIso, todayInZone } from './datetime-logic';
import { formatBytes, matchesAccept, validateFiles } from './file-logic';
import { compareValues, csvCell, nextSort, pageRange, pageWindow, paginate, sortRows, toCsv } from './table-logic';
import { clampOffset, clampScale, wrapIndex, zoomAround } from './viewer-logic';

describe('table logic', () => {
  it('cycles sort none -> asc -> desc -> none and restarts on another column', () => {
    expect(nextSort(null, 'a')).toEqual({ id: 'a', dir: 'asc' });
    expect(nextSort({ id: 'a', dir: 'asc' }, 'a')).toEqual({ id: 'a', dir: 'desc' });
    expect(nextSort({ id: 'a', dir: 'desc' }, 'a')).toBeNull();
    expect(nextSort({ id: 'a', dir: 'desc' }, 'b')).toEqual({ id: 'b', dir: 'asc' });
  });
  it('keeps empty values last in both directions and sorts stably', () => {
    const rows = [{ v: null, i: 1 }, { v: 2, i: 2 }, { v: 1, i: 3 }, { v: 2, i: 4 }];
    expect(sortRows(rows, (r) => r.v, 'asc', undefined).map((r) => r.i)).toEqual([3, 2, 4, 1]);
    expect(sortRows(rows, (r) => r.v, 'desc', undefined).map((r) => r.i)).toEqual([2, 4, 3, 1]);
  });
  it('sorts decimal strings numerically and text with natural order', () => {
    expect(['10.250', '9.000', '100.5'].sort((a, b) => compareValues(a, b, 'decimal', 'asc'))).toEqual(['9.000', '10.250', '100.5']);
    expect(['T10', 't2', 'T1'].sort((a, b) => compareValues(a, b, 'text', 'asc'))).toEqual(['T1', 't2', 'T10']);
  });
  it('pages and reports the visible range', () => {
    expect(paginate([1, 2, 3, 4, 5], 3, 2)).toEqual([5]);
    expect(paginate([1, 2, 3, 4, 5], 99, 2)).toEqual([5]);
    expect(pageRange(2, 25, 60)).toEqual({ from: 26, to: 50 });
    expect(pageRange(1, 25, 0)).toEqual({ from: 0, to: 0 });
  });
  it('builds a page window with gaps', () => {
    expect(pageWindow(1, 5)).toEqual([1, 2, 3, 4, 5]);
    expect(pageWindow(1, 20)).toEqual([1, 2, 3, 4, 5, 'gap', 20]);
    expect(pageWindow(10, 20)).toEqual([1, 'gap', 9, 10, 11, 'gap', 20]);
    expect(pageWindow(20, 20)).toEqual([1, 'gap', 16, 17, 18, 19, 20]);
  });
  it('writes safe CSV', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csvCell('-12.500')).toBe('-12.500');
    expect(csvCell(-3)).toBe('-3');
    expect(csvCell(null)).toBe('');
    expect(csvCell(new Date('2026-12-19T06:30:00Z'))).toBe('2026-12-19T06:30:00.000Z');
    expect(toCsv(['A', 'B'], [[1, 'x'], [true, null]])).toBe('A,B\r\n1,x\r\ntrue,');
  });
});

describe('date and time logic', () => {
  it('converts between UTC and a fixed-offset zone', () => {
    expect(isoToLocalInput('2026-12-19T22:15:00.000Z', 'Africa/Addis_Ababa')).toBe('2026-12-20T01:15');
    expect(localInputToIso('2026-12-20T01:15', 'Africa/Addis_Ababa')).toBe('2026-12-19T22:15:00.000Z');
    expect(localInputToIso('2026-12-20T05:30', 'Asia/Kolkata')).toBe('2026-12-20T00:00:00.000Z');
  });
  it('handles daylight saving zones both ways', () => {
    expect(localInputToIso('2026-07-01T12:00', 'America/New_York')).toBe('2026-07-01T16:00:00.000Z');
    expect(localInputToIso('2026-12-19T12:00', 'America/New_York')).toBe('2026-12-19T17:00:00.000Z');
    expect(isoToLocalInput('2026-07-01T16:00:00.000Z', 'America/New_York')).toBe('2026-07-01T12:00');
  });
  it('rejects impossible and malformed input', () => {
    expect(localInputToIso('2026-02-30T10:00', 'UTC')).toBeNull();
    expect(localInputToIso('2026-12-19 10:00', 'UTC')).toBeNull();
    expect(isoToLocalInput('not a date', 'UTC')).toBe('');
    expect(isoToLocalInput(null, 'UTC')).toBe('');
  });
  it('finds today in the zone', () => {
    expect(todayInZone('Africa/Addis_Ababa', new Date('2026-12-19T22:30:00Z'))).toBe('2026-12-20');
    expect(todayInZone('UTC', new Date('2026-12-19T22:30:00Z'))).toBe('2026-12-19');
  });
});

describe('file logic', () => {
  const file = (name: string, type: string, size: number) => new File([new Uint8Array(size)], name, { type });
  it('matches extensions, exact types and wildcards', () => {
    expect(matchesAccept({ name: 'a.PDF', type: '' }, ['.pdf'])).toBe(true);
    expect(matchesAccept({ name: 'a.png', type: 'image/png' }, ['image/*'])).toBe(true);
    expect(matchesAccept({ name: 'a.gif', type: 'image/gif' }, ['image/jpeg'])).toBe(false);
    expect(matchesAccept({ name: 'a.txt', type: 'text/plain' }, undefined)).toBe(true);
  });
  it('splits accepted and rejected files with a reason', () => {
    const r = validateFiles([file('a.jpg', 'image/jpeg', 100), file('b.jpg', 'image/jpeg', 5000), file('c.txt', 'text/plain', 10), file('d.jpg', 'image/jpeg', 100)], {
      accept: ['image/jpeg'],
      maxSizeBytes: 1000,
      maxFiles: 1,
    });
    expect(r.accepted.map((f) => f.name)).toEqual(['a.jpg']);
    expect(r.rejected.map((x) => [x.file.name, x.code])).toEqual([['b.jpg', 'tooLarge'], ['c.txt', 'wrongType'], ['d.jpg', 'tooMany']]);
  });
  it('counts files already held against the limit', () => {
    const r = validateFiles([file('a.jpg', 'image/jpeg', 1)], { maxFiles: 4, existing: 4 });
    expect(r.rejected[0]?.code).toBe('tooMany');
  });
  it('formats sizes', () => {
    expect(formatBytes(500)).toBe('500 B');
    expect(formatBytes(3_500_000)).toBe('3.3 MB');
    expect(formatBytes(1024 * 1024 * 20)).toBe('20 MB');
  });
});

describe('viewer logic', () => {
  const frame = { width: 400, height: 300 };
  it('clamps scale and offset', () => {
    expect(clampScale(0.2)).toBe(1);
    expect(clampScale(50)).toBe(8);
    expect(clampOffset({ x: 999, y: -999 }, 2, frame)).toEqual({ x: 200, y: -150 });
    expect(clampOffset({ x: 50, y: 50 }, 1, frame)).toEqual({ x: 0, y: 0 });
  });
  it('keeps the point under the finger fixed while zooming', () => {
    const r = zoomAround(1, { x: 0, y: 0 }, 2, { x: 100, y: 0 }, frame);
    expect(r.scale).toBe(2);
    expect(r.offset).toEqual({ x: -100, y: 0 });
    expect(zoomAround(2, { x: -100, y: 0 }, 1, { x: 0, y: 0 }, frame).offset).toEqual({ x: 0, y: 0 });
  });
  it('wraps the picture index', () => {
    expect(wrapIndex(-1, 4)).toBe(3);
    expect(wrapIndex(4, 4)).toBe(0);
    expect(wrapIndex(2, 0)).toBe(0);
  });
});
