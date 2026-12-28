import { readdirSync, readFileSync } from 'node:fs';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newId } from '@/lib/ids';
import { syncRolesAndPermissions } from '@/modules/auth/server/seed';
import type { Executor } from '@/modules/inventory/server/sql';
import { countUnread, notifyRole } from './server';
import { getPreferences, receivedTitleKeys, resetPreferences, savePreferences } from './server/preferences';
import { listNotificationPage } from './server/query';

/** Runs only with PG_TEST_URL set, in its own schema. */
const url = process.env.PG_TEST_URL;
const schema = `pref_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
let pg: postgres.Sql;
let ex: Executor;
const at = new Date('2026-12-27T10:00:00.000Z');
const LOW = 'inventory.alerts.lowStockTitle';

describe.skipIf(!url)('notification preferences on PostgreSQL', () => {
  const userId = newId();
  const ctx = { actor: { userId, label: 'Store' }, now: at };

  beforeAll(async () => {
    const admin = postgres(url!, { max: 1, prepare: false, onnotice: () => {} });
    await admin.unsafe(`CREATE SCHEMA ${schema}`);
    await admin.end();
    pg = postgres(url!, { max: 2, prepare: false, onnotice: () => {}, connection: { search_path: `${schema},public` } });
    const dir = new URL('../../../db/migrations/', import.meta.url);
    for (const name of readdirSync(dir).filter((n) => /^\d{4}_.+\.sql$/.test(n)).sort()) await pg.unsafe(readFileSync(new URL(name, dir), 'utf8'));
    ex = drizzle(pg) as unknown as Executor;
    await syncRolesAndPermissions(ex, { permissions: [{ key: 'inventory.view', group: 'inventory' }], grants: { store_keeper: ['inventory.view'] } });
    await pg`INSERT INTO users (id, username, full_name, password_hash) VALUES (${userId}, 'pref-user', 'Pref User', 'x')`;
    await notifyRole(ex, { roleKey: 'store_keeper', severity: 'warning', titleKey: LOW, bodyKey: 'inventory.alerts.lowStockBody', params: {}, link: '/inventory/stock', dedupeKey: 'pref:1', at });
  }, 120_000);
  afterAll(async () => {
    await pg?.end();
    const admin = postgres(url!, { max: 1, prepare: false, onnotice: () => {} });
    await admin.unsafe(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await admin.end();
  });

  it('follows the plant default until the person saves, then mutes, then resets', async () => {
    const who = async () => ({ id: userId, roles: ['store_keeper'], muted: (await getPreferences(ex, userId)).preferences.mutedTypes });
    expect(await getPreferences(ex, userId)).toEqual({ custom: false, preferences: { desktop: false, mutedTypes: [] } });
    await pg`INSERT INTO app_settings (key, value) VALUES ('notifications.default_muted', '"low_stock"'::jsonb)`;
    expect(await countUnread(ex, await who())).toBe(0);

    await savePreferences(ex, userId, { mutedTypes: [], desktop: true, quietFrom: '22:00', quietTo: '06:00' }, ctx);
    expect(await getPreferences(ex, userId)).toEqual({ custom: true, preferences: { desktop: true, mutedTypes: [], quietFrom: '22:00', quietTo: '06:00' } });
    expect(await countUnread(ex, await who())).toBe(1);

    await savePreferences(ex, userId, { mutedTypes: [LOW], desktop: false, quietFrom: '', quietTo: '' }, ctx);
    const page = await listNotificationPage(ex, await who(), { status: 'all', page: 1, pageSize: 10 });
    expect([page.total, page.unread]).toEqual([0, 0]);
    expect(await receivedTitleKeys(ex, userId, ['store_keeper'])).toEqual([LOW]);

    await resetPreferences(ex, userId, ctx);
    expect((await getPreferences(ex, userId)).custom).toBe(false);
    const audited = await pg`SELECT action FROM audit_log ORDER BY seq`;
    expect(audited.map((r) => r.action)).toEqual(['notifications.preferences.save', 'notifications.preferences.save', 'notifications.preferences.reset']);
  });
});
