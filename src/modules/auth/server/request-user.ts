import { db } from '@/db/client';
import { AppError } from '@/lib/api/errors';
import { can, type SessionUser } from '../lib/types';
import { readSessionToken } from './cookie';
import { userFromToken } from './session';

/** The user behind a request's session cookie, or null. Used by apiRoute; pages use `getCurrentUser`. */
export async function userFromRequest(request: Pick<Request, 'headers'>, now: Date = new Date()): Promise<SessionUser | null> {
  const token = readSessionToken(request.headers.get('cookie'));
  return token ? userFromToken(db, token, now) : null;
}

/** Throws 403 `forbidden` unless the user holds the permission (admin holds all). */
export function assertCan(user: SessionUser | null, permission: string): asserts user is SessionUser {
  if (!user) throw new AppError('unauthorized', {}, 401);
  if (!can(user, permission)) throw new AppError('forbidden', { permission }, 403);
}
