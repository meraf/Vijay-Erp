/** Pure calendar rules for pay periods. Dates are 'YYYY-MM-DD' and handled in UTC, so no zone can shift them. */
export const PERIOD_TYPES = ['monthly', 'fortnightly', 'weekly', 'custom'] as const;
export type PeriodType = (typeof PERIOD_TYPES)[number];
export const MAX_PERIOD_DAYS = 62;

const DAY = 86_400_000;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

/** Calendar days in the period, both ends included. */
export const periodDays = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY) + 1;

/** The suggested last day for a period starting on `from`; null when the admin types it. */
export function suggestedEnd(from: string, type: PeriodType): string | null {
  const start = Date.parse(from);
  if (!Number.isFinite(start) || type === 'custom') return null;
  if (type === 'weekly') return iso(start + 6 * DAY);
  if (type === 'fortnightly') return iso(start + 13 * DAY);
  const [y, m, d] = from.split('-').map(Number) as [number, number, number];
  // The day before the same date next month; a start on the 29th-31st ends on the last day before the month runs out.
  const lastOfNext = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return d === 1 ? iso(Date.UTC(y, m, 0)) : iso(Date.UTC(y, m, Math.min(d - 1, lastOfNext)));
}

/** A monthly salary is prorated by days in the period, so the period has to be about one month long. */
export const fitsMonthlyPay = (from: string, to: string) => {
  const n = periodDays(from, to);
  return n >= 28 && n <= 31;
};
