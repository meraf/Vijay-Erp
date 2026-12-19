import { permissionsEntries } from '@/generated/permissions.gen';
import { AppError } from '@/lib/api/errors';
import { newId } from '@/lib/ids';
import { writeAudit } from '@/modules/audit/server';
import { jsonb, one, rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { type ProfileUpdateInput, type RoleCreateInput, type RoleUpdateInput, type UserCreateInput, type UserListQuery, type UserUpdateInput } from '../lib/admin-schemas';
import { diffPermissions, generateTemporaryPassword, guardUserChange, RESERVED_ROLE_KEYS, ungrantable } from '../lib/admin-rules';
import { checkPassword } from '../lib/password';
import { ADMIN_ROLE, type Locale } from '../lib/types';
import { ROLE_KEYS } from '../lib/roles';
import { hashPassword } from './password-hash';
import { revokeUserSessions } from './session';
import { loadAuthSettings } from './settings';
import { setPassword } from './users';

/** Who is acting. Built by the routes from the session; services never read cookies. */
export interface AdminCtx {
  actor: { userId: string; label: string; isAdmin: boolean; permissions: ReadonlySet<string> };
  now: Date;
  ip?: string | null;
  mutationId?: string | null;
}

export interface UserRecord {
  id: string; username: string; fullName: string; email: string | null; locale: Locale;
  isActive: boolean; mustChangePassword: boolean; locked: boolean; lastLoginAt: string | null; createdAt: string; roles: string[];
}
export interface RoleRecord {
  key: string; names: Record<string, string>; description: string; isSystem: boolean; userCount: number; permissionCount: number;
}
export interface PermissionRecord { key: string; group: string }

const ISO = `'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'`;
const USER_LOCK = 727276;
const escapeLike = (text: string) => text.replace(/[\\%_]/g, (m) => `\\${m}`);
const inList = (values: readonly string[]) => sql.join(values.map((v) => sql`${v}`), sql`, `);

/** Uniform random integer in [0, max) from the platform's secure generator (rejection sampling, no modulo bias). */
export function secureRandomInt(max: number): number {
  const limit = Math.floor(0x1_0000_0000 / max) * max;
  const buffer = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buffer);
    if (buffer[0]! < limit) return buffer[0]! % max;
  }
}

async function temporaryPassword(executor: Executor, who: { username: string; fullName: string }): Promise<string> {
  const settings = await loadAuthSettings(executor);
  for (let attempt = 0; attempt < 20; attempt++) {
    const candidate = generateTemporaryPassword(secureRandomInt, Math.max(12, settings.passwordMinLength + 2));
    if (!checkPassword(candidate, { minLength: settings.passwordMinLength, username: who.username, fullName: who.fullName })) return candidate;
  }
  throw new AppError('server_error', {}, 500);
}

const userColumns = (stamp: string) => sql`
  u.id::text AS id, u.username::text AS username, u.full_name AS "fullName", u.email::text AS email, u.locale,
  u.is_active AS "isActive", u.must_change_password AS "mustChangePassword",
  (u.locked_until IS NOT NULL AND u.locked_until > ${stamp}::timestamptz) AS locked,
  to_char(u.last_login_at AT TIME ZONE 'UTC', ${sql.raw(ISO)}) AS "lastLoginAt",
  to_char(u.created_at AT TIME ZONE 'UTC', ${sql.raw(ISO)}) AS "createdAt",
  (SELECT COALESCE(json_agg(ur.role_key ORDER BY ur.role_key), '[]'::json) FROM user_roles ur WHERE ur.user_id = u.id) AS roles`;

export async function listUsers(executor: Executor, query: UserListQuery, now = new Date()): Promise<{ rows: UserRecord[]; total: number; page: number; pageSize: number }> {
  const stamp = now.toISOString();
  const where = [sql`TRUE`];
  if (query.q) {
    const like = `%${escapeLike(query.q)}%`;
    where.push(sql`(u.full_name ILIKE ${like} OR u.username::text ILIKE ${like} OR COALESCE(u.email::text, '') ILIKE ${like})`);
  }
  if (query.role) where.push(sql`EXISTS (SELECT 1 FROM user_roles x WHERE x.user_id = u.id AND x.role_key = ${query.role})`);
  if (query.status === 'active') where.push(sql`u.is_active`);
  if (query.status === 'inactive') where.push(sql`NOT u.is_active`);
  if (query.status === 'locked') where.push(sql`(u.locked_until IS NOT NULL AND u.locked_until > ${stamp}::timestamptz)`);
  const clause = sql.join(where, sql` AND `);
  const orderBy = { fullName: 'lower(u.full_name)', username: 'u.username', lastLoginAt: 'u.last_login_at', createdAt: 'u.created_at' }[query.sort];
  const direction = query.dir === 'desc' ? 'DESC' : 'ASC';
  const total = (await one<{ n: number }>(executor, sql`SELECT count(*)::int AS n FROM users u WHERE ${clause}`))?.n ?? 0;
  const page = Math.min(query.page, Math.max(1, Math.ceil(total / query.pageSize)));
  const list = await rows<UserRecord>(executor, sql`
    SELECT ${userColumns(stamp)} FROM users u WHERE ${clause}
    ORDER BY ${sql.raw(orderBy)} ${sql.raw(direction)} NULLS LAST, u.id LIMIT ${query.pageSize} OFFSET ${(page - 1) * query.pageSize}`);
  return { rows: list, total, page, pageSize: query.pageSize };
}

export async function getUser(executor: Executor, id: string, now = new Date()): Promise<UserRecord & { sessions: number }> {
  const row = await one<UserRecord>(executor, sql`SELECT ${userColumns(now.toISOString())} FROM users u WHERE u.id = ${id}::uuid`);
  if (!row) throw new AppError('user_not_found', {}, 404);
  const sessions = (await one<{ n: number }>(executor, sql`SELECT count(*)::int AS n FROM sessions WHERE user_id = ${id}::uuid AND expires_at > ${now.toISOString()}::timestamptz`))?.n ?? 0;
  return { ...row, sessions };
}

async function lockUsers(tx: Executor) {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(${USER_LOCK})`);
}
async function activeAdminCount(tx: Executor): Promise<number> {
  return (await one<{ n: number }>(tx, sql`SELECT count(*)::int AS n FROM users u JOIN user_roles ur ON ur.user_id = u.id AND ur.role_key = ${ADMIN_ROLE} WHERE u.is_active`))?.n ?? 0;
}
async function loadTarget(tx: Executor, id: string, now: Date) {
  const row = await one<UserRecord>(tx, sql`SELECT ${userColumns(now.toISOString())} FROM users u WHERE u.id = ${id}::uuid FOR UPDATE OF u`);
  if (!row) throw new AppError('user_not_found', {}, 404);
  return row;
}

/** Roles must exist, and a non-administrator may only give roles whose permissions they hold themselves. */
async function assertAssignable(tx: Executor, ctx: AdminCtx, roles: readonly string[]) {
  if (roles.length === 0) return;
  const found = await rows<{ key: string }>(tx, sql`SELECT key FROM roles WHERE key IN (${inList(roles)})`);
  const missing = roles.filter((r) => !found.some((f) => f.key === r));
  if (missing.length) throw new AppError('unknown_role', { roles: missing.join(', ') }, 422);
  if (ctx.actor.isAdmin) return;
  const perms = await rows<{ key: string }>(tx, sql`SELECT DISTINCT permission_key AS key FROM role_permissions WHERE role_key IN (${inList(roles)})`);
  const blocked = ungrantable(ctx.actor, perms.map((p) => p.key));
  if (blocked.length) throw new AppError('cannot_grant_permissions', { count: blocked.length }, 403);
}

function guard(ctx: AdminCtx, target: UserRecord, activeAdmins: number, change: { deactivate?: boolean; roles?: readonly string[] }) {
  const code = guardUserChange({ actor: { id: ctx.actor.userId, isAdmin: ctx.actor.isAdmin }, target: { id: target.id, roles: target.roles, isActive: target.isActive }, activeAdmins, change });
  if (code) throw new AppError(code, {}, code === 'admin_restricted' ? 403 : 409);
}

const audit = (tx: Executor, ctx: AdminCtx, action: string, entityId: string, extra: { summary?: unknown; before?: unknown; after?: unknown; entityType?: string } = {}) =>
  writeAudit(tx, { action, entityType: extra.entityType ?? 'user', entityId, at: ctx.now, ip: ctx.ip ?? null, actor: { userId: ctx.actor.userId, label: ctx.actor.label }, clientMutationId: ctx.mutationId ?? null, summary: extra.summary, before: extra.before, after: extra.after });

export async function createUser(tx: Executor, input: UserCreateInput, ctx: AdminCtx): Promise<{ user: UserRecord; temporaryPassword: string }> {
  await lockUsers(tx);
  if (input.roles.includes(ADMIN_ROLE) && !ctx.actor.isAdmin) throw new AppError('admin_restricted', {}, 403);
  if (await one(tx, sql`SELECT 1 FROM users WHERE username = ${input.username}`)) throw new AppError('username_taken', {}, 409);
  await assertAssignable(tx, ctx, input.roles);
  const password = await temporaryPassword(tx, input);
  const id = newId();
  await tx.execute(sql`
    INSERT INTO users (id, username, email, full_name, password_hash, locale, is_active, must_change_password, created_by)
    VALUES (${id}::uuid, ${input.username}, ${input.email || null}, ${input.fullName}, ${await hashPassword(password)}, ${input.locale}, true, true, ${ctx.actor.userId}::uuid)`);
  for (const role of new Set(input.roles)) await tx.execute(sql`INSERT INTO user_roles (user_id, role_key) VALUES (${id}::uuid, ${role})`);
  const user = await loadTarget(tx, id, ctx.now);
  await audit(tx, ctx, 'users.create', id, { after: { username: user.username, fullName: user.fullName, email: user.email, locale: user.locale, roles: user.roles } });
  return { user, temporaryPassword: password };
}

export async function updateUser(tx: Executor, id: string, patch: UserUpdateInput, ctx: AdminCtx): Promise<UserRecord> {
  await lockUsers(tx);
  const before = await loadTarget(tx, id, ctx.now);
  guard(ctx, before, await activeAdminCount(tx), {});
  await tx.execute(sql`
    UPDATE users SET full_name = ${patch.fullName ?? before.fullName}, email = ${patch.email === undefined ? before.email : patch.email || null}, locale = ${patch.locale ?? before.locale}
    WHERE id = ${id}::uuid`);
  const after = await loadTarget(tx, id, ctx.now);
  await audit(tx, ctx, 'users.update', id, { before: { fullName: before.fullName, email: before.email, locale: before.locale }, after: { fullName: after.fullName, email: after.email, locale: after.locale } });
  return after;
}

/** Turning a user off ends their sessions at once. Turning one on also clears a lockout from failed sign-ins. */
export async function setUserActive(tx: Executor, id: string, active: boolean, ctx: AdminCtx): Promise<UserRecord> {
  await lockUsers(tx);
  const before = await loadTarget(tx, id, ctx.now);
  guard(ctx, before, await activeAdminCount(tx), { deactivate: !active });
  if (before.isActive === active && !(active && before.locked)) return before;
  await tx.execute(sql`UPDATE users SET is_active = ${active}, failed_attempts = CASE WHEN ${active} THEN 0 ELSE failed_attempts END, locked_until = CASE WHEN ${active} THEN NULL ELSE locked_until END WHERE id = ${id}::uuid`);
  if (!active) await revokeUserSessions(tx, id);
  await audit(tx, ctx, active ? 'users.activate' : 'users.deactivate', id, { summary: { username: before.username, wasLocked: before.locked } });
  return loadTarget(tx, id, ctx.now);
}

export async function setUserRoles(tx: Executor, id: string, roles: readonly string[], ctx: AdminCtx): Promise<UserRecord> {
  await lockUsers(tx);
  const before = await loadTarget(tx, id, ctx.now);
  const next = [...new Set(roles)].sort();
  guard(ctx, before, await activeAdminCount(tx), { roles: next });
  const { added, removed } = diffPermissions(before.roles, next);
  if (added.length === 0 && removed.length === 0) return before;
  await assertAssignable(tx, ctx, added);
  for (const role of removed) await tx.execute(sql`DELETE FROM user_roles WHERE user_id = ${id}::uuid AND role_key = ${role}`);
  for (const role of added) await tx.execute(sql`INSERT INTO user_roles (user_id, role_key) VALUES (${id}::uuid, ${role}) ON CONFLICT DO NOTHING`);
  await audit(tx, ctx, 'users.roles', id, { before: { roles: before.roles }, after: { roles: next }, summary: { added, removed } });
  return loadTarget(tx, id, ctx.now);
}

/** New temporary password, shown once by the caller. The user must change it at the next sign-in; their sessions end. */
export async function resetUserPassword(tx: Executor, id: string, ctx: AdminCtx): Promise<{ temporaryPassword: string }> {
  await lockUsers(tx);
  const target = await loadTarget(tx, id, ctx.now);
  guard(ctx, target, await activeAdminCount(tx), {});
  const password = await temporaryPassword(tx, target);
  await setPassword(tx, { userId: id, password, mustChange: true, actor: { userId: ctx.actor.userId, label: ctx.actor.label }, now: ctx.now, reason: 'admin_reset' });
  return { temporaryPassword: password };
}

export async function forceLogout(tx: Executor, id: string, ctx: AdminCtx): Promise<{ ended: number }> {
  if (id === ctx.actor.userId) throw new AppError('cannot_logout_self', {}, 409);
  const target = await loadTarget(tx, id, ctx.now);
  guard(ctx, target, await activeAdminCount(tx), {});
  const ended = (await one<{ n: number }>(tx, sql`SELECT count(*)::int AS n FROM sessions WHERE user_id = ${id}::uuid`))?.n ?? 0;
  await revokeUserSessions(tx, id);
  await audit(tx, ctx, 'users.force_logout', id, { summary: { ended } });
  return { ended };
}

// --- roles -----------------------------------------------------------------------------------------------------------

const roleOrder = (key: string) => {
  const i = ROLE_KEYS.indexOf(key as (typeof ROLE_KEYS)[number]);
  return i < 0 ? 999 : i;
};

export async function listRoles(executor: Executor): Promise<RoleRecord[]> {
  const list = await rows<RoleRecord>(executor, sql`
    SELECT r.key, r.names, COALESCE(r.description, '') AS description, r.is_system AS "isSystem",
      (SELECT count(*)::int FROM user_roles ur WHERE ur.role_key = r.key) AS "userCount",
      CASE WHEN r.key = ${ADMIN_ROLE} THEN (SELECT count(*)::int FROM permissions) ELSE (SELECT count(*)::int FROM role_permissions rp WHERE rp.role_key = r.key) END AS "permissionCount"
    FROM roles r`);
  return list.sort((a, b) => roleOrder(a.key) - roleOrder(b.key) || a.key.localeCompare(b.key));
}

/** Every registered permission, groups in the order the modules declare them. */
export async function listPermissions(executor: Executor): Promise<PermissionRecord[]> {
  const list = await rows<PermissionRecord>(executor, sql`SELECT key, "group" FROM permissions`);
  const order = new Map<string, number>();
  permissionsEntries.forEach((p, i) => { if (!order.has(p.group)) order.set(p.group, i); });
  return list.sort((a, b) => (order.get(a.group) ?? 9999) - (order.get(b.group) ?? 9999) || a.group.localeCompare(b.group) || a.key.localeCompare(b.key));
}

export async function getRole(executor: Executor, key: string): Promise<RoleRecord & { permissions: string[]; implicit: boolean }> {
  const role = (await listRoles(executor)).find((r) => r.key === key);
  if (!role) throw new AppError('role_not_found', {}, 404);
  const implicit = key === ADMIN_ROLE;
  const granted = await rows<{ key: string }>(executor, implicit ? sql`SELECT key FROM permissions ORDER BY key` : sql`SELECT permission_key AS key FROM role_permissions WHERE role_key = ${key} ORDER BY permission_key`);
  return { ...role, permissions: granted.map((g) => g.key), implicit };
}

async function assertKnownPermissions(tx: Executor, keys: readonly string[]) {
  if (keys.length === 0) return;
  const found = new Set((await rows<{ key: string }>(tx, sql`SELECT key FROM permissions WHERE key IN (${inList(keys)})`)).map((r) => r.key));
  const unknown = keys.filter((k) => !found.has(k));
  if (unknown.length) throw new AppError('unknown_permission', { permissions: unknown.slice(0, 5).join(', ') }, 422);
}

const cleanNames = (names: RoleUpdateInput['names']) => Object.fromEntries(Object.entries(names).filter(([, v]) => typeof v === 'string' && v.trim() !== '')) as Record<string, string>;

export async function createRole(tx: Executor, input: RoleCreateInput, ctx: AdminCtx) {
  if (RESERVED_ROLE_KEYS.has(input.key) || ROLE_KEYS.includes(input.key as never)) throw new AppError('role_reserved_key', {}, 422);
  if (await one(tx, sql`SELECT 1 FROM roles WHERE key = ${input.key}`)) throw new AppError('role_exists', {}, 409);
  const permissions = [...new Set(input.permissions)].sort();
  await assertKnownPermissions(tx, permissions);
  const blocked = ungrantable(ctx.actor, permissions);
  if (blocked.length) throw new AppError('cannot_grant_permissions', { count: blocked.length }, 403);
  await tx.execute(sql`INSERT INTO roles (key, names, description, is_system) VALUES (${input.key}, ${jsonb(cleanNames(input.names))}, ${input.description || null}, false)`);
  for (const key of permissions) await tx.execute(sql`INSERT INTO role_permissions (role_key, permission_key) VALUES (${input.key}, ${key})`);
  await audit(tx, ctx, 'roles.create', input.key, { entityType: 'role', after: { names: cleanNames(input.names), description: input.description, permissions } });
  return getRole(tx, input.key);
}

export async function updateRole(tx: Executor, key: string, input: RoleUpdateInput, ctx: AdminCtx) {
  const before = await getRole(tx, key);
  if (before.isSystem) throw new AppError('role_system_locked', {}, 409);
  await tx.execute(sql`UPDATE roles SET names = ${jsonb(cleanNames(input.names))}, description = ${input.description || null} WHERE key = ${key}`);
  await audit(tx, ctx, 'roles.update', key, { entityType: 'role', before: { names: before.names, description: before.description }, after: { names: cleanNames(input.names), description: input.description } });
  return getRole(tx, key);
}

export async function deleteRole(tx: Executor, key: string, ctx: AdminCtx): Promise<{ deleted: true }> {
  const role = await getRole(tx, key);
  if (role.isSystem) throw new AppError('role_system_locked', {}, 409);
  if (role.userCount > 0) throw new AppError('role_in_use', { count: role.userCount }, 409);
  await tx.execute(sql`DELETE FROM roles WHERE key = ${key}`);
  await audit(tx, ctx, 'roles.delete', key, { entityType: 'role', before: { names: role.names, permissions: role.permissions } });
  return { deleted: true };
}

/** Replaces the whole grant set of a role. `admin` is implicit and cannot be edited; the others (system or custom) can. */
export async function setRolePermissions(tx: Executor, key: string, permissions: readonly string[], ctx: AdminCtx) {
  if (key === ADMIN_ROLE) throw new AppError('role_admin_fixed', {}, 409);
  const before = await getRole(tx, key);
  const next = [...new Set(permissions)].sort();
  await assertKnownPermissions(tx, next);
  const { added, removed } = diffPermissions(before.permissions, next);
  if (added.length === 0 && removed.length === 0) return before;
  const blocked = ungrantable(ctx.actor, added);
  if (blocked.length) throw new AppError('cannot_grant_permissions', { count: blocked.length }, 403);
  for (const perm of removed) await tx.execute(sql`DELETE FROM role_permissions WHERE role_key = ${key} AND permission_key = ${perm}`);
  for (const perm of added) await tx.execute(sql`INSERT INTO role_permissions (role_key, permission_key) VALUES (${key}, ${perm}) ON CONFLICT DO NOTHING`);
  await audit(tx, ctx, 'roles.permissions', key, { entityType: 'role', summary: { added, removed, total: next.length } });
  return getRole(tx, key);
}

// --- profile ---------------------------------------------------------------------------------------------------------

export async function getProfile(executor: Executor, userId: string, now = new Date()) {
  const user = await getUser(executor, userId, now);
  const roleList = await listRoles(executor);
  return { ...user, roleNames: user.roles.map((key) => ({ key, names: roleList.find((r) => r.key === key)?.names ?? { en: key } })) };
}

export async function updateProfile(tx: Executor, userId: string, input: ProfileUpdateInput, ctx: AdminCtx) {
  const before = await loadTarget(tx, userId, ctx.now);
  await tx.execute(sql`UPDATE users SET full_name = ${input.fullName}, email = ${input.email || null}, locale = ${input.locale} WHERE id = ${userId}::uuid`);
  await audit(tx, ctx, 'users.profile_update', userId, { before: { fullName: before.fullName, email: before.email, locale: before.locale }, after: { fullName: input.fullName, email: input.email || null, locale: input.locale } });
  return getProfile(tx, userId, ctx.now);
}
