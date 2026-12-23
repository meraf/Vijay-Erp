// Pure grid logic of a shift sheet, shared by the screen and its test.
export type Exception = '' | 'absent' | 'leave' | 'late' | 'overtime';
export interface GridLine { employeeId: string; label: string; exception: Exception; inTime: string; outTime: string; note: string }

export const isAway = (e: Exception) => e === 'absent' || e === 'leave';

export function toPayload(lines: readonly GridLine[]) {
  return lines.map((l) => ({
    employeeId: l.employeeId,
    exception: l.exception || null,
    inTime: isAway(l.exception) ? null : l.inTime || null,
    outTime: isAway(l.exception) ? null : l.outTime || null,
    note: l.note.trim() || null,
  }));
}

/** Sets one time for everyone who is at work. */
export const applyToAll = (lines: readonly GridLine[], field: 'inTime' | 'outTime', time: string): GridLine[] =>
  lines.map((l) => (isAway(l.exception) ? l : { ...l, [field]: time }));
