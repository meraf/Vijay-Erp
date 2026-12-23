// Pure plant-timezone date logic: shift spans, night windows, work-date boundaries, day classification.
import { localParts } from '@/modules/batches/lib/shifts';

export const HOUR = 3_600_000;
export interface ShiftTimes { start: string; end: string } // HH:MM[:SS]

export const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 24 * HOUR).toISOString().slice(0, 10);
export function dateRange(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Epoch ms of a wall-clock time in a time zone (second pass settles DST edges). */
export function zonedEpoch(date: string, time: string, timeZone: string): number {
  const wall = Date.parse(`${date}T${time.length === 5 ? `${time}:00` : time}Z`);
  const offset = (at: number) => {
    const p = localParts(new Date(at), timeZone);
    return Date.parse(`${p.date}T00:00:00Z`) + p.minute * 60_000 - (at - (((at % 60_000) + 60_000) % 60_000));
  };
  return wall - offset(wall - offset(wall));
}

/** A shift that ends at or before its start runs into the next day. */
export function shiftSpan(date: string, shift: ShiftTimes, timeZone: string) {
  const crosses = shift.end.slice(0, 5) <= shift.start.slice(0, 5);
  return { start: zonedEpoch(date, shift.start, timeZone), end: zonedEpoch(crosses ? addDays(date, 1) : date, shift.end, timeZone) };
}

export function nightWindows(date: string, from: string, to: string, timeZone: string): [number, number][] {
  if (from === to) return [];
  return [-1, 0, 1].map((n) => {
    const s = shiftSpan(addDays(date, n), { start: from, end: to }, timeZone);
    return [s.start, s.end] as [number, number];
  });
}

/** Contiguous, non-overlapping punch windows: the boundary between two dates falls in the rest gap between their shifts. */
export function workWindows(dates: string[], shiftOn: (date: string) => ShiftTimes | null, timeZone: string) {
  const boundary = (date: string) => {
    const prevDate = addDays(date, -1);
    const prev = shiftOn(prevDate);
    const cur = shiftOn(date);
    const midnight = zonedEpoch(date, '00:00', timeZone);
    const prevEnd = prev ? shiftSpan(prevDate, prev, timeZone).end : null;
    const start = cur ? shiftSpan(date, cur, timeZone).start : null;
    if (prevEnd !== null && start !== null) return start > prevEnd ? (prevEnd + start) / 2 : prevEnd + HOUR;
    if (prevEnd !== null) return Math.max(midnight, prevEnd + 4 * HOUR);
    if (start !== null) return Math.min(midnight, start - 4 * HOUR);
    return midnight;
  };
  return dates.map((date) => ({ date, from: boundary(date), to: boundary(addDays(date, 1)) }));
}

/** The occurrence of a clock time (day before, same day, day after) nearest to a reference instant. */
export function nearestTime(date: string, time: string, reference: number, timeZone: string): number {
  return [-1, 0, 1].map((n) => zonedEpoch(addDays(date, n), time, timeZone))
    .reduce((best, t) => (Math.abs(t - reference) < Math.abs(best - reference) ? t : best));
}

export type DayKind = 'work' | 'holiday' | 'weekly_off' | 'leave';
/** Precedence: holiday, weekly off (0 = Sunday), approved leave, work. */
export function classifyDay(date: string, c: { holidays: ReadonlySet<string>; weeklyOff: readonly number[]; leave: ReadonlySet<string> }): DayKind {
  if (c.holidays.has(date)) return 'holiday';
  if (c.weeklyOff.includes(new Date(`${date}T00:00:00Z`).getUTCDay())) return 'weekly_off';
  return c.leave.has(date) ? 'leave' : 'work';
}
