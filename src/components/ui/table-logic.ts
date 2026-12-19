import { dec } from '@/lib/decimal';

export type SortDir = 'asc' | 'desc';
export interface SortState {
  id: string;
  dir: SortDir;
}
export type SortType = 'text' | 'number' | 'decimal' | 'date' | 'boolean';
export type CellValue = string | number | boolean | Date | null | undefined;

/** none -> ascending -> descending -> none, per column. A different column starts ascending. */
export function nextSort(current: SortState | null, id: string): SortState | null {
  if (!current || current.id !== id) return { id, dir: 'asc' };
  return current.dir === 'asc' ? { id, dir: 'desc' } : null;
}

export function inferSortType(values: readonly CellValue[]): SortType {
  const first = values.find((v) => v !== null && v !== undefined && v !== '');
  if (typeof first === 'number') return 'number';
  if (typeof first === 'boolean') return 'boolean';
  if (first instanceof Date) return 'date';
  return 'text';
}

const isEmpty = (v: CellValue) => v === null || v === undefined || v === '';

function compareNonEmpty(a: CellValue, b: CellValue, type: SortType, collator: Intl.Collator): number {
  switch (type) {
    case 'number':
      return Number(a) - Number(b);
    case 'decimal':
      try {
        return dec(String(a)).cmp(dec(String(b)));
      } catch {
        return collator.compare(String(a), String(b));
      }
    case 'date': {
      const x = a instanceof Date ? a.getTime() : Date.parse(String(a));
      const y = b instanceof Date ? b.getTime() : Date.parse(String(b));
      return x - y;
    }
    case 'boolean':
      return Number(Boolean(a)) - Number(Boolean(b));
    default:
      return collator.compare(String(a), String(b));
  }
}

/** Empty values always sort last, whatever the direction. */
export function compareValues(a: CellValue, b: CellValue, type: SortType, dir: SortDir, locale = 'en'): number {
  const ea = isEmpty(a);
  const eb = isEmpty(b);
  if (ea || eb) return ea && eb ? 0 : ea ? 1 : -1;
  const collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' });
  const result = compareNonEmpty(a, b, type, collator);
  return dir === 'asc' ? result : -result;
}

/** Stable sort that returns a new array. */
export function sortRows<T>(rows: readonly T[], get: (row: T) => CellValue, dir: SortDir, type: SortType | undefined, locale = 'en'): T[] {
  const resolved = type ?? inferSortType(rows.map(get));
  const collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' });
  return rows
    .map((row, index) => ({ row, index, value: get(row) }))
    .sort((x, y) => {
      const ex = isEmpty(x.value);
      const ey = isEmpty(y.value);
      let c: number;
      if (ex || ey) c = ex && ey ? 0 : ex ? 1 : -1;
      else {
        c = compareNonEmpty(x.value, y.value, resolved, collator);
        if (dir === 'desc') c = -c;
      }
      return c || x.index - y.index;
    })
    .map((x) => x.row);
}

export const pageCount = (total: number, pageSize: number) => Math.max(1, Math.ceil(Math.max(0, total) / Math.max(1, pageSize)));
export const clampPage = (page: number, total: number, pageSize: number) => Math.min(Math.max(1, Math.trunc(page) || 1), pageCount(total, pageSize));
export function paginate<T>(rows: readonly T[], page: number, pageSize: number): T[] {
  const p = clampPage(page, rows.length, pageSize);
  return rows.slice((p - 1) * pageSize, p * pageSize);
}
/** 1-based inclusive range shown on a page, or zeros when empty. */
export function pageRange(page: number, pageSize: number, total: number) {
  if (total <= 0) return { from: 0, to: 0 };
  const p = clampPage(page, total, pageSize);
  return { from: (p - 1) * pageSize + 1, to: Math.min(total, p * pageSize) };
}

/** Page numbers to show, with 'gap' where pages are skipped: 1 ... 4 5 [6] 7 8 ... 20. */
export function pageWindow(page: number, pages: number, siblings = 1): Array<number | 'gap'> {
  const slots = siblings * 2 + 5;
  if (pages <= slots) return Array.from({ length: pages }, (_, i) => i + 1);
  const left = Math.max(page - siblings, 1);
  const right = Math.min(page + siblings, pages);
  const gapLeft = left > 2;
  const gapRight = right < pages - 1;
  const span = siblings * 2 + 3;
  if (!gapLeft && gapRight) return [...Array.from({ length: span }, (_, i) => i + 1), 'gap', pages];
  if (gapLeft && !gapRight) return [1, 'gap', ...Array.from({ length: span }, (_, i) => pages - span + 1 + i)];
  return [1, 'gap', ...Array.from({ length: right - left + 1 }, (_, i) => left + i), 'gap', pages];
}

const NUMERIC = /^[+-]?\d+(\.\d+)?$/;
/** One RFC 4180 field. Text that a spreadsheet would run as a formula gets a leading apostrophe. */
export function csvCell(value: CellValue): string {
  if (value === null || value === undefined) return '';
  let text: string;
  if (value instanceof Date) text = Number.isNaN(value.getTime()) ? '' : value.toISOString();
  else if (typeof value === 'boolean') text = value ? 'true' : 'false';
  else if (typeof value === 'number') text = Number.isFinite(value) ? String(value) : '';
  else {
    text = value;
    if (/^[=+\-@\t\r]/.test(text) && !NUMERIC.test(text)) text = `'${text}`;
  }
  return /[",\r\n;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(headers: readonly string[], records: ReadonlyArray<readonly CellValue[]>): string {
  return [headers.map(csvCell), ...records.map((r) => r.map(csvCell))].map((line) => line.join(',')).join('\r\n');
}
