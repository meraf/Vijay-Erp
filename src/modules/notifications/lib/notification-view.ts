import { localizedName, type Names } from '@/modules/masterdata/lib/names';

export const SEVERITIES = ['info', 'success', 'warning', 'critical'] as const;
export type NotificationSeverity = (typeof SEVERITIES)[number];

/** Same-origin app paths only (`/inventory/stock?item=1`); anything else is not shown as a link. */
export function safeLink(link: string | null | undefined): string | null {
  if (!link || !link.startsWith('/') || link.startsWith('//') || link.includes('\\') || /[\u0000-\u001f]/.test(link)) return null;
  return link;
}

/** "9.500" -> "9.5", "10.000" -> "10". Text only, never a float. */
export function trimQuantity(value: string): string {
  return /^-?\d+\.\d+$/.test(value) ? value.replace(/\.?0+$/, '') : value;
}

const isNames = (value: unknown): value is Names => !!value && typeof value === 'object' && !Array.isArray(value);

/**
 * Values for the ICU message of a notification: strings and numbers as they are (decimal text trimmed),
 * and `names` ({en,hi,am,om}) turned into `name` in the reader's language unless `name` is already given.
 */
export function messageValues(params: Record<string, unknown> | null | undefined, locale: string): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(params ?? {})) {
    if (typeof value === 'string') out[key] = trimQuantity(value);
    else if (typeof value === 'number' && Number.isFinite(value)) out[key] = value;
  }
  if (out.name === undefined && isNames(params?.names)) {
    const name = localizedName({ names: params.names }, locale);
    if (name) out.name = name;
  }
  return out;
}

export const badgeText = (count: number): string => (count > 99 ? '99+' : String(Math.max(0, Math.floor(count))));

export const severityRank = (s: NotificationSeverity): number => SEVERITIES.indexOf(s);

/** Keys a message may use are dotted lower-case words (`inventory.alerts.lowStockTitle`); anything else is not looked up. */
export const isMessageKey = (key: string): boolean => /^[a-z][A-Za-z0-9_]*(\.[A-Za-z0-9_]+)+$/.test(key);
