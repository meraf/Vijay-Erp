import { readdirSync, readFileSync } from 'node:fs';
import { IntlMessageFormat } from 'intl-messageformat';
import { describe, expect, it } from 'vitest';
import { EVENT_KINDS, FLAG_CODES, PASS_KINDS, SLOTS, STATUSES, TRANSACTION_TYPES, VEHICLE_TYPES, VERIFICATION_STATUSES, WEIGHT_SOURCES } from './lib/constants';

type Tree = { [key: string]: string | Tree };
const load = (locale: string, namespace: string) => JSON.parse(readFileSync(new URL(`../../../messages/${locale}/${namespace}.json`, import.meta.url), 'utf8')) as Tree;
const flatten = (tree: Tree, prefix = ''): [string, string][] =>
  Object.entries(tree).flatMap(([key, value]) => (typeof value === 'string' ? [[prefix + key, value]] : flatten(value, `${prefix}${key}.`)));
const script: Record<string, RegExp> = { hi: /\p{Script=Devanagari}/u, am: /\p{Script=Ethiopic}/u };
/** Gives every placeholder a value that suits it (numbers for plural, 'other' for select). */
function valuesFor(text: string) {
  const values: Record<string, string | number> = {};
  for (const m of text.matchAll(/\{(\w+)\s*(?:,\s*(plural|select|number))?[,}]/g)) values[m[1]!] = m[2] === 'plural' || m[2] === 'number' ? 2 : 'x';
  return values;
}
const placeholders = (text: string) => [...new Set([...text.matchAll(/\{(\w+)\s*[,}]/g)].map((m) => m[1]!))].sort().join(',');

describe.each(['weighbridge', 'vehicles', 'wb_report', 'wb_history'])('%s messages', (namespace) => {
  const english = new Map(flatten(load('en', namespace)));
  it.each(['hi', 'am', 'om'])('%s has the same keys, is translated, keeps the placeholders and parses', (locale) => {
    const entries = flatten(load(locale, namespace));
    expect(entries.map(([key]) => key)).toEqual([...english.keys()]);
    for (const [key, text] of entries) {
      expect(text.trim(), key).not.toBe('');
      expect(text, key).not.toBe(english.get(key));
      if (script[locale]) expect(text, key).toMatch(script[locale]!);
      expect(placeholders(text), key).toBe(placeholders(english.get(key)!));
      const out = String(new IntlMessageFormat(text, locale === 'om' ? 'en' : locale).format(valuesFor(text)));
      expect(out, key).not.toMatch(/[{}]/);
    }
  });
});

describe('every code the chapter can show has a translation', () => {
  const en = new Map(flatten(load('en', 'weighbridge')));
  const dir = new URL('./', import.meta.url);
  const sources = ['lib', 'server'].flatMap((d) => readdirSync(new URL(`${d}/`, dir)).filter((f) => f.endsWith('.ts')).map((f) => readFileSync(new URL(`${d}/${f}`, dir), 'utf8')));
  const thrown = new Set(sources.flatMap((s) => [...s.matchAll(/WeighbridgeError\('([a-z_]+)'/g)].map((m) => m[1]!)));
  for (const extra of ['transaction_final', 'arrival_required', 'pass_exists', 'allocation_invalid', 'allocation_mismatch']) thrown.add(extra);
  it.each([...thrown])('error %s', (code) => expect(en.has(`errors.${code}`), code).toBe(true));
  it('statuses, kinds, slots, sources, flags, events, types and vehicle types', () => {
    const need = [
      ...STATUSES.map((s) => `status.${s}`), ...PASS_KINDS.map((s) => `kind.${s}`), ...SLOTS.map((s) => `slot.${s}`), ...WEIGHT_SOURCES.map((s) => `source.${s}`),
      ...VERIFICATION_STATUSES.map((s) => `verification.${s}`), ...FLAG_CODES.map((s) => `flags.${s}`), ...EVENT_KINDS.map((s) => `events.${s}`), ...TRANSACTION_TYPES.map((s) => `type.${s}`),
    ];
    for (const key of need) expect(en.has(key), key).toBe(true);
    const vehicles = new Map(flatten(load('en', 'vehicles')));
    for (const t of VEHICLE_TYPES) expect(vehicles.has(`types.${t}`), t).toBe(true);
  });
});
