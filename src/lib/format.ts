import { dec, type DecimalInput } from './decimal';

export interface LocaleOptions { locale: string }
export interface DateOptions extends LocaleOptions { timeZone: string }

const supported = (locale: string) => (Intl.DateTimeFormat.supportedLocalesOf([locale]).length ? locale : 'en');
const tag = (locale: string) => `${supported(locale)}-u-ca-gregory-nu-latn`;
// Intl accepts decimal strings without float precision loss; the TS types lag behind.
const run = (f: Intl.NumberFormat, v: DecimalInput) => f.format(dec(v).toFixed() as unknown as number);

export function formatNumber(value: DecimalInput, o: LocaleOptions & { decimals?: number }) {
  const digits = o.decimals === undefined ? { maximumFractionDigits: 3 } : { minimumFractionDigits: o.decimals, maximumFractionDigits: o.decimals };
  return run(new Intl.NumberFormat(tag(o.locale), digits), value);
}
/** `unit` is the already translated unit caption. */
export const formatQuantity = (value: DecimalInput, unit: string, o: LocaleOptions & { decimals?: number }) =>
  `${formatNumber(value, o)}\u00a0${unit}`;
export const formatCurrency = (value: DecimalInput, currency: string, o: LocaleOptions) =>
  run(new Intl.NumberFormat(tag(o.locale), { style: 'currency', currency }), value);

/**
 * Language for dates rendered on a screen. Node has Afaan Oromoo calendar data and Chrome does not, so without this
 * the server and the browser write different text and React discards the server HTML. PDFs keep `om`.
 */
export const screenLocale = (locale: string) => (locale === 'om' ? 'en' : locale);

type DateInput = Date | string | number;

/** A timestamp as the database sends it (`2026-12-28 10:00:00.5+00`) or as ISO text; no zone means UTC. */
export function parseDbDate(value: string): Date {
  const text = value.replace(' ', 'T');
  if (!text.includes('T')) return new Date(text);
  const full = text.replace(/([+-]\d\d)(\d\d)?$/, (_, hours: string, minutes?: string) => `${hours}:${minutes ?? '00'}`);
  return new Date(/(Z|[+-]\d\d:\d\d)$/.test(full) ? full : `${full}Z`);
}
export const formatDate = (d: DateInput, o: DateOptions) =>
  new Intl.DateTimeFormat(tag(o.locale), { dateStyle: 'medium', timeZone: o.timeZone }).format(new Date(d));
export const formatDateTime = (d: DateInput, o: DateOptions) =>
  new Intl.DateTimeFormat(tag(o.locale), { dateStyle: 'medium', timeStyle: 'short', timeZone: o.timeZone }).format(new Date(d));

const UNITS = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60], ['second', 1]] as const;

export function formatRelative(d: DateInput, o: LocaleOptions & { now?: DateInput }) {
  const diff = (new Date(d).getTime() - new Date(o.now ?? Date.now()).getTime()) / 1000;
  const [unit, size] = UNITS.find(([, s]) => Math.abs(diff) >= s) ?? (['second', 1] as const);
  return new Intl.RelativeTimeFormat(tag(o.locale), { numeric: 'auto' }).format(Math.trunc(diff / size), unit);
}

export function formatDuration(seconds: number, o: LocaleOptions) {
  const total = Math.max(0, Math.floor(seconds));
  const all = [['hour', Math.floor(total / 3600)], ['minute', Math.floor((total % 3600) / 60)], ['second', total % 60]] as const;
  const shown = all.filter(([, n]) => n > 0);
  const parts = (shown.length ? shown : [['second', 0] as const]).map(([unit, n]) =>
    new Intl.NumberFormat(tag(o.locale), { style: 'unit', unit, unitDisplay: 'short' }).format(n));
  return new Intl.ListFormat(supported(o.locale), { type: 'unit', style: 'short' }).format(parts);
}
