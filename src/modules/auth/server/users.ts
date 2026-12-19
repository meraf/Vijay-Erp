import { AppError } from '@/lib/api/errors';
import { writeAudit } from '@/modules/audit/server';
import { one, sql, type Executor } from '@/modules/inventory/server/sql';
import { afterFailure } from '../lib/lockout';
import { checkPassword } from '../lib/password';
import { landingFor } from '../lib/roles';
import type { Locale, SessionUser } from '../lib/types';
import { hashPassword, verifyAgainstDummy, verifyPassword } from './password-hash';
import { createSession, loadUserPermissions, revokeSession, revokeUserSessions } from './session';
import { loadAuthSettings } from './settings';

export type SignInResult =
  | { ok: true; token: string; expiresAt: Date; user: SessionUser; landing: string }
  | { ok: false; code: 'invalid_credentials' | 'account_disabled'; params: Record<string, never> }
  | { ok: false; code: 'account_locked'; params: { until: string } };

interface LoginRow {
  id: string; username: string; fullName: string; passwordHash: string; locale: Locale; isActive: boolean; mustChangePassword: boolean;
  failedAttempts: number; locked: boolean; lockedUntil: string | null;
}

/**
 * Checks a username and password. Failures are returned, not thrown, so the failed-attempt counter commits even when
 * the caller runs inside a transaction. Pass the global `db` or a transaction you commit regardless of the result.
 */
export async function signIn(executor: Executor, input: { username: string; password: string; ip?: string | null; userAgent?: string | null; now?: Date }): Promise<SignInResult> {
  const now = input.now ?? new Date();
  const stamp = now.toISOString();
  const settings = await loadAuthSettings(executor);
  const user = await one<LoginRow>(executor, sql`
    SELECT id::text AS id, username::text AS username, full_name AS "fullName", password_hash AS "passwordHash", locale, is_active AS "isActive",
      must_change_password AS "mustChangePassword", failed_attempts AS "failedAttempts",
      (locked_until IS NOT NULL AND locked_until > ${stamp}::timestamptz) AS locked,
      to_char(locked_until AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "lockedUntil"
    FROM users WHERE username = ${input.username.trim()}`);
  if (!user) {
    await verifyAgainstDummy(input.password);
    return { ok: false, code: 'invalid_credentials', params: {} };
  }
  if (user.locked) return { ok: false, code: 'account_locked', params: { until: user.lockedUntil! } };

  if (!(await verifyPassword(input.password, user.passwordHash))) {
    const next = afterFailure(user.failedAttempts, now, { maxAttempts: settings.maxFailedAttempts, lockoutMinutes: settings.lockoutMinutes });
    await executor.execute(sql`UPDATE users SET failed_attempts = ${next.failedAttempts}, locked_until = ${next.lockedUntil?.toISOString() ?? null}::timestamptz WHERE id = ${user.id}::uuid`);
    if (next.lockedUntil) {
      await writeAudit(executor, {
        action: 'auth.account_locked', entityType: 'user', entityId: user.id, at: now, ip: input.ip ?? null,
        actor: { userId: user.id, label: user.fullName }, summary: { until: next.lockedUntil.toISOString(), minutes: settings.lockoutMinutes },
      });
      return { ok: false, code: 'account_locked', params: { until: next.lockedUntil.toISOString() } };
    }
    return { ok: false, code: 'invalid_credentials', params: {} };
  }
  if (!user.isActive) return { ok: false, code: 'account_disabled', params: {} };

  await executor.execute(sql`UPDATE users SET failed_attempts = 0, locked_until = NULL, last_login_at = ${stamp}::timestamptz WHERE id = ${user.id}::uuid`);
  const session = await createSession(executor, { userId: user.id, now, idleHours: settings.sessionIdleHours, userAgent: input.userAgent, ip: input.ip });
  const { roles, permissions } = await loadUserPermissions(executor, user.id);
  await writeAudit(executor, { action: 'auth.login', entityType: 'user', entityId: user.id, at: now, ip: input.ip ?? null, actor: { userId: user.id, label: user.fullName }, summary: { roles } });
  return {
    ok: true, token: session.token, expiresAt: session.expiresAt, landing: landingFor({ roles, permissions }),
    user: { id: user.id, username: user.username, fullName: user.fullName, locale: user.locale, mustChangePassword: user.mustChangePassword, roles, permissions },
  };
}

export async function signOut(executor: Executor, token: string, input: { ip?: string | null; now?: Date } = {}): Promise<void> {
  const ended = await revokeSession(executor, token);
  if (ended) await writeAudit(executor, { action: 'auth.logout', entityType: 'user', entityId: ended.userId, at: input.now ?? new Date(), ip: input.ip ?? null, actor: { userId: ended.userId, label: ended.fullName } });
}

async function assertAcceptable(executor: Executor, userId: string, password: string) {
  const [settings, user] = await Promise.all([
    loadAuthSettings(executor),
    one<{ username: string; fullName: string }>(executor, sql`SELECT username::text AS username, full_name AS "fullName" FROM users WHERE id = ${userId}::uuid`),
  ]);
  if (!user) throw new AppError('user_not_found', {}, 404);
  const problem = checkPassword(password, { minLength: settings.passwordMinLength, username: user.username, fullName: user.fullName });
  if (problem) throw new AppError(problem.code, problem.params, 422);
  return user;
}

/** Sets a password after checking the policy. Used by change-password, admin reset and seeding. Ends the user's other sessions. */
export async function setPassword(executor: Executor, input: { userId: string; password: string; mustChange: boolean; actor: { userId: string | null; label: string }; now?: Date; keepToken?: string; reason?: string }): Promise<void> {
  const now = input.now ?? new Date();
  await assertAcceptable(executor, input.userId, input.password);
  await executor.execute(sql`UPDATE users SET password_hash = ${await hashPassword(input.password)}, must_change_password = ${input.mustChange}, failed_attempts = 0, locked_until = NULL WHERE id = ${input.userId}::uuid`);
  await revokeUserSessions(executor, input.userId, input.keepToken);
  await writeAudit(executor, {
    action: 'auth.password_set', entityType: 'user', entityId: input.userId, at: now, actor: input.actor, reason: input.reason ?? null, summary: { mustChange: input.mustChange },
  });
}

/** The signed-in user changes their own password. The current password is required and the new one must differ. */
export async function changePassword(executor: Executor, input: { userId: string; current: string; next: string; token?: string; now?: Date }): Promise<void> {
  const row = await one<{ passwordHash: string; fullName: string }>(executor, sql`SELECT password_hash AS "passwordHash", full_name AS "fullName" FROM users WHERE id = ${input.userId}::uuid AND is_active`);
  if (!row || !(await verifyPassword(input.current, row.passwordHash))) throw new AppError('current_password_wrong', {}, 422);
  if (input.current === input.next) throw new AppError('password_unchanged', {}, 422);
  await setPassword(executor, { userId: input.userId, password: input.next, mustChange: false, actor: { userId: input.userId, label: row.fullName }, now: input.now, keepToken: input.token });
}
