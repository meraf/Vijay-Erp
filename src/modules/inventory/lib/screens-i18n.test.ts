import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { nav } from '../nav';
import { SYSTEM_ROLE_KEYS } from './screen-logic';

const LOCALES = ['en', 'hi', 'am', 'om'] as const;
const load = (locale: string, ns: string) => JSON.parse(readFileSync(new URL(`../../../../messages/${locale}/${ns}.json`, import.meta.url), 'utf8')) as Record<string, unknown>;
const flat = (o: Record<string, unknown>, p = ''): string[] => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? flat(v as Record<string, unknown>, `${p}${k}.`) : [`${p}${k}`]));
const get = (o: Record<string, unknown>, path: string) => path.split('.').reduce<unknown>((a, s) => (a && typeof a === 'object' ? (a as Record<string, unknown>)[s] : undefined), o);

describe('inventory screen messages', () => {
  const en = load('en', 'inv');
  it('have the same keys and the same ICU placeholders in all four languages', () => {
    const keys = flat(en).sort();
    const holes = (text: unknown) => [...String(text).matchAll(/\{(\w+)[,}]/g)].map((m) => m[1]).sort().join(',');
    for (const locale of LOCALES) {
      const messages = load(locale, 'inv');
      expect(flat(messages).sort(), locale).toEqual(keys);
      for (const key of keys) expect(holes(get(messages, key)), `${locale}:${key}`).toBe(holes(get(en, key)));
    }
  });
  it('translate every field error, source type and role the screens can show', () => {
    for (const locale of LOCALES) {
      const m = load(locale, 'inv');
      for (const code of ['item_required', 'quantity_required', 'quantity_invalid', 'quantity_zero', 'too_many_decimals', 'reason_required', 'note_required', 'override_reason_required', 'lot_pick_required', 'lot_insufficient_pick', 'mixed_batches']) expect(get(m, `fieldErrors.${code}`), `${locale}:${code}`).toBeTruthy();
      for (const type of ['manual', 'manual_dispatch', 'stock_count', 'weighbridge_transaction', 'production_batch']) expect(get(m, `source.${type}`), `${locale}:${type}`).toBeTruthy();
      for (const role of SYSTEM_ROLE_KEYS) expect(get(m, `alerts.roles.${role}`), `${locale}:${role}`).toBeTruthy();
    }
  });
  it('translate every navigation entry in all four languages', () => {
    for (const locale of LOCALES) {
      const navMessages = load(locale, 'nav');
      for (const entry of nav) expect(get(navMessages, entry.labelKey.replace(/^nav\./, '')), `${locale}:${entry.labelKey}`).toBeTruthy();
    }
  });
});
