export type Locale = 'en' | 'hi' | 'am' | 'om';

/** The signed-in user as every server function sees it. `permissions` is the union over all roles. */
export interface SessionUser {
  id: string;
  username: string;
  fullName: string;
  locale: Locale;
  roles: string[];
  permissions: Set<string>;
  mustChangePassword: boolean;
}

/** `admin` is implicit: it holds every permission, including ones registered later. */
export const ADMIN_ROLE = 'admin';

export const can = (user: Pick<SessionUser, 'roles' | 'permissions'> | null | undefined, permission: string): boolean =>
  !!user && (user.roles.includes(ADMIN_ROLE) || user.permissions.has(permission));
