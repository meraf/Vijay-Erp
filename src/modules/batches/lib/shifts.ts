import type { ShiftDef } from './types';

export const DEFAULT_SHIFTS: ShiftDef[] = [
  { key: 'A', names: { en: 'Day shift', hi: 'दिन की पाली', am: 'የቀን ፈረቃ', om: 'Jijjiirraa guyyaa' }, start: '00:00', end: '00:00' },
];

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
export const SHIFT_KEY = /^[A-Z0-9]{1,4}$/;
export const parseMinutes = (hhmm: string): number | null => {
  const m = TIME.exec(hhmm);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

/** Local calendar date (YYYY-MM-DD) and minute of day in a time zone. */
export function localParts(at: Date, timeZone: string): { date: string; minute: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(at).map((p) => [p.type, p.value]),
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, minute: Number(parts.hour) * 60 + Number(parts.minute) };
}
export const plantDate = (at: Date, timeZone: string): string => localParts(at, timeZone).date;

export function previousDay(date: string): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
}

/** [start, end) in minutes; end <= start means the shift runs past midnight; start === end means all day. */
function covers(shift: { start: number; end: number }, minute: number) {
  if (shift.start === shift.end) return true;
  return shift.start < shift.end ? minute >= shift.start && minute < shift.end : minute >= shift.start || minute < shift.end;
}

/**
 * The shift running at `at`, with the business date it belongs to: the part of a night shift after midnight
 * belongs to the day it started. null when no shift covers the time.
 */
export function resolveShift(shifts: readonly ShiftDef[], at: Date, timeZone: string): { key: string; businessDate: string } | null {
  const { date, minute } = localParts(at, timeZone);
  for (const shift of shifts) {
    const start = parseMinutes(shift.start);
    const end = parseMinutes(shift.end);
    if (start === null || end === null || !covers({ start, end }, minute)) continue;
    const afterMidnight = start > end && minute < end;
    return { key: shift.key, businessDate: afterMidnight ? previousDay(date) : date };
  }
  return null;
}

export type ShiftIssue = 'shift_key_invalid' | 'shift_key_duplicate' | 'shift_time_invalid' | 'shift_name_required' | 'shift_overlap' | 'shifts_required';
/** null when the definitions are usable: unique keys, valid times, no minute covered twice. */
export function validateShifts(shifts: readonly ShiftDef[]): ShiftIssue | null {
  if (shifts.length === 0) return 'shifts_required';
  const keys = new Set<string>();
  const used = new Uint8Array(1440);
  for (const shift of shifts) {
    if (!SHIFT_KEY.test(shift.key)) return 'shift_key_invalid';
    if (keys.has(shift.key)) return 'shift_key_duplicate';
    keys.add(shift.key);
    if (!shift.names.en?.trim()) return 'shift_name_required';
    const start = parseMinutes(shift.start);
    const end = parseMinutes(shift.end);
    if (start === null || end === null) return 'shift_time_invalid';
    for (let minute = 0; minute < 1440; minute++) {
      if (!covers({ start, end }, minute)) continue;
      if (used[minute]) return 'shift_overlap';
      used[minute] = 1;
    }
  }
  return null;
}
