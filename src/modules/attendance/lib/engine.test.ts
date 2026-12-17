import { describe, expect, it } from 'vitest';
import { computeDay, type DayInput, type Punch } from './engine';

const t = (day: number, h: number, m = 0) => Date.UTC(2026, 0, day, h, m);
const p = (id: string, at: number, extra: Partial<Punch> = {}): Punch => ({ id, at, direction: 'auto', approval: 'approved', ...extra });
const day = (punches: Punch[], extra: Partial<DayInput> = {}) => computeDay({
  punches, dayKind: 'work', nightWindows: [],
  shift: { start: t(1, 22), end: t(2, 6), breakMinutes: 30, graceMinutes: 10 },
  rules: { duplicateMinutes: 2, roundingMinutes: 0, minSessionMinutes: 5, overtimeThresholdMinutes: 30 }, ...extra,
});

describe('computeDay', () => {
  it('handles a night shift with a duplicate punch', () => {
    const r = day([p('a', t(1, 22)), p('b', t(1, 22, 1)), p('c', t(2, 6))], { nightWindows: [[t(1, 22), t(2, 6)]] });
    expect(r).toMatchObject({ workedMinutes: 450, nightMinutes: 450, status: 'present', verified: true, flags: ['duplicate_punch'] });
  });
  it('rounds punches', () => {
    const r = day([p('a', t(1, 22, 7)), p('b', t(2, 5, 53))], { rules: { duplicateMinutes: 2, roundingMinutes: 15, minSessionMinutes: 5, overtimeThresholdMinutes: 30 } });
    expect([r.firstIn, r.lastOut]).toEqual([t(1, 22), t(2, 6)]);
  });
  it('never verifies a missing or pending punch', () => {
    expect(day([p('a', t(1, 22))])).toMatchObject({ status: 'incomplete', verified: false });
    expect(day([p('a', t(1, 22), { approval: 'pending' })])).toMatchObject({ workedMinutes: 0, verified: false });
  });
  it('applies a correction only once approved', () => {
    const base = [p('a', t(1, 23)), p('c', t(2, 6))];
    expect(day([...base, p('b', t(1, 22), { correctsId: 'a' })]).firstIn).toBe(t(1, 22));
    expect(day([...base, p('b', t(1, 22), { correctsId: 'a', approval: 'pending' })]).firstIn).toBe(t(1, 23));
  });
  it('counts holiday work as overtime', () => {
    expect(day([p('a', t(1, 22)), p('b', t(2, 2))], { dayKind: 'holiday' })).toMatchObject({ overtimeMinutes: 210, regularMinutes: 0 });
    expect(day([], { dayKind: 'holiday' }).status).toBe('holiday');
  });
});
