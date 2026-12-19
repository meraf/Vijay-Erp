import { serverEnv } from '@/config/env';
import { db, withTx } from '@/db/client';
import { permissionsEntries, roleGrantEntries } from '@/generated/permissions.gen';
import { AppError } from '@/lib/api/errors';
import { apiRoute } from '@/lib/api/route';
import { rateLimit } from '@/lib/api/rate-limit';
import { toClientUser } from '../lib/client-user';
import { postLoginTarget } from '../lib/public-paths';
import { landingFor } from '../lib/roles';
import { changePasswordSchema, loginSchema, setupSchema } from '../lib/schemas';
import { clearSessionCookie, setSessionCookie } from './current';
import { readSessionToken } from './cookie';
import { createFirstAdmin, needsSetup } from './setup';
import { loadAuthSettings } from './settings';
import { changePassword, signIn, signOut } from './users';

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
export const sessionRoute = apiRoute({ allowPasswordChange: true }, async ({ user }) => ({ user: toClientUser(user), landing: landingFor(user) }));

/** POST /api/auth/change-password. Other sessions of the user end; this one stays. */
export const changePasswordRoute = apiRoute(
  { body: changePasswordSchema, allowPasswordChange: true, withTx: true, rateLimit: { limit: 10, windowSeconds: 300, per: 'user', name: 'auth.change_password' } },
  async ({ body, user, tx, request, now }) => {
    const token = readSessionToken(request.headers.get('cookie')) ?? undefined;
    await changePassword(tx, { userId: user.id, current: body.current, next: body.next, token, now });
    return { landing: landingFor({ roles: user.roles, permissions: user.permissions }) };
  },
);

/** POST /api/auth/setup: creates the first administrator. Answers `setup_already_done` once any user exists. */
export const setupRoute = apiRoute({ auth: 'public', body: setupSchema, idempotent: false }, async ({ body, ip, request, now }) => {
  const settings = await loadAuthSettings(db);
  await limitAttempts('auth.setup', ip, now, settings.loginAttemptsPerMinute);
  if (!(await needsSetup(db))) throw new AppError('setup_already_done', {}, 409);
  const created = await withTx((tx) =>
    createFirstAdmin(tx as never, {
      username: body.username, fullName: body.fullName, password: body.password, locale: body.locale,
      givenToken: body.setupToken ?? null, expectedToken: serverEnv().SETUP_TOKEN ?? null,
      seed: { permissions: permissionsEntries, grants: roleGrantEntries }, ip: ip === 'unknown' ? null : ip, userAgent: request.headers.get('user-agent'), now,
    }),
  );
  await setSessionCookie(created.token);
  return { user: toClientUser(created.user), redirectTo: created.landing };
});
