import { serverEnv } from '@/config/env';

export const SESSION_COOKIE_MAX_AGE = 30 * 24 * 3600;
const TOKEN_SHAPE = /^[A-Za-z0-9_-]{43}$/;

/**
 * `__Host-` cookies must be Secure, and browsers drop Secure cookies on plain http. So the strict form is used
 * in production when PUBLIC_BASE_URL is https; a plant server reached over http on the LAN gets the same cookie
 * without the prefix and without Secure (still httpOnly, SameSite=Lax).
 */
export function sessionCookie(env: Pick<ReturnType<typeof serverEnv>, 'PUBLIC_BASE_URL'> = serverEnv(), nodeEnv = process.env.NODE_ENV) {
  const secure = nodeEnv === 'production' && env.PUBLIC_BASE_URL.startsWith('https:');
  return {
    name: secure ? '__Host-rebar_session' : 'rebar_session',
    options: { httpOnly: true, sameSite: 'lax' as const, secure, path: '/', maxAge: SESSION_COOKIE_MAX_AGE },
  };
}

export const isSessionToken = (value: string | undefined | null): value is string => !!value && TOKEN_SHAPE.test(value);

/** Reads the session token out of a Cookie header; anything not shaped like our tokens is ignored. */
export function readSessionToken(cookieHeader: string | null | undefined, name = sessionCookie().name): string | null {
  for (const part of (cookieHeader ?? '').split(';')) {
    const eq = part.indexOf('=');
    if (eq > 0 && part.slice(0, eq).trim() === name) {
      const value = part.slice(eq + 1).trim();
      return isSessionToken(value) ? value : null;
    }
  }
  return null;
}
