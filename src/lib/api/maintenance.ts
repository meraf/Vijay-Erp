import { sql } from 'drizzle-orm';

/** `app_settings` key holding the maintenance flag (also set by scripts/migrate-from-vercel.mjs). */
export const MAINTENANCE_KEY = 'system.maintenance';

/** Signing in and switching maintenance off again must keep working. */
export const exemptFromMaintenance = (path: string) => path.startsWith('/api/auth/') || path === '/api/system/maintenance';

interface Queryable { execute(query: ReturnType<typeof sql>): PromiseLike<unknown> }

export async function maintenanceOn(executor: Queryable): Promise<boolean> {
  try {
    const result = await executor.execute(sql`SELECT value FROM app_settings WHERE key = ${MAINTENANCE_KEY} AND scope = 'global' AND scope_id = ''`);
    const list = (Array.isArray(result) ? result : (result as { rows?: unknown[] })?.rows) as { value?: unknown }[] | undefined;
    return list?.[0]?.value === true;
  } catch {
    // Without a database the write itself fails with its own error.
    return false;
  }
}
