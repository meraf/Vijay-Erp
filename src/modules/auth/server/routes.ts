import { serverEnv } from '@/config/env';
import { db, withTx } from '@/db/client';
import { permissionsEntries, roleGrantEntries } from '@/generated/permissions.gen';
import { AppError } from '@/lib/api/errors';
import { apiRoute } from '@/lib/api/route';
import { rateLimit } from '@/lib/api/rate-limit';
import { isCronAuthorized } from '../lib/cron-secret';
import { z } from 'zod';
import { can } from '../lib/types';
import { toClientUser } from '../lib/client-user';
import { postLoginTarget } from '../lib/public-paths';
import { landingPath } from './landing';
import { changePasswordSchema, loginSchema, setupSchema } from '../lib/schemas';
import { clearSessionCookie, setSessionCookie } from './current';
import { readSessionToken } from './cookie';
import { cleanupAuthData } from './cleanup';
import { createFirstAdmin, needsSetup } from './setup';
import { loadAuthSettings } from './settings';
import { changePassword, signIn, signOut } from './users';

const checkQuery = z.object({ permission: z.string().min(3).max(80).regex(/^[a-z_]+(\.[a-z_]+)+$/) });

const STATUS = { invalid_credentials: 422, account_locked: 423, account_disabled: 403 } as const;

/** Counts one attempt per client address and minute; the limit is the `auth.login_attempts_per_minute` setting. */
async function limitAttempts(name: string, ip: string, now: Date, limit: number) {
  const result = await rateLimit(db, { key: `${name}|${ip}`, limit, windowSeconds: 60, now });
  if (!result.allowed) throw Object.assign(new AppError('rate_limited', { retryAfterSeconds: result.retryAfterSeconds }, 429), { retryAfter: result.retryAfterSeconds });
}

/** POST /api/auth/login. Never queued offline: it uses `apiFetch`, which has no outbox. */
export const loginRoute = apiRoute({ auth: 'public', body: loginSchema, idempotent: false }, async ({ body, ip, request, now }) => {
  const settings = await loadAuthSettings(db);
  await limitAttempts('auth.login', ip, now, settings.loginAttemptsPerMinute);
  const result = await signIn(db, { username: body.username, password: body.password, ip: ip === 'unknown' ? null : ip, userAgent: request.headers.get('user-agent'), now });
  if (!result.ok) throw new AppError(result.code, result.params, STATUS[result.code]);
  await setSessionCookie(result.token);
  const redirectTo = postLoginTarget({ next: body.next, landing: result.landing, mustChangePassword: result.user.mustChangePassword });
  return { user: toClientUser(result.user), redirectTo };
});

/** POST /api/auth/logout. Works with an expired session too: it always clears the cookie. */
export const logoutRoute = apiRoute({ auth: 'public', idempotent: false }, async ({ request, ip, now }) => {
  const token = readSessionToken(request.headers.get('cookie'));
  if (token) await signOut(db, token, { ip: ip === 'unknown' ? null : ip, now });
  await clearSessionCookie();
  return { signedOut: true };
});

/** GET /api/auth/session: who is signed in, with the permissions the interface uses to show or hide controls. */
export const sessionRoute = apiRoute({ allowPasswordChange: true }, async ({ user }) => ({ user: toClientUser(user), landing: landingPath(user) }));

/** POST /api/auth/change-password. Other sessions of the user end; this one stays. */
export const changePasswordRoute = apiRoute(
  { body: changePasswordSchema, allowPasswordChange: true, withTx: true, rateLimit: { limit: 10, windowSeconds: 300, per: 'user', name: 'auth.change_password' } },
  async ({ body, user, tx, request, now }) => {
    const token = readSessionToken(request.headers.get('cookie')) ?? undefined;
    await changePassword(tx, { userId: user.id, current: body.current, next: body.next, token, now });
    return { landing: landingPath({ roles: user.roles, permissions: user.permissions }) };
  },
);

/** POST /api/auth/setup: creates the first administrator. Answers `setup_already_done` once any user exists. */
export const setupRoute = apiRoute({ auth: 'public', body: setupSchema, idempotent: false }, async ({ body, ip, request, now }) => {
  const settings = await loadAuthSettings(db);
  await limitAttempts('auth.setup', ip, now, settings.loginAttemptsPerMinute);
  if (!(await needsSetup(db))) throw new AppError('setup_already_done', {}, 409);
  const created = await withTx((tx) =>
    createFirstAdmin(tx, {
      username: body.username, fullName: body.fullName, password: body.password, locale: body.locale,
      givenToken: body.setupToken ?? null, expectedToken: serverEnv().SETUP_TOKEN ?? null,
      seed: { permissions: permissionsEntries, grants: roleGrantEntries }, ip: ip === 'unknown' ? null : ip, userAgent: request.headers.get('user-agent'), now,
    }),
  );
  await setSessionCookie(created.token);
  return { user: toClientUser(created.user), redirectTo: created.landing };
});

/**
 * GET or POST /api/auth/cleanup: removes expired sessions, finished rate-limit windows and old stored answers.
 * Guarded by the CRON_SECRET environment variable (`Authorization: Bearer <secret>` or `X-Cron-Secret`); closed
 * when the variable is not set. Vercel Cron calls it daily (vercel.json); on a plant server use any scheduler.
 */
export const cleanupRoute = apiRoute({ auth: 'public', idempotent: false, skipOriginCheck: true }, async ({ request, now }) => {
  if (!isCronAuthorized(request.headers, serverEnv().CRON_SECRET)) throw new AppError('unauthorized', {}, 401);
  return cleanupAuthData(db, now);
});

/**
 * GET /api/auth/check?permission=<key>: answers 200 when the signed-in user holds the permission and 403 otherwise.
 * It exists so the permission gate can be verified end to end (and by monitoring) with any account.
 */
export const checkRoute = apiRoute({ query: checkQuery }, async ({ query, user }) => {
  const granted = can(user, query.permission);
  if (!granted) throw new AppError('forbidden', { permission: query.permission }, 403);
  return { permission: query.permission, granted };
});
