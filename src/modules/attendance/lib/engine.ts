// Pure attendance engine. All times are epoch ms; the caller resolves plant-timezone shift windows,
// so night shifts crossing midnight need no special case here.
export interface Punch {
  id: string; at: number; direction: 'in' | 'out' | 'auto';
  approval: 'pending' | 'approved' | 'rejected' | 'auto_approved'; correctsId?: string | null;
}
export interface Rules { duplicateMinutes: number; roundingMinutes: number; minSessionMinutes: number; overtimeThresholdMinutes: number; deductBreak?: boolean }
export interface DayInput {
  punches: Punch[]; // already assigned to this work date
  shift: { start: number; end: number; breakMinutes: number; graceMinutes: number } | null;
  dayKind: 'work' | 'holiday' | 'weekly_off' | 'leave';
  nightWindows: [number, number][];
  rules: Rules;
}
export type Flag = 'duplicate_punch' | 'missing_in' | 'missing_out' | 'pending_approval' | 'short_session';
const MIN = 60_000;
const mins = (a: number, b: number) => Math.max(0, Math.floor((b - a) / MIN));

export function computeDay({ punches, shift, dayKind, nightWindows, rules }: DayInput) {
  const flags = new Set<Flag>();
  if (punches.some((p) => p.approval === 'pending')) flags.add('pending_approval');
  const counted = punches.filter((p) => p.approval === 'approved' || p.approval === 'auto_approved');
  // Only an approved correction supersedes its original; both stay in the ledger.
  const superseded = new Set(counted.map((p) => p.correctsId));
  const step = rules.roundingMinutes * MIN;
  const effective: Punch[] = [];
  for (const p of counted.filter((x) => !superseded.has(x.id)).sort((a, b) => a.at - b.at || a.id.localeCompare(b.id))) {
    const prev = effective.at(-1);
    const sameWay = prev && (p.direction === 'auto' || prev.direction === 'auto' || p.direction === prev.direction);
    if (prev && sameWay && p.at - prev.at <= rules.duplicateMinutes * MIN) flags.add('duplicate_punch');
    else effective.push(p);
  }
  const round = (t: number) => (step > 0 ? Math.round(t / step) * step : t);
  const sessions: [number, number][] = [];
  let open: number | null = null;
  let firstIn: number | null = null;
  let lastOut: number | null = null;
  for (const p of effective) {
    const dir = p.direction === 'auto' ? (open === null ? 'in' : 'out') : p.direction;
    const at = round(p.at);
    if (dir === 'in') {
      if (open !== null) flags.add('missing_out');
      open = at;
      firstIn ??= at;
    } else {
      lastOut = at;
      if (open === null) flags.add('missing_in');
      else if (mins(open, at) < rules.minSessionMinutes) flags.add('short_session');
      else sessions.push([open, at]);
      open = null;
    }
  }
  if (open !== null) flags.add('missing_out');

  const gross = sessions.reduce((n, [a, b]) => n + mins(a, b), 0);
  const gaps = sessions.slice(1).reduce((n, [a], i) => n + mins(sessions[i]![1], a), 0);
  // Deduct only the part of the break not already punched out, and only on days longer than the break.
  const deduct = rules.deductBreak !== false;
  const brk = shift && deduct && gross > shift.breakMinutes ? Math.max(0, shift.breakMinutes - gaps) : 0;
  const worked = gross - brk;
  const night = sessions.reduce(
    (n, [a, b]) => n + nightWindows.reduce((m, [s, e]) => m + mins(Math.max(a, s), Math.min(b, e)), 0), 0);
  const scheduled = shift ? mins(shift.start, shift.end) - (deduct ? shift.breakMinutes : 0) : null;
  const excess = dayKind !== 'work' ? worked : scheduled === null ? 0 : Math.max(0, worked - scheduled);
  const overtime = dayKind !== 'work' || excess >= rules.overtimeThresholdMinutes ? excess : 0;
  const incomplete = flags.has('missing_in') || flags.has('missing_out');
  const status = incomplete ? 'incomplete' as const
    : sessions.length ? 'present' as const
    : dayKind === 'work' ? 'absent' as const : dayKind;
  const grace = (shift?.graceMinutes ?? 0) * MIN;
  const late = dayKind === 'work' && !!shift && firstIn !== null && firstIn > shift.start + grace;
  const early = dayKind === 'work' && !!shift && lastOut !== null && lastOut < shift.end - grace;
  return {
    firstIn, lastOut, status,
    workedMinutes: worked,
    regularMinutes: worked - overtime,
    overtimeMinutes: overtime,
    nightMinutes: Math.min(night, worked),
    late, early,
    lateMinutes: late ? mins(shift!.start, firstIn!) : 0,
    earlyMinutes: early ? mins(lastOut!, shift!.end) : 0,
    flags: [...flags].sort(),
    verified: !incomplete && !flags.has('pending_approval'),
  };
}
