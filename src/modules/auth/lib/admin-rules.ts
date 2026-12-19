import { ADMIN_ROLE } from './types';

/** Role keys that would collide with message groups of the `roles` namespace. */
export const RESERVED_ROLE_KEYS: ReadonlySet<string> = new Set(['page', 'matrix', 'form', 'list', 'actions', 'confirm', 'toast']);
const TEMP_ALPHABET = { upper: 'ABCDEFGHJKLMNPQRSTUVWXYZ', lower: 'abcdefghijkmnopqrstuvwxyz', digit: '23456789' } as const;

/** Suggests a role key from an English name: "Night shift lead" -> "night_shift_lead". */
export function suggestRoleKey(name: string): string {
  const base = name.normalize('NFKD').replace(/[^\x00-\x7F]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  const key = /^[a-z]/.test(base) ? base : base ? `r_${base}` : '';
  return key.slice(0, 40);
}

/**
 * A temporary password: no look-alike characters (0/O, 1/l/I), at least one capital, one small letter and one digit,
 * read aloud or copied by hand without mistakes. `random(max)` returns an integer in [0, max).
 */
export function generateTemporaryPassword(random: (max: number) => number, length = 12): string {
  const all = TEMP_ALPHABET.upper + TEMP_ALPHABET.lower + TEMP_ALPHABET.digit;
  const pick = (set: string) => set[random(set.length)]!;
  const chars = [pick(TEMP_ALPHABET.upper), pick(TEMP_ALPHABET.lower), pick(TEMP_ALPHABET.digit)];
  while (chars.length < Math.max(length, 8)) chars.push(pick(all));
  for (let i = chars.length - 1; i > 0; i--) {
    const j = random(i + 1);
    [chars[i], chars[j]] = [chars[j]!, chars[i]!];
  }
  const text = chars.join('');
  return text.length > 6 ? `${text.slice(0, 4)}-${text.slice(4, 8)}-${text.slice(8)}`.replace(/-$/, '') : text;
}

export function diffPermissions(before: Iterable<string>, after: Iterable<string>): { added: string[]; removed: string[] } {
  const a = new Set(before);
  const b = new Set(after);
  return { added: [...b].filter((k) => !a.has(k)).sort(), removed: [...a].filter((k) => !b.has(k)).sort() };
}

/** Permissions the actor may not hand out: anyone but an administrator can only grant what they hold themselves. */
export function ungrantable(actor: { isAdmin: boolean; permissions: ReadonlySet<string> }, added: readonly string[]): string[] {
  if (actor.isAdmin) return [];
  return added.filter((key) => !actor.permissions.has(key));
}

export function groupPermissions(defs: readonly { key: string; group: string }[]): { group: string; keys: string[] }[] {
  const order: string[] = [];
  const map = new Map<string, string[]>();
  for (const def of defs) {
    if (!map.has(def.group)) {
      map.set(def.group, []);
      order.push(def.group);
    }
    map.get(def.group)!.push(def.key);
  }
  return order.map((group) => ({ group, keys: map.get(group)!.sort() }));
}

export type GuardCode = 'cannot_deactivate_self' | 'cannot_remove_own_admin' | 'last_admin' | 'admin_restricted';
export interface UserChangeGuard {
  actor: { id: string; isAdmin: boolean };
  target: { id: string; roles: readonly string[]; isActive: boolean };
  /** Active administrators in the system right now, the target included when they are one. */
  activeAdmins: number;
  change: { deactivate?: boolean; roles?: readonly string[] };
}

/** The safety rules for changing a user: no locking yourself out, never zero administrators, admins are touched by admins. */
export function guardUserChange({ actor, target, activeAdmins, change }: UserChangeGuard): GuardCode | null {
  const targetIsAdmin = target.roles.includes(ADMIN_ROLE);
  if (!actor.isAdmin && targetIsAdmin) return 'admin_restricted';
  if (change.roles && !actor.isAdmin && change.roles.includes(ADMIN_ROLE)) return 'admin_restricted';
  if (change.deactivate && actor.id === target.id) return 'cannot_deactivate_self';
  if (change.roles && actor.id === target.id && targetIsAdmin && !change.roles.includes(ADMIN_ROLE)) return 'cannot_remove_own_admin';
  const losesAdmin = targetIsAdmin && target.isActive && ((change.deactivate ?? false) || (change.roles !== undefined && !change.roles.includes(ADMIN_ROLE)));
  if (losesAdmin && activeAdmins <= 1) return 'last_admin';
  return null;
}
