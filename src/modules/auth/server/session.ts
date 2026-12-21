import { newId } from '@/lib/ids';
import { one, rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { hashSessionToken, newSessionToken } from '../lib/secure';
import { ADMIN_ROLE, type Locale, type SessionUser } from '../lib/types';
import { loadAuthSettings } from './settings';

export async function createSession(executor: Executor, input: { userId: string; now: Date; idleHours: number; userAgent?: string | null; ip?: string | null }) {
  const token = newSessionToken();
  const expiresAt = new Date(input.now.getTime() + input.idleHours * 3600_000);
  await executor.execute(sql`
    INSERT INTO sessions (id, token_hash, user_id, expires_at, last_seen_at, user_agent, ip)
    VALUES (${newId()}::uuid, ${await hashSessionToken(token)}, ${input.userId}::uuid, ${expiresAt.toISOString()}::timestamptz, ${input.now.toISOString()}::timestamptz,
      ${input.userAgent?.slice(0, 300) ?? null}, ${input.ip ?? null})`);
  return { token, expiresAt };
}

/** Every role key of the user and the union of their permissions. `admin` receives every registered permission. */
export async function loadUserPermissions(executor: Executor, userId: string): Promise<{ roles: string[]; permissions: Set<string> }> {
  const roles = (await rows<{ key: string }>(executor, sql`SELECT role_key AS key FROM user_roles WHERE user_id = ${userId}::uuid ORDER BY role_key`)).map((r) => r.key);
  const granted = roles.includes(ADMIN_ROLE)
    ? await rows<{ key: string }>(executor, sql`SELECT key FROM permissions`)
    : await rows<{ key: string }>(executor, sql`SELECT DISTINCT rp.permission_key AS key FROM user_roles ur JOIN role_permissions rp ON rp.role_key = ur.role_key WHERE ur.user_id = ${userId}::uuid`);
  return { roles, permissions: new Set(granted.map((r) => r.key)) };
}

interface SessionRow {
  sessionId: string; id: string; username: string; fullName: string; locale: Locale; mustChangePassword: boolean; stale: boolean;
  roles: string[]; permissions: string[];
}
const TOUCH_AFTER_SECONDS = 300;

/**
 * Resolves a cookie token to the signed-in user, or null (unknown, expired, user disabled). Pushes the expiry
 * forward (sliding window) at most every five minutes, so reads stay cheap.
 *
 * One query returns the session, the user, the roles and the permissions: every page and API call starts here, so a
 * single round trip to the database (instead of three in a row) is the cheapest speed-up in the application.
 */
export async function userFromToken(executor: Executor, token: string, now: Date = new Date()): Promise<SessionUser | null> {
  const stamp = now.toISOString();
  const row = await one<SessionRow>(executor, sql`
    SELECT s.id::text AS "sessionId", u.id::text AS id, u.username::text AS username, u.full_name AS "fullName", u.locale,
      u.must_change_password AS "mustChangePassword",
      s.last_seen_at < ${stamp}::timestamptz - make_interval(secs => ${TOUCH_AFTER_SECONDS}::int) AS stale,
      COALESCE((SELECT array_agg(ur.role_key::text ORDER BY ur.role_key) FROM user_roles ur WHERE ur.user_id = u.id), '{}'::text[]) AS roles,
      CASE WHEN EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id = u.id AND ur.role_key = ${ADMIN_ROLE})
        THEN COALESCE((SELECT array_agg(p.key::text) FROM permissions p), '{}'::text[])
        ELSE COALESCE((SELECT array_agg(DISTINCT rp.permission_key::text) FROM user_roles ur JOIN role_permissions rp ON rp.role_key = ur.role_key WHERE ur.user_id = u.id), '{}'::text[])
      END AS permissions
    FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ${await hashSessionToken(token)} AND s.expires_at > ${stamp}::timestamptz AND u.is_active`);
  if (!row) return null;
  if (row.stale) {
    const { sessionIdleHours } = await loadAuthSettings(executor);
    await executor.execute(sql`UPDATE sessions SET last_seen_at = ${stamp}::timestamptz, expires_at = ${new Date(now.getTime() + sessionIdleHours * 3600_000).toISOString()}::timestamptz WHERE id = ${row.sessionId}::uuid`);
  }
  return { id: row.id, username: row.username, fullName: row.fullName, locale: row.locale, mustChangePassword: row.mustChangePassword, roles: row.roles, permissions: new Set(row.permissions) };
}

/** Ends one session. Returns the user it belonged to, if it existed. */
export async function revokeSession(executor: Executor, token: string): Promise<{ userId: string; fullName: string } | null> {
  const row = await one<{ userId: string; fullName: string }>(executor, sql`
    DELETE FROM sessions s USING users u WHERE s.token_hash = ${await hashSessionToken(token)} AND u.id = s.user_id
    RETURNING u.id::text AS "userId", u.full_name AS "fullName"`);
  return row ?? null;
}

/** Ends every session of a user, optionally keeping the one that is making the call. */
export async function revokeUserSessions(executor: Executor, userId: string, keepToken?: string): Promise<void> {
  const keep = keepToken ? await hashSessionToken(keepToken) : null;
  await executor.execute(sql`DELETE FROM sessions WHERE user_id = ${userId}::uuid AND (${keep}::text IS NULL OR token_hash <> ${keep}::text)`);
}

export async function purgeExpiredSessions(executor: Executor, now: Date = new Date()): Promise<void> {
  await executor.execute(sql`DELETE FROM sessions WHERE expires_at < ${now.toISOString()}::timestamptz`);
}
