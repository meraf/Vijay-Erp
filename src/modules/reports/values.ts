import { dec } from '@/lib/decimal';
import { formatDate, formatDateTime, formatNumber } from '@/lib/format';
import type { ReportColumn, ReportRow } from '@/lib/registry-types';
import type { Locale } from '@/modules/print/lib/types';
import { pdfT } from '@/modules/print/pdf/translate';
import { isNumeric } from './define';

export interface ValueContext { locale: Locale; timeZone: string }
const PURE_DATE = /^\d{4}-\d{2}-\d{2}$/;
export const isEmpty = (value: unknown) => value === null || value === undefined || value === '';
const DECIMALS = { quantity: 3, money: 2, integer: 0 } as const;

/** The plant-local wall clock time of an instant, carried in the UTC fields of a Date. */
export function wallClock(value: unknown, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(value as string | number | Date));
  const get = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)!.value);
  return new Date(Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second')));
}
/** A calendar date ('2026-03-01') is never shifted by a time zone. */
export const calendarDate = (value: unknown, timeZone: string) =>
  typeof value === 'string' && PURE_DATE.test(value)
    ? new Date(`${value}T00:00:00Z`)
    : new Date(wallClock(value, timeZone).toISOString().slice(0, 10) + 'T00:00:00Z');

/** For people: localized numbers, dates and words. */
export function displayValue(value: unknown, column: ReportColumn, { locale, timeZone }: ValueContext): string {
  if (isEmpty(value)) return '';
  switch (column.type) {
    case 'quantity':
    case 'money':
    case 'integer':
      return formatNumber(String(value), { locale, decimals: column.decimals ?? DECIMALS[column.type] });
    case 'date':
      return formatDate(calendarDate(value, timeZone), { locale, timeZone: 'UTC' });
    case 'datetime':
      return formatDateTime(value as string, { locale, timeZone });
    case 'boolean':
      return pdfT(locale, value ? 'reports.yes' : 'reports.no');
    default:
      return String(value);
  }
}

/** For machines: plain decimals and ISO-style dates in plant time. */
export function plainValue(value: unknown, column: ReportColumn, { locale, timeZone }: ValueContext): string {
  if (isEmpty(value)) return '';
  if (column.type === 'date') return calendarDate(value, timeZone).toISOString().slice(0, 10);
  if (column.type === 'datetime') return wallClock(value, timeZone).toISOString().slice(0, 16).replace('T', ' ');
  if (column.type === 'boolean') return pdfT(locale, value ? 'reports.yes' : 'reports.no');
  if (isNumeric(column.type)) return dec(String(value)).toFixed();
  return String(value);
}

/** Exact decimal sums of the columns marked `total`. */
export function createTotals(columns: ReportColumn[]) {
  const sums = new Map(columns.filter((c) => c.total).map((c) => [c.key, dec('0')]));
  return {
    any: sums.size > 0,
    add(row: ReportRow) {
      for (const [key, sum] of sums) if (!isEmpty(row[key])) sums.set(key, sum.plus(dec(String(row[key]))));
    },
    values: (): Record<string, string> => Object.fromEntries([...sums].map(([key, sum]) => [key, sum.toFixed()])),
  };
}
/** The first column without a total holds the word "Total". */
export const totalLabelKey = (columns: ReportColumn[]) => columns.find((c) => !c.total)?.key;
