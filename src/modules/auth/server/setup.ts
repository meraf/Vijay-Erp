import { AppError } from '@/lib/api/errors';
import { newId } from '@/lib/ids';
import { writeAudit } from '@/modules/audit/server';
import { one, sql, type Executor } from '@/modules/inventory/server/sql';
import { checkPassword } from '../lib/password';
import { constantTimeEqual } from '../lib/secure';
import { landingFor } from '../lib/roles';
import type { Locale, SessionUser } from '../lib/types';
import { hashPassword } from './password-hash';
import { createSession, loadUserPermissions } from './session';
import { syncRolesAndPermissions, type SeedInput } from './seed';
import { loadAuthSettings } from './settings';

/** Serialises first-run setup so two browsers cannot both create an administrator. */
export const SETUP_LOCK = 727276;

/** True while the users table is empty: the only time /setup may be used. */
export async function needsSetup(executor: Executor): Promise<boolean> {
  const row = await one<{ n: number }>(executor, sql`SELECT count(*)::int AS n FROM users`);
  return Number(row?.n ?? 0) === 0;
}

export interface FirstAdminInput {
  username: string;
  fullName: string;
  password: string;
  locale: Locale;
  /** What the person typed, and what the server expects (SETUP_TOKEN). No expected token means none is asked for. */
  givenToken?: string | null;
  expectedToken?: string | null;
  seed: SeedInput;
  ip?: string | null;
  userAgent?: string | null;
  now?: Date;
}

/**
 * Creates the first administrator, seeds roles and permissions, and signs the person in. Runs in the caller's
 * transaction. Fails with `setup_already_done` (409) once any user exists.
 */
export async function createFirstAdmin(tx: Executor, input: FirstAdminInput): Promise<{ user: SessionUser; token: string; expiresAt: Date; landing: string }> {
  const now = input.now ?? new Date();
  await tx.execute(sql`SELECT pg_advisory_xact_lock(${SETUP_LOCK})`);
  if (!(await needsSetup(tx))) throw new AppError('setup_already_done', {}, 409);
  if (input.expectedToken && !constantTimeEqual(input.givenToken ?? '', input.expectedToken)) throw new AppError('setup_token_invalid', {}, 403);

  const settings = await loadAuthSettings(tx);
  const username = input.username.trim();
  const problem = checkPassword(input.password, { minLength: settings.passwordMinLength, username, fullName: input.fullName });
  if (problem) throw new AppError(problem.code, problem.params, 422);

  await syncRolesAndPermissions(tx, input.seed);
  const id = newId();
  await tx.execute(sql`
    INSERT INTO users (id, username, full_name, password_hash, locale, is_active, must_change_password)
    VALUES (${id}::uuid, ${username}, ${input.fullName.trim()}, ${await hashPassword(input.password)}, ${input.locale}, true, false)`);
  await tx.execute(sql`INSERT INTO user_roles (user_id, role_key) VALUES (${id}::uuid, 'admin')`);
  await writeAudit(tx, { action: 'auth.setup', entityType: 'user', entityId: id, at: now, ip: input.ip ?? null, actor: { userId: id, label: input.fullName.trim() }, summary: { username, role: 'admin' } });

  const session = await createSession(tx, { userId: id, now, idleHours: settings.sessionIdleHours, userAgent: input.userAgent, ip: input.ip });
  const { roles, permissions } = await loadUserPermissions(tx, id);
  const user: SessionUser = { id, username, fullName: input.fullName.trim(), locale: input.locale, roles, permissions, mustChangePassword: false };
  return { user, token: session.token, expiresAt: session.expiresAt, landing: landingFor({ roles, permissions }) };
}
