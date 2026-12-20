import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { nav } from '../nav';
import { permissions, roleGrants } from '../permissions';
import { settings } from '../settings';
import { BATCH_SETTING_KEYS } from './settings-keys';

const LOCALES = ['en', 'hi', 'am', 'om'] as const;
const NAMESPACES = ['bat', 'batches', 'labels', 'trace'] as const;
const load = (locale: string, ns: string) => JSON.parse(readFileSync(new URL(`../../../../messages/${locale}/${ns}.json`, import.meta.url), 'utf8')) as Record<string, unknown>;
const flat = (o: Record<string, unknown>, p = ''): string[] => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? flat(v as Record<string, unknown>, `${p}${k}.`) : [`${p}${k}`]));
const get = (o: Record<string, unknown>, path: string) => path.split('.').reduce<unknown>((a, s) => (a && typeof a === 'object' ? (a as Record<string, unknown>)[s] : undefined), o);
const holes = (text: unknown) => [...String(text).matchAll(/\{(\w+)[,}]/g)].map((m) => m[1]).sort().join(',');

describe('batch messages', () => {
  for (const ns of NAMESPACES) {
    it(`${ns}: same keys and ICU placeholders in four languages, nothing empty`, () => {
      const en = load('en', ns);
      const keys = flat(en).sort();
      for (const locale of LOCALES) {
        const m = load(locale, ns);
        expect(flat(m).sort(), `${locale}:${ns}`).toEqual(keys);
        for (const k of keys) {
          expect(String(get(m, k)).trim(), `${locale}:${ns}.${k}`).not.toBe('');
          expect(holes(get(m, k)), `${locale}:${ns}.${k}`).toBe(holes(get(en, k)));
        }
      }
    });
  }
  it('has dashboard card titles and texts', () => {
    for (const locale of LOCALES) {
      expect(get(load(locale, 'batches'), 'dashboard.todayOutput')).toBeTruthy();
      expect(get(load(locale, 'batches'), 'dashboard.onHold')).toBeTruthy();
      for (const k of ['noOutput', 'noneHeld', 'since', 'more', 'open']) expect(get(load(locale, 'bat'), `dashboard.${k}`), `${locale}:${k}`).toBeTruthy();
    }
  });
  it('translates every batch setting label and description', () => {
    for (const locale of LOCALES) {
      const m = load(locale, 'settings');
      for (const key of Object.values(BATCH_SETTING_KEYS)) {
        const base = key.replace('.', '_');
        expect(get(m, `items.${base}.label`), `${locale}:${base}.label`).toBeTruthy();
        expect(get(m, `items.${base}.description`), `${locale}:${base}.description`).toBeTruthy();
      }
    }
  });
});

describe('batch role grants', () => {
  const ROLES = ['manager', 'supervisor', 'store_keeper', 'weighbridge_operator', 'production', 'quality_technician', 'qc_manager', 'hr', 'auditor'];
  const keys = new Set(permissions.map((p) => p.key));
  it('covers all nine non-admin roles with known permissions only', () => {
    expect(Object.keys(roleGrants).sort()).toEqual([...ROLES].sort());
    for (const grants of Object.values(roleGrants)) for (const g of grants) expect(keys.has(g), g).toBe(true);
  });
  it('matches the role table', () => {
    expect(roleGrants.production).toEqual(expect.arrayContaining(['batches.create', 'batches.issue', 'batches.output', 'batches.labels', 'batches.trace']));
    expect(roleGrants.qc_manager).toContain('batches.status_override');
    expect(roleGrants.quality_technician).not.toContain('batches.create');
    expect(roleGrants.weighbridge_operator).toHaveLength(0);
    expect(roleGrants.hr).toHaveLength(0);
  });
  it('never gives the auditor a write permission', () => {
    expect(roleGrants.auditor.every((g) => g === 'batches.view' || g === 'batches.trace')).toBe(true);
  });
});

describe('batch registries', () => {
  it('nav entries need a batches permission each', () => {
    for (const n of nav) expect(n.permission).toMatch(/^batches\./);
  });
  it('registers the five settings', () => {
    expect(settings.map((s) => s.key).sort()).toEqual(Object.values(BATCH_SETTING_KEYS).sort());
  });
});
