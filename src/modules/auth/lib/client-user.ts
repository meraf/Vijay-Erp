import type { Locale, SessionUser } from './types';
import { ADMIN_ROLE } from './types';

/** The signed-in user as the browser receives it: a convenience for hiding controls, never the authority. */
export interface ClientUser {
  id: string;
  username: string;
  fullName: string;
  locale: Locale;
  roles: string[];
  isAdmin: boolean;
  permissions: string[];
  mustChangePassword: boolean;
}

export function toClientUser(user: SessionUser): ClientUser {
  return {
    id: user.id, username: user.username, fullName: user.fullName, locale: user.locale, roles: [...user.roles],
    isAdmin: user.roles.includes(ADMIN_ROLE), permissions: [...user.permissions].sort(), mustChangePassword: user.mustChangePassword,
  };
}

/** Same rule as the server's `can`, for client components holding a `ClientUser`. */
export const clientCan = (user: Pick<ClientUser, 'isAdmin' | 'permissions'> | null | undefined, permission: string) =>
  !!user && (user.isAdmin || user.permissions.includes(permission));
