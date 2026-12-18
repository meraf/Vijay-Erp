import { jsonb, rows, sql, type Executor } from '@/modules/inventory/server/sql';
import { SYSTEM_ROLES } from '../lib/roles';

export interface SeedInput {
  permissions: readonly { key: string; group: string }[];
  /** Role key -> permission keys, merged from every module's `roleGrants`. */
  grants: Readonly<Record<string, readonly string[]>>;
}

/**
 * Makes the database match the code: every registered permission, the ten system roles with their four-language
 * names, and default grants. Safe to run on every deploy and never removes anything:
 * a role created now gets all its default grants; an existing role only gets grants for permissions that are new
 * in code, so a grant an administrator removed in the UI is not put back.
 */
export async function syncRolesAndPermissions(tx: Executor, input: SeedInput): Promise<{ permissions: number; roles: number; grantsAdded: number }> {
  const before = new Set((await rows<{ key: string }>(tx, sql`SELECT key FROM permissions`)).map((r) => r.key));
  const existingRoles = new Set((await rows<{ key: string }>(tx, sql`SELECT key FROM roles`)).map((r) => r.key));
  for (const p of input.permissions) {
    await tx.execute(sql`INSERT INTO permissions (key, "group") VALUES (${p.key}, ${p.group}) ON CONFLICT (key) DO UPDATE SET "group" = EXCLUDED."group"`);
  }
  const registered = new Set(input.permissions.map((p) => p.key));
  let grantsAdded = 0;
  for (const role of SYSTEM_ROLES) {
    await tx.execute(sql`
      INSERT INTO roles (key, names, description, is_system) VALUES (${role.key}, ${jsonb(role.names)}, ${role.description}, true)
      ON CONFLICT (key) DO UPDATE SET names = EXCLUDED.names, description = EXCLUDED.description, is_system = true`);
    if (role.key === 'admin') continue; // implicit: holds everything, needs no rows
    const fresh = !existingRoles.has(role.key);
    for (const key of new Set(input.grants[role.key] ?? [])) {
      if (!registered.has(key) || (!fresh && before.has(key))) continue;
      await tx.execute(sql`INSERT INTO role_permissions (role_key, permission_key) VALUES (${role.key}, ${key}) ON CONFLICT DO NOTHING`);
      grantsAdded++;
    }
  }
  return { permissions: input.permissions.length, roles: SYSTEM_ROLES.length, grantsAdded };
}
