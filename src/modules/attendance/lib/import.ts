// Pure punch-file parsing: a table of text cells (from CSV or Excel) to PIN, wall-clock time and direction.
export interface ImportedPunch { line: number; pin: string; date: string; time: string; direction: 'in' | 'out' | 'auto' }
export interface ImportError { line: number; code: 'import_pin' | 'import_time' | 'import_direction' }
export const MAX_IMPORT_ROWS = 5000;

const HEADERS = {
  pin: ['pin', 'devicepin', 'userid', 'userno', 'enrollno', 'enrollnumber', 'employeepin', 'acno'],
  stamp: ['datetime', 'timestamp', 'punchtime', 'punchedat'],
  date: ['date'],
  time: ['time'],
  direction: ['direction', 'status', 'inout', 'state'],
};
const DIRECTIONS: Record<string, ImportedPunch['direction']> = {
  '': 'auto', auto: 'auto', in: 'in', i: 'in', '0': 'in', checkin: 'in', out: 'out', o: 'out', '1': 'out', checkout: 'out',
};
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** `YYYY-MM-DD HH:mm[:ss]` or day-first `DD/MM/YYYY HH:mm[:ss]`, as plant wall-clock time. */
export function parseStamp(value: string): { date: string; time: string } | null {
  const m = /^\s*(?:(\d{4})-(\d{1,2})-(\d{1,2})|(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}))[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*$/.exec(value);
  if (!m) return null;
  const [y, mo, d] = m[1] ? [+m[1], +m[2]!, +m[3]!] : [+m[6]!, +m[5]!, +m[4]!];
  const [h, mi, s] = [+m[7]!, +m[8]!, +(m[9] ?? 0)];
  const check = new Date(Date.UTC(y, mo - 1, d));
  if (check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d || h > 23 || mi > 59 || s > 59) return null;
  const p = (n: number) => String(n).padStart(2, '0');
  return { date: `${y}-${p(mo)}-${p(d)}`, time: `${p(h)}:${p(mi)}:${p(s)}` };
}

/** Returns null when the header row has no PIN or time column. */
export function parseImportTable(table: string[][]): { punches: ImportedPunch[]; errors: ImportError[] } | null {
  const header = (table[0] ?? []).map(norm);
  const col = (names: string[]) => header.findIndex((h) => names.includes(h));
  const pin = col(HEADERS.pin);
  const stamp = col(HEADERS.stamp);
  const date = col(HEADERS.date);
  const time = col(HEADERS.time);
  const dir = col(HEADERS.direction);
  if (pin < 0 || (stamp < 0 && (date < 0 || time < 0))) return null;
  const punches: ImportedPunch[] = [];
  const errors: ImportError[] = [];
  table.slice(1).forEach((row, i) => {
    const line = i + 2;
    const cell = (n: number) => (n < 0 ? '' : (row[n] ?? '').trim());
    if (row.every((c) => !c?.trim())) return;
    const at = parseStamp(stamp >= 0 ? cell(stamp) : `${cell(date).split(' ')[0]} ${cell(time).split(' ').at(-1)}`);
    const direction = DIRECTIONS[norm(cell(dir))];
    if (!/^[A-Za-z0-9]{1,20}$/.test(cell(pin))) errors.push({ line, code: 'import_pin' });
    else if (!at) errors.push({ line, code: 'import_time' });
    else if (!direction) errors.push({ line, code: 'import_direction' });
    else punches.push({ line, pin: cell(pin), ...at, direction });
  });
  return { punches, errors };
}
