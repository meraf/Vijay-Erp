import { cookies } from 'next/headers';
import { cache } from 'react';
import { db } from '@/db/client';
import { AppError } from '@/lib/api/errors';
import { can, type SessionUser } from '../lib/types';
import { isSessionToken, sessionCookie } from './cookie';
import { assertCan } from './request-user';
import { userFromToken } from './session';

export { can };

/** The signed-in user for server components and server actions; one lookup per render. */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const jar = await cookies();
  const token = jar.get(sessionCookie().name)?.value;
  return isSessionToken(token) ? userFromToken(db, token) : null;
});

/** Throws 401 `unauthorized` when nobody is signed in. Pages catch it and redirect to the sign-in page. */
export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) throw new AppError('unauthorized', {}, 401);
  return user;
}

/** Throws 401 or 403 `forbidden` (params `{ permission }`). Pages show the translated 403 screen for the latter. */
export async function requirePermission(permission: string): Promise<SessionUser> {
  const user = await getCurrentUser();
  assertCan(user, permission);
  return user;
}

/** Sets or clears the session cookie. Route handlers and server actions only. */
export async function setSessionCookie(token: string): Promise<void> {
  const { name, options } = sessionCookie();
  (await cookies()).set(name, token, options);
}
export async function clearSessionCookie(): Promise<void> {
  const { name, options } = sessionCookie();
  (await cookies()).set(name, '', { ...options, maxAge: 0 });
}
