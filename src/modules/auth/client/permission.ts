import { clientCan, type ClientUser } from '../lib/client-user';

export type PermissionRule = { permission?: string; anyOf?: readonly string[]; allOf?: readonly string[] };

/**
 * Pure rule behind `PermissionGate` and `useCan`. No rule means "any signed-in user". The server stays the
 * authority: this only decides what to show.
 */
export function allows(user: Pick<ClientUser, 'isAdmin' | 'permissions'> | null | undefined, rule: PermissionRule): boolean {
  if (!user) return false;
  const { permission, anyOf, allOf } = rule;
  if (permission && !clientCan(user, permission)) return false;
  if (anyOf && anyOf.length > 0 && !anyOf.some((p) => clientCan(user, p))) return false;
  if (allOf && !allOf.every((p) => clientCan(user, p))) return false;
  return true;
}

/** True when signing out would leave work on this device that has not reached the server. */
export const hasUnsentWork = (summary: { unsent: number } | null | undefined): boolean => !!summary && summary.unsent > 0;
