import { readdirSync, readFileSync } from 'node:fs';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppError } from '@/lib/api/errors';
import { permissionsEntries, roleGrantEntries } from '@/generated/permissions.gen';
import { verifyAuditChain } from '@/modules/audit/server';
import type { Executor } from '@/modules/inventory/server/sql';
import { ROLE_KEYS } from './lib/roles';
import { syncRolesAndPermissions } from './server/seed';
import { userFromToken } from './server/session';
import { createFirstAdmin, needsSetup } from './server/setup';

/** Runs only with PG_TEST_URL set. Each run uses its own schema and drops it at the end. */
const url = process.env.PG_TEST_URL;
const schema = `setup_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
let pg: postgres.Sql;
let orm: ReturnType<typeof drizzle>;
const ex = () => orm as unknown as Executor;
const seed = { permissions: permissionsEntries, grants: roleGrantEntries };
const input = { username: 'owner', fullName: 'Plant Owner', password: 'Zx9#kLm2Qw', locale: 'hi' as const, seed };
const code = async (p: Promise<unknown>) => { try { await p; } catch (e) { return e instanceof AppError ? e.code : String(e); } return null; };
const permsOf = async (role: string) => new Set((await pg`SELECT permission_key FROM role_permissions WHERE role_key = ${role}`).map((r) => r.permission_key as string));
const clearUsers = async () => { await pg`DELETE FROM sessions`; await pg`DELETE FROM user_roles`; await pg`DELETE FROM users`; };

describe.skipIf(!url)('first-run setup and role seeding on PostgreSQL', () => {
  beforeAll(async () => {
    const admin = postgres(url!, { max: 1, prepare: false, onnotice: () => {} });
    await admin.unsafe(`CREATE SCHEMA ${schema}`);
    await admin.end();
    pg = postgres(url!, { max: 6, prepare: false, onnotice: () => {}, connection: { search_path: `${schema},public` } });
    const dir = new URL('../../../db/migrations/', import.meta.url);
    for (const name of readdirSync(dir).filter((n) => /^\d{4}_.+\.sql$/.test(n)).sort()) await pg.unsafe(readFileSync(new URL(name, dir), 'utf8'));
    orm = drizzle(pg);
  }, 120_000);
  afterAll(async () => {
    await pg?.end();
    const admin = postgres(url!, { max: 1, prepare: false, onnotice: () => {} });
    await admin.unsafe(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await admin.end();
  });

  it('seeds all registered permissions and the ten roles, with the default grants of the product table', async () => {
    const first = await syncRolesAndPermissions(ex(), seed);
    expect(first.roles).toBe(10);
    expect((await pg`SELECT key FROM roles`).map((r) => r.key).sort()).toEqual([...ROLE_KEYS].sort());
    expect((await pg`SELECT count(*)::int AS n FROM permissions`)[0]!.n).toBe(permissionsEntries.length);
    const operator = await permsOf('weighbridge_operator');
    for (const key of ['weighbridge.operate', 'ocr.confirm', 'cameras.view', 'inventory.view', 'print.use']) expect(operator.has(key)).toBe(true);
    expect(operator.has('weighbridge.cancel')).toBe(false);
    expect([...(await permsOf('auditor'))].every((k) => /\.(view|verify|export|trace|integrity|reports)$/.test(k))).toBe(true);
    expect((await permsOf('admin')).size).toBe(0);
  });

  it('is idempotent and keeps an administrator\'s change to a role', async () => {
    await pg`DELETE FROM role_permissions WHERE role_key = 'production' AND permission_key = 'print.use'`;
    await pg`INSERT INTO role_permissions (role_key, permission_key) VALUES ('production', 'quality.view') ON CONFLICT DO NOTHING`;
    const again = await syncRolesAndPermissions(ex(), seed);
    expect(again.grantsAdded).toBe(0);
    const production = await permsOf('production');
    expect(production.has('print.use')).toBe(false);
    expect(production.has('quality.view')).toBe(true);
  });

  it('gives a permission that is new in code to the roles that default to it', async () => {
    await pg`DELETE FROM role_permissions WHERE permission_key = 'masterdata.view'`;
    await pg`DELETE FROM permissions WHERE key = 'masterdata.view'`;
    const result = await syncRolesAndPermissions(ex(), seed);
    expect(result.grantsAdded).toBeGreaterThan(0);
    for (const role of ['store_keeper', 'weighbridge_operator', 'production', 'supervisor']) expect((await permsOf(role)).has('masterdata.view')).toBe(true);
  });

  it('creates the first administrator once, signs them in, and records it in the audit chain', async () => {
    expect(await needsSetup(ex())).toBe(true);
    const created = await orm.transaction((tx) => createFirstAdmin(tx as unknown as Executor, { ...input, now: new Date('2026-06-15T10:00:00Z') }));
    expect(created.user.roles).toEqual(['admin']);
    expect(created.user.locale).toBe('hi');
    expect(created.user.permissions.size).toBe(permissionsEntries.length);
    const back = await userFromToken(ex(), created.token, new Date('2026-06-15T10:05:00Z'));
    expect(back?.username).toBe('owner');
    expect(await needsSetup(ex())).toBe(false);
    expect((await pg`SELECT action FROM audit_log WHERE action = 'auth.setup'`).length).toBe(1);
    expect((await verifyAuditChain(ex())).ok).toBe(true);
    expect(await code(orm.transaction((tx) => createFirstAdmin(tx as unknown as Executor, { ...input, username: 'second' })))).toBe('setup_already_done');
  });

  it('checks the setup code and the password policy before creating anything', async () => {
    await clearUsers();
    expect(await code(orm.transaction((tx) => createFirstAdmin(tx as unknown as Executor, { ...input, expectedToken: 'open-sesame', givenToken: 'wrong' })))).toBe('setup_token_invalid');
    expect(await code(orm.transaction((tx) => createFirstAdmin(tx as unknown as Executor, { ...input, password: 'password123', expectedToken: 'open-sesame', givenToken: 'open-sesame' })))).toBe('password_common');
    expect(await needsSetup(ex())).toBe(true);
    await orm.transaction((tx) => createFirstAdmin(tx as unknown as Executor, { ...input, expectedToken: 'open-sesame', givenToken: 'open-sesame' }));
    expect(await needsSetup(ex())).toBe(false);
  });

  it('lets exactly one of several simultaneous setups win', async () => {
    await clearUsers();
    const attempts = await Promise.all(
      Array.from({ length: 4 }, (_, i) => code(orm.transaction((tx) => createFirstAdmin(tx as unknown as Executor, { ...input, username: `owner${i}` })))),
    );
    expect(attempts.filter((a) => a === null)).toHaveLength(1);
    expect(attempts.filter((a) => a === 'setup_already_done')).toHaveLength(3);
    expect((await pg`SELECT count(*)::int AS n FROM users`)[0]!.n).toBe(1);
  });
});
