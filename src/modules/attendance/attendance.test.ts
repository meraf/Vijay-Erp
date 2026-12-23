import { describe, expect, it } from 'vitest';
import { computeDay, type DayInput } from './lib/engine';
import { parseImportTable, parseStamp } from './lib/import';
import { ATTENDANCE_DEFAULTS } from './lib/rules';
import { classifyDay, nearestTime, shiftSpan, workWindows, zonedEpoch } from './lib/windows';
import { settings } from './settings';

const zone = 'Africa/Addis_Ababa'; // UTC+3
const at = (date: string, time: string) => zonedEpoch(date, time, zone);

describe('plant time', () => {
  it('converts wall-clock time to UTC', () => {
    expect(at('2026-03-10', '06:00')).toBe(Date.UTC(2026, 2, 10, 3));
    expect(zonedEpoch('2026-03-10', '06:00', 'Asia/Kolkata')).toBe(Date.UTC(2026, 2, 10, 0, 30));
  });
  it('rolls a night shift into the next day', () => {
    expect(shiftSpan('2026-03-10', { start: '22:00', end: '06:00' }, zone)).toEqual({ start: at('2026-03-10', '22:00'), end: at('2026-03-11', '06:00') });
    expect(nearestTime('2026-03-10', '05:50', at('2026-03-11', '06:00'), zone)).toBe(at('2026-03-11', '05:50'));
  });
  it('keeps a night shift punch-out on its own work date, also before a day shift', () => {
    const night = { start: '22:00', end: '06:00' };
    const day = { start: '14:00', end: '22:00' };
    const [a, b] = workWindows(['2026-03-10', '2026-03-11'], (d) => (d <= '2026-03-10' ? night : day), zone);
    expect(a!.to).toBe(b!.from);
    expect(at('2026-03-11', '06:05')).toBeLessThan(a!.to);
    expect(at('2026-03-11', '13:50')).toBeGreaterThanOrEqual(b!.from);
  });
  it('classifies days: holiday, then weekly off, then leave', () => {
    const ctx = { holidays: new Set(['2026-03-08']), weeklyOff: [0], leave: new Set(['2026-03-08', '2026-03-09', '2026-03-15']) };
    expect(['2026-03-08', '2026-03-15', '2026-03-09', '2026-03-10'].map((d) => classifyDay(d, ctx))).toEqual(['holiday', 'weekly_off', 'leave', 'work']);
  });
});

describe('computeDay extensions', () => {
  const t = (h: number, m = 0) => Date.UTC(2026, 0, 1, h, m);
  const run = (from: number, to: number, deductBreak?: boolean) => computeDay({
    punches: [{ id: 'a', at: from, direction: 'in', approval: 'approved' }, { id: 'b', at: to, direction: 'out', approval: 'approved' }],
    shift: { start: t(6), end: t(14), breakMinutes: 30, graceMinutes: 10 }, dayKind: 'work', nightWindows: [],
    rules: { duplicateMinutes: 2, roundingMinutes: 0, minSessionMinutes: 5, overtimeThresholdMinutes: 30, deductBreak },
  } satisfies DayInput);
  it('measures lateness and early leaving beyond grace', () => {
    expect(run(t(6, 10), t(14))).toMatchObject({ late: false, lateMinutes: 0 });
    expect(run(t(6, 25), t(13, 30))).toMatchObject({ late: true, lateMinutes: 25, early: true, earlyMinutes: 30 });
  });
  it('can keep the break paid without creating overtime', () => {
    expect(run(t(6), t(14))).toMatchObject({ workedMinutes: 450, overtimeMinutes: 0 });
    expect(run(t(6), t(14), false)).toMatchObject({ workedMinutes: 480, overtimeMinutes: 0 });
  });
});

describe('punch import parsing', () => {
  it('reads both date orders and rejects impossible dates', () => {
    expect(parseStamp('2026-03-10 6:05')).toEqual({ date: '2026-03-10', time: '06:05:00' });
    expect(parseStamp('10/03/2026 18:05:09')).toEqual({ date: '2026-03-10', time: '18:05:09' });
    expect(parseStamp('31/02/2026 10:00')).toBeNull();
  });
  it('maps columns and reports bad rows by line', () => {
    const r = parseImportTable([['User ID', 'Date', 'Time', 'In/Out'], ['7', '2026-03-10', '06:00', 'I'], ['', '2026-03-10', '06:00', ''], ['8', 'x', '06:00', '']]);
    expect(r?.punches).toEqual([{ line: 2, pin: '7', date: '2026-03-10', time: '06:00:00', direction: 'in' }]);
    expect(r?.errors).toEqual([{ line: 3, code: 'import_pin' }, { line: 4, code: 'import_time' }]);
    expect(parseImportTable([['name'], ['x']])).toBeNull();
  });
});

describe('settings', () => {
  it('registers every key with a default that passes its own schema', () => {
    expect(settings.map((s) => s.key).sort()).toEqual(Object.keys(ATTENDANCE_DEFAULTS).sort());
    for (const s of settings) expect(s.schema.safeParse(s.default).success).toBe(true);
  });
});
