import { readFileSync } from 'node:fs';
import { PgDialect } from 'drizzle-orm/pg-core';
import { describe, expect, it, vi } from 'vitest';
import type { SettingDef } from '@/lib/registry-types';
import { z } from 'zod';

const audits: Record<string, unknown>[] = [];
vi.mock('@/modules/audit/server', () => ({ writeAudit: async (_tx: unknown, entry: Record<string, unknown>) => { audits.push(entry); } }));

import { settings as inventoryDefs } from '@/modules/inventory/settings';
import { settings as batchDefs } from '@/modules/batches/settings';
import { settings as weighbridgeDefs } from '@/modules/weighbridge/settings';
import { settings as platformDefs } from './settings';
import { SETTING_KEYS } from '@/modules/inventory/lib/types';
import { DEFAULT_WEIGHBRIDGE_SETTINGS, WEIGHBRIDGE_SETTING_KEYS } from '@/modules/weighbridge/lib/settings';
import { BATCH_SETTING_KEYS, DEFAULT_BATCH_SETTINGS } from '@/modules/batches/lib/settings-keys';
import { batchSettingsSchema } from '@/modules/batches/lib/schema';
import { dirtyKeys, groupDefs, itemMessageBase, matchesSearch, resolveValue, sameValue, toMeta, validateChanges } from './lib/registry';
import { isTimeZone, printSchemas } from './lib/schemas';
import { SettingsCache, saveSettings, SettingsError, type ModuleSaver } from './server';

const all: SettingDef[] = [...platformDefs, ...inventoryDefs, ...batchDefs, ...weighbridgeDefs];
const flat = (o: unknown, p = ''): string[] => (o && typeof o === 'object' ? Object.entries(o).flatMap(([k, v]) => flat(v, p ? `${p}.${k}` : k)) : [p]);
const messages = JSON.parse(readFileSync('messages/en/settings.json', 'utf8')) as Record<string, unknown>;
const hasKey = (fullKey: string) => flat(messages, 'settings').includes(fullKey.replace(/^settings\./, 'settings.'));

describe('registry of settings', () => {
  it('has unique keys and every default passes its own schema', () => {
    expect(new Set(all.map((d) => d.key)).size).toBe(all.length);
    for (const d of all) expect(d.schema.safeParse(d.default).success, d.key).toBe(true);
  });
  it('registers the existing module keys with the existing defaults', () => {
    const byKey = new Map(all.map((d) => [d.key, d]));
    for (const k of Object.values(SETTING_KEYS)) expect(byKey.has(k), k).toBe(true);
    for (const k of Object.values(WEIGHBRIDGE_SETTING_KEYS)) expect(byKey.has(k), k).toBe(true);
    for (const k of Object.values(BATCH_SETTING_KEYS)) expect(byKey.has(k), k).toBe(true);
    expect(byKey.get(WEIGHBRIDGE_SETTING_KEYS.blockClose)!.default).toEqual(DEFAULT_WEIGHBRIDGE_SETTINGS.blockClose);
    expect(byKey.get(BATCH_SETTING_KEYS.shifts)!.default).toEqual(DEFAULT_BATCH_SETTINGS.shifts);
    expect(batchSettingsSchema.safeParse(Object.fromEntries(Object.entries(BATCH_SETTING_KEYS).map(([n, k]) => [n, byKey.get(k)!.default]))).success).toBe(true);
  });
  it('has English text for every label, description and option', () => {
    for (const d of all) {
      expect(hasKey(d.labelKey), d.labelKey).toBe(true);
      if (d.descriptionKey) expect(hasKey(d.descriptionKey), d.descriptionKey).toBe(true);
      for (const o of d.options ?? []) expect(hasKey(o.labelKey), o.labelKey).toBe(true);
      expect(hasKey(`settings.groups.${d.group}`), d.group).toBe(true);
    }
  });
  it('shows the quantity decimals in the Localization tab', () => {
    expect(all.find((d) => d.key === SETTING_KEYS.quantityDecimals)?.group).toBe('localization');
  });
  it('orders groups and items', () => {
    const groups = groupDefs(all).map((g) => g.group);
    expect(groups.slice(0, 3)).toEqual(['localization', 'print', 'security']);
    const print = groupDefs(all).find((g) => g.group === 'print')!;
    expect(print.defs.map((d) => d.order)).toEqual([...print.defs.map((d) => d.order)].sort((a, b) => a - b));
  });
  it('strips schemas for the browser', () => {
    expect(toMeta(all).every((m) => !('schema' in m))).toBe(true);
    expect(itemMessageBase('print.copy_label_first')).toBe('settings.items.print_copy_label_first');
  });
});

describe('registry helpers', () => {
  const def = (schema: z.ZodType, d: unknown): SettingDef => ({ key: 'x.y', group: 'x', labelKey: 'l', kind: 'number', schema, default: d, scope: 'global', order: 1 });
  it('falls back to the default for a missing or corrupt value', () => {
    expect(resolveValue(def(z.number().min(1), 5), undefined)).toBe(5);
    expect(resolveValue(def(z.number().min(1), 5), 0)).toBe(5);
    expect(resolveValue(def(z.number().min(1), 5), 9)).toBe(9);
  });
  it('validates changes and reports unknown or invalid keys', () => {
    const r = validateChanges(all, { 'print.margin_mm': 40, 'print.paper': 'Letter', 'nope.key': 1 });
    expect(r.values).toEqual({ 'print.paper': 'Letter' });
    expect(r.issues).toEqual([{ key: 'print.margin_mm', reason: 'invalid' }, { key: 'nope.key', reason: 'unknown_key' }]);
  });
  it('compares JSON values ignoring key order and finds dirty keys', () => {
    expect(sameValue({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1 })).toBe(true);
    expect(sameValue([1, 2], [2, 1])).toBe(false);
    expect(sameValue(0, '0')).toBe(false);
    expect(dirtyKeys({ a: 1, b: { x: 1 } }, { a: 1, b: { x: 2 } })).toEqual(['b']);
  });
  it('searches translated text case-insensitively', () => {
    expect(matchesSearch('  SHIFT', 'Work shifts', undefined)).toBe(true);
    expect(matchesSearch('', 'anything')).toBe(true);
    expect(matchesSearch('zzz', 'a', 'b')).toBe(false);
  });
  it('knows time zones and the print rules', () => {
    expect(isTimeZone('Africa/Addis_Ababa')).toBe(true);
    expect(isTimeZone('Mars/Base')).toBe(false);
    expect(printSchemas.defaultCopies.safeParse(3).success).toBe(false);
    expect(printSchemas.copyLabel.safeParse({ hi: 'x' }).success).toBe(false);
    expect(printSchemas.copyLabel.safeParse({ en: 'Driver copy' }).success).toBe(true);
  });
});

/** In-memory app_settings behind the drizzle SQL objects. */
function fakeTx() {
  const store = new Map<string, { value: unknown; version: number }>();
  const dialect = new PgDialect();
  const tx = {
    async execute(query: Parameters<PgDialect['sqlToQuery']>[0]) {
      const { sql: text, params } = dialect.sqlToQuery(query);
      if (/^\s*INSERT/i.test(text)) {
        const [key, scope, scopeId, value] = params as [string, string, string, string];
        const id = `${scope}|${scopeId}|${key}`;
        store.set(id, { value: JSON.parse(value), version: (store.get(id)?.version ?? 0) + 1 });
        return [];
      }
      const [scope, scopeId, keys] = params as [string, string, string];
      return (JSON.parse(keys) as string[]).flatMap((key) => {
        const hit = store.get(`${scope}|${scopeId}|${key}`);
        return hit ? [{ key, value: hit.value, version: hit.version }] : [];
      });
    },
  };
  return { tx: tx as never, store };
}
const admin = { userId: '018f0000-0000-7000-8000-000000000001', label: 'Admin', can: () => true };

describe('saveSettings', () => {
  it('writes changed values, bumps the version and writes one audit row', async () => {
    audits.length = 0;
    const { tx, store } = fakeTx();
    const r = await saveSettings(tx, { 'print.paper': 'Letter', 'print.show_logo': true }, { actor: admin }, undefined, { defs: all });
    expect(r.changed).toEqual(['print.paper']); // show_logo already equals its default
    expect(store.get('global||print.paper')).toEqual({ value: 'Letter', version: 1 });
    await saveSettings(tx, { 'print.paper': 'A4' }, { actor: admin }, undefined, { defs: all });
    expect(store.get('global||print.paper')?.version).toBe(2);
    expect(audits).toHaveLength(2);
    expect(audits[0]).toMatchObject({ action: 'settings.update', before: { 'print.paper': 'A4' }, after: { 'print.paper': 'Letter' } });
  });
  it('rejects unknown keys, invalid values and missing permission without writing', async () => {
    audits.length = 0;
    const { tx, store } = fakeTx();
    await expect(saveSettings(tx, { 'nope.key': 1 }, { actor: admin }, undefined, { defs: all })).rejects.toMatchObject({ code: 'unknown_key' });
    await expect(saveSettings(tx, { 'print.margin_mm': 99 }, { actor: admin }, undefined, { defs: all })).rejects.toMatchObject({ code: 'invalid_value', params: { keys: ['print.margin_mm'] } });
    const viewer = { ...admin, can: (p: string) => p === 'settings.view' };
    await expect(saveSettings(tx, { 'print.paper': 'Letter' }, { actor: viewer }, undefined, { defs: all })).rejects.toBeInstanceOf(SettingsError);
    const noModule = { ...admin, can: (p: string) => p === 'settings.manage' };
    await expect(saveSettings(tx, { 'weighbridge.auto_fullscreen': true }, { actor: noModule }, undefined, { defs: all })).rejects.toMatchObject({ code: 'permission_denied', status: 403 });
    expect(store.size).toBe(0);
    expect(audits).toHaveLength(0);
  });
  it('routes module keys through the module saver with the merged values', async () => {
    audits.length = 0;
    const { tx, store } = fakeTx();
    const saved: Record<string, unknown>[] = [];
    const saver: ModuleSaver = {
      prefix: 'weighbridge',
      load: async () => ({ 'weighbridge.auto_fullscreen': false, 'weighbridge.min_weight_kg': '100' }),
      save: async (_tx, values) => { saved.push(values); },
    };
    const r = await saveSettings(tx, { 'weighbridge.auto_fullscreen': true, 'print.paper': 'Letter' }, { actor: admin }, undefined, { defs: all, savers: [saver] });
    expect(r.changed.sort()).toEqual(['print.paper', 'weighbridge.auto_fullscreen']);
    expect(saved).toEqual([{ 'weighbridge.auto_fullscreen': true, 'weighbridge.min_weight_kg': '100' }]);
    expect(store.has('global||weighbridge.auto_fullscreen')).toBe(false); // the module saver owns that write
    expect(store.has('global||print.paper')).toBe(true);
    expect(audits).toHaveLength(1);
  });
});

describe('SettingsCache', () => {
  it('reads each key once per request and falls back to defaults', async () => {
    const { tx } = fakeTx();
    let calls = 0;
    const counting = { execute: (q: never) => { calls += 1; return (tx as { execute: (q: never) => unknown }).execute(q); } } as never;
    const cache = new SettingsCache(all);
    expect(await cache.bundle(counting, ['print.paper', 'print.margin_mm'])).toEqual({ 'print.paper': 'A4', 'print.margin_mm': 12 });
    await cache.bundle(counting, ['print.paper']);
    expect(calls).toBe(1);
    cache.invalidate();
    await cache.bundle(counting, ['print.paper']);
    expect(calls).toBe(2);
  });
});
