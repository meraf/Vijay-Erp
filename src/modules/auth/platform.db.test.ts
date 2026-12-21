import { readdirSync, readFileSync } from 'node:fs';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppError } from '@/lib/api/errors';
import { beginMutation, releaseMutation, storeResponse } from '@/lib/api/idempotency';
import { rateLimit } from '@/lib/api/rate-limit';
import { newId } from '@/lib/ids';
import { GENESIS_HASH, findBrokenRecord, hashRecord, type ChainedRecord } from '@/modules/audit/lib/chain';
import { verifyAuditChain, writeAudit } from '@/modules/audit/server';
import { allocateNumber, previewNumber } from '@/modules/numbering/server';
import { countUnread, createNotification, listNotifications, markAllRead, markRead, notifyRole } from '@/modules/notifications/server';
import { sqlPorts } from '@/modules/inventory/server/ports';
import { jsonb, sql, type Executor } from '@/modules/inventory/server/sql';
import { SYSTEM_ROLES } from './lib/roles';
import { hashPassword } from './server/password-hash';
import { createSession, loadUserPermissions, userFromToken } from './server/session';
import { syncRolesAndPermissions } from './server/seed';
import { changePassword, setPassword, signIn, signOut } from './server/users';

/** Runs only with PG_TEST_URL set. Each run uses its own schema and drops it at the end. */
const url = process.env.PG_TEST_URL;
const schema = `plat_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
let pg: postgres.Sql;
let orm: ReturnType<typeof drizzle>;
const ex = () => orm as unknown as Executor;
const T0 = new Date('2026-06-15T10:00:00.000Z');
const minutes = (n: number, from = T0) => new Date(from.getTime() + n * 60_000);
const ROLLBACK = new Error('rollback');
/** Runs `fn` in a transaction that is always rolled back and returns what `fn` returned. */
async function trial<T>(fn: (tx: Executor) => Promise<T>): Promise<T> {
  let out: T | undefined;
  try { await orm.transaction(async (tx) => { out = await fn(tx as unknown as Executor); throw ROLLBACK; }); } catch (e) { if (e !== ROLLBACK) throw e; }
  return out as T;
}
const fails = async (p: Promise<unknown>) => { try { await p; } catch (e) { return e instanceof AppError ? e.code : String(e); } return null; };
const setting = (key: string, value: unknown) => pg`INSERT INTO app_settings (key, value) VALUES (${key}, ${JSON.stringify(value)}::jsonb) ON CONFLICT (key, scope, scope_id) DO UPDATE SET value = EXCLUDED.value`;
async function mkUser(username: string, password: string, extra: { active?: boolean; roles?: string[] } = {}) {
  const id = newId();
  await pg`INSERT INTO users (id, username, full_name, password_hash, is_active) VALUES (${id}, ${username}, ${`${username} full`}, ${await hashPassword(password)}, ${extra.active ?? true})`;
  for (const r of extra.roles ?? []) await pg`INSERT INTO user_roles (user_id, role_key) VALUES (${id}, ${r})`;
  return id;
}
const COLUMNS = ['at', 'actor_user_id', 'actor_label', 'action', 'entity_type', 'entity_id', 'summary', 'before', 'after', 'reason', 'ip', 'client_mutation_id', 'prev_hash'];

/** The audit writer exactly as inventory's ports had it before the platform helper existed. */
async function legacyWriteAudit(tx: Executor, entry: { action: string; entityType: string; entityId: string; summary?: unknown; before?: unknown; after?: unknown; reason?: string | null; actor: { userId: string | null; label: string }; at: Date; clientMutationId?: string | null }) {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(727275)`);
  const last = (await tx.execute(sql`SELECT row_hash AS "rowHash" FROM audit_log ORDER BY seq DESC LIMIT 1`)) as unknown as { rowHash: string }[];
  const prevHash = last[0]?.rowHash ?? GENESIS_HASH;
  const record = {
    id: newId(), at: entry.at, actorUserId: entry.actor.userId, actorLabel: entry.actor.label, action: entry.action, entityType: entry.entityType, entityId: entry.entityId,
    summary: entry.summary ?? null, before: entry.before ?? null, after: entry.after ?? null, reason: entry.reason ?? null, ip: null, clientMutationId: entry.clientMutationId ?? null,
  };
  const rowHash = await hashRecord(record, prevHash);
  await tx.execute(sql`
    INSERT INTO audit_log (id, at, actor_user_id, actor_label, action, entity_type, entity_id, summary, before, after, reason, ip, client_mutation_id, prev_hash, row_hash)
    VALUES (${record.id}::uuid, ${entry.at.toISOString()}::timestamptz, ${record.actorUserId}::uuid, ${record.actorLabel}, ${record.action}, ${record.entityType}, ${record.entityId},
      ${jsonb(record.summary)}, ${jsonb(record.before)}, ${jsonb(record.after)}, ${record.reason}, NULL, ${record.clientMutationId}::uuid, ${prevHash}, ${rowHash})`);
  return record.id;
}
async function lastRow() {
  const [row] = await pg`SELECT * FROM audit_log ORDER BY seq DESC LIMIT 1`;
  return row!;
}
const pick = (row: Record<string, unknown>) => JSON.parse(JSON.stringify(Object.fromEntries(COLUMNS.map((c) => [c, row[c]]))));

describe.skipIf(!url)('platform services on PostgreSQL', () => {
  beforeAll(async () => {
    const admin = postgres(url!, { max: 1, prepare: false, onnotice: () => {} });
    await admin.unsafe(`CREATE SCHEMA ${schema}`);
    await admin.end();
    pg = postgres(url!, { max: 4, prepare: false, onnotice: () => {}, connection: { search_path: `${schema},public` } });
    const dir = new URL('../../../db/migrations/', import.meta.url);
    for (const name of readdirSync(dir).filter((n) => /^\d{4}_.+\.sql$/.test(n)).sort()) await pg.unsafe(readFileSync(new URL(name, dir), 'utf8'));
    orm = drizzle(pg);
    await syncRolesAndPermissions(ex(), {
      permissions: [{ key: 'inventory.view', group: 'inventory' }, { key: 'inventory.adjust', group: 'inventory' }],
      grants: { store_keeper: ['inventory.view'], supervisor: ['inventory.view', 'inventory.adjust'] },
    });
  }, 120_000);
  afterAll(async () => {
    await pg?.end();
    const admin = postgres(url!, { max: 1, prepare: false, onnotice: () => {} });
    await admin.unsafe(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await admin.end();
  });

  describe('audit', () => {
    const entry = { action: 'x.y', entityType: 'thing', entityId: 'e1', summary: { a: 1, b: ['x'] }, before: { v: 1 }, after: { v: 2 }, reason: 'because', actor: { userId: null, label: 'Test' }, at: T0, clientMutationId: newId() };
    it('writes the same row, with the same chain link, as the old inventory ports', async () => {
      await writeAudit(ex(), { ...entry, action: 'seed.one' });
      const legacy = await trial(async (tx) => { await legacyWriteAudit(tx, entry); return pick(await lastRowIn(tx)); });
      const current = await trial(async (tx) => { await writeAudit(tx, entry); return pick(await lastRowIn(tx)); });
      expect(current).toEqual(legacy);
    });
    async function lastRowIn(tx: Executor) {
      const r = (await tx.execute(sql`SELECT * FROM audit_log ORDER BY seq DESC LIMIT 1`)) as unknown as Record<string, unknown>[];
      return r[0]!;
    }
    it('keeps one valid chain across old and new writers, and through sqlPorts', async () => {
      await legacyWriteAudit(ex(), entry);
      await writeAudit(ex(), entry);
      await sqlPorts.writeAudit(ex(), { ...entry, action: 'via.ports' });
      const result = await verifyAuditChain(ex(), { pageSize: 2 });
      expect(result.ok).toBe(true);
      expect(result.checked).toBeGreaterThanOrEqual(4);
      const row = await lastRow();
      expect(row.action).toBe('via.ports');
      expect(await findBrokenRecord([{ id: row.id, at: T0.toISOString(), actorUserId: null, actorLabel: 'Test', action: row.action, entityType: 'thing', entityId: 'e1', summary: entry.summary, before: entry.before, after: entry.after, reason: 'because', ip: null, clientMutationId: entry.clientMutationId, prevHash: row.prev_hash, rowHash: row.row_hash } as ChainedRecord], row.prev_hash)).toBeNull();
    });
    it('stores ip and verifies after it', async () => {
      await writeAudit(ex(), { ...entry, ip: '203.0.113.7', action: 'with.ip' });
      expect((await lastRow()).ip).toBe('203.0.113.7');
      expect((await verifyAuditChain(ex())).ok).toBe(true);
    });
    it('detects an altered row', async () => {
      await pg.unsafe('ALTER TABLE audit_log DISABLE TRIGGER audit_immutable');
      const [first] = await pg`SELECT id::text AS id FROM audit_log ORDER BY seq LIMIT 1`;
      await pg`UPDATE audit_log SET reason = 'tampered' WHERE id = ${first!.id}::uuid`;
      await pg.unsafe('ALTER TABLE audit_log ENABLE TRIGGER audit_immutable');
      const result = await verifyAuditChain(ex());
      expect(result).toMatchObject({ ok: false, brokenId: first!.id });
    });
  });

  describe('numbering', () => {
    it('hands out gap-free numbers, previews without using one, and gives a rolled-back number back', async () => {
      expect(await allocateNumber(ex(), 'stock_movement', T0)).toBe('SM-2026-000001');
      expect(await allocateNumber(ex(), 'stock_movement', T0)).toBe('SM-2026-000002');
      expect(await previewNumber(ex(), 'stock_movement', T0)).toBe('SM-2026-000003');
      expect(await previewNumber(ex(), 'stock_movement', T0)).toBe('SM-2026-000003');
      expect(await trial((tx) => allocateNumber(tx, 'stock_movement', T0))).toBe('SM-2026-000003');
      expect(await sqlPorts.allocateNumber(ex(), 'stock_movement', T0)).toBe('SM-2026-000003');
    });
    it('restarts each year and fails for an unknown key', async () => {
      expect(await allocateNumber(ex(), 'stock_movement', new Date('2027-03-01T08:00:00Z'))).toBe('SM-2027-000001');
      await expect(allocateNumber(ex(), 'nope', T0)).rejects.toThrow('number_format_missing');
    });
    it('allocates distinct numbers under parallel transactions', async () => {
      const numbers = await Promise.all(Array.from({ length: 6 }, () => orm.transaction((tx) => allocateNumber(tx as unknown as Executor, 'bundle', T0))));
      expect(new Set(numbers).size).toBe(6);
    });
  });

  describe('notifications', () => {
    it('delivers role and user notifications, dedupes, and tracks reads per user', async () => {
      const a = await mkUser('nina', 'Zx9#kLm2Qw', { roles: ['supervisor'] });
      const b = await mkUser('omar', 'Zx9#kLm2Qw', { roles: ['supervisor'] });
      const n = { severity: 'warning' as const, titleKey: 't', bodyKey: 'b', params: { n: 1 }, link: '/inventory/stock', at: T0 };
      await notifyRole(ex(), { ...n, roleKey: 'supervisor', dedupeKey: 'low:1' });
      await notifyRole(ex(), { ...n, roleKey: 'supervisor', dedupeKey: 'low:1' });
      await notifyRole(ex(), { ...n, roleKey: 'no_such_role', dedupeKey: 'low:2' });
      expect(await createNotification(ex(), { ...n, userId: a, dedupeKey: 'only:a' })).toBe(true);
      expect(await createNotification(ex(), { ...n, userId: a, dedupeKey: 'only:a' })).toBe(false);
      const whoA = { id: a, roles: ['supervisor'] };
      const whoB = { id: b, roles: ['supervisor'] };
      expect(await countUnread(ex(), whoA)).toBe(2);
      expect(await countUnread(ex(), whoB)).toBe(1);
      const list = await listNotifications(ex(), whoA);
      expect(list).toHaveLength(2);
      await markRead(ex(), whoA, list.map((x) => x.id));
      expect(await countUnread(ex(), whoA)).toBe(0);
      expect(await countUnread(ex(), whoB)).toBe(1);
      expect(await listNotifications(ex(), whoA, { unreadOnly: true })).toHaveLength(0);
      await markAllRead(ex(), whoB);
      expect(await countUnread(ex(), whoB)).toBe(0);
    });
  });

  describe('roles and permissions', () => {
    it('seeds ten roles with four-language names and union permissions, admin implicit', async () => {
      const roles = await pg`SELECT key, names, is_system FROM roles`;
      expect(roles.map((r) => r.key).sort()).toEqual(SYSTEM_ROLES.map((r) => r.key).sort());
      for (const r of roles) { expect(Object.keys(r.names).sort()).toEqual(['am', 'en', 'hi', 'om']); expect(r.is_system).toBe(true); }
      const both = await mkUser('both', 'Zx9#kLm2Qw', { roles: ['store_keeper', 'supervisor'] });
      expect([...(await loadUserPermissions(ex(), both)).permissions].sort()).toEqual(['inventory.adjust', 'inventory.view']);
      const admin = await mkUser('boss', 'Zx9#kLm2Qw', { roles: ['admin'] });
      expect((await loadUserPermissions(ex(), admin)).permissions.has('inventory.adjust')).toBe(true);
      expect((await loadUserPermissions(ex(), await mkUser('nobody', 'Zx9#kLm2Qw'))).permissions.size).toBe(0);
    });
    it('is additive: a removed grant stays removed, a new permission reaches existing roles', async () => {
      await pg`DELETE FROM role_permissions WHERE role_key = 'supervisor' AND permission_key = 'inventory.adjust'`;
      const input = {
        permissions: [{ key: 'inventory.view', group: 'inventory' }, { key: 'inventory.adjust', group: 'inventory' }, { key: 'inventory.count', group: 'inventory' }],
        grants: { store_keeper: ['inventory.view', 'inventory.count'], supervisor: ['inventory.view', 'inventory.adjust', 'inventory.count'] },
      };
      await syncRolesAndPermissions(ex(), input);
      await syncRolesAndPermissions(ex(), input);
      const sup = (await pg`SELECT permission_key FROM role_permissions WHERE role_key = 'supervisor'`).map((r) => r.permission_key).sort();
      expect(sup).toEqual(['inventory.count', 'inventory.view']);
      const keeper = (await pg`SELECT permission_key FROM role_permissions WHERE role_key = 'store_keeper'`).map((r) => r.permission_key).sort();
      expect(keeper).toEqual(['inventory.count', 'inventory.view']);
    });
  });

  describe('sign-in, lockout and sessions', () => {
    it('signs in, stores only a hash of the token, and resolves the user by cookie token', async () => {
      const id = await mkUser('ravi', 'Zx9#kLm2Qw', { roles: ['store_keeper'] });
      const r = await signIn(ex(), { username: 'RAVI', password: 'Zx9#kLm2Qw', ip: '10.0.0.5', userAgent: 'test', now: T0 });
      if (!r.ok) throw new Error(r.code);
      expect(r.landing).toBe('/inventory/stock');
      expect(r.user.permissions.has('inventory.view')).toBe(true);
      const stored = await pg`SELECT token_hash FROM sessions WHERE user_id = ${id}`;
      expect(stored).toHaveLength(1);
      expect(stored[0]!.token_hash).not.toBe(r.token);
      expect((await userFromToken(ex(), r.token, minutes(1)))?.id).toBe(id);
      expect(await userFromToken(ex(), `${r.token.slice(0, -1)}x`, minutes(1))).toBeNull();
      expect((await pg`SELECT action FROM audit_log WHERE entity_id = ${id}`).map((x) => x.action)).toContain('auth.login');
    });
    it('slides the expiry forward and expires idle sessions', async () => {
      const id = await mkUser('sam', 'Zx9#kLm2Qw');
      const { token } = await createSession(ex(), { userId: id, now: T0, idleHours: 12 });
      expect(await userFromToken(ex(), token, minutes(13 * 60))).toBeNull();
      expect(await userFromToken(ex(), token, minutes(6 * 60))).not.toBeNull();
      expect(await userFromToken(ex(), token, minutes(6 * 60 + 12 * 60 + 1))).toBeNull();
    });
    it('locks after the configured failures, even for the right password, until the time passes', async () => {
      await setting('auth.max_failed_attempts', 3);
      await setting('auth.lockout_minutes', 15);
      const id = await mkUser('lena', 'Zx9#kLm2Qw');
      const wrong = (at: Date) => signIn(ex(), { username: 'lena', password: 'wrong-password-1', now: at });
      expect(await wrong(T0)).toMatchObject({ ok: false, code: 'invalid_credentials' });
      expect(await wrong(T0)).toMatchObject({ ok: false, code: 'invalid_credentials' });
      expect(await wrong(T0)).toMatchObject({ ok: false, code: 'account_locked', params: { until: '2026-06-15T10:15:00.000Z' } });
      expect(await signIn(ex(), { username: 'lena', password: 'Zx9#kLm2Qw', now: minutes(5) })).toMatchObject({ ok: false, code: 'account_locked' });
      expect((await pg`SELECT action FROM audit_log WHERE entity_id = ${id}`).map((x) => x.action)).toContain('auth.account_locked');
      const ok = await signIn(ex(), { username: 'lena', password: 'Zx9#kLm2Qw', now: minutes(16) });
      expect(ok.ok).toBe(true);
      expect((await pg`SELECT failed_attempts, locked_until FROM users WHERE id = ${id}`)[0]).toMatchObject({ failed_attempts: 0, locked_until: null });
    });
    it('does not reveal unknown names, and reports a disabled account only to the right password', async () => {
      expect(await signIn(ex(), { username: 'ghost', password: 'whatever-123', now: T0 })).toMatchObject({ ok: false, code: 'invalid_credentials' });
      await mkUser('dora', 'Zx9#kLm2Qw', { active: false });
      expect(await signIn(ex(), { username: 'dora', password: 'nope-nope-12', now: T0 })).toMatchObject({ ok: false, code: 'invalid_credentials' });
      expect(await signIn(ex(), { username: 'dora', password: 'Zx9#kLm2Qw', now: T0 })).toMatchObject({ ok: false, code: 'account_disabled' });
    });
    it('signs out, and a password change keeps only the current session', async () => {
      const id = await mkUser('pia', 'Zx9#kLm2Qw');
      const one = await signIn(ex(), { username: 'pia', password: 'Zx9#kLm2Qw', now: T0 });
      const two = await signIn(ex(), { username: 'pia', password: 'Zx9#kLm2Qw', now: T0 });
      if (!one.ok || !two.ok) throw new Error('sign-in failed');
      expect(await fails(changePassword(ex(), { userId: id, current: 'wrong-one-123', next: 'Qw8!pLm3Zx' }))).toBe('current_password_wrong');
      expect(await fails(changePassword(ex(), { userId: id, current: 'Zx9#kLm2Qw', next: 'Zx9#kLm2Qw' }))).toBe('password_unchanged');
      expect(await fails(changePassword(ex(), { userId: id, current: 'Zx9#kLm2Qw', next: 'password123' }))).toBe('password_common');
      expect(await fails(changePassword(ex(), { userId: id, current: 'Zx9#kLm2Qw', next: 'short1!' }))).toBe('password_too_short');
      await changePassword(ex(), { userId: id, current: 'Zx9#kLm2Qw', next: 'Qw8!pLm3Zx', token: one.token, now: minutes(1) });
      expect(await userFromToken(ex(), one.token, minutes(2))).not.toBeNull();
      expect(await userFromToken(ex(), two.token, minutes(2))).toBeNull();
      expect((await signIn(ex(), { username: 'pia', password: 'Qw8!pLm3Zx', now: minutes(3) })).ok).toBe(true);
      await signOut(ex(), one.token, { now: minutes(4) });
      expect(await userFromToken(ex(), one.token, minutes(5))).toBeNull();
    });
    it('setPassword applies the configured minimum length', async () => {
      await setting('auth.password_min_length', 14);
      const id = await mkUser('quin', 'Zx9#kLm2Qw');
      expect(await fails(setPassword(ex(), { userId: id, password: 'Qw8!pLm3Zx', mustChange: false, actor: { userId: null, label: 'admin' } }))).toBe('password_too_short');
      await setPassword(ex(), { userId: id, password: 'Qw8!pLm3Zx-long', mustChange: true, actor: { userId: null, label: 'admin' }, now: T0 });
      expect((await pg`SELECT must_change_password FROM users WHERE id = ${id}`)[0]!.must_change_password).toBe(true);
      await pg`DELETE FROM app_settings WHERE key = 'auth.password_min_length'`;
    });
  });

  describe('idempotency claims', () => {
    const id = () => newId();
    it('runs once, answers in_progress while running, then replays the stored answer', async () => {
      const m = id();
      const input = { id: m, userId: null, route: '/api/x', hash: 'h1', now: T0 };
      expect(await beginMutation(ex(), input)).toEqual({ kind: 'run' });
      expect(await beginMutation(ex(), input)).toEqual({ kind: 'in_progress' });
      await storeResponse(ex(), m, 200, { ok: true, data: { n: 1 } });
      expect(await beginMutation(ex(), input)).toEqual({ kind: 'replay', status: 200, body: { ok: true, data: { n: 1 } } });
    });
    it('refuses an id reused for another request or user', async () => {
      const m = id();
      const u = newId();
      await beginMutation(ex(), { id: m, userId: u, route: '/api/x', hash: 'h1', now: T0 });
      expect(await beginMutation(ex(), { id: m, userId: u, route: '/api/x', hash: 'h2', now: T0 })).toEqual({ kind: 'reused' });
      expect(await beginMutation(ex(), { id: m, userId: newId(), route: '/api/x', hash: 'h1', now: T0 })).toEqual({ kind: 'reused' });
      expect(await beginMutation(ex(), { id: m, userId: u, route: '/api/y', hash: 'h1', now: T0 })).toEqual({ kind: 'reused' });
    });
    it('lets a released or abandoned claim run again', async () => {
      const m = id();
      const input = { id: m, userId: null, route: '/api/x', hash: 'h1', now: T0 };
      await beginMutation(ex(), input);
      await releaseMutation(ex(), m);
      expect(await beginMutation(ex(), input)).toEqual({ kind: 'run' });
      expect(await beginMutation(ex(), { ...input, now: minutes(3) })).toEqual({ kind: 'in_progress' });
      expect(await beginMutation(ex(), { ...input, now: minutes(6) })).toEqual({ kind: 'run' });
    });
    it('never overwrites a stored answer and ignores release after completion', async () => {
      const m = id();
      await beginMutation(ex(), { id: m, userId: null, route: '/api/x', hash: 'h1', now: T0 });
      await storeResponse(ex(), m, 422, { ok: false });
      await storeResponse(ex(), m, 200, { ok: true });
      await releaseMutation(ex(), m);
      expect((await pg`SELECT status FROM client_mutations WHERE id = ${m}`)[0]!.status).toBe(422);
    });
  });

  describe('rate limit', () => {
    it('allows the limit, then blocks until the window ends, per key', async () => {
      const input = { key: 'login|1.2.3.4', limit: 3, windowSeconds: 60, now: new Date('2026-06-15T10:00:10.000Z') };
      for (let i = 1; i <= 3; i++) expect(await rateLimit(ex(), input)).toMatchObject({ allowed: true, count: i });
      const blocked = await rateLimit(ex(), input);
      expect(blocked).toMatchObject({ allowed: false, remaining: 0, retryAfterSeconds: 50 });
      expect((await rateLimit(ex(), { ...input, key: 'login|5.6.7.8' })).allowed).toBe(true);
      expect((await rateLimit(ex(), { ...input, now: new Date('2026-06-15T10:01:00.000Z') })).allowed).toBe(true);
    });
  });
});
